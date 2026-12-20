#!/usr/bin/env python3
"""Draws the app icons into public/icons. Run: uv run --with pillow python scripts/make_icons.py

Replace these with your own artwork any time; keep the same file names.
"""
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "public" / "icons"
BACKGROUND = (15, 21, 18)     # near-black green, matches theme_color
ACCENT = (74, 222, 128)       # the app's green


def dumbbell(size: int, scale: float) -> Image.Image:
    """A dumbbell on a dark square. `scale` shrinks the drawing (maskable icons need a safe margin)."""
    image = Image.new("RGB", (size, size), BACKGROUND)
    draw = ImageDraw.Draw(image)
    c = size / 2
    u = size * scale / 16  # one grid unit

    def box(x0, y0, x1, y1, radius):
        draw.rounded_rectangle((c + x0 * u, c + y0 * u, c + x1 * u, c + y1 * u), radius=radius * u, fill=ACCENT)

    box(-4.2, -0.9, 4.2, 0.9, 0.6)      # bar
    box(-5.6, -3.6, -3.6, 3.6, 0.8)     # inner plates
    box(3.6, -3.6, 5.6, 3.6, 0.8)
    box(-7.0, -2.4, -5.9, 2.4, 0.5)     # outer plates
    box(5.9, -2.4, 7.0, 2.4, 0.5)
    return image


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    dumbbell(192, 0.82).save(OUT / "icon-192.png", optimize=True)
    dumbbell(512, 0.82).save(OUT / "icon-512.png", optimize=True)
    dumbbell(512, 0.58).save(OUT / "icon-maskable-512.png", optimize=True)
    dumbbell(180, 0.78).save(OUT / "apple-touch-icon.png", optimize=True)
    print("wrote", sorted(p.name for p in OUT.glob("*.png")))


if __name__ == "__main__":
    main()
