"""
Original soundtrack + SFX for the Chirp launch film.

Everything is synthesised from scratch with numpy/scipy (no samples, no third-party
audio), so there are no licensing questions. Output goes to ../public/audio/.

    python3 audio-gen/generate_audio.py

Timing contract: 120 BPM, 4/4. One bar = 2.0 s = 60 video frames at 30 fps.
The section map below mirrors src/timeline.ts, so music and picture stay in step.
"""
import os
import numpy as np
from scipy import signal
from scipy.io import wavfile

SR = 44100
BPM = 120
BEAT = 60.0 / BPM          # 0.5 s
BAR = BEAT * 4             # 2.0 s
TOTAL_S = 80.0
OUT = os.path.join(os.path.dirname(__file__), "..", "public", "audio")
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(7)


# ───────────────────────── helpers ─────────────────────────
def n(sec):
    return int(round(sec * SR))


def midi(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def lp(x, fc, order=2):
    sos = signal.butter(order, min(fc, SR / 2 - 100), "low", fs=SR, output="sos")
    return signal.sosfilt(sos, x, axis=0)


def hp(x, fc, order=2):
    sos = signal.butter(order, fc, "high", fs=SR, output="sos")
    return signal.sosfilt(sos, x, axis=0)


def bp(x, lo, hi, order=2):
    sos = signal.butter(order, [lo, hi], "band", fs=SR, output="sos")
    return signal.sosfilt(sos, x, axis=0)


def env_exp(length, decay, attack=0.003):
    t = np.arange(length) / SR
    e = np.exp(-t / decay)
    a = np.minimum(1, t / max(attack, 1e-4))
    return e * a


def saw(freq, length, phase=0.0):
    t = np.arange(length) / SR
    ph = (t * freq + phase) % 1.0
    return 2 * ph - 1


def sine(freq, length, phase=0.0):
    t = np.arange(length) / SR
    return np.sin(2 * np.pi * (freq * t + phase))


def reverb_ir(seconds=2.4, decay=3.2, damp=5500):
    L = n(seconds)
    t = np.arange(L) / SR
    ir = rng.standard_normal((L, 2)) * np.exp(-t * decay)[:, None]
    ir = lp(ir, damp)
    ir[:, 0] *= 1.0
    return ir / np.max(np.abs(ir)) * 0.18


IR = reverb_ir()


def reverb(x, wet=0.3):
    if x.ndim == 1:
        x = np.stack([x, x], 1)
    tail = np.stack([signal.fftconvolve(x[:, c], IR[:, c]) for c in range(2)], 1)
    out = np.zeros_like(tail)
    out[: len(x)] += x * (1 - wet * 0.5)
    out += tail * wet
    return out


def pingpong(x, time=BEAT * 0.75, fb=0.38, mix=0.35):
    """Stereo ping-pong delay (dotted eighth)."""
    if x.ndim == 1:
        x = np.stack([x, x], 1)
    d = n(time)
    out = np.zeros((len(x) + d * 8, 2))
    out[: len(x)] += x
    src = x.copy()
    for k in range(1, 7):
        src = src * fb
        ch = k % 2
        seg = np.zeros((len(x), 2))
        seg[:, ch] = src.mean(1)
        out[k * d : k * d + len(x)] += seg * mix / fb * 0.7
    return out[: len(x)]


def put(buf, x, start_s, gain=1.0, pan=0.0):
    """Mix mono/stereo x into stereo buf at start_s."""
    if x.ndim == 1:
        l = np.cos((pan + 1) * np.pi / 4)
        r = np.sin((pan + 1) * np.pi / 4)
        x = np.stack([x * l, x * r], 1) * 1.414
    s = n(start_s)
    if s >= len(buf):
        return
    e = min(len(buf), s + len(x))
    buf[s:e] += x[: e - s] * gain


def norm(x, peak=0.9):
    m = np.max(np.abs(x))
    return x / m * peak if m > 0 else x


def save(name, x):
    x = np.clip(x, -1, 1)
    wavfile.write(os.path.join(OUT, name), SR, (x * 32767).astype(np.int16))
    print("wrote", name, f"{len(x) / SR:.2f}s")


# ───────────────────────── drum voices ─────────────────────────
def kick():
    L = n(0.5)
    t = np.arange(L) / SR
    f = 48 + 120 * np.exp(-t / 0.028)
    ph = 2 * np.pi * np.cumsum(f) / SR
    body = np.sin(ph) * np.exp(-t / 0.20)
    click = lp(rng.standard_normal(L), 4000) * np.exp(-t / 0.004) * 0.3
    return np.tanh((body + click) * 1.6) * 0.95


def clap():
    L = n(0.35)
    out = np.zeros(L)
    for off in (0, 0.011, 0.022):
        o = n(off)
        seg = rng.standard_normal(L - o) * np.exp(-np.arange(L - o) / SR / 0.012)
        out[o:] += seg * 0.6
    tail = rng.standard_normal(L) * np.exp(-np.arange(L) / SR / 0.09)
    out += tail * 0.5
    return bp(out, 900, 5200) * 1.3


def hat(open_=False):
    d = 0.16 if open_ else 0.035
    L = n(d * 5)
    x = hp(rng.standard_normal(L), 7000) * env_exp(L, d, 0.001)
    return x * 0.5


def shaker():
    L = n(0.09)
    return hp(rng.standard_normal(L), 5500) * env_exp(L, 0.03, 0.012) * 0.35


# ───────────────────────── music ─────────────────────────
# Chords as MIDI triads (voiced warm, mid register)
C = [48, 52, 55, 60, 64]       # C major
G = [43, 50, 55, 59, 62]
AM = [45, 52, 57, 60, 64]
F = [41, 48, 53, 57, 60]
E7 = [40, 47, 52, 56, 59]
PROG_MAJ = [C, G, AM, F]
PROG_EMO = [AM, F, C, G]


def pad(chord, dur, cutoff=1800, gain=0.22):
    L = n(dur)
    out = np.zeros((L, 2))
    for i, m in enumerate(chord):
        for det, pan in ((-0.12, -0.6), (0.0, 0.0), (0.14, 0.6)):
            f = midi(m + det)
            v = saw(f, L, rng.random())
            l = np.cos((pan + 1) * np.pi / 4)
            r = np.sin((pan + 1) * np.pi / 4)
            out += np.stack([v * l, v * r], 1) / (len(chord) * 3) * 1.6
    out = lp(out, cutoff)
    a = np.minimum(1, np.arange(L) / SR / 0.35)[:, None]
    r_ = np.minimum(1, (L - np.arange(L)) / SR / 0.25)[:, None]
    return out * a * r_ * gain


def pluck(m, dur=0.5, bright=3400):
    L = n(dur)
    f = midi(m)
    x = (saw(f, L) * 0.6 + saw(f * 1.004, L, 0.3) * 0.4)
    x = lp(x, bright) * env_exp(L, dur * 0.35, 0.002)
    return x * 0.5


def bell(m, dur=1.6):
    L = n(dur)
    t = np.arange(L) / SR
    f = midi(m)
    mod = np.sin(2 * np.pi * f * 3.5 * t) * 2.2 * np.exp(-t / 0.18)
    x = np.sin(2 * np.pi * f * t + mod) * np.exp(-t / 0.7)
    x += 0.25 * np.sin(2 * np.pi * f * 2 * t) * np.exp(-t / 0.3)
    return x * 0.45


def piano_like(m, dur=2.2):
    L = n(dur)
    t = np.arange(L) / SR
    f = midi(m)
    x = np.zeros(L)
    for h, a, d in ((1, 1.0, 1.1), (2, 0.5, 0.6), (3, 0.28, 0.35), (4, 0.15, 0.2), (5, 0.08, 0.12)):
        x += a * np.sin(2 * np.pi * f * h * t) * np.exp(-t / d)
    hammer = lp(rng.standard_normal(L), 2500) * np.exp(-t / 0.008) * 0.25
    return (x + hammer) * np.minimum(1, t / 0.002) * 0.38


def bass(m, dur):
    L = n(dur)
    f = midi(m)
    x = sine(f, L) * 0.9 + lp(saw(f, L), 420) * 0.5
    e = env_exp(L, dur * 0.8, 0.004) * np.minimum(1, (L - np.arange(L)) / SR / 0.02)
    return x * e * 0.6


def riser(dur, f0=300, f1=9000, gain=0.4):
    L = n(dur)
    x = rng.standard_normal(L)
    out = np.zeros(L)
    blk = 1024
    zi = None
    for s in range(0, L, blk):
        p = s / L
        fc = f0 * (f1 / f0) ** (p ** 1.4)
        sos = signal.butter(2, [max(80, fc * 0.6), min(fc * 1.3, 20000)], "band", fs=SR, output="sos")
        if zi is None:
            zi = np.zeros((sos.shape[0], 2))
        seg, zi = signal.sosfilt(sos, x[s : s + blk], zi=zi)
        out[s : s + blk] = seg
    env = (np.arange(L) / L) ** 2.2
    # pitch tone
    t = np.arange(L) / SR
    tone = np.sin(2 * np.pi * np.cumsum(200 * (8 ** (np.arange(L) / L))) / SR) * 0.15
    return (out / (np.max(np.abs(out)) + 1e-9) * 0.9 + tone) * env * gain


def build_music():
    total = n(TOTAL_S + 3)
    drums = np.zeros((total, 2))
    pads = np.zeros((total, 2))
    bassb = np.zeros((total, 2))
    melody = np.zeros((total, 2))
    fx = np.zeros((total, 2))
    kick_times = []

    K, CL, HC, HO, SH = kick(), clap(), hat(False), hat(True), shaker()

    def bar_t(b):
        return b * BAR

    # ── Section A: tension (bars 0-7, 0–16 s) ──
    # drone: A1 + detuned fifth, slowly opening
    for b in range(0, 8):
        cut = 260 + b * 120
        ch = [33 + 12, 40 + 12, 45 + 12, 48 + 12] if b < 6 else E7
        put(pads, pad(ch, BAR + 0.1, cutoff=cut, gain=0.20 + b * 0.012), bar_t(b))
        put(bassb, bass(33 if b < 6 else 40, BAR, ) * 0.9, bar_t(b))
    # tick (clock) building
    tick = hp(rng.standard_normal(n(0.05)), 2200) * env_exp(n(0.05), 0.008, 0.0005) * 0.5
    for b in range(2, 8):
        step = BEAT if b < 4 else (BEAT / 2 if b < 6 else BEAT / 4)
        t_ = bar_t(b)
        while t_ < bar_t(b + 1) - 1e-6:
            put(drums, tick, t_, 0.55 + 0.05 * b, pan=0.2 if int(t_ / step) % 2 else -0.2)
            t_ += step
    # heartbeat low thump bars 3-7 (lub-dub on 1 and 1.75)
    for b in range(3, 8):
        for off, g in ((0, 0.8), (BEAT * 0.75, 0.55)):
            put(drums, K[: n(0.35)] * 0.6, bar_t(b) + off, g)
    # riser bars 6.0→7.78
    put(fx, np.stack([riser(BAR * 1.78)] * 2, 1), bar_t(6), 0.8)
    # hard cut: silence from 15.62 s (everything above is gated below)

    # ── Section B..: major groove ──
    def groove(b0, b1, prog, *, hats=True, kicks=True, arp="8", lead=False, cutoff=1900, bassline=True, claps=True):
        for b in range(b0, b1):
            ch = prog[(b - b0) % 4]
            t0 = bar_t(b)
            put(pads, pad(ch, BAR + 0.15, cutoff=cutoff, gain=0.24), t0)
            # drums
            if kicks:
                for beat in range(4):
                    put(drums, K, t0 + beat * BEAT, 0.95)
                    kick_times.append(t0 + beat * BEAT)
            if claps:
                for beat in (1, 3):
                    put(drums, CL, t0 + beat * BEAT, 0.55, pan=0.05)
            if hats:
                for i in range(8):
                    t_ = t0 + i * BEAT / 2
                    if i % 2 == 1:
                        put(drums, HO if i % 4 == 3 else HC, t_, 0.55, pan=0.15)
                for i in range(16):
                    if i % 2 == 1:
                        put(drums, SH, t0 + i * BEAT / 4, 0.4, pan=-0.2)
            # bass on offbeats
            if bassline:
                root = ch[0] if ch[0] < 46 else ch[0] - 12
                root = root if root >= 36 else root + 12
                for i in range(4):
                    put(bassb, bass(root, BEAT * 0.45), t0 + i * BEAT + BEAT / 2, 0.8)
            # arp
            tones = [ch[1] + 12, ch[2] + 12, ch[3] + 12, ch[4] + 12]
            step = 8 if arp == "8" else 16
            pat = [0, 1, 2, 3, 2, 1, 2, 3] if arp == "8" else [0, 1, 2, 3, 2, 1, 2, 3, 0, 1, 2, 3, 2, 3, 2, 1]
            for i in range(step):
                m = tones[pat[i % len(pat)]]
                put(melody, pluck(m, 0.45), t0 + i * BAR / step, 0.5, pan=(-0.4 if i % 2 else 0.4))
            if lead:
                # simple bell motif per bar: 5th, octave, 3rd(oct), 5th
                base = ch[3]
                motif = [(0, base + 12), (BEAT * 1.5, base + 16 if ch is not AM else base + 15), (BEAT * 2.5, base + 19), (BEAT * 3.25, base + 12)]
                for off, m in motif:
                    put(melody, bell(m), t0 + off, 0.45, pan=0.1)

    # Reveal (bars 8-10, 16–22 s): drop, no hats first
    groove(8, 11, PROG_MAJ, hats=False, arp="8", cutoff=1700)
    # Capture/review (11-17, 22–36 s)
    groove(11, 18, PROG_MAJ[3:] + PROG_MAJ[:3], hats=True, arp="8", cutoff=2000)
    # Publish (18-21, 36–44 s) + bell lead
    groove(18, 22, PROG_MAJ, hats=True, arp="16", lead=True, cutoff=2300)
    # Remember (22-27, 44–56 s): lighter, filtered pad, arp 8ths
    groove(22, 28, PROG_MAJ[2:] + PROG_MAJ[:2], hats=True, arp="8", lead=True, cutoff=1900, claps=True)
    # Digest (28-30, 56–62 s)
    groove(28, 31, PROG_MAJ, hats=True, arp="16", lead=True, cutoff=2400)
    # Settled (31-34): emotional breakdown, no drums
    for i, b in enumerate(range(31, 35)):
        ch = PROG_EMO[i % 4]
        t0 = bar_t(b)
        put(pads, pad(ch, BAR + 0.4, cutoff=1500, gain=0.30), t0)
        put(bassb, bass(ch[0] if ch[0] >= 36 else ch[0] + 12, BAR * 0.95) * 0.9, t0)
        mel = {0: (76, 72), 1: (72, 69), 2: (76, 79), 3: (74, 71)}[i]
        put(melody, piano_like(mel[0]), t0, 0.8, pan=-0.1)
        put(melody, piano_like(mel[1]), t0 + BEAT * 2, 0.7, pan=0.1)
        put(melody, piano_like(ch[2] + 12), t0 + BEAT * 1, 0.35, pan=0.3)
    # riser into CTA: last bar of settled (bar 34 = 68-70 s)
    put(fx, np.stack([riser(BAR * 0.97, gain=0.5)] * 2, 1), bar_t(34), 0.9)
    # CTA (35-39, 70–78 s) big drop
    groove(35, 39, PROG_MAJ, hats=True, arp="16", lead=True, cutoff=2800)
    # Final bar: resolve to C, ring out
    t0 = bar_t(39)
    put(drums, K, t0, 1.0)
    put(drums, CL, t0, 0.5)
    put(pads, pad(C, 3.4, cutoff=2400, gain=0.30), t0)
    put(bassb, bass(36, 2.0), t0)
    for i, m in enumerate((72, 76, 79, 84)):
        put(melody, bell(m, 2.5), t0 + i * 0.09, 0.55, pan=-0.3 + i * 0.2)

    # ── sidechain pump on pads/bass/melody from kicks ──
    duck = np.ones(total)
    k_env = np.minimum(1, np.arange(n(0.45)) / n(0.32)) ** 1.6
    for kt in kick_times:
        s = n(kt)
        seg = 0.35 + 0.65 * k_env
        e = min(total, s + len(seg))
        duck[s:e] = np.minimum(duck[s:e], seg[: e - s])
    pads *= duck[:, None]
    bassb *= duck[:, None]
    melody *= (0.6 + 0.4 * duck)[:, None]

    # ── effects ──
    pads = reverb(pads, 0.35)[:total]
    melody = reverb(pingpong(melody, mix=0.4), 0.4)[:total]
    mix = drums * 0.9 + pads * 0.85 + bassb * 0.9 + melody * 0.75 + fx

    # gate: hard silence before the reveal drop, and swell after (S1→S2→S3 story)
    gate = np.ones(total)
    g0, g1 = n(15.60), n(16.0)
    gate[g0:g1] = 0.0
    # a pre-drop "suck back": quick fade on the last 60 ms before the gate
    gate[g0 - n(0.06) : g0] = np.linspace(1, 0, n(0.06))
    mix *= gate[:, None]

    # tension section stays under the picture: tame levels
    mix[: n(15.6)] *= 0.8
    # emotional breakdown (62–68 s): pull the level down, then swell into the CTA drop
    lvl = np.ones(total)
    lvl[n(62):n(68)] = 0.55
    lvl[n(68):n(70)] = np.linspace(0.55, 1.0, n(2))
    lvl[n(62) - n(0.5):n(62)] = np.linspace(1.0, 0.55, n(0.5))
    mix *= lvl[:, None]

    # master: fade in 0.6s, out at the end, soft clip
    mix = lp(mix, 17000, 1)
    fade_in = np.minimum(1, np.arange(total) / SR / 0.6)
    t_end = TOTAL_S
    fade_out = np.clip((t_end + 2.6 - np.arange(total) / SR) / 2.6, 0, 1) ** 1.5
    mix *= (fade_in * fade_out)[:, None]
    mix = np.tanh(mix * 1.15)
    mix = norm(mix, 0.88)
    save("music.wav", mix[: n(TOTAL_S + 2.4)])


# ───────────────────────── SFX ─────────────────────────
def sfx():
    def mono_to(name, x, wet=0.0, peak=0.85):
        if wet:
            x = reverb(x, wet)
        x = norm(x, peak)
        x = x if x.ndim == 2 else np.stack([x, x], 1)
        # trim the near-silent reverb tail, then a short fade
        amp = np.max(np.abs(x), axis=1)
        idx = np.where(amp > 0.003)[0]
        x = x[: (idx[-1] + n(0.05)) if len(idx) else len(x)]
        fl = min(len(x), n(0.04))
        x[-fl:] *= np.linspace(1, 0, fl)[:, None]
        save(name, x)

    # send "pop"
    L = n(0.12)
    t = np.arange(L) / SR
    f = 620 + 520 * (1 - np.exp(-t / 0.015))
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * env_exp(L, 0.035, 0.001)
    mono_to("pop.wav", x, 0.1, 0.6)

    # receive soft "tok"
    L = n(0.2)
    t = np.arange(L) / SR
    x = np.sin(2 * np.pi * 540 * t) * env_exp(L, 0.05, 0.002) + 0.4 * np.sin(2 * np.pi * 810 * t) * env_exp(L, 0.03, 0.002)
    mono_to("recv.wav", x, 0.15, 0.55)

    # brand "chirp": two quick upward bird glides
    def glide(f0, f1, d):
        L = n(d)
        t = np.arange(L) / SR
        f = f0 + (f1 - f0) * (t / d) ** 0.7
        vib = 1 + 0.02 * np.sin(2 * np.pi * 38 * t)
        ph = 2 * np.pi * np.cumsum(f * vib) / SR
        e = np.sin(np.pi * np.arange(L) / L) ** 0.6
        return (np.sin(ph) + 0.3 * np.sin(2 * ph)) * e
    ch = np.zeros(n(0.55))
    ch[: n(0.09)] += glide(1900, 3100, 0.09)
    ch[n(0.115) : n(0.115) + n(0.11)] += glide(2300, 3700, 0.11)
    mono_to("chirp.wav", ch * 0.8, 0.25, 0.7)

    # double chirp (bigger) for logo reveal
    big = np.zeros(n(1.2))
    for i, (a, b, d) in enumerate(((1700, 2900, 0.1), (2200, 3500, 0.1), (2700, 4200, 0.14))):
        o = n(i * 0.13)
        g = glide(a, b, d)
        big[o : o + len(g)] += g * 0.7
    mono_to("chirp_big.wav", big, 0.45, 0.75)

    # buzz (phone vibration)
    L = n(0.32)
    t = np.arange(L) / SR
    x = (signal.square(2 * np.pi * 135 * t) * 0.5 + np.sin(2 * np.pi * 270 * t) * 0.3) * (0.6 + 0.4 * np.sign(np.sin(2 * np.pi * 22 * t)))
    x = lp(x, 900) * np.minimum(1, t / 0.01) * np.minimum(1, (L - np.arange(L)) / SR / 0.02)
    mono_to("buzz.wav", x, 0.0, 0.55)

    # whoosh
    for name, rev, dur in (("whoosh.wav", False, 0.7), ("whoosh_rev.wav", True, 0.9), ("whoosh_short.wav", False, 0.38)):
        L = n(dur)
        x = rng.standard_normal(L)
        out = np.zeros(L)
        blk = 512
        zi = None
        for s in range(0, L, blk):
            p = s / L
            fc = 400 * (7000 / 400) ** (np.sin(np.pi * p) ** 1.0)
            sos = signal.butter(2, [fc * 0.5, min(fc * 1.6, 18000)], "band", fs=SR, output="sos")
            if zi is None:
                zi = np.zeros((sos.shape[0], 2))
            seg, zi = signal.sosfilt(sos, x[s : s + blk], zi=zi)
            out[s : s + blk] = seg
        e = np.sin(np.pi * np.arange(L) / L) ** 2
        if rev:
            e = (np.arange(L) / L) ** 2.5
        y = out * e
        y = np.stack([y, np.roll(y, 40)], 1)
        mono_to(name, y, 0.0, 0.55)

    # impact (big boom)
    L = n(2.4)
    t = np.arange(L) / SR
    f = 42 + 110 * np.exp(-t / 0.05)
    boom = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.7)
    crack = lp(rng.standard_normal(L), 6000) * np.exp(-t / 0.05) * 0.6
    air = lp(rng.standard_normal(L), 1800) * np.exp(-t / 0.5) * 0.25
    mono_to("impact.wav", np.tanh((boom + crack + air) * 1.5), 0.35, 0.95)

    # slam (kinetic type hit)
    L = n(0.6)
    t = np.arange(L) / SR
    f = 55 + 140 * np.exp(-t / 0.03)
    th = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.14)
    cl = lp(rng.standard_normal(L), 5000) * np.exp(-t / 0.012) * 0.7
    mono_to("slam.wav", np.tanh((th + cl) * 1.4), 0.12, 0.85)

    # soft tick
    L = n(0.06)
    x = hp(rng.standard_normal(L), 1800) * env_exp(L, 0.009, 0.0005)
    mono_to("tick.wav", x, 0.0, 0.4)

    # success ding
    L = n(1.1)
    t = np.arange(L) / SR
    x = np.sin(2 * np.pi * 1318.5 * t) * np.exp(-t / 0.28) + 0.6 * np.sin(2 * np.pi * 1975.5 * t) * np.exp(-t / 0.2) + 0.3 * np.sin(2 * np.pi * 2637 * t) * np.exp(-t / 0.12)
    mono_to("ding.wav", x * np.minimum(1, t / 0.002), 0.3, 0.6)

    # key click
    L = n(0.03)
    x = bp(rng.standard_normal(L), 1500, 6000) * env_exp(L, 0.006, 0.0003)
    mono_to("key.wav", x, 0.0, 0.35)

    # scan sweep
    L = n(1.1)
    t = np.arange(L) / SR
    f = 380 + 1500 * (t / 1.1)
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * (0.6 + 0.4 * np.sin(2 * np.pi * 14 * t)) * np.sin(np.pi * t / 1.1) ** 0.7
    mono_to("scan.wav", x * 0.7, 0.25, 0.5)

    # UI pips (pentatonic ladder C5 D5 E5 G5 A5 C6)
    for i, m in enumerate((72, 74, 76, 79, 81, 84)):
        L = n(0.3)
        t = np.arange(L) / SR
        f = midi(m)
        x = np.sin(2 * np.pi * f * t) * np.exp(-t / 0.07) + 0.3 * np.sin(2 * np.pi * f * 2 * t) * np.exp(-t / 0.04)
        mono_to(f"pip{i + 1}.wav", x * np.minimum(1, t / 0.002), 0.2, 0.5)

    # sparkle (reveal shimmer)
    L = n(1.4)
    x = np.zeros(L)
    for i in range(14):
        o = n(i * 0.07)
        m = 84 + [0, 4, 7, 12, 7, 4][i % 6] + (i // 6) * 12 * 0
        f = midi(m)
        tt = np.arange(n(0.5)) / SR
        g = np.sin(2 * np.pi * f * tt) * np.exp(-tt / 0.09)
        x[o : o + len(g)] += g[: L - o] * (1 - i / 18)
    mono_to("sparkle.wav", x, 0.4, 0.45)

    # sting: stamp/cut (low thud for the hard cut to black)
    L = n(0.8)
    t = np.arange(L) / SR
    x = np.sin(2 * np.pi * 38 * t) * np.exp(-t / 0.35) * 0.9
    mono_to("thud.wav", x, 0.2, 0.8)


if __name__ == "__main__":
    build_music()
    sfx()
