"""Three overlapping windows close in the same instant: the snow of every one of them must be seen falling."""
from rig import *
ok = lambda name, cond, extra='': print(('PASS ' if cond else 'FAIL ') + name, extra)
r = Rig(start=False, limit=60)
names = [('Front', 330, 330, 330, 190), ('Middle', 760, 400, 330, 190), ('Rear', 1190, 470, 330, 190), ('Stays', 300, 620, 1300, 260)]
w = {n: r.window(x, y, a, b, n, '#26334d') for n, x, y, a, b in names[::-1]}           # opened back to front, so Front ends up in front
u.SetCursorPos(1700, 200); r.start('--hurry', '10')
def white(im, x0, x1, y0, y1):                                                         # bright pixels: snow on a dark night
    px = im.convert('L').crop((x0 - 170, y0 - 110, x1 - 170, y1 - 110)); return sum(px.histogram()[205:])
try:
    r.pump(9); s = r.trace(); z = {n: r.ledge(w[n])['z'] for n in w}; peaks = {n: r.ledge(w[n])['peak'] for n in w}
    print('order', z, 'peaks', peaks); before = r.grab((170, 110, 1750, 1032))
    for n in ('Front', 'Middle', 'Rear'): w[n].destroy(); r.wins.remove(w[n])          # all three in one breath
    r.root.update(); shots = r.film((170, 110, 1750, 1032), 7, .06)
    # below each closed window's top edge, before the snow reaches the window underneath
    for n, x, y, a, b in names[:3]:
        seen = [white(f, x, x + a, y + 12, 612) for f in shots]; ok('%s: its snow is seen falling' % n, max(seen) > 900, seen)
    r.sheet([before] + shots, 2, 'many_close', .6)
    r.pump(.9); a = r.ledge(w['Stays']); ok('and it lands on the window below', a['peak'] > peaks['Stays'] + 3, '%.1f -> %.1f px' % (peaks['Stays'], a['peak']))
finally:
    print('exit code', r.done())
