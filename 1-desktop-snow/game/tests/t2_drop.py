"""Mature drifts, then: shake a window, close a window, drag one slowly. Contact sheets of each."""
from rig import *
r = Rig(start=False)
a = r.window(330, 300, 620, 330, 'Letters to Santa', '#1f2430')
b = r.window(820, 500, 700, 330, 'Budget 2027', '#ffffff')
r.pump(.2); r.start('--hurry', '9')
try:
    r.pump(13)
    r.grab((170, 110, 1750, 1080), 'mature')
    print('before', {k: round(r.ledge(w)['mean'], 1) for k, w in (('a', a), ('b', b))})
    # shake b: four quick swings
    x0, y0 = 820, 500
    def shake(i):
        r.place(b, x0 + 130 * math.sin(i * 1.05), y0)
    f = r.film((640, 420, 1740, 1040), 16, .05, shake)
    f += r.film((640, 420, 1740, 1040), 8, .09)
    r.sheet(f, 4, 'shake', .42)
    r.pump(.3); print('b after the shake', r.ledge(b))
    # close a
    t = r.trace(); bar = [l for l in t['ledges'] if l['bar'] and l['x'] == 0][0]; print('taskbar before', bar['mean'], bar['peak'])
    r.close(a)
    f = r.film((280, 220, 1010, 1040), 15, .075)
    r.sheet(f, 5, 'close', .5)
    t = r.trace(); bar = [l for l in t['ledges'] if l['bar'] and l['x'] == 0][0]; print('taskbar after', bar['mean'], bar['peak'])
    s = r.trace(); print({k2: s.get(k2) for k2 in ('fps', 'cpu_ms', 'worst_ms', 'bits', 'slabs')})
finally:
    print('exit code', r.done())
