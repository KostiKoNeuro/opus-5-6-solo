"""Cuts the score to picture and synthesises every sound effect and cartoon voice. -> assets/soundtrack.mp3"""
import subprocess, pathlib, sys, numpy as np
from scipy.signal import butter, sosfilt, fftconvolve
S = pathlib.Path(__file__).parent; SR = 44100; LEN = 45.0; rng = np.random.default_rng(7)
N = int(LEN * SR); music = np.zeros((N, 2)); sfx = np.zeros((N, 2)); amb = np.zeros((N, 2))
T = lambda d: np.arange(int(d * SR)) / SR
def ip(t, *p): return np.interp(t, [a for a, _ in p], [b for _, b in p])
def filt(x, lo=None, hi=None, o=2):
    if lo and hi: s = butter(o, [lo, hi], "bandpass", fs=SR, output="sos")
    elif lo: s = butter(o, lo, "highpass", fs=SR, output="sos")
    else: s = butter(o, hi, "lowpass", fs=SR, output="sos")
    return sosfilt(s, x, axis=0)
def nz(d): return rng.standard_normal(int(d * SR))
def norm(x): return x / (np.abs(x).max() + 1e-9)
def put(t, x, g=.3, pan=0., bus=None):
    bus = sfx if bus is None else bus; i = int(t * SR); x = x[:max(0, N - i)] * g
    if x.ndim == 1: a = (pan + 1) * np.pi / 4; x = np.stack([x * np.cos(a), x * np.sin(a)], 1) * 1.2
    bus[i:i + len(x)] += x
# ---- building blocks
def swp(d, f0, f1, dec=8, wave=0, vib=0):
    t = T(d); f = f0 * (f1 / f0) ** (t / d) * (1 + vib * np.sin(2 * np.pi * 7 * t)); p = 2 * np.pi * np.cumsum(f) / SR
    return (np.sin(p) + wave * .35 * np.sin(2 * p) + wave * .18 * np.sin(3 * p)) * np.exp(-dec * t) * np.minimum(1, t / .003)
def bell(f, d=1.2, dec=5): t = T(d); return norm(sum(a * np.sin(2 * np.pi * f * r * t) * np.exp(-dec * t * (1 + .7 * i)) for i, (r, a) in enumerate([(1, 1), (2.0, .5), (3.01, .3), (4.2, .16), (5.4, .1)])) * np.minimum(1, t / .002))
def whoosh(d, f0, f1, peak=.5, q=1.0):          # sweeping band of noise
    n = nz(d); t = T(d) / d; c = np.geomspace(150, 9000, 14); f = f0 * (f1 / f0) ** t
    out = sum(filt(n, a / 1.25, min(a * 1.25, 20000)) * np.exp(-(np.log2(f / a) / (.55 * q)) ** 2) for a in c)
    return norm(out * np.where(t < peak, t / peak, (1 - t) / (1 - peak)) ** 1.5)
def hit(d, dec, lo, hi): return norm(filt(nz(d), lo, hi) * np.exp(-dec * T(d)))
def add(*xs): m = np.zeros(max(map(len, xs))); [m.__setitem__(slice(0, len(x)), m[:len(x)] + x) for x in xs]; return m
def flump(d=.5, big=1): return norm(add(swp(d, 130 / big, 42, 9) * 1.2, hit(d, 13, 60, 1100) * .9, hit(d * .7, 22, 1500, 6000) * .25))
def pop(f0=420, f1=1500, d=.09): return norm(add(swp(d, f0, f1, 32), hit(.02, 200, 1500, 6000) * .25))
def drip(f=900): return swp(.12, f, f * 1.9, 26)
def tick(f=1000, dec=70): return norm(add(swp(.07, f, f * .9, dec), swp(.07, f * 2.7, f * 2.6, dec * 1.5) * .4, hit(.012, 300, 2000, 8000) * .4))
def shimmer(d=1.3, n=22, lo=0, up=1):
    sc = np.array([0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24]); o = np.zeros(int((d + 1) * SR))
    for i in range(n): u = i / n; k = sc[int((u if up else 1 - u) * 10)] + lo; b = bell(1046.5 * 2 ** (k / 12), .9, 7) * (.5 + .5 * rng.random()); a = int((u * d + rng.random() * .03) * SR); o[a:a + len(b)] += b[:len(o) - a]
    return norm(o)
def poofs(): return norm(add(whoosh(.45, 2600, 300, .06, 1.6), swp(.3, 190, 60, 11) * .8, hit(.12, 40, 700, 5000) * .5))
def boom(big=1): return norm(add(swp(1.1, 95, 34, 5) * .9, hit(1.1, 7, 40, 420), hit(.08, 60, 800, 5000) * .3))
def crackle(d, n):
    o = np.zeros(int(d * SR) + 2000)
    for _ in range(n): a = int(rng.random() * d * SR); b = hit(.02, 260, 1800, 9000) * rng.random() ** 2; o[a:a + len(b)] += b
    return norm(o)
FM = dict(a=(820, 1250, 2700), o=(520, 880, 2600), u=(340, 720, 2500), i=(310, 2250, 3050), e=(520, 1850, 2650), m=(260, 900, 2200))
def voice(d, f0, vow, fs=1.15, breath=.04, vib=.012, am=0, env=None):
    """tiny formant singer. f0: [(t,Hz)], vow: [(t,'a')]"""
    t = T(d); f = ip(t, *f0) * (1 + vib * np.sin(2 * np.pi * 6 * t)); ph = 2 * np.pi * np.cumsum(f) / SR
    F = [ip(t, *[(a, FM[v][j] * fs) for a, v in vow]) for j in range(3)]; o = np.zeros(len(t))
    for h in range(1, 28):
        hf = h * f; o += np.sin(h * ph) * h ** -.55 * (hf < 9000) * (np.exp(-((hf - F[0]) / 130) ** 2) + .55 * np.exp(-((hf - F[1]) / 170) ** 2) + .22 * np.exp(-((hf - F[2]) / 240) ** 2) + .035)
    o = norm(o) + breath * filt(nz(d), 900, 6000)[:len(t)]
    e = ip(t, *(env or [(0, 0), (min(.03, d * .2), 1), (d * .65, .85), (d, 0)]))
    return norm(o * e * (1 + am * np.sin(2 * np.pi * 21 * t)))
hero = lambda d, f, v, **k: voice(d, f, v, 1.12, **k)
bun = lambda d, f, v, **k: voice(d, f, v, 1.42, **k)
man = lambda d, f, v, **k: voice(d, f, v, .98, **k)
def giggle(n=5, f=640, fs=1.4, gap=.105, v="i"):
    o = np.zeros(int((n * gap + .2) * SR))
    for i in range(n): b = voice(.085, [(0, f * (1.12 - .03 * i)), (.085, f * (.88 - .03 * i))], [(0, v), (.08, v)], fs, .12); a = int(i * gap * SR); o[a:a + len(b)] += b * (1 - .08 * i)
    return norm(o)
# ---- score
r = subprocess.run(["ffmpeg", "-v", "error", "-i", str(S / "raw/music.mp3"), "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True).stdout
M = np.frombuffer(r, np.float32).reshape(-1, 2).astype(float)
def cut(at, a, d, g=1., fi=.01, fo=.05, flt=None, stop=0):
    x = M[int(a * SR):int((a + d) * SR)].copy()
    if stop:                                     # record player running down
        n = int(stop * SR); sp = np.linspace(1, 0, n) ** .8; pos = len(x) - n + np.cumsum(sp); pos = pos[pos < len(x) - 1]; i = pos.astype(int); fr = (pos - i)[:, None]
        x[len(x) - n:len(x) - n + len(i)] = x[i] * (1 - fr) + x[i + 1] * fr
    if flt: x = filt(x, *flt)
    t = np.arange(len(x)) / SR; e = np.minimum(1, t / max(fi, 1e-4)) * np.minimum(1, (len(x) / SR - t) / max(fo, 1e-4)); put(at, x * np.clip(e, 0, 1)[:, None], g, bus=music)
cut(0, .05, 4.45, 1.6, .01, .02); cut(4.45, 4.50, 1.0, 1.05, .005, .25)                          # celesta night; pizzicato enters exactly on the slap (4.5)
cut(5.35, 74.10, 2.45, 1.15, .5, .06, (420, 3200))        # summer, heard through the postcard...
cut(6.35, 75.10, 1.45, .55, .5, .06)                      # ...and opening up when his eyes turn into suns
cut(7.8, 76.20, 1.70, .95, .01, .01, None, .34)           # sunbathing: holiday music, dies with the lamp
cut(10.5, 20.33, 2.0, 1.05, .01, .03)                     # campfire comedy, cut dead by the snowball
cut(13.65, 108.15, 2.0, .80, .25, .55)                    # sunrise swell
cut(15.35, 84.18, 5.25, 1.35, .10, 1.0)                   # tender
cut(21.80, 110.95, 1.22, .75, .05, .02)                   # up, up...
cut(23.0, 72.04, 6.95, 1.05, .005, .15, None, .5)         # summer!
cut(31.62, .05, 3.15, 1.55, .05, .5)                      # the opening celesta returns with the snow
cut(35.2, 112.28, 4.18, 1.0, .005, .02)                   # triumph
cut(39.36, 126.86, 3.3, 1.0, .005, .5)                    # last chord
# ---- ambience
def wind(d, lvl=1): t = T(d); return norm(filt(nz(d), 180, 700) * (1 + .6 * np.sin(2 * np.pi * .23 * t)) + .35 * filt(nz(d), 900, 1700) * (1 + np.sin(2 * np.pi * .31 * t + 1))) * np.minimum(1, np.minimum(t, d - t) / .4)
put(0, wind(13.7), .035, 0, amb); put(31.5, wind(13.4), .03, 0, amb); put(29.4, wind(2.1), .16, 0, amb)
sea = filt(nz(6.6), 200, 2600) * (1 + .7 * np.sin(2 * np.pi * .42 * T(6.6))); put(23, norm(sea) * np.minimum(1, np.minimum(T(6.6), 6.6 - T(6.6)) / .3), .06, 0, amb)
for a in (23.5, 25.0, 28.4): put(a, norm(swp(.3, 1500, 950, 3, 1, .05)), .05, .5); put(a + .33, norm(swp(.24, 1400, 900, 4, 1, .05)), .04, .5)
for a in np.arange(14.9, 20.2, .43): b = a + rng.random() * .2; p = rng.random() * 1.6 - .8; [put(b + j * .075, swp(.06, 3000 + 1300 * rng.random(), 4300, 18), .035, p) for j in range(rng.integers(2, 5))]
put(10.5, crackle(2.0, 90), .10, .3); put(37.25, crackle(1.3, 60), .08, .5); put(10.5, filt(nz(2.0), None, 260) * .5, .06, .3)
# ---- effects, in story order (times match scenes.js)
for a, g in ((.5, .11), (1.15, .08), (1.8, .10), (2.7, .07)): put(a, boom(), g, .1); put(a + .12, crackle(.7, 40), g * .28)
for i in range(3): put(.72 + i * .3, swp(.13, 330, 620, 14), .13, .5 - i * .12); put(.98 + i * .3, hit(.07, 55, 1500, 7000), .09, .4 - i * .12)
put(1.64, bun(.22, [(0, 520), (.2, 880)], [(0, "u"), (.2, "o")]), .22, .2); put(1.86, bun(.34, [(0, 560), (.17, 640), (.34, 520)], [(0, "m"), (.3, "m")]), .16, .2)
put(2.28, whoosh(.2, 500, 2200, .7), .16, .15); put(2.44, hero(.2, [(0, 330), (.08, 560), (.2, 480)], [(0, "a"), (.2, "o")]), .28); put(2.5, add(tick(620, 60), np.r_[np.zeros(int(.035 * SR)), tick(980, 60)]), .5, .1); put(2.79, flump(.25), .22, .15)
for a in (3.06, 3.25, 3.43, 3.61): put(a, hit(.035, 130, 2200, 5200), .3, -.2)
put(3.7, whoosh(.95, 350, 1500, .75, 1.8), .34); put(3.95, whoosh(.55, 900, 2600, .8), .2, .4); put(4.22, hero(.25, [(0, 300), (.25, 430)], [(0, "o"), (.25, "o")]), .22)
put(4.5, norm(add(hit(.16, 38, 700, 5500), swp(.16, 210, 90, 22) * .8)), .62); put(4.95, whoosh(.14, 500, 1800, .8), .15); put(5.06, pop(300, 1300, .12), .42)
put(5.42, hero(.2, [(0, 270), (.2, 350)], [(0, "m"), (.2, "m")]), .16); put(5.86, hero(.5, [(0, 260), (.35, 400), (.5, 380)], [(0, "u"), (.5, "o")]), .24); put(5.75, shimmer(1.0, 18), .13); put(6.36, bell(1568, 1.1), .14, -.2); put(6.42, bell(2093, 1.1), .12, .2)
put(6.42, hero(.5, [(0, 340), (.2, 520), (.5, 470)], [(0, "o"), (.12, "a"), (.5, "a")]), .24); put(7.1, hero(.6, [(0, 330), (.3, 300), (.6, 250)], [(0, "m"), (.6, "m")]), .22)
put(8.0, hero(.75, [(0, 380), (.75, 210)], [(0, "a"), (.5, "o"), (.75, "m")], breath=.12), .2, -.2)
for a in (9.28, 9.36, 9.44): put(a, norm(np.sign(np.sin(2 * np.pi * 100 * T(.05))) + .4 * nz(.05)), .07, -.1)
put(9.5, norm(add(bell(3100, .4, 18), bell(4700, .3, 24) * .6)), .26, -.1); put(9.6, hero(.24, [(0, 260), (.24, 420)], [(0, "a"), (.24, "a")]), .22, -.2); put(9.8, whoosh(.22, 700, 260, .8), .16, -.1); put(10.0, flump(.55, 1), .62, -.1)
put(10.12, tick(1200), .14, -.1); put(10.25, tick(1200), .14, -.1); put(10.05, giggle(4), .2, .5)
put(10.75, hero(.55, [(0, 420), (.55, 250)], [(0, "a"), (.55, "o")], breath=.12), .19, -.1)
for i, a in enumerate((11.0, 11.25, 11.5, 11.72, 11.95, 12.18, 12.34)): put(a, drip(700 + 110 * i), .16, -.1)
put(11.26, norm(swp(.42, 950, 230, 3, 1, .03)), .17, 0); put(11.58, man(.42, [(0, 330), (.1, 470), (.42, 400)], [(0, "a"), (.42, "a")]), .24, -.6); put(11.62, man(.4, [(0, 420), (.1, 590), (.4, 500)], [(0, "a"), (.4, "a")]), .18, -.45)
put(12.1, whoosh(.42, 400, 1100, .85), .3, -.3); put(12.5, flump(.8, 1.15), .85); put(12.55, norm(filt(nz(1.0), 2800, 9500) * np.exp(-3.4 * T(1.0))), .15, .3); put(12.95, pop(260, 1100, .13), .42)
put(13.16, hero(.42, [(0, 330), (.42, 180)], [(0, "a"), (.42, "u")], breath=.25), .24)
put(13.72, shimmer(1.2, 20, -12), .10); put(14.0, man(.95, [(0, 380), (.2, 560), (.95, 470)], [(0, "a"), (.95, "a")], vib=.05), .22, -.55); put(14.08, man(.95, [(0, 480), (.2, 680), (.95, 590)], [(0, "a"), (.95, "e")], vib=.05), .15, -.75)
for i in range(16): put(14.2 + i * .058, tick(620 + 35 * i, 80), .17 * (1 - i / 22), -.3 - i * .04)
put(14.45, hero(.6, [(0, 280), (.3, 500), (.6, 440)], [(0, "u"), (.25, "a"), (.6, "a")]), .26, .1)
for i in range(2): put(15.6 + i * .2, swp(.12, 330, 600, 14), .12, -.4)
put(15.98, whoosh(.16, 400, 1500, .5), .18, -.1); put(16.05, bun(.34, [(0, 700), (.15, 560), (.17, 740), (.34, 560)], [(0, "u"), (.34, "o")]), .17, -.4)
for i, a in enumerate((16.0, 16.4, 16.8, 17.2, 18.0, 18.5, 18.9, 19.2, 19.45, 19.65)): put(a, drip(620 + 60 * i), .09, .1)
put(16.32, hero(.36, [(0, 320), (.16, 290), (.18, 330), (.36, 270)], [(0, "m"), (.36, "m")]), .22, .1); put(16.6, whoosh(.4, 600, 300, .5), .10, -.3)
put(17.5, pop(340, 1500, .11), .42, -.1); put(17.75, hero(.25, [(0, 280), (.25, 350)], [(0, "m"), (.25, "m")]), .18); put(18.16, bun(.4, [(0, 640), (.4, 460)], [(0, "o"), (.4, "u")], breath=.1), .18, -.3)
put(18.98, hero(.8, [(0, 330), (.3, 350), (.8, 210)], [(0, "a"), (.8, "m")], breath=.16), .22); put(19.5, whoosh(.32, 900, 400, .5), .07, .1); put(19.86, flump(.22), .14, .05); put(19.85, tick(1500), .08, .2)
for a in (20.36, 20.52): put(a, norm(filt(nz(.09), 1800, 6000) * np.sin(np.pi * T(.09) / .09)), .07, -.3)
put(20.95, norm(add(drip(1050), bell(1568, .9, 6) * .7)), .3, -.15); put(21.2, bell(2093, .7, 7), .10, .1)
for i in range(12): put(21.15 + i * .05, drip(420 + 85 * i), .12 + .008 * i, rng.random() * .6 - .3)
put(21.15, whoosh(.62, 260, 3200, .92, 1.4), .2); put(21.75, poofs(), .8); put(21.78, shimmer(.7, 14), .16)
put(21.9, hero(.24, [(0, 300), (.24, 560)], [(0, "u"), (.24, "o")]), .24, .1); put(21.86, bun(.26, [(0, 500), (.26, 860)], [(0, "u"), (.26, "o")]), .16, -.4); put(22.36, bell(2637, .6, 9), .15, .1); put(22.36, bun(.5, [(0, 700), (.12, 950), (.25, 720), (.37, 980), (.5, 760)], [(0, "i"), (.12, "e"), (.25, "i"), (.37, "e"), (.5, "e")]), .17, -.4)
put(22.56, hero(.5, [(0, 400), (.5, 880)], [(0, "u"), (.12, "i"), (.5, "i")]), .24); put(22.55, whoosh(.55, 300, 4200, .8, 1.4), .34)
put(23.84, hero(.52, [(0, 330), (.3, 560), (.52, 520)], [(0, "u"), (.52, "o")]), .25, -.1); put(24.4, norm(add(bell(2093, .9), bell(2637, .9) * .8)), .2, .25); put(24.92, hero(.5, [(0, 480), (.13, 740), (.2, 560), (.5, 900)], [(0, "u"), (.16, "u"), (.24, "i"), (.5, "i")]), .26); put(24.92, whoosh(.46, 500, 2400, .5), .18)
put(26.24, tick(900), .16); put(26.42, voice(.5, [(0, 470), (.08, 560), (.16, 420), (.24, 560), (.32, 420), (.42, 540), (.5, 400)], [(0, "a"), (.12, "e"), (.24, "a"), (.36, "e"), (.5, "a")], 1.0, vib=0, am=.3), .2)
for i in range(4): put(26.42 + i * .2, add(tick(1900, 90), np.r_[np.zeros(int(.03 * SR)), tick(2300, 90)]), .3, .3 if i % 2 else -.3)
put(26.62, hero(.2, [(0, 420), (.2, 620)], [(0, "o"), (.2, "o")]), .22)
for i in range(4): put(27.0 + i * .13, swp(.08, 520 + i * 60, 700 + i * 60, 22), .13, .1 + i * .2)
put(27.46, voice(.3, [(0, 420), (.3, 260)], [(0, "a"), (.3, "m")], 1.0, breath=.1), .13); put(27.95, hero(.65, [(0, 420), (.65, 230)], [(0, "a"), (.65, "m")], breath=.12), .2)
put(28.15, norm(filt(nz(.95), 3500, 11000) * (rng.random(int(.95 * SR)) > .985).astype(float) + .12 * filt(nz(.95), 4000, 9000)) * np.sin(np.pi * T(.95) / .95), .16); put(29.05, norm(add(bell(2093, 1.0, 5), bell(4186, .6, 8) * .4)), .3, .1)
for i in range(10): put(29.75 + i * .045, tick(2300, 120), .11)
put(29.76, hero(.42, [(0, 270), (.42, 250)], [(0, "u"), (.42, "u")], am=.9), .2); put(30.12, hero(.24, [(0, 320), (.24, 440)], [(0, "a"), (.24, "a")], breath=.5), .26); put(30.44, hero(.42, [(0, 380), (.42, 640)], [(0, "a"), (.42, "a")], breath=.5), .32); put(30.12, whoosh(.76, 700, 2600, .92), .12)
put(30.9, norm(add(hit(.14, 16, 2500, 9000) * 1.1, np.r_[np.zeros(int(.05 * SR)), hero(.36, [(0, 520), (.36, 190)], [(0, "u"), (.36, "u")])])), .62); put(30.93, poofs(), .6); put(30.93, boom(), .42); put(31.0, shimmer(.6, 16, 0, 0), .10)
for i in range(6): put(31.02 + i * .1, whoosh(.09, 900, 1900, .5), .09 + .01 * i, .3 * (-1) ** i)
put(32.0, norm(add(pop(500, 240, .12), tick(1500) * .5)), .42); put(32.08, bun(.2, [(0, 520), (.2, 640)], [(0, "m"), (.2, "o")]), .15); put(32.38, swp(.28, 360, 1100, 6, 1), .13); put(32.4, bun(.36, [(0, 620), (.1, 1000), (.36, 900)], [(0, "o"), (.1, "a"), (.36, "a")]), .24)
put(32.6, norm(whoosh(.9, 500, 1900, .7, 1.6) * (1 + .8 * np.sin(2 * np.pi * 7.6 * T(.9)))), .3)
for a, b, f in ((32.72, 1.0, 0), (32.98, .8, 1), (33.2, .5, 2), (33.36, .3, 3)): put(a, flump(.3), .5 * b + .08); put(a, pop(300 + 140 * f, 900 + 260 * f), .24)
put(33.6, swp(.12, 500, 760, 16), .12, -.3); put(33.76, bun(.36, [(0, 520), (.2, 640), (.36, 600)], [(0, "m"), (.36, "m")]), .2, -.3); put(34.1, bun(.18, [(0, 560), (.18, 420)], [(0, "o"), (.18, "u")]), .16, -.3); put(34.42, whoosh(.26, 500, 2300, .7), .2, -.1); put(34.42, bun(.2, [(0, 600), (.2, 900)], [(0, "i"), (.2, "i")]), .14, -.2)
put(34.7, pop(300, 1700, .14), .55); put(34.92, flump(.2), .14, -.3); put(35.08, whoosh(.14, 500, 4000, .95), .12)
put(35.2, shimmer(.8, 20), .2); put(35.22, hero(.36, [(0, 330), (.1, 340), (.14, 560), (.36, 600)], [(0, "a"), (.1, "a"), (.36, "a")]), .3); put(35.26, norm(filt(nz(.4), 3500, 10000) * np.sin(np.pi * T(.4) / .4)), .08)
put(35.96, norm(add(bell(2093, 1.0), bell(3136, .8) * .6)), .3, .1); put(35.98, bun(.18, [(0, 520), (.18, 980)], [(0, "o"), (.18, "a")]), .2, -.3); put(36.16, giggle(6, 720), .26, -.2); put(36.28, giggle(4, 330, 1.12, .12, "a"), .24, .2)
for i, (f, p) in enumerate(((330, -.6), (430, 0), (270, .6))): put(36.72 + i * .03, man(.32, [(0, f * 1.5), (.32, f * .8)], [(0, "o"), (.32, "o")]), .2, p); put(36.72 + i * .02, pop(300 + 90 * i, 1000 + 200 * i), .22, p)
for f, p in ((300, -.5), (390, 0), (250, .5)): put(37.06, man(.22, [(0, f), (.22, f * 1.5)], [(0, "u"), (.22, "i")]), .15, p)
for a in (37.32, 37.84, 38.3): [put(a + rng.random() * .03, man(.15, [(0, f), (.05, f * 1.25), (.15, f)], [(0, "e"), (.15, "i")]), .13, p) for f, p in ((280, -.7), (360, -.3), (440, .1), (240, -.5))]
for a in (37.62, 38.14): put(a - .2, whoosh(.2, 500, 1700, .8), .14, .3); put(a, poofs(), .52, .45); put(a + .08, hero(.42, [(0, 520), (.42, 980)], [(0, "u"), (.12, "i"), (.42, "i")]), .2, .45)
put(38.62, hero(.5, [(0, 420), (.16, 640), (.22, 520), (.5, 700)], [(0, "u"), (.2, "u"), (.5, "u")]), .16, -.4)
for i, a in enumerate(np.arange(35.25, 43.6, .4)): g = (.24 if a < 36.5 else .15) * (.75 if i % 2 else 1) * (1 if a < 39.6 else .5 * (1 - (a - 39.6) / 5)); p = rng.random() * 1.2 - .6; put(a, boom(), g, p); put(a + .15, crackle(.8, 50), g * .32, p)
# ---- mix: a touch of shared air on the effects, music ducks under them
ir = np.stack([filt(nz(.9), 300, 5200) * np.exp(-7.5 * T(.9)) for _ in "LR"], 1); ir /= np.sqrt((ir ** 2).sum(0))
wet = np.stack([fftconvolve(sfx[:, i], ir[:, i])[:N] for i in (0, 1)], 1)
env = np.sqrt(np.maximum(0, fftconvolve((sfx ** 2).mean(1), np.ones(2600) / 2600, "same"))); duck = 1 / (1 + 2.2 * env)
out = music * .62 * duck[:, None] + sfx * .95 + wet * .16 + amb; out = np.tanh(out * 1.15) / 1.05; out *= .93 / np.abs(out).max(); out[-int(1.2 * SR):] *= np.linspace(1, 0, int(1.2 * SR))[:, None]
import soundfile as sf
sf.write(S / "raw/mix.wav", out, SR, subtype="PCM_16")
def lufs(p): return [l for l in subprocess.run(["ffmpeg", "-hide_banner", "-i", str(p), "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, encoding="utf-8", errors="replace").stderr.splitlines() if " I:" in l or "Peak:" in l][-2:]
subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(S / "raw/mix.wav"), "-af", "volume=-1.6dB,alimiter=limit=0.8:attack=2:release=60:level=false", "-b:a", "160k", str(S / "assets/soundtrack.mp3")]); print(lufs(S / "assets/soundtrack.mp3"))
db = lambda x: 20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-9)
print(" ".join(f"{a}:{db(music[int(a*SR):int((a+1)*SR)]*.62):.0f}/{db(sfx[int(a*SR):int((a+1)*SR)]):.0f}" for a in range(0, 44)))
