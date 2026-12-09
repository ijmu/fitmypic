# Changelog

## 2026-12-10 — Peer redesign (peer-images-20261210)

Structure and presentation changes only; encoding/compression logic and ad
placement are unchanged. The tool now sits in the first screen, results show
measured before/after sizes, and the upload → download path carries no ads.

### GA4 funnel events

- `tool_file_added` — a usable file entered a tool (params: `file_count`, `source` = file/paste/sample, `tool_page`).
- `tool_completed` — a measured result was produced (params: `output_format`, `target_mode` where applicable).
- `tool_download` — a download started (params: `download_type` = single/zip).
- `sample_click` — a built-in sample was requested.
- `compare_drag` — the Before/After slider was dragged (param: final `split` percent).

No file names or file contents are ever sent to analytics.

### Baseline definitions (from launch)

- Completion rate = `tool_download` events ÷ `tool_file_added` events.
- Drop rate = `tool_file_added` events ÷ tool page views.
- First baseline is read after 7 days of same-definition data; if a tool page
  has under 300 weekly views, the window extends to 14 days.

### Keep / rollback decision lines

- Keep an item when, over 7 days of same-definition comparison, drop rate is
  up at least 15% relatively or completion rate is up at least 10% relatively.
- Roll back an item when engagement rate falls more than 5 percentage points.
- Sample too small (tool page under 300 weekly views) → extend to 14 days
  before judging. Rollbacks are per item, never bundled.
