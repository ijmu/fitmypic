// Peer-redesign UI layer (2026-12-10): dropzone microcopy, target-KB preset
// chips, Before/After compare slider, mobile sticky download bar.
// Pure presentation — no encoding/compression logic lives here.
import { trackTool } from "./analytics";

const KB_PRESETS: Array<{ kb: number; label: string }> = [
  { kb: 10, label: "10 KB" }, { kb: 20, label: "20 KB" }, { kb: 50, label: "50 KB" },
  { kb: 100, label: "100 KB" }, { kb: 200, label: "200 KB" }, { kb: 500, label: "500 KB" },
  { kb: 1024, label: "1 MB" },
];

function initKbChips(): void {
  document.querySelectorAll<HTMLInputElement>("#targetSizeInput, #ctTarget, #taskTargetKb").forEach((input) => {
    if (input.dataset.chipsReady) return;
    input.dataset.chipsReady = "1";
    const wrap = document.createElement("div");
    wrap.className = "kb-chips";
    wrap.setAttribute("role", "group");
    wrap.setAttribute("aria-label", "Target size presets");
    const buttons = KB_PRESETS.map(({ kb, label }) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "kb-chip";
      b.textContent = label;
      b.dataset.kb = String(kb);
      b.addEventListener("click", () => {
        input.value = String(kb);
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
        sync();
      });
      wrap.append(b);
      return b;
    });
    const sync = (): void => {
      const value = Number(input.value);
      buttons.forEach((b) => b.classList.toggle("is-active", Number(b.dataset.kb) === value));
    };
    input.addEventListener("input", sync);
    input.insertAdjacentElement("afterend", wrap);
    sync();
  });
}

function initCompare(result: HTMLElement, original: HTMLElement, stage: HTMLElement, resultTab?: HTMLElement | null, originalTab?: HTMLElement | null): void {
  if (stage.dataset.compareReady) return;
  stage.dataset.compareReady = "1";
  stage.classList.add("compare-stage");
  original.classList.add("compare-original");
  result.classList.add("compare-result");
  const divider = document.createElement("div");
  divider.className = "compare-divider";
  divider.setAttribute("aria-hidden", "true");
  stage.append(divider);
  const bar = document.createElement("div");
  bar.className = "compare-controls";
  const range = document.createElement("input");
  range.type = "range";
  range.min = "0"; range.max = "100"; range.value = "50";
  range.className = "compare-range";
  range.setAttribute("aria-label", "Before and after comparison slider. Drag to reveal the original image.");
  const labels = document.createElement("div");
  labels.className = "compare-labels";
  labels.innerHTML = "<span>Original</span><span>Result</span>";
  bar.append(labels, range);
  stage.insertAdjacentElement("afterend", bar);
  let dragged = false;
  const apply = (value: number): void => {
    const pct = Math.min(100, Math.max(0, value));
    stage.style.setProperty("--compare-split", pct + "%");
    original.style.clipPath = `inset(0 ${100 - pct}% 0 0)`;
    range.value = String(pct);
    const showOriginal = pct > 0;
    if (showOriginal) { original.removeAttribute("hidden"); original.classList.remove("is-hidden"); }
    result.removeAttribute("hidden"); result.classList.remove("is-hidden");
  };
  range.addEventListener("input", () => { apply(Number(range.value)); dragged = true; });
  range.addEventListener("change", () => { if (dragged) trackTool("compare_drag", { split: Number(range.value) }); dragged = false; });
  stage.addEventListener("pointerdown", (event) => {
    const rect = stage.getBoundingClientRect();
    const move = (e: PointerEvent): void => { apply(((e.clientX - rect.left) / rect.width) * 100); dragged = true; };
    move(event);
    const up = (): void => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      if (dragged) trackTool("compare_drag", { split: Number(range.value) });
      dragged = false;
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  });
  resultTab?.addEventListener("click", () => apply(0));
  originalTab?.addEventListener("click", () => apply(100));
  apply(50);
}

function initCompares(): void {
  const pairs: Array<[string, string, string, string?, string?]> = [
    ["#previewCanvas", "#originalCanvas", ".preview-stage", "#resultPreviewBtn", "#originalPreviewBtn"],
    ["#transparentResult", "#transparentOriginal", ".transparent-stage", "#transparentResultTab", "#transparentOriginalTab"],
    ["#taskResult", "#taskOriginal", "#taskPreviewStage", "#taskResultTab", "#taskOriginalTab"],
  ];
  pairs.forEach(([r, o, s, rt, ot]) => {
    const result = document.querySelector<HTMLElement>(r);
    const original = document.querySelector<HTMLElement>(o);
    const stage = document.querySelector<HTMLElement>(s);
    if (result && original && stage) initCompare(result, original, stage, rt ? document.querySelector<HTMLElement>(rt) : null, ot ? document.querySelector<HTMLElement>(ot) : null);
  });
}

function initStickyBar(): void {
  const bar = document.createElement("div");
  bar.className = "sticky-download-bar";
  bar.hidden = true;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "primary-button";
  bar.append(btn);
  document.body.append(bar);
  let target: HTMLButtonElement | null = null;
  btn.addEventListener("click", () => { if (target) target.click(); });
  const refresh = (): void => {
    const zip = document.querySelector<HTMLButtonElement>("#zipBtn:not([hidden]), #batchZip:not([hidden])");
    const candidates = ["#downloadBtn", "#targetDownloadBtn", "#ctDownload", "#taskDownload", "#transparentDownload"]
      .map((s) => document.querySelector<HTMLButtonElement>(s))
      .filter((b): b is HTMLButtonElement => Boolean(b && !b.disabled && !b.hidden));
    target = zip && !zip.hidden ? zip : candidates[0] ?? null;
    if (!target) { if (!bar.hidden) bar.hidden = true; return; }
    // Guard every write: this refresh runs from a body-wide MutationObserver,
    // so an unconditional textContent/hidden write re-triggers itself forever.
    const label = target.textContent?.trim() || "Download";
    if (btn.textContent !== label) btn.textContent = label;
    if (bar.hidden) bar.hidden = false;
  };
  new MutationObserver(refresh).observe(document.body, { subtree: true, attributes: true, childList: true, attributeFilter: ["hidden", "disabled"] });
  refresh();
}

export function initPeerUi(): void {
  document.querySelectorAll<HTMLElement>(".dropzone, .transparent-dropzone").forEach((dz) => {
    if (dz.parentElement?.querySelector(".dropzone-micro")) return;
    const micro = document.createElement("p");
    micro.className = "dropzone-micro";
    micro.textContent = "0 bytes uploaded — processed locally in this tab · paste an image with Ctrl+V";
    dz.insertAdjacentElement("afterend", micro);
  });
  initKbChips();
  initCompares();
  initStickyBar();
}
