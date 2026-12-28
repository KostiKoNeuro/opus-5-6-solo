from rig import *
r = Rig(start=False)
a = r.window(330, 330, 620, 380, 'Letters to Santa', '#1f2430')
b = r.window(820, 520, 700, 330, 'Budget 2027', '#ffffff')
r.pump(.5)
r.start('--hurry', '1')
try:
    for k, t in enumerate([1.5, 9, 20]):
        r.pump(t - (0 if k == 0 else [1.5, 9, 20][k-1]))
        r.grab((170, 110, 1750, 1080), 'smoke%d' % k)
        s = r.trace()
        print({k2: s.get(k2) for k2 in ('fps', 'cpu_ms', 'worst_ms', 'level', 'flakes', 'bits', 'slabs')}, [(l['bar'], l['w'], round(l['mean'], 1), round(l['peak'], 1), l['open']) for l in s.get('ledges', [])])
finally:
    print('exit code', r.done())
