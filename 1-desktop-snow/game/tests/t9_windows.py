"""Occlusion, minimise, maximise, resize, full screen, second monitor - with real windows."""
from rig import *
import numpy as np
ok = lambda name, cond, extra='': print(('PASS ' if cond else 'FAIL ') + name, extra)
r = Rig(start=False)
a = r.window(420, 430, 700, 330, 'Behind', '#1f2430')
b = r.window(760, 330, 520, 420, 'In front', '#0a3c0a')
u.SetCursorPos(300, 860)
r.pump(.2); r.start('--hurry', '10', '--bird', '600', '--away', '9999')
def white(box):
    im = np.asarray(ImageGrab.grab(box, all_screens=True).convert('RGB')).astype(int)
    return float((im.min(2) > 185).mean())
def until(cond, sec=3):
    t = time.time()
    while time.time() - t < sec:
        r.pump(.03)
        if cond(): return time.time() - t
    return None
try:
    r.pump(8.5)
    la, lb = r.ledge(a), r.ledge(b)
    ok('the hidden part of an edge gets no snow', .4 < la['open'] < .56, 'open %.2f, mean %.1f px over the whole edge, %.1f px in front' % (la['open'], la['mean'], lb['mean']))
    vis, hid = white((450, 414, 740, 424)), white((790, 414, 1100, 424))
    ok('a drift is hidden by the window in front of it', vis > .8 and hid < .05, 'snow pixels: visible part %.2f, covered part %.2f' % (vis, hid))
    r.grab((380, 260, 1330, 800), 'occlusion')
    r.raise_(a); t = until(lambda: white((790, 414, 1100, 424)) < .05 and white((800, 316, 1240, 326)) > .5, 2)
    r.pump(.3); lb2 = white((800, 316, 1240, 326)); ok('raising the back window keeps both drifts where they belong', lb2 > .5, '%.2f' % lb2)

    # minimise: the snow drops, and does not come back by itself
    v0 = r.ledge(b)['mean']; bar0 = next(l for l in r.trace()['ledges'] if l['bar'] and l['x'] == 0)['vol']
    b.iconify(); r.pump(.12); s = r.trace()
    ok('minimising drops the drift', r.ledge(b) is None and s['slabs'] > 2, '%d slabs in the air, had %.1f px' % (s['slabs'], v0))
    r.pump(1.1); bar1 = next(l for l in r.trace()['ledges'] if l['bar'] and l['x'] == 0)['vol']; ok('and it lands on the taskbar', bar1 > bar0 + 1500, 'taskbar snow %d -> %d px2' % (bar0, bar1))
    b.deiconify(); r.raise_(b); r.pump(.35); L = r.ledge(b); ok('a restored window starts clean', L and L['mean'] < 5, L and L['mean'])
    r.pump(3)

    # resizing keeps the snow in place
    m0 = r.ledge(b)['mean']; f = frame(b._hw)
    for i in range(20): r.place(b, f[0] - 6 * i, f[1], f[2] - f[0] + 6 * i, f[3] - f[1]); r.pump(.012)
    r.pump(.15); L = r.ledge(b); ok('pulling the left edge does not shake snow off', L['vol'] > .85 * m0 * (f[2] - f[0]), '%.0f -> %.0f px2' % (m0 * (f[2] - f[0]), L['vol']))

    # maximise: there is no sky above the edge any more (b covers the whole work area for a moment)
    b.state('zoomed'); r.pump(.12); s = r.trace(); L = r.ledge(b); ok('maximising drops the drift', L and not L['can'] and s['slabs'] > 2, '%d slabs' % s['slabs'])
    r.pump(.9); b.state('normal'); r.pump(.4); L = r.ledge(b); ok('back to normal: snow can lie there again', L['can'] == 1)

    # to the second monitor and back, calmly
    r.pump(2.5); v = r.ledge(b)['vol']; x0, y0 = frame(b._hw)[:2]
    for i in range(110): r.place(b, x0 - 13 * i, y0 + 60 * math.sin(i / 60)); r.pump(.009)
    r.pump(.2); L = r.ledge(b); ok('a drift rides along to the other monitor (negative coordinates)', L['x'] < -100 and L['vol'] > .6 * v, 'x %d, %.0f -> %.0f px2' % (L['x'], v, L['vol']))
    s = r.trace(); left = next(l for l in s['ledges'] if l['bar'] and l['x'] < 0); ok('the second taskbar has its own drift', left['mean'] > 8, '%.1f px' % left['mean'])
    r.place(b, 800, 330); r.pump(.1)

    s = r.trace(); print({k: s[k] for k in ('fps', 'cpu_ms', 'worst_ms')})
finally:
    print('exit code', r.done())
