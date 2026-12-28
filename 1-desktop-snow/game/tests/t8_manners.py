"""Focus, click-through and the tray menu, operated with real mouse and keyboard input on our own windows."""
from rig import *
ok = lambda name, cond, extra='': print(('PASS ' if cond else 'FAIL ') + name, extra)
class GUID(ctypes.Structure): _fields_ = [('a', ctypes.c_byte * 16)]
class NII(ctypes.Structure): _fields_ = [('cb', W.DWORD), ('hWnd', W.HWND), ('uID', W.UINT), ('guid', GUID)]
r = Rig(start=False)
a = r.window(480, 420, 760, 360, 'Typing test', '#ffffff')
clicks = []
e = tk.Entry(a, font=('Segoe UI', 18)); e.place(x=40, y=60, width=640)
a.bind('<Button-1>', lambda ev: clicks.append(('window', ev.x_root, ev.y_root)))
r.back.bind('<Button-1>', lambda ev: clicks.append(('stage', ev.x_root, ev.y_root)))
def owner(x, y):
    h = u.WindowFromPoint(W.POINT(x, y)); return u.GetAncestor(h, 2) if h else 0
def click(x, y, extra=()):
    u.SetCursorPos(x, y); r.pump(.06)
    if pid_of(owner(x, y)) not in (os.getpid(), r.proc.pid if r.proc else -1): print('refusing to click a foreign window'); return False
    tap(); r.pump(.14); return True
def type_(text):
    for ch in text: key(ord(ch.upper())); key(ord(ch.upper()), True); r.pump(.012)
try:
    click(800, 560); e.focus_force(); r.pump(.2)
    mine = u.GetForegroundWindow(); print('my window has the focus:', mine == a._hw)
    type_('before'); r.start('--hurry', '10', '--level', '3')
    fg = set()
    for i in range(30): type_('x'); r.pump(.05); fg.add(u.GetForegroundWindow())
    ok('launching does not take the focus', fg == {mine}, fg)
    ok('typing goes on uninterrupted during launch', len(e.get()) == 36, repr(e.get()))
    r.pump(7); type_('snowy'); ok('typing under falling snow', len(e.get()) == 41)

    skies = [s['hwnd'] for s in r.trace()['skies']]
    hits = sum(owner(x, y) in skies for x in range(180, 1740, 23) for y in range(130, 1031, 17))
    ok('no point of the screen belongs to the snow', hits == 0, '%d skies' % len(skies))
    L = r.ledge(a); clicks.clear()
    pts = [(860, 700, 'window'), (700, 424 + 8, 'title'), (900, int(420 - L['mean'] * .5), 'stage'), (1500, 900, 'stage'), (900, 1032 - 14, 'stage')]
    for x, y, want in pts: click(x, y)
    got = [c[0] for c in clicks]
    ok('clicks pass through flakes, a window drift and the taskbar drift', got == ['window', 'stage', 'stage', 'stage'], got)
    ok('the window under the clicks was simply activated, not the snow', u.GetForegroundWindow() not in skies)
    v = ctypes.c_int(); ctypes.windll.shell32.SHQueryUserNotificationState(ctypes.byref(v))
    ok('Windows does not think a full-screen app is running', v.value == 5, 'state %d' % v.value)
    ex = [u.GetWindowLongW(W.HWND(h), -20) & 0xffffffff for h in skies]
    ok('overlay is transparent to input, never activates, hidden from Alt+Tab', all(x & 0x20 and x & 0x80000 and x & 0x08000000 and x & 0x80 for x in ex), [hex(x) for x in ex])

    # --- tray
    tray = u.FindWindowW('SnowdriftTray', None)
    n = NII(ctypes.sizeof(NII), tray, 1); rc = W.RECT()
    ok('tray icon is registered', ctypes.windll.shell32.Shell_NotifyIconGetRect(ctypes.byref(n), ctypes.byref(rc)) == 0)
    click(860, 700); focused = u.GetForegroundWindow()
    def menu():
        ax, ay = 1400, 900
        u.AllowSetForegroundWindow(r.proc.pid)      # what the shell does on a real tray click
        u.PostMessageW(tray, 0x8001, (ay << 16) | ax, (1 << 16) | 0x007B)
        for _ in range(60):
            r.pump(.02); m = u.FindWindowW('#32768', None)
            if m and u.IsWindowVisible(W.HWND(m)) and pid_of(m) == r.proc.pid: return m
    def items(m):
        hm = u.SendMessageW(m, 0x01E1, 0, 0); out = []
        for i in range(u.GetMenuItemCount(ctypes.c_void_p(hm))):
            b = ctypes.create_unicode_buffer(64); u.GetMenuStringW(ctypes.c_void_p(hm), i, b, 64, 0x400)
            q = W.RECT(); u.GetMenuItemRect(None, ctypes.c_void_p(hm), i, ctypes.byref(q)); out.append((b.value, (q.left, q.top, q.right, q.bottom)))
        return out
    def choose(label):
        m = menu(); it = dict(items(m)); q = it[label]; click((q[0] + q[2]) // 2, (q[1] + q[3]) // 2); r.pump(.25)
    m = menu(); it = items(m); ok('menu has: more snow, less snow, exit', [i[0] for i in it if i[0]] == ['More snow', 'Less snow', 'Exit'], [i[0] for i in it])
    f0 = [r.trace()['t']]; g = W.RECT(); u.GetWindowRect(W.HWND(m), ctypes.byref(g))
    r.pump(.5); im = r.grab((g.left - 260, g.top - 60, g.right + 60, g.bottom + 50), 'menu', 2)
    s = r.trace(); ok('snow keeps falling while the menu is open', s['t'] - f0[0] > .3 and s['fps'] > 50, 'fps %.0f' % s['fps'])
    click(1300, 700); r.pump(.2); ok('clicking elsewhere closes the menu', not u.IsWindowVisible(W.HWND(m)))
    click(860, 700); focused = u.GetForegroundWindow()
    lv = [r.trace()['level']]
    for lab in ('More snow', 'More snow', 'Less snow'): choose(lab); lv.append(r.trace()['level'])
    ok('more / more / less changes the level', lv == [3, 4, 5, 4], lv)
    ok('focus returns to the window that had it', u.GetForegroundWindow() == focused)
    n0 = len(e.get()); e.focus_force(); type_('ok'); ok('and it can be typed into at once', len(e.get()) == n0 + 2)
    for _ in range(6): choose('More snow') if r.trace()['level'] < 7 else None
    m = menu(); hm = u.SendMessageW(m, 0x01E1, 0, 0); st = u.GetMenuState(ctypes.c_void_p(hm), 0, 0x400); ok('at the maximum "More snow" is greyed out', r.trace()['level'] == 7 and st & 3, 'level %s' % r.trace()['level'])
    click(1300, 700); r.pump(1.5); r.grab((170, 110, 1750, 1080), 'blizzard'); s = r.trace(); print('blizzard', {k: s[k] for k in ('fps', 'cpu_ms', 'flakes')})
    t0 = time.time(); choose('Exit')
    while r.proc.poll() is None and time.time() - t0 < 5: r.pump(.02)
    ok('Exit ends the program', r.proc.poll() == 0, 'code %s after %.2f s' % (r.proc.poll(), time.time() - t0))
    ok('icon and overlays are gone', ctypes.windll.shell32.Shell_NotifyIconGetRect(ctypes.byref(n), ctypes.byref(rc)) != 0 and not any(u.IsWindow(W.HWND(h)) for h in skies))
    print('settings file:', open(os.path.join(ROOT, 'snowdrift.ini')).read().strip().replace('\n', ' '))
finally:
    if u.GetAsyncKeyState(1) & 0x8000: button(4)
    print('exit code', r.done())
