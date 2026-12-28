"""The inhabitants: tree, bird, snowman. Usage: t6_life.py [seconds]"""
from rig import *
r = Rig(start=False)
a = r.window(300, 330, 640, 330, 'Letters to Santa', '#1f2430')
b = r.window(1000, 480, 620, 330, 'Budget 2027', '#ffffff')
u.SetCursorPos(960, 900)
r.pump(.2); r.start('--hurry', '9', '--bird', '9', '--away', '8')
try:
    birds, seen = [], {}
    t0 = time.time(); last = 0
    while time.time() - t0 < 34:
        r.pump(.06); s = r.trace(); b_ = s.get('bird', {})
        seen[b_.get('st')] = seen.get(b_.get('st'), 0) + 1
        if b_.get('st') in ('coming', 'perched') and len(birds) < 12 and time.time() - last > (.22 if b_['st'] == 'coming' else .8):
            x, y = int(b_['x']), int(b_['y'])
            if 260 < x < 1660 and 180 < y < 1000:
                birds.append(ImageGrab.grab((x - 90, y - 75, x + 90, y + 45), all_screens=True)); last = time.time()
    r.grab((170, 110, 1750, 1080), 'life')
    r.grab((1560, 900, 1750, 1060), 'tree', 5)
    s = r.trace(); print('bird', s['bird'], seen, 'tree', s['tree'], 'man', s['man'], 'fps', s['fps'], 'cpu', s['cpu_ms'])
    if birds: r.sheet(birds, 4, 'bird', 2.4)
    x = 560
    r.grab((x - 110, 930, x + 110, 1050), 'man', 5)
finally:
    print('exit code', r.done())
