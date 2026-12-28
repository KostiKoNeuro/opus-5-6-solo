#include "world.h"

#include <dwmapi.h>
#include <shobjidl.h>

#include "life.h"

namespace {
// How much snow each menu step means.
const float FLOW[World::LEVELS + 1] = {0, 0.25f, 0.55f, 1.0f, 1.7f, 2.8f, 4.3f, 6.2f};
const float DEEP[World::LEVELS + 1] = {0, 0.55f, 0.78f, 1.0f, 1.22f, 1.5f, 1.8f, 2.1f};
const float BASE_COUNT[3] = {260, 330, 7};  // flakes per full-HD screen: far, middle, near
constexpr float GRAVITY = 1700;
constexpr size_t MAX_BITS = 8000;
}  // namespace

World::World() {
    heights.assign(size_t(ROWS) * ROWLEN, 0.f);
    rng.s = uint32_t(GetTickCount()) | 1u;
    bits.reserve(MAX_BITS);
    life = std::make_unique<Life>(*this);
    ComPtr<IVirtualDesktopManager> v;
    if (SUCCEEDED(CoCreateInstance(__uuidof(VirtualDesktopManager), nullptr, CLSCTX_ALL, IID_PPV_ARGS(&v))))
        v.As(&vdm_);
}
World::~World() = default;

SYSTEMTIME World::clock() const {
    FILETIME ft;
    GetSystemTimeAsFileTime(&ft);
    ULARGE_INTEGER u;
    u.LowPart = ft.dwLowDateTime;
    u.HighPart = ft.dwHighDateTime;
    u.QuadPart = uint64_t(int64_t(u.QuadPart) + clockShift);
    ft.dwLowDateTime = u.LowPart;
    ft.dwHighDateTime = u.HighPart;
    SYSTEMTIME utc, loc;
    FileTimeToSystemTime(&ft, &utc);
    SystemTimeToTzSpecificLocalTime(nullptr, &utc, &loc);
    return loc;
}

// ------------------------------------------------------------------ rows

int World::allocRow() {
    for (int i = 0; i < ROWS; i++)
        if (rowUse[i] == 0) {
            rowUse[i] = 1;
            rowDirty[i] = 1;
            std::fill_n(rowPtr(i), ROWLEN, 0.f);
            return i;
        }
    return -1;
}
void World::freeRow(int r) {
    if (r >= 0 && rowUse[r] > 0) rowUse[r]--;
}

// ------------------------------------------------------------------ main step

void World::step(double t, float dt) {
    now = t;
    age += dt;
    time = float(std::fmod(age, 8192.0));  // a float cannot count milliseconds for a whole December
    busy = false;
    if (now - lastMon_ > 2) {
        lastMon_ = now;
        daylight();
    }
    blow(dt);
    syncWindows(dt);
    readCursor(dt);
    for (auto& L : ledges)
        if (L->can && !L->away) settle(*L, dt);
    populate(dt);
    moveFlakes(dt);
    moveSlabs(dt);
    moveBits(dt);
    lights.clear();
    far_.clear();
    back.clear();
    front.clear();
    life->step(dt);
    buildScene();
}

void World::displaysChanged() {
    pop_.clear();
    flakes.clear();
    g_deskDirty = true;
}

void World::setLevel(int lv) {
    lv = std::clamp(lv, 1, LEVELS);
    if (lv > level) gustNow();  // an instant, visible answer to "more snow"
    level = lv;
}

void World::gustNow() {
    gustAt_ = now;
    gustLen_ = 3.2f;
    gustPower_ = (rng.chance(0.5f) ? 1.f : -1.f) * rng.f(110, 160);
    nextGust_ = now + rng.f(45, 100);
}

// A slow breeze, and every minute or so a gust that lifts powder off the crests.
void World::blow(float) {
    if (nextGust_ == 0) nextGust_ = now + rng.f(25, 45);
    if (now > nextGust_) {
        gustNow();
        gustLen_ = rng.f(4, 7);
        gustPower_ *= 0.9f + 0.12f * float(level);
    }
    float calm = (noise1(time * 0.06f, 5) - 0.5f) * 2 * (15 + 5 * FLOW[level]);
    float p = float(now - gustAt_) / gustLen_, g = 0;
    if (p >= 0 && p < 1) {
        g = std::sin(p * PI);
        g = g * g * gustPower_ * (0.8f + 0.4f * noise1(time * 1.7f, 9));
    }
    wind = calm + g;
}

// Snow takes the colour of the hour: neutral at noon, lilac at dusk, dim blue at night.
void World::daylight() {
    SYSTEMTIME st = clock();
    float hr = float(st.wHour) + float(st.wMinute) / 60.f;
    float day = sstep(7, 9.5f, hr) * (1 - sstep(15.5f, 18.5f, hr));
    float dusk = std::exp(-std::pow((hr - 17.0f) / 1.3f, 2.f)) + std::exp(-std::pow((hr - 8.0f) / 0.9f, 2.f));
    const float D[3] = {1.0f, 1.0f, 1.0f}, N[3] = {0.86f, 0.905f, 0.985f}, K[3] = {1.0f, 0.93f, 0.97f};
    for (int i = 0; i < 3; i++) tint[i] = mix(mix(N[i], D[i], day), K[i], clamp01(dusk) * 0.7f);
}

// ------------------------------------------------------------------ windows -> ledges

Ledge* World::findLedge(HWND h) {
    for (auto& L : ledges)
        if (L->hwnd == h) return L.get();
    return nullptr;
}

// Snow remembers how deep it is as "just in front of window number z". When windows open, close
// or change places the numbers shift, and everything on its way down has to follow.
void World::restack() {
    const auto& wins = desk.wins;
    const int was = int(order_.size()), is = int(wins.size());
    bool same = was == is;
    for (int i = 0; same && i < is; i++) same = order_[size_t(i)] == wins[size_t(i)].h;
    if (same) return;
    std::vector<int> to(size_t(was) + 1, is);
    for (int i = was; i-- > 0;) {
        to[size_t(i)] = to[size_t(i) + 1];  // gone: its snow is now in front of whatever was behind it
        for (int k = 0; k < is; k++)
            if (wins[size_t(k)].h == order_[size_t(i)]) to[size_t(i)] = k;
    }
    auto moved = [&](float z) { return float(to[size_t(std::clamp(int(std::ceil(z)), 0, was))]) - 0.5f; };
    for (Bit& b : bits)
        if (b.z != 0) b.z = moved(b.z);  // 0 = in front of everything
    for (Slab& p : slabs) p.z = moved(p.z);
    for (auto& L : ledges) L->z = to[size_t(std::clamp(L->z, 0, was))];
    order_.resize(size_t(is));
    for (int i = 0; i < is; i++) order_[size_t(i)] = wins[size_t(i)].h;
}

void World::lookAround(double t) {
    if (!g_deskDirty && t - lastScan_ < 0.12) return;
    lastScan_ = t;
    desk.scan();
}

void World::syncWindows(float dt) {
    desk.refresh();
    restack();

    for (auto& L : ledges) L->seen = false;
    for (int i = 0; i < int(desk.wins.size()); i++) {
        const Win& w = desk.wins[size_t(i)];
        if (!w.holds) continue;
        Ledge* L = findLedge(w.h);
        const bool fresh = !L;
        if (fresh) {
            int row = allocRow();
            if (row < 0) continue;
            ledges.push_back(std::make_unique<Ledge>());
            L = ledges.back().get();
            L->hwnd = w.h;
            L->id = nextId_++;
            L->bar = w.bar;
            L->row = row;
            L->h = rowPtr(row);
            L->seed = rng.f();
            L->born = now;
        }
        L->seen = true;
        L->away = false;
        placeLedge(*L, w, i, dt, fresh);
    }

    // Whatever is gone lets go of its snow - unless it only moved to another virtual desktop.
    for (size_t i = ledges.size(); i-- > 0;) {
        Ledge& L = *ledges[i];
        if (L.seen) continue;
        if (IsWindow(L.hwnd) && IsWindowVisible(L.hwnd) && !IsIconic(L.hwnd) && isCloaked(L.hwnd)) {
            BOOL here = TRUE;
            ComPtr<IVirtualDesktopManager> v;
            if (vdm_ && SUCCEEDED(vdm_.As(&v))) v->IsWindowOnCurrentVirtualDesktop(L.hwnd, &here);
            if (!here) {
                L.away = true;
                continue;
            }
        }
        if (!L.away) collapse(L);  // closed on another virtual desktop: nobody here sees it fall
        removeLedge(i);
    }

    land_.clear();
    for (auto& L : ledges)
        if (L->can && !L->away) {
            openSky(*L);
            land_.push_back(L.get());
        }
}

void World::removeLedge(size_t i) {
    freeRow(ledges[i]->row);
    ledges.erase(ledges.begin() + ptrdiff_t(i));
}

// The natural shape a drift grows towards: dunes, tapered at the ends of the window.
void World::shapeLedge(Ledge& L) {
    L.prof.assign(size_t(L.n), 1.f);
    L.pend.resize(size_t(L.n), 0.f);
    L.open.assign(size_t(L.n), 1);
    const uint32_t sd = uint32_t(L.seed * 65521.f);
    for (int i = 0; i < L.n; i++) {
        float x = (float(i) + 0.5f) * L.cell / L.s;
        float dune = 0.60f * noise1(x / 210.f, sd) + 0.28f * noise1(x / 83.f + 9, sd) + 0.12f * noise1(x / 31.f + 4, sd);
        float p = 0.46f + 0.84f * dune;
        if (!L.bar) {
            float e = std::min(x, L.w / L.s - x);
            p *= 0.22f + 0.78f * sstep(0, 34, e);
        }
        L.prof[size_t(i)] = p;
    }
}

void World::resizeLedge(Ledge& L, float nx, float nw) {
    // Snow stays where it is on the screen; only the edge that moved gains or loses cells.
    const float shift = std::fabs(nx - L.x) > 0.5f && std::fabs((nx + nw) - (L.x + L.w)) < 1.5f ? nx - L.x : 0.f;
    std::vector<float> old(L.h, L.h + L.n);
    const float oldCell = L.cell;
    const int oldN = L.n;
    L.w = nw;
    L.cell = std::max(2.f * L.s, nw / float(ROWLEN - 8));
    L.n = std::clamp(int(std::ceil(nw / L.cell)), 1, ROWLEN);
    std::fill_n(L.h, ROWLEN, 0.f);
    for (int i = 0; i < L.n; i++) {
        float u = ((float(i) + 0.5f) * L.cell + shift) / oldCell - 0.5f;
        if (u < -0.5f || u > float(oldN) - 0.5f) continue;
        int a = std::clamp(int(std::floor(u)), 0, oldN - 1), b = std::min(a + 1, oldN - 1);
        L.h[i] = mix(old[size_t(a)], old[size_t(b)], clamp01(u - float(a)));
    }
    shapeLedge(L);
}

void World::placeLedge(Ledge& L, const Win& w, int z, float dt, bool fresh) {
    const float nx = float(w.rc.left), ny = float(w.rc.top), nw = float(w.rc.right - w.rc.left);
    const float s = desk.scaleFor(w.rc);

    // How much sky is there between the edge and the top of its screen?
    float top = ny;
    bool covered = false;
    for (auto& m : desk.mons)
        if (w.rc.right > m.rc.left && w.rc.left < m.rc.right && ny >= float(m.rc.top) - 4 && ny < float(m.rc.bottom)) {
            top = std::min(top, float(m.rc.top));
            covered |= m.covered;
        }
    const float room = ny - top;
    const bool can = room > 14 * s && !covered;

    if (fresh) {
        L.s = s;
        L.x = nx, L.y = L.py = ny;
        L.w = 0, L.n = 1;
        L.radius = w.radius;
        resizeLedge(L, nx, nw);
        L.can = can;
        L.sx.start = L.sx.ext = nx;
        L.sy.start = L.sy.ext = ny;
    }

    const float dx = nx - L.x, dy = ny - L.y, dw = nw - L.w;
    const bool leftEdge = std::fabs((nx + nw) - (L.x + L.w)) < 1.5f;
    // Maximised, snapped, teleported: the window left, the snow did not follow.
    const bool jumped = std::fabs(dx) + std::fabs(dy) > 420 * s ||
                        (std::fabs(dw) > 1 && std::fabs(dx) + std::fabs(dy) > 90 * s && !(leftEdge && std::fabs(dy) < 2));
    if (jumped || (L.can && !can)) {
        if (L.can) collapse(L);
        L.vx = L.vy = 0;
        L.sx = Swing{nx, nx, 0, now};
        L.sy = Swing{ny, ny, 0, now};
        L.turns = 0;
    }
    if (std::fabs(dw) > 0.5f || std::fabs(s - L.s) > 0.01f) {
        L.s = s;
        resizeLedge(L, nx, nw);
    }
    L.py = jumped ? ny : L.y;
    L.x = nx, L.y = ny;
    L.z = z;
    L.room = room;
    L.radius = w.radius;
    L.can = can;

    if (!jumped && dt > 0) {
        const float k = ease(dt, 0.035f);
        L.vx = mix(L.vx, dx / dt, k);
        L.vy = mix(L.vy, dy / dt, k);
        if (std::fabs(dx) + std::fabs(dy) > 0.5f && !L.bar) {
            busy = true;
            swing(L, L.sx, nx, true);
            swing(L, L.sy, ny, false);
        }
        // Dragged fast, the crest smokes behind the window.
        const float v = std::sqrt(L.vx * L.vx + L.vy * L.vy);
        if (L.can && v > 260 * s && L.vol > 0) {
            int k2 = rng.poisson(std::min(v / s, 2600.f) * 0.09f * std::min(1.f, L.w / (600 * s)), dt);
            for (int i = 0; i < k2; i++) {
                int c = rng.i(L.n);
                if (L.h[c] < 2 * s || !L.open[size_t(c)]) continue;
                L.h[c] *= 0.93f;
                Bit& b = emit(DUST, L.x + (float(c) + 0.5f) * L.cell, L.y - L.h[c] - 1, L.vx * rng.f(0.1f, 0.5f),
                              L.vy * 0.3f - rng.f(5, 45) * s, rng.f(1.4f, 3.4f) * s, rng.f(0.5f, 1.2f), float(L.z) - 0.5f);
                b.vol = 1.5f * s * s;
            }
        }
    }
    if (now - L.lastTurn > 0.9) L.turns = 0;
}

// Watches one axis for a quick reversal: that is what a shake is made of.
void World::swing(Ledge& L, Swing& w, float p, bool horizontal) {
    const float slack = 5 * L.s, minLeg = 22 * L.s;
    if (w.dir == 0) {
        if (std::fabs(p - w.start) > slack) {
            w.dir = p > w.start ? 1 : -1;
            w.ext = p;
            w.t = now;
        }
        return;
    }
    if ((p - w.ext) * float(w.dir) >= 0) {
        if (now - w.t > 0.6) w.start = p, w.t = now;  // a long, calm pull is not a swing
        w.ext = p;
    } else if ((w.ext - p) * float(w.dir) > slack) {
        const float leg = std::fabs(w.ext - w.start);
        const float took = float(std::max(now - w.t, 0.016));
        if (leg > minLeg && took < 0.45f) {
            const float v = float(w.dir) * std::min(leg / took, 2600 * L.s);
            shake(L, horizontal ? v : L.vx * 0.3f, horizontal ? L.vy * 0.3f : v);
        }
        w.start = w.ext;
        w.ext = p;
        w.dir = -w.dir;
        w.t = now;
    }
}

// Every reversal throws snow off; by the third nothing is left.
void World::shake(Ledge& L, float vx, float vy) {
    if (now - L.lastTurn < 0.05) return;  // both axes turned at once
    L.turns = now - L.lastTurn < 0.9 ? L.turns + 1 : 1;
    L.lastTurn = now;
    if (!L.can) return;
    const float frac = L.turns == 1 ? 0.34f : L.turns == 2 ? 0.78f : 1.f;
    shed(L, frac, vx * 0.42f, vy > 0 ? vy * 0.2f : vy * 0.28f);
}

void World::collapse(Ledge& L) { shed(L, 1.f, 0, 0); }

// Takes `frac` of the snow off a ledge and drops it as slabs that keep the drift's outline.
void World::shed(Ledge& L, float frac, float vx, float vy) {
    float vol = 0, peak = 0;
    for (int i = 0; i < L.n; i++) {
        L.h[i] += L.pend[size_t(i)];
        L.pend[size_t(i)] = 0;
        vol += L.h[i], peak = std::max(peak, L.h[i]);
    }
    if (peak < 0.8f * L.s) {
        std::fill_n(L.h, L.n, 0.f);
        rowDirty[L.row] = 1;
        return;
    }
    const int ghost = allocRow();
    std::vector<float> tmp;
    float* g = nullptr;
    if (ghost >= 0) {
        g = rowPtr(ghost);
    } else {
        tmp.assign(size_t(L.n), 0.f);
        g = tmp.data();
    }
    const float o = rng.f(0, 999);
    for (int i = 0; i < L.n; i++) {
        float k = 1;
        if (frac < 1) {  // whole chunks break loose; the rest holds on until the next swing
            const float u = 0.5f + (noise1(float(i) * L.cell / (58 * L.s) + o, 77) - 0.5f) * 1.7f;
            k = 0.98f * sstep(-0.06f, 0.06f, frac - u);
        }
        g[i] = L.h[i] * k;
        L.h[i] -= g[i];
    }
    rowDirty[L.row] = 1;

    const float z = float(L.z) - 0.5f;
    int from = 0;
    while (from < L.n) {
        // one piece: from where the snow came loose to the next gap, but not wider than a slab
        int a = from;
        while (a < L.n && g[a] < 1.5f * L.s) a++;
        if (a > from) crumble(g, L.cell, L.n, float(from) * L.cell, float(a) * L.cell, L.x, L.y, 0, vx, vy, 40 * L.s, z, L.s, 0.8f, L.id);
        if (a >= L.n) break;
        const float widest = rng.f(34, 104) * L.s;
        int b = a + 1;
        while (b < L.n && g[b] >= 1.5f * L.s && (float(b - a) * L.cell < widest || float(L.n - b) * L.cell < 26 * L.s)) b++;
        const float x = float(a) * L.cell, x1 = std::min(L.w, float(b) * L.cell);
        from = b;
        float sum = 0, mx = 0, under = 0;
        for (int i = a; i < b; i++) sum += g[i], mx = std::max(mx, g[i]), under += L.h[i];
        sum /= float(b - a), under /= float(b - a);
        const float jx = vx * rng.f(0.7f, 1.2f) + rng.f(-26, 26) * L.s;
        const float jy = vy * rng.f(0.7f, 1.2f);
        if (sum < 4.2f * L.s || ghost < 0) {
            crumble(g, L.cell, L.n, x, x1, L.x, L.y - under, 0, jx, jy, 60 * L.s, z, L.s, 0.8f, L.id);
        } else {
            Slab p{};
            p.row = ghost, p.n = L.n, p.cell = L.cell;
            p.x0 = x, p.x1 = x1;
            p.ox = L.x, p.oy = L.y - under;
            p.vx = jx, p.vy = jy;
            p.vrot = rng.f(-0.55f, 0.55f) + jx / (L.s * 900.f);
            p.delay = frac >= 1 && vx == 0 ? rng.f(0, 0.11f) : 0;
            p.z = z, p.s = L.s, p.seed = L.seed, p.peak = mx;
            p.skip = L.id;
            slabs.push_back(p);
            rowUse[ghost]++;
            for (int k = rng.i(4); k > 0; k--) {
                float px = rng.f(x, x1);
                emit(DUST, L.x + px, L.y - under - mx * rng.f(), jx * 0.6f + rng.f(-50, 50) * L.s,
                     jy * 0.5f - rng.f(0, 60) * L.s, rng.f(1.5f, 3.5f) * L.s, rng.f(0.5f, 1.1f), z).skip = L.id;
            }
        }
    }
    if (ghost >= 0) freeRow(ghost);  // the slabs hold their own references now
}

// Turns a stretch of drift into loose lumps and powder, keeping most of its volume.
void World::crumble(const float* g, float cell, int n, float x0, float x1, float ox, float oy, float rot,
                    float vx, float vy, float spread, float z, float s, float keep, uint32_t skip) {
    const int a = std::clamp(int(x0 / cell), 0, n - 1), b = std::clamp(int(x1 / cell), a + 1, n);
    float vol = 0, mx = 0;
    for (int i = a; i < b; i++) vol += g[i] * cell, mx = std::max(mx, g[i]);
    if (vol < 6 * s * s) return;
    const int lumps = std::clamp(int(vol / (30 * s * s)), 1, 64);
    const float each = vol * keep / float(lumps);
    const float co = std::cos(rot), si = std::sin(rot);
    const float mid = (x0 + x1) * 0.5f;
    for (int i = 0; i < lumps; i++) {
        float px = 0, py = 0;
        for (int t = 0; t < 6; t++) {  // more lumps where the snow was deeper
            px = rng.f(x0, x1);
            float hh = g[std::clamp(int(px / cell), 0, n - 1)];
            py = hh * rng.f();
            if (rng.f() * mx < hh) break;
        }
        const float lx = px - mid, ly = -py;
        const float r = rng.f();
        Bit& c = emit(CLOD, ox + mid + lx * co - ly * si, oy + lx * si + ly * co, vx + rng.f(-spread, spread),
                      vy + rng.f(-spread, spread * 0.4f), s * (2.6f + 8.f * r * r), 6.f, z);
        c.vol = each;
        c.skip = skip;
    }
    for (int i = 0; i < lumps; i++) {
        const float px = rng.f(x0, x1);
        const float hh = g[std::clamp(int(px / cell), 0, n - 1)];
        emit(DUST, ox + px, oy - hh * rng.f(), vx * 0.7f + rng.f(-spread, spread), vy * 0.6f - rng.f(0, spread),
             s * rng.f(1.3f, 3.2f), rng.f(0.5f, 1.3f), z).skip = skip;
    }
}

// Which cells see the sky? The others are behind another window, or off the screen.
void World::openSky(Ledge& L) {
    std::fill(L.open.begin(), L.open.end(), uint8_t(0));
    const float yy = L.y - 2;
    for (auto& m : desk.mons) {
        if (m.covered || yy < float(m.rc.top) || yy >= float(m.rc.bottom)) continue;
        int a = std::clamp(int(std::ceil((float(m.rc.left) - L.x) / L.cell)), 0, L.n);
        int b = std::clamp(int(std::ceil((float(m.rc.right) - L.x) / L.cell)), 0, L.n);
        for (int i = a; i < b; i++) L.open[size_t(i)] = 1;
    }
    for (int j = 0; j < L.z && j < int(desk.wins.size()); j++) {
        const Win& w = desk.wins[size_t(j)];
        if (!w.solid || float(w.rc.top) > yy || float(w.rc.bottom) <= yy) continue;
        int a = std::clamp(int(std::floor((float(w.rc.left) - L.x) / L.cell)), 0, L.n);
        int b = std::clamp(int(std::ceil((float(w.rc.right) - L.x) / L.cell)), 0, L.n);
        for (int i = a; i < b; i++) L.open[size_t(i)] = 0;
    }
}

// ------------------------------------------------------------------ snow lying down

void World::settle(Ledge& L, float dt) {
    const float s = L.s;
    const float cap = std::min((L.bar ? 34.f : 29.f) * s * DEEP[level], L.room - 3);
    const float sift = 0.19f * s * std::pow(FLOW[level], 0.8f) * hurry * dt;
    const float melt = ease(dt, 13.f), arrive = ease(dt, 0.085f);
    float* h = L.h;
    float sum = 0, peak = 0;
    if (L.loose) {  // a slab arrives with sharp sides and spreads as it settles
        float left = 0;
        for (int pass = 0; pass < 7; pass++) {
            float was = L.pend[0];
            left = was;
            for (int i = 1; i + 1 < L.n; i++) {
                float& p = L.pend[size_t(i)];
                const float me = p;
                p += (was + L.pend[size_t(i) + 1] - 2 * me) * 0.25f;
                was = me;
                left += p;
            }
        }
        L.loose = left > 0.5f;
    }
    for (int i = 0; i < L.n; i++) {
        float& p = L.pend[size_t(i)];
        if (p > 0.001f) {
            float k = p * arrive;
            h[i] += k, p -= k;
        }
        const float c = std::max(1.f, cap * L.prof[size_t(i)]);
        if (h[i] > c)
            h[i] -= (h[i] - c) * melt;  // packs down towards what the ledge can carry
        else if (L.open[size_t(i)])
            h[i] += sift * (1 + 2.2f / (1 + h[i] * h[i] / (9 * s * s))) * (1 - h[i] / c);
        sum += h[i];
        peak = std::max(peak, h[i]);
    }
    // Steep walls slide; fresh snow sticks well, so a finger's groove survives for a while.
    const float steep = L.cell * 1.75f;
    for (int pass = 0; pass < 3; pass++) {
        for (int k = 0; k + 1 < L.n; k++) {
            const int i = (pass & 1) ? L.n - 2 - k : k;
            const float d = h[i] - h[i + 1];
            if (d > steep) {
                const float m = (d - steep) * 0.3f;
                h[i] -= m, h[i + 1] += m;
            } else if (d < -steep) {
                const float m = (-d - steep) * 0.3f;
                h[i] += m, h[i + 1] -= m;
            }
        }
    }
    const float creep = std::min(0.2f, 2.0f * s * s * dt / (L.cell * L.cell));
    float prev = h[0];
    for (int i = 1; i + 1 < L.n; i++) {
        const float me = h[i];
        h[i] += (prev + h[i + 1] - 2 * me) * creep;
        prev = me;
    }
    if (!L.bar && L.n > 2) {  // the ends are free: snow rolls over the corner
        h[0] = std::min(h[0], 7 * s);
        h[L.n - 1] = std::min(h[L.n - 1], 7 * s);
    }
    L.vol = sum * L.cell;
    L.peak = peak;
    rowDirty[L.row] = 1;

    // Gusts carry powder off the crests.
    const float gale = std::fabs(wind) - 55;
    if (gale > 0 && peak > 5 * s) {
        for (int k = rng.poisson(gale * 0.0009f * L.w / s, dt); k > 0; k--) {
            const int c = rng.i(L.n);
            if (h[c] < 5 * s || !L.open[size_t(c)]) continue;
            h[c] *= 0.96f;
            emit(DUST, L.x + (float(c) + 0.5f) * L.cell, L.y - h[c] - 1, wind * s * rng.f(0.8f, 1.7f),
                 -rng.f(4, 34) * s, rng.f(1.1f, 2.6f) * s, rng.f(0.5f, 1.3f), float(L.z) - 0.5f);
        }
    }
}

void World::deposit(Ledge& L, float lx, float vol, float half) {
    const int c = int(lx / L.cell), r = std::max(1, int(half / L.cell));
    float sum = 0;
    for (int k = -r; k <= r; k++) sum += 1 + std::cos(PI * float(k) / float(r + 1));
    const float q = vol / (L.cell * sum);
    const float roof = std::min((L.bar ? 82.f : 58.f) * L.s, L.room - 2);
    for (int k = -r; k <= r; k++) {
        const int i = c + k;
        if (i < 0 || i >= L.n) continue;
        const float add = q * (1 + std::cos(PI * float(k) / float(r + 1)));
        L.pend[size_t(i)] += add * clamp01((roof - L.h[i] - L.pend[size_t(i)]) / (12 * L.s));
    }
    L.loose = true;
}

bool World::landOn(float x, float py, float y, Ledge*& hit, int& cell, uint32_t skip, bool barsOnly) {
    float best = 1e9f;
    hit = nullptr;
    for (Ledge* L : land_) {
        if (L->id == skip || (barsOnly && !L->bar)) continue;
        if (x < L->x || x >= L->x + L->w) continue;
        const int c = std::min(int((x - L->x) / L->cell), L->n - 1);
        if (!L->open[size_t(c)]) continue;
        const float surf = L->y - L->h[c];
        if (py <= surf + (L->py - L->y) + 0.5f && y >= surf && surf < best) best = surf, hit = L, cell = c;
    }
    return hit != nullptr;
}

// ------------------------------------------------------------------ the cursor

void World::readCursor(float dt) {
    POINT p;
    if (!GetCursorPos(&p)) return;
    const V2 c{float(p.x), float(p.y)};
    if (!curKnown) cur = c, curKnown = true, curMoved = now;
    curPrev = cur;
    cur = c;
    const float moved = len(cur - curPrev);
    const V2 v = dt > 0 ? (cur - curPrev) * (1 / dt) : V2{};
    curV = curV + (v - curV) * ease(dt, 0.03f);
    if (moved > 0.5f) curMoved = now;
    if (moved > 900) return;  // jumped, not travelled
    plough(curPrev, cur, dt);
}

bool World::swept(V2 centre, float rx, float ry) const {
    const V2 a = curPrev - centre, d = cur - curPrev;
    if (len(d) > 900) return false;  // jumped, not travelled
    float t0 = 0, t1 = 1;
    const float from[2] = {a.x, a.y}, go[2] = {d.x, d.y}, r[2] = {rx, ry};
    for (int k = 0; k < 2; k++) {
        if (std::fabs(go[k]) < 1e-3f) {
            if (std::fabs(from[k]) > r[k]) return false;
            continue;
        }
        const float p = (-r[k] - from[k]) / go[k], q = (r[k] - from[k]) / go[k];
        t0 = std::max(t0, std::min(p, q)), t1 = std::min(t1, std::max(p, q));
    }
    return t0 <= t1;
}

// The pointer is a finger: it cuts a groove, pushes snow ahead and leaves a glittering wake.
void World::plough(V2 a, V2 b, float) {
    const Monitor* m = desk.monitorAt(b.x, b.y);
    if (!m || m->covered) return;
    const float s = m->scale;
    const float R = 11 * s, dist = len(b - a);
    const V2 body{5 * s, 8 * s};  // the middle of the arrow, not its tip
    const float speed = len(curV);

    const int steps = std::clamp(int(std::ceil(dist / (4 * s))), 1, 90);
    for (Ledge* L : land_) {
        const float reach = L->peak + R + 4;
        if (std::max(a.y, b.y) + body.y + reach < L->y || std::min(a.y, b.y) + body.y - R > L->y) continue;
        if (std::max(a.x, b.x) + body.x + R < L->x || std::min(a.x, b.x) + body.x - R > L->x + L->w) continue;
        for (int k = 1; k <= steps; k++) {
            const V2 c = a + (b - a) * (float(k) / float(steps)) + body;
            if (c.y + R < L->y - L->peak - 1 || c.y - R > L->y) continue;
            const int i0 = std::max(0, int((c.x - R - L->x) / L->cell));
            const int i1 = std::min(L->n - 1, int((c.x + R - L->x) / L->cell));
            float vol = 0;
            for (int i = i0; i <= i1; i++) {
                if (!L->open[size_t(i)]) continue;
                const float dx = L->x + (float(i) + 0.5f) * L->cell - c.x;
                const float q = std::sqrt(std::max(0.f, R * R - dx * dx));
                const float surf = L->y - L->h[i];
                if (c.y + q <= surf || c.y - q >= L->y) continue;
                float keep = std::max(0.f, L->y - (c.y + q));
                keep = std::max(keep, std::min(L->h[i], 1.6f * s));  // a dusting always stays behind
                vol += (L->h[i] - keep) * L->cell;
                L->h[i] = keep;
                L->pend[size_t(i)] *= 0.5f;
            }
            if (vol < 2 * s * s) continue;
            busy = true;
            const float dir = std::fabs(b.x - a.x) > std::fabs(b.y - a.y) * 0.4f ? sgn(b.x - a.x) : 0.f;
            if (dir != 0) {
                deposit(*L, c.x + dir * (R + 7 * s) - L->x, vol * 0.34f, 9 * s);  // bow wave
            } else {
                deposit(*L, c.x - (R + 6 * s) - L->x, vol * 0.22f, 7 * s);  // banks on both sides
                deposit(*L, c.x + (R + 6 * s) - L->x, vol * 0.22f, 7 * s);
            }
            const float fly = vol * 0.5f / (s * s);
            const int spray = std::min(rng.poisson(fly * 0.16f, 1.f), 26);
            const float kick = clamp01(speed / (900 * s));
            for (int j = 0; j < spray; j++) {
                const bool lump = rng.chance(0.3f);
                const float an = rng.f(-0.9f, 0.9f);
                const float up = rng.f(40, 150) * s * (0.5f + kick);
                Bit& q = emit(lump ? CLOD : DUST, c.x + rng.f(-R, R), std::min(c.y, L->y - 2 * s) - rng.f(0, 6) * s,
                              curV.x * rng.f(0.1f, 0.42f) + std::sin(an) * up, curV.y * 0.12f - std::cos(an) * up,
                              lump ? rng.f(2.4f, 5.6f) * s : rng.f(1.2f, 3.f) * s, lump ? 5.f : rng.f(0.5f, 1.2f), 0);
                q.vol = lump ? 9 * s * s : 1.5f * s * s;
            }
        }
    }

    // In open air it drags a wake of fine glitter.
    if (speed > 70 * s && dist > 0) {
        trail_ += dist / s;
        const float gap = 4.6f;
        int left = 70;
        while (trail_ > gap && left-- > 0) {
            trail_ -= gap * rng.f(0.6f, 1.4f);
            const V2 p = a + (b - a) * rng.f() + V2{rng.f(0, 9) * s, rng.f(2, 15) * s};
            const bool star = rng.chance(0.10f);
            Bit& q = emit(MOTE, p.x, p.y, curV.x * rng.f(0.02f, 0.13f) + rng.f(-16, 16) * s,
                          curV.y * rng.f(0.02f, 0.10f) + rng.f(-12, 10) * s,
                          star ? rng.f(5.5f, 9.5f) * s : rng.f(1.3f, 3.6f) * s, rng.f(0.7f, 1.7f), 0);
            if (star) q.spr = uint8_t(SP_FLAKE0 + rng.i(8));
        }
        if (trail_ > gap) trail_ = 0;
    }
    // ... and stirs the flakes it passes.
    if (dist > 0.5f) {
        const float reach = 74 * s;
        const V2 ab = b - a;
        const float L2 = std::max(1e-3f, ab.x * ab.x + ab.y * ab.y);
        for (Flake& f : flakes) {
            if (f.x < std::min(a.x, b.x) - reach || f.x > std::max(a.x, b.x) + reach ||
                f.y < std::min(a.y, b.y) - reach || f.y > std::max(a.y, b.y) + reach)
                continue;
            const float t = clamp01(((f.x - a.x) * ab.x + (f.y - a.y) * ab.y) / L2);
            const V2 off{f.x - (a.x + ab.x * t), f.y - (a.y + ab.y * t)};
            const float d = len(off);
            if (d > reach) continue;
            float k = 1 - d / reach;
            k = k * k * std::min(1.f, dist / (14 * s));
            const float push = std::min(speed, 1500 * s) * 0.20f * k / std::max(d, 6 * s);
            f.ox = std::clamp(f.ox + curV.x * 0.34f * k + off.x * push, -520 * s, 520 * s);
            f.oy = std::clamp(f.oy + curV.y * 0.34f * k + off.y * push, -520 * s, 420 * s);
        }
    }
}

// ------------------------------------------------------------------ snow in the air

void World::spawn(Flake& f, bool anywhere) {
    const Monitor& m = desk.mons[f.mon];
    const float s = m.scale, r = rng.f();
    const float W = float(m.rc.right - m.rc.left), H = float(m.rc.bottom - m.rc.top);
    f.phase = rng.f(0, 2 * PI);
    f.rot = rng.f(0, 2 * PI);
    f.ox = f.oy = 0;
    f.dying = false;
    f.near_ = rng.chance(0.42f);
    if (f.layer == 0) {
        f.size = s * (1.8f + 2.2f * r * r);
        f.fall = s * rng.f(25, 44);
        f.amp = s * rng.f(3, 9), f.freq = rng.f(0.4f, 1.0f);
        f.vrot = 0;
        f.alpha = rng.f(0.35f, 0.75f);
        f.spr = SP_DOT;
    } else if (f.layer == 1) {
        const float q = std::pow(r, 2.9f);
        f.size = s * (3.2f + 11.3f * q);
        f.fall = s * (44 + 34 * rng.f() + 44 * q);
        f.amp = s * rng.f(8, 26), f.freq = rng.f(0.5f, 1.5f);
        f.vrot = rng.f(-1.1f, 1.1f);
        f.alpha = rng.f(0.82f, 1.f);
        f.spr = uint8_t(f.size < 5.8f * s ? SP_FLUFF0 + rng.i(4) : SP_FLAKE0 + rng.i(8));
    } else {
        f.size = s * rng.f(20, 42);
        f.fall = s * rng.f(140, 215);
        f.amp = s * rng.f(16, 44), f.freq = rng.f(0.3f, 0.8f);
        f.vrot = rng.f(-0.6f, 0.6f);
        f.alpha = rng.f(0.15f, 0.30f);
        f.spr = uint8_t(SP_SOFT0 + rng.i(4));
    }
    f.x = float(m.rc.left) + rng.f() * W;
    if (anywhere) {
        f.y = float(m.rc.top) + rng.f(-0.25f, 0.92f) * H;
        f.in = 0;
    } else {
        f.y = float(m.rc.top) - f.size - rng.f(0, 50) * s;
        f.in = 1;
    }
}

void World::populate(float) {
    const size_t M = desk.mons.size();
    if (pop_.size() != M) pop_.assign(M, std::vector<int>(3, 0));
    for (auto& p : pop_) std::fill(p.begin(), p.end(), 0);
    for (auto& f : flakes)
        if (!f.dying && f.mon < M) pop_[f.mon][f.layer]++;
    for (size_t k = 0; k < M; k++) {
        const Monitor& m = desk.mons[k];
        const float area = float(m.rc.right - m.rc.left) * float(m.rc.bottom - m.rc.top) / (1920.f * 1080.f) / (m.scale * m.scale);
        for (int l = 0; l < 3; l++) {
            const float flow = l == 2 ? std::sqrt(FLOW[level]) : FLOW[level];
            const int want = m.covered ? 0 : int(BASE_COUNT[l] * flow * area + 0.5f);
            int& have = pop_[k][size_t(l)];
            for (int c = 0; have < want && c < 60; c++, have++) {
                Flake f{};
                f.layer = uint8_t(l), f.mon = uint8_t(k);
                spawn(f, true);
                flakes.push_back(f);
            }
            for (size_t i = 0, c = 0; have > want && i < flakes.size() && c < 14; i++)
                if (!flakes[i].dying && flakes[i].mon == k && flakes[i].layer == l) flakes[i].dying = true, have--, c++;
        }
    }
}

void World::moveFlakes(float dt) {
    static const float SAIL[3] = {0.5f, 1.0f, 1.55f};
    const float calm = std::exp(-dt / 0.55f);
    for (size_t i = 0; i < flakes.size();) {
        Flake& f = flakes[i];
        const Monitor& m = desk.mons[std::min<size_t>(f.mon, desk.mons.size() - 1)];
        const float s = m.scale;
        f.in = f.dying ? f.in - dt * 1.2f : std::min(1.f, f.in + dt * 1.1f);
        if (f.dying && f.in <= 0) {
            f = flakes.back();
            flakes.pop_back();
            continue;
        }
        const float py = f.y;
        f.x += (wind * s * SAIL[f.layer] + std::sin(f.phase + time * f.freq * 2) * f.amp + f.ox) * dt;
        f.y += (f.fall + f.oy) * dt;
        f.rot += (f.vrot + f.ox * 0.01f / s) * dt;
        f.ox *= calm, f.oy *= calm;

        if (f.layer == 1 && f.in > 0.3f) {
            Ledge* L;
            int c;
            if (landOn(f.x, py, f.y, L, c, 0, f.near_)) {
                const float cap = std::max(1.f, std::min((L->bar ? 34.f : 29.f) * L->s * DEEP[level], L->room - 3) * L->prof[size_t(c)]);
                const float h = L->h[c];
                const float grow = clamp01(1.05f - h / cap);
                if (h < cap) deposit(*L, f.x - L->x, (3 * L->s * L->s + 0.34f * f.size * f.size) * grow * hurry, rng.f(20, 42) * L->s);
                if (f.size > 6.5f * s) {  // a crystal rests on the crest for a moment
                    Bit& b = emit(REST, f.x, L->y - L->h[c] - f.size * 0.12f, L->vx, L->vy, f.size, rng.f(0.7f, 1.5f), float(L->z) - 0.5f);
                    b.spr = f.spr, b.rot = f.rot;
                }
                if (f.dying) {
                    f = flakes.back();
                    flakes.pop_back();
                    continue;
                }
                spawn(f, false);
                i++;
                continue;
            }
        }
        const float g = f.size + 24 * s, L = float(m.rc.left), R = float(m.rc.right);
        if (f.x < L - g) f.x += R - L + 2 * g;
        if (f.x > R + g) f.x -= R - L + 2 * g;
        if (f.y > float(m.rc.bottom) + f.size) spawn(f, false);
        i++;
    }
}

// ------------------------------------------------------------------ loose snow

Bit& World::emit(BitKind k, float x, float y, float vx, float vy, float size, float lasts, float z) {
    Bit b{};
    b.kind = k;
    b.x = x, b.y = y, b.vx = vx, b.vy = vy, b.size = size, b.life = lasts, b.z = z;
    b.r = b.g = b.b = 1;
    b.rot = rng.f(0, 2 * PI);
    b.vrot = rng.f(-2, 2);
    b.spr = uint8_t(k == CLOD ? SP_CLOD0 + rng.i(6) : k == PUFF ? SP_PUFF : k == REST ? SP_FLAKE0 + rng.i(8) : SP_DOT);
    if (k == CLOD) b.vol = 0.6f * size * size;
    if (k == DUST) b.vol = 0.4f * size * size;
    // Storage is reserved once and never grows, so references stay valid while emitting.
    if (bits.size() < MAX_BITS) return bits.push_back(b), bits.back();
    return bits[size_t(rng.i(int(bits.size())))] = b;
}

void World::puff(float x, float y, float k, float z) {
    const Monitor* m = desk.monitorAt(x, y);
    const float s = m ? m->scale : 1.f;
    emit(PUFF, x, y, wind * s * 0.4f + rng.f(-28, 28) * s, -rng.f(6, 30) * s, rng.f(13, 26) * s * k, rng.f(0.6f, 1.2f), z);
}

void World::moveBits(float dt) {
    float bottom = -1e9f;
    for (auto& m : desk.mons) bottom = std::max(bottom, float(m.rc.bottom));
    for (size_t i = 0; i < bits.size();) {
        Bit& b = bits[i];
        const Monitor* m = desk.monitorAt(b.x, b.y);
        const float s = m ? m->scale : 1.f;
        b.age += dt;
        bool dead = b.age >= b.life || b.y > bottom + 40;
        const float py = b.y;
        switch (b.kind) {
            case CLOD: {
                const float term = (300 * s + 66 * b.size), k = GRAVITY * s / term;
                b.vy += (GRAVITY * s - k * b.vy) * dt;
                b.vx *= 1 - std::min(0.5f, 0.9f * dt);
                break;
            }
            case DUST: {
                const float term = 60 * s + 34 * b.size;
                b.vy += (term - b.vy) * std::min(1.f, 3.2f * dt);
                b.vx += (wind * s - b.vx) * std::min(1.f, 2.1f * dt);
                break;
            }
            case PUFF:
                b.vx *= 1 - std::min(0.5f, 1.8f * dt);
                b.vy = b.vy * (1 - std::min(0.5f, 2.2f * dt)) + 7 * s * dt;
                b.size += 30 * s * dt;
                break;
            case MOTE:
                b.vx += (wind * s * 0.35f - b.vx) * std::min(1.f, 1.6f * dt);
                b.vy += (24 * s - b.vy) * std::min(1.f, 1.5f * dt);
                break;
            case REST:
                b.vx = b.vy = 0;
                break;
            case SPARK:
                b.vx *= 1 - std::min(0.5f, 1.25f * dt);
                b.vy = b.vy * (1 - std::min(0.5f, 1.25f * dt)) + 95 * s * dt;
                break;
        }
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.rot += b.vrot * dt;
        if (!dead && (b.kind == CLOD || b.kind == DUST) && b.vy > 0) {
            Ledge* L;
            int c;
            if (landOn(b.x, py, b.y, L, c, b.skip)) {
                deposit(*L, b.x - L->x, b.vol, std::max(5 * s, b.size * 1.3f));
                const float surf = L->y - L->h[c], z = float(L->z) - 0.5f;
                if (b.kind == CLOD && b.vy > 240 * s) {
                    const float hit = clamp01(b.vy / (900 * s)), sz = b.size;
                    if (rng.chance(0.24f)) puff(b.x, surf, 0.5f + 0.7f * hit, z);
                    for (int k = rng.i(3); k > 0; k--)
                        emit(DUST, b.x, surf - 1, rng.f(-95, 95) * s * hit, -rng.f(30, 175) * s * hit,
                             std::min(sz * 0.6f, rng.f(1.2f, 2.8f) * s), rng.f(0.3f, 0.7f), z).vol = 0;
                }
                bits[i] = bits.back();
                bits.pop_back();
                continue;
            }
        }
        if (dead) {
            b = bits.back();
            bits.pop_back();
            continue;
        }
        i++;
    }
}

void World::moveSlabs(float dt) {
    float bottom = -1e9f;
    for (auto& m : desk.mons) bottom = std::max(bottom, float(m.rc.bottom));
    for (size_t i = 0; i < slabs.size();) {
        Slab& p = slabs[i];
        if (p.delay > 0) {
            p.delay -= dt;
            i++;
            continue;
        }
        const float s = p.s, mid = (p.x0 + p.x1) * 0.5f, wid = p.x1 - p.x0;
        const float py = p.oy;
        p.age += dt;
        p.vy += (GRAVITY * s - 1.5f * p.vy) * dt;
        p.vx *= 1 - std::min(0.5f, 0.8f * dt);
        p.ox += p.vx * dt;
        p.oy += p.vy * dt;
        p.rot += p.vrot * dt;
        p.erode += dt * (1.2f * s + p.peak * 0.09f);
        const float* g = rowPtr(p.row);

        // crumbs and powder stream off the top of a falling slab
        for (int k = rng.poisson(wid / s * 0.75f, dt); k > 0; k--) {
            const float lx = rng.f(p.x0, p.x1);
            const float hh = g[std::clamp(int(lx / p.cell), 0, p.n - 1)];
            const bool lump = rng.chance(0.25f);
            Bit& b = emit(lump ? CLOD : DUST, p.ox + lx, p.oy - hh * rng.f(0.5f, 1.f) + std::sin(p.rot) * (lx - mid),
                          p.vx + rng.f(-45, 45) * s, p.vy * rng.f(0.25f, 0.7f), lump ? rng.f(2, 5) * s : rng.f(1.2f, 3.2f) * s,
                          lump ? 5.f : rng.f(0.5f, 1.2f), p.z);
            b.vol = lump ? 6 * s * s : 1;
            b.skip = p.skip;
        }

        bool hit = p.erode > p.peak * 0.62f;  // fell apart in the air
        for (int k = 0; k < 7 && !hit; k++) {
            const float lx = p.x0 + (float(k) + 0.5f) / 7 * wid;
            const float dy = std::sin(p.rot) * (lx - mid);
            Ledge* L;
            int c;
            hit = landOn(p.ox + lx, py + dy, p.oy + dy, L, c, p.skip);
        }
        if (hit) {
            // What is over the ledge settles there as a mound; the rest keeps falling as lumps.
            float run = -1;
            const float sunk = std::min(p.erode * 0.5f, p.peak * 0.5f);
            const int a = std::clamp(int(p.x0 / p.cell), 0, p.n - 1), b = std::clamp(int(p.x1 / p.cell), a + 1, p.n);
            for (int j = a; j <= b; j++) {
                const float lx = (float(j) + 0.5f) * p.cell, x = p.ox + lx;
                const float dy = std::sin(p.rot) * (lx - mid);
                Ledge* L = nullptr;
                int c = 0;
                const bool on = j < b && landOn(x, py + dy - p.peak - 4 * s, p.oy + dy + p.peak * 0.7f + 8 * s, L, c, p.skip);
                if (on) {
                    const float roof = std::min((L->bar ? 82.f : 58.f) * L->s, L->room - 2);
                    const float add = std::max(0.f, g[j] - sunk) * 0.85f * (p.cell / L->cell);
                    L->loose = true;
                    L->pend[size_t(c)] += add * clamp01((roof - L->h[c] - L->pend[size_t(c)]) / (14 * s));
                    const float z = float(L->z) - 0.5f, surf = L->y - L->h[c];
                    if (rng.chance(0.045f * p.cell / s)) puff(x, surf - 3 * s, 1.15f, z);
                    if (rng.chance(0.16f * p.cell / s)) {
                        const bool lump = rng.chance(0.35f);
                        const float side = (lx - mid) / wid * 2;
                        emit(lump ? CLOD : DUST, x, surf - 3 * s, side * rng.f(40, 210) * s + p.vx * 0.3f,
                             -rng.f(40, 235) * s, lump ? rng.f(2, 5.4f) * s : rng.f(1.3f, 3.2f) * s, lump ? 4.f : rng.f(0.4f, 0.9f), z);
                    }
                }
                if (!on && j < b && run < 0) run = float(j) * p.cell;
                if ((on || j == b) && run >= 0) {
                    crumble(g, p.cell, p.n, run, float(j) * p.cell, p.ox, p.oy, 0, p.vx, p.vy * 0.85f, 70 * s, p.z, s, 0.8f, p.skip);
                    run = -1;
                }
            }
        }
        if (hit || p.oy - p.peak > bottom + 60) {
            freeRow(p.row);
            slabs[i] = slabs.back();
            slabs.pop_back();
            continue;
        }
        i++;
    }
}

// ------------------------------------------------------------------ picture

void World::sprite(std::vector<GpuSprite>& to, int spr, float x, float y, float w, float rot, float alpha,
                   float depth, float shadow, float add, bool flip) {
    const SprRect& r = atlas->r[spr];
    GpuSprite g{};
    g.x = x, g.y = y;
    g.hx = w * 0.5f, g.hy = w * 0.5f * r.h / r.w;
    g.c = std::cos(rot), g.s = std::sin(rot);
    g.depth = depth, g.shadow = shadow;
    g.u0 = flip ? r.u1 : r.u0, g.u1 = flip ? r.u0 : r.u1;
    g.v0 = r.v0, g.v1 = r.v1;
    g.r = g.g = g.b = 1, g.a = alpha;
    g.add = add, g.lit = add > 0 ? 0.f : 1.f;
    to.push_back(g);
}

void World::buildScene() {
    // windows, for depth
    occ.clear(), corners.clear();
    for (size_t i = 0; i < desk.wins.size(); i++) {
        const Win& w = desk.wins[i];
        if (!w.solid) continue;
        const float l = float(w.rc.left), t = float(w.rc.top), r = float(w.rc.right), b = float(w.rc.bottom);
        const float z = zDepth(float(i)), q = std::ceil(w.radius);
        if (q <= 0 || r - l < 3 * q || b - t < 3 * q) {
            occ.push_back({l, t, r, b, z, 0, 0, 0});
            continue;
        }
        occ.push_back({l, t + q, r, b - q, z, 0, 0, 0});
        occ.push_back({l + q, t, r - q, t + q, z, 0, 0, 0});
        occ.push_back({l + q, b - q, r - q, b, z, 0, 0, 0});
        corners.push_back({l, t, l + q, t + q, z, q, l + q, t + q});
        corners.push_back({r - q, t, r, t + q, z, q, r - q, t + q});
        corners.push_back({l, b - q, l + q, b, z, q, l + q, b - q});
        corners.push_back({r - q, b - q, r, b, z, q, r - q, b - q});
    }

    // drifts and slabs, back to front
    strips.clear();
    for (auto& L : ledges) {
        if (!L->can || L->away || L->peak < 0.2f) continue;
        GpuStrip g{};
        g.ox = L->x, g.oy = L->y, g.c = 1;
        g.x0 = 0, g.x1 = L->w;
        g.row = float(L->row), g.cell = L->cell, g.n = float(L->n), g.radius = L->radius;
        g.lip = (L->bar ? 5.f : 7.f) * L->s;
        g.seed = L->seed, g.depth = zDepth(float(L->z) - 0.25f);
        g.maxH = L->peak + 4 * L->s, g.scale = L->s;
        g.over = L->bar ? 60 * L->s : 0.f;
        g.width = L->w, g.alpha = 1;
        strips.push_back(g);
    }
    for (auto& p : slabs) {
        GpuStrip g{};
        g.ox = p.ox, g.oy = p.oy, g.c = std::cos(p.rot), g.s = std::sin(p.rot);
        g.px = (p.x0 + p.x1) * 0.5f, g.py = -p.peak * 0.5f;
        g.x0 = p.x0, g.x1 = p.x1;
        g.row = float(p.row), g.cell = p.cell, g.n = float(p.n);
        g.lip = 4 * p.s, g.seed = p.seed, g.depth = zDepth(p.z + 0.2f);
        g.maxH = p.peak + 4 * p.s, g.scale = p.s, g.erode = p.erode, g.loose = 1;
        g.width = 1e6f, g.alpha = 1;
        strips.push_back(g);
    }
    std::stable_sort(strips.begin(), strips.end(), [](const GpuStrip& a, const GpuStrip& b) { return a.depth > b.depth; });

    const float behind = zDepth(float(desk.wins.size()));  // between the wallpaper and every window
    for (const Flake& f : flakes)
        if (f.layer == 0) sprite(far_, f.spr, f.x, f.y, f.size, 0, f.alpha * f.in, behind);

    for (const Bit& b : bits) {
        const float t = b.age / b.life, d = b.z <= 0 ? 0.f : zDepth(b.z);
        switch (b.kind) {
            case CLOD: sprite(front, b.spr, b.x, b.y, b.size * 1.12f, b.rot, 1, d, 0.7f); break;
            case DUST: sprite(front, SP_DOT, b.x, b.y, b.size * 1.6f, 0, 0.95f * (1 - t * t), d, 0.5f); break;
            case PUFF: sprite(front, SP_PUFF, b.x, b.y, b.size * 2, b.rot, 0.30f * (1 - t) * std::min(1.f, b.age * 14), d); break;
            case MOTE: sprite(front, b.spr, b.x, b.y, b.size * (b.spr == SP_DOT ? 1.7f : 1.f), b.rot,
                              0.95f * (1 - t) * (0.72f + 0.28f * std::sin(b.rot * 3 + b.age * 11)), d, 0.4f); break;
            case REST: sprite(front, b.spr, b.x, b.y, b.size, b.rot, 0.95f * (1 - t * t), d, 0.3f); break;
            case SPARK: {
                const float tw = t < 0.55f ? 1.f : 0.55f + 0.45f * std::sin(b.rot * 5 + b.age * 38);
                const float sp = std::sqrt(b.vx * b.vx + b.vy * b.vy);
                sprite(front, b.spr, b.x, b.y, b.size * (1 - 0.45f * t), std::atan2(b.vy, b.vx), (1 - t * t) * tw, d, 0, 0.85f);
                front.back().hx *= 1 + std::min(2.6f, sp / 170.f);  // fast sparks draw streaks
                front.back().r = b.r, front.back().g = b.g, front.back().b = b.b;
                break;
            }
        }
    }
    for (const Flake& f : flakes) {
        if (f.layer == 1)
            sprite(front, f.spr, f.x, f.y, f.size, f.rot, f.alpha * f.in, 0, 0.5f);
        else if (f.layer == 2) {
            const float s = desk.mons[std::min<size_t>(f.mon, desk.mons.size() - 1)].scale;
            const float clear = sstep(30 * s, 130 * s, len(V2{f.x, f.y} - cur));  // never over what you point at
            sprite(front, f.spr, f.x, f.y, f.size, f.rot, f.alpha * f.in * clear, 0, 0.15f);
        }
    }
}
