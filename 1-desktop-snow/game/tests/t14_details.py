"""Small things: z-order against the taskbar, snow on the resting pointer, bird fleeing the cursor, snowman waving, high DPI."""
from rig import *
ok = lambda name, cond, extra='': print(('PASS ' if cond else 'FAIL ') + name, extra)
P = ctypes.WINFUNCTYPE(ctypes.c_int, W.HWND, W.LPARAM)
def order(*hs):
    seq = []; cb = P(lambda h, l: (seq.append(h), 1)[1]); u.EnumWindows(cb, 0); return [seq.index(h) if h in seq else -1 for h in hs]
r = Rig(start=False, limit=70)
def shot(box):                                                        # a close-up, unless a foreign window would be in it
    im = r.grab(tuple(int(v) for v in box)); return im and im.resize((840, 630), Image.LANCZOS)
a = r.window(420, 380, 760, 300, 'Letters to Santa', '#1f2430')
u.SetCursorPos(1480, 620); r.pump(.2)
scale = float(sys.argv[1]) if len(sys.argv) > 1 else 1
r.start('--hurry', '9', '--bird', '7', '--cap', '4', '--away', '5', '--scale', str(scale))
try:
    r.pump(6); s = r.trace(); sky = next(x['hwnd'] for x in s['skies'] if frame(x['hwnd'])[0] == 0); bar = u.FindWindowW('Shell_TrayWnd', None)
    seen = 0; front = 0
    for k in range(8):                                                # it often climbs back faster than this script can look
        u.SetWindowPos(W.HWND(sky), W.HWND(bar), 0, 0, 0, 0, NOMOVE | NOSIZE | NOACTIVATE); p = order(sky, bar); seen += p[0] > p[1]
        r.pump(.2); p = order(sky, bar); front += p[0] < p[1]
    ok('pushed under the taskbar, the snow climbs back in front', seen and front == 8, 'caught under it %d of 8 times, in front again %d of 8' % (seen, front))
    t0 = time.time(); fled = False; shots = []
    while time.time() - t0 < 16 and r.trace()['bird']['st'] != 'perched': r.pump(.05)
    b = r.trace()['bird']; ok('the bird has landed', b['st'] == 'perched', b)
    k = int(70 * scale); shots.append(shot((b['x'] - k, b['y'] - k, b['x'] + k, b['y'] + k // 2)))
    q0 = time.time()
    while r.trace()['cap'] < 1 and time.time() - q0 < 4: r.pump(.05)
    cap = r.trace()['cap']; ok('snow gathers on the resting pointer', cap > .9, cap)
    c = cursor(); k = int(22 * scale); shots.append(shot((c[0] - k, c[1] - k, c[0] + k, c[1] + k // 2)))
    if b['st'] == 'perched':
        for i in range(24):                                           # walk up to it
            f = i / 23; u.SetCursorPos(int(c[0] + (b['x'] + 30 - c[0]) * f), int(c[1] + (b['y'] - 30 - c[1]) * f)); r.pump(.02)
            if i == 3: ok('and is shaken off when it moves', r.trace()['cap'] == 0 or r.pump(.1) or r.trace()['cap'] == 0)
        r.pump(.15); st = r.trace()['bird']['st']; ok('the bird flees from the cursor', st in ('leaving', 'away'), st)
    while time.time() - t0 < 32 and r.trace()['man'] < 25: r.pump(.1)
    ok('the snowman is finished', r.trace()['man'] >= 25, r.trace()['man'])
    i = INPUT(); i.type = 0; i.u.mi = MOUSEINPUT(2, 0, 0, 1, 0, 0); u.SendInput(1, ctypes.byref(i), ctypes.sizeof(i))   # someone touches the mouse: you are back
    r.pump(1.0); ok('he waves when you come back', r.trace()['wave'] > .8, r.trace()['wave'])
    L = next(l for l in r.trace()['ledges'] if l['bar'] and l['x'] == 0); x = int(min(1920 * .30, 560 * scale)); k = int(56 * scale)
    shots.append(shot((x - k, 1032 - int(1.36 * k), x + k, 1032 + int(.14 * k))))
    r.sheet(shots, 3, 'details_%g' % scale, .8); r.grab((170, 110, 1750, 1080), 'scene_%g' % scale)
    u.SetCursorPos(x - 260, 975); r.pump(.1)
    for i in range(14): u.SetCursorPos(x - 260 + 40 * i, 975 - int(6 * scale)); r.pump(.012)
    r.pump(.12); ok('a swipe with the cursor knocks him over', r.trace()['man'] < 0, r.trace()['man'])
    tx = 1920 - 232 * scale; ty = 1032 - 45 * scale; t = r.trace()['tree']; low = t['snow']
    for k in range(4):                                                # a few quick strokes over the tree
        for i in range(12): u.SetCursorPos(int(tx + (-220 + 40 * i) * (1 if k % 2 else -1)), int(ty)); r.pump(.012)
        r.pump(.1); low = min(low, r.trace()['tree']['snow'])
    ok('brushing the tree knocks its snow off', t['snow'] > .9 and low < .5, '%.2f -> %.2f' % (t['snow'], low))
finally:
    print('exit code', r.done())
