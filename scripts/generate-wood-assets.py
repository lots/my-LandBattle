"""Bake the 3-D view's Phase-1 wood atlas + printed ink decals.

Run from the repository root with Pillow + numpy available:
    python scripts/generate-wood-assets.py

Outputs are intentionally committed (src/assets/wood/*.png) so the browser
does not pay procedural-noise generation cost at runtime.
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageEnhance, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "src/assets/wood"
INK = OUT / "ink"
INK.mkdir(parents=True, exist_ok=True)


def wood_field(w: int, h: int, seed: int = 7) -> np.ndarray:
    r = np.random.default_rng(seed)
    u, v = np.meshgrid(
        np.linspace(0, 1, w, endpoint=False),
        np.linspace(0, 1, h, endpoint=False),
    )
    field = np.zeros((h, w), float)
    # Wavy long grain: high across-width frequency, low along-length frequency.
    for i in range(26):
        kx = r.integers(3, 26)
        ky = r.choice([0, 1, 2, 3])
        amp = (0.7 + r.random() * 1.7) / (1 + i * 0.10)
        phase = r.random() * np.pi * 2
        wobble = 0.65 * np.sin(
            2 * np.pi * (ky * v + r.random())
        ) + 0.25 * np.sin(2 * np.pi * ((ky + 1) * v + r.random()))
        field += amp * np.sin(2 * np.pi * (kx * u + phase) + wobble * 2)
    for _ in range(70):
        kx = r.integers(28, 150)
        ky = r.choice([0, 1])
        field += (0.15 + r.random() * 0.45) * np.sin(
            2 * np.pi * (kx * u + ky * v + r.random())
        )
    field += 0.9 * np.sin(
        2 * np.pi * (u + 0.3 * np.sin(2 * np.pi * v) + 0.2)
    )
    field += 0.5 * np.cos(2 * np.pi * (u * 2 + v * 0.4 + r.random()))
    field = (field - field.min()) / (field.max() - field.min())
    return np.clip((field - 0.5) * 1.15 + 0.5, 0, 1)


def colorize(field: np.ndarray, lo: tuple, hi: tuple) -> Image.Image:
    lo_a = np.array(lo, float)
    hi_a = np.array(hi, float)
    arr = lo_a[None, None, :] * (1 - field[..., None]) + hi_a[None, None, :] * field[
        ..., None
    ]
    return Image.fromarray(np.clip(arr, 0, 255).astype("uint8"), "RGB")


tile_field = wood_field(640, 640, seed=7)
board_field = wood_field(1280, 2560, seed=7)

board = colorize(board_field, (136, 102, 62), (215, 180, 128))
board = ImageEnhance.Contrast(
    Image.blend(board, board.filter(ImageFilter.GaussianBlur(2.4)), 0.48)
).enhance(0.92)
board.save(OUT / "boardwood.png", optimize=True)

for name, lo, hi in [
    ("redwood.png", (72, 22, 19), (169, 62, 48)),
    ("bluewood.png", (12, 28, 40), (61, 93, 111)),
]:
    colorize(tile_field, lo, hi).save(OUT / name, optimize=True)

# Existing shield insignia -> transparent one-colour warm-ink block-print stamps.
for src in sorted((ROOT / "src/assets/insignia").glob("*.png")):
    arr = np.asarray(Image.open(src).convert("RGBA")).astype(float) / 255.0
    alpha = arr[..., 3]
    lum = 0.2126 * arr[..., 0] + 0.7152 * arr[..., 1] + 0.0722 * arr[..., 2]
    detail = np.clip((lum - 0.06) / 0.72, 0, 1)
    ink_alpha = np.clip(alpha * (0.52 + 0.48 * detail), 0, 1)
    ink = np.concatenate(
        [
            (0.94 + 0.05 * detail)[..., None],
            (0.85 + 0.08 * detail)[..., None],
            (0.68 + 0.12 * detail)[..., None],
            ink_alpha[..., None],
        ],
        axis=-1,
    )
    Image.fromarray(np.clip(ink * 255, 0, 255).astype("uint8"), "RGBA").save(
        INK / src.name, optimize=True
    )

print("wood assets written to", OUT)
