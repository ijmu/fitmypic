/**
 * Single-image compress / resize tool used by the compress-image,
 * compress-image-to-50kb, compress-image-to-100kb, and image-resizer pages.
 *
 * Page preset via <body data-ct-mode="compress|resize" data-ct-target-kb="50">.
 * Everything runs locally: decode -> canvas -> encode -> measure the blob.
 * When a target size is set, quality is binary-searched (lossy formats) and
 * dimensions step down if quality alone cannot reach the target.
 */

import { trackCompleted, trackDownload, trackFileAdded, trackTool } from "./analytics";
import { initPeerUi } from "./peer-ui";

function required<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`Missing required element: ${selector}`);
  return element;
}

const fileInput = required<HTMLInputElement>("#ctFile");
const dropzone = required<HTMLElement>("#ctDropzone");
const widthInput = required<HTMLInputElement>("#ctWidth");
const heightInput = required<HTMLInputElement>("#ctHeight");
const qualityInput = required<HTMLInputElement>("#ctQuality");
const qualityValue = required<HTMLOutputElement>("#ctQualityValue");
const targetInput = required<HTMLInputElement>("#ctTarget");
const formatSelect = required<HTMLSelectElement>("#ctFormat");
const runButton = required<HTMLButtonElement>("#ctRun");
const downloadButton = required<HTMLButtonElement>("#ctDownload");
const resetButton = required<HTMLButtonElement>("#ctReset");
const statusEl = required<HTMLElement>("#ctStatus");
const preview = required<HTMLImageElement>("#ctPreview");
const originalMetric = required<HTMLElement>("#ctOriginalMetric");
const outputMetric = required<HTMLElement>("#ctOutputMetric");
const sizeFields = required<HTMLElement>("#ctSizeFields");

const mode = document.body.dataset.ctMode === "resize" ? "resize" : "compress";
const presetTarget = Number(document.body.dataset.ctTargetKb || "0");
if (presetTarget > 0) targetInput.value = String(presetTarget);
if (mode === "compress") {
  sizeFields.hidden = true;
}

type Loaded = { bitmap: ImageBitmap; name: string; bytes: number };
let loaded: Loaded | null = null;
let output: { blob: Blob; width: number; height: number } | null = null;
let previewUrl: string | null = null;
let originalPreviewUrl: string | null = null;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

function setStatus(text: string): void {
  statusEl.textContent = text;
}

async function loadFile(file: File): Promise<void> {
  try {
    const bitmap = await createImageBitmap(file);
    loaded = { bitmap, name: file.name, bytes: file.size };
    trackFileAdded(1, "file");
    output = null;
    downloadButton.disabled = true;
    widthInput.value = String(bitmap.width);
    heightInput.value = String(bitmap.height);
    originalMetric.textContent = `${bitmap.width}×${bitmap.height} · ${formatBytes(file.size)}`;
    outputMetric.textContent = "Measured after processing";
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    if (originalPreviewUrl) URL.revokeObjectURL(originalPreviewUrl);
    previewUrl = URL.createObjectURL(file);
    originalPreviewUrl = previewUrl;
    preview.src = previewUrl;
    preview.hidden = false;
    runButton.disabled = false;
    setStatus(`Loaded ${file.name}. ${mode === "resize" ? "Set the output size, then run." : "Set quality or a target size, then run."}`);
  } catch {
    setStatus("That file could not be decoded as an image. Try a JPG, PNG, or WebP file.");
  }
}

function drawScaled(bitmap: ImageBitmap, width: number, height: number): HTMLCanvasElement {
  // Step down in halves for large reductions; a single drawImage from 4000px
  // to 800px aliases more than progressive halving does.
  let current: HTMLCanvasElement | ImageBitmap = bitmap;
  let w = bitmap.width;
  let h = bitmap.height;
  while (w / 2 >= width && h / 2 >= height) {
    w = Math.max(width, Math.round(w / 2));
    h = Math.max(height, Math.round(h / 2));
    const step = document.createElement("canvas");
    step.width = w;
    step.height = h;
    const ctx = step.getContext("2d");
    if (!ctx) throw new Error("Canvas is not available in this browser.");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(current, 0, 0, w, h);
    current = step;
    if (w === width && h === height) return step;
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available in this browser.");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(current, 0, 0, width, height);
  return canvas;
}

function encode(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Encoding failed."))),
      type,
      quality,
    );
  });
}

async function blobNearTarget(
  canvas: HTMLCanvasElement,
  type: string,
  targetBytes: number,
): Promise<{ blob: Blob; quality: number }> {
  let low = 0.05;
  let high = 0.95;
  let best: { blob: Blob; quality: number } | null = null;
  for (let i = 0; i < 10; i++) {
    const q = (low + high) / 2;
    const blob = await encode(canvas, type, q);
    if (blob.size <= targetBytes) {
      best = { blob, quality: q };
      low = q;
    } else {
      high = q;
    }
  }
  if (!best) {
    const blob = await encode(canvas, type, 0.05);
    return { blob, quality: 0.05 };
  }
  return best;
}

async function run(): Promise<void> {
  if (!loaded) return;
  runButton.disabled = true;
  downloadButton.disabled = true;
  setStatus("Processing locally…");
  try {
    const type = formatSelect.value;
    const targetKb = Number(targetInput.value || "0");
    const targetBytes = targetKb > 0 ? targetKb * 1024 : 0;
    let width = loaded.bitmap.width;
    let height = loaded.bitmap.height;
    if (mode === "resize") {
      width = Math.max(1, Math.round(Number(widthInput.value) || width));
      height = Math.max(1, Math.round(Number(heightInput.value) || height));
    }
    let canvas = drawScaled(loaded.bitmap, width, height);
    let blob: Blob;
    let qualityNote = "";
    if (type === "image/png") {
      blob = await encode(canvas, type);
      if (targetBytes > 0 && blob.size > targetBytes) {
        // PNG cannot trade quality for size; shrink dimensions until it fits.
        let scale = Math.sqrt(targetBytes / blob.size) * 0.95;
        for (let i = 0; i < 6 && blob.size > targetBytes; i++) {
          width = Math.max(1, Math.round(width * scale));
          height = Math.max(1, Math.round(height * scale));
          canvas = drawScaled(loaded.bitmap, width, height);
          blob = await encode(canvas, type);
          scale = Math.sqrt(targetBytes / blob.size) * 0.95;
        }
        qualityNote = " (PNG shrunk by dimensions; PNG has no quality setting)";
      }
    } else if (targetBytes > 0) {
      let result = await blobNearTarget(canvas, type, targetBytes);
      // If even minimum quality overshoots, step dimensions down and retry.
      for (let i = 0; i < 5 && result.blob.size > targetBytes; i++) {
        width = Math.max(1, Math.round(width * 0.8));
        height = Math.max(1, Math.round(height * 0.8));
        canvas = drawScaled(loaded.bitmap, width, height);
        result = await blobNearTarget(canvas, type, targetBytes);
      }
      blob = result.blob;
      qualityNote = ` at quality ${Math.round(result.quality * 100)}`;
    } else {
      const q = Number(qualityInput.value) / 100;
      blob = await encode(canvas, type, q);
      qualityNote = ` at quality ${qualityInput.value}`;
    }
    output = { blob, width, height };
    const saved = loaded.bytes > 0 ? Math.round((1 - blob.size / loaded.bytes) * 100) : 0;
    outputMetric.textContent = `${formatBytes(loaded.bytes)} → ${formatBytes(blob.size)}${saved > 0 ? ` · Save ${saved}%` : ""} · ${width}×${height}`;
    outputMetric.classList.add("savings-big");
    trackCompleted({ output_format: type, target_mode: targetBytes > 0 ? "target" : "quality" });
    // Before/After compare slider over the preview image.
    const stage = preview.parentElement;
    if (stage && originalPreviewUrl) {
      stage.classList.add("compare-stage");
      let orig = stage.querySelector<HTMLImageElement>(".compare-original");
      if (!orig) {
        orig = document.createElement("img");
        orig.className = "compare-original";
        orig.alt = "Original image";
        stage.append(orig);
        const divider = document.createElement("div");
        divider.className = "compare-divider";
        stage.append(divider);
        const controls = document.createElement("div");
        controls.className = "compare-controls";
        controls.innerHTML = '<div class="compare-labels"><span>Original</span><span>Result</span></div>';
        const range = document.createElement("input");
        range.type = "range"; range.min = "0"; range.max = "100"; range.value = "50";
        range.className = "compare-range";
        range.setAttribute("aria-label", "Before and after comparison slider");
        range.addEventListener("input", () => {
          const pct = Number(range.value);
          stage.style.setProperty("--compare-split", pct + "%");
          if (orig) orig.style.clipPath = `inset(0 ${100 - pct}% 0 0)`;
        });
        range.addEventListener("change", () => trackTool("compare_drag", { split: Number(range.value) }));
        controls.append(range);
        stage.insertAdjacentElement("afterend", controls);
      }
      orig.src = originalPreviewUrl;
      preview.classList.add("compare-result");
      stage.style.setProperty("--compare-split", "50%");
      orig.style.clipPath = "inset(0 50% 0 0)";
    }
    previewUrl = URL.createObjectURL(blob);
    preview.src = previewUrl;
    downloadButton.disabled = false;
    const fits = targetBytes > 0 ? (blob.size <= targetBytes ? ` Fits the ${targetKb} KB target.` : ` Still above the ${targetKb} KB target — try a smaller target format or lower dimensions.`) : "";
    setStatus(`Done${qualityNote}. Measured output ${formatBytes(blob.size)}.${fits} The file never left your device.`);
  } catch (error) {
    setStatus(error instanceof Error ? error.message : "Processing failed. Try a smaller image.");
  } finally {
    runButton.disabled = false;
  }
}

function extensionFor(type: string): string {
  return type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg";
}

fileInput.addEventListener("change", () => {
  const file = fileInput.files?.[0];
  if (file) void loadFile(file);
});
dropzone.addEventListener("click", (event) => {
  if (event.target !== fileInput) fileInput.click();
});
dropzone.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    fileInput.click();
  }
});
dropzone.addEventListener("dragover", (event) => event.preventDefault());
dropzone.addEventListener("drop", (event) => {
  event.preventDefault();
  const file = event.dataTransfer?.files?.[0];
  if (file) void loadFile(file);
});
qualityInput.addEventListener("input", () => {
  qualityValue.textContent = qualityInput.value;
});
runButton.addEventListener("click", () => void run());
downloadButton.addEventListener("click", () => {
  if (!output || !loaded) return;
  trackDownload("single", { output_format: formatSelect.value });
  const base = loaded.name.replace(/\.[^.]+$/, "") || "image";
  const url = URL.createObjectURL(output.blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${base}-${mode === "resize" ? `${output.width}x${output.height}` : "compressed"}.${extensionFor(formatSelect.value)}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
});
resetButton.addEventListener("click", () => {
  loaded = null;
  output = null;
  fileInput.value = "";
  preview.hidden = true;
  preview.removeAttribute("src");
  originalMetric.textContent = "No image selected";
  outputMetric.textContent = "Measured after processing";
  runButton.disabled = true;
  downloadButton.disabled = true;
  setStatus("Choose an image to begin.");
});

initPeerUi();
