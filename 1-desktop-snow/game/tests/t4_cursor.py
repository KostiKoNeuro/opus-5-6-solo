"""The cursor's trail: through a window's drift, through open air, through the taskbar's drift."""
from rig import *
r = Rig(start=False)
a = r.window(420, 360, 900, 380, 'Cursor test', '#1f2430')
r.pump(.2); r.start('--hurry', '10')
def glide(p0, p1, sec, box, n):
    out = []; t0 = time.time(); shots = 0
    while True:
        k = min(1, (time.time() - t0) / sec); e = k * k * (3 - 2 * k)
        u.SetCursorPos(int(p0[0] + (p1[0] - p0[0]) * e), int(p0[1] + (p1[1] - p0[1]) * e)); r.pump(.004)
        if k * n >= shots + 1 and shots < n: out.append(ImageGrab.grab(box, all_screens=True)); shots += 1
        if k >= 1: break
    return out
try:
    u.SetCursorPos(1600, 700); r.pump(10)
    if not r.clean((380, 280, 1400, 560)): raise SystemExit('stage is covered')
    f = glide((400, 335), (1000, 342), 0.9, (380, 280, 1400, 480), 5)
    r.pump(.6); f.append(ImageGrab.grab((380, 280, 1400, 480), all_screens=True))
    glide((1000, 342), (1180, 250), .3, (0, 0, 9, 9), 0)
    f += glide((1180, 250), (1200, 420), .45, (380, 280, 1400, 480), 2)      # a cut straight down
    r.pump(1.2); f.append(ImageGrab.grab((380, 280, 1400, 480), all_screens=True))
    r.sheet(f, 2, 'cursor_window', .9)
    f = glide((420, 860), (1300, 640), .7, (380, 560, 1400, 960), 3)          # open air
    f += glide((1300, 640), (700, 900), .5, (380, 560, 1400, 960), 2)
    r.pump(.35); f.append(ImageGrab.grab((380, 560, 1400, 960), all_screens=True))
    r.sheet(f, 2, 'cursor_air', .9)
    glide((700, 900), (500, 1000), .3, (0, 0, 9, 9), 0)
    f = glide((500, 1002), (1150, 1010), .9, (380, 900, 1400, 1080), 4)
    r.pump(.8); f.append(ImageGrab.grab((380, 900, 1400, 1080), all_screens=True))
    glide((1150, 1010), (1250, 800), .3, (0, 0, 9, 9), 0); r.pump(3)
    f.append(ImageGrab.grab((380, 900, 1400, 1080), all_screens=True))
    r.sheet(f, 2, 'cursor_bar', .9)
finally:
    print('exit code', r.done())
