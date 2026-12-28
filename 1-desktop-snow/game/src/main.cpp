// Snowdrift - snow for the Windows 11 desktop.
//
// Two threads. The first owns the tray icon and its menu. The second is the winter: it owns
// the transparent overlay windows, watches the desktop, simulates and draws. That way the
// snow keeps falling while the menu is open.
#include <dwmapi.h>
#include <shellapi.h>
#include <timeapi.h>

#include <thread>

#include "gfx.h"
#include "life.h"
#include "world.h"

namespace {

constexpr wchar_t APP[] = L"Snowdrift";
constexpr wchar_t TRAY_CLASS[] = L"SnowdriftTray";
constexpr wchar_t SKY_CLASS[] = L"SnowdriftSky";
constexpr UINT WM_TRAY = WM_APP + 1, WM_HELLO = WM_APP + 2, WM_LOSE_GPU = WM_APP + 3;
enum { CMD_MORE = 1, CMD_LESS, CMD_EXIT };

struct Shared {
    std::atomic<int> level{3};
    std::atomic<bool> quit{false}, gust{false}, displays{true}, loseGpu{false};
} g;

struct Options {
    std::wstring trace, atlas;
    int level = 0;
    float hurry = 1;
    double margin = 0;  // seconds; 0 = automatic
    double uptime = 0;  // seconds; pretend to have been snowing for so long
    int64_t clockShift = 0;
    bool quit = false;
} opt;

HWND g_tray = nullptr, g_lastFg = nullptr;
HICON g_icon = nullptr;
UINT g_taskbarCreated = 0;

// ------------------------------------------------------------------ settings

std::wstring besideExe(const wchar_t* name) {
    wchar_t p[1024];
    DWORD n = GetModuleFileNameW(nullptr, p, 1024);
    std::wstring s(p, n);
    return s.substr(0, s.find_last_of(L'\\') + 1) + name;
}
std::wstring settingsFile() { return besideExe(L"snowdrift.ini"); }

int loadLevel() { return std::clamp(int(GetPrivateProfileIntW(L"snow", L"level", 3, settingsFile().c_str())), 1, World::LEVELS); }
void saveLevel(int v) { WritePrivateProfileStringW(L"snow", L"level", std::to_wstring(v).c_str(), settingsFile().c_str()); }

// ------------------------------------------------------------------ the winter thread

LRESULT CALLBACK skyProc(HWND h, UINT m, WPARAM w, LPARAM l) {
    switch (m) {
        case WM_NCHITTEST: return HTTRANSPARENT;
        case WM_MOUSEACTIVATE: return MA_NOACTIVATE;
        case WM_DISPLAYCHANGE:
        case WM_DPICHANGED: g.displays = true; return 0;
        case WM_SETTINGCHANGE: g_deskDirty = true; break;
        case WM_CLOSE: return 0;
        case WM_ERASEBKGND: return 1;
    }
    return DefWindowProcW(h, m, w, l);
}

HWND makeSky(const Monitor& m) {
    const DWORD ex = WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOPMOST | WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW | WS_EX_NOREDIRECTIONBITMAP;
    HWND h = CreateWindowExW(ex, SKY_CLASS, APP, WS_POPUP | WS_DISABLED, m.rc.left, m.rc.top, m.rc.right - m.rc.left,
                             m.rc.bottom - m.rc.top, nullptr, nullptr, GetModuleHandleW(nullptr), nullptr);
    if (!h) return nullptr;
    SetLayeredWindowAttributes(h, 0, 255, LWA_ALPHA);
    // Tell the shell this is not a full-screen app, so the taskbar and notifications behave as usual.
    SetPropW(h, L"NonRudeHWND", HANDLE(TRUE));
    return h;
}

// Wakes once per refresh of the fastest monitor.
class FrameClock {
public:
    FrameClock() {
        if (HMODULE m = GetModuleHandleW(L"dcomp.dll")) wait_ = reinterpret_cast<Fn>(GetProcAddress(m, "DCompositionWaitForCompositorClock"));
    }
    void tick() {
        const double t0 = seconds();
        if (wait_) {
            wait_(0, nullptr, 100);
        } else if (FAILED(DwmFlush())) {
            Sleep(15);
        }
        if (seconds() - t0 < 0.0005 && ++rush_ > 8) Sleep(10), rush_ = 0;  // no display: do not spin
    }
    // Sleeps until an exact moment. Timers wake up to 0.5 ms late, so the last bit is spent waiting.
    void until(double when) {
        const double s = when - seconds() - 0.0006;
        LARGE_INTEGER due;
        due.QuadPart = -LONGLONG(s * 1e7);
        if (s > 0 && timer_ && SetWaitableTimer(timer_, &due, 0, nullptr, nullptr, FALSE)) WaitForSingleObject(timer_, 20);
        while (seconds() < when) YieldProcessor();
    }
    ~FrameClock() {
        if (timer_) CloseHandle(timer_);
    }

private:
    using Fn = DWORD(WINAPI*)(UINT, const HANDLE*, DWORD);
    Fn wait_ = nullptr;
    int rush_ = 0;
    HANDLE timer_ = CreateWaitableTimerExW(nullptr, nullptr, CREATE_WAITABLE_TIMER_HIGH_RESOLUTION, TIMER_ALL_ACCESS);
};

class Tracer {
public:
    explicit Tracer(const std::wstring& path) {
        if (!path.empty()) f_ = _wfsopen(path.c_str(), L"wb", _SH_DENYNO);
    }
    ~Tracer() {
        if (f_) fclose(f_);
    }
    void frame(double t, double cpu) { frames_++, cpu_ += cpu, worst_ = std::max(worst_, cpu), last_ = t; }
    void write(double t, const World& w, std::vector<Sky>& skies) {
        if (!f_ || t < next_) return;
        const double span = t - since_;
        fprintf(f_, "{\"t\":%.3f,\"fps\":%.1f,\"cpu_ms\":%.3f,\"worst_ms\":%.3f,\"level\":%d,\"time\":%.4f,\"wind\":%.1f,\"flakes\":%zu,\"bits\":%zu,\"slabs\":%zu,\"cursor\":[%.0f,%.0f],\"skies\":[",
                t, span > 0 ? frames_ / span : 0, frames_ ? cpu_ * 1000 / frames_ : 0, worst_ * 1000, w.level, w.time, w.wind, w.flakes.size(), w.bits.size(), w.slabs.size(), w.cur.x, w.cur.y);
        for (size_t i = 0; i < skies.size(); i++) fprintf(f_, "%s{\"hwnd\":%llu,\"fade\":%.2f,\"shown\":%d,\"fps\":%.1f}", i ? "," : "", (unsigned long long)(uintptr_t)skies[i].hwnd, skies[i].fade, skies[i].shown, span > 0 ? skies[i].frames / span : 0), skies[i].frames = 0;
        int rows = 0;
        for (int u : w.rowUse) rows += u > 0;
        fprintf(f_, "],\"rows\":%d,\"ledges\":[", rows);
        bool first = true;
        for (auto& L : w.ledges) {
            int open = 0;
            for (auto o : L->open) open += o;
            fprintf(f_, "%s{\"hwnd\":%llu,\"bar\":%d,\"x\":%.0f,\"y\":%.0f,\"w\":%.0f,\"z\":%d,\"can\":%d,\"away\":%d,\"vol\":%.0f,\"mean\":%.2f,\"peak\":%.2f,\"open\":%.2f,\"turns\":%d}",
                    first ? "" : ",", (unsigned long long)(uintptr_t)L->hwnd, L->bar, L->x, L->y, L->w, L->z, L->can, L->away, L->vol, L->vol / std::max(1.f, L->w), L->peak, double(open) / std::max(1, L->n), L->turns);
            first = false;
        }
        fprintf(f_, "]%s}\n", w.life->describe().c_str());
        fflush(f_);
        frames_ = 0, cpu_ = worst_ = 0, since_ = t, next_ = t + 0.1;
    }

private:
    FILE* f_ = nullptr;
    int frames_ = 0;
    double cpu_ = 0, worst_ = 0, since_ = 0, next_ = 0, last_ = 0;
};

void winter() {
    if (FAILED(CoInitializeEx(nullptr, COINIT_MULTITHREADED))) return;
    SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_ABOVE_NORMAL);
    {
        World w;
        w.level = g.level;
        w.hurry = opt.hurry;
        w.clockShift = opt.clockShift;
        w.age = opt.uptime;
        auto gfx = std::make_unique<Gfx>();
        buildAtlas(gfx->atlas, int(w.clock().wYear));
        w.atlas = &gfx->atlas;
        bool ok = gfx->create();
        std::vector<Sky> skies;
        FrameClock clock;
        Tracer trace(opt.trace);

        auto teardown = [&] {
            for (auto& s : skies) {
                HWND h = s.hwnd;
                Gfx::release(s);
                if (h) RemovePropW(h, L"NonRudeHWND"), DestroyWindow(h);
            }
            skies.clear();
            w.desk.overlays.clear();
        };
        auto rebuild = [&] {
            teardown();
            w.desk.readMonitors();
            for (auto& m : w.desk.mons) {
                Sky s;
                s.mon = m;
                s.hwnd = makeSky(m);
                if (s.hwnd && gfx->attach(s)) {
                    w.desk.overlays.push_back(s.hwnd);
                    skies.push_back(std::move(s));
                } else if (s.hwnd) {
                    HWND h = s.hwnd;
                    Gfx::release(s);
                    DestroyWindow(h);
                }
            }
            w.displaysChanged();
        };

        double last = seconds(), checked = 0, leaving = 0;
        double lastBeat = last, drawn = 0, period = 1 / 60.0, margin = 0.0024;
        bool late = false, onBattery = false;
        while (true) {
            MSG m;
            for (int k = 0; k < 64 && PeekMessageW(&m, nullptr, 0, 0, PM_REMOVE); k++) DispatchMessageW(&m);

            if (g.loseGpu.exchange(false)) gfx->pretendLost();
            if (!ok || gfx->lost()) {  // driver update, GPU reset: start the renderer over
                teardown();
                Atlas keep = std::move(gfx->atlas);
                gfx = std::make_unique<Gfx>();
                gfx->atlas = std::move(keep);
                w.atlas = &gfx->atlas;
                std::fill(std::begin(w.rowDirty), std::end(w.rowDirty), uint8_t(1));
                ok = gfx->create();
                if (!ok) {
                    if (g.quit) break;
                    Sleep(1000);
                    continue;
                }
                g.displays = true;
            }
            if (g.displays.exchange(false)) rebuild();

            clock.tick();
            const double beat = seconds();  // the compositor starts putting a frame together now
            int hz = 60;
            const Sky* front = nullptr;  // the fastest screen
            for (auto& s : skies) {
                hz = std::max(hz, s.mon.hz);
                if (s.shown && (!front || s.mon.hz > front->mon.hz)) front = &s;
            }
            if (!w.busy) {  // laptops change their refresh rate as they please: measure it
                const double gap = std::clamp(beat - lastBeat, 0.4 / hz, 4.0 / hz);
                period += (gap - period) * (gap < period ? 0.3 : 0.06);
            }
            lastBeat = beat;
            // Calm snow needs no more than ~72 pictures a second, and fewer when running on battery.
            if (!w.busy && beat - drawn < (onBattery ? 0.0155 : 0.0097)) continue;
            drawn = beat;

            w.lookAround(beat);
            // While a window is on the move, read its position just before the compositor does: that is
            // what keeps a drift glued to it. How late is safe? Watch whether the pictures make it in time.
            if (w.busy) {
                const bool missed = late || (front && !gfx->finished(*front));
                margin = missed ? std::min(margin + 0.0005, 0.7 * period) : std::max(margin - 0.00001, 0.0024);
                clock.until(beat + period - (opt.margin > 0 ? opt.margin : margin));
            }
            const double t = seconds();
            double sent = 0;

            const float dt = std::clamp(float(t - last), 0.f, 0.05f);
            last = t;
            if (w.level != g.level) w.setLevel(g.level);
            if (g.gust.exchange(false)) w.gustNow();
            if (g.quit) {
                if (leaving == 0) leaving = t;
                if (t - leaving > 0.45) break;
            }

            w.step(t, dt);

            bool any = false;
            for (auto& s : skies) {
                bool covered = false;
                for (auto& mm : w.desk.mons)
                    if (mm.id == s.mon.id) covered = mm.covered;
                const float want = covered || leaving > 0 ? 0.f : 1.f;
                s.fade += std::clamp(want - s.fade, -dt * 2.6f, dt * 1.6f);
                any |= s.fade > 0 || want > 0;
            }
            if (any && !gfx->upload(w)) continue;
            for (auto& s : skies) {
                if (s.fade <= 0) {
                    if (s.shown) ShowWindow(s.hwnd, SW_HIDE), s.shown = false;
                    continue;
                }
                if (t - s.last < 0.8 / s.mon.hz) continue;  // a slower screen next to a fast one
                if (!s.canDraw(2) && t - s.last < 0.1) continue;
                s.last = t;
                gfx->draw(s, w);
                if (&s == front) sent = seconds();
                s.frames++;
                if (!s.shown) {
                    ShowWindow(s.hwnd, SW_SHOWNOACTIVATE);
                    s.shown = true;
                }
            }
            // The taskbar rises above other topmost windows when it is used; stay in front of it.
            if (w.desk.barAboveUs) {
                w.desk.barAboveUs = false;
                for (auto& s : skies)
                    if (s.shown) SetWindowPos(s.hwnd, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOOWNERZORDER | SWP_NOSENDCHANGING);
            }
            if (t - checked > 3) {  // docking, resolution, scaling: a missed message is not the end
                checked = t;
                SYSTEM_POWER_STATUS ps{};
                onBattery = GetSystemPowerStatus(&ps) && ps.ACLineStatus == 0;
                Desk d;
                d.readMonitors();
                bool same = d.mons.size() == w.desk.mons.size();
                for (size_t i = 0; same && i < d.mons.size(); i++)
                    same = EqualRect(&d.mons[i].rc, &w.desk.mons[i].rc) && d.mons[i].id == w.desk.mons[i].id && d.mons[i].scale == w.desk.mons[i].scale;
                if (!same) g.displays = true;
                for (size_t i = 0; same && i < d.mons.size(); i++) w.desk.mons[i].work = d.mons[i].work;
            }
            const double took = seconds() - t;
            late = sent > beat + period - 0.0003;
            trace.frame(t, took);
            trace.write(t, w, skies);
            if (!any) Sleep(200);
        }
        teardown();
    }
    CoUninitialize();
}

// ------------------------------------------------------------------ tray

bool lightTaskbar() {
    DWORD v = 0, n = sizeof v;
    RegGetValueW(HKEY_CURRENT_USER, L"Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize", L"SystemUsesLightTheme", RRF_RT_REG_DWORD, nullptr, &v, &n);
    return v != 0;
}

void tray(DWORD action) {
    NOTIFYICONDATAW n{};
    n.cbSize = sizeof n;
    n.hWnd = g_tray;
    n.uID = 1;
    if (action != NIM_DELETE) {
        n.uFlags = NIF_ICON | NIF_MESSAGE | NIF_TIP | NIF_SHOWTIP;
        n.uCallbackMessage = WM_TRAY;
        HICON old = g_icon;
        g_icon = makeTrayIcon(GetSystemMetricsForDpi(SM_CXSMICON, GetDpiForSystem()), lightTaskbar());
        n.hIcon = g_icon;
        SYSTEMTIME st;
        GetLocalTime(&st);
        std::wstring tip = std::wstring(APP) + L" \u2014 snow " + std::to_wstring(g.level) + L" of " + std::to_wstring(World::LEVELS);
        if (st.wMonth == 12) {
            const int left = 32 - st.wDay;
            tip += L"\n" + std::to_wstring(left) + (left == 1 ? L" day" : L" days") + L" to New Year";
        }
        wcsncpy_s(n.szTip, tip.c_str(), _TRUNCATE);
        Shell_NotifyIconW(action, &n);
        if (old) DestroyIcon(old);
        if (action == NIM_ADD) {
            n.uVersion = NOTIFYICON_VERSION_4;
            Shell_NotifyIconW(NIM_SETVERSION, &n);
        }
    } else {
        Shell_NotifyIconW(NIM_DELETE, &n);
    }
}

void changeLevel(int by) {
    const int v = std::clamp(g.level + by, 1, World::LEVELS);
    if (v == g.level) return;
    g.level = v;
    saveLevel(v);
    tray(NIM_MODIFY);
}

void showMenu(HWND h, int x, int y) {
    HMENU m = CreatePopupMenu();
    AppendMenuW(m, MF_STRING | (g.level >= World::LEVELS ? MF_GRAYED : 0), CMD_MORE, L"More snow");
    AppendMenuW(m, MF_STRING | (g.level <= 1 ? MF_GRAYED : 0), CMD_LESS, L"Less snow");
    AppendMenuW(m, MF_SEPARATOR, 0, nullptr);
    AppendMenuW(m, MF_STRING, CMD_EXIT, L"Exit");
    // A tray menu only closes on an outside click if its owner is in front. Borrow the focus
    // for exactly as long as the menu is open, then hand it back to whoever had it.
    HWND back = g_lastFg;
    SetForegroundWindow(h);
    const int cmd = TrackPopupMenuEx(m, TPM_RETURNCMD | TPM_NONOTIFY | TPM_RIGHTBUTTON | TPM_BOTTOMALIGN | GetSystemMetrics(SM_MENUDROPALIGNMENT), x, y, h, nullptr);
    PostMessageW(h, WM_NULL, 0, 0);
    DestroyMenu(m);
    if (GetForegroundWindow() == h && back && IsWindow(back) && !IsIconic(back)) SetForegroundWindow(back);
    if (cmd == CMD_MORE) changeLevel(+1);
    if (cmd == CMD_LESS) changeLevel(-1);
    if (cmd == CMD_EXIT) DestroyWindow(h);
}

LRESULT CALLBACK trayProc(HWND h, UINT m, WPARAM w, LPARAM l) {
    if (m == g_taskbarCreated && m) {  // Explorer restarted
        tray(NIM_ADD);
        return 0;
    }
    switch (m) {
        case WM_TRAY: {
            static bool open = false;
            const UINT ev = LOWORD(l);
            if (!open && (ev == WM_CONTEXTMENU || ev == NIN_SELECT || ev == NIN_KEYSELECT)) {
                open = true;
                showMenu(h, short(LOWORD(w)), short(HIWORD(w)));
                open = false;
            }
            return 0;
        }
        case WM_HELLO: g.gust = true; return 0;
        case WM_LOSE_GPU: g.loseGpu = true; return 0;
        case WM_TIMER: tray(NIM_MODIFY); return 0;
        case WM_SETTINGCHANGE:
            if (l && !wcscmp(reinterpret_cast<const wchar_t*>(l), L"ImmersiveColorSet")) tray(NIM_MODIFY);
            break;
        case WM_CLOSE: DestroyWindow(h); return 0;
        case WM_QUERYENDSESSION: return TRUE;
        case WM_DESTROY: PostQuitMessage(0); return 0;
    }
    return DefWindowProcW(h, m, w, l);
}

void CALLBACK onWinEvent(HWINEVENTHOOK, DWORD ev, HWND h, LONG obj, LONG child, DWORD, DWORD) {
    if (ev == EVENT_SYSTEM_FOREGROUND) {
        wchar_t c[64] = L"";
        GetClassNameW(h, c, 64);
        const bool shell = !wcscmp(c, L"Shell_TrayWnd") || !wcscmp(c, L"Shell_SecondaryTrayWnd") || !wcscmp(c, L"NotifyIconOverflowWindow") ||
                           !wcscmp(c, L"TopLevelWindowForOverflowXamlIsland") || !wcscmp(c, L"XamlExplorerHostIslandWindow");
        if (!shell && h != g_tray) g_lastFg = h;
        g_deskDirty = true;
        return;
    }
    if (obj != OBJID_WINDOW || child != CHILDID_SELF) return;
    if (ev == EVENT_OBJECT_DESTROY || GetAncestor(h, GA_PARENT) == GetDesktopWindow()) g_deskDirty = true;
}

void allowDarkMenu() {  // the tray menu follows the Windows theme
    if (HMODULE m = LoadLibraryExW(L"uxtheme.dll", nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32)) {
        using Fn = int(WINAPI*)(int);
        if (auto f = reinterpret_cast<Fn>(GetProcAddress(m, MAKEINTRESOURCEA(135)))) f(1);
    }
}

void readOptions() {
    int n = 0;
    LPWSTR* a = CommandLineToArgvW(GetCommandLineW(), &n);
    for (int i = 1; a && i < n; i++) {
        const std::wstring s = a[i], v = i + 1 < n ? a[i + 1] : L"";
        if (s == L"--quit") opt.quit = true;
        else if (s == L"--trace") opt.trace = v, i++;
        else if (s == L"--level") opt.level = _wtoi(v.c_str()), i++;
        else if (s == L"--margin") opt.margin = _wtof(v.c_str()) / 1000, i++;
        else if (s == L"--uptime") opt.uptime = _wtof(v.c_str()), i++;
        else if (s == L"--away") g_life.awayAfter = float(_wtof(v.c_str())), i++;
        else if (s == L"--bird") g_life.birdAfter = float(_wtof(v.c_str())), i++;
        else if (s == L"--cap") g_life.capAfter = float(_wtof(v.c_str())), i++;
        else if (s == L"--scale") g_testScale = std::clamp(float(_wtof(v.c_str())), 0.5f, 4.f), i++;
        else if (s == L"--atlas") opt.atlas = v, i++;
        else if (s == L"--hurry") opt.hurry = std::clamp(float(_wtof(v.c_str())), 0.1f, 50.f), i++;
        else if (s == L"--date") {  // 2026-12-31T23:59:30 - pretend it is that moment, to preview special days
            SYSTEMTIME st{}, utc;
            int y = 0, mo = 0, d = 0, h = 12, mi = 0, se = 0;
            if (swscanf_s(v.c_str(), L"%d-%d-%dT%d:%d:%d", &y, &mo, &d, &h, &mi, &se) >= 3) {
                st.wYear = WORD(y), st.wMonth = WORD(mo), st.wDay = WORD(d), st.wHour = WORD(h), st.wMinute = WORD(mi), st.wSecond = WORD(se);
                FILETIME ft, nowFt;
                if (TzSpecificLocalTimeToSystemTime(nullptr, &st, &utc) && SystemTimeToFileTime(&utc, &ft)) {
                    GetSystemTimeAsFileTime(&nowFt);
                    auto q = [](FILETIME f) { return int64_t(uint64_t(f.dwHighDateTime) << 32 | f.dwLowDateTime); };
                    opt.clockShift = q(ft) - q(nowFt);
                }
            }
            i++;
        }
    }
    if (a) LocalFree(a);
}

}  // namespace

// Writes the painted atlas to a .bmp, to look at the artwork without running the snow.
static int dumpAtlas(const std::wstring& path) {
    if (FAILED(CoInitializeEx(nullptr, COINIT_MULTITHREADED))) return 1;
    SYSTEMTIME st;
    GetLocalTime(&st);
    Atlas a;
    buildAtlas(a, st.wYear + opt.level);
    FILE* f = nullptr;
    if (_wfopen_s(&f, path.c_str(), L"wb") || !f) return 1;
    const DWORD bytes = DWORD(a.px.size() * 4);
    BITMAPFILEHEADER fh{0x4D42, DWORD(sizeof fh + sizeof(BITMAPINFOHEADER) + bytes), 0, 0, DWORD(sizeof fh + sizeof(BITMAPINFOHEADER))};
    BITMAPINFOHEADER ih{sizeof ih, a.w, -a.h, 1, 32, BI_RGB, bytes, 0, 0, 0, 0};
    fwrite(&fh, sizeof fh, 1, f), fwrite(&ih, sizeof ih, 1, f), fwrite(a.px.data(), 1, bytes, f);
    fclose(f);
    return 0;
}

int WINAPI wWinMain(HINSTANCE inst, HINSTANCE, LPWSTR, int) {
    readOptions();
    if (!opt.atlas.empty()) return dumpAtlas(opt.atlas);
    if (opt.quit) {
        if (HWND h = FindWindowW(TRAY_CLASS, nullptr)) PostMessageW(h, WM_CLOSE, 0, 0);
        return 0;
    }
    HANDLE once = CreateMutexW(nullptr, TRUE, L"Local\\SnowdriftIsFalling");
    if (GetLastError() == ERROR_ALREADY_EXISTS) {  // already snowing: answer with a gust of wind
        if (HWND h = FindWindowW(TRAY_CLASS, nullptr)) PostMessageW(h, WM_HELLO, 0, 0);
        return 0;
    }
    allowDarkMenu();
    g.level = opt.level ? std::clamp(opt.level, 1, World::LEVELS) : loadLevel();

    WNDCLASSEXW wc{};
    wc.cbSize = sizeof wc;
    wc.hInstance = inst;
    wc.lpfnWndProc = trayProc;
    wc.lpszClassName = TRAY_CLASS;
    wc.hIcon = LoadIconW(inst, MAKEINTRESOURCEW(1));
    RegisterClassExW(&wc);
    wc.lpfnWndProc = skyProc;
    wc.lpszClassName = SKY_CLASS;
    RegisterClassExW(&wc);

    g_lastFg = GetForegroundWindow();
    g_taskbarCreated = RegisterWindowMessageW(L"TaskbarCreated");
    g_tray = CreateWindowExW(WS_EX_TOOLWINDOW, TRAY_CLASS, APP, WS_POPUP, 0, 0, 0, 0, nullptr, nullptr, inst, nullptr);
    if (!g_tray) return 1;
    ChangeWindowMessageFilterEx(g_tray, g_taskbarCreated, MSGFLT_ALLOW, nullptr);
    tray(NIM_ADD);
    SetTimer(g_tray, 1, 10 * 60 * 1000, nullptr);

    const DWORD how = WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS;
    HWINEVENTHOOK hooks[] = {
        SetWinEventHook(EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_FOREGROUND, nullptr, onWinEvent, 0, 0, how),
        SetWinEventHook(EVENT_SYSTEM_MINIMIZESTART, EVENT_SYSTEM_MINIMIZEEND, nullptr, onWinEvent, 0, 0, how),
        SetWinEventHook(EVENT_OBJECT_DESTROY, EVENT_OBJECT_REORDER, nullptr, onWinEvent, 0, 0, how),
        SetWinEventHook(EVENT_OBJECT_CLOAKED, EVENT_OBJECT_UNCLOAKED, nullptr, onWinEvent, 0, 0, how),
    };

    std::thread snow(winter);
    MSG m;
    while (GetMessageW(&m, nullptr, 0, 0) > 0) {
        TranslateMessage(&m);
        DispatchMessageW(&m);
    }
    for (auto k : hooks)
        if (k) UnhookWinEvent(k);
    tray(NIM_DELETE);
    g.quit = true;
    snow.join();
    if (g_icon) DestroyIcon(g_icon);
    if (once) CloseHandle(once);
    return 0;
}
