import { cp, mkdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");

const wasmSourceDir = path.join(
  projectRoot,
  "node_modules",
  "@mediapipe",
  "tasks-vision",
  "wasm",
);
const mediapipePublicDir = path.join(projectRoot, "public", "mediapipe");
const wasmTargetDir = path.join(mediapipePublicDir, "wasm");
const modelTargetPath = path.join(mediapipePublicDir, "hand_landmarker.task");

const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

const forceDownload = process.argv.includes("--force");

async function existsNonEmpty(filePath) {
  try {
    const info = await stat(filePath);
    return info.isFile() && info.size > 0;
  } catch {
    return false;
  }
}

async function copyWasmAssets() {
  try {
    await stat(wasmSourceDir);
  } catch {
    throw new Error(
      `MediaPipe WASM source directory not found at ${wasmSourceDir}. Run "npm install" first.`,
    );
  }

  await mkdir(mediapipePublicDir, { recursive: true });
  await rm(wasmTargetDir, { recursive: true, force: true });
  await cp(wasmSourceDir, wasmTargetDir, { recursive: true });
  console.log(
    `[mediapipe] Copied WASM assets to ${path.relative(projectRoot, wasmTargetDir)}`,
  );
}

async function downloadModel() {
  if (!forceDownload && (await existsNonEmpty(modelTargetPath))) {
    console.log(
      `[mediapipe] Model already exists at ${path.relative(projectRoot, modelTargetPath)} (use --force to re-download)`,
    );
    return;
  }

  console.log(
    `[mediapipe] Downloading hand_landmarker.task from ${MODEL_URL}...`,
  );
  const response = await fetch(MODEL_URL);
  if (!response.ok) {
    throw new Error(
      `Failed to download hand_landmarker.task: HTTP ${response.status} ${response.statusText}`,
    );
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.byteLength === 0) {
    throw new Error("Downloaded hand_landmarker.task is empty.");
  }

  await mkdir(mediapipePublicDir, { recursive: true });
  await writeFile(modelTargetPath, buffer);
  const sizeMb = (buffer.byteLength / (1024 * 1024)).toFixed(2);
  console.log(
    `[mediapipe] Saved ${path.relative(projectRoot, modelTargetPath)} (${sizeMb} MB)`,
  );
}

async function main() {
  await copyWasmAssets();
  await downloadModel();
  console.log("[mediapipe] Offline assets ready.");
}

main().catch((error) => {
  console.error(
    "[mediapipe] Setup failed:",
    error instanceof Error ? error.message : error,
  );
  process.exit(1);
});
