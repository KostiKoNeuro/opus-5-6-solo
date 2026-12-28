// The winter itself: snow in the air, snow on the ledges, snow on its way down.
#pragma once
#include <memory>

#include "art.h"
#include "desk.h"
#include "gpu.h"
#include "util.h"

class Life;

// One axis of a window's movement, watched for quick there-and-back swings.
struct Swing {
    float start = 0, ext = 0;
    int dir = 0;
    double t = 0;
};

// The top edge of a window, or of a taskbar, with the snow that lies on it.
struct Ledge {
    HWND hwnd = nullptr;
    uint32_t id = 0;
    bool bar = false;
    bool loose = false;       // snow has just been dumped here and is still spreading
    int z = 0;                // index in the front-to-back window list
    int row = -1;             // height profile
    float* h = nullptr;       // px of snow per cell
    float x = 0, y = 0, w = 0, py = 0;
    float room = 0;           // free sky above the edge
    float s = 1, cell = 2;
    int n = 0;
    float radius = 0, seed = 0;
    bool can = false;         // there is room for snow
    bool away = false;        // on another virtual desktop
    bool seen = false;
    std::vector<float> prof, pend;
    std::vector<uint8_t> open;  // sky above this cell is not hidden by another window
    float vx = 0, vy = 0;
    Swing sx, sy;
    int turns = 0;
    double lastTurn = -10, born = 0;
    float vol = 0, peak = 0;
};

struct Flake {
    float x, y, size, fall, phase, freq, amp, rot, vrot, ox, oy, in, alpha;
    uint8_t layer, spr, mon;
    bool dying;
    bool near_;  // falls in front of the windows, all the way down to the taskbar
};

enum BitKind : uint8_t { CLOD, DUST, PUFF, MOTE, REST, SPARK };

struct Bit {
    float x, y, vx, vy, size, rot, vrot, vol, age, life, z;
    float r, g, b;
    uint32_t skip;  // the ledge it was shaken off: it must not land there again
    uint8_t kind, spr;
};

// A piece of a drift that keeps its outline while it falls and crumbles.
struct Slab {
    int row, n;
    float cell, x0, x1;   // the part of the profile this piece owns
    float ox, oy, rot, vrot, vx, vy;
    float age, delay, erode, z, s, seed, peak;
    uint32_t skip;
};

struct Light {
    float x, y, radius, power, r, g, b;
};

class World {
public:
    static constexpr int LEVELS = 7;

    World();
    ~World();
    void lookAround(double t);  // the slow part of watching the desktop: which windows are there, in what order
    void step(double t, float dt);
    void displaysChanged();
    void setLevel(int lv);
    void gustNow();

    // wall clock, shiftable from the command line to preview special days
    SYSTEMTIME clock() const;
    int64_t clockShift = 0;  // 100 ns units

    // --- things the inhabitants need too
    Ledge* findLedge(HWND h);
    Bit& emit(BitKind k, float x, float y, float vx, float vy, float size, float life, float z);
    void deposit(Ledge& L, float lx, float vol, float half);
    bool landOn(float x, float py, float y, Ledge*& hit, int& cell, uint32_t skip = 0, bool barsOnly = false);
    void puff(float x, float y, float k, float z);
    bool swept(V2 centre, float rx, float ry) const;  // did the pointer pass through this box since the last frame?
    float zDepth(float z) const { return (z + 1.f) / (float(desk.wins.size()) + 2.f); }
    void sprite(std::vector<GpuSprite>& to, int spr, float x, float y, float w, float rot,
                float alpha, float depth, float shadow = 0, float add = 0, bool flip = false);

    Desk desk;
    int level = 3;
    float hurry = 1;  // speeds up piling, for tests
    Rng rng;
    double now = 0;
    double age = 0;  // how long it has been snowing, s
    float time = 0;
    float wind = 0;
    float tint[3] = {1, 1, 1};
    V2 cur, curPrev, curV;
    bool curKnown = false;
    double curMoved = 0;

    std::vector<std::unique_ptr<Ledge>> ledges;
    std::vector<Flake> flakes;
    std::vector<Bit> bits;
    std::vector<Slab> slabs;
    std::unique_ptr<Life> life;

    std::vector<float> heights;  // ROWS * ROWLEN
    uint8_t rowDirty[ROWS] = {};
    int rowUse[ROWS] = {};

    // --- what to draw this frame
    std::vector<GpuSprite> far_, back, front;
    std::vector<GpuStrip> strips;
    std::vector<GpuOcc> occ, corners;
    std::vector<Light> lights;
    bool busy = false;  // something is being dragged: draw at the full refresh rate

    const Atlas* atlas = nullptr;

private:
    void blow(float dt);
    void daylight();
    void syncWindows(float dt);
    void restack();
    void placeLedge(Ledge& L, const Win& w, int z, float dt, bool fresh);
    void shapeLedge(Ledge& L);
    void resizeLedge(Ledge& L, float nx, float nw);
    void openSky(Ledge& L);
    void swing(Ledge& L, Swing& w, float p, bool horizontal);
    void shake(Ledge& L, float vx, float vy);
    void collapse(Ledge& L);
    void shed(Ledge& L, float frac, float vx, float vy);
    void crumble(const float* g, float cell, int n, float x0, float x1, float ox, float oy,
                 float rot, float vx, float vy, float spread, float z, float s, float keep, uint32_t skip);
    void removeLedge(size_t i);
    void settle(Ledge& L, float dt);
    void readCursor(float dt);
    void plough(V2 a, V2 b, float dt);
    void populate(float dt);
    void spawn(Flake& f, bool anywhere);
    void moveFlakes(float dt);
    void moveBits(float dt);
    void moveSlabs(float dt);
    void buildScene();
    int allocRow();
    void freeRow(int r);
    float* rowPtr(int r) { return &heights[size_t(r) * ROWLEN]; }

    double lastScan_ = -1, lastMon_ = 0;
    double nextGust_ = 0, gustAt_ = -100;
    float gustPower_ = 0, gustLen_ = 5;
    float trail_ = 0;
    uint32_t nextId_ = 1;
    std::vector<Ledge*> land_;
    std::vector<HWND> order_;  // the window list of the previous frame
    std::vector<std::vector<int>> pop_;
    ComPtr<IUnknown> vdm_;
};
