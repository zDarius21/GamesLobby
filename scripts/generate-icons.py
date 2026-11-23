"""
Genera le icone di GamesLobby in assets/.
Uso: python scripts/generate-icons.py
"""
import os
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.join(os.path.dirname(__file__), "..", "assets")
os.makedirs(ROOT, exist_ok=True)

S = 4  # supersampling per bordi morbidi
SIZE = 1024
INDIGO = (79, 70, 229)
VIOLET = (124, 58, 237)
AMBER = (245, 158, 11)
WHITE = (255, 255, 255)
GRID = (199, 210, 254)
TEXT = (67, 56, 202)


def font(px):
    for name in ("segoeuib.ttf", "arialbd.ttf", "DejaVuSans-Bold.ttf"):
        for base in (r"C:\Windows\Fonts", "/usr/share/fonts/truetype/dejavu"):
            p = os.path.join(base, name)
            if os.path.exists(p):
                return ImageFont.truetype(p, px)
    return ImageFont.load_default()


def gradient(w, h):
    img = Image.new("RGB", (w, h))
    px = img.load()
    for y in range(h):
        for x in range(w):
            t = (x + y) / (w + h)
            px[x, y] = tuple(int(INDIGO[i] + (VIOLET[i] - INDIGO[i]) * t) for i in range(3))
    return img


RED = (220, 38, 38)
GOLD = (245, 197, 24)
GOLD_DARK = (154, 52, 18)


def card_layer(size, w, h, kind):
    """Una carta bianca (w×h) disegnata al centro di un livello trasparente `size`×`size`."""
    layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    cx, cy = size / 2, size / 2
    x0, y0, x1, y1 = cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2
    d.rounded_rectangle((x0, y0, x1, y1), w * 0.12, fill=WHITE, outline=(203, 213, 225), width=max(2, int(w * 0.012)))
    if kind == "sudoku":
        g = w * 0.62
        gx0, gy0 = cx - g / 2, cy - g / 2
        cell = g / 3
        line = max(2, int(w * 0.02))
        d.rounded_rectangle((gx0, gy0, gx0 + g, gy0 + g), cell * 0.2, outline=GRID, width=line)
        for k in (1, 2):
            d.line((gx0 + k * cell, gy0, gx0 + k * cell, gy0 + g), fill=GRID, width=line)
            d.line((gx0, gy0 + k * cell, gx0 + g, gy0 + k * cell), fill=GRID, width=line)
        f = font(int(cell * 0.75))
        for (c, r), t in {(0, 0): "5", (2, 0): "3", (1, 1): "7", (0, 2): "9", (2, 2): "8"}.items():
            d.text((gx0 + c * cell + cell / 2, gy0 + r * cell + cell / 2), t, font=f, fill=AMBER if t == "7" else TEXT, anchor="mm")
    elif kind == "heart":
        cx = cx + w * 0.17  # sul lato visibile (la carta davanti copre l'altro)
        r = w * 0.13
        hy = cy - h * 0.06
        d.ellipse((cx - 2 * r, hy - r, cx, hy + r), fill=RED)
        d.ellipse((cx, hy - r, cx + 2 * r, hy + r), fill=RED)
        d.polygon([(cx - 2 * r + r * 0.12, hy + r * 0.35), (cx + 2 * r - r * 0.12, hy + r * 0.35), (cx, hy + r * 2.6)], fill=RED)
    else:  # denaro
        cx = cx - w * 0.17
        r = w * 0.24
        d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=GOLD, outline=GOLD_DARK, width=max(2, int(w * 0.03)))
        r2 = r * 0.62
        d.ellipse((cx - r2, cy - r2, cx + r2, cy + r2), fill=RED, outline=GOLD_DARK, width=max(2, int(w * 0.02)))
        r3 = r * 0.28
        d.ellipse((cx - r3, cy - r3, cx + r3, cy + r3), fill=GOLD)
    return layer


def draw_mark(canvas, cx, cy, scale, mono=False):
    """Ventaglio di tre carte: denari (sinistra), cuori (destra), sudoku (davanti). `scale` = ampiezza."""
    size = canvas.size[0]
    w, h = scale * 0.5, scale * 0.72
    shadow = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    for angle, kind, dx in ((20, "coin", -0.24), (-20, "heart", 0.24), (0, "sudoku", 0)):
        layer = card_layer(size, w, h, kind)
        if mono:
            alpha = layer.split()[3]
            layer = Image.new("RGBA", layer.size, WHITE + (0,))
            layer.putalpha(alpha)
        layer = layer.rotate(angle, resample=Image.BICUBIC, center=(size / 2, size / 2 + h * 0.45))
        layer = layer.transform(layer.size, Image.AFFINE, (1, 0, -dx * scale, 0, 1, -(cy - size / 2)), resample=Image.BICUBIC)
        layer = layer.transform(layer.size, Image.AFFINE, (1, 0, -(cx - size / 2), 0, 1, 0), resample=Image.BICUBIC)
        if not mono:
            sh = Image.new("RGBA", layer.size, (30, 27, 75, 0))
            sh.putalpha(layer.split()[3].point(lambda a: int(a * 0.45)))
            sh = sh.transform(sh.size, Image.AFFINE, (1, 0, 0, 0, 1, -scale * 0.03)).filter(ImageFilter.GaussianBlur(scale * 0.03))
            canvas.alpha_composite(sh)
        canvas.alpha_composite(layer)


def render(background, mark_ratio, name, size=SIZE):
    big = size * S
    if background == "gradient":
        canvas = gradient(size, size).resize((big, big), Image.BICUBIC).convert("RGBA")
    else:
        canvas = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    draw_mark(canvas, big / 2, big / 2 + big * 0.02, big * mark_ratio)
    out = canvas.resize((size, size), Image.LANCZOS)
    out.save(os.path.join(ROOT, name))
    print("scritto", name)


# Icona principale (iOS / store): sfondo pieno.
render("gradient", 0.62, "icon.png")
# Android adaptive: solo il disegno, dentro la zona sicura (~66% centrale).
render("transparent", 0.56, "adaptive-icon.png")
# Splash: disegno su trasparente (lo sfondo lo mette expo-splash-screen).
render("transparent", 0.8, "splash-icon.png")
# Favicon piccola
render("gradient", 0.62, "favicon.png", size=192)


def notification_icon(size=96):
    """Android: icona monocromatica bianca su trasparente (sagoma del ventaglio di carte)."""
    big = size * S
    img = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    draw_mark(img, big / 2, big / 2 + big * 0.06, big * 0.72, mono=True)
    img.resize((size, size), Image.LANCZOS).save(os.path.join(ROOT, "notification-icon.png"))
    print("scritto notification-icon.png")


notification_icon()
