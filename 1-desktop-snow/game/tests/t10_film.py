"""Full-screen apps: a browser-style F11 window, and an untitled borderless popup in front (games, slide shows)."""
from rig import *
import numpy as np
ok = lambda name, cond, extra='': print(('PASS ' if cond else 'FAIL ') + name, extra)
r = Rig(start=False)
a = r.window(700, 420, 500, 300, 'A small window', '#1f2430')
u.SetCursorPos(300, 860); r.pump(.2); r.start('--hurry', '10', '--bird', '600', '--away', '9999')
shown = lambda: [q['shown'] for q in r.trace()['skies']]
def until(cond, sec=3):
    t = time.time()
    while time.time() - t < sec:
        r.pump(.03)
        if cond(): return round(time.time() - t, 2)
try:
    r.pump(3.5)
    for style in ('F11', 'popup'):
        f = tk.Toplevel(r.root); f.configure(bg='black')
        if style == 'F11': f.title('Film'); f.geometry('800x600+100+100'); f.update(); f.attributes('-fullscreen', True)
        else: f.overrideredirect(True); f.geometry('1920x1080+0+0'); f.title('')
        f.update(); f._hw = int(f.wm_frame(), 16); r.wins.append(f); r.raise_(f); r.pump(.1)
        u.SetCursorPos(960, 500)
        if pid_of(u.GetAncestor(u.WindowFromPoint(W.POINT(960, 500)), 2)) == os.getpid(): tap(); f.focus_force()
        t = until(lambda: shown() == [0, 1]); ok(style + ': snow leaves this monitor only', t is not None, 'after %s s, shown %s' % (t, shown()))
        u.SetCursorPos(1900, 1070); r.pump(.1)
        im = np.asarray(ImageGrab.grab((0, 0, 1920, 1080))); ok(style + ': the picture is perfectly clean', im.max() == 0, 'brightest pixel %d' % im.max())
        r.wins.remove(f); f.destroy(); t = until(lambda: shown() == [1, 1]); ok(style + ': the snow returns', t is not None, 'after %s s' % t)
        r.pump(.6)
    a.attributes('-topmost', False); r.raise_(a); a.state('zoomed'); r.pump(.6); ok('a merely maximised window keeps its snowfall', shown() == [1, 1]); a.state('normal'); r.pump(.2)
finally:
    print('exit code', r.done())
