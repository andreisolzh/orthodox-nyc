"""Makes the site's icons and link-preview image into ../docs.

Run once (the weekly update does not need it):  python3 make_assets.py
Needs Playwright with Chromium, Pillow, and the @fontsource fonts in node_modules.
"""
import base64
import math
import pathlib
from PIL import Image
from playwright.sync_api import sync_playwright

HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE.parent / "docs"
OUT.mkdir(exist_ok=True)

BAND = "#7a1520"
GOLD = "#d9b35f"


LOBES=[(1.6,0,3.0),(-1.0,-2.7,2.2),(-1.0,2.7,2.2)]
def bud(x,y,a,s):
    c,sn=math.cos(math.radians(a)),math.sin(math.radians(a))
    return ''.join(f'<circle cx="{x+s*(lx*c-ly*sn):.2f}" cy="{y+s*(lx*sn+ly*c):.2f}" r="{r*s:.2f}"/>' for lx,ly,r in LOBES)
def cross_svg(uid='c', cls='cross'):
    ang=19.4; cx,cy,half,hh=28,64,17,2.75
    c,sn=math.cos(math.radians(ang)),math.sin(math.radians(ang))
    pts=[(cx+px*c-py*sn, cy+px*sn+py*c) for px,py in [(-half,-hh),(half,-hh),(half,hh),(-half,hh)]]
    poly='<polygon points="'+' '.join(f'{x:.2f},{y:.2f}' for x,y in pts)+'"/>'
    dx,dy=half*c,half*sn
    shapes=''.join([
      '<rect x="25" y="9" width="6" height="74"/>','<rect x="17.5" y="15.5" width="21" height="5"/>',
      '<rect x="7" y="28" width="42" height="6"/>',poly,'<circle cx="28" cy="31" r="4.6"/>',
      bud(49,31,0,1),bud(7,31,180,1),bud(28,9,-90,1),bud(28,83,90,1),
      bud(38.5,18,0,.8),bud(17.5,18,180,.8),bud(cx+dx,cy+dy,ang,.88),bud(cx-dx,cy-dy,180+ang,.88)])
    return (f'<svg class="{cls}" viewBox="0 0 56 92" aria-hidden="true">'
      f'<defs><linearGradient id="{uid}" gradientUnits="userSpaceOnUse" x1="6" y1="4" x2="50" y2="88">'
      '<stop offset="0" stop-color="#fbe7a6"/><stop offset=".28" stop-color="#e3bd62"/><stop offset=".52" stop-color="#b98a35"/>'
      '<stop offset=".72" stop-color="#ecd081"/><stop offset="1" stop-color="#9c7024"/></linearGradient></defs>'
      f'<g fill="#3a2405" stroke="#3a2405" stroke-width="2" stroke-linejoin="round">{shapes}</g>'
      f'<g fill="url(#{uid})">{shapes}</g>'
      '<circle cx="28" cy="31" r="2.2" fill="#8f1b25" stroke="#f8e3a3" stroke-width=".7"/></svg>')

def icon_svg(rounded=True, bold=1.0):
    inner = cross_svg("ig").replace('<svg class="cross" viewBox="0 0 56 92" aria-hidden="true">', '').replace('</svg>', '')
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'
            f'<rect width="64" height="64" rx="{14 if rounded else 0}" fill="{BAND}"/>'
            f'<g transform="translate(12.2 5) scale(0.585)">{inner}</g></svg>')


def font_face(family, weight, file):
    data = base64.b64encode((HERE / "node_modules/@fontsource" / file).read_bytes()).decode()
    return (
        f"@font-face{{font-family:'{family}';font-weight:{weight};font-style:normal;"
        f"src:url(data:font/woff2;base64,{data}) format('woff2')}}"
    )


FONTS = "".join(
    [
        font_face("Cinzel", 700, "cinzel/files/cinzel-latin-700-normal.woff2"),
        font_face("Libre Franklin", 400, "libre-franklin/files/libre-franklin-latin-400-normal.woff2"),
        font_face("Libre Franklin", 600, "libre-franklin/files/libre-franklin-latin-600-normal.woff2"),
    ]
)
PHOTO = base64.b64encode((HERE.parent / "docs/assets/banner-1600.jpg").read_bytes()).decode()

OG_HTML = f"""<!DOCTYPE html><html><head><meta charset="utf-8"><style>
{FONTS}
*{{box-sizing:border-box}}
html,body{{margin:0;width:1200px;height:630px;overflow:hidden;background:{BAND}}}
.bg{{position:absolute;inset:0;background:url(data:image/jpeg;base64,{PHOTO}) center 62%/cover no-repeat}}
.bg::after{{content:"";position:absolute;inset:0;background:linear-gradient(0deg,rgba(122,21,32,.97) 0%,rgba(90,14,22,.72) 38%,rgba(40,6,10,.25) 75%,rgba(40,6,10,.1) 100%),linear-gradient(90deg,rgba(34,6,10,.55),rgba(34,6,10,0) 70%)}}
.wrap{{position:absolute;left:84px;right:84px;bottom:74px}}
.brand{{display:flex;align-items:center;gap:30px}}
.brand svg{{width:74px;height:122px;flex:none;filter:drop-shadow(0 3px 10px rgba(0,0,0,.5))}}
h1{{margin:0;color:#fff;font:700 104px/1 Cinzel,serif;letter-spacing:.03em;text-shadow:0 3px 24px rgba(0,0,0,.5)}}
p{{margin:26px 0 0;max-width:820px;color:#f8e9ea;font:400 34px/1.3 'Libre Franklin',sans-serif;text-shadow:0 2px 14px rgba(0,0,0,.5)}}
.url{{margin-top:22px;color:{GOLD};font:600 27px/1 'Libre Franklin',sans-serif;letter-spacing:.02em}}
</style></head><body><div class="bg"></div><div class="wrap">
<div class="brand">{cross_svg("og")}<h1>Orthodox NYC</h1></div>
<p>Service times at every Orthodox church in the five boroughs, day by day</p>
<div class="url">orthodoxnyc.org</div></div></body></html>"""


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
