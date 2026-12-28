# Makes every Skilido icon and logo file from the official logo, web/public/skilido.webp.
# The K is cut out of that picture pixel for pixel: nothing is traced or redrawn, and it is only ever scaled evenly.
#   python3 hosting/brand-assets.py                    HQ's files
#   python3 hosting/brand-assets.py <website folder>   also the website's icons and its white and email logos
# Needs Pillow. Safe to run again.
import base64, io, pathlib, sys
from PIL import Image

HQ = pathlib.Path(__file__).resolve().parent.parent
PUBLIC = HQ / "web" / "public"
SITE = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None
WHITE = (255, 255, 255, 255)


def parts(alpha, least=20):
    """The connected shapes of the picture, as lists of (x, y)."""
    w, h = alpha.size
    a, seen, out = alpha.load(), set(), []
    for y in range(h):
        for x in range(w):
            if a[x, y] < least or (x, y) in seen:
                continue
            todo, shape = [(x, y)], []
            seen.add((x, y))
            while todo:
                px, py = todo.pop()
                shape.append((px, py))
                for q in ((px + i, py + j) for i in (-1, 0, 1) for j in (-1, 0, 1)):
                    if 0 <= q[0] < w and 0 <= q[1] < h and q not in seen and a[q] >= least:
                        seen.add(q)
                        todo.append(q)
            out.append(shape)
    return out


def cut_k(logo):
    """The K with its orange dot (the K is a figure; the dot is its head). A plain crop would take part of the "i",
    which the K's arm hangs over, so the K is picked by its shapes: the two that start between columns 195 and 300."""
    alpha = logo.getchannel("A")
    shapes = [s for s in parts(alpha) if len(s) > 20]
    mine = [s for s in shapes if 195 <= min(x for x, _ in s) < 300]
    if len(mine) != 2:
        raise SystemExit(f"Expected the K and its dot, found {len(mine)} shapes. Has the logo changed?")
    keep = {p for s in mine for p in s}
    others = {p for s in shapes for p in s} - keep
    for _ in range(2):  # the soft edge around the K
        keep |= {(x + i, y + j) for x, y in keep for i in (-1, 0, 1) for j in (-1, 0, 1)
                 if 0 <= x + i < logo.width and 0 <= y + j < logo.height and (x + i, y + j) not in others}
    mask = Image.new("L", logo.size, 0)
    m, a = mask.load(), alpha.load()
    for p in keep:
        if a[p] >= 4:
            m[p] = a[p]
    k = logo.copy()
    k.putalpha(mask)
    return k.crop(mask.getbbox())


def scaled(im, height):
    """Evenly scaled to this height."""
    size = (round(im.width * height / im.height), height)
    return im.convert("RGBa").resize(size, Image.LANCZOS).convert("RGBA")


def icon(k, side, part):
    """The K centred on a white tile, `part` of the tile high, never enlarged past 1.5 times."""
    mark = scaled(k, min(round(side * part), int(k.height * 1.5)))
    tile = Image.new("RGBA", (side, side), WHITE)
    tile.alpha_composite(mark, ((side - mark.width) // 2, (side - mark.height) // 2))
    return tile.convert("RGB")


def save(im, path, **how):
    im.save(path, **(how or {"optimize": True}))
    print(path.name, f"{im.width}x{im.height}")


def cleared(path):
    """Removes the faint haze: anything nearly see-through becomes fully see-through."""
    im = Image.open(path).convert("RGBA")
    im.putalpha(im.getchannel("A").point(lambda v: 0 if v < 20 else v))
    return im


def base64_png(path_or_bytes):
    data = path_or_bytes if isinstance(path_or_bytes, bytes) else path_or_bytes.read_bytes()
    return "data:image/png;base64," + base64.b64encode(data).decode()


logo = Image.open(PUBLIC / "skilido.webp").convert("RGBA")
k = cut_k(logo)
print(f"K cut: {k.width}x{k.height}")

for name, side, part in (("mark", 128, .62), ("favicon-32", 32, .62), ("apple-touch-icon", 180, .62),
                         ("icon-192", 192, .62), ("icon-512", 512, .62), ("icon-maskable-512", 512, .50)):
    save(icon(k, side, part), PUBLIC / f"{name}.png")

# The white logo (for dark backgrounds) and the email one. With a website folder they are taken from there and both places are written.
for name, how in (("skilido-light.webp", {"lossless": True, "quality": 100, "method": 6, "exact": True}),
                  ("skilido-email.png", {"optimize": True})):
    source = SITE / "assets" / "brand" / name if SITE else PUBLIC / name
    if not source.exists():
        raise SystemExit(f"{name} is not here yet: run once with the website folder.")
    clean = cleared(source)
    for target in [PUBLIC / name] + ([source] if SITE else []):
        save(clean, target, **how)

# The picture shown when a hiring link is shared: the official white logo where the old icon and typed name were.
og = Image.open(PUBLIC / "og-hiring.png").convert("RGB")
ground = og.getpixel((5, 5))
og.paste(ground, (60, 50, 460, 190))
wordmark = scaled(cleared(PUBLIC / "skilido-light.webp"), 96)
og.paste(wordmark, (80, 70), wordmark)
save(og, PUBLIC / "og-hiring.png")

# The server's copies, so the hosted server needs no files beside it.
png = io.BytesIO()
logo.save(png, "PNG", optimize=True)
(HQ / "server" / "logo.ts").write_text(
    "// Written by hosting/brand-assets.py from the official logo. Kept as text so the hosted server needs no files beside it.\n"
    "// LOGO: the K on a white tile (web/public/mark.png). WORDMARK: the whole official logo, 900x268, on nothing.\n"
    f'export const LOGO = "{base64_png(PUBLIC / "mark.png")}";\n'
    f'export const WORDMARK = "{base64_png(png.getvalue())}";\n')
print("server/logo.ts")

if SITE:
    app = SITE / "assets" / "app"
    for name, side, part in (("favicon-32", 32, .62), ("apple-touch-icon", 180, .62), ("icon-192", 192, .62),
                             ("icon-512", 512, .62), ("icon-1024", 1024, .62), ("icon-maskable-512", 512, .50)):
        save(icon(k, side, part), app / f"{name}.png")
    save(icon(k, 192, .62), SITE / "infographic" / "icon-192.png")
