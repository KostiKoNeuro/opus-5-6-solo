#include "desk.h"

#include <dwmapi.h>
#include <shellscalingapi.h>

std::atomic<bool> g_deskDirty{true};
float g_testScale = 1;

namespace {

bool isOneOf(const wchar_t* cls, std::initializer_list<const wchar_t*> list) {
    for (auto s : list)
        if (!wcscmp(cls, s)) return true;
    return false;
}

struct ScanState {
    Desk* desk;
    DWORD pid;
    int overlaysSeen = 0;
};

// Is this window something snow could care about? Fills `w` when it is.
bool classify(HWND h, DWORD ourPid, Desk& d, Win& w) {
    if (!IsWindowVisible(h) || IsIconic(h)) return false;
    DWORD pid = 0;
    GetWindowThreadProcessId(h, &pid);
    if (pid == ourPid) return false;

    wchar_t cls[96] = L"";
    GetClassNameW(h, cls, 96);
    w.h = h;
    w.bar = isOneOf(cls, {L"Shell_TrayWnd", L"Shell_SecondaryTrayWnd"});
    if (w.bar) {
        if (!GetWindowRect(h, &w.rc)) return false;
        // Only a horizontal taskbar has a ledge worth snowing on.
        w.holds = (w.rc.right - w.rc.left) > (w.rc.bottom - w.rc.top) * 3;
        w.solid = true;
        return true;
    }
    if (isOneOf(cls, {L"Progman", L"WorkerW", L"#32768", L"tooltips_class32", L"SysShadow",
                      L"Windows.UI.Core.CoreWindow", L"Xaml_WindowedPopupClass",
                      L"XamlExplorerHostIslandWindow", L"TopLevelWindowForOverflowXamlIsland",
                      L"MultitaskingViewFrame", L"ForegroundStaging", L"TaskListThumbnailWnd",
                      L"NotifyIconOverflowWindow", L"EdgeUiInputTopWndClass"}))
        return false;

    const LONG st = GetWindowLongW(h, GWL_STYLE), ex = GetWindowLongW(h, GWL_EXSTYLE);
    if (ex & WS_EX_TRANSPARENT) return false;  // click-through overlays are not furniture
    if (isCloaked(h)) return false;
    if (!visibleFrame(h, w.rc)) return false;
    const int W = w.rc.right - w.rc.left, H = w.rc.bottom - w.rc.top;
    if (W < 24 || H < 24) return false;

    const bool caption = (st & WS_CAPTION) == WS_CAPTION;
    bool seeThrough = false;
    if (ex & WS_EX_LAYERED) {
        COLORREF key;
        BYTE alpha = 255;
        DWORD flags = 0;
        if (GetLayeredWindowAttributes(h, &key, &alpha, &flags)) {
            if ((flags & LWA_ALPHA) && alpha < 40) return false;
            seeThrough = (flags & LWA_COLORKEY) != 0;
        } else {
            seeThrough = !caption;  // per-pixel alpha: its real outline is unknown
        }
    }
    bool frameless = false;
    if (!caption) {
        // Frameless app windows count too; pop-ups, palettes and widgets do not.
        const bool tool = (ex & (WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE)) != 0;
        frameless = (ex & WS_EX_APPWINDOW) ||
                    (!tool && !GetWindow(h, GW_OWNER) && GetWindowTextLengthW(h) > 0);
        // Games and slide shows come in odd styles: whatever is in front and fills a screen counts.
        if (!frameless && h == GetForegroundWindow())
            for (auto& m : d.mons) frameless |= w.rc.left <= m.rc.left && w.rc.top <= m.rc.top && w.rc.right >= m.rc.right && w.rc.bottom >= m.rc.bottom;
    }
    w.solid = !seeThrough && (caption || frameless);
    const float s = d.scaleFor(w.rc);
    w.holds = w.solid && W >= 130 * s && H >= 46 * s;
    // Windows 11 rounds the corners of normal windows, and squares maximised ones.
    w.radius = (!IsZoomed(h) && (caption || (st & WS_THICKFRAME))) ? 8 * s : 0;
    return w.solid || w.holds;
}

BOOL CALLBACK onWindow(HWND h, LPARAM lp) {
    auto& st = *reinterpret_cast<ScanState*>(lp);
    Desk& d = *st.desk;
    for (HWND o : d.overlays)
        if (o == h) {
            st.overlaysSeen++;
            return TRUE;
        }
    Win w;
    if (classify(h, st.pid, d, w)) {
        if (w.bar && st.overlaysSeen < int(d.overlays.size())) d.barAboveUs = true;
        d.wins.push_back(w);
    }
    return TRUE;
}

BOOL CALLBACK onMonitor(HMONITOR m, HDC, LPRECT, LPARAM lp) {
    auto& out = *reinterpret_cast<std::vector<Monitor>*>(lp);
    MONITORINFOEXW mi{};
    mi.cbSize = sizeof mi;
    if (!GetMonitorInfoW(m, &mi)) return TRUE;
    Monitor o;
    o.id = m;
    o.rc = mi.rcMonitor;
    o.work = mi.rcWork;
    o.primary = (mi.dwFlags & MONITORINFOF_PRIMARY) != 0;
    UINT dx = 96, dy = 96;
    GetDpiForMonitor(m, MDT_EFFECTIVE_DPI, &dx, &dy);
    o.scale = float(dx) / 96.f * g_testScale;
    DEVMODEW dm{};
    dm.dmSize = sizeof dm;
    if (EnumDisplaySettingsW(mi.szDevice, ENUM_CURRENT_SETTINGS, &dm) && dm.dmDisplayFrequency > 1)
        o.hz = int(dm.dmDisplayFrequency);
    out.push_back(o);
    return TRUE;
}

}  // namespace

bool isCloaked(HWND h) {
    DWORD c = 0;
    return SUCCEEDED(DwmGetWindowAttribute(h, DWMWA_CLOAKED, &c, sizeof c)) && c != 0;
}

bool visibleFrame(HWND h, RECT& rc) {
    if (SUCCEEDED(DwmGetWindowAttribute(h, DWMWA_EXTENDED_FRAME_BOUNDS, &rc, sizeof rc)) &&
        rc.right > rc.left)
        return true;
    return GetWindowRect(h, &rc) != 0;
}

void Desk::readMonitors() {
    std::vector<Monitor> m;
    EnumDisplayMonitors(nullptr, nullptr, onMonitor, LPARAM(&m));
    std::stable_sort(m.begin(), m.end(),
                     [](const Monitor& a, const Monitor& b) { return a.primary > b.primary; });
    mons.swap(m);
}

const Monitor* Desk::monitorAt(float x, float y) const {
    for (auto& m : mons)
        if (x >= m.rc.left && x < m.rc.right && y >= m.rc.top && y < m.rc.bottom) return &m;
    return nullptr;
}

float Desk::scaleFor(const RECT& r) const {
    const Monitor* best = nullptr;
    LONG most = 0;
    for (auto& m : mons) {
        LONG w = std::min(r.right, m.rc.right) - std::max(r.left, m.rc.left);
        LONG h = std::min(r.bottom, m.rc.bottom) - std::max(r.top, m.rc.top);
        if (w > 0 && h > 0 && w * h > most) most = w * h, best = &m;
    }
    return best ? best->scale : mons.empty() ? 1.f : mons[0].scale;
}

void Desk::scan() {
    g_deskDirty = false;
    wins.clear();
    barAboveUs = false;
    ScanState st{this, GetCurrentProcessId()};
    EnumWindows(onWindow, LPARAM(&st));
    findFullscreen();
}

void Desk::refresh() {
    size_t k = 0;
    for (size_t i = 0; i < wins.size(); i++) {
        Win& w = wins[i];
        if (!IsWindowVisible(w.h) || IsIconic(w.h) || (!w.bar && isCloaked(w.h))) {
            g_deskDirty = true;  // order and occlusion changed too
            continue;
        }
        if (w.bar)
            GetWindowRect(w.h, &w.rc);
        else
            visibleFrame(w.h, w.rc);
        if (k != i) wins[k] = w;
        k++;
    }
    wins.resize(k);
}

// A film, a game or a slide show: the front-most window of a monitor that covers all of it,
// taskbar included. Snow politely stays away from that screen.
void Desk::findFullscreen() {
    for (auto& m : mons) {
        m.covered = false;
        const bool barReserved = !EqualRect(&m.rc, &m.work);
        for (auto& w : wins) {
            RECT x;
            if (w.bar || !IntersectRect(&x, &w.rc, &m.rc)) continue;
            const LONG area = (x.right - x.left) * (x.bottom - x.top);
            const LONG full = (m.rc.right - m.rc.left) * (m.rc.bottom - m.rc.top);
            if (area < full / 5) continue;  // a small window in front does not change the answer
            if (EqualRect(&x, &m.rc)) {
                const LONG st = GetWindowLongW(w.h, GWL_STYLE);
                const bool plainMaximised = IsZoomed(w.h) && (st & WS_CAPTION) == WS_CAPTION;
                m.covered = barReserved || !plainMaximised;
            }
            break;
        }
    }
}
