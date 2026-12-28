"""A month of abuse in under a minute: window churn, lost GPU, display change, Explorer restart, second launch."""
from rig import *
import random
ok = lambda name, cond, extra='': print(('PASS ' if cond else 'FAIL ') + name, extra)
k32 = ctypes.WinDLL('kernel32'); k32.OpenProcess.restype = W.HANDLE
class PMC(ctypes.Structure): _fields_ = [('cb', W.DWORD), ('pf', W.DWORD)] + [(n, ctypes.c_size_t) for n in ('pws', 'ws', 'qpp', 'qp', 'qpn', 'qn', 'pagefile', 'ppagefile', 'priv')]
def usage(h):
    p = PMC(); p.cb = ctypes.sizeof(p); k32.K32GetProcessMemoryInfo(W.HANDLE(h), ctypes.byref(p), p.cb)
    n = W.DWORD(); k32.GetProcessHandleCount(W.HANDLE(h), ctypes.byref(n)); g = u.GetGuiResources(W.HANDLE(h), 0); return p.priv / 1e6, n.value, g
r = Rig(start=False); u.SetCursorPos(300, 860); random.seed(4)
a = r.window(400, 420, 640, 300, 'Survivor', '#1f2430'); r.pump(.2); r.start('--hurry', '12', '--level', '5')
h = k32.OpenProcess(0x1000 | 0x400, False, r.proc.pid)
u.GetGuiResources.argtypes = [W.HANDLE, W.DWORD]
try:
    r.pump(5); base = r.trace(); m0 = usage(h)
    n = 0; t0 = time.time(); worst = 0
    while time.time() - t0 < 24:
        ws = [r.window(random.randint(200, 1100), random.randint(200, 700), random.randint(180, 560), random.randint(120, 300), 'Churn %d' % (n + i), random.choice(['#1f2430', '#ffffff', '#3a2040'])) for i in range(4)]
        n += 4; r.pump(.9)
        for i in range(24):
            for q in ws[:2]: r.place(q, frame(q._hw)[0] + 60 * math.sin(i * 1.3), frame(q._hw)[1])
            r.pump(.016)
        for q in ws: r.close(q); r.pump(.05)
        s = r.trace(); worst = max(worst, s['worst_ms'])
    r.pump(2.2); s = r.trace(); m1 = usage(h)
    ok('%d windows opened, shaken and closed: every height profile was given back' % n, s['rows'] == base['rows'], 'rows %d -> %d, slabs %d' % (base['rows'], s['rows'], s['slabs']))
    ok('no leaks', m1[0] - m0[0] < 6 and m1[1] - m0[1] < 12 and m1[2] - m0[2] < 4, 'MB %.1f -> %.1f, handles %d -> %d, GDI %d -> %d' % (m0[0], m1[0], m0[1], m1[1], m0[2], m1[2]))
    print('     slowest frame during the churn: %.1f ms' % worst)

    tray = u.FindWindowW('SnowdriftTray', None); v = r.ledge(a)['vol']; fg = u.GetForegroundWindow()
    u.PostMessageW(tray, 0x8003, 0, 0); r.pump(1.6); q = r.trace()
    ok('graphics device lost: renderer restarts, drifts survive', q['t'] > s['t'] and q['skies'][0]['fps'] > 40 and r.ledge(a)['vol'] > .8 * v, 'sky fps %s, snow %.0f -> %.0f' % ([x['fps'] for x in q['skies']], v, r.ledge(a)['vol']))
    im = r.grab((380, 380, 1080, 460)); ok('and it is drawn again', im and sum(1 for p in im.crop((60, 26, 560, 36)).convert('L').tobytes() if p > 190) > 3000)
    old = [x['hwnd'] for x in q['skies']]; u.PostMessageW(old[0], 0x007E, 32, 0); r.pump(1.4); q = r.trace()
    ok('display change: skies are rebuilt', [x['hwnd'] for x in q['skies']] != old and all(x['shown'] for x in q['skies']) and q['fps'] > 40, 'fps %.0f' % q['fps'])
    u.PostMessageW(tray, u.RegisterWindowMessageW('TaskbarCreated'), 0, 0); r.pump(.3); ok('Explorer restart message handled', r.proc.poll() is None)
    w0 = abs(r.trace()['wind']); p2 = subprocess.run([EXE], cwd=ROOT, timeout=5); peak = 0
    for _ in range(20): r.pump(.1); peak = max(peak, abs(r.trace()['wind']))
    ok('a second launch just raises a gust in the first one', p2.returncode == 0 and peak > 80, 'wind %.0f -> %.0f' % (w0, peak))
    ok('none of this touched the focus', u.GetForegroundWindow() == fg)
finally:
    print('exit code', r.done())
