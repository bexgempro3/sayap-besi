import json
import os
import sys
import numpy as np

sys.path.insert(0, os.path.abspath("scripts"))
from dsp import (
    SR, add, bp, brown, bus, compress, duck, env_ar, env_exp, fade, hp, limit,
    load_wav, lp, make_rng, modal, noise, norm, pink, room, samples, saturate,
    save_wav, stereo_wide, sweep, swept_bp, time_axis,
)


def try_wav(path, pitch=1.0, mono=True):
    if os.path.exists(path):
        try:
            x = load_wav(path, mono=mono, pitch=pitch)
            if len(x) > 100:
                return norm(x)
        except Exception:
            pass
    return None


def loop_fill(clip, dur_sec, xfade_sec=1.2):
    n = samples(dur_sec)
    if clip.ndim == 1:
        clip = stereo_wide(clip, 14.0)
    out = np.zeros((n, 2), dtype=np.float64)
    xf = min(samples(xfade_sec), len(clip) // 4)
    step = max(1, len(clip) - xf)
    pos = 0
    while pos < n:
        end = min(n, pos + len(clip))
        seg = clip[: end - pos].copy()
        if pos > 0 and xf > 0:
            fl = min(xf, len(seg))
            seg[:fl] *= np.linspace(0.0, 1.0, fl)[:, None]
        if end < n and xf > 0 and len(seg) > xf:
            seg[-xf:] *= np.linspace(1.0, 0.0, xf)[:, None]
        out[pos:end] += seg
        pos += step
    return out


def synth_anvil(rng, heavy=1.0, bright=1.0, dur=2.1):
    # Layer real CC0 anvil recording with physical modal steel bell partials
    p = rng.uniform(0.94, 1.06)
    exc = hp(noise(0.014, rng), 1400) * env_exp(0.014, 0.0028)
    base = rng.uniform(660, 720) * (0.95 if heavy > 1.0 else 1.0)
    modes = [
        (base, 1.05 * heavy, 0.9),
        (base * 1.49, 0.85 * heavy, 0.75),
        (base * 2.13, 0.55 * heavy, 0.65 * bright),
        (base * 2.91, 0.35 * heavy, 0.45 * bright),
        (base * 3.84, 0.22 * heavy, 0.35 * bright),
        (base * 5.12, 0.12 * heavy, 0.22 * bright),
    ]
    ring = modal(exc, modes, tail_sec=dur)
    thump = sweep(np.linspace(190, 62, samples(0.11))) * env_exp(0.11, 0.025) * 0.45
    sig = ring.copy()
    sig[: len(thump)] += thump
    wav_path = "assets/sfx/anvil.wav" if rng.random() < 0.65 else "assets/sfx/anvil2.wav"
    rec = try_wav(wav_path, pitch=p, mono=True)
    if rec is not None:
        rec = fade(hp(rec[: min(len(rec), samples(dur))], 90), 0.002, 0.06)
        L = max(len(sig), len(rec))
        out = np.zeros(L)
        out[: len(sig)] += norm(sig) * 0.62
        out[: len(rec)] += rec * 0.75
        sig = out
    return fade(norm(sig), 0.001, 0.05)


def synth_rivet(rng):
    exc = hp(noise(0.009, rng), 2200) * env_exp(0.009, 0.0018)
    f0 = rng.uniform(1180, 1450)
    ring = modal(exc, [(f0, 0.24, 1.0), (f0 * 1.62, 0.16, 0.7), (f0 * 2.48, 0.10, 0.45), (f0 * 3.5, 0.06, 0.25)], tail_sec=0.55)
    rec = try_wav("assets/sfx/anvil2.wav", pitch=rng.uniform(1.35, 1.65), mono=True)
    if rec is not None:
        rec = fade(hp(rec[: min(len(rec), samples(0.45))], 450), 0.001, 0.04)
        L = max(len(ring), len(rec))
        out = np.zeros(L)
        out[: len(ring)] += norm(ring) * 0.65
        out[: len(rec)] += rec * 0.50
        ring = out
    return fade(norm(ring), 0.001, 0.03)


def synth_crash(rng):
    dur = 3.2
    n = samples(dur)
    t = time_axis(dur)
    sub = sweep(np.linspace(115, 28, samples(0.95))) * env_exp(0.95, 0.26)
    crunch = lp(pink(dur, rng), 1100) * env_ar(dur, 0.015, 1.35)
    snow_spray = bp(noise(2.4, rng), 900, 4800) * env_ar(2.4, 0.04, 1.5)
    timber = modal(lp(noise(0.04, rng), 900) * env_exp(0.04, 0.01), [(140, 0.35, 0.9), (260, 0.22, 0.6), (410, 0.14, 0.4)], tail_sec=0.8)
    out = np.zeros(n)
    out[: len(sub)] += sub * 1.1
    out += crunch * 0.55
    out[: len(snow_spray)] += snow_spray * 0.45
    out[: len(timber)] += norm(timber) * 0.35
    return fade(norm(saturate(out, 1.8)), 0.004, 0.25)


def synth_iron_flap(rng, heavy=1.0):
    dur = 1.65
    n = samples(dur)
    # Swept air displacement + iron hinge creak + steel plate rattle
    air = swept_bp(pink(dur, rng), np.concatenate([np.linspace(140, 520, n // 3), np.linspace(520, 110, n - n // 3)]), bw_ratio=0.55)
    air *= env_ar(dur, 0.14, 0.85)
    sub = sweep(np.linspace(88, 36, samples(0.55))) * env_ar(0.55, 0.06, 0.35)
    creak_exc = bp(noise(0.45, rng), 300, 1600) * env_ar(0.45, 0.05, 0.25)
    creak = modal(creak_exc, [(340 * rng.uniform(0.9, 1.1), 0.12, 0.8), (620, 0.09, 0.6), (1120, 0.06, 0.4)], tail_sec=0.55)
    clank = modal(hp(noise(0.012, rng), 1800) * env_exp(0.012, 0.002), [(920, 0.18, 0.7), (1540, 0.12, 0.5)], tail_sec=0.45)
    out = np.zeros(n)
    out += norm(air) * 0.90 * heavy
    out[: len(sub)] += sub * 0.55 * heavy
    out[: len(creak)] += norm(creak) * 0.26
    off = samples(0.18)
    end = min(n, off + len(clank))
    out[off:end] += norm(clank)[: end - off] * 0.22
    return fade(norm(out), 0.01, 0.12)


def synth_arrow_ping(rng):
    whoosh = try_wav("assets/sfx/arrow.wav", pitch=rng.uniform(0.92, 1.1), mono=True)
    if whoosh is None:
        w = swept_bp(noise(0.32, rng), (2600, 700), bw_ratio=0.35) * env_ar(0.32, 0.04, 0.18)
        whoosh = norm(w)
    else:
        whoosh = fade(hp(whoosh[: min(len(whoosh), samples(0.45))], 250), 0.005, 0.04)
    f0 = rng.uniform(1900, 2650)
    exc = hp(noise(0.006, rng), 2800) * env_exp(0.006, 0.0014)
    ping = modal(exc, [(f0, 0.32, 1.0), (f0 * 1.41, 0.22, 0.7), (f0 * 2.15, 0.12, 0.45)], tail_sec=0.65)
    L = samples(0.9)
    out = np.zeros(L)
    out[: min(L, len(whoosh))] += whoosh[: min(L, len(whoosh))] * 0.55
    hit_at = samples(0.14)
    end = min(L, hit_at + len(ping))
    out[hit_at:end] += norm(ping)[: end - hit_at] * 0.85
    return fade(norm(out), 0.003, 0.05)


def synth_chord_swell(dur=7.5, freqs=(146.83, 220.0, 293.66, 369.99, 440.0, 587.33)):
    # Warm cinematic D-major dawn pad (low-passed saw/sine blend)
    t = time_axis(dur)
    sig = np.zeros_like(t)
    for idx, f in enumerate(freqs):
        w = 0.24 / (1.0 + idx * 0.22)
        det = 1.0 + 0.0025 * (1 if idx % 2 else -1)
        sig += w * (np.sin(2 * np.pi * f * t) + 0.35 * np.sin(2 * np.pi * f * 2 * det * t) + 0.14 * np.sin(2 * np.pi * f * 3 * t))
    sig = lp(sig, 1800, order=2)
    env = env_ar(dur, dur * 0.32, dur * 0.52)
    return fade(norm(sig * env), 0.1, 0.5)


def build_event_sound(e, rng):
    ty = e["type"]
    if ty == "anvil_distant":
        return lp(synth_anvil(rng, heavy=0.85, bright=0.6, dur=1.6), 2400) * 0.55
    if ty == "anvil_hit":
        return synth_anvil(rng, heavy=1.0, bright=1.0, dur=2.0)
    if ty == "anvil_final":
        return synth_anvil(rng, heavy=1.35, bright=1.25, dur=3.2)
    if ty == "rivet_hit":
        return synth_rivet(rng)
    if ty == "blizzard_swell":
        dur = 7.5
        s = swept_bp(pink(dur, rng), np.concatenate([np.linspace(180, 720, samples(4.2)), np.linspace(720, 260, samples(dur) - samples(4.2))]), bw_ratio=0.5)
        return fade(norm(s * env_ar(dur, 2.2, 3.0)), 0.1, 0.4) * 0.72
    if ty == "dragon_fall":
        dur = 2.65
        s = swept_bp(pink(dur, rng), (950, 170), bw_ratio=0.45) * env_ar(dur, 0.7, 0.35)
        low = sweep(np.linspace(140, 58, samples(dur))) * env_ar(dur, 1.0, 0.25) * 0.35
        return fade(norm(norm(s) + low), 0.05, 0.08)
    if ty == "dragon_crash":
        return synth_crash(rng)
    if ty == "snow_wipe":
        dur = 1.4
        s = swept_bp(noise(dur, rng), (400, 2600), bw_ratio=0.45) * env_ar(dur, 0.25, 0.8)
        return fade(norm(s), 0.02, 0.1) * 0.65
    if ty == "dragon_breath":
        dur = 2.1
        b = swept_bp(brown(dur, rng), (260, 120), bw_ratio=0.6) * env_ar(dur, 0.35, 1.35)
        hiss = bp(pink(dur, rng), 450, 1900) * env_ar(dur, 0.25, 1.2) * 0.32
        return fade(norm(norm(b) + hiss), 0.04, 0.15) * 0.75
    if ty == "dragon_growl":
        rec = try_wav("assets/sfx/dragon_roar.wav", pitch=rng.uniform(0.72, 0.85), mono=True)
        dur = 2.6
        t = time_axis(dur)
        rumble = (np.sin(2 * np.pi * 62 * t) + 0.6 * np.sin(2 * np.pi * 94 * t + 0.5 * np.sin(2 * np.pi * 19 * t))) * env_ar(dur, 0.45, 1.4)
        rumble = lp(saturate(rumble, 2.2), 420)
        if rec is not None:
            rec = fade(lp(rec[: min(len(rec), samples(dur))], 900), 0.08, 0.35)
            L = max(len(rumble), len(rec))
            out = np.zeros(L)
            out[: len(rumble)] += norm(rumble) * 0.6
            out[: len(rec)] += rec * 0.65
            return fade(norm(out), 0.05, 0.2) * 0.8
        return fade(norm(rumble), 0.05, 0.2) * 0.8
    if ty == "wing_flutter":
        dur = 1.15
        t = time_axis(dur)
        mod = 0.5 + 0.5 * np.sin(2 * np.pi * 6.5 * t)
        s = bp(pink(dur, rng), 180, 950) * mod * env_ar(dur, 0.15, 0.7)
        return fade(norm(s), 0.03, 0.1) * 0.6
    if ty == "hammer_raise":
        dur = 0.55
        s = bp(brown(dur, rng), 160, 750) * env_ar(dur, 0.08, 0.32)
        cl = modal(hp(noise(0.01, rng), 1200) * env_exp(0.01, 0.002), [(420, 0.09, 0.8), (880, 0.06, 0.5)], tail_sec=0.25)
        out = norm(s) * 0.6
        out[: len(cl)] += norm(cl) * 0.45
        return fade(norm(out), 0.01, 0.05) * 0.65
    if ty == "fire_breath":
        dur = 3.2
        rec = try_wav("assets/sfx/fire_whoosh.wav", pitch=0.88, mono=True)
        roar = swept_bp(pink(dur, rng), np.concatenate([np.linspace(220, 1100, samples(0.7)), np.linspace(1100, 320, samples(dur) - samples(0.7))]), bw_ratio=0.55)
        roar = norm(roar * env_ar(dur, 0.22, 1.5))
        sub = lp(brown(dur, rng), 180) * env_ar(dur, 0.2, 1.4) * 0.7
        out = roar * 0.75 + norm(sub) * 0.45
        if rec is not None:
            rec = fade(hp(rec[: min(len(rec), samples(dur))], 80), 0.03, 0.25)
            out[: len(rec)] += rec * 0.75
        return fade(norm(saturate(out, 1.5)), 0.02, 0.2)
    if ty == "spark_flash":
        dur = 0.75
        sizz = hp(noise(dur, rng), 2600) * env_exp(dur, 0.16)
        whoosh = swept_bp(pink(dur, rng), (2200, 380), bw_ratio=0.45) * env_exp(dur, 0.2)
        return fade(norm(sizz * 0.65 + whoosh * 0.55), 0.002, 0.05) * 0.75
    if ty == "war_horn":
        dur = 5.0
        rec = try_wav("assets/sfx/horn.wav", pitch=rng.uniform(0.96, 1.04), mono=True)
        t = time_axis(dur)
        f = 110.0 * rng.uniform(0.98, 1.02)
        brass = (np.sin(2 * np.pi * f * t) + 0.7 * np.sin(2 * np.pi * 2 * f * t) + 0.45 * np.sin(2 * np.pi * 3 * f * t) + 0.25 * np.sin(2 * np.pi * 4 * f * t))
        brass = lp(saturate(brass, 2.0), 1150) * env_ar(dur, 0.55, 2.4)
        out = norm(brass) * 0.65
        if rec is not None:
            rec = fade(hp(rec[: min(len(rec), samples(dur))], 60), 0.06, 0.4)
            L = max(len(out), len(rec))
            comb = np.zeros(L)
            comb[: len(out)] += out * 0.55
            comb[: len(rec)] += rec * 0.85
            out = comb
        return fade(norm(out), 0.04, 0.35)
    if ty == "knights_march":
        dur = 5.2
        rec = try_wav("assets/sfx/gallop.wav", pitch=rng.uniform(0.92, 1.05), mono=True)
        if rec is not None:
            sig = fade(hp(rec[: min(len(rec), samples(dur))], 80), 0.12, 0.35)
        else:
            sig = np.zeros(samples(dur))
            for k in range(18):
                at = int(k * 0.27 * SR)
                th = lp(noise(0.05, rng), 550) * env_exp(0.05, 0.012)
                if at + len(th) < len(sig):
                    sig[at : at + len(th)] += th
            sig = norm(sig)
        # Subtle armour metal jingle
        jingle = bp(noise(len(sig) / SR, rng), 3500, 7500) * (0.5 + 0.5 * np.sin(2 * np.pi * 3.8 * time_axis(len(sig) / SR))) * 0.08
        return fade(norm(sig + jingle), 0.1, 0.3) * 0.72
    if ty == "wing_unfold":
        dur = 2.8
        n = samples(dur)
        creak = modal(bp(noise(dur, rng), 250, 1400) * env_ar(dur, 0.4, 1.1), [(280, 0.15, 0.8), (540, 0.12, 0.6), (980, 0.08, 0.5), (1650, 0.05, 0.35)], tail_sec=0.4)[:n]
        slide = swept_bp(pink(dur, rng), (300, 1400), bw_ratio=0.5) * env_ar(dur, 0.5, 1.2)
        return fade(norm(norm(creak) * 0.65 + norm(slide) * 0.55), 0.05, 0.25) * 0.8
    if ty == "iron_flap":
        return synth_iron_flap(rng, heavy=1.0)
    if ty == "snow_blast":
        dur = 2.1
        s = swept_bp(pink(dur, rng), (1800, 320), bw_ratio=0.6) * env_ar(dur, 0.08, 1.45)
        return fade(norm(s), 0.01, 0.18) * 0.75
    if ty == "arrow_volley":
        return synth_arrow_ping(rng)
    if ty == "cloud_burst":
        dur = 2.6
        s = swept_bp(pink(dur, rng), (320, 1750), bw_ratio=0.55) * env_ar(dur, 0.6, 1.2)
        return fade(norm(s), 0.08, 0.25) * 0.82
    if ty == "sunrise_swell":
        return synth_chord_swell(dur=8.0, freqs=(146.83, 220.0, 293.66, 369.99, 440.0, 587.33)) * 0.85
    if ty == "end_chord":
        return synth_chord_swell(dur=5.2, freqs=(146.83, 220.0, 293.66, 369.99, 440.0)) * 0.72
    return None


def build_living_ambience(dur, rng):
    n = samples(dur)
    t = time_axis(dur)

    # 1. Cold mountain wind bed (CC0 recording or stereo pink/brown wind fallback)
    w_rec = try_wav("assets/sfx/wind.wav", pitch=0.95, mono=False)
    if w_rec is not None:
        wind = loop_fill(hp(w_rec, 55), dur, xfade_sec=2.0)
    else:
        wind = stereo_wide(lp(pink(dur, rng), 750), 18.0)
    wind = norm(wind)

    # Dynamic wind contour across the story:
    # - ramps up during blizzard (22..32.5)
    # - deliberate SILENCE dip #1 (32.8..37.2) right after dragon crash
    # - deliberate SILENCE dip #2 (110.4..112.4) held breath before unfolding iron wings
    # - soaring air rush during S13 flight (123..135)
    # - calm dawn morning (136..152)
    w_env = np.full(n, 0.46)
    w_env += 0.58 * np.clip((t - 22.0) / 7.5, 0, 1) * (1.0 - np.clip((t - 32.2) / 1.5, 0, 1))
    # Silence beat 1
    dip1 = np.clip((t - 32.8) / 0.6, 0, 1) * (1.0 - np.clip((t - 36.6) / 1.2, 0, 1))
    w_env *= 1.0 - 0.78 * dip1
    # Silence beat 2
    dip2 = np.clip((t - 110.4) / 0.4, 0, 1) * (1.0 - np.clip((t - 112.2) / 0.6, 0, 1))
    w_env *= 1.0 - 0.85 * dip2
    # Flight air rush
    flight = np.clip((t - 123.0) / 2.5, 0, 1) * (1.0 - np.clip((t - 135.2) / 1.8, 0, 1))
    w_env += 0.48 * flight
    # Morning calm
    w_env *= 1.0 - 0.42 * np.clip((t - 136.5) / 3.0, 0, 1)

    # 2. Forge fire crackling bed (active whenever forge is on screen / nearby)
    f_rec = try_wav("assets/sfx/fire.wav", pitch=1.0, mono=False)
    if f_rec is not None:
        fire = loop_fill(hp(f_rec, 110), dur, xfade_sec=1.5)
    else:
        fire = stereo_wide(bp(noise(dur, rng), 600, 4500) * 0.4, 9.0)
    fire = norm(fire)

    f_env = np.zeros(n)
    forge_windows = [(0.5, 25.0, 0.55), (63.5, 92.0, 0.72), (104.5, 110.4, 0.45), (140.5, 150.5, 0.45)]
    for a, b, g in forge_windows:
        f_env += g * np.clip((t - a) / 1.2, 0, 1) * (1.0 - np.clip((t - b) / 1.5, 0, 1))

    # 3. Subtle warm low storytelling drone under opening & forge montage
    drone_m = lp(np.sin(2 * np.pi * 73.42 * t) * 0.6 + np.sin(2 * np.pi * 110.0 * t) * 0.4, 240)
    d_env = 0.16 * np.clip(t / 2.0, 0, 1) * (1.0 - np.clip((t - 15.0) / 4.0, 0, 1))
    d_env += 0.14 * np.clip((t - 64.0) / 3.0, 0, 1) * (1.0 - np.clip((t - 89.0) / 2.5, 0, 1))
    d_env += 0.18 * np.clip((t - 92.5) / 2.0, 0, 1) * (1.0 - np.clip((t - 109.5) / 1.5, 0, 1))
    drone = stereo_wide(drone_m * d_env, 11.0)

    bed = wind * w_env[:, None] * 0.78 + fire * f_env[:, None] * 0.62 + drone
    return fade(bed, 0.8, 1.5)


def main():
    ev_data = json.load(open("audio/events.json"))
    DUR, EV = float(ev_data["dur"]), ev_data["ev"]
    rng = make_rng(42)
    vo, fx, amb = bus(DUR), bus(DUR), bus(DUR)

    # 1. Narration (starts at film t = 2.0s to match OFF = 2.0 in src/timeline.js)
    narr = compress(hp(load_wav("audio/narration.wav", mono=True), 70), threshold=0.26, ratio=3.0)
    add(vo, narr, at_sec=2.0, gain=0.96, pan=0.0)

    # 2. Event-locked hybrid foley (real CC0 WAVs + physical-modeling DSP)
    matched = 0
    unmatched = []
    for e in EV:
        sig = build_event_sound(e, rng)
        if sig is not None:
            matched += 1
            add(
                fx,
                sig,
                at_sec=e["t"],
                gain=float(e.get("v", 1.0)) * 0.56,
                pan=float(e.get("pan", rng.uniform(-0.28, 0.28))),
            )
        else:
            unmatched.append(e["type"])
    fx = room(fx, size=0.48, mix=0.22, damp=0.52)

    # 3. Living stereo ambience bed smoothly ducked under narration
    amb_bed = build_living_ambience(DUR, rng)
    amb = duck(amb_bed * 0.30, vo, amount=0.52, threshold=0.02, hold=0.22, smooth=0.18)

    mix = limit(vo + fx + amb, ceiling=0.94)
    save_wav("audio/mix.wav", mix, SR)
    db = lambda b: 20.0 * np.log10(np.sqrt(np.mean(b ** 2)) + 1e-9)
    print(f"events {matched}/{len(EV)} | vo {db(vo):.1f}dB | fx {db(fx):.1f}dB | amb {db(amb):.1f}dB")
    if unmatched:
        print("UNMATCHED EVENTS:", sorted(set(unmatched)))
        sys.exit(1)


if __name__ == "__main__":
    main()
