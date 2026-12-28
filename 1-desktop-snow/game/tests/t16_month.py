"""Does the snow still move properly after it has been running for a month?"""
from rig import *
days = float(sys.argv[1]) if len(sys.argv) > 1 else 30
r = Rig(limit=30, args=('--uptime', str(days * 86400), '--bird', '3', '--hurry', '12'))
try:
    r.pump(3); a = r.trace(); r.pump(2); b = r.trace()
    print('PASS' if abs((b['time'] - a['time']) % 8192 - (b['t'] - a['t'])) < .03 else 'FAIL', 'the animation clock runs true after %g days: %.3f s in %.3f s' % (days, b['time'] - a['time'], b['t'] - a['t']))
finally:
    print('exit code', r.done())
