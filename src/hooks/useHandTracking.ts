import { useEffect, useRef, useState, type RefObject } from 'react';
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { useGameStore, type InputMode } from '../store/useGameStore';

export interface TrackedFinger {
  /** Hand index (0 or 1) */
  id: number;
  /** Mirrored screen X coordinate in CSS pixels */
  x: number;
  /** Screen Y coordinate in CSS pixels */
  y: number;
  /** Hand label from MediaPipe or 'Mouse' in dev fallback mode */
  label: 'Left' | 'Right' | 'Mouse';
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
  /** True while loading MediaPipe WASM/model or requesting camera */
  isLoading: boolean;
  /** True once webcam + HandLandmarker (or mouse mode) is actively tracking */
  isReady: boolean;
  /** Human-readable error message if camera or model initialization fails */
  error: string | null;
}

const INDEX_FINGER_TIP_LANDMARK = 8;
const WASM_BASE_PATH = '/mediapipe/wasm';
const MODEL_ASSET_PATH = '/mediapipe/hand_landmarker.task';

async function createOfflineHandLandmarker(): Promise<HandLandmarker> {
  const vision = await FilesetResolver.forVisionTasks(WASM_BASE_PATH);

  try {
    return await HandLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: MODEL_ASSET_PATH,
        delegate: 'GPU',
      },
      runningMode: 'VIDEO',
      numHands: 2,
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
  } catch {
    // Fallback to CPU delegate if WebGL/GPU delegate is unavailable
    return await HandLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: MODEL_ASSET_PATH,
        delegate: 'CPU',
      },
      runningMode: 'VIDEO',
      numHands: 2,
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
  }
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

  const scale = Math.max(viewportWidth / videoWidth, viewportHeight / videoHeight);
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

  const handsRef = useRef<TrackedFinger[]>([]);
  const inferenceTimeMsRef = useRef<number>(0);
  const landmarkerRef = useRef<HandLandmarker | null>(null);

  // Global 'M' key shortcut to toggle Dev Fallback mouse-tracking mode
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (event.key === 'm' || event.key === 'M') {
        toggleInputMode();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [toggleInputMode]);

  // Dev Fallback: Mouse-tracking mode
  useEffect(() => {
    if (inputMode !== 'mouse') return;

    setError(null);
    setIsLoading(false);
    setIsReady(true);
    inferenceTimeMsRef.current = 0;

    const handlePointerMove = (event: PointerEvent) => {
      const point: TrackedFinger = {
        id: 0,
        x: event.clientX,
        y: event.clientY,
        label: 'Mouse',
        score: 1,
      };
      handsRef.current = [point];
      setHands([point]);
    };

    const handlePointerLeave = () => {
      handsRef.current = [];
      setHands([]);
    };

    window.addEventListener('pointermove', handlePointerMove);
    document.addEventListener('mouseleave', handlePointerLeave);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('mouseleave', handlePointerLeave);
      handsRef.current = [];
      setHands([]);
    };
  }, [inputMode]);

  // Webcam + Offline MediaPipe HandLandmarker mode
  useEffect(() => {
    if (inputMode !== 'webcam') return;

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
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error(
            'Webcam API is unavailable in this browser. Press M for mouse fallback mode.',
          );
        }

        // Load HandLandmarker lazily and reuse across mode toggles
        if (!landmarkerRef.current) {
          landmarkerRef.current = await createOfflineHandLandmarker();
        }

        if (isCancelled) return;

        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: 'user',
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });

        if (isCancelled) {
          cleanupStream();
          return;
        }

        const video = videoRef.current;
        if (!video) {
          cleanupStream();
          return;
        }

        video.srcObject = stream;
        await video.play();

        if (isCancelled) {
          cleanupStream();
          return;
        }

        setIsLoading(false);
        setIsReady(true);

        const detectFrame = () => {
          if (isCancelled) return;

          const currentVideo = videoRef.current;
          const landmarker = landmarkerRef.current;

          if (
            currentVideo &&
            landmarker &&
            currentVideo.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
            currentVideo.currentTime !== lastVideoTime
          ) {
            lastVideoTime = currentVideo.currentTime;
            const inferStart = performance.now();
            const results = landmarker.detectForVideo(currentVideo, inferStart);
            inferenceTimeMsRef.current = performance.now() - inferStart;

            const nextHands: TrackedFinger[] = [];
            const landmarksList = results.landmarks ?? [];

            for (let i = 0; i < Math.min(landmarksList.length, 2); i++) {
              const indexTip = landmarksList[i]?.[INDEX_FINGER_TIP_LANDMARK];
              if (!indexTip) continue;

              const { x, y } = projectMirroredToScreen(
                indexTip.x,
                indexTip.y,
                currentVideo,
              );

              const handednessEntry = results.handednesses?.[i]?.[0];
              const rawCategory = handednessEntry?.categoryName;
              const label: 'Left' | 'Right' =
                rawCategory === 'Left' ? 'Left' : 'Right';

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
          }

          animationFrameId = window.requestAnimationFrame(detectFrame);
        };

        animationFrameId = window.requestAnimationFrame(detectFrame);
      } catch (err) {
        if (isCancelled) return;
        cleanupStream();
        setIsLoading(false);
        setIsReady(false);
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to initialize webcam hand tracking.';
        setError(message);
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
  }, [inputMode, videoRef]);

  // Dispose HandLandmarker when the hook unmounts completely
  useEffect(() => {
    return () => {
      if (landmarkerRef.current) {
        landmarkerRef.current.close();
        landmarkerRef.current = null;
      }
    };
  }, []);

  return {
    hands,
    handsRef,
    inferenceTimeMsRef,
    inputMode,
    toggleInputMode,
    isLoading,
    isReady,
    error,
  };
}
