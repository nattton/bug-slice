import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";
import { useGameStore, type InputMode } from "../store/useGameStore";

export interface TrackedFinger {
  /** Hand index (0 or 1) */
  id: number;
  /** Mirrored screen X coordinate in CSS pixels */
  x: number;
  /** Screen Y coordinate in CSS pixels */
  y: number;
  /** Hand label from MediaPipe or 'Mouse' in dev fallback mode */
  label: "Left" | "Right" | "Mouse";
  /** Detection confidence score (0..1) */
  score: number;
}

export interface UseHandTrackingResult {
  /** Latest tracked index fingertips (Landmark #8), up to 2 hands */
  hands: TrackedFinger[];
  /** Mutable ref with latest coordinates for 60fps canvas rendering without re-render lag */
  handsRef: RefObject<TrackedFinger[]>;
  /** Mutable ref holding the latest MediaPipe detectForVideo inference duration in ms */
  inferenceTimeMsRef: RefObject<number>;
  /** Current active input mode */
  inputMode: InputMode;
  /** Toggle between webcam hand tracking and mouse fallback */
  toggleInputMode: () => void;
  /** Re-attempt webcam + MediaPipe initialization */
  retryWebcam: () => void;
  /** True while loading MediaPipe WASM/model or requesting camera */
  isLoading: boolean;
  /** True once webcam + HandLandmarker (or mouse mode) is actively tracking */
  isReady: boolean;
  /** Human-readable error message if camera or model initialization fails */
  error: string | null;
}

const INDEX_FINGER_TIP_LANDMARK = 8;
const MAX_TRACKED_HANDS = 4;
const WASM_BASE_PATH = "/mediapipe/wasm";
const MODEL_ASSET_PATH = "/mediapipe/hand_landmarker.task";

/**
 * Module-level singleton promise so React 19 StrictMode double-mounts and
 * webcam/mouse mode toggles never race or close an active WASM HandLandmarker.
 */
let sharedLandmarkerPromise: Promise<HandLandmarker> | null = null;

async function getOfflineHandLandmarker(): Promise<HandLandmarker> {
  if (!sharedLandmarkerPromise) {
    sharedLandmarkerPromise = (async () => {
      const vision = await FilesetResolver.forVisionTasks(WASM_BASE_PATH);

      try {
        return await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: MODEL_ASSET_PATH,
            delegate: "GPU",
          },
          runningMode: "VIDEO",
          numHands: MAX_TRACKED_HANDS,
          minHandDetectionConfidence: 0.5,
          minHandPresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
      } catch {
        // Fallback to CPU delegate if WebGL/GPU delegate is unavailable
        return await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: MODEL_ASSET_PATH,
            delegate: "CPU",
          },
          runningMode: "VIDEO",
          numHands: MAX_TRACKED_HANDS,
          minHandDetectionConfidence: 0.5,
          minHandPresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
      }
    })().catch((err) => {
      // Allow subsequent retries if initialization failed
      sharedLandmarkerPromise = null;
      throw err;
    });
  }

  return sharedLandmarkerPromise;
}

async function openCameraStream(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    if (!window.isSecureContext) {
      throw new Error(
        `Camera access requires a secure context. Open http://localhost:${window.location.port || "5173"}/game on the host MacBook (browsers block webcams on non-HTTPS LAN IPs), or press M for Mouse Mode.`,
      );
    }
    throw new Error(
      "Webcam API (getUserMedia) is unavailable in this browser. Press M for Mouse Fallback Mode.",
    );
  }

  try {
    return await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: "user",
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    });
  } catch (err) {
    // Retry with unconstrained default camera if preferred constraints aren't supported
    if (
      err instanceof DOMException &&
      (err.name === "OverconstrainedError" ||
        err.name === "ConstraintNotSatisfiedError" ||
        err.name === "NotReadableError")
    ) {
      return await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: false,
      });
    }
    throw err;
  }
}

function formatWebcamError(err: unknown): string {
  if (err instanceof DOMException) {
    if (
      err.name === "NotAllowedError" ||
      err.name === "PermissionDeniedError"
    ) {
      return "Camera permission was denied. Allow camera access in your browser / macOS System Settings and click Retry, or press M for Mouse Mode.";
    }
    if (err.name === "NotFoundError" || err.name === "DevicesNotFoundError") {
      return "No webcam detected on this device. Connect a camera and click Retry, or press M for Mouse Mode.";
    }
    if (err.name === "NotReadableError" || err.name === "TrackStartError") {
      return "Camera is currently in use by another app (e.g. Zoom/Meet/Photo Booth). Close it and click Retry, or press M for Mouse Mode.";
    }
  }
  return err instanceof Error
    ? err.message
    : "Unable to initialize webcam hand tracking.";
}

/**
 * Projects a normalized MediaPipe landmark (0..1 in raw video space)
 * into mirrored viewport coordinates accounting for CSS `object-cover`.
 */
function projectMirroredToScreen(
  normX: number,
  normY: number,
  video: HTMLVideoElement,
): { x: number; y: number } {
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const videoWidth = video.videoWidth || viewportWidth;
  const videoHeight = video.videoHeight || viewportHeight;

  const scale = Math.max(
    viewportWidth / videoWidth,
    viewportHeight / videoHeight,
  );
  const renderedWidth = videoWidth * scale;
  const renderedHeight = videoHeight * scale;
  const offsetX = (viewportWidth - renderedWidth) / 2;
  const offsetY = (viewportHeight - renderedHeight) / 2;

  return {
    x: (1 - normX) * renderedWidth + offsetX,
    y: normY * renderedHeight + offsetY,
  };
}

export function useHandTracking(
  videoRef: RefObject<HTMLVideoElement | null>,
): UseHandTrackingResult {
  const inputMode = useGameStore((state) => state.inputMode);
  const toggleInputMode = useGameStore((state) => state.toggleInputMode);

  const [hands, setHands] = useState<TrackedFinger[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isReady, setIsReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const handsRef = useRef<TrackedFinger[]>([]);
  const inferenceTimeMsRef = useRef<number>(0);

  const retryWebcam = useCallback(() => {
    setRetryCount((c) => c + 1);
  }, []);

  // Global 'M' key shortcut to toggle Dev Fallback mouse-tracking mode
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (event.key === "m" || event.key === "M") {
        toggleInputMode();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [toggleInputMode]);

  // Dev Fallback: Mouse-tracking mode
  useEffect(() => {
    if (inputMode !== "mouse") return;

    setError(null);
    setIsLoading(false);
    setIsReady(true);
    inferenceTimeMsRef.current = 0;

    const handlePointerMove = (event: PointerEvent) => {
      const point: TrackedFinger = {
        id: 0,
        x: event.clientX,
        y: event.clientY,
        label: "Mouse",
        score: 1,
      };
      handsRef.current = [point];
      setHands([point]);
    };

    const handlePointerLeave = () => {
      handsRef.current = [];
      setHands([]);
    };

    window.addEventListener("pointermove", handlePointerMove);
    document.addEventListener("mouseleave", handlePointerLeave);

    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      document.removeEventListener("mouseleave", handlePointerLeave);
      handsRef.current = [];
      setHands([]);
    };
  }, [inputMode]);

  // Webcam + Offline MediaPipe HandLandmarker mode
  useEffect(() => {
    if (inputMode !== "webcam") return;

    let isCancelled = false;
    let animationFrameId = 0;
    let stream: MediaStream | null = null;
    let lastVideoTime = -1;

    const cleanupStream = () => {
      if (stream) {
        for (const track of stream.getTracks()) {
          track.stop();
        }
        stream = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    };

    const startWebcamTracking = async () => {
      setIsLoading(true);
      setIsReady(false);
      setError(null);
      handsRef.current = [];
      setHands([]);

      try {
        // Request camera stream and load offline MediaPipe model in parallel
        const [cameraStream, landmarker] = await Promise.all([
          openCameraStream(),
          getOfflineHandLandmarker(),
        ]);

        if (isCancelled) {
          for (const track of cameraStream.getTracks()) {
            track.stop();
          }
          return;
        }

        stream = cameraStream;

        const video = videoRef.current;
        if (!video) {
          cleanupStream();
          return;
        }

        video.srcObject = stream;

        // Wait for video metadata before calling play() to avoid Safari/Chrome race errors
        await new Promise<void>((resolve) => {
          if (video.readyState >= HTMLMediaElement.HAVE_METADATA) {
            resolve();
            return;
          }
          const onLoaded = () => {
            video.removeEventListener("loadedmetadata", onLoaded);
            resolve();
          };
          video.addEventListener("loadedmetadata", onLoaded, { once: true });
        });

        if (isCancelled) {
          cleanupStream();
          return;
        }

        try {
          await video.play();
        } catch (playErr) {
          // Ignore AbortError caused by StrictMode remounts
          if (isCancelled) {
            cleanupStream();
            return;
          }
          throw playErr;
        }

        if (isCancelled) {
          cleanupStream();
          return;
        }

        setIsLoading(false);
        setIsReady(true);

        const detectFrame = () => {
          if (isCancelled) return;

          const currentVideo = videoRef.current;

          if (
            currentVideo &&
            currentVideo.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
            currentVideo.videoWidth > 0 &&
            currentVideo.videoHeight > 0 &&
            currentVideo.currentTime !== lastVideoTime
          ) {
            lastVideoTime = currentVideo.currentTime;
            try {
              const inferStart = performance.now();
              const results = landmarker.detectForVideo(
                currentVideo,
                inferStart,
              );
              inferenceTimeMsRef.current = performance.now() - inferStart;

              const nextHands: TrackedFinger[] = [];
              const landmarksList = results.landmarks ?? [];

              for (
                let i = 0;
                i < Math.min(landmarksList.length, MAX_TRACKED_HANDS);
                i++
              ) {
                const indexTip = landmarksList[i]?.[INDEX_FINGER_TIP_LANDMARK];
                if (!indexTip) continue;

                const { x, y } = projectMirroredToScreen(
                  indexTip.x,
                  indexTip.y,
                  currentVideo,
                );

                const handednessEntry = results.handednesses?.[i]?.[0];
                const rawCategory = handednessEntry?.categoryName;
                const label: "Left" | "Right" =
                  rawCategory === "Left" ? "Left" : "Right";

                nextHands.push({
                  id: i,
                  x,
                  y,
                  label,
                  score: handednessEntry?.score ?? 1,
                });
              }

              handsRef.current = nextHands;
              setHands(nextHands);
            } catch {
              // Skip transient frame errors without tearing down the loop
            }
          }

          animationFrameId = window.requestAnimationFrame(detectFrame);
        };

        animationFrameId = window.requestAnimationFrame(detectFrame);
      } catch (err) {
        if (isCancelled) return;
        cleanupStream();
        setIsLoading(false);
        setIsReady(false);
        setError(formatWebcamError(err));
      }
    };

    void startWebcamTracking();

    return () => {
      isCancelled = true;
      if (animationFrameId) {
        window.cancelAnimationFrame(animationFrameId);
      }
      cleanupStream();
      handsRef.current = [];
      setHands([]);
    };
  }, [inputMode, videoRef, retryCount]);

  return {
    hands,
    handsRef,
    inferenceTimeMsRef,
    inputMode,
    toggleInputMode,
    retryWebcam,
    isLoading,
    isReady,
    error,
  };
}
