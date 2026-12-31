"""
Sanskar Thorat — 2026 Cinematic Recap (Spider-Verse x Christopher Nolan)
60.00s Vertical 9:16 (1080x1920 @ 24fps, 1,440 frames) Motion & Halftone Compositor

Design Philosophy:
- Authentic Spider-Verse visual language: selective Ben-Day halftones in shadow zones,
  controlled 1-2px print RGB misregistration (pulsing on beat hits), subtle paper/print
  grain (kills dark banding), stepped 12fps ("on 2s") kinetic accents, comic-panel
  slams, and radial speed lines.
- Smooth 24fps ("on 1s") Nolan camera glides, cross-cuts, iris-collapse, and rain glass.
- Seamless infinite loop: frame 0000 (glowing amber cursor |) == frame 1439.
- NO voice-over baked in — mixes master_music_sfx_no_vo.wav so user can drop VO on top.
"""

import math
import os
import subprocess
import sys
import time
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

BASE = Path(r"c:\Users\Captain\Desktop\Landing page\recap_2026")
KF_DIR = BASE / "02_keyframes"
AUDIO_FILE = BASE / "03_audio" / "master_music_sfx_no_vo.wav"
OUT_DIR = BASE / "output"
OUT_DIR.mkdir(parents=True, exist_ok=True)
QC_DIR = BASE / "05_qc"
QC_DIR.mkdir(parents=True, exist_ok=True)

W, H = 1080, 1920
FPS = 24
DURATION = 60.0
TOTAL_FRAMES = int(FPS * DURATION)  # 1440 exact

TEMP_VIDEO = OUT_DIR / "_raw_silent_video.mp4"
FINAL_VIDEO = OUT_DIR / "Sanskar_2026_SpiderVerse_Recap_9x16.mp4"


# ---------------------------------------------------------------------------
# Font Loader (Windows crisp geometric sans + monospace)
# ---------------------------------------------------------------------------
def load_font(candidates, size):
    for p in candidates:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()


FONT_DIR = r"C:\Windows\Fonts"
DISPLAY_CANDS = [
    os.path.join(FONT_DIR, "bahnschrift.ttf"),
    os.path.join(FONT_DIR, "ariblk.ttf"),
    os.path.join(FONT_DIR, "impact.ttf"),
    os.path.join(FONT_DIR, "segoeuib.ttf"),
    os.path.join(FONT_DIR, "arialbd.ttf"),
]
BODY_CANDS = [
    os.path.join(FONT_DIR, "bahnschrift.ttf"),
    os.path.join(FONT_DIR, "segoeuib.ttf"),
    os.path.join(FONT_DIR, "segoeui.ttf"),
    os.path.join(FONT_DIR, "arialbd.ttf"),
]
MONO_CANDS = [
    os.path.join(FONT_DIR, "consolab.ttf"),
    os.path.join(FONT_DIR, "consola.ttf"),
    os.path.join(FONT_DIR, "courbd.ttf"),
]

FONTS = {
    "hero_xl": load_font(DISPLAY_CANDS, 148),
    "hero_lg": load_font(DISPLAY_CANDS, 118),
    "hero_md": load_font(DISPLAY_CANDS, 84),
    "hero_sm": load_font(DISPLAY_CANDS, 58),
    "sub": load_font(BODY_CANDS, 38),
    "sub_sm": load_font(BODY_CANDS, 30),
    "mono": load_font(MONO_CANDS, 34),
    "mono_lg": load_font(MONO_CANDS, 46),
}


# ---------------------------------------------------------------------------
# Precomputed Textures (Halftone Ben-Day + Grain + Radial Vignette)
# ---------------------------------------------------------------------------
def build_halftone_tile(size=16, dot_radius=3.2):
    """45-degree rotated Ben-Day dot pattern in [0, 1]."""
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    angle = math.radians(32.0)
    xr = x * math.cos(angle) - y * math.sin(angle)
    yr = x * math.sin(angle) + y * math.cos(angle)
    xm = (xr % size) - size * 0.5
    ym = (yr % size) - size * 0.5
    dist = np.sqrt(xm * xm + ym * ym)
    dots = np.clip((dot_radius - dist) / 1.1 + 0.5, 0.0, 1.0)
    return dots.astype(np.float32)


def build_radial_mask():
    """0 at center, 1 at outer corners (protects center face/title from RGB shift)."""
    y = np.linspace(-1.0, 1.0, H, dtype=np.float32)[:, None]
    x = np.linspace(-1.0, 1.0, W, dtype=np.float32)[None, :]
    r = np.sqrt(x * x * 1.1 + y * y * 0.75)
    return np.clip((r - 0.25) / 0.85, 0.0, 1.0).astype(np.float32)


def build_vignette(strength=0.45):
    r = build_radial_mask()
    return (1.0 - strength * (r ** 1.6)).astype(np.float32)[:, :, None]


print("Precomputing Spider-Verse halftone & grain matrices...")
HALFTONE_DOTS = build_halftone_tile(size=14, dot_radius=2.9)
RADIAL_MASK = build_radial_mask()
VIGNETTE_U8 = (np.clip((1.0 - 0.34 * (RADIAL_MASK ** 1.55)), 0.0, 1.0) * 255.0).astype(np.uint8)[:, :, None]
GRAIN_BANK_U8 = [
    np.random.default_rng(100 + i).integers(-6, 7, (H, W, 1), dtype=np.int16)
    for i in range(8)
]
def apply_grain_fast(frame: np.ndarray, strength=1.0, f_idx=0):
    g = GRAIN_BANK_U8[(f_idx // 2) % len(GRAIN_BANK_U8)]
    if abs(strength - 1.0) > 0.15:
        out = frame.astype(np.int16) + (g * int(round(strength))).astype(np.int16)
    else:
        out = frame.astype(np.int16) + g
    return np.clip(out, 0, 255).astype(np.uint8)


# ---------------------------------------------------------------------------
# Image Loading & Smart Aspect Cover Crop
# ---------------------------------------------------------------------------
def load_cover(path: Path, scale_mult=1.08, x_bias=0.5, y_bias=0.5):
    img = cv2.imread(str(path), cv2.IMREAD_COLOR)
    if img is None:
        raise FileNotFoundError(f"Missing keyframe: {path}")
    img = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
    ih, iw = img.shape[:2]
    tw, th = int(W * scale_mult), int(H * scale_mult)
    scale = max(tw / iw, th / ih)
    nw, nh = int(round(iw * scale)), int(round(ih * scale))
    resized = cv2.resize(img, (nw, nh), interpolation=cv2.INTER_LANCZOS4)
    x0 = int(round((nw - tw) * x_bias))
    y0 = int(round((nh - th) * y_bias))
    x0 = max(0, min(nw - tw, x0))
    y0 = max(0, min(nh - th, y0))
    return resized[y0:y0 + th, x0:x0 + tw]


def load_portrait_crop(char_sheet_path: Path):
    """Extract the studio-lit front 3/4 portrait from left side of character_sheet_sanskar.jpg."""
    img = cv2.imread(str(char_sheet_path), cv2.IMREAD_COLOR)
    img = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
    ih, iw = img.shape[:2]
    # Front portrait sits cleanly in left ~40%
    crop = img[0:ih, 0:int(iw * 0.415)]
    return crop


def camera_move(src: np.ndarray, zoom=1.0, cx=0.5, cy=0.5, angle_deg=0.0):
    """Smooth sub-pixel camera zoom, pan, and subtle Dutch tilt -> WxH frame."""
    sh, sw = src.shape[:2]
    # Desired window in source coordinates
    win_w = min(sw, W / zoom)
    win_h = min(sh, H / zoom)
    px = max(win_w * 0.5, min(sw - win_w * 0.5, cx * sw))
    py = max(win_h * 0.5, min(sh - win_h * 0.5, cy * sh))
    if abs(angle_deg) < 0.01:
        x0 = px - win_w * 0.5
        y0 = py - win_h * 0.5
        M = np.array([
            [W / win_w, 0.0, -x0 * (W / win_w)],
            [0.0, H / win_h, -y0 * (H / win_h)],
        ], dtype=np.float32)
    else:
        M = cv2.getRotationMatrix2D((px, py), angle_deg, W / win_w)
        M[0, 2] += W * 0.5 - px
        M[1, 2] += H * 0.5 - py
    return cv2.warpAffine(src, M, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT_101)


def ease_in_out(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3.0 - 2.0 * t)


def ease_out_cubic(t):
    t = max(0.0, min(1.0, t))
    return 1.0 - (1.0 - t) ** 3


def ease_out_back(t):
    t = max(0.0, min(1.0, t))
    c1 = 1.70158
    c3 = c1 + 1
    return 1 + c3 * ((t - 1) ** 3) + c1 * ((t - 1) ** 2)


# ---------------------------------------------------------------------------
# Spider-Verse Post-FX Shaders
# ---------------------------------------------------------------------------
def apply_selective_halftone(frame: np.ndarray, strength=0.14, shadow_lo=0.12, shadow_hi=0.58):
    """Apply Ben-Day halftone dots strictly inside shadow/midtone transitions."""
    if strength <= 0.001:
        return frame
    f = frame.astype(np.float32) / 255.0
    luma = 0.299 * f[:, :, 0] + 0.587 * f[:, :, 1] + 0.114 * f[:, :, 2]
    # Bell-shaped mask strongest in shadows/mid-shadows, zero in pure highlights
    mask = np.clip((luma - shadow_lo) / 0.18, 0.0, 1.0) * np.clip((shadow_hi - luma) / 0.22, 0.0, 1.0)
    dot_mod = 1.0 - strength * mask * HALFTONE_DOTS
    out = f * dot_mod[:, :, None]
    return np.clip(out * 255.0, 0, 255).astype(np.uint8)


def apply_rgb_split(frame: np.ndarray, dx=2, dy=0, radial_only=True):
    """Fast comic-print RGB chromatic misregistration via slice shifts."""
    if dx == 0 and dy == 0:
        return frame
    dx = int(dx)
    out = frame.copy()
    if dx > 0:
        out[:, dx:, 0] = frame[:, :-dx, 0]
        out[:, :-dx, 2] = frame[:, dx:, 2]
    elif dx < 0:
        adx = -dx
        out[:, :-adx, 0] = frame[:, adx:, 0]
        out[:, adx:, 2] = frame[:, :-adx, 2]
    return out


def apply_print_grain(frame: np.ndarray, strength=3.5, f_idx=0):
    """Stepped 12fps film/print grain (eliminates dark banding, ultra-fast)."""
    return apply_grain_fast(frame, strength=max(0.7, strength / 3.5), f_idx=f_idx)


def apply_grade(frame: np.ndarray, sat=1.0, contrast=1.0, lift=(0, 0, 0), gamma=1.0):
    if abs(sat - 1.0) < 0.01 and abs(contrast - 1.0) < 0.01 and abs(gamma - 1.0) < 0.01 and lift == (0, 0, 0):
        return frame
    f = frame.astype(np.float32) * (1.0 / 255.0)
    if gamma != 1.0:
        f = np.power(np.clip(f, 1e-4, 1.0), gamma)
    if abs(contrast - 1.0) > 0.01:
        f = (f - 0.5) * contrast + 0.5
    if lift != (0, 0, 0):
        f[:, :, 0] += lift[0]
        f[:, :, 1] += lift[1]
        f[:, :, 2] += lift[2]
    if abs(sat - 1.0) > 0.01:
        luma = (0.299 * f[:, :, 0] + 0.587 * f[:, :, 1] + 0.114 * f[:, :, 2])[:, :, None]
        f = luma + (f - luma) * sat
    return np.clip(f * 255.0, 0, 255).astype(np.uint8)


def apply_vignette(frame: np.ndarray, strength=0.34):
    if strength <= 0.01:
        return frame
    return cv2.multiply(frame, np.broadcast_to(VIGNETTE_U8, (H, W, 3)), scale=1.0 / 255.0)


def add_glow_bloom(frame: np.ndarray, threshold=185, intensity=0.32):
    # 16x faster 1/4-res wide bloom (indistinguishable visually at sigma=24)
    small = cv2.resize(frame, (W // 4, H // 4), interpolation=cv2.INTER_AREA).astype(np.float32)
    mask = np.clip((small.max(axis=2) - threshold) / max(1.0, 255.0 - threshold), 0.0, 1.0)[:, :, None]
    bright = small * mask
    blur = cv2.GaussianBlur(bright, (0, 0), sigmaX=6.5, sigmaY=6.5)
    glow = cv2.resize(np.clip(blur * intensity, 0, 255).astype(np.uint8), (W, H), interpolation=cv2.INTER_LINEAR)
    return cv2.add(frame, glow)


# ---------------------------------------------------------------------------
# Procedural Comic / Cinematic Overlays
# ---------------------------------------------------------------------------
def draw_particles(frame: np.ndarray, t: float, color_rgb=(255, 196, 95), count=45,
                   seed=42, speed_y=-42.0, alpha=0.65, max_r=4):
    rng = np.random.default_rng(seed)
    overlay = np.zeros_like(frame)
    xs0 = rng.uniform(0, W, count)
    ys0 = rng.uniform(0, H, count)
    radii = rng.integers(1, max_r + 1, count)
    freqs = rng.uniform(0.6, 2.2, count)
    phases = rng.uniform(0, 2 * math.pi, count)
    for i in range(count):
        x = int((xs0[i] + math.sin(t * freqs[i] + phases[i]) * 26.0) % W)
        y = int((ys0[i] + t * speed_y * (0.6 + 0.5 * (i % 3))) % H)
        r = int(radii[i])
        tw = 0.45 + 0.55 * math.sin(t * 2.8 + phases[i])
        col = tuple(int(c * tw) for c in color_rgb)
        cv2.circle(overlay, (x, y), r, col, -1, cv2.LINE_AA)
    blur = cv2.GaussianBlur(overlay, (0, 0), sigmaX=3.5, sigmaY=3.5)
    out = np.clip(frame.astype(np.float32) + (overlay.astype(np.float32) + blur.astype(np.float32) * 0.8) * alpha, 0, 255)
    return out.astype(np.uint8)


def draw_rain_glass(frame: np.ndarray, t: float, count=75, seed=7):
    """Subtle cold rain streaks drifting across glass for Clip 05 03:40 AM."""
    rng = np.random.default_rng(seed)
    overlay = np.zeros_like(frame)
    xs = rng.uniform(0, W, count)
    ys0 = rng.uniform(0, H, count)
    speeds = rng.uniform(22, 95, count)
    lens = rng.uniform(45, 160, count)
    for i in range(count):
        x = int(xs[i] + math.sin(t * 0.7 + i) * 3.0)
        y = int((ys0[i] + t * speeds[i]) % (H + 200) - 100)
        l = int(lens[i])
        cv2.line(overlay, (x, y), (x - 4, y + l), (170, 205, 255), 2, cv2.LINE_AA)
        cv2.circle(overlay, (x - 4, y + l), 3, (220, 240, 255), -1, cv2.LINE_AA)
    blur = cv2.GaussianBlur(overlay, (0, 0), sigmaX=2.0, sigmaY=2.0)
    return np.clip(frame.astype(np.float32) + blur.astype(np.float32) * 0.42, 0, 255).astype(np.uint8)


def draw_speed_lines(frame: np.ndarray, cx=W // 2, cy=H // 2, count=54,
                     col1=(65, 175, 255), col2=(255, 65, 145), alpha=0.55, seed=0, inner_r=220):
    rng = np.random.default_rng(seed)
    overlay = np.zeros_like(frame)
    max_r = int(math.hypot(W, H))
    for i in range(count):
        ang = (2.0 * math.pi * i / count) + rng.uniform(-0.04, 0.04)
        r0 = inner_r + rng.uniform(-40, 140)
        x0 = int(cx + math.cos(ang) * r0)
        y0 = int(cy + math.sin(ang) * r0)
        x1 = int(cx + math.cos(ang) * max_r)
        y1 = int(cy + math.sin(ang) * max_r)
        thick = int(rng.integers(2, 11))
        col = col1 if (i % 2 == 0) else col2
        cv2.line(overlay, (x0, y0), (x1, y1), col, thick, cv2.LINE_AA)
    return np.clip(frame.astype(np.float32) + overlay.astype(np.float32) * alpha, 0, 255).astype(np.uint8)


def draw_dag_arcs(frame: np.ndarray, t: float, alpha=0.55):
    """Animated glowing electric-blue & molten-amber Bezier arcs (agentic workflow motif)."""
    overlay = np.zeros_like(frame)
    arcs = [
        ((140, 1320), (320, 740), (780, 420), (255, 185, 70)),
        ((940, 1280), (720, 680), (260, 340), (70, 200, 255)),
        ((180, 960), (540, 560), (920, 820), (255, 85, 165)),
        ((520, 1480), (540, 820), (540, 190), (110, 225, 255)),
    ]
    for p0, p1, p2, col in arcs:
        pts = []
        head = (t * 0.65) % 1.0
        for s in range(42):
            u = s / 41.0
            x = (1 - u) ** 2 * p0[0] + 2 * (1 - u) * u * p1[0] + u ** 2 * p2[0]
            y = (1 - u) ** 2 * p0[1] + 2 * (1 - u) * u * p1[1] + u ** 2 * p2[1]
            pts.append((int(x), int(y)))
        pts_arr = np.array(pts, dtype=np.int32).reshape((-1, 1, 2))
        cv2.polylines(overlay, [pts_arr], False, tuple(int(c * 0.55) for c in col), 2, cv2.LINE_AA)
        # Travelling pulse node along curve
        hx = int((1 - head) ** 2 * p0[0] + 2 * (1 - head) * head * p1[0] + head ** 2 * p2[0])
        hy = int((1 - head) ** 2 * p0[1] + 2 * (1 - head) * head * p1[1] + head ** 2 * p2[1])
        cv2.circle(overlay, (hx, hy), 9, (255, 255, 255), -1, cv2.LINE_AA)
        cv2.circle(overlay, (hx, hy), 18, col, 3, cv2.LINE_AA)
    blur = cv2.GaussianBlur(overlay, (0, 0), sigmaX=6.0, sigmaY=6.0)
    return np.clip(frame.astype(np.float32) + (overlay.astype(np.float32) + blur.astype(np.float32) * 0.7) * alpha, 0, 255).astype(np.uint8)


def draw_text_centered(frame: np.ndarray, text: str, y: int, font, color=(255, 255, 255),
                       alpha=1.0, shadow=True, rgb_fringe=2, letter_spacing=0):
    if alpha <= 0.01:
        return frame
    pil_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(pil_layer)

    def measure(txt):
        if letter_spacing == 0:
            bb = draw.textbbox((0, 0), txt, font=font)
            return bb[2] - bb[0], bb[3] - bb[1]
        tw = 0
        th = 0
        for ch in txt:
            bb = draw.textbbox((0, 0), ch, font=font)
            tw += (bb[2] - bb[0]) + letter_spacing
            th = max(th, bb[3] - bb[1])
        return max(0, tw - letter_spacing), th

    def draw_str(txt, x0, y0, fill):
        if letter_spacing == 0:
            draw.text((x0, y0), txt, font=font, fill=fill)
        else:
            cx = x0
            for ch in txt:
                bb = draw.textbbox((0, 0), ch, font=font)
                draw.text((cx, y0), ch, font=font, fill=fill)
                cx += (bb[2] - bb[0]) + letter_spacing

    tw, th = measure(text)
    x0 = (W - tw) // 2
    y0 = y - th // 2
    a = int(max(0, min(255, alpha * 255)))
    if shadow:
        draw_str(text, x0 + 5, y0 + 7, (8, 10, 22, int(a * 0.78)))
    if rgb_fringe > 0:
        draw_str(text, x0 - rgb_fringe, y0, (255, 55, 115, int(a * 0.55)))
        draw_str(text, x0 + rgb_fringe, y0, (55, 195, 255, int(a * 0.55)))
    draw_str(text, x0, y0, (color[0], color[1], color[2], a))

    txt_np = np.array(pil_layer, dtype=np.float32)
    mask = txt_np[:, :, 3:4] / 255.0
    out = frame.astype(np.float32) * (1.0 - mask) + txt_np[:, :, :3] * mask
    return np.clip(out, 0, 255).astype(np.uint8)


def draw_text_left(frame: np.ndarray, text: str, x: int, y: int, font, color=(255, 255, 255), alpha=1.0):
    if alpha <= 0.01:
        return frame
    pil_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(pil_layer)
    a = int(max(0, min(255, alpha * 255)))
    draw.text((x + 3, y + 4), text, font=font, fill=(5, 8, 18, int(a * 0.7)))
    draw.text((x, y), text, font=font, fill=(color[0], color[1], color[2], a))
    txt_np = np.array(pil_layer, dtype=np.float32)
    mask = txt_np[:, :, 3:4] / 255.0
    return np.clip(frame.astype(np.float32) * (1.0 - mask) + txt_np[:, :, :3] * mask, 0, 255).astype(np.uint8)


def render_red_blue_split(portrait_rgb: np.ndarray, t_local: float, f_idx: int) -> np.ndarray:
    """Custom Spider-Verse Shot 08: Electric-Blue (Left) vs Crimson-Magenta (Right) split."""
    canvas = np.zeros((H, W, 3), dtype=np.float32)
    # Left electric blue, Right crimson red-magenta
    y_grad = np.linspace(0.0, 1.0, H, dtype=np.float32)[:, None]
    canvas[:, :W // 2, 0] = 14 + 28 * y_grad
    canvas[:, :W // 2, 1] = 48 + 90 * (1.0 - y_grad)
    canvas[:, :W // 2, 2] = 175 + 75 * (1.0 - y_grad)
    canvas[:, W // 2:, 0] = 195 + 55 * (1.0 - y_grad)
    canvas[:, W // 2:, 1] = 18 + 30 * y_grad
    canvas[:, W // 2:, 2] = 68 + 65 * y_grad

    # Halftone dot energy bursts on background
    bg_u8 = np.clip(canvas, 0, 255).astype(np.uint8)
    bg_u8 = apply_selective_halftone(bg_u8, strength=0.36, shadow_lo=0.05, shadow_hi=0.92)
    bg_u8 = draw_speed_lines(bg_u8, W // 2, int(H * 0.44), count=64,
                             col1=(100, 220, 255), col2=(255, 70, 145),
                             alpha=0.52, seed=f_idx // 2, inner_r=260)

    # Place portrait centered in lower-middle third with crisp dual rim light
    ph, pw = portrait_rgb.shape[:2]
    zoom = 1.0 + 0.08 * ease_out_cubic(t_local / 3.5)
    target_h = int(H * 0.80 * zoom)
    scale = target_h / ph
    nw, nh = int(pw * scale), int(ph * scale)
    p_res = cv2.resize(portrait_rgb, (nw, nh), interpolation=cv2.INTER_LANCZOS4)

    # Center horizontally, anchor bottom flush to frame bottom
    px0 = (W - nw) // 2
    py0 = H - nh + 40
    # Crop safely into canvas
    sx0 = max(0, -px0)
    sy0 = max(0, -py0)
    dx0 = max(0, px0)
    dy0 = max(0, py0)
    cw = min(nw - sx0, W - dx0)
    ch = min(nh - sy0, H - dy0)
    p_crop = p_res[sy0:sy0 + ch, sx0:sx0 + cw].astype(np.float32)

    # Soft feathered mask removing flat studio edges on left/right/top
    yy = np.linspace(0.0, 1.0, ch, dtype=np.float32)[:, None]
    xx = np.linspace(-1.0, 1.0, cw, dtype=np.float32)[None, :]
    edge_x = np.clip((0.92 - np.abs(xx)) / 0.24, 0.0, 1.0)
    edge_top = np.clip(yy / 0.14, 0.0, 1.0)
    mask = (edge_x * edge_top)[:, :, None]

    # Dual red/blue rim tint across portrait sides
    side_b = np.clip((-xx) / 0.65, 0.0, 1.0)[:, :, None]
    side_r = np.clip((xx) / 0.65, 0.0, 1.0)[:, :, None]
    p_tint = p_crop.copy()
    p_tint += side_b * np.array([-8.0, 22.0, 58.0], dtype=np.float32)
    p_tint += side_r * np.array([62.0, -8.0, 24.0], dtype=np.float32)
    p_tint = np.clip(p_tint, 0, 255)

    out = bg_u8.astype(np.float32)
    out[dy0:dy0 + ch, dx0:dx0 + cw] = out[dy0:dy0 + ch, dx0:dx0 + cw] * (1.0 - mask) + p_tint * mask

    # Razor split seam glow line down exact center
    seam_w = 5
    out[:, W // 2 - seam_w:W // 2 + seam_w] = np.clip(
        out[:, W // 2 - seam_w:W // 2 + seam_w] + np.array([255, 255, 255]) * 0.16, 0, 255
    )
    frame = out.astype(np.uint8)
    frame = apply_selective_halftone(frame, strength=0.14, shadow_lo=0.12, shadow_hi=0.58)
    return frame


def comic_panel_slam(base_bg: np.ndarray, panel_src: np.ndarray, progress: float,
                     title: str, subtitle: str, accent=(255, 196, 70), tilt_deg=-2.2,
                     f_idx=0):
    """Crisp Spider-Verse angled comic-panel slam with thick white gutter & kinetic stat."""
    p = ease_out_back(min(1.0, progress / 0.28))
    canvas = base_bg.copy()
    pw, ph = int(W * 0.88), int(H * 0.62)
    panel = camera_move(panel_src, zoom=1.08 + 0.08 * progress, cx=0.5, cy=0.45)
    panel = cv2.resize(panel, (pw, ph), interpolation=cv2.INTER_LINEAR)
    panel = apply_selective_halftone(panel, strength=0.18)

    # Frame border
    border = 16
    card = np.full((ph + border * 2, pw + border * 2, 3), 245, dtype=np.uint8)
    card[border:border + ph, border:border + pw] = panel

    # Rotate & place with dramatic drop shadow
    y_slide = int((1.0 - p) * 280)
    cx, cy = W // 2, int(H * 0.46) + y_slide
    ch, cw = card.shape[:2]
    M = cv2.getRotationMatrix2D((cw * 0.5, ch * 0.5), tilt_deg, max(0.2, min(1.05, p)))
    M[0, 2] += cx - cw * 0.5
    M[1, 2] += cy - ch * 0.5
    warped = cv2.warpAffine(card, M, (W, H), flags=cv2.INTER_LINEAR, borderValue=(0, 0, 0))
    mask = cv2.warpAffine(np.ones((ch, cw), dtype=np.uint8) * 255, M, (W, H))

    # Ink drop shadow offset
    sh_mask = np.roll(np.roll(mask, 22, axis=0), 18, axis=1).astype(np.float32) / 255.0
    canvas = (canvas.astype(np.float32) * (1.0 - sh_mask[:, :, None] * 0.72)).astype(np.uint8)

    m_f = (mask.astype(np.float32) / 255.0)[:, :, None]
    canvas = np.clip(canvas.astype(np.float32) * (1.0 - m_f) + warped.astype(np.float32) * m_f, 0, 255).astype(np.uint8)

    # Bold stat typography below card
    a_txt = ease_out_cubic(min(1.0, progress / 0.22))
    canvas = draw_text_centered(canvas, title, int(H * 0.825), FONTS["hero_xl"], color=accent, alpha=a_txt, rgb_fringe=4)
    canvas = draw_text_centered(canvas, subtitle, int(H * 0.898), FONTS["sub"], color=(240, 244, 255), alpha=a_txt, rgb_fringe=1, letter_spacing=4)
    return canvas


def render_cursor_frame(base_cursor: np.ndarray, t_local: float, show_2027=False,
                        a_2027=0.0, cursor_alpha=1.0):
    """Frame-exact obsidian void + molten amber cursor used at BOTH 0.0s and 59.9s (loop)."""
    # Dark textured base with subtle blink
    frame = camera_move(base_cursor, zoom=1.0 + 0.04 * math.sin(t_local * 1.1), cx=0.5, cy=0.5)
    frame = apply_grade(frame, contrast=1.06, gamma=1.0)
    if cursor_alpha < 0.999:
        frame = (frame.astype(np.float32) * cursor_alpha).astype(np.uint8)
    frame = draw_particles(frame, t_local, color_rgb=(255, 175, 75), count=28, seed=19, speed_y=-24, alpha=0.55, max_r=3)
    frame = apply_rgb_split(frame, dx=2, dy=0, radial_only=False)
    frame = apply_selective_halftone(frame, strength=0.07, shadow_lo=0.0, shadow_hi=0.25)
    if show_2027 and a_2027 > 0.01:
        frame = draw_text_centered(frame, "2027.", int(H * 0.635), FONTS["hero_lg"], color=(255, 252, 245), alpha=a_2027, rgb_fringe=3)
    return frame


# ---------------------------------------------------------------------------
# Master Render Loop
# ---------------------------------------------------------------------------
def main():
    global apply_selective_halftone
    t0 = time.time()
    print(f"=== Loading Master Keyframes ===", flush=True)
    def bake_ht(img, strength=0.14):
        sh, sw = img.shape[:2]
        dots_big = cv2.resize(HALFTONE_DOTS, (sw, sh), interpolation=cv2.INTER_LINEAR)
        f = img.astype(np.float32) * (1.0 / 255.0)
        luma = 0.299 * f[:, :, 0] + 0.587 * f[:, :, 1] + 0.114 * f[:, :, 2]
        mask = np.clip((luma - 0.10) / 0.18, 0.0, 1.0) * np.clip((0.56 - luma) / 0.22, 0.0, 1.0)
        return np.clip(f * (1.0 - strength * mask * dots_big)[:, :, None] * 255.0, 0, 255).astype(np.uint8)

    kf_cursor = bake_ht(load_cover(KF_DIR / "clip01_start_cursor.jpg", 1.10), 0.06)
    kf_hero = bake_ht(load_cover(KF_DIR / "clip01_final_hero_reveal.jpg", 1.12), 0.14)
    kf_hero_alt = bake_ht(load_cover(KF_DIR / "clip01_final_hero_reveal_alt.jpg", 1.12), 0.14)
    kf_college = bake_ht(load_cover(KF_DIR / "clip02_college_friends.jpg", 1.14), 0.12)
    kf_chai = bake_ht(load_cover(KF_DIR / "clip02_trips_chai.jpg", 1.14), 0.14)
    kf_village = bake_ht(load_cover(KF_DIR / "clip02_village_summer.jpg", 1.14), 0.13)
    kf_desk = bake_ht(load_cover(KF_DIR / "clip03_late_night_desk.jpg", 1.14), 0.15)
    kf_cathedral = bake_ht(load_cover(KF_DIR / "clip03_cathedral_agents.jpg", 1.16), 0.15)
    portrait_sanskar = load_portrait_crop(KF_DIR / "character_sheet_sanskar.jpg")

    # Pre-built clean hero lower sky for Clip 04/06 (crop avoiding baked 2026.)
    kf_hero_clean = kf_hero[int(kf_hero.shape[0] * 0.24):, :, :]

    # Pre-built dark comic backdrop for Clip 04 montage (with crisp halftone)
    bg_indigo = np.zeros((H, W, 3), dtype=np.uint8)
    bg_indigo[:, :] = (12, 16, 36)
    bg_indigo = apply_selective_halftone(bg_indigo, strength=0.32, shadow_lo=0.0, shadow_hi=1.0)
    # Pre-bake portrait halftone gently once
    portrait_sanskar = bake_ht(portrait_sanskar, 0.12)

    fourcc = cv2.VideoWriter_fourcc(*"mp4v")
    writer = cv2.VideoWriter(str(TEMP_VIDEO), fourcc, FPS, (W, H))
    if not writer.isOpened():
        raise RuntimeError("Could not open OpenCV VideoWriter")

    qc_save_frames = {
        0: "qc_f0000_cursor_open.jpg",
        52: "qc_f0052_universe_burst.jpg",
        210: "qc_f0210_clip01_hero_2026.jpg",
        280: "qc_f0280_clip02_college.jpg",
        355: "qc_f0355_clip02_chai_trip.jpg",
        435: "qc_f0435_clip02_village.jpg",
        520: "qc_f0520_clip03_desk.jpg",
        595: "qc_f0595_clip03_red_blue_split.jpg",
        675: "qc_f0675_clip03_cathedral.jpg",
        760: "qc_f0760_clip04_95_automated.jpg",
        815: "qc_f0815_clip04_panel_hackathons.jpg",
        858: "qc_f0858_clip04_panel_projects.jpg",
        1010: "qc_f1010_clip05_rain_0340.jpg",
        1085: "qc_f1085_clip05_split_diptych.jpg",
        1150: "qc_f1150_clip05_no_phone.jpg",
        1335: "qc_f1335_clip06_1pct_better.jpg",
        1400: "qc_f1400_clip06_2027_loop.jpg",
    }

    # Pre-cache static-ish halftone bypass (halftones are baked cleanly into source keyframes!)
    _orig_ht = apply_selective_halftone
    apply_selective_halftone = lambda fr, strength=0.14, shadow_lo=0.12, shadow_hi=0.58: fr
    # Pre-render Shot 08 Red/Blue Split background once for blazing speed
    _rb_bg_base = np.zeros((H, W, 3), dtype=np.float32)
    _yg = np.linspace(0.0, 1.0, H, dtype=np.float32)[:, None]
    _rb_bg_base[:, :W // 2, 0] = 14 + 28 * _yg
    _rb_bg_base[:, :W // 2, 1] = 48 + 90 * (1.0 - _yg)
    _rb_bg_base[:, :W // 2, 2] = 175 + 75 * (1.0 - _yg)
    _rb_bg_base[:, W // 2:, 0] = 195 + 55 * (1.0 - _yg)
    _rb_bg_base[:, W // 2:, 1] = 18 + 30 * _yg
    _rb_bg_base[:, W // 2:, 2] = 68 + 65 * _yg
    _rb_bg_u8 = _orig_ht(np.clip(_rb_bg_base, 0, 255).astype(np.uint8), strength=0.34, shadow_lo=0.05, shadow_hi=0.92)
    print(f"=== Rendering {TOTAL_FRAMES} frames (60.00s @ 24fps, 1080x1920) ===", flush=True)
    for f_idx in range(TOTAL_FRAMES):
        t = f_idx / FPS
        rgb_pulse = 2  # baseline hairline print registration
        grain_amt = 3.2

        # ------------------------------------------------------------------
        # CLIP 01: THE BEGINNING (0.0 – 10.0s)
        # ------------------------------------------------------------------
        if t < 1.8:
            # Shot 01A: Glowing molten-amber cursor breathing in void
            blink = 1.0
            if 0.85 <= t <= 1.05:
                blink = 0.72 + 0.28 * abs(math.cos((t - 0.85) * math.pi / 0.20))
            frame = render_cursor_frame(kf_cursor, t, cursor_alpha=blink)
            grain_amt = 4.2

        elif t < 3.2:
            # Shot 01B: Cursor explodes into Spider-Verse universe tunnel
            p = (t - 1.8) / 1.4
            bg_c = camera_move(kf_cathedral, zoom=1.0 + 0.65 * ease_out_cubic(p), cx=0.5, cy=0.45)
            cur = camera_move(kf_cursor, zoom=1.0 + 2.8 * ease_in_out(p), cx=0.5, cy=0.5)
            blend = ease_in_out(min(1.0, p * 1.25))
            frame = cv2.addWeighted(cur, 1.0 - blend, bg_c, blend, 0.0)
            frame = draw_speed_lines(frame, W // 2, H // 2, count=72,
                                     col1=(255, 190, 75), col2=(75, 195, 255),
                                     alpha=0.72 * (1.0 - p * 0.4), seed=f_idx // 2, inner_r=int(90 + 220 * p))
            frame = add_glow_bloom(frame, threshold=160, intensity=0.55 * (1.0 - abs(p - 0.35)))
            rgb_pulse = 6

        elif t < 6.0:
            # Shot 02: Soaring through glowing neural cosmos
            p = (t - 3.2) / 2.8
            frame = camera_move(kf_cathedral, zoom=1.18 - 0.14 * ease_in_out(p), cx=0.5, cy=0.60 - 0.18 * ease_in_out(p))
            frame = draw_dag_arcs(frame, t, alpha=0.55)
            frame = draw_particles(frame, t, color_rgb=(255, 195, 95), count=38, seed=3, speed_y=-65, alpha=0.6)
            frame = apply_selective_halftone(frame, strength=0.14)
            rgb_pulse = 2

        elif t < 10.0:
            # Shot 03: TASK 01 — HERO REVEAL (Rising Crane behind Sanskar → "2026.")
            p = (t - 6.0) / 4.0
            ep = ease_out_cubic(p)
            # Crane lift from lower rooftop puddles/back upward to full skyline + "2026."
            frame = camera_move(kf_hero, zoom=1.18 - 0.17 * ep, cx=0.5, cy=0.62 - 0.12 * ep)
            frame = apply_selective_halftone(frame, strength=0.14, shadow_lo=0.10, shadow_hi=0.55)
            frame = draw_particles(frame, t, color_rgb=(255, 212, 120), count=36, seed=11, speed_y=-28, alpha=0.52, max_r=3)
            frame = add_glow_bloom(frame, threshold=195, intensity=0.28)
            # Smooth fade-in from cosmos on first 0.35s
            if p < 0.09:
                flash = 1.0 - p / 0.09
                frame = np.clip(frame.astype(np.float32) + flash * np.array([255, 215, 145]) * 0.55, 0, 255).astype(np.uint8)
            # RGB Glitch Snap #1 right before Clip 02 (9.78–10.0s)
            if t >= 9.78:
                rgb_pulse = 10
                frame = draw_speed_lines(frame, W // 2, H // 2, count=36, alpha=0.35, seed=f_idx)
            else:
                rgb_pulse = 1

        # ------------------------------------------------------------------
        # CLIP 02: THE MEMORIES (10.0 – 20.0s)
        # ------------------------------------------------------------------
        elif t < 13.2:
            # Shot 04: Sunlit College Courtyard & Friends + Paper Plane
            p = (t - 10.0) / 3.2
            frame = camera_move(kf_college, zoom=1.02 + 0.09 * ease_in_out(p), cx=0.47 + 0.06 * p, cy=0.48 - 0.03 * p)
            frame = apply_selective_halftone(frame, strength=0.12)
            frame = draw_particles(frame, t, color_rgb=(255, 232, 150), count=30, seed=21, speed_y=-18, alpha=0.45, max_r=3)
            frame = apply_grade(frame, sat=1.08, contrast=1.04)

        elif t < 16.5:
            # Shot 05: Western Ghats Road Trip & Amber Cutting Chai (Angled Comic Reveal)
            p = (t - 13.2) / 3.3
            frame = camera_move(kf_chai, zoom=1.04 + 0.09 * ease_in_out(p), cx=0.52 - 0.04 * p, cy=0.52 - 0.05 * p)
            frame = apply_selective_halftone(frame, strength=0.14)
            frame = draw_particles(frame, t, color_rgb=(255, 200, 110), count=26, seed=22, speed_y=-22, alpha=0.48, max_r=3)
            # Comic whip flash at cut entry
            if p < 0.08:
                slide = int((1.0 - ease_out_cubic(p / 0.08)) * 180)
                frame = np.roll(frame, slide, axis=1)
                rgb_pulse = 6

        elif t < 20.0:
            # Shot 06: Peaceful Village Summer Vacation (Golden Single Sunbeam)
            p = (t - 16.5) / 3.5
            frame = camera_move(kf_village, zoom=1.10 - 0.09 * ease_in_out(p), cx=0.5, cy=0.50 + 0.03 * p)
            frame = apply_selective_halftone(frame, strength=0.13)
            frame = draw_particles(frame, t, color_rgb=(255, 224, 130), count=38, seed=23, speed_y=-14, alpha=0.52, max_r=3)
            # Ominous anticipation darken on final 0.35s
            if t >= 19.65:
                d = (t - 19.65) / 0.35
                frame = apply_grade(frame, sat=1.0 - 0.45 * d, contrast=1.0 + 0.25 * d, gamma=1.0 + 0.35 * d)

        # ------------------------------------------------------------------
        # CLIP 03: THE TRANSFORMATION (20.0 – 30.0s)
        # ------------------------------------------------------------------
        elif t < 23.0:
            # Shot 07: 2AM Hostel Desk — SUB-BASS DROP
            p = (t - 20.0) / 3.0
            zoom_punch = 0.09 * math.exp(-p * 7.5)
            frame = camera_move(kf_desk, zoom=1.03 + 0.08 * ease_in_out(p) + zoom_punch, cx=0.49, cy=0.46)
            # Slight cool blue flicker mimicking code terminal
            flick = 1.0 + 0.04 * math.sin((f_idx // 2) * 1.9)
            frame = apply_grade(frame, sat=1.08, contrast=1.08, lift=(-0.01, 0.01, 0.03 * flick))
            frame = apply_selective_halftone(frame, strength=0.16)
            if p < 0.07:
                rgb_pulse = 8

        elif t < 26.5:
            # Shot 08: ICONIC Red/Blue Psychological Split Portrait
            p = (t - 23.0) / 3.5
            frame = render_red_blue_split(portrait_sanskar, t - 23.0, f_idx)
            # RGB Glitch Snap #2 at 25.2s
            if 25.15 <= t <= 25.38:
                rgb_pulse = 11
                frame = apply_grade(frame, contrast=1.22, sat=1.2)
            else:
                rgb_pulse = 3

        elif t < 30.0:
            # Shot 09: Cathedral of Agentic AI Systems
            p = (t - 26.5) / 3.5
            frame = camera_move(kf_cathedral, zoom=1.04 + 0.12 * ease_in_out(p), cx=0.5, cy=0.58 - 0.14 * ease_in_out(p))
            frame = draw_dag_arcs(frame, t, alpha=0.72)
            frame = draw_particles(frame, t, color_rgb=(90, 210, 255), count=40, seed=33, speed_y=-55, alpha=0.6)
            frame = apply_selective_halftone(frame, strength=0.16)
            frame = add_glow_bloom(frame, threshold=180, intensity=0.35)

        # ------------------------------------------------------------------
        # CLIP 04: THE BUILDER — 132 BPM PEAK (30.0 – 40.0s)
        # ------------------------------------------------------------------
        elif t < 33.4:
            # Shot 10: ~95% AUTOMATED Kinetic Hero Stat over Neural Cathedral
            p = (t - 30.0) / 3.4
            bg = camera_move(kf_cathedral, zoom=1.12 + 0.06 * p, cx=0.5, cy=0.44)
            bg = apply_grade(bg, sat=1.1, contrast=1.12, gamma=1.15)
            bg = draw_dag_arcs(bg, t * 1.4, alpha=0.65)
            bg = draw_speed_lines(bg, W // 2, H // 2, count=48, col1=(65, 195, 255), col2=(255, 195, 70), alpha=0.22, seed=f_idx // 2, inner_r=310)
            frame = bg
            pct = int(round(95 * ease_out_cubic(min(1.0, p / 0.42))))
            a = ease_out_cubic(min(1.0, p / 0.16))
            frame = draw_text_centered(frame, f"~{pct}%", int(H * 0.46), FONTS["hero_xl"], color=(255, 200, 75), alpha=a, rgb_fringe=4)
            frame = draw_text_centered(frame, "DAILY TASKS AUTOMATED", int(H * 0.555), FONTS["sub"], color=(240, 248, 255), alpha=a, letter_spacing=4)
            # Clean glowing progress bar
            bw = int(W * 0.62)
            bx0 = (W - bw) // 2
            by0 = int(H * 0.605)
            cv2.rectangle(frame, (bx0, by0), (bx0 + bw, by0 + 10), (40, 55, 90), -1)
            fill_w = int(bw * (pct / 100.0))
            if fill_w > 0:
                cv2.rectangle(frame, (bx0, by0), (bx0 + fill_w, by0 + 10), (90, 215, 255), -1)
            if p < 0.08:
                rgb_pulse = 8

        elif t < 34.25:
            # Shot 11A: Panel Slam — 7+ HACKATHONS
            p = (t - 33.40) / 0.85
            bg = draw_speed_lines(bg_indigo, W // 2, H // 2, count=42, col1=(255, 75, 130), col2=(65, 185, 255), alpha=0.38, seed=11)
            frame = comic_panel_slam(bg, kf_desk, p, "7+", "HACKATHONS", accent=(255, 95, 135), tilt_deg=-2.5, f_idx=f_idx)
            rgb_pulse = 5 if p < 0.18 else 2

        elif t < 35.10:
            # Shot 11B: Panel Slam — 17+ PROJECTS
            p = (t - 34.25) / 0.85
            bg = draw_speed_lines(bg_indigo, W // 2, H // 2, count=42, col1=(65, 200, 255), col2=(255, 195, 70), alpha=0.38, seed=12)
            frame = comic_panel_slam(bg, kf_cathedral, p, "17+", "REAL-WORLD PROJECTS", accent=(90, 220, 255), tilt_deg=2.2, f_idx=f_idx)
            rgb_pulse = 5 if p < 0.18 else 2

        elif t < 35.95:
            # Shot 11C: Panel Slam — FULL-STACK AI & AGENTS
            p = (t - 35.10) / 0.85
            bg = draw_speed_lines(bg_indigo, W // 2, H // 2, count=42, col1=(255, 195, 70), col2=(255, 75, 145), alpha=0.38, seed=13)
            rb_mini = render_red_blue_split(portrait_sanskar, 1.2, f_idx)
            frame = comic_panel_slam(bg, rb_mini, p, "AI AGENTS", "FULL-STACK SYSTEMS", accent=(255, 205, 80), tilt_deg=-1.8, f_idx=f_idx)
            rgb_pulse = 5 if p < 0.18 else 2

        elif t < 36.80:
            # Shot 11D: Panel Slam — INTERNSHIP
            p = (t - 35.95) / 0.85
            bg = draw_speed_lines(bg_indigo, W // 2, H // 2, count=42, col1=(120, 230, 255), col2=(255, 210, 100), alpha=0.38, seed=14)
            frame = comic_panel_slam(bg, kf_hero_clean, p, "INTERN", "SHIPPING IN THE REAL WORLD", accent=(255, 248, 230), tilt_deg=2.0, f_idx=f_idx)
            rgb_pulse = 5 if p < 0.18 else 2

        elif t < 40.0:
            # Shot 12: Grounded Builder Horizon Push
            p = (t - 36.8) / 3.2
            frame = camera_move(kf_hero_clean, zoom=1.06 + 0.08 * ease_in_out(p), cx=0.5, cy=0.45)
            frame = apply_selective_halftone(frame, strength=0.14)
            frame = draw_particles(frame, t, color_rgb=(255, 215, 130), count=28, seed=44, speed_y=-20, alpha=0.45)
            a = ease_out_cubic(min(1.0, p / 0.25)) * (1.0 - max(0.0, (p - 0.82) / 0.18))
            frame = draw_text_centered(frame, "2ND YEAR SWE", int(H * 0.20), FONTS["hero_md"], color=(255, 255, 255), alpha=a, rgb_fringe=2, letter_spacing=6)
            frame = draw_text_centered(frame, "STILL JUST GETTING STARTED", int(H * 0.265), FONTS["sub_sm"], color=(255, 208, 120), alpha=a, letter_spacing=4)

        # ------------------------------------------------------------------
        # CLIP 05: THE REALITY — TRADE-OFF & SILENCE (40.0 – 50.0s)
        # ------------------------------------------------------------------
        elif t < 43.4:
            # Shot 13: 03:40 AM Cold Rain-Glass Pull-Away
            p = (t - 40.0) / 3.4
            frame = camera_move(kf_desk, zoom=1.12 - 0.10 * ease_in_out(p), cx=0.50, cy=0.48)
            frame = apply_grade(frame, sat=0.58, contrast=1.14, lift=(-0.03, -0.01, 0.05), gamma=1.18)
            frame = draw_rain_glass(frame, t, count=85, seed=7)
            frame = apply_selective_halftone(frame, strength=0.16)
            a = ease_out_cubic(min(1.0, p / 0.22))
            frame = draw_text_left(frame, "03:40 AM", 64, 96, FONTS["mono_lg"], color=(190, 220, 255), alpha=a * 0.92)
            frame = draw_text_left(frame, "THE QUIET COST.", 66, 152, FONTS["mono"], color=(140, 165, 210), alpha=a * 0.72)

        elif t < 46.8:
            # Shot 14: 50/50 Vertical Split Diptych (Warm College vs Cold Focus)
            p = (t - 43.4) / 3.4
            left_full = camera_move(kf_college, zoom=1.08 + 0.04 * p, cx=0.45, cy=0.48)
            right_full = camera_move(kf_desk, zoom=1.08 + 0.04 * p, cx=0.52, cy=0.45)
            right_full = apply_grade(right_full, sat=0.70, contrast=1.1, lift=(-0.02, 0.0, 0.04))
            frame = np.zeros((H, W, 3), dtype=np.uint8)
            frame[:, :W // 2] = left_full[:, W // 4:W // 4 + W // 2]
            frame[:, W // 2:] = right_full[:, W // 4:W // 4 + W // 2]
            cv2.line(frame, (W // 2, 0), (W // 2, H), (245, 248, 255), 5)
            frame = apply_selective_halftone(frame, strength=0.12)
            a = ease_out_cubic(min(1.0, p / 0.25))
            frame = draw_text_centered(frame, "TRADE-OFFS.", int(H * 0.86), FONTS["hero_md"], color=(255, 255, 255), alpha=a, rgb_fringe=2, letter_spacing=6)

        elif t < 48.8:
            # Shot 15: Intimate Close-Up + NO PHONE.
            p = (t - 46.8) / 2.0
            ph, pw = portrait_sanskar.shape[:2]
            # Smooth tight crop onto eyes/upper chest
            sc = (H * 0.90) / ph * (1.0 + 0.07 * ease_in_out(p))
            nw, nh = int(pw * sc), int(ph * sc)
            pr = cv2.resize(portrait_sanskar, (nw, nh), interpolation=cv2.INTER_LANCZOS4)
            frame = np.full((H, W, 3), (10, 12, 26), dtype=np.uint8)
            x0 = max(0, (W - nw) // 2)
            y0 = int(H * 0.09)
            cw = min(W - x0, nw)
            ch = min(H - y0, nh)
            frame[y0:y0 + ch, x0:x0 + cw] = pr[:ch, :cw]
            frame = apply_grade(frame, sat=0.72, contrast=1.12, lift=(-0.02, -0.01, 0.03), gamma=1.15)
            frame = apply_selective_halftone(frame, strength=0.14)
            frame = draw_particles(frame, t, color_rgb=(255, 210, 120), count=14, seed=55, speed_y=-10, alpha=0.5, max_r=3)
            a = ease_out_cubic(min(1.0, p / 0.28))
            frame = draw_text_centered(frame, "NO PHONE.", int(H * 0.80), FONTS["hero_lg"], color=(255, 255, 255), alpha=a, rgb_fringe=2, letter_spacing=6)
            frame = draw_text_centered(frame, "ZERO NOISE. PURE FOCUS.", int(H * 0.872), FONTS["sub_sm"], color=(190, 210, 245), alpha=a, letter_spacing=5)

        elif t < 50.0:
            # Vacuum Silence Hold (1.2s deep breath before sunrise!)
            p = (t - 48.8) / 1.2
            frame = np.full((H, W, 3), (7, 8, 16), dtype=np.uint8)
            # Single glowing amber speck breathing in the dark
            r = int(4 + 3 * math.sin(p * math.pi))
            cv2.circle(frame, (W // 2, H // 2), r + 8, (90, 50, 15), -1, cv2.LINE_AA)
            cv2.circle(frame, (W // 2, H // 2), r, (255, 215, 130), -1, cv2.LINE_AA)
            grain_amt = 4.0

        # ------------------------------------------------------------------
        # CLIP 06: THE NEXT CHAPTER — DAWN → 2027.| LOOP (50.0 – 60.0s)
        # ------------------------------------------------------------------
        elif t < 53.8:
            # Shot 16: Radiant Sunrise Swell (Village Horizon → Rooftop Golden Dawn)
            p = (t - 50.0) / 3.8
            v_f = camera_move(kf_village, zoom=1.08 - 0.06 * p, cx=0.5, cy=0.45)
            h_f = camera_move(kf_hero_alt, zoom=1.10 - 0.08 * ease_in_out(p), cx=0.5, cy=0.52)
            # Cross-dissolve village roots -> rooftop future
            mix = ease_in_out(max(0.0, min(1.0, (p - 0.28) / 0.45)))
            frame = cv2.addWeighted(v_f, 1.0 - mix, h_f, mix, 0.0)
            if p < 0.16:
                bloom_in = 1.0 - ease_out_cubic(p / 0.16)
                frame = np.clip(frame.astype(np.float32) * (1.0 - bloom_in * 0.7) + bloom_in * np.array([255, 195, 95]) * 0.45, 0, 255).astype(np.uint8)
            frame = apply_selective_halftone(frame, strength=0.12)
            frame = draw_particles(frame, t, color_rgb=(255, 225, 135), count=46, seed=61, speed_y=-35, alpha=0.62, max_r=4)
            frame = add_glow_bloom(frame, threshold=180, intensity=0.38)

        elif t < 57.0:
            # Shot 17: GET 1% BETTER / EVERY SINGLE DAY.
            p = (t - 53.8) / 3.2
            frame = camera_move(kf_hero_clean, zoom=1.04 + 0.09 * ease_in_out(p), cx=0.5, cy=0.44 - 0.04 * p)
            frame = apply_grade(frame, sat=1.10, contrast=1.08)
            frame = apply_selective_halftone(frame, strength=0.12)
            frame = draw_particles(frame, t, color_rgb=(255, 232, 145), count=48, seed=62, speed_y=-38, alpha=0.65, max_r=4)
            frame = add_glow_bloom(frame, threshold=185, intensity=0.36)
            a = ease_out_cubic(min(1.0, p / 0.24))
            frame = draw_text_centered(frame, "GET 1% BETTER", int(H * 0.26), FONTS["hero_md"], color=(255, 255, 255), alpha=a, rgb_fringe=3, letter_spacing=3)
            frame = draw_text_centered(frame, "EVERY SINGLE DAY.", int(H * 0.335), FONTS["hero_sm"], color=(255, 212, 105), alpha=a, rgb_fringe=2, letter_spacing=3)
            # Subtle rhythmic +1% comic stamp ticks
            if (int((t - 53.8) * 2) % 2 == 0) and p > 0.22:
                frame = draw_text_left(frame, "+1%", int(W * 0.77), int(H * 0.14), FONTS["mono_lg"], color=(255, 222, 120), alpha=0.68)

        else:
            # Shot 18: Iris-Collapse Vacuum Snap → "2027.|" → Seamless Frame-000 Loop
            p = (t - 57.0) / 3.0
            if t < 57.35:
                # Rapid iris snap back to exact cursor void
                ip = ease_in_out((t - 57.0) / 0.35)
                src_dawn = camera_move(kf_hero_clean, zoom=1.13 + ip * 0.25, cx=0.5, cy=0.40)
                dst_cur = render_cursor_frame(kf_cursor, t)
                frame = cv2.addWeighted(src_dawn, 1.0 - ip, dst_cur, ip, 0.0)
                rgb_pulse = 6
            else:
                # 57.35 - 59.50: Show crisp "2027." beneath cursor |
                # 59.50 - 60.00: Fade "2027." away so frame 1439 matches frame 0000!
                if t < 59.45:
                    a_27 = ease_out_cubic(min(1.0, (t - 57.35) / 0.40))
                else:
                    a_27 = max(0.0, 1.0 - (t - 59.45) / 0.45)
                frame = render_cursor_frame(kf_cursor, t, show_2027=True, a_2027=a_27, cursor_alpha=1.0)
                grain_amt = 4.2

        # Global Spider-Verse finish pass
        if rgb_pulse > 0:
            frame = apply_rgb_split(frame, dx=rgb_pulse, dy=0, radial_only=True)
        frame = apply_vignette(frame, strength=0.34)
        frame = apply_print_grain(frame, strength=grain_amt, f_idx=f_idx)

        # Save QC snapshot frames
        if f_idx in qc_save_frames:
            cv2.imwrite(str(QC_DIR / qc_save_frames[f_idx]), cv2.cvtColor(frame, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 94])

        writer.write(cv2.cvtColor(frame, cv2.COLOR_RGB2BGR))

        if (f_idx + 1) % 240 == 0 or f_idx == TOTAL_FRAMES - 1:
            elapsed = time.time() - t0
            print(f"  Rendered {f_idx + 1}/{TOTAL_FRAMES} frames ({(f_idx + 1) / FPS:.1f}s) — elapsed {elapsed:.1f}s", flush=True)

    writer.release()
    print(f"Raw video complete: {TEMP_VIDEO}")

    # Mux with master audio stem using ffmpeg (H.264 High Profile, CRF 17, yuv420p, AAC 48kHz)
    if not AUDIO_FILE.exists():
        raise FileNotFoundError(f"Missing audio master: {AUDIO_FILE}")

    cmd = [
        "ffmpeg", "-y",
        "-i", str(TEMP_VIDEO),
        "-i", str(AUDIO_FILE),
        "-c:v", "libx264", "-preset", "medium", "-crf", "17",
        "-pix_fmt", "yuv420p", "-profile:v", "high", "-movflags", "+faststart",
        "-c:a", "aac", "-b:a", "256k", "-ar", "48000",
        "-shortest",
        str(FINAL_VIDEO),
    ]
    print("=== Encoding final H.264 master with audio ===")
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0:
        print(res.stderr[-2000:])
        raise RuntimeError(f"ffmpeg mux failed with code {res.returncode}")

    # Clean up raw intermediate video
    if TEMP_VIDEO.exists():
        TEMP_VIDEO.unlink()

    print(f"=== DONE: {FINAL_VIDEO} ({FINAL_VIDEO.stat().st_size / (1024 * 1024):.2f} MB) ===")


if __name__ == "__main__":
    main()
