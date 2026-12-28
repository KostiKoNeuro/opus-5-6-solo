"""Closes real apps one at a time and films the fall. t13_close_real.py charmap|calc"""
from rig import *
import numpy as np
which = sys.argv[1]
want = {'charmap': '#32770', 'calc': 'ApplicationFrameWindow'}[which]
P = ctypes.WINFUNCTYPE(ctypes.c_int, W.HWND, W.LPARAM)
def tops():
    out = {}
    def cb(h, l):
        c = W.DWORD(); dwm.DwmGetWindowAttribute(W.HWND(h), 14, ctypes.byref(c), 4)
        if u.IsWindowVisible(W.HWND(h)) and not c.value: out[h] = cls_of(h)
        return 1
    u.EnumWindows(P(cb), 0); return out
r = Rig(start=False, limit=50); before = tops(); u.SetCursorPos(1600, 700)
subprocess.Popen([which + '.exe']); h = None; t0 = time.time()
while time.time() - t0 < 6 and not h:
    r.pump(.15); h = next((q for q, c in tops().items() if q not in before and c == want), None)
try:
    u.SetWindowPos(h, None, 700, 380, 0, 0, NOSIZE | NOZORDER | NOACTIVATE)
    for z in (-1, -2): u.SetWindowPos(h, W.HWND(z), 0, 0, 0, 0, NOMOVE | NOSIZE | NOACTIVATE)
    r.start('--hurry', '10', '--bird', '600', '--away', '9999'); r.pump(8)
    L = r.ledge(h); print('drift', round(L['mean'], 1), 'px on', L['w']); bar = lambda: next(l for l in r.trace()['ledges'] if l['bar'] and l['x'] == 0)['vol']
    f = frame(h); box = (f[0] - 60, f[1] - 60, f[2] + 60, 1034); b0 = bar()
    mids = [(x, y) for x in range(f[0] + 20, f[2], 60) for y in range(f[1] + 60, f[3], 60)]
    if any(u.GetAncestor(u.WindowFromPoint(W.POINT(*p)), 2) != h and pid_of(u.GetAncestor(u.WindowFromPoint(W.POINT(*p)), 2)) != pid_of(h) for p in mids): raise SystemExit('covered')
    u.PostMessageW(h, 0x10, 0, 0); shots = []; log = []; t0 = time.time()
    for i in range(12):
        r.pump(max(0, t0 + .09 * (i + 1) - time.time())); shots.append(ImageGrab.grab(box, all_screens=True)); s = r.trace(); log.append((round(time.time() - t0, 2), s['slabs'], s['bits']))
    r.pump(.6); print('slabs, bits over time', log); print('taskbar snow %.0f -> %.0f' % (b0, bar()))
    r.sheet(shots, 6, 'close_' + which, .5)
finally:
    if h and u.IsWindow(W.HWND(h)): u.PostMessageW(h, 0x10, 0, 0)
    print('exit code', r.done())
