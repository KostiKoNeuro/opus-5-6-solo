"""Previews a special night by shifting the program's clock. t7_nights.py newyear|sleigh"""
from rig import *
what = sys.argv[1]
r = Rig(start=False)
r.window(330, 560, 560, 300, 'Letters to Santa', '#1f2430'); r.window(1050, 620, 560, 280, 'Budget 2027', '#ffffff')
u.SetCursorPos(960, 960); r.pump(.2)
box = (170, 110, 1750, 1080); shots = []
if what == 'newyear':
    r.start('--hurry', '14', '--date', '2026-12-31T23:59:46'); times = [5.4, 7.6, 11.6, 14.9, 16.0, 18.5, 24.0, 29.5]
else:
    r.start('--hurry', '14', '--date', '2026-12-24T20:15:00'); times = [16, 18.5, 21, 24]
try:
    t0 = time.time()
    for t in times:
        r.pump(t0 + t - time.time()); shots.append(r.grab(box)); s = r.trace()
        print(t, {k: s.get(k) for k in ('fps', 'cpu_ms', 'bits', 'sign', 'rockets', 'sleigh')})
    r.sheet(shots, 2, what, .62)
    if what == 'sleigh' and shots[1]:
        s = r.trace()
        shots[1].crop((0, 0, 1580, 330)).save(os.path.join(OUT, 'sleigh_full.png'))
finally:
    print('exit code', r.done())
