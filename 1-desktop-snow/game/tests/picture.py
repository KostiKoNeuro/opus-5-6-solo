"""Takes the README pictures: only windows opened here, cropped above the taskbar."""
from rig import *
r = Rig(start=False, limit=80)
def page(t, lines, fg, bg):
    for k, (text, size) in enumerate(lines): tk.Label(t, text=text, font=('Segoe UI', size), fg=fg, bg=bg, anchor='w', justify='left').place(x=26, y=22 + k * 34)
b = r.window(1090, 545, 520, 300, 'Budget 2027', '#ffffff'); page(b, [('Gifts', 13), ('Tangerines', 13), ('A sledge', 13), ('More tangerines', 13)], '#333', '#ffffff')
a = r.window(330, 380, 640, 330, 'Letters to Santa', '#1f2430'); page(a, [('Dear Santa,', 17), ('this year I was good for almost eleven months.', 13), ('Please bring snow.', 13)], '#dfe6f2', '#1f2430')
u.SetCursorPos(1010, 830); r.pump(.2); r.start('--hurry', '9', '--bird', '5', '--cap', '999', '--away', '3', '--date', '2026-12-24T10:30:00')
try:
    t0 = time.time(); box = (176, 146, 1744, 1036)
    inside = lambda b: b['st'] == 'perched' and box[0] + 60 < b['x'] < box[2] - 60 and 200 < b['y'] < 1000
    while time.time() - t0 < 58:
        b = r.trace()['bird']
        if r.trace()['man'] > 26 and inside(b): break
        if b['st'] == 'perched' and not inside(b):                          # sat down outside the picture: shoo it to another place
            u.SetCursorPos(b['x'] + 90, b['y'] - 30); r.pump(.05); u.SetCursorPos(b['x'] + 60, b['y'] - 20); r.pump(.1); u.SetCursorPos(1010, 830); r.pump(1)
        r.pump(.1)
    r.pump(1.2); s = r.trace(); print('man %.0f, bird %s, lit %.0f' % (s['man'], s['bird']['st'], s['tree']['lit']))
    r.grab(box, 'pic_calm')
    x0 = 330; t1 = time.time(); k = 0                                       # and now shake it
    while time.time() - t1 < .62:
        q = time.time() - t1; r.place(a, x0 + 95 * math.sin(q * 2 * math.pi / .30), 380); r.pump(.004)
    r.grab(box, 'pic_shake')
finally:
    print('exit code', r.done())
