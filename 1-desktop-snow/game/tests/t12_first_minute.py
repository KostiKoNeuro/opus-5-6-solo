"""The first minute at normal speed with real Windows apps on the stage, as a new user sees it."""
from rig import *
P = ctypes.WINFUNCTYPE(ctypes.c_int, W.HWND, W.LPARAM)
def tops():
    out = {}
    def cb(h, l):
        if u.IsWindowVisible(W.HWND(h)):
            c = W.DWORD(); dwm.DwmGetWindowAttribute(W.HWND(h), 14, ctypes.byref(c), 4)
            if not c.value: out[h] = cls_of(h)
        return 1
    u.EnumWindows(P(cb), 0); return out
r = Rig(start=False, limit=88)
before = tops(); u.SetCursorPos(1500, 700)
subprocess.Popen(['calc.exe']); subprocess.Popen(['charmap.exe'])
mine = {}
t0 = time.time()
while time.time() - t0 < 6 and len(mine) < 2:
    r.pump(.2); mine = {h: c for h, c in tops().items() if h not in before and c in ('ApplicationFrameWindow', 'MyCharmapClass', '#32770')}
print('opened:', list(mine.values()))
try:
    for h, c in mine.items():
        x, y = (380, 330) if c == 'ApplicationFrameWindow' else (980, 420)
        u.SetWindowPos(h, None, x, y, 0, 0, NOSIZE | NOZORDER | NOACTIVATE)
        for z in (-1, -2): u.SetWindowPos(h, W.HWND(z), 0, 0, 0, 0, NOMOVE | NOSIZE | NOACTIVATE)
    clean0 = r.clean
    def clean(box):
        ours = {pid_of(h) for h in mine}
        for y in range(box[1] + 2, min(box[3], 1031), 34):
            for x in range(box[0] + 2, box[2], 40):
                t = u.GetAncestor(u.WindowFromPoint(W.POINT(x, y)), 2)
                if t in mine or pid_of(t) in ours | {os.getpid()}: continue
                return False
        return True
    r.clean = clean
    r.start(); t0 = time.time(); shots = []; seen = []
    for t in (4, 12, 25, 40, 52, 60):
        while time.time() - t0 < t:
            r.pump(.2); b = r.trace().get('bird', {}).get('st')
            if b and (not seen or seen[-1][1] != b): seen.append((round(time.time() - t0, 1), b))
        shots.append(r.grab((170, 110, 1750, 1080))); s = r.trace()
        print('%2d s' % t, 'calc/charmap drifts', [round(l['mean'], 1) for l in s['ledges'] if l['hwnd'] in mine], 'taskbar', [round(l['mean'], 1) for l in s['ledges'] if l['bar'] and l['x'] == 0], 'tree', s['tree'])
    print('bird:', seen); r.sheet(shots, 2, 'first_minute', .62)
    if shots[-1]: shots[-1].save(os.path.join(OUT, 'minute.png'))
    for h in list(mine): u.PostMessageW(h, 0x10, 0, 0)          # close the apps: their snow must drop
    r.pump(.28); s = r.trace(); print('closing real apps:', s['slabs'], 'slabs falling'); im = r.grab((170, 300, 1750, 1080), 'closing_apps')
    r.pump(1.0)
finally:
    for h in mine:
        if u.IsWindow(W.HWND(h)): u.PostMessageW(h, 0x10, 0, 0)
    print('exit code', r.done())
