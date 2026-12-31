#!/usr/bin/env python3
"""
build_audio.py — Cinema-grade 60.00s Stereo 48kHz Soundtrack Synthesizer
Project: Sanskar Thorat — 2026 Recap (Spider-Verse x Christopher Nolan)
Policy: NO voice-over. Dynamic vocal pocket carved around 350 Hz - 3.2 kHz (-3.5 dB @ 1.2 kHz).

Outputs (24-bit PCM Stereo, 48,000 Hz, 2,880,000 samples exact = 60.00s):
  - recap_2026/03_audio/01_tick_perc.wav
  - recap_2026/03_audio/02_sfx_foley.wav
  - recap_2026/03_audio/03_music_score.wav
  - recap_2026/03_audio/master_music_sfx_no_vo.wav
"""

from __future__ import annotations

import os
import wave
from pathlib import Path

import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt, sosfiltfilt

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------
SR = 48_000
DURATION = 60.0
N = int(SR * DURATION)  # 2,880,000 samples exact
OUT_DIR = Path(__file__).resolve().parent.parent / "03_audio"
RNG = np.random.default_rng(2026)

# Musical pitch helpers (Hz)
NOTE_FREQ = {
    "D1": 36.708,
    "A1": 55.000,
    "Bb1": 58.270,
    "C2": 65.406,
    "D2": 73.416,
    "E2": 82.407,
    "F2": 87.307,
    "F#2": 92.499,
    "G2": 97.999,
    "A2": 110.000,
    "Bb2": 116.541,
    "B2": 123.471,
    "C3": 130.813,
    "C#3": 138.591,
    "D3": 146.832,
    "E3": 164.814,
    "F3": 174.614,
    "F#3": 184.997,
    "G3": 195.998,
    "A3": 220.000,
    "Bb3": 233.082,
    "B3": 246.942,
    "C4": 261.626,
    "C#4": 277.183,
    "D4": 293.665,
    "E4": 329.628,
    "F4": 349.228,
    "F#4": 369.994,
    "G4": 391.995,
    "A4": 440.000,
    "B4": 493.883,
    "C5": 523.251,
    "C#5": 554.365,
    "D5": 587.330,
    "E5": 659.255,
    "F5": 698.456,
    "F#5": 739.989,
    "G5": 783.991,
    "A5": 880.000,
    "D6": 1174.659,
    "E6": 1318.510,
    "F#6": 1479.978,
}


# ---------------------------------------------------------------------------
# DSP Utility Functions
# ---------------------------------------------------------------------------
def empty_stereo(n: int = N) -> np.ndarray:
    return np.zeros((n, 2), dtype=np.float64)


def s2i(sec: float) -> int:
    return int(round(sec * SR))


def add_stereo(buf: np.ndarray, sig: np.ndarray, start_s: float, gain: float = 1.0, pan: float = 0.0) -> None:
    """Mix a mono or stereo signal into buf at start_s with equal-power pan [-1, 1]."""
    idx = s2i(start_s)
    if idx >= buf.shape[0]:
        return
    if sig.ndim == 1:
        angle = (np.clip(pan, -1.0, 1.0) + 1.0) * (np.pi / 4.0)
        gl = np.cos(angle) * gain
        gr = np.sin(angle) * gain
        end = min(buf.shape[0], idx + sig.shape[0])
        if end <= idx:
            return
        chunk = sig[: end - idx]
        buf[idx:end, 0] += chunk * gl
        buf[idx:end, 1] += chunk * gr
    else:
        end = min(buf.shape[0], idx + sig.shape[0])
        if end <= idx:
            return
        buf[idx:end, :] += sig[: end - idx, :] * gain


def lp(sig: np.ndarray, cutoff: float, order: int = 3) -> np.ndarray:
    sos = butter(order, min(cutoff, SR * 0.48), btype="low", fs=SR, output="sos")
    return sosfilt(sos, sig, axis=0)


def hp(sig: np.ndarray, cutoff: float, order: int = 3) -> np.ndarray:
    sos = butter(order, max(cutoff, 10.0), btype="high", fs=SR, output="sos")
    return sosfilt(sos, sig, axis=0)


def bp(sig: np.ndarray, low: float, high: float, order: int = 3) -> np.ndarray:
    low = max(15.0, min(low, SR * 0.45))
    high = max(low + 20.0, min(high, SR * 0.48))
    sos = butter(order, [low, high], btype="band", fs=SR, output="sos")
    return sosfilt(sos, sig, axis=0)


def peaking_eq(sig: np.ndarray, freq_hz: float, gain_db: float, q: float = 0.65) -> np.ndarray:
    """Robert Bristow-Johnson biquad peaking EQ filter (zero-phase via sosfiltfilt)."""
    a = 10.0 ** (gain_db / 40.0)
    w0 = 2.0 * np.pi * freq_hz / SR
    alpha = np.sin(w0) / (2.0 * q)
    cos_w0 = np.cos(w0)

    b0 = 1.0 + alpha * a
    b1 = -2.0 * cos_w0
    b2 = 1.0 - alpha * a
    a0 = 1.0 + alpha / a
    a1 = -2.0 * cos_w0
    a2 = 1.0 - alpha / a

    sos = np.array([[b0 / a0, b1 / a0, b2 / a0, 1.0, a1 / a0, a2 / a0]], dtype=np.float64)
    return sosfiltfilt(sos, sig, axis=0)


def make_ir_reverb(decay_s: float = 2.4, predelay_s: float = 0.025, cutoff_hz: float = 4800.0) -> np.ndarray:
    """Smooth decorrelated stereo velvet/noise impulse response for lush cinema space."""
    n_ir = int(SR * (decay_s + predelay_s))
    ir = np.zeros((n_ir, 2), dtype=np.float64)
    t = np.arange(n_ir - s2i(predelay_s)) / SR
    env = np.exp(-5.8 * t / decay_s)
    # Soft fade-in on IR tail to avoid harsh metallic edge
    env *= np.clip(t / 0.03, 0.0, 1.0)
    for ch in range(2):
        noise = RNG.standard_normal(t.shape[0]) * env
        # Subtle early reflections
        for tap_ms, tap_g in [(18 + ch * 4, 0.28), (37 + ch * 7, 0.20), (63 - ch * 5, 0.14), (91 + ch * 11, 0.09)]:
            ti = int(SR * tap_ms / 1000.0)
            if ti < noise.shape[0]:
                noise[ti] += tap_g
        ir[s2i(predelay_s) :, ch] = lp(noise, cutoff_hz, order=2)
    ir /= np.max(np.abs(ir)) + 1e-12
    return ir


def apply_reverb(sig: np.ndarray, ir: np.ndarray, wet: float = 0.25) -> np.ndarray:
    if sig.ndim == 1:
        sig = np.column_stack([sig, sig])
    out = np.zeros_like(sig)
    for ch in range(2):
        conv = fftconvolve(sig[:, ch], ir[:, ch], mode="full")[: sig.shape[0]]
        out[:, ch] = sig[:, ch] * (1.0 - wet * 0.35) + conv * wet
    return out


def pink_noise(n: int) -> np.ndarray:
    """Generate smooth 1/f pink noise via spectral shaping."""
    spec = np.fft.rfft(RNG.standard_normal(n))
    freqs = np.fft.rfftfreq(n, 1.0 / SR)
    freqs[0] = 1.0
    spec /= np.sqrt(freqs)
    y = np.fft.irfft(spec, n=n)
    return y / (np.std(y) + 1e-12)


def enforce_vacuum_silence(buf: np.ndarray, start_s: float = 48.8, end_s: float = 50.0, fade_out_s: float = 0.018) -> None:
    """Guarantee COMPLETE ZERO vacuum silence window (48.8 - 50.0s)."""
    i0 = s2i(start_s)
    i1 = s2i(end_s)
    fo = s2i(fade_out_s)
    if i0 - fo > 0:
        buf[i0 - fo : i0, :] *= np.linspace(1.0, 0.0, fo)[:, None]
    buf[i0:i1, :] = 0.0


def soft_limit(sig: np.ndarray, ceiling_db: float = -1.0, drive: float = 1.15) -> np.ndarray:
    """Headroom-safe analog soft saturation that preserves cinematic dynamics."""
    # Pre-scale if input exceeds unity so tanh adds subtle warmth instead of squashing
    raw_peak = float(np.max(np.abs(sig))) + 1e-12
    work = sig / raw_peak if raw_peak > 1.0 else sig.copy()
    sat = np.tanh(work * drive) / np.tanh(drive)
    ceiling = 10.0 ** (ceiling_db / 20.0)
    peak = float(np.max(np.abs(sat))) + 1e-12
    if peak > ceiling:
        sat *= ceiling / peak
    return sat


def normalize_peak(sig: np.ndarray, target_dbfs: float = -2.0) -> np.ndarray:
    peak = float(np.max(np.abs(sig))) + 1e-12
    return sig * (10.0 ** (target_dbfs / 20.0) / peak)


def estimate_lufs(stereo: np.ndarray) -> float:
    """Approximate ITU-R BS.1770 K-weighted integrated loudness (LUFS)."""
    # Stage 1: High-shelf (+4 dB above 1500 Hz) approximated via simple pre-emphasis
    y = hp(stereo, 38.0, order=2)  # Stage 2: RLB high-pass
    # Light high-shelf boost for K-weighting
    hi = hp(y, 1680.0, order=2)
    kw = y + 0.58 * hi
    mean_sq = np.mean(kw[:, 0] ** 2 + kw[:, 1] ** 2)
    return float(-0.691 + 10.0 * np.log10(mean_sq + 1e-18))


def polyblep_saw(phase: np.ndarray, dt: np.ndarray | float) -> np.ndarray:
    """Anti-aliased PolyBLEP sawtooth wave for rich analog synths."""
    t = phase % 1.0
    y = 2.0 * t - 1.0
    # Beginning edge
    m1 = t < dt
    t1 = t[m1] / (dt if np.isscalar(dt) else dt[m1])
    y[m1] -= t1 + t1 - t1 * t1 - 1.0
    # Ending edge
    m2 = t > 1.0 - dt
    t2 = (t[m2] - 1.0) / (dt if np.isscalar(dt) else dt[m2])
    y[m2] -= t2 * t2 + t2 + t2 + 1.0
    return y


def write_wav_24bit(path: Path, stereo: np.ndarray) -> None:
    """Write stereo float64 [-1, 1] array to 24-bit PCM WAV via stdlib wave."""
    path.parent.mkdir(parents=True, exist_ok=True)
    clipped = np.clip(stereo, -1.0, 1.0)
    int32 = np.round(clipped * 8_388_607.0).astype(np.int32)
    raw = int32.reshape(-1)
    b = raw.view(np.uint8).reshape(-1, 4)[:, :3].tobytes()
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(3)  # 24-bit
        wf.setframerate(SR)
        wf.writeframes(b)


# ---------------------------------------------------------------------------
# Instrument / Foley Building Blocks
# ---------------------------------------------------------------------------
def synth_watch_tick(accent: bool = False, pitch_alt: bool = False, spring_tail: float = 0.085, dur_s: float = 0.16) -> np.ndarray:
    """Crisp mechanical Nolan watch tick with metallic escapement click & spring ring."""
    n = s2i(dur_s)
    t = np.arange(n) / SR
    f_hi = 4380.0 if pitch_alt else 3760.0
    f_mid = 1320.0 if pitch_alt else 1080.0
    f_body = 610.0 if pitch_alt else 520.0

    # Dry transient click
    click = RNG.standard_normal(n) * np.exp(-t / 0.0016)
    click = bp(click, 1800.0, 9500.0, order=3)

    # Metallic escapement spring ping
    spring = (
        0.55 * np.sin(2.0 * np.pi * f_hi * t) * np.exp(-t / (spring_tail * 0.35))
        + 0.35 * np.sin(2.0 * np.pi * (f_hi * 1.49) * t) * np.exp(-t / (spring_tail * 0.22))
        + 0.40 * np.sin(2.0 * np.pi * f_mid * t) * np.exp(-t / 0.008)
        + 0.30 * np.sin(2.0 * np.pi * f_body * t) * np.exp(-t / 0.0055)
    )
    sig = 0.72 * click + 0.50 * spring
    sig *= 1.38 if accent else 1.0
    sig = np.tanh(sig * 1.6) * 0.78
    return sig


def synth_heartbeat_thump(strength: float = 1.0, low_hz: float = 48.0) -> np.ndarray:
    """Warm organic sub-chest heartbeat thump."""
    n = s2i(0.32)
    t = np.arange(n) / SR
    f = low_hz * (1.0 + 1.15 * np.exp(-t / 0.032))
    phase = 2.0 * np.pi * np.cumsum(f) / SR
    env = (1.0 - np.exp(-t / 0.008)) * np.exp(-t / 0.072)
    body = np.sin(phase) * env
    air = lp(RNG.standard_normal(n) * np.exp(-t / 0.025), 140.0, order=2) * 0.22
    return np.tanh((body + air) * 1.4) * 0.78 * strength


def synth_kick(dur_s: float = 0.36, f_start: float = 165.0, f_end: float = 44.0, drive: float = 2.0) -> np.ndarray:
    n = s2i(dur_s)
    t = np.arange(n) / SR
    f = f_end + (f_start - f_end) * np.exp(-t / 0.038)
    phase = 2.0 * np.pi * np.cumsum(f) / SR
    env = np.exp(-t / 0.105)
    click = hp(RNG.standard_normal(n) * np.exp(-t / 0.0025), 2200.0, order=2) * 0.22
    sig = np.sin(phase) * env + click
    return np.tanh(sig * drive) * 0.85


def synth_hat(dur_s: float = 0.055, open_amt: float = 0.018) -> np.ndarray:
    n = s2i(dur_s)
    t = np.arange(n) / SR
    noise = RNG.standard_normal(n) * np.exp(-t / open_amt)
    return hp(noise, 6800.0, order=3) * 0.45


def synth_rim() -> np.ndarray:
    n = s2i(0.08)
    t = np.arange(n) / SR
    body = (
        np.sin(2.0 * np.pi * 860.0 * t) * np.exp(-t / 0.009)
        + 0.6 * np.sin(2.0 * np.pi * 1640.0 * t) * np.exp(-t / 0.005)
    )
    snap = bp(RNG.standard_normal(n) * np.exp(-t / 0.0025), 1400.0, 5200.0, order=2) * 0.4
    return np.tanh((body + snap) * 1.4) * 0.50


def synth_snare(dur_s: float = 0.28) -> np.ndarray:
    n = s2i(dur_s)
    t = np.arange(n) / SR
    body = np.sin(2.0 * np.pi * (185.0 + 130.0 * np.exp(-t / 0.015)) * t) * np.exp(-t / 0.048)
    wires = bp(RNG.standard_normal(n) * np.exp(-t / 0.085), 1200.0, 9000.0, order=2)
    snap = hp(RNG.standard_normal(n) * np.exp(-t / 0.004), 3500.0, order=2) * 0.65
    return np.tanh((0.7 * body + 0.85 * wires + snap) * 1.55) * 0.88


def synth_slam_hit(dur_s: float = 0.62) -> np.ndarray:
    """Hard Spider-Verse comic panel slam: sub thump + metallic crack + crunch."""
    n = s2i(dur_s)
    t = np.arange(n) / SR
    f = 38.0 + 170.0 * np.exp(-t / 0.045)
    sub = np.sin(2.0 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.16)
    clang = (
        0.5 * np.sin(2.0 * np.pi * 412.0 * t)
        + 0.35 * np.sin(2.0 * np.pi * 765.0 * t)
        + 0.25 * np.sin(2.0 * np.pi * 1390.0 * t)
    ) * np.exp(-t / 0.07)
    noise = bp(RNG.standard_normal(n) * np.exp(-t / 0.095), 400.0, 6200.0, order=2) * 0.9
    return np.tanh((1.25 * sub + 0.6 * clang + noise) * 1.9) * 0.95


def synth_rgb_glitch(dur_s: float = 0.13) -> np.ndarray:
    """Razor bit-crushed RGB glitch snap in stereo."""
    n = s2i(dur_s)
    out = empty_stereo(n)
    t = np.arange(n) / SR
    for ch in range(2):
        raw = RNG.standard_normal(n) * 0.7 + np.sin(2.0 * np.pi * (920.0 + ch * 180.0) * t) * 0.6
        # Sample-rate hold (decimation)
        hold = 14 if ch == 0 else 19
        crushed = np.repeat(raw[::hold], hold)[:n]
        # 3-bit quantization
        crushed = np.round(crushed * 4.0) / 4.0
        env = np.exp(-t / 0.042)
        env[: s2i(0.008)] *= np.linspace(0.2, 1.0, s2i(0.008))
        out[:, ch] = bp(crushed * env, 450.0, 11000.0, order=2) * 0.78
    return out


# ---------------------------------------------------------------------------
# STEM 1: 01_tick_perc.wav
# ---------------------------------------------------------------------------
def build_tick_perc(room_ir: np.ndarray) -> np.ndarray:
    print("Building Stem 1: 01_tick_perc.wav ...")
    buf = empty_stereo()

    # 0.0 - 10.0s: 120 BPM sparse crisp Nolan watch tick (0.5s grid)
    tick_times = np.arange(0.0, 9.8, 0.5)
    for k, ts in enumerate(tick_times):
        alt = (k % 2 == 1)
        accent = (k == 0 or abs(ts - 1.5) < 0.01)
        add_stereo(buf, synth_watch_tick(accent=accent, pitch_alt=alt, spring_tail=0.09), ts, gain=0.62 if not accent else 0.78, pan=0.08 if alt else -0.08)

    # Double tick right at 0.0s (matches cursor ignition) + tick at 1.8s fracture
    add_stereo(buf, synth_watch_tick(accent=False, pitch_alt=True, spring_tail=0.06), 0.095, gain=0.44, pan=0.14)
    add_stereo(buf, synth_watch_tick(accent=True, pitch_alt=False, spring_tail=0.12), 1.80, gain=0.72, pan=-0.05)

    # Heartbeat double-thumps at 7.5s and 8.5s
    for hb_t in [7.5, 8.5]:
        add_stereo(buf, synth_heartbeat_thump(strength=1.0, low_hz=48.0), hb_t, gain=0.80, pan=0.0)
        add_stereo(buf, synth_heartbeat_thump(strength=0.68, low_hz=44.0), hb_t + 0.24, gain=0.62, pan=0.0)

    # 10.0 - 20.0s: Warm muted shaker/rim groove (~96 BPM laid-back nostalgia)
    shaker_step = 60.0 / 96.0 / 2.0  # 0.3125s 8ths
    t_sh = 10.15
    idx_sh = 0
    while t_sh < 16.5:
        n_s = s2i(0.065)
        tt = np.arange(n_s) / SR
        sh = bp(RNG.standard_normal(n_s) * np.exp(-tt / 0.018), 3200.0, 9200.0, order=2)
        g = 0.16 if (idx_sh % 2 == 0) else 0.09
        add_stereo(buf, sh, t_sh, gain=g, pan=0.22 if idx_sh % 2 == 0 else -0.22)
        if idx_sh % 4 == 2:
            add_stereo(buf, synth_rim(), t_sh, gain=0.24, pan=-0.16)
        t_sh += shaker_step
        idx_sh += 1

    # 1 loud ominous echoed watch tick at 19.7s
    ominous = synth_watch_tick(accent=True, pitch_alt=False, spring_tail=0.19, dur_s=0.28)
    add_stereo(buf, ominous, 19.70, gain=1.05, pan=0.0)
    add_stereo(buf, ominous * 0.55, 19.83, gain=0.68, pan=-0.35)
    add_stereo(buf, ominous * 0.32, 19.91, gain=0.45, pan=0.35)

    # 20.0 - 30.0s: Punchy 126 BPM ticking kick/hat pulse + snare at 25.2s
    beat_126 = 60.0 / 126.0
    t_b = 20.0
    k_idx = 0
    while t_b < 29.95:
        # Energy escalates after 23.0s
        if t_b >= 20.45:
            add_stereo(buf, synth_kick(dur_s=0.32, f_start=155.0, f_end=45.0, drive=1.9), t_b, gain=0.72 if t_b < 23.0 else 0.82, pan=0.0)
        # Ticking clock 8th pulse
        add_stereo(buf, synth_watch_tick(accent=(k_idx % 2 == 0), pitch_alt=(k_idx % 2 == 1), spring_tail=0.05), t_b, gain=0.28 if t_b < 23.0 else 0.38, pan=-0.18 if k_idx % 2 == 0 else 0.18)
        if t_b + beat_126 * 0.5 < 29.95:
            add_stereo(buf, synth_hat(open_amt=0.015), t_b + beat_126 * 0.5, gain=0.34 if t_b < 23.0 else 0.44, pan=0.26)
            if t_b >= 23.0:
                add_stereo(buf, synth_watch_tick(accent=False, pitch_alt=True, spring_tail=0.04), t_b + beat_126 * 0.5, gain=0.22, pan=0.20)
        t_b += beat_126
        k_idx += 1

    # Sharp snare hit at 25.2s
    add_stereo(buf, synth_snare(dur_s=0.32), 25.20, gain=0.92, pan=0.0)

    # 30.0 - 40.0s: Driving 132 BPM climax pulse + hard slam hits
    beat_132 = 60.0 / 132.0
    t_b = 30.0
    k_idx = 0
    while t_b < 39.85:
        add_stereo(buf, synth_kick(dur_s=0.34, f_start=175.0, f_end=42.0, drive=2.2), t_b, gain=0.88 if t_b < 36.8 else 0.68, pan=0.0)
        # Offbeat crisp hat & clockwork ticks
        add_stereo(buf, synth_hat(open_amt=0.022), t_b + beat_132 * 0.5, gain=0.45 if t_b < 36.8 else 0.32, pan=-0.24 if k_idx % 2 == 0 else 0.24)
        add_stereo(buf, synth_watch_tick(accent=True, pitch_alt=(k_idx % 2 == 1), spring_tail=0.055), t_b, gain=0.36, pan=0.14 if k_idx % 2 == 0 else -0.14)
        if t_b < 36.8 and t_b + beat_132 * 0.25 < 36.8:
            add_stereo(buf, synth_hat(open_amt=0.01), t_b + beat_132 * 0.25, gain=0.20, pan=0.32)
            add_stereo(buf, synth_hat(open_amt=0.01), t_b + beat_132 * 0.75, gain=0.24, pan=-0.32)
        if k_idx % 2 == 1 and t_b < 36.8:
            add_stereo(buf, synth_snare(dur_s=0.24), t_b, gain=0.48, pan=0.0)
        t_b += beat_132
        k_idx += 1

    # 4 Hard Slam Hits at exact Shot 11 timestamps
    for slam_t in [33.40, 34.25, 35.10, 35.95]:
        add_stereo(buf, synth_slam_hit(), slam_t, gain=0.88, pan=0.0)

    # 40.0 - 48.8s: Halftime 90 BPM lonely watch tick fading into silence
    beat_90 = 60.0 / 90.0
    t_b = 40.2
    k_idx = 0
    while t_b < 48.72:
        fade = np.clip(1.0 - (t_b - 40.0) / 8.7, 0.12, 1.0)
        add_stereo(
            buf,
            synth_watch_tick(accent=(k_idx % 2 == 0), pitch_alt=(k_idx % 2 == 1), spring_tail=0.11),
            t_b,
            gain=0.52 * fade,
            pan=-0.10 if k_idx % 2 == 0 else 0.10,
        )
        t_b += beat_90
        k_idx += 1

    # Emotional muted heartbeat at 46.8s (Shot 15 entry)
    add_stereo(buf, synth_heartbeat_thump(strength=0.95, low_hz=46.0), 46.80, gain=0.72, pan=0.0)

    # Subtle room reverb on perc stem before vacuum gate
    buf = apply_reverb(buf, room_ir, wet=0.14)

    # 48.8 - 50.0s: COMPLETE VACUUM SILENCE
    enforce_vacuum_silence(buf, 48.8, 50.0)

    # 50.0 - 57.0s: Deep sparse heartbeat pulse swelling with dawn
    dawn_beats = [(50.05, 0.72), (51.85, 0.62), (53.65, 0.78), (54.20, 0.90), (55.65, 0.66)]
    for dt_s, st in dawn_beats:
        add_stereo(buf, synth_heartbeat_thump(strength=st, low_hz=45.0), dt_s, gain=0.80, pan=0.0)

    # 57.0 - 60.0s: Crisp lone watch ticks at 57.6s and 58.9s, tailing cleanly to zero
    add_stereo(buf, synth_watch_tick(accent=True, pitch_alt=False, spring_tail=0.14), 57.60, gain=0.68, pan=0.0)
    add_stereo(buf, synth_watch_tick(accent=False, pitch_alt=True, spring_tail=0.16), 58.90, gain=0.58, pan=0.05)

    # Smooth tail to exact zero at 60.0s
    tail = s2i(0.55)
    buf[-tail:, :] *= np.linspace(1.0, 0.0, tail)[:, None] ** 1.5
    enforce_vacuum_silence(buf, 48.8, 50.0)

    return soft_limit(buf, ceiling_db=-2.0, drive=1.12)


# ---------------------------------------------------------------------------
# STEM 2: 02_sfx_foley.wav
# ---------------------------------------------------------------------------
def build_sfx_foley(hall_ir: np.ndarray) -> np.ndarray:
    print("Building Stem 2: 02_sfx_foley.wav ...")
    buf = empty_stereo()

    # 1.8s: Digital shatter + whoosh burst
    n_sh = s2i(0.95)
    t_sh = np.arange(n_sh) / SR
    whoosh_noise = pink_noise(n_sh) * (1.0 - np.exp(-t_sh / 0.035)) * np.exp(-t_sh / 0.28)
    whoosh_lo = bp(whoosh_noise, 220.0, 1400.0, order=2)
    whoosh_hi = bp(whoosh_noise, 2200.0, 10500.0, order=2)
    # Glassy harmonic crackle shards
    crackle = np.zeros(n_sh)
    for _ in range(16):
        st = int(RNG.integers(0, s2i(0.32)))
        ln = min(n_sh - st, s2i(0.18))
        tt = np.arange(ln) / SR
        fr = RNG.uniform(1800.0, 7400.0)
        crackle[st : st + ln] += np.sin(2.0 * np.pi * fr * tt) * np.exp(-tt / RNG.uniform(0.015, 0.055)) * 0.11
    shatter_st = np.column_stack([whoosh_lo + whoosh_hi * 0.6 + crackle * 0.9, whoosh_lo * 0.95 + whoosh_hi * 0.75 + np.roll(crackle, 40) * 0.9])
    add_stereo(buf, shatter_st, 1.78, gain=0.68)

    # 3.2 - 6.6s: Rising Shepard-tone-like tunnel whoosh
    n_rp = s2i(3.45)
    t_rp = np.arange(n_rp) / SR
    u = t_rp / 3.45
    shep = empty_stereo(n_rp)
    for k in range(5):
        # 5 octave-spaced partials gliding upward continuously
        oct_pos = (u * 1.15 + k * 0.20) % 1.0
        freq = 55.0 * (2.0 ** (oct_pos * 5.0))
        bell = np.sin(np.pi * oct_pos) ** 1.7
        ph = 2.0 * np.pi * np.cumsum(freq) / SR
        pan_l = np.sin(np.pi * (0.2 + 0.6 * ((k % 2))))
        shep[:, 0] += np.sin(ph + k * 0.7) * bell * 0.16 * (0.7 + 0.3 * pan_l)
        shep[:, 1] += np.sin(ph - k * 0.7) * bell * 0.16 * (1.0 - 0.3 * pan_l)
    # Filtered tunnel wind sweep
    wind_t = np.column_stack([pink_noise(n_rp), pink_noise(n_rp)])
    wind_t = bp(wind_t, 180.0, 2600.0, order=2) * ((u ** 1.4) * np.sin(np.pi * u) ** 0.45 * 0.30)[:, None]
    env_rp = np.clip(u / 0.10, 0.0, 1.0) * np.clip((1.0 - u) / 0.08, 0.0, 1.0)
    add_stereo(buf, (shep + wind_t) * env_rp[:, None], 3.20, gain=0.80)

    # 9.8s: RGB glitch snap #1
    add_stereo(buf, synth_rgb_glitch(0.14), 9.80, gain=0.72)

    # 10.0 - 16.5s: Subtle warm vinyl crackle & gentle breeze
    n_vn = s2i(6.5)
    t_vn = np.arange(n_vn) / SR
    vinyl_env = np.clip(t_vn / 0.25, 0.0, 1.0) * np.clip((6.5 - t_vn) / 0.35, 0.0, 1.0)
    crackle_bed = empty_stereo(n_vn)
    for ch in range(2):
        hiss = lp(RNG.standard_normal(n_vn), 5500.0, order=2) * 0.014
        pops = np.zeros(n_vn)
        n_pops = 42
        pop_pos = RNG.integers(0, n_vn - 10, size=n_pops)
        for pp in pop_pos:
            pops[pp : pp + 6] += RNG.uniform(0.08, 0.28) * np.array([1.0, -0.5, 0.25, -0.1, 0.05, 0.0])
        crackle_bed[:, ch] = (hiss + pops) * vinyl_env
    # Gentle breeze
    breeze = np.column_stack([pink_noise(n_vn), pink_noise(n_vn)])
    breeze = bp(breeze, 180.0, 1500.0, order=2) * (0.045 + 0.02 * np.sin(2.0 * np.pi * 0.35 * t_vn))[:, None] * vinyl_env[:, None]
    add_stereo(buf, crackle_bed + breeze, 10.0, gain=0.85)

    # 11.6s: Paper-plane air fwip
    n_pp = s2i(0.42)
    t_pp = np.arange(n_pp) / SR
    pp_sig = bp(pink_noise(n_pp), 700.0, 3800.0, order=2) * np.sin(np.pi * t_pp / 0.42) ** 1.6 * 0.24
    add_stereo(buf, pp_sig, 11.55, gain=0.70, pan=0.28)

    # 13.2s, 14.0s, 14.8s: Tactile comic panel snaps
    for p_t, p_pan in [(13.20, -0.25), (14.00, 0.0), (14.80, 0.25)]:
        n_ps = s2i(0.045)
        tt = np.arange(n_ps) / SR
        ps = bp(RNG.standard_normal(n_ps) * np.exp(-tt / 0.005), 1100.0, 6500.0, order=2) * 0.42
        add_stereo(buf, ps, p_t, gain=0.65, pan=p_pan)

    # 16.5 - 19.95s: Soft village breeze rising gently
    n_vb = s2i(3.45)
    t_vb = np.arange(n_vb) / SR
    vb = np.column_stack([pink_noise(n_vb), pink_noise(n_vb)])
    vb = bp(vb, 160.0, 1400.0, order=2) * (0.04 + 0.07 * (t_vb / 3.45) ** 1.3)[:, None]
    vb[-s2i(0.08) :, :] *= np.linspace(1.0, 0.0, s2i(0.08))[:, None]
    add_stereo(buf, vb, 16.50, gain=0.75)

    # 20.0s: MASSIVE sub-bass drop (110Hz -> 32Hz exponential pitch drop with soft saturation) + crisp laptop-lid clack
    n_dr = s2i(1.85)
    t_dr = np.arange(n_dr) / SR
    f_dr = 32.0 + (110.0 - 32.0) * np.exp(-t_dr / 0.24)
    ph_dr = 2.0 * np.pi * np.cumsum(f_dr) / SR
    env_dr = (1.0 - np.exp(-t_dr / 0.006)) * np.exp(-t_dr / 0.68)
    sub_drop = np.sin(ph_dr) * 0.95 + 0.22 * np.sin(2.0 * ph_dr) * np.exp(-t_dr / 0.28)
    sub_drop = np.tanh(sub_drop * 1.95) * env_dr * 0.92
    # Crisp laptop-lid clack transient
    n_cl = s2i(0.09)
    t_cl = np.arange(n_cl) / SR
    clack = (
        bp(RNG.standard_normal(n_cl) * np.exp(-t_cl / 0.003), 1600.0, 8200.0, order=3) * 0.85
        + np.sin(2.0 * np.pi * 420.0 * t_cl) * np.exp(-t_cl / 0.011) * 0.48
        + np.sin(2.0 * np.pi * 1180.0 * t_cl) * np.exp(-t_cl / 0.006) * 0.35
    )
    add_stereo(buf, sub_drop, 20.00, gain=0.95, pan=0.0)
    add_stereo(buf, clack, 20.00, gain=0.80, pan=-0.06)

    # 25.2s: RGB glitch snap #2
    add_stereo(buf, synth_rgb_glitch(0.16), 25.20, gain=0.82)

    # 26.5 - 30.0s: Soft mechanical keyboard typing texture in stereo field
    tk = 26.55
    while tk < 29.85:
        n_k = s2i(0.055)
        tt = np.arange(n_k) / SR
        f_thock = RNG.uniform(290.0, 440.0)
        key_click = (
            bp(RNG.standard_normal(n_k) * np.exp(-tt / 0.0022), 2400.0, 7800.0, order=2) * 0.36
            + np.sin(2.0 * np.pi * f_thock * tt) * np.exp(-tt / 0.008) * 0.16
        )
        add_stereo(buf, key_click, tk, gain=RNG.uniform(0.28, 0.46), pan=RNG.uniform(-0.55, 0.55))
        tk += RNG.uniform(0.065, 0.145)

    # 27.5s: Electric node zip
    n_zp = s2i(0.28)
    t_zp = np.arange(n_zp) / SR
    f_zp = 280.0 * (2.0 ** (t_zp / 0.11))
    zip_sig = np.sin(2.0 * np.pi * np.cumsum(f_zp) / SR) * np.exp(-t_zp / 0.09) * 0.25
    add_stereo(buf, zip_sig, 27.50, gain=0.72, pan=0.20)

    # 30.2s: Sub-bass lock punch
    n_lk = s2i(0.65)
    t_lk = np.arange(n_lk) / SR
    f_lk = 40.0 + 140.0 * np.exp(-t_lk / 0.055)
    lock_sub = np.tanh(np.sin(2.0 * np.pi * np.cumsum(f_lk) / SR) * 1.8) * np.exp(-t_lk / 0.22) * 0.85
    lock_tick = bp(RNG.standard_normal(s2i(0.03)) * np.exp(-np.arange(s2i(0.03)) / SR / 0.003), 3000.0, 10000.0, order=2) * 0.55
    add_stereo(buf, lock_sub, 30.20, gain=0.88, pan=0.0)
    add_stereo(buf, lock_tick, 30.20, gain=0.75, pan=0.0)

    # 34.25s: Subtle countdown beep (00:00)
    n_bp = s2i(0.16)
    t_bp = np.arange(n_bp) / SR
    beep = np.sin(2.0 * np.pi * 1174.66 * t_bp) * np.exp(-t_bp / 0.065) * 0.28
    add_stereo(buf, beep, 34.25, gain=0.75, pan=0.0)

    # 36.8s: Delicate glass shimmer chime (FM bell chord)
    n_ch = s2i(2.2)
    t_ch = np.arange(n_ch) / SR
    chime = empty_stereo(n_ch)
    for fi, freq in enumerate([1174.66, 1479.98, 1760.00, 2349.32]):
        env_c = (1.0 - np.exp(-t_ch / 0.004)) * np.exp(-t_ch / (0.65 + 0.25 * fi))
        mod = np.sin(2.0 * np.pi * freq * 2.0 * t_ch) * np.exp(-t_ch / 0.28) * 1.4
        tone = np.sin(2.0 * np.pi * freq * t_ch + mod) * env_c * 0.14
        pan = -0.35 + 0.23 * fi
        add_stereo(chime, tone, 0.0 + fi * 0.025, gain=1.0, pan=pan)
    add_stereo(buf, chime, 36.80, gain=0.85)

    # 40.0 - 46.8s: Soft atmospheric rain patter on glass (very gentle)
    n_rn = s2i(6.8)
    t_rn = np.arange(n_rn) / SR
    rn_env = np.clip(t_rn / 0.5, 0.0, 1.0) * np.clip((6.8 - t_rn) / 0.6, 0.0, 1.0)
    rain = np.column_stack([pink_noise(n_rn), pink_noise(n_rn)])
    rain = bp(rain, 1400.0, 7200.0, order=2) * 0.026 * rn_env[:, None]
    add_stereo(buf, rain, 40.00, gain=0.75)

    # 47.6s: Soft atmospheric exhale wind swell
    n_ex = s2i(1.15)
    t_ex = np.arange(n_ex) / SR
    ex_env = np.sin(np.pi * (t_ex / 1.15)) ** 1.4
    ex_noise = np.column_stack([pink_noise(n_ex), pink_noise(n_ex)])
    ex_wind = bp(ex_noise, 280.0, 1900.0, order=2) * ex_env[:, None] * 0.24
    add_stereo(buf, ex_wind, 47.60, gain=0.80)

    # Apply lush reverb to 0.0 - 48.8s before vacuum gate
    buf = apply_reverb(buf, hall_ir, wet=0.22)

    # 48.8 - 50.0s: COMPLETE VACUUM SILENCE
    enforce_vacuum_silence(buf, 48.8, 50.0)

    # 50.0 - 57.0s: Rooftop morning wind + gentle harmonic shimmer
    n_dw = s2i(7.0)
    t_dw = np.arange(n_dw) / SR
    u_dw = t_dw / 7.0
    dw_env = np.clip(u_dw / 0.14, 0.0, 1.0) * np.clip((1.0 - u_dw) / 0.08, 0.0, 1.0)
    dawn_wind = np.column_stack([pink_noise(n_dw), pink_noise(n_dw)])
    dawn_wind = bp(dawn_wind, 220.0, 2600.0, order=2) * (0.065 + 0.06 * np.sin(np.pi * u_dw))[:, None] * dw_env[:, None]
    # Gentle harmonic sparkle shimmer (D5, A5, F#6)
    shimmer = empty_stereo(n_dw)
    for fi, fr in enumerate([NOTE_FREQ["D5"], NOTE_FREQ["A5"], NOTE_FREQ["F#6"], NOTE_FREQ["E6"]]):
        lfo = 0.55 + 0.45 * np.sin(2.0 * np.pi * (0.35 + fi * 0.17) * t_dw + fi * 1.1)
        shimmer[:, 0] += np.sin(2.0 * np.pi * fr * 1.0015 * t_dw) * lfo * 0.032
        shimmer[:, 1] += np.sin(2.0 * np.pi * fr * 0.9985 * t_dw) * lfo * 0.032
    shimmer *= (np.clip(u_dw / 0.25, 0.0, 1.0) * np.clip((1.0 - u_dw) / 0.06, 0.0, 1.0))[:, None]
    add_stereo(buf, dawn_wind + shimmer, 50.00, gain=0.90)

    # 57.0s: Reverse vacuum iris-snap into silence
    n_rv = s2i(0.42)
    t_rv = np.arange(n_rv) / SR
    rev_env = (t_rv / 0.42) ** 3.6
    rev_noise = np.column_stack([pink_noise(n_rv), pink_noise(n_rv)])
    rev_snap = bp(rev_noise, 320.0, 6800.0, order=2) * rev_env[:, None] * 0.65
    # Snap cutoff cleanly right at 57.00s
    rev_snap[-s2i(0.006) :, :] *= np.linspace(1.0, 0.0, s2i(0.006))[:, None]
    add_stereo(buf, rev_snap, 56.58, gain=0.90)

    # Hard cut after 57.0s so iris-snap slams into pure loop stillness
    iris_cut = s2i(57.00)
    buf[iris_cut:, :] *= np.exp(-np.arange(N - iris_cut) / (SR * 0.09))[:, None]
    buf[-s2i(0.3) :, :] = 0.0
    enforce_vacuum_silence(buf, 48.8, 50.0)

    return soft_limit(buf, ceiling_db=-2.0, drive=1.10)


# ---------------------------------------------------------------------------
# STEM 3: 03_music_score.wav
# ---------------------------------------------------------------------------
def synth_warm_pad_chord(freqs: list[float], dur_s: float, cutoff: float = 950.0, detune: float = 0.0035, attack_s: float = 0.45, release_s: float = 0.55) -> np.ndarray:
    """Lush analog supersaw-like stereo pad chord."""
    n = s2i(dur_s)
    t = np.arange(n) / SR
    out = empty_stereo(n)
    for fi, f in enumerate(freqs):
        for ch, sgn in [(0, -1.0), (1, 1.0)]:
            f1 = f * (1.0 + sgn * detune)
            f2 = f * (1.0 - sgn * detune * 0.55)
            ph1 = (f1 * t + 0.17 * fi) % 1.0
            ph2 = (f2 * t + 0.43 * fi) % 1.0
            saw = 0.5 * (polyblep_saw(ph1, f1 / SR) + polyblep_saw(ph2, f2 / SR))
            sine = np.sin(2.0 * np.pi * f * t)
            out[:, ch] += (0.58 * saw + 0.42 * sine) / max(len(freqs), 1)
    out = lp(out, cutoff, order=3)
    env = np.clip(t / max(attack_s, 0.005), 0.0, 1.0) ** 1.4
    env *= np.clip((dur_s - t) / max(release_s, 0.005), 0.0, 1.0) ** 1.3
    return out * env[:, None]


def synth_epiano_chord(freqs: list[float], dur_s: float) -> np.ndarray:
    """Warm nostalgic electric-piano / felt-keys chord with subtle tine sparkle."""
    n = s2i(dur_s)
    t = np.arange(n) / SR
    out = empty_stereo(n)
    for fi, f in enumerate(freqs):
        pan = -0.30 + 0.60 * (fi / max(len(freqs) - 1, 1))
        env = (1.0 - np.exp(-t / 0.012)) * np.exp(-t / (dur_s * 0.58))
        tine = np.sin(2.0 * np.pi * f * 2.0 * t) * np.exp(-t / 0.22) * 0.18
        body = (np.sin(2.0 * np.pi * f * t) + 0.12 * np.sin(2.0 * np.pi * f * 3.0 * t) * np.exp(-t / 0.45))
        tone = (body + tine) * env * 0.24
        add_stereo(out, tone, 0.0 + fi * 0.018, gain=1.0, pan=pan)
    return lp(out, 2600.0, order=2)


def synth_arp_pluck(freq: float, dur_s: float = 0.20, cutoff: float = 1400.0) -> np.ndarray:
    n = s2i(dur_s)
    t = np.arange(n) / SR
    ph = (freq * t) % 1.0
    sig = 0.65 * polyblep_saw(ph, freq / SR) + 0.35 * np.sin(2.0 * np.pi * freq * t)
    sig = lp(sig, cutoff, order=2)
    env = (1.0 - np.exp(-t / 0.004)) * np.exp(-t / 0.095)
    return sig * env * 0.42


def synth_felt_piano_note(freq: float, dur_s: float = 2.6) -> np.ndarray:
    n = s2i(dur_s)
    t = np.arange(n) / SR
    env = (1.0 - np.exp(-t / 0.015)) * np.exp(-t / 1.15)
    tone = (
        0.72 * np.sin(2.0 * np.pi * freq * t)
        + 0.20 * np.sin(2.0 * np.pi * freq * 2.0 * t) * np.exp(-t / 0.72)
        + 0.08 * np.sin(2.0 * np.pi * freq * 3.0 * t) * np.exp(-t / 0.35)
    ) * env
    return lp(tone, 1850.0, order=2) * 0.34


def build_music_score(hall_ir: np.ndarray) -> np.ndarray:
    print("Building Stem 3: 03_music_score.wav ...")
    buf = empty_stereo()

    # 0.0 - 10.0s: Deep dark sub drone (D1 / A1) + subtle rising tension shimmer
    n_0 = s2i(10.0)
    t_0 = np.arange(n_0) / SR
    u_0 = t_0 / 10.0
    drone = empty_stereo(n_0)
    sub_d1 = np.sin(2.0 * np.pi * NOTE_FREQ["D1"] * t_0) * 0.58 + np.sin(2.0 * np.pi * NOTE_FREQ["A1"] * t_0) * 0.30
    sub_warm = synth_warm_pad_chord([NOTE_FREQ["D2"], NOTE_FREQ["A2"], NOTE_FREQ["D3"]], 10.0, cutoff=280.0, attack_s=0.8, release_s=0.05)
    drone[:, 0] = sub_d1
    drone[:, 1] = sub_d1
    drone = drone * np.clip(t_0 / 0.45, 0.0, 1.0)[:, None] + sub_warm * 0.42
    # Rising tension shimmer (high detuned fifths D5/A5/E5)
    shimmer = synth_warm_pad_chord([NOTE_FREQ["D4"], NOTE_FREQ["A4"], NOTE_FREQ["E5"]], 7.2, cutoff=2400.0, detune=0.005, attack_s=3.5, release_s=0.08)
    sh_gain = np.linspace(0.05, 0.36, shimmer.shape[0])[:, None] ** 1.4
    add_stereo(buf, drone, 0.0, gain=0.68)
    add_stereo(buf, shimmer * sh_gain, 2.8, gain=0.72)

    # Hard cut at 10.0s for bright Act I reveal
    buf[s2i(9.95) : s2i(10.0), :] *= np.linspace(1.0, 0.0, s2i(0.05))[:, None]

    # 10.0 - 20.0s: Warm nostalgic major-7th electric-piano / pad chords
    nostalgic_chords = [
        (10.0, 2.55, ["D3", "F#3", "A3", "C#4", "E4"]),  # Dmaj9
        (12.5, 2.55, ["B2", "D3", "F#3", "A3", "D4"]),   # Bm7
        (15.0, 2.55, ["G2", "B2", "D3", "F#3", "A3"]),   # Gmaj9
        (17.5, 2.48, ["A2", "D3", "E3", "G3", "B3"]),    # A11 / warm suspension
    ]
    for st, dur, names in nostalgic_chords:
        freqs = [NOTE_FREQ[n] for n in names]
        add_stereo(buf, synth_epiano_chord(freqs, dur), st, gain=0.76)
        add_stereo(buf, synth_warm_pad_chord(freqs[:4], dur, cutoff=920.0, attack_s=0.5, release_s=0.45), st, gain=0.40)

    # Clean cut right before 20.0s drop
    buf[s2i(19.90) : s2i(20.0), :] *= np.linspace(1.0, 0.0, s2i(0.10))[:, None]

    # 20.0 - 30.0s: Cold indigo pulsing synth arpeggio building energy (D minor)
    step_16 = 60.0 / 126.0 / 2.0  # crisp 8th-note driving pulse
    arp_notes = ["D3", "A3", "F3", "D4", "C4", "A3", "E3", "G3"]
    ta = 20.45
    ai = 0
    while ta < 29.92:
        prog = (ta - 20.0) / 10.0
        cutoff = 620.0 + 2100.0 * (prog ** 1.3)
        note = arp_notes[ai % len(arp_notes)]
        pan = -0.32 if (ai % 2 == 0) else 0.32
        add_stereo(buf, synth_arp_pluck(NOTE_FREQ[note], dur_s=step_16 * 0.92, cutoff=cutoff), ta, gain=0.40 + 0.28 * prog, pan=pan)
        ta += step_16
        ai += 1

    # Low tension brass-synth swell (23.0 - 29.98s)
    brass_dm = synth_warm_pad_chord([NOTE_FREQ["D2"], NOTE_FREQ["A2"], NOTE_FREQ["D3"], NOTE_FREQ["F3"]], 6.95, cutoff=1450.0, detune=0.0045, attack_s=3.2, release_s=0.08)
    b_env = np.linspace(0.22, 0.95, brass_dm.shape[0])[:, None]
    add_stereo(buf, brass_dm * b_env, 23.0, gain=0.58)

    # 30.0 - 40.0s: Driving cinematic ostinato + brassy warm synth swell at peak velocity
    step_132 = 60.0 / 132.0 / 2.0
    ost_prog = [
        (30.0, 3.4, ["D2", "A2", "D3", "F3", "A3"]),    # Dm
        (33.4, 1.7, ["Bb1", "F2", "Bb2", "D3", "F3"]),  # Bb
        (35.1, 1.7, ["C2", "G2", "C3", "E3", "G3"]),    # C
        (36.8, 3.18, ["D2", "A2", "D3", "F#3", "A3"]),  # D major triumphant arrival (Internship!)
    ]
    for st, dur, names in ost_prog:
        freqs = [NOTE_FREQ[n] for n in names]
        # Brassy warm pad swell
        cut = 1650.0 if st < 36.8 else 2200.0
        add_stereo(buf, synth_warm_pad_chord(freqs, dur, cutoff=cut, detune=0.005, attack_s=0.25, release_s=0.30), st, gain=0.56 if st < 36.8 else 0.64)
        # Driving pulsing bass/ostinato 8ths
        to = st
        oi = 0
        while to < st + dur - 0.05:
            fn = freqs[0] if oi % 2 == 0 else freqs[2]
            add_stereo(buf, synth_arp_pluck(fn, dur_s=step_132 * 0.88, cutoff=1350.0 if oi % 2 == 0 else 2100.0), to, gain=0.52 if oi % 2 == 0 else 0.34, pan=0.0 if oi % 2 == 0 else 0.25 * (1 if oi % 4 == 1 else -1))
            to += step_132
            oi += 1

    # 40.0 - 48.8s: Stripped-back melancholic single-note piano/pad suspension
    add_stereo(buf, synth_warm_pad_chord([NOTE_FREQ["D2"], NOTE_FREQ["A2"], NOTE_FREQ["D3"]], 8.6, cutoff=420.0, attack_s=0.9, release_s=1.2), 40.0, gain=0.34)
    piano_notes = [
        (40.3, "A4", 2.8),
        (41.9, "F4", 2.7),
        (43.5, "E4", 2.6),
        (45.1, "D4", 2.8),
        (46.7, "A3", 2.0),
    ]
    for pt, pn, pd in piano_notes:
        add_stereo(buf, synth_felt_piano_note(NOTE_FREQ[pn], dur_s=pd), pt, gain=0.72, pan=-0.12 if pn in ("F4", "D4") else 0.12)

    # Apply lush cinema reverb to score before vacuum gate
    buf = apply_reverb(buf, hall_ir, wet=0.28)

    # 48.8 - 50.0s: COMPLETE VACUUM SILENCE
    enforce_vacuum_silence(buf, 48.8, 50.0)

    # 50.0 - 57.0s: Glorious wide stereo sunrise orchestral-synth swell (resolving to radiant D major add9!)
    sunrise_chords = [
        (50.0, 2.35, ["D2", "A2", "D3", "F#3", "A3", "E4", "D5"], 2600.0),   # Dmaj9
        (52.2, 2.05, ["B1" if "B1" in NOTE_FREQ else "B2", "F#2", "B2", "D3", "F#3", "A3", "E4"], 2400.0),  # Bm11
        (54.0, 3.00, ["D2", "A2", "D3", "F#3", "A3", "E4", "F#4", "A4", "D5"], 3200.0),  # Radiant Dadd9 peak!
    ]
    dawn_buf = empty_stereo()
    for st, dur, names, cut in sunrise_chords:
        freqs = [NOTE_FREQ[n] for n in names]
        att = 0.75 if st == 50.0 else 0.35
        rel = 0.15 if st == 54.0 else 0.55
        chord = synth_warm_pad_chord(freqs, dur, cutoff=cut, detune=0.0055, attack_s=att, release_s=rel)
        add_stereo(dawn_buf, chord, st, gain=0.88 if st < 54.0 else 0.98)
        # Deep authoritative bass octave
        n_b = s2i(dur)
        tb = np.arange(n_b) / SR
        b_env = np.clip(tb / att, 0.0, 1.0) * np.clip((dur - tb) / rel, 0.0, 1.0)
        sub_b = np.sin(2.0 * np.pi * NOTE_FREQ["D1"] * tb) * b_env * 0.42
        add_stereo(dawn_buf, sub_b, st, gain=1.0, pan=0.0)

    dawn_buf = apply_reverb(dawn_buf, hall_ir, wet=0.34)
    # Trim cleanly at 57.0s for exact iris-collapse loop match
    i57 = s2i(57.00)
    buf[s2i(50.0) : i57, :] += dawn_buf[s2i(50.0) : i57, :]
    buf[i57 : i57 + s2i(0.06), :] *= np.linspace(1.0, 0.0, s2i(0.06))[:, None]

    # 57.0 - 60.0s: Instant drop to dark faint sub tail matching 0.0s for seamless looping!
    n_lt = N - i57
    t_lt = np.arange(n_lt) / SR
    loop_env = np.exp(-t_lt / 1.35) * np.clip((n_lt - np.arange(n_lt)) / s2i(0.35), 0.0, 1.0)
    loop_sub = (np.sin(2.0 * np.pi * NOTE_FREQ["D1"] * t_lt) * 0.55 + np.sin(2.0 * np.pi * NOTE_FREQ["A1"] * t_lt) * 0.25) * loop_env
    buf[i57:, 0] = loop_sub * 0.48
    buf[i57:, 1] = loop_sub * 0.48

    enforce_vacuum_silence(buf, 48.8, 50.0)
    return soft_limit(buf, ceiling_db=-2.0, drive=1.10)


# ---------------------------------------------------------------------------
# Verification Helpers
# ---------------------------------------------------------------------------
def measure_stats(name: str, stereo: np.ndarray) -> dict:
    peak = float(np.max(np.abs(stereo)))
    rms = float(np.sqrt(np.mean(stereo ** 2)))
    peak_db = 20.0 * np.log10(peak + 1e-18)
    rms_db = 20.0 * np.log10(rms + 1e-18)
    lufs = estimate_lufs(stereo)
    vac = stereo[s2i(48.8) : s2i(50.0), :]
    vac_peak = float(np.max(np.abs(vac)))
    vac_db = 20.0 * np.log10(vac_peak + 1e-18)
    print(
        f"  [{name:24s}] dur={stereo.shape[0]/SR:.2f}s | sr={SR} | "
        f"peak={peak_db:6.2f} dBFS | rms={rms_db:6.2f} dBFS | "
        f"est_LUFS={lufs:6.2f} | vac_peak={vac_peak:.2e} ({vac_db:6.1f} dBFS)"
    )
    return {
        "duration_s": stereo.shape[0] / SR,
        "samples": stereo.shape[0],
        "peak_dbfs": peak_db,
        "rms_dbfs": rms_db,
        "est_lufs": lufs,
        "vac_peak": vac_peak,
        "vac_dbfs": vac_db,
    }


def main() -> None:
    print(f"=== Building 2026 Recap Soundtrack ({DURATION:.2f}s @ {SR} Hz, {N:,} samples) ===")
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    # Shared stereo reverb IRs
    room_ir = make_ir_reverb(decay_s=0.68, predelay_s=0.012, cutoff_hz=5800.0)
    hall_ir = make_ir_reverb(decay_s=2.35, predelay_s=0.028, cutoff_hz=4400.0)

    # Generate stems
    stem_tick = build_tick_perc(room_ir)
    stem_sfx = build_sfx_foley(hall_ir)
    stem_score = build_music_score(hall_ir)

    # Save stems (24-bit PCM stereo) with clean dynamic headroom
    stem_tick = normalize_peak(stem_tick, -2.5)
    stem_sfx = normalize_peak(stem_sfx, -2.5)
    stem_score = normalize_peak(stem_score, -3.5)

    p_tick = OUT_DIR / "01_tick_perc.wav"
    p_sfx = OUT_DIR / "02_sfx_foley.wav"
    p_score = OUT_DIR / "03_music_score.wav"
    write_wav_24bit(p_tick, stem_tick)
    write_wav_24bit(p_sfx, stem_sfx)
    write_wav_24bit(p_score, stem_score)

    # Sum into Master with gentle vocal-pocket EQ dip (-3.5 dB @ 1.2 kHz, wide Q=0.65)
    print("Building Master: master_music_sfx_no_vo.wav ...")
    master = 0.80 * stem_tick + 0.82 * stem_sfx + 0.86 * stem_score
    master = peaking_eq(master, freq_hz=1200.0, gain_db=-3.5, q=0.65)

    # Enforce vacuum silence (48.8 - 50.0s) cleanly after zero-phase EQ
    enforce_vacuum_silence(master, 48.8, 50.0)

    # Target -14.0 LUFS integrated with ceiling strictly <= -1.0 dBFS
    cur_lufs = estimate_lufs(master)
    gain_db = target_gain = -14.0 - cur_lufs
    master = master * (10.0 ** (gain_db / 20.0))
    # Only engage gentle tanh limiter on peaks exceeding -1.0 dBFS
    peak_lin = float(np.max(np.abs(master))) + 1e-12
    ceiling = 10.0 ** (-1.0 / 20.0)
    if peak_lin > ceiling:
        master = np.tanh(master / peak_lin * 1.15) / np.tanh(1.15) * ceiling

    # Re-enforce vacuum silence and clean zero tail at 60.0s
    enforce_vacuum_silence(master, 48.8, 50.0)
    master[-s2i(0.08) :, :] *= np.linspace(1.0, 0.0, s2i(0.08))[:, None]

    p_master = OUT_DIR / "master_music_sfx_no_vo.wav"
    write_wav_24bit(p_master, master)

    print("\n=== Verification Report ===")
    measure_stats("01_tick_perc.wav", stem_tick)
    measure_stats("02_sfx_foley.wav", stem_sfx)
    measure_stats("03_music_score.wav", stem_score)
    measure_stats("master_music_sfx_no_vo.wav", master)

    print("\nAll files written successfully to:")
    for p in [p_tick, p_sfx, p_score, p_master]:
        print(f"  - {p} ({p.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
