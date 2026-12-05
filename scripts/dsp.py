#!/usr/bin/env python3
"""
Studio-grade procedural SFX & stereo mixing toolkit (48 kHz, NumPy + SciPy).
Provides pure acoustic building blocks (filters, modal resonators, waveguides,
swept filters, convolution room reverb, smooth look-ahead ducking, limiter,
and WAV I/O) so each film can synthesize custom physically-modeled foley.

Dependencies: numpy, scipy (optional: soundfile for 24-bit WAV; falls back to scipy.io.wavfile).
"""

from __future__ import annotations

import math
import os
from fractions import Fraction
from typing import Iterable, Sequence

import numpy as np
from scipy.ndimage import maximum_filter1d, uniform_filter1d
from scipy.signal import butter, fftconvolve, iirnotch, resample_poly, sosfilt

try:
    import soundfile as _sf
except ImportError:
    _sf = None
    from scipy.io import wavfile as _wavfile

SR = 48000
_DEFAULT_RNG = np.random.default_rng(7)


def make_rng(seed: int = 7) -> np.random.Generator:
    """Create a deterministic NumPy Generator for micro-variations."""
    return np.random.default_rng(seed)


def samples(dur: float) -> int:
    """Convert duration in seconds to an integer sample count."""
    return max(1, int(round(float(dur) * SR)))


def time_axis(dur: float) -> np.ndarray:
    """Return sample timestamps [0, dur) matching samples(dur)."""
    return np.arange(samples(dur), dtype=np.float64) / SR


# ---------------------------------------------------------------------------
# Envelopes
# ---------------------------------------------------------------------------

def env_exp(dur_or_n: float | int, tau: float) -> np.ndarray:
    """Exponential decay envelope exp(-t / tau)."""
    n = dur_or_n if isinstance(dur_or_n, (int, np.integer)) else samples(dur_or_n)
    t = np.arange(max(1, int(n)), dtype=np.float64) / SR
    return np.exp(-t / max(float(tau), 1e-6))


def env_ar(dur_or_n: float | int, attack: float = 0.005, release: float = 0.05) -> np.ndarray:
    """Linear attack followed by exponential release tail."""
    n = dur_or_n if isinstance(dur_or_n, (int, np.integer)) else samples(dur_or_n)
    n = max(1, int(n))
    env = np.ones(n, dtype=np.float64)
    na = min(n, max(0, int(round(attack * SR))))
    nr = min(n, max(0, int(round(release * SR))))
    if na > 0:
        env[:na] = np.linspace(0.0, 1.0, na, endpoint=False)
    if nr > 0:
        env[n - nr :] *= np.exp(-np.linspace(0.0, 6.0, nr))
    return env


def fade(x: np.ndarray, fade_in: float = 0.005, fade_out: float = 0.01) -> np.ndarray:
    """Apply smooth raised-cosine fade-in and fade-out to mono or stereo array."""
    y = np.array(x, dtype=np.float64, copy=True)
    n = len(y)
    ni = min(n, max(0, int(round(fade_in * SR))))
    no = min(n, max(0, int(round(fade_out * SR))))
    if ni > 1:
        w = 0.5 - 0.5 * np.cos(np.linspace(0.0, np.pi, ni))
        y[:ni] *= w[:, None] if y.ndim == 2 else w
    if no > 1:
        w = 0.5 + 0.5 * np.cos(np.linspace(0.0, np.pi, no))
        y[n - no :] *= w[:, None] if y.ndim == 2 else w
    return y


def norm(x: np.ndarray, peak: float = 1.0) -> np.ndarray:
    """Peak-normalize an array safely."""
    arr = np.asarray(x, dtype=np.float64)
    m = float(np.max(np.abs(arr))) if arr.size else 0.0
    return arr * (peak / m) if m > 1e-12 else arr


# ---------------------------------------------------------------------------
# Noise & Phase-Integrated Oscillators
# ---------------------------------------------------------------------------

def noise(dur: float, rng: np.random.Generator | None = None) -> np.ndarray:
    """White Gaussian noise."""
    r = rng or _DEFAULT_RNG
    return r.standard_normal(samples(dur))


def pink(dur: float, rng: np.random.Generator | None = None) -> np.ndarray:
    """Pink noise (-3 dB/octave) via spectral shaping; warm natural air/texture."""
    n = samples(dur)
    w = noise(dur, rng)
    spec = np.fft.rfft(w)
    freqs = np.fft.rfftfreq(n, 1.0 / SR)
    scale = np.where(freqs > 0, 1.0 / np.sqrt(np.maximum(freqs, 20.0)), 0.0)
    out = np.fft.irfft(spec * scale, n=n)
    return norm(hp(out, 20.0))


def brown(dur: float, rng: np.random.Generator | None = None) -> np.ndarray:
    """DC-removed Brownian noise (-6 dB/octave); deep rumble, wind, room tone."""
    w = np.cumsum(noise(dur, rng))
    w -= np.linspace(w[0], w[-1], len(w))
    return norm(hp(w, 20.0))


def sweep(freqs: np.ndarray | float, dur: float | None = None, phase0: float = 0.0) -> np.ndarray:
    """
    Phase-integrated sine oscillator: sin(phase0 + 2*pi*cumsum(f)/SR).
    Pass either a frequency array (length N) or a constant float + dur.
    """
    if np.ndim(freqs) == 0:
        if dur is None:
            raise ValueError("Provide dur when freqs is a scalar")
        f = np.full(samples(dur), float(freqs), dtype=np.float64)
    else:
        f = np.asarray(freqs, dtype=np.float64)
    phase = phase0 + 2.0 * np.pi * np.cumsum(f) / SR
    return np.sin(phase)


# ---------------------------------------------------------------------------
# Filters & Physical Material Models
# ---------------------------------------------------------------------------

def _clamp_freq(f: float) -> float:
    return float(np.clip(f, 10.0, SR * 0.49))


def lp(x: np.ndarray, cutoff: float, order: int = 2) -> np.ndarray:
    """Butterworth low-pass filter."""
    sos = butter(order, _clamp_freq(cutoff), btype="low", fs=SR, output="sos")
    return sosfilt(sos, np.asarray(x, dtype=np.float64), axis=0)


def hp(x: np.ndarray, cutoff: float, order: int = 2) -> np.ndarray:
    """Butterworth high-pass filter."""
    sos = butter(order, _clamp_freq(cutoff), btype="high", fs=SR, output="sos")
    return sosfilt(sos, np.asarray(x, dtype=np.float64), axis=0)


def bp(x: np.ndarray, lo: float, hi: float, order: int = 2) -> np.ndarray:
    """Butterworth band-pass filter."""
    f_lo = _clamp_freq(min(lo, hi))
    f_hi = _clamp_freq(max(lo, hi))
    if f_hi <= f_lo + 5.0:
        f_hi = min(SR * 0.49, f_lo + 20.0)
    sos = butter(order, [f_lo, f_hi], btype="band", fs=SR, output="sos")
    return sosfilt(sos, np.asarray(x, dtype=np.float64), axis=0)


def notch(x: np.ndarray, freq: float, q: float = 4.0) -> np.ndarray:
    """Notch filter to carve out harsh or vocal-competing frequencies."""
    from scipy.signal import lfilter
    b, a = iirnotch(_clamp_freq(freq), q, fs=SR)
    return lfilter(b, a, np.asarray(x, dtype=np.float64), axis=0)


def swept_bp(
    x: np.ndarray,
    f_curve: np.ndarray | Sequence[float],
    bw_ratio: float = 0.35,
    block: int = 480,
) -> np.ndarray:
    """
    Time-varying swept band-pass filter (great for air motion, passes, swells).
    f_curve: center frequency in Hz per sample (same length as x), or (f_start, f_end).
    """
    arr = np.asarray(x, dtype=np.float64)
    n = len(arr)
    fc = np.asarray(f_curve, dtype=np.float64)
    if fc.size == 2:
        fc = np.linspace(fc[0], fc[1], n)
    elif fc.size != n:
        fc = np.interp(np.linspace(0, 1, n), np.linspace(0, 1, fc.size), fc)

    out = np.zeros_like(arr)
    pad = max(block * 4, 1920)
    for i in range(0, n, block):
        hi = min(n, i + block)
        f = float(fc[(i + hi) // 2])
        lo_f = _clamp_freq(f * (1.0 - bw_ratio))
        hi_f = _clamp_freq(f * (1.0 + bw_ratio))
        seg = bp(arr[max(0, i - pad) : hi], lo_f, hi_f, order=2)
        out[i:hi] = seg[-(hi - i) :]
    return out


def modal(
    exciter: np.ndarray,
    modes: Iterable[tuple[float, float, float]],
    tail_sec: float | None = None,
) -> np.ndarray:
    """
    Physical modal resonator bank: excites damped resonant modes (wood, glass,
    metal, stone, ceramic, plastic, bells) with any short impulse or friction signal.
    modes: iterable of (freq_hz, decay_tau_sec, gain).
    """
    exc = np.asarray(exciter, dtype=np.float64)
    mode_list = list(modes)
    if not mode_list:
        return exc.copy()
    max_tau = max(m[1] for m in mode_list)
    tail = tail_sec if tail_sec is not None else min(4.0, max_tau * 5.0)
    ir_len = max(64, samples(tail))
    t = np.arange(ir_len, dtype=np.float64) / SR
    ir = np.zeros(ir_len, dtype=np.float64)
    for freq, tau, gain in mode_list:
        if 10.0 < freq < SR * 0.49 and tau > 0:
            ir += gain * np.sin(2.0 * np.pi * freq * t) * np.exp(-t / tau)
    out = fftconvolve(exc, ir, mode="full")[: len(exc) + ir_len]
    return out


def plucked(
    dur: float,
    freq: float,
    decay: float = 0.996,
    brightness: float = 0.5,
    rng: np.random.Generator | None = None,
) -> np.ndarray:
    """Karplus-Strong waveguide resonator for strings, taut wires, or twangs."""
    n = samples(dur)
    period = max(2, int(round(SR / max(20.0, float(freq)))))
    r = rng or _DEFAULT_RNG
    buf = lp(r.standard_normal(period), 1200.0 + 12000.0 * np.clip(brightness, 0.0, 1.0))
    buf = buf - np.mean(buf)
    out = np.zeros(n, dtype=np.float64)
    out[: min(n, period)] = buf[: min(n, period)]
    d = float(np.clip(decay, 0.90, 0.9999))
    for i in range(period, n):
        out[i] = d * 0.5 * (out[i - period] + out[i - period - 1])
    return norm(out)


# ---------------------------------------------------------------------------
# Space, Dynamics & Stereo Mixing
# ---------------------------------------------------------------------------

def room(
    x: np.ndarray,
    size: float = 0.45,
    mix: float = 0.22,
    predelay: float = 0.015,
    damp: float = 0.5,
    seed: int = 7,
) -> np.ndarray:
    """
    Decorrelated stereo FFT convolution room reverb (high frequencies decay faster).
    Accepts mono (N,) or stereo (N, 2); returns stereo (N, 2) same length.
    size: 0..1 (RT60 ~0.35s to 3.2s); damp: 0..1 (higher = warmer/darker room).
    """
    arr = np.asarray(x, dtype=np.float64)
    st = arr if arr.ndim == 2 else np.stack([arr, arr], axis=1)
    rt = 0.35 + 2.85 * float(np.clip(size, 0.0, 1.0))
    ir_n = max(128, int(rt * SR))
    t = np.arange(ir_n, dtype=np.float64) / SR
    r = np.random.default_rng(seed)
    wet = np.zeros_like(st)
    lp_cut = _clamp_freq(9500.0 * (1.0 - 0.75 * float(np.clip(damp, 0.0, 1.0))) + 1400.0)
    pre_n = max(0, int(predelay * SR))
    fade_n = min(ir_n, int(0.004 * SR))

    for c in range(2):
        w = r.standard_normal(ir_n)
        w_lp = lp(w, lp_cut, order=1)
        blend = np.clip(t / rt, 0.0, 1.0) ** 0.6
        ir = (w * (1.0 - blend) + w_lp * blend * 1.4) * np.exp(-6.9 * t / rt)
        if fade_n > 1:
            ir[:fade_n] *= np.linspace(0.0, 1.0, fade_n)
        if pre_n > 0:
            ir = np.concatenate([np.zeros(pre_n), ir])
        ir /= math.sqrt(float(np.sum(ir * ir))) + 1e-12
        wet[:, c] = fftconvolve(st[:, c], ir)[: len(st)] * 0.5

    m = float(np.clip(mix, 0.0, 1.0))
    return st * (1.0 - m) + wet * (m * 2.1)


def stereo_wide(mono: np.ndarray, delay_ms: float = 12.0) -> np.ndarray:
    """Turn a mono ambience bed into decorrelated stereo via subtle sample offset."""
    x = np.asarray(mono, dtype=np.float64)
    shift = max(1, int(round(delay_ms * 0.001 * SR)))
    return np.stack([x, np.roll(x, shift)], axis=1)


def saturate(x: np.ndarray, drive: float = 2.0) -> np.ndarray:
    """Warm soft-clip saturation (tanh)."""
    d = max(0.1, float(drive))
    return np.tanh(np.asarray(x, dtype=np.float64) * d) / math.tanh(d)


def compress(
    x: np.ndarray,
    threshold: float = 0.25,
    ratio: float = 3.5,
    attack: float = 0.005,
    release: float = 0.08,
) -> np.ndarray:
    """Smooth RMS/peak envelope compressor for mono or stereo signals."""
    arr = np.asarray(x, dtype=np.float64)
    ax = np.max(np.abs(arr), axis=1) if arr.ndim == 2 else np.abs(arr)
    n_att = max(1, int(round(attack * SR)))
    n_rel = max(1, int(round(release * SR)))
    env = uniform_filter1d(maximum_filter1d(ax, size=n_att), size=n_rel)
    gain = np.where(env > threshold, (threshold + (env - threshold) / ratio) / np.maximum(env, 1e-12), 1.0)
    return arr * (gain[:, None] if arr.ndim == 2 else gain)


def duck(
    bed: np.ndarray,
    trigger: np.ndarray,
    amount: float = 0.55,
    threshold: float = 0.02,
    hold: float = 0.22,
    smooth: float = 0.18,
) -> np.ndarray:
    """
    Smooth look-ahead ducking of an ambience/bed bus underneath a trigger bus (e.g. narration).
    amount: 0..1 (e.g. 0.55 ducks bed down to 45% during speech).
    """
    b = np.asarray(bed, dtype=np.float64)
    tr = np.asarray(trigger, dtype=np.float64)
    n = len(b)
    act = np.max(np.abs(tr[:n]), axis=1) if tr.ndim == 2 else np.abs(tr[:n])
    if len(act) < n:
        act = np.pad(act, (0, n - len(act)))
    active = (act > threshold).astype(np.float64)
    held = maximum_filter1d(active, size=max(1, int(round(hold * SR))))
    env = np.clip(uniform_filter1d(held, size=max(1, int(round(smooth * SR)))), 0.0, 1.0)
    gain = 1.0 - float(np.clip(amount, 0.0, 0.95)) * env
    return b * (gain[:, None] if b.ndim == 2 else gain)


def limit(x: np.ndarray, ceiling: float = 0.94, lookahead: float = 0.005) -> np.ndarray:
    """Transparent look-ahead brickwall limiter (mono or stereo)."""
    arr = np.asarray(x, dtype=np.float64)
    n = max(1, int(round(lookahead * SR)))
    pk = np.max(np.abs(arr), axis=1) if arr.ndim == 2 else np.abs(arr)
    peak_env = maximum_filter1d(pk, size=2 * n + 1)
    gain = np.minimum(1.0, ceiling / np.maximum(peak_env, 1e-12))
    gain = uniform_filter1d(gain, size=n)
    return arr * (gain[:, None] if arr.ndim == 2 else gain)


def bus(dur: float) -> np.ndarray:
    """Allocate an empty 48 kHz stereo mixing bus of length dur seconds."""
    return np.zeros((samples(dur), 2), dtype=np.float64)


def add(
    buf: np.ndarray,
    x: np.ndarray,
    at_sec: float,
    gain: float = 1.0,
    pan: float = 0.0,
) -> None:
    """
    Mix a mono (M,) or stereo (M, 2) signal into stereo bus buf at at_sec seconds.
    pan: -1.0 (left) to +1.0 (right), equal-power law for mono sources.
    """
    sig = np.asarray(x, dtype=np.float64)
    s = int(round(float(at_sec) * SR))
    if s >= len(buf) or s + len(sig) <= 0:
        return
    if s < 0:
        sig = sig[-s:]
        s = 0
    e = min(len(buf), s + len(sig))
    chunk = sig[: e - s]
    if chunk.ndim == 2:
        buf[s:e] += chunk * float(gain)
    else:
        angle = (float(np.clip(pan, -1.0, 1.0)) + 1.0) * (math.pi * 0.25)
        buf[s:e, 0] += chunk * (float(gain) * math.cos(angle) * math.sqrt(2.0))
        buf[s:e, 1] += chunk * (float(gain) * math.sin(angle) * math.sqrt(2.0))


# ---------------------------------------------------------------------------
# WAV I/O (Resampling & Pitch-Shift Ready)
# ---------------------------------------------------------------------------

def load_wav(
    path: str,
    target_sr: int = SR,
    mono: bool = False,
    pitch: float = 1.0,
) -> np.ndarray:
    """
    Load a WAV file (24k/44.1k/48k, mono or stereo) as float64 in [-1, 1],
    resampling cleanly to target_sr with optional varispeed pitch shift (e.g. 0.92..1.08).
    """
    if _sf is not None:
        data, sr = _sf.read(path, dtype="float64", always_2d=False)
    else:
        sr, raw = _wavfile.read(path)
        if np.issubdtype(raw.dtype, np.integer):
            info = np.iinfo(raw.dtype)
            scale = float(max(abs(info.min), info.max))
            data = raw.astype(np.float64) / scale
        else:
            data = raw.astype(np.float64)

    if mono and data.ndim == 2:
        data = np.mean(data, axis=1)

    eff_sr = sr * max(0.25, min(4.0, float(pitch)))
    if abs(eff_sr - target_sr) > 0.5:
        ratio = Fraction(target_sr / eff_sr).limit_denominator(256)
        data = resample_poly(data, ratio.numerator, ratio.denominator, axis=0)
    return np.asarray(data, dtype=np.float64)


def save_wav(path: str, audio: np.ndarray, sr: int = SR) -> None:
    """Write mono or stereo float array to WAV (24-bit via soundfile, else 16-bit PCM)."""
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    clipped = np.clip(np.asarray(audio, dtype=np.float64), -1.0, 1.0)
    if _sf is not None:
        _sf.write(path, clipped.astype(np.float32), sr, subtype="PCM_24")
    else:
        pcm16 = (clipped * 32767.0).astype(np.int16)
        _wavfile.write(path, sr, pcm16)
