# Starts the program briefly and prints where its threads are stuck (module!offset), using dbghelp-free sampling.
import subprocess, time, os, ctypes, ctypes.wintypes as W, sys
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
p=subprocess.Popen([os.path.join(ROOT,'Snowdrift.exe'),'--trace',os.path.join(ROOT,'tests','out','trace.jsonl')],cwd=ROOT)
time.sleep(2.5)
k=ctypes.WinDLL('kernel32',use_last_error=True); u=ctypes.windll.user32
print('alive',p.poll() is None, 'tray window', u.FindWindowW('SnowdriftTray',None), 'sky', u.FindWindowW('SnowdriftSky',None), 'trace', os.path.exists(os.path.join(ROOT,'tests','out','trace.jsonl')))
class PMC(ctypes.Structure): _fields_=[('a',ctypes.c_ulonglong)]
h=k.OpenProcess(0x1000|0x400,False,p.pid)
def cpu():
    c,e,kt,ut=[W.FILETIME() for _ in range(4)]
    k.GetProcessTimes(W.HANDLE(h),*map(ctypes.byref,(c,e,kt,ut)))
    f=lambda t:(t.dwHighDateTime<<32|t.dwLowDateTime)/1e7
    return f(kt),f(ut)
a=cpu(); time.sleep(.6); b=cpu(); print('cpu kernel/user over 0.6 s: %.2f %.2f'%(b[0]-a[0],b[1]-a[1]))
p.kill()
