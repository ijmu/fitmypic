#!/usr/bin/env python3
"""Sweep edits for fitmypic A6/A7: byline prefix on page-meta lines,
review-date bumps on revised pages, Funding Choices placeholder before the
AdSense loader, schema author rename, sitemap lastmod bumps."""
import pathlib, re

ROOT = pathlib.Path.home() / "workspace/tool-sites/fitmypic"
REVISED = {
    "batch-compress.html", "image-size-checker.html", "resize-image-for-youtube.html",
    "resize-image-to-1024x1024.html", "index.html", "guides.html",
    "image-output-testing.html", "form-rejected-photo.html", "compress-image.html",
    "compress-image-to-50kb.html", "compress-image-to-100kb.html", "image-resizer.html",
    "remove-background-from-image.html", "resize-image-for-passport-photo.html",
    "jpeg-quality-benchmark.html", "resize-algorithms-guide.html", "contact.html",
    "about.html", "privacy.html",
}
CMP_COMMENT = ('<!-- Google Funding Choices CMP: paste the AdSense Privacy & messaging '
               'tag here once the GDPR message is published (see scripts/ADSENSE-CHECKLIST.md). '
               'Consent Mode v2 defaults above already deny ad/analytics storage until consent. -->\n    ')

for p in sorted(ROOT.glob("*.html")):
    html = p.read_text(encoding="utf-8")
    orig = html
    if "Funding Choices CMP" not in html and "adsbygoogle.js" in html:
        html = re.sub(r'(<script[^>]*adsbygoogle\.js)', CMP_COMMENT + r"\1", html, count=1)
        if "Funding Choices CMP" not in html:
            html = html.replace('<script\n      async\n      src="https://pagead2.googlesyndication.com',
                                CMP_COMMENT + '<script\n      async\n      src="https://pagead2.googlesyndication.com', 1)
    html = html.replace('<p class="page-meta">Last reviewed:',
                        '<p class="page-meta">By the <a href="./about.html">FitMyPic Editorial Team</a> · Last reviewed:')
    if p.name in REVISED:
        html = html.replace("Last reviewed: 8 October 2026", "Last reviewed: 8 December 2026")
        html = html.replace("Last reviewed: 7 November 2026", "Last reviewed: 8 December 2026")
        html = html.replace("<span>Last reviewed 2026-10-22</span>", "<span>Last reviewed 2026-12-08</span>")
        html = html.replace("<span>Last reviewed 2026-11-07</span>", "<span>Last reviewed 2026-12-08</span>")
        html = html.replace('"author": {"@type": "Organization", "name": "FitMyPic Editorial", "url": "https://fitmypic.com/editorial-standards.html"}',
                            '"author": {"@type": "Organization", "name": "FitMyPic Editorial Team", "url": "https://fitmypic.com/about.html"}')
        html = html.replace('"author": {"@type": "Organization", "name": "FitMyPic", "url": "https://fitmypic.com/"}',
                            '"author": {"@type": "Organization", "name": "FitMyPic Editorial Team", "url": "https://fitmypic.com/about.html"}')
        for d in ("2026-10-08", "2026-10-22", "2026-11-07"):
            html = html.replace(f'"dateModified": "{d}"', '"dateModified": "2026-12-08"')
    if html != orig:
        p.write_text(html, encoding="utf-8")
        print("edited", p.name)

sm = ROOT / "sitemap.xml"
s = sm.read_text(encoding="utf-8")
for name in REVISED:
    loc = "https://www.fitmypic.com/" if name == "index.html" else f"https://www.fitmypic.com/{name}"
    pat = re.compile(r"(<loc>" + re.escape(loc) + r"</loc>\s*<lastmod>)[^<]+(</lastmod>)")
    s2 = pat.sub(r"\g<1>2026-12-08\g<2>", s)
    if s2 != s:
        print("sitemap bumped", name)
        s = s2
sm.write_text(s, encoding="utf-8")
print("done")
