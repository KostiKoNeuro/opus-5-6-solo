// What is on the desktop right now: monitors and top-level windows, front to back.
#pragma once
#include "util.h"

extern float g_testScale;  // pretend the screens are scaled, to check high-DPI looks

struct Monitor {
    HMONITOR id = nullptr;
    RECT rc{}, work{};
    float scale = 1;  // dpi / 96
    int hz = 60;
    bool primary = false;
    bool covered = false;  // a full-screen film / game / slide show owns this screen
};

struct Win {
    HWND h = nullptr;
    RECT rc{};           // the frame you actually see (no invisible resize borders)
    bool bar = false;    // a taskbar
    bool holds = false;  // snow can lie on its top edge
    bool solid = false;  // hides whatever is behind it
    float radius = 0;    // rounded corner, px
};

extern std::atomic<bool> g_deskDirty;  // set by window events: rescan now, not on the next tick

struct Desk {
    std::vector<Monitor> mons;
    std::vector<Win> wins;           // front to back
    std::vector<HWND> overlays;      // our own windows, one per monitor
    bool barAboveUs = false;         // a taskbar climbed over the snow

    void readMonitors();
    void scan();     // full enumeration
    void refresh();  // cheap per-frame update of positions; drops windows that went away
    const Monitor* monitorAt(float x, float y) const;
    float scaleFor(const RECT& r) const;
    void findFullscreen();
};

bool visibleFrame(HWND h, RECT& rc);
bool isCloaked(HWND h);
