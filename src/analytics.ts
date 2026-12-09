// GA4 tool-funnel events (peer redesign 2026-12-10).
// Privacy: never sends file names or file contents — only coarse buckets.
type GtagFn = (command: string, action: string, params?: Record<string, unknown>) => void;
export function trackTool(event: string, params: Record<string, unknown> = {}): void {
  try {
    const w = window as unknown as { gtag?: GtagFn; dataLayer?: unknown[] };
    const page = location.pathname.replace(/^\//, "").replace(/\.html$/, "") || "home";
    const payload = { tool_page: page, ...params };
    if (typeof w.gtag === "function") w.gtag("event", event, payload);
    else if (Array.isArray(w.dataLayer)) w.dataLayer.push(["event", event, payload]);
  } catch { /* analytics must never break the tool */ }
}
export function trackFileAdded(count: number, source = "file"): void {
  trackTool("tool_file_added", { file_count: count, source });
}
export function trackCompleted(params: Record<string, unknown> = {}): void {
  trackTool("tool_completed", params);
}
export function trackDownload(kind: "single" | "zip", params: Record<string, unknown> = {}): void {
  trackTool("tool_download", { download_type: kind, ...params });
}
export function trackSample(tool = ""): void {
  trackTool("sample_click", tool ? { tool } : {});
}
