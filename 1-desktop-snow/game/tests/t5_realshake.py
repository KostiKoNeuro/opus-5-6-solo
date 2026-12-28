"""Grabs a window by its title bar with the real mouse and shakes it, the way a person would."""
from rig import *
import threading
r = Rig(start=False)
a = r.window(520, 380, 760, 340, 'Shake me', '#1f2430')
r.pump(.2); r.start('--hurry', '10')
try:
    u.SetCursorPos(900, 900); r.pump(9.5)
    before = r.ledge(a); shots = []; log = []
    gx, gy = 800, 394
    u.SetCursorPos(gx, gy); r.pump(.25)
    top = u.GetAncestor(u.WindowFromPoint(W.POINT(gx, gy)), 2)
    if top != a._hw: raise SystemExit('my window is not under the cursor, not clicking')
    def shaker():
        button(2); time.sleep(.08); t0 = time.time(); k = 0
        while True:
            t = time.time() - t0
            if t > 1.0: break
            env = min(1, t / .1) * min(1, (1.0 - t) / .1)
            u.SetCursorPos(int(gx + 95 * env * math.sin(t * 2 * math.pi * 4.2)), int(gy + 8 * env * math.sin(t * 17))); time.sleep(.003)
            if t > k * .1: shots.append(ImageGrab.grab((400, 300, 1420, 760), all_screens=True)); log.append(round((r.ledge(a) or {}).get('mean', -1), 1)); k += 1
        u.SetCursorPos(gx, gy); time.sleep(.05); button(4)
    th = threading.Thread(target=shaker); th.start()
    while th.is_alive(): r.root.update(); time.sleep(.003)
    r.pump(.1); after = r.ledge(a)
    for _ in range(2): shots.append(ImageGrab.grab((400, 300, 1420, 760), all_screens=True)); r.pump(.25)
    r.sheet(shots[:12], 3, 'realshake', .6)
    print('snow before', before['mean'], 'during', log, 'after', after['mean'], '- foreground is my window:', u.GetForegroundWindow() == a._hw)
finally:
    button(4) if u.GetAsyncKeyState(1) & 0x8000 else None
    print('exit code', r.done())
