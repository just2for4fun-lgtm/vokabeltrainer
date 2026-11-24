"""Erzeugt die App-Icons (PNG) in icons/. Aufruf: python tools/make-icons.py
Motiv: zwei gestapelte Karteikarten, vorne ein "Ā" (Makron = langer lateinischer Vokal)."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "icons"
ACCENT = (53, 88, 122)        # --accent hell
BACK_CARD = (111, 156, 196)   # --accent dunkel
CARD = (255, 255, 255)
INK = (27, 34, 44)
FONT_CANDIDATES = ["C:/Windows/Fonts/segoeuib.ttf", "C:/Windows/Fonts/arialbd.ttf",
                   "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"]

def font(size):
    for f in FONT_CANDIDATES:
        if Path(f).exists():
            return ImageFont.truetype(f, size)
    return ImageFont.load_default()

def draw_icon(size, safe=1.0, rounded=True):
    S = size * 4  # Supersampling für glatte Kanten
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if rounded:
        d.rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.22), fill=ACCENT)
    else:
        d.rectangle([0, 0, S, S], fill=ACCENT)
    # Inhalt in einem zentrierten Bereich (für maskable kleiner)
    c = S / 2
    w = S * 0.50 * safe
    hgt = S * 0.62 * safe
    off = S * 0.06 * safe
    r = int(S * 0.06 * safe)
    # hintere Karte, leicht versetzt
    d.rounded_rectangle([c - w/2 + off, c - hgt/2 - off, c + w/2 + off, c + hgt/2 - off], radius=r, fill=BACK_CARD)
    # vordere Karte
    d.rounded_rectangle([c - w/2 - off*0.6, c - hgt/2 + off*0.6, c + w/2 - off*0.6, c + hgt/2 + off*0.6], radius=r, fill=CARD)
    f = font(int(S * 0.40 * safe))
    cx, cy = c - off*0.6, c + off*0.6
    d.text((cx, cy + S*0.02*safe), "Ā", font=f, fill=INK, anchor="mm")
    return img.resize((size, size), Image.LANCZOS)

OUT.mkdir(exist_ok=True)
draw_icon(192).save(OUT / "icon-192.png")
draw_icon(512).save(OUT / "icon-512.png")
draw_icon(512, safe=0.78, rounded=False).save(OUT / "icon-maskable-512.png")
draw_icon(180, rounded=False).convert("RGB").save(OUT / "apple-touch-icon.png")
draw_icon(32).save(OUT / "favicon-32.png")
print("Icons geschrieben nach", OUT)
