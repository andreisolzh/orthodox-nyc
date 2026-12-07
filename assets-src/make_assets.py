"""Makes the site's icons and link-preview image into ../docs.

Run once (the weekly update does not need it):  python3 make_assets.py
Needs Playwright with Chromium, Pillow, and the @fontsource fonts in node_modules.
"""
import base64
import pathlib
from PIL import Image
from playwright.sync_api import sync_playwright

HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE.parent / "docs"
OUT.mkdir(exist_ok=True)

BAND = "#7a1520"
GOLD = "#d9b35f"


def cross(x, y, s, bold=1.0):
    """Three-bar cross from the masthead (24 x 42 units), placed at x,y with scale s."""
    v, t, m, f = 3 * bold, 2.6 * bold, 3 * bold, 3 * bold
    return (
        f'<g transform="translate({x} {y}) scale({s})" fill="{GOLD}">'
        f'<rect x="{12 - v / 2}" y="0" width="{v}" height="42"/>'
        f'<rect x="6" y="{6.3 - t / 2}" width="12" height="{t}"/>'
        f'<rect x="1" y="{13.5 - m / 2}" width="22" height="{m}"/>'
        f'<line x1="3.5" y1="28.5" x2="20.5" y2="34.5" stroke="{GOLD}" stroke-width="{f}"/>'
        "</g>"
    )


def icon_svg(rounded=True, bold=1.0):
    s = 1.12
    w, h = 24 * s, 42 * s
    bg = f'<rect width="64" height="64" rx="{14 if rounded else 0}" fill="{BAND}"/>'
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'
        + bg
        + cross(round((64 - w) / 2, 2), round((64 - h) / 2, 2), s, bold)
        + "</svg>"
    )


def font_face(family, weight, file):
    data = base64.b64encode((HERE / "node_modules/@fontsource" / file).read_bytes()).decode()
    return (
        f"@font-face{{font-family:'{family}';font-weight:{weight};font-style:normal;"
        f"src:url(data:font/woff2;base64,{data}) format('woff2')}}"
    )


FONTS = "".join(
    [
        font_face("Spectral", 600, "spectral/files/spectral-latin-600-normal.woff2"),
        font_face("Inter", 400, "inter/files/inter-latin-400-normal.woff2"),
        font_face("Inter", 600, "inter/files/inter-latin-600-normal.woff2"),
    ]
)

OG_HTML = f"""<!DOCTYPE html><html><head><meta charset="utf-8"><style>
{FONTS}
*{{box-sizing:border-box}}
html,body{{margin:0;width:1200px;height:630px;background:{BAND};overflow:hidden}}
.wrap{{position:absolute;inset:0;padding:84px 96px;display:flex;gap:64px;align-items:center}}
svg{{flex:none;width:150px;height:262px}}
h1{{margin:0;color:#fff;font:600 118px/1 Spectral,serif;letter-spacing:-.02em}}
p{{margin:26px 0 0;color:#f4dcdd;font:400 36px/1.35 Inter,sans-serif;max-width:820px}}
.url{{position:absolute;left:96px;bottom:60px;color:{GOLD};font:600 30px/1 Inter,sans-serif;letter-spacing:.01em}}
</style></head><body><div class="wrap">
<svg viewBox="0 0 24 42">{cross(0, 0, 1)}</svg>
<div><h1>Orthodox NYC</h1><p>Service times at every Orthodox church in the five boroughs, day by day</p></div>
</div><div class="url">orthodoxnyc.org</div></body></html>"""


def main():
    (OUT / "icon.svg").write_text(icon_svg(rounded=True) + "\n")
    with sync_playwright() as pw:
        browser = pw.chromium.launch()

        def render_square(svg, size, path):
            page = browser.new_page(viewport={"width": size, "height": size})
            page.set_content(
                f'<html><body style="margin:0;background:transparent">'
                f'<img src="data:image/svg+xml;base64,{base64.b64encode(svg.encode()).decode()}" '
                f'width="{size}" height="{size}" style="display:block"></body></html>'
            )
            page.screenshot(path=str(path), omit_background=True)
            page.close()

        render_square(icon_svg(rounded=False), 180, OUT / "apple-touch-icon.png")
        render_square(icon_svg(rounded=False), 192, OUT / "icon-192.png")
        render_square(icon_svg(rounded=False), 512, OUT / "icon-512.png")
        tmp = HERE / "favicon-256.png"
        render_square(icon_svg(rounded=True, bold=1.45), 256, tmp)
        Image.open(tmp).save(OUT / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])

        page = browser.new_page(viewport={"width": 1200, "height": 630})
        page.set_content(OG_HTML)
        page.wait_for_timeout(300)
        page.screenshot(path=str(OUT / "og.png"))
        page.close()
        browser.close()
    print("assets written to", OUT)


if __name__ == "__main__":
    main()
