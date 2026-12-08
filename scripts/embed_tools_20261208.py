#!/usr/bin/env python3
"""Embed the compress/resize tool into fitmypic tool pages (A5) and the
transparent tool into remove-background (A5), with body presets + scripts."""
import pathlib

ROOT = pathlib.Path.home() / "workspace/tool-sites/fitmypic"

CT_MARKUP = """
          <section class="tool-embed" aria-labelledby="ct-title">
            <h2 id="ct-title">{title}</h2>
            <div class="ct-grid">
              <div class="ct-controls">
                <div id="ctDropzone" class="transparent-dropzone" tabindex="0" role="button" aria-label="Choose or drop an image">
                  <input id="ctFile" type="file" accept="image/jpeg,image/png,image/webp" />
                  <span class="upload-mark" aria-hidden="true">+</span>
                  <strong>Choose an image</strong>
                  <span>JPG, PNG, or WebP &middot; drop a file here</span>
                </div>
                <div id="ctSizeFields" class="ct-fields">
                  <label>Width (px)<input id="ctWidth" type="number" min="1" max="12000" /></label>
                  <label>Height (px)<input id="ctHeight" type="number" min="1" max="12000" /></label>
                </div>
                <div class="ct-fields">
                  <label>Format<select id="ctFormat"><option value="image/jpeg" selected>JPG</option><option value="image/webp">WebP</option><option value="image/png">PNG</option></select></label>
                  <label>Target size (KB, optional)<input id="ctTarget" type="number" min="1" placeholder="e.g. 200" /></label>
                </div>
                <label>Quality<div class="range-line"><input id="ctQuality" type="range" min="5" max="100" value="85" /><output id="ctQualityValue">85</output></div></label>
                <div class="transparent-actions">
                  <button id="ctRun" type="button" disabled>{run_label}</button>
                  <button id="ctDownload" type="button" disabled>Download result</button>
                  <button id="ctReset" type="button">Start over</button>
                </div>
                <p id="ctStatus" class="transparent-status" role="status">Choose an image to begin. Everything runs in your browser; nothing is uploaded.</p>
              </div>
              <div class="ct-preview">
                <img id="ctPreview" alt="Preview of the selected image" hidden />
                <div class="transparent-metrics">
                  <div><strong>Original</strong><span id="ctOriginalMetric">No image selected</span></div>
                  <div><strong>Measured output</strong><span id="ctOutputMetric">Measured after processing</span></div>
                </div>
              </div>
            </div>
          </section>
"""

PAGES = {
    "compress-image.html": ("compress", "", "Compress an image now", "Compress"),
    "compress-image-to-50kb.html": ("compress", ' data-ct-target-kb="50"', "Compress to 50 KB now", "Compress to 50 KB"),
    "compress-image-to-100kb.html": ("compress", ' data-ct-target-kb="100"', "Compress to 100 KB now", "Compress to 100 KB"),
    "image-resizer.html": ("resize", "", "Resize an image now", "Resize"),
}

for name, (mode, extra, title, run_label) in PAGES.items():
    p = ROOT / name
    html = p.read_text(encoding="utf-8")
    if "ctDropzone" in html:
        print("skip (already embedded)", name)
        continue
    html = html.replace("<body>", f'<body data-ct-mode="{mode}"{extra}>', 1)
    marker = '<div class="prose">'
    if marker in html:
        html = html.replace(marker, CT_MARKUP.format(title=title, run_label=run_label) + "          " + marker, 1)
    else:
        marker2 = '<section aria-labelledby="measured-title">'
        assert marker2 in html, name
        html = html.replace(marker2, '<section aria-labelledby="ct-title">' + CT_MARKUP.format(title=title, run_label=run_label) + "</section>\n\n      " + marker2, 1)
    html = html.replace("</body>", '    <script type="module" src="./src/compress-tool.ts"></script>\n  </body>', 1)
    p.write_text(html, encoding="utf-8")
    print("embedded", name)

# --- remove-background: transparent tool panel copied from index markup ---
index = (ROOT / "index.html").read_text(encoding="utf-8")
start = index.index('<div class="transparent-grid">')
end = index.index("<!-- Resize & compress panel -->")
panel = index[start:end].strip()
panel = panel.rsplit("</div>", 1)[0].strip()  # drop panelBackground closing div
rb = ROOT / "remove-background-from-image.html"
html = rb.read_text(encoding="utf-8")
if "transparentDropzone" not in html:
    marker = '<div class="prose">'
    assert marker in html
    block = ('\n          <section class="tool-embed" aria-labelledby="rb-title">'
             '\n            <h2 id="rb-title">Remove a solid background now</h2>\n'
             + panel + "\n          </section>\n")
    html = html.replace(marker, block + "          " + marker, 1)
    html = html.replace("</body>", '    <script type="module" src="./src/transparent-tool.ts"></script>\n  </body>', 1)
    rb.write_text(html, encoding="utf-8")
    print("embedded remove-background-from-image.html")
else:
    print("skip remove-background")
