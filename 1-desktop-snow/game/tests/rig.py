"""Drives Snowdrift with real windows. Only windows opened here are ever moved, clicked or closed,
and grab() refuses to save any picture that would show a window that is not ours."""
import ctypes, ctypes.wintypes as W, json, math, os, subprocess, sys, time
import threading
import tkinter as tk
from PIL import Image, ImageDraw, ImageGrab, ImageTk

sys.stdout.reconfigure(encoding='utf-8', line_buffering=True)
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(HERE, 'out')
EXE = os.path.join(ROOT, 'Snowdrift.exe')
TRACE = os.path.join(OUT, 'trace.jsonl')
os.makedirs(OUT, exist_ok=True)

u = ctypes.WinDLL('user32', use_last_error=True)
dwm = ctypes.windll.dwmapi
u.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
ctypes.windll.winmm.timeBeginPeriod(1)
u.WindowFromPoint.argtypes = [W.POINT]; u.WindowFromPoint.restype = W.HWND
u.GetForegroundWindow.restype = W.HWND
u.GetAncestor.argtypes = [W.HWND, W.UINT]; u.GetAncestor.restype = W.HWND
u.FindWindowW.argtypes = [W.LPCWSTR, W.LPCWSTR]; u.FindWindowW.restype = W.HWND
u.SetWindowPos.argtypes = [W.HWND, W.HWND, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, W.UINT]
u.PostMessageW.argtypes = [W.HWND, W.UINT, W.WPARAM, W.LPARAM]
u.SendMessageW.argtypes = [W.HWND, W.UINT, W.WPARAM, W.LPARAM]; u.SendMessageW.restype = ctypes.c_ssize_t
u.GetWindowLongW.argtypes = [W.HWND, ctypes.c_int]
NOSIZE, NOMOVE, NOZORDER, NOACTIVATE = 1, 2, 4, 16

def pid_of(h):
    p = W.DWORD(); u.GetWindowThreadProcessId(W.HWND(h), ctypes.byref(p)); return p.value
def cls_of(h):
    b = ctypes.create_unicode_buffer(96); u.GetClassNameW(W.HWND(h), b, 96); return b.value
def frame(h):
    r = W.RECT(); dwm.DwmGetWindowAttribute(W.HWND(h), 9, ctypes.byref(r), 16); return r.left, r.top, r.right, r.bottom
def cursor():
    p = W.POINT(); u.GetCursorPos(ctypes.byref(p)); return p.x, p.y

class MOUSEINPUT(ctypes.Structure):
    _fields_ = [('dx', W.LONG), ('dy', W.LONG), ('data', W.DWORD), ('flags', W.DWORD), ('time', W.DWORD), ('extra', ctypes.c_size_t)]
class KEYBDINPUT(ctypes.Structure):
    _fields_ = [('vk', W.WORD), ('scan', W.WORD), ('flags', W.DWORD), ('time', W.DWORD), ('extra', ctypes.c_size_t)]
class _U(ctypes.Union):
    _fields_ = [('mi', MOUSEINPUT), ('ki', KEYBDINPUT)]
class INPUT(ctypes.Structure):
    _fields_ = [('type', W.DWORD), ('u', _U)]
def button(flag):
    i = INPUT(); i.type = 0; i.u.mi = MOUSEINPUT(0, 0, 0, flag, 0, 0); u.SendInput(1, ctypes.byref(i), ctypes.sizeof(i))
def tap():
    '''Down and up in one batch: a click that can never leave the button pressed.'''
    a = (INPUT * 2)()
    for i, f in enumerate((2, 4)): a[i].type = 0; a[i].u.mi = MOUSEINPUT(0, 0, 0, f, 0, 0)
    u.SendInput(2, a, ctypes.sizeof(INPUT))
def key(vk, up=False):
    i = INPUT(); i.type = 1; i.u.ki = KEYBDINPUT(vk, 0, 2 if up else 0, 0, 0); u.SendInput(1, ctypes.byref(i), ctypes.sizeof(i))

def night(w, h):
    """A calm winter backdrop, so that pictures show no personal windows and snow is easy to judge."""
    im = Image.new('RGB', (w, h)); d = ImageDraw.Draw(im)
    for y in range(h):
        t = y / h
        d.line([(0, y), (w, y)], fill=(int(14 + 30 * t), int(24 + 52 * t), int(52 + 74 * t)))
    for k, (base, amp, col) in enumerate([(.62, .10, (30, 54, 92)), (.74, .07, (22, 42, 74)), (.86, .05, (15, 30, 56))]):
        pts = [(0, h)]
        for x in range(0, w + 8, 8):
            y = base + amp * (math.sin(x / 190 + k * 2) * .5 + math.sin(x / 71 + k) * .25 + math.sin(x / 33 + k * 5) * .1)
            pts.append((x, int(h * y)))
        d.polygon(pts + [(w, h)], fill=col)
    return im

class Rig:
    def __init__(self, box=(170, 110, 1750, 1032), backdrop=True, args=(), start=True, light=False, limit=75):
        self.box, self.wins, self.proc = box, [], None
        threading.Thread(target=self.watchdog, args=(limit,), daemon=True).start()
        self.home = cursor()
        self.root = tk.Tk(); self.root.withdraw()
        self.back = None
        if backdrop:
            self.back = self.window(*box[:2], box[2] - box[0], box[3] - box[1], 'Snowdrift test stage', picture='light' if light else 'night')
        if start: self.start(*args)

    def watchdog(self, limit):
        time.sleep(limit)
        print('!! watchdog: the test took longer than %d s, cleaning up' % limit, flush=True)
        if u.GetAsyncKeyState(1) & 0x8000: button(4)
        if self.proc and self.proc.poll() is None: self.proc.kill()
        os._exit(3)

    # --- program under test
    def start(self, *args):
        if os.path.exists(TRACE): os.remove(TRACE)
        self.fg0 = u.GetForegroundWindow()
        self.proc = subprocess.Popen([EXE, '--trace', TRACE, *args], cwd=ROOT)
        t = time.time()
        while time.time() - t < 6 and not self.trace(): self.pump(.03)      # it is up once it reports
    def stop(self, wait=5):
        if self.proc and self.proc.poll() is None:
            t = time.time(); h = None
            while not h and time.time() - t < 3: h = u.FindWindowW('SnowdriftTray', None); self.pump(.02)
            if h: u.PostMessageW(h, 0x10, 0, 0)
            while self.proc.poll() is None and time.time() - t < wait: self.pump(.05)
            if self.proc.poll() is None: self.proc.kill(); print('!! had to kill it')
        return self.proc.returncode if self.proc else None
    def trace(self):
        try:
            with open(TRACE, 'rb') as f:
                f.seek(0, 2); n = f.tell(); f.seek(max(0, n - 60000))
                lines = [l for l in f.read().split(b'\n') if l.startswith(b'{') and l.endswith(b'}')]
            return json.loads(lines[-1]) if lines else {}
        except OSError: return {}
    def ledge(self, w):
        h = w if isinstance(w, int) else self.hwnd(w)
        return next((l for l in self.trace().get('ledges', []) if l['hwnd'] == h), None)

    # --- windows
    def window(self, x, y, w, h, title='Test window', color='#f3f3f3', picture=None, front=True):
        t = tk.Toplevel(self.root); t.title(title); t.configure(bg=color); t.geometry('200x120')
        t.update()
        hw = int(t.wm_frame(), 16); t._hw = hw
        if picture:
            im = night(w, h) if picture == 'night' else Image.new('RGB', (w, h), (250, 250, 250))
            t._img = ImageTk.PhotoImage(im); tk.Label(t, image=t._img, bd=0).place(x=0, y=0)
        self.place(t, x, y, w, h)
        if front: self.raise_(t)
        self.wins.append(t); self.pump(.05)
        return t
    def hwnd(self, t): return t._hw
    def place(self, t, x, y, w=None, h=None):
        """x, y, w, h describe the frame you see; the invisible resize border is added here."""
        r = W.RECT(); u.GetWindowRect(W.HWND(t._hw), ctypes.byref(r)); f = frame(t._hw)
        dl, dt, dr, db = f[0] - r.left, f[1] - r.top, r.right - f[2], r.bottom - f[3]
        flags = NOZORDER | NOACTIVATE | (NOSIZE if w is None else 0)
        u.SetWindowPos(t._hw, None, int(x - dl), int(y - dt), int((w or 0) + dl + dr), int((h or 0) + dt + db), flags)
    def raise_(self, t):
        for after in (-1, -2): u.SetWindowPos(t._hw, W.HWND(after), 0, 0, 0, 0, NOMOVE | NOSIZE | NOACTIVATE)
    def close(self, t):
        self.wins.remove(t); t.destroy(); self.root.update()

    def pump(self, s):
        end = time.time() + s
        while True:
            self.root.update()
            left = end - time.time()
            if left <= 0: break
            time.sleep(min(.004, left))

    # --- pictures
    def clean(self, box):
        ours = {os.getpid(), self.proc.pid if self.proc else 0}
        near = lambda a, b, step: list(range(a, b, step)) + [b - 1]
        for y in near(box[1], box[3], 34):
            for x in near(box[0], box[2], 40):
                h = u.WindowFromPoint(W.POINT(x, y))
                top = u.GetAncestor(h, 2) if h else None
                if top and (pid_of(top) in ours or cls_of(top) in ('Shell_TrayWnd', 'Shell_SecondaryTrayWnd')): continue
                if y >= 1032: continue      # little helpers that sit on the taskbar strip
                return False
        return True
    def grab(self, box=None, name=None, zoom=1):
        box = box or self.box
        if not self.clean(box): print('!! a foreign window is in the way, picture skipped'); return None
        im = ImageGrab.grab(box, all_screens=True)
        if zoom != 1: im = im.resize((int(im.width * zoom), int(im.height * zoom)), Image.LANCZOS if zoom < 1 else Image.NEAREST)
        if name: im.save(os.path.join(OUT, name + '.png'))
        return im
    def film(self, box, n, every, step=None):
        """n pictures, `every` seconds apart; step(i) runs before each."""
        out = []; t0 = time.time()
        if not self.clean(box): print('!! a foreign window is in the way, film skipped'); return out
        for i in range(n):
            if step: step(i)
            self.pump(max(0, t0 + (i + 1) * every - time.time()))
            out.append(ImageGrab.grab(box, all_screens=True))
        return out
    @staticmethod
    def sheet(frames, cols, name, scale=1.0):
        frames = [f for f in frames if f is not None]
        if not frames: return
        w, h = int(frames[0].width * scale), int(frames[0].height * scale)
        rows = (len(frames) + cols - 1) // cols
        s = Image.new('RGB', (cols * (w + 6) + 6, rows * (h + 6) + 6), (255, 0, 160))
        for i, f in enumerate(frames):
            s.paste(f.resize((w, h), Image.LANCZOS), (6 + (i % cols) * (w + 6), 6 + (i // cols) * (h + 6)))
        s.save(os.path.join(OUT, name + '.png')); print('saved', name, s.size)

    def done(self):
        code = self.stop()
        for t in list(self.wins):
            try: t.destroy()
            except tk.TclError: pass
        self.root.update(); self.root.destroy()
        u.SetCursorPos(*self.home)
        return code
