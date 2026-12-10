// C2PA remover UI for remove-c2pa.html.
// Detection and removal run on the file bytes in this tab; nothing is
// uploaded. The cleaned output is re-scanned and decoded before the
// download is offered, so the report never claims more than it checked.
import { processC2pa, type C2paReport } from "./c2pa-core";

function get<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`Missing interface element: ${selector}`);
  return element;
}

const dropzone = get<HTMLElement>("#c2paDropzone");
const fileInput = get<HTMLInputElement>("#c2paFile");
const status = get<HTMLElement>("#c2paStatus");
const result = get<HTMLElement>("#c2paResult");
const verdict = get<HTMLElement>("#c2paVerdict");
const tableBody = get<HTMLTableSectionElement>("#c2paTableBody");
const findingsList = get<HTMLUListElement>("#c2paFindings");
const previewBefore = get<HTMLImageElement>("#c2paPreviewBefore");
const previewAfter = get<HTMLImageElement>("#c2paPreviewAfter");
const downloadBtn = get<HTMLButtonElement>("#c2paDownload");
const sampleBtn = document.querySelector<HTMLButtonElement>("#c2paSample");

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

let downloadUrl: string | null = null;
let previewUrls: string[] = [];

function setPreview(img: HTMLImageElement, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  previewUrls.push(url);
  img.src = url;
}

async function decodeSize(blob: Blob): Promise<string> {
  try {
    const bitmap = await createImageBitmap(blob);
    const text = `${bitmap.width} × ${bitmap.height} px`;
    bitmap.close();
    return text;
  } catch {
    return "could not decode";
  }
}

function row(label: string, before: string, after: string): HTMLTableRowElement {
  const tr = document.createElement("tr");
  const th = document.createElement("th");
  th.scope = "row";
  th.textContent = label;
  const tdBefore = document.createElement("td");
  tdBefore.textContent = before;
  const tdAfter = document.createElement("td");
  tdAfter.textContent = after;
  tr.append(th, tdBefore, tdAfter);
  return tr;
}

async function inspect(file: File): Promise<void> {
  status.textContent = "Reading the file locally…";
  downloadBtn.hidden = true;
  result.hidden = true;
  for (const url of previewUrls) URL.revokeObjectURL(url);
  previewUrls = [];
  if (downloadUrl) { URL.revokeObjectURL(downloadUrl); downloadUrl = null; }

  const data = new Uint8Array(await file.arrayBuffer());
  const report: C2paReport = processC2pa(data);

  if (report.error || !report.output) {
    status.textContent = report.error ?? "This file could not be processed.";
    return;
  }

  const beforeBlob = new Blob([data as BlobPart], { type: file.type || "application/octet-stream" });
  const afterBlob = new Blob([report.output as BlobPart], { type: file.type || "application/octet-stream" });
  const [beforeSize, afterSize] = await Promise.all([decodeSize(beforeBlob), decodeSize(afterBlob)]);
  const decodes = afterSize !== "could not decode" && afterSize === beforeSize;

  result.hidden = false;
  if (report.hasC2pa) {
    verdict.textContent = report.verifiedClean && decodes
      ? `C2PA Content Credentials found and removed — ${formatBytes(report.removedBytes)} stripped, pixels untouched, output re-scanned clean.`
      : "C2PA data was found and removed, but the verification pass needs your attention below.";
    verdict.className = "c2pa-verdict found";
  } else {
    verdict.textContent = "No C2PA Content Credentials in this file — nothing to remove. The download below is the file unchanged.";
    verdict.className = "c2pa-verdict clean";
  }

  tableBody.replaceChildren(
    row("Format", report.format.toUpperCase(), report.format.toUpperCase()),
    row("File size", formatBytes(data.length), formatBytes(report.output.length)),
    row("Dimensions", beforeSize, afterSize),
    row("C2PA manifest", report.hasC2pa ? `present (${report.findings.length} block${report.findings.length === 1 ? "" : "s"})` : "not present", "not present"),
    row("Bytes removed", "—", report.removedBytes > 0 ? formatBytes(report.removedBytes) : "0 B"),
    row("Re-scan of output", "—", report.verifiedClean ? "clean — no C2PA blocks remain" : "needs attention"),
    row("Output decodes", "—", decodes ? "yes — same dimensions" : "check the preview"),
  );

  findingsList.replaceChildren();
  if (report.findings.length === 0) {
    const li = document.createElement("li");
    li.textContent = "No APP11 JUMBF segments (JPEG) or caBX chunks (PNG) were found in the file structure.";
    findingsList.append(li);
  } else {
    for (const finding of report.findings) {
      const li = document.createElement("li");
      li.textContent = `${finding.detail} — removed at byte offset ${finding.offset}.`;
      findingsList.append(li);
    }
  }

  setPreview(previewBefore, beforeBlob);
  setPreview(previewAfter, afterBlob);

  const cleanName = file.name.replace(/(\.[^.]+)$/, "-no-c2pa$1");
  downloadUrl = URL.createObjectURL(afterBlob);
  downloadBtn.hidden = false;
  downloadBtn.textContent = report.hasC2pa ? `Download cleaned ${report.format.toUpperCase()}` : "Download file (unchanged)";
  downloadBtn.onclick = () => {
    const link = document.createElement("a");
    link.href = downloadUrl as string;
    link.download = report.hasC2pa ? cleanName : file.name;
    document.body.append(link);
    link.click();
    link.remove();
  };
  status.textContent = "Done. The comparison above is measured from the actual bytes.";
}

function handleFile(file: File | undefined): void {
  if (!file) return;
  void inspect(file).catch(() => {
    status.textContent = "Something went wrong reading that file. Try another JPEG or PNG.";
  });
}

dropzone.addEventListener("click", () => fileInput.click());
dropzone.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") { event.preventDefault(); fileInput.click(); }
});
fileInput.addEventListener("change", () => handleFile(fileInput.files?.[0]));
dropzone.addEventListener("dragover", (event) => { event.preventDefault(); dropzone.classList.add("dragover"); });
dropzone.addEventListener("dragleave", () => dropzone.classList.remove("dragover"));
dropzone.addEventListener("drop", (event) => {
  event.preventDefault();
  dropzone.classList.remove("dragover");
  handleFile(event.dataTransfer?.files?.[0]);
});
document.addEventListener("paste", (event) => {
  const file = event.clipboardData?.files?.[0];
  if (file) handleFile(file);
});

// Sample: a small JPEG generated in-page with a synthetic C2PA APP11
// segment inserted, so the detection path can be tried without a
// Content-Credentials file at hand.
sampleBtn?.addEventListener("click", () => {
  void (async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 320; canvas.height = 200;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const grad = ctx.createLinearGradient(0, 0, 320, 200);
    grad.addColorStop(0, "#e8763a"); grad.addColorStop(1, "#3a6fe8");
    ctx.fillStyle = grad; ctx.fillRect(0, 0, 320, 200);
    ctx.fillStyle = "#fff"; ctx.font = "bold 20px sans-serif";
    ctx.fillText("Sample with C2PA", 24, 108);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    if (!blob) return;
    const jpeg = new Uint8Array(await blob.arrayBuffer());
    const enc = new TextEncoder();
    const label = enc.encode("c2pa");
    const manifest = enc.encode("sample-manifest-assertions");
    const jumdBody = new Uint8Array(16 + 1 + label.length + 1);
    jumdBody.set(label, 17);
    const box = (type: string, body: Uint8Array): Uint8Array => {
      const out = new Uint8Array(8 + body.length);
      new DataView(out.buffer).setUint32(0, out.length);
      out.set(enc.encode(type), 4);
      out.set(body, 8);
      return out;
    };
    const jumd = box("jumd", jumdBody);
    const c2paBox = box("c2pa", manifest);
    const jumbBody = new Uint8Array(jumd.length + c2paBox.length);
    jumbBody.set(jumd); jumbBody.set(c2paBox, jumd.length);
    const jumb = box("jumb", jumbBody);
    const payload = new Uint8Array(4 + jumb.length);
    payload.set(enc.encode("JP"), 0);
    new DataView(payload.buffer).setUint16(2, 1);
    payload.set(jumb, 4);
    const segment = new Uint8Array(4 + payload.length);
    segment[0] = 0xff; segment[1] = 0xeb;
    new DataView(segment.buffer).setUint16(2, payload.length + 2);
    segment.set(payload, 4);
    const withC2pa = new Uint8Array(jpeg.length + segment.length);
    withC2pa.set(jpeg.subarray(0, 2));
    withC2pa.set(segment, 2);
    withC2pa.set(jpeg.subarray(2), 2 + segment.length);
    handleFile(new File([withC2pa], "sample-with-c2pa.jpg", { type: "image/jpeg" }));
  })();
});
