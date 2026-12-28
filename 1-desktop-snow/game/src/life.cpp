#include "life.h"

#include "world.h"

LifeOptions g_life;

namespace {
constexpr int BULBS = 31;

// Where bulb i hangs, in tree widths from the foot of the trunk (x right, y up). Five garlands.
V2 bulbAt(int i) {
    static const int per[5] = {9, 8, 6, 5, 3};
    int row = 0, k = i;
    while (row < 4 && k >= per[row]) k -= per[row++];
    const int n = per[row];
    const float tier = 4 - float(row);
    const float half = (30 + 14.5f * tier) / 200.f, bot = 14 + 36 * tier + 70 + 5 * tier;  // see fir() in art.cpp
    const float u = n > 1 ? float(k) / float(n - 1) * 2 - 1 : 0;
    const float x = u * half * 0.80f;
    const float y = (280 - (bot - 17 + 9 * (1 - u * u))) / 200.f;
    return {x * ((row & 1) ? -1.f : 1.f), y};
}
const float HUES[6][3] = {{1, .30f, .24f}, {1, .78f, .30f}, {.35f, .72f, 1}, {.42f, 1, .52f}, {1, .48f, .82f}, {1, .96f, .86f}};

float clockSeconds(const SYSTEMTIME& s) { return float(s.wHour) * 3600 + float(s.wMinute) * 60 + float(s.wSecond) + float(s.wMilliseconds) / 1000; }

float idleSeconds() {
    LASTINPUTINFO l{sizeof l, 0};
    return GetLastInputInfo(&l) ? float(GetTickCount() - l.dwTime) / 1000.f : 0;
}
}  // namespace

void Life::step(float dt) {
    if (born_ == 0) {
        born_ = w_.now;
        bird_.next = w_.now + (g_life.birdAfter > 0 ? g_life.birdAfter : w_.rng.f(20, 32));
    }
    const SYSTEMTIME st = w_.clock();
    Ledge* bar = nullptr;
    for (auto& L : w_.ledges) {
        if (!L->bar || !L->can) continue;
        const Monitor* m = w_.desk.monitorAt(L->x + L->w / 2, L->y - 4);
        if (m && m->primary && !m->covered) bar = L.get();
    }
    if (bar) {
        treeStep(dt, *bar);
        manStep(dt, *bar);
    }
    birdStep(dt);
    capStep(dt);
    sleighStep(dt, st);
    newYearStep(dt, st);
}

// ------------------------------------------------------------------ the fir tree

void Life::treeStep(float dt, Ledge& bar) {
    const float s = bar.s;
    const float x = bar.x + bar.w - 232 * s;
    if (x < bar.x + 60 * s) return;
    const int c = std::clamp(int((x - bar.x) / bar.cell), 0, bar.n - 1);
    Tree& t = tree_;
    if (!t.on) {
        if (w_.now - born_ < 9 || bar.h[c] < 7 * s) return;
        t.on = true;
        for (int i = 0; i < 9; i++) w_.puff(x + w_.rng.f(-16, 16) * s, bar.y - bar.h[c], 0.9f, 0);
    }
    t.grow = std::min(1.f, t.grow + dt / 2.6f);
    const float g = t.grow - 1, size = std::max(0.02f, 1 + 2.4f * g * g * g + 1.4f * g * g) * 64 * s;  // springs up
    const float foot = bar.y - std::min(bar.h[c] * 0.55f, 16 * s), tall = size * 1.4f;

    // brushing it with the cursor shakes it, and the snow comes off
    const V2 mid{x, foot - tall * 0.45f}, d = w_.cur - mid;
    const float near_ = std::max(std::fabs(d.x) / (0.55f * size), std::fabs(d.y) / (0.62f * tall));
    const float brush = len(w_.curV) / s;
    if (brush > 60 && w_.swept(mid, 0.5f * size, 0.6f * tall)) {
        t.swayV += std::clamp(w_.curV.x / s, -2600.f, 2600.f) * 0.032f * dt;
        if (t.snow > 0.05f && brush > 160) {
            const float off = std::min(t.snow, dt * 3.2f * (1 + brush / 800));
            t.snow -= off;
            for (int i = w_.rng.poisson(off * 60, 1.f); i > 0; i--) {
                const bool lump = w_.rng.chance(0.4f);
                w_.emit(lump ? CLOD : DUST, x + w_.rng.f(-0.4f, 0.4f) * size, foot - tall * w_.rng.f(0.2f, 0.85f), w_.rng.f(-40, 40) * s + w_.curV.x * 0.08f, w_.rng.f(-40, 30) * s,
                        lump ? w_.rng.f(2.4f, 5.f) * s : w_.rng.f(1.2f, 2.6f) * s, 4, 0);
            }
        }
    }
    t.over = near_ < 1 ? t.over + dt : 0;
    t.shy += ((t.over > 0.8 ? 1.f : 0.f) - t.shy) * ease(dt, 0.25f);  // step aside if you rest on it
    t.swayV += (-t.sway * 60 - t.swayV * 3.2f + w_.wind * 0.02f) * dt;
    t.sway = std::clamp(t.sway + t.swayV * dt, -0.30f, 0.30f);
    t.snow = std::min(1.f, t.snow + dt / 38 * w_.hurry);

    const float a = 1 - 0.72f * t.shy, rot = t.sway + 0.008f * std::sin(w_.time * 0.8f);
    const float depth = w_.zDepth(float(bar.z) - 0.2f);
    const float co = std::cos(rot), si = std::sin(rot);
    auto at = [&](V2 u) { return V2{x + (u.x * co + u.y * si) * size, foot - (u.y * co - u.x * si) * size}; };
    const V2 mid2 = at({0, 0.7f});
    w_.sprite(w_.back, SP_TREE, mid2.x, mid2.y, size, rot, a, depth, 0.35f);
    if (t.snow > 0.02f) w_.sprite(w_.back, SP_TREE_SNOW, mid2.x, mid2.y, size, rot, a * sstep(0, 0.85f, t.snow), depth);

    // one bulb for every day of December; they come on one after another, like a count
    const SYSTEMTIME st = w_.clock();
    const bool feast = (st.wMonth == 12 && st.wDay >= 24) || (st.wMonth == 1 && st.wDay <= 13);
    const int today = st.wMonth == 12 ? int(st.wDay) : (st.wMonth == 1 && st.wDay <= 13) ? BULBS : 0;
    if (t.grow >= 1) t.lit = std::min(float(today), t.lit + dt * 9);
    if (t.lit > float(today)) t.lit = float(today);
    if (t.grow > 0.9f) {
        for (int i = 0; i < BULBS; i++) {
            const V2 p = at(bulbAt(i));
            const float on = clamp01(t.lit - float(i));
            const float* h = HUES[i % 6];
            const float tw = 0.70f + 0.30f * std::sin(w_.time * (1.1f + 0.23f * float(i % 5)) + float(i) * 2.4f);
            w_.sprite(w_.back, SP_DOT, p.x, p.y, 4.0f * s, 0, a * (on > 0 ? 1.f : 0.5f), depth);
            GpuSprite& b = w_.back.back();
            b.lit = 0;
            b.r = mix(0.30f, mix(h[0], 1.f, 0.35f), on);
            b.g = mix(0.33f, mix(h[1], 1.f, 0.35f), on);
            b.b = mix(0.36f, mix(h[2], 1.f, 0.35f), on);
            if (on > 0) {
                w_.sprite(w_.back, SP_GLOW, p.x, p.y, 17 * s, 0, a * on * tw * 0.85f, depth, 0, 1);
                GpuSprite& l = w_.back.back();
                l.r = h[0], l.g = h[1], l.b = h[2];
            }
        }
        const V2 top = at({0, 1.36f});
        const float spin = 0.06f * std::sin(w_.time * 0.9f);
        w_.sprite(w_.back, SP_STAR, top.x, top.y, 15 * s, rot + spin, a * (feast ? 1.f : 0.45f), depth, 0.3f);
        w_.back.back().lit = 0;
        if (feast) {
            w_.sprite(w_.back, SP_GLOW, top.x, top.y, (46 + 5 * std::sin(w_.time * 1.7f)) * s, 0, a * 0.55f, depth, 0, 1);
            GpuSprite& l = w_.back.back();
            l.r = 1, l.g = 0.80f, l.b = 0.42f;
        }
        const float k = t.lit / BULBS * a;
        if (k > 0) {
            const float hue = 0.5f + 0.5f * std::sin(w_.time * 0.35f);
            w_.lights.push_back({x - size * 0.34f, foot - tall * 0.16f, 52 * s, 0.42f * k, 1.f, mix(0.45f, 0.62f, hue), 0.22f});
            w_.lights.push_back({x + size * 0.34f, foot - tall * 0.16f, 52 * s, 0.42f * k, 1.f, mix(0.62f, 0.45f, hue), 0.30f});
        }
    }
}

// ------------------------------------------------------------------ the snowman

void Life::manStep(float dt, Ledge& bar) {
    const float s = bar.s;
    Man& m = man_;
    const float idle = idleSeconds();
    const bool away = idle > g_life.awayAfter;
    const float x = bar.x + std::min(bar.w * 0.30f, 560 * s);
    const int c = std::clamp(int((x - bar.x) / bar.cell), 0, bar.n - 1);
    if (m.t < 0) {
        if (!away || bar.h[c] < 9 * s) return;
        m = Man{};
        m.t = 0;
    }
    // Nobody saw him being built: if you return halfway he hurries up and pretends he was always there.
    m.t += dt * (away ? 1.f : 3.f);
    if (m.away && !away) m.greeted = w_.now;
    m.away = away;

    const float depth = w_.zDepth(float(bar.z) - 0.2f);
    const float ground = bar.y - bar.h[c] * 0.72f;
    const float R[3] = {15 * s, 11 * s, 8.2f * s};
    const float up[3] = {R[0] * 0.80f, R[0] * 1.60f + R[1] * 0.78f, R[0] * 1.60f + R[1] * 1.62f + R[2] * 0.72f};
    const float start[3] = {0, 8, 15}, roll = 6.5f;
    const bool built = m.t > 24;
    if (built && m.built == 0) m.built = w_.now;

    // a quick swipe with the cursor knocks him over; he also leaves after a while
    const V2 heart{x, ground - 26 * s}, d = w_.cur - heart;
    const bool hit = len(w_.curV) > 520 * s && w_.swept(heart, 17 * s, 30 * s);
    if (hit || (m.built > 0 && w_.now - m.built > 1800 && !away)) {
        for (int k = 0; k < 3; k++)
            for (int i = 0; i < 26 - 6 * k; i++) {
                const float a = w_.rng.f(0, 2 * PI), r = R[k] * std::sqrt(w_.rng.f());
                const bool lump = w_.rng.chance(0.55f);
                w_.emit(lump ? CLOD : DUST, x + r * std::cos(a), ground - up[k] + r * std::sin(a), w_.curV.x * w_.rng.f(0.05f, 0.3f) + w_.rng.f(-60, 60) * s, -w_.rng.f(0, 130) * s,
                        lump ? w_.rng.f(3, 9) * s : w_.rng.f(1.4f, 3) * s, 5, 0);
            }
        m.t = -1;
        return;
    }
    const float dist = len(d);
    const bool hello = built && !away && (w_.now - m.greeted < 7 || dist < 150 * s);
    m.wave += ((hello ? 1.f : 0.f) - m.wave) * ease(dt, 0.18f);
    m.lean += ((built ? std::clamp(d.x / (900 * s), -0.10f, 0.10f) : 0.f) - m.lean) * ease(dt, 0.4f);

    for (int k = 0; k < 3; k++) {
        const float q = clamp01((m.t - start[k]) / roll);
        if (m.t < start[k]) break;
        // each ball rolls in along the drift, growing as it picks up snow, then hops into place
        const float e = q * q * (3 - 2 * q), from = x - 330 * s;
        const float r = R[k] * (0.35f + 0.65f * e);
        const float bx = mix(from, x, e) + (k ? m.lean * up[k] * 1.1f : 0);
        float by = ground - up[k];
        if (q < 1) {
            const int cc = std::clamp(int((bx - bar.x) / bar.cell), 0, bar.n - 1);
            const float low = bar.y - bar.h[cc] - r * 0.8f;
            const float jump = sstep(0.86f, 1, q);
            by = mix(low, ground - up[k], jump) - (k ? std::sin(jump * PI) * 14 * s : 0);
            if (jump <= 0 && w_.rng.chance(dt * 26)) {
                bar.h[cc] = std::max(2 * s, bar.h[cc] - 1.3f * s);
                w_.emit(DUST, bx - r, by + r * 0.7f, w_.rng.f(-50, 5) * s, -w_.rng.f(5, 40) * s, w_.rng.f(1.2f, 2.4f) * s, 0.6f, 0);
            }
        }
        const float rot = q < 1 ? (bx - x) / std::max(1.f, r) : 0;
        w_.sprite(w_.back, SP_BALL, bx, by, r * 2.2f, rot * (q < 1 ? 1.f : 0.f) + m.lean, 1, depth, 0.4f);
    }
    const float hx = x + m.lean * up[2] * 1.1f, hy = ground - up[2];
    const float hx1 = x + m.lean * up[1] * 1.1f, hy1 = ground - up[1];
    auto pop = [&](float at) { return m.t > at ? std::min(1.f, (m.t - at) * 3.2f) : 0.f; };
    const float arms = pop(23.4f), face = pop(22.2f), scarf = pop(22.8f), hat = pop(24.f);
    if (arms > 0) {
        const float wag = m.wave * (0.95f + 0.38f * std::sin(w_.time * 9));
        // the right arm waves; pivot at the shoulder
        for (int side = -1; side <= 1; side += 2) {
            const float ang = side > 0 ? -0.05f - wag : 0.12f;
            const float L = 21 * s, cx = hx1 + float(side) * R[1] * 0.72f, cy = hy1 - R[1] * 0.18f;
            const float ca = std::cos(ang), sa = std::sin(ang);
            w_.sprite(w_.back, SP_ARM, cx + float(side) * (L * 0.44f * ca), cy + L * 0.44f * sa - 2.6f * s, L, ang * float(side), arms, depth, -0.3f, 0, side < 0);
        }
    }
    if (scarf > 0) w_.sprite(w_.back, SP_SCARF, hx + 1.2f * s, hy + R[2] * 1.0f, 23 * s, m.lean, scarf, depth);
    if (face > 0) w_.sprite(w_.back, SP_FACE, hx + std::clamp(d.x / (220 * s), -1.f, 1.f) * 1.7f * s, hy, R[2] * 2.2f, m.lean, face, depth);
    if (hat > 0) {
        const float drop = (1 - hat) * (1 - hat) * 16 * s;
        w_.sprite(w_.back, SP_HAT, hx + 0.8f * s, hy - R[2] * 1.12f - drop, 19 * s, m.lean - 0.12f, hat, depth, 0.3f);
    }
}

// ------------------------------------------------------------------ the bird

bool Life::birdSpot(HWND& h, float& lx) {
    struct Spot { HWND h; float x, score; } best{nullptr, 0, -1};
    for (auto& L : w_.ledges) {
        const float s = L->s;
        if (!L->can || L->away || L->peak < 5 * s || L->w < 170 * s) continue;
        if (std::fabs(L->vx) + std::fabs(L->vy) > 3) continue;
        for (int k = 0; k < 7; k++) {
            const float x = w_.rng.f(38 * s, L->w - 38 * s);
            const int c = int(x / L->cell), r = int(26 * s / L->cell);
            bool ok = true;
            for (int i = std::max(0, c - r); i <= std::min(L->n - 1, c + r); i++) ok &= L->open[size_t(i)] && L->h[i] > 3 * s;
            const float sx = L->x + x, sy = L->y - L->h[c];
            const Monitor* m = w_.desk.monitorAt(sx, sy);
            if (!ok || !m || sy - float(m->rc.top) < 44 * s) continue;
            const float away = len(w_.cur - V2{sx, sy});
            if (away < 230 * s) continue;
            // windows are nicer than the taskbar; the screen you look at is nicer than the other
            float score = w_.rng.f() + (L->bar ? 0.f : 1.4f) + (m == w_.desk.monitorAt(w_.cur.x, w_.cur.y) ? 0.9f : 0.f);
            if (L->bar && std::fabs(sx - (L->x + L->w - 232 * s)) < 70 * s) score -= 2;  // that is where the tree stands
            if (score > best.score) best = {L->hwnd, x, score};
        }
    }
    h = best.h, lx = best.x;
    return best.h != nullptr;
}

void Life::birdFlee(V2 from, bool fright) {
    Bird& b = bird_;
    const Monitor* m = w_.desk.monitorAt(b.p.x, b.p.y);
    const float s = m ? m->scale : 1;
    const float dir = b.p.x >= from.x ? 1.f : -1.f;
    b.face = dir;
    b.v = {dir * (fright ? 240.f : 130.f) * s, -(fright ? 250.f : 170.f) * s};
    if (b.st == PERCHED)
        for (int i = 0; i < (fright ? 12 : 6); i++)
            w_.emit(DUST, b.p.x + w_.rng.f(-8, 8) * s, b.p.y - 1, w_.rng.f(-80, 80) * s - dir * 30 * s, -w_.rng.f(5, 70) * s, w_.rng.f(1.2f, 2.8f) * s, w_.rng.f(0.4f, 0.9f), 0).vol = 0;
    b.st = LEAVING;
    b.t = 0;
}

void Life::birdStep(float dt) {
    Bird& b = bird_;
    World& w = w_;
    Ledge* L = b.host ? w.findLedge(b.host) : nullptr;
    const float s = L ? L->s : 1.f;
    auto groundY = [&](float lx) {
        const int c = std::clamp(int(lx / L->cell), 0, L->n - 1);
        return L->y - L->h[c];
    };
    b.flap = std::fmod(b.flap + dt, 95.f);  // 95 s = a whole number of wing beats and of bursts
    switch (b.st) {
        case AWAY: {
            if (w.now < b.next) return;
            if (!birdSpot(b.host, b.lx)) {
                b.next = w.now + 3;
                return;
            }
            L = w.findLedge(b.host);
            const float tx = L->x + b.lx, ty = groundY(b.lx);
            const Monitor* m = w.desk.monitorAt(tx, ty);
            const float left = float(m->rc.left), right = float(m->rc.right);
            const bool fromLeft = tx - left > right - tx ? w.rng.chance(0.3f) : w.rng.chance(0.7f);
            b.from = {fromLeft ? left - 40 * L->s : right + 40 * L->s, std::max(float(m->rc.top) + 30 * L->s, ty - w.rng.f(120, 330) * L->s)};
            b.dur = std::clamp(std::fabs(tx - b.from.x) / (430 * L->s), 1.3f, 3.4f);
            b.t = 0, b.face = fromLeft ? 1.f : -1.f;
            b.hostX = L->x, b.hostY = L->y;
            b.p = b.from;
            b.st = COMING;
            break;
        }
        case COMING: {
            if (!L || !L->can || std::fabs(L->x - b.hostX) + std::fabs(L->y - b.hostY) > 2 || len(w.cur - b.p) < 60 * s ||
                len(w.cur - V2{L->x + b.lx, groundY(b.lx)}) < 110 * s) {
                birdFlee(w.cur, false);
                break;
            }
            b.t += dt / b.dur;
            const float q = std::min(1.f, b.t), e = 1 - (1 - q) * (1 - q);  // brakes before touching down
            const V2 to{L->x + b.lx, groundY(b.lx)}, via{to.x - b.face * 130 * s, to.y - 120 * s};
            const V2 p = b.from * ((1 - e) * (1 - e)) + via * (2 * e * (1 - e)) + to * (e * e);
            b.v = dt > 0 ? (p - b.p) * (1 / dt) : V2{};
            b.p = p;
            b.p.y += std::sin(b.t * b.dur * 5.2f) * 7 * s * (1 - q);
            if (q >= 1) {
                b.st = PERCHED;
                b.p = to;
                visits_++;
                b.until = w.now + w.rng.f(16, 42);
                b.act = w.now + w.rng.f(0.5f, 1.1f);
                b.peck = b.hops = 0, b.hop = 0, b.beat = 0;
                for (int i = 0; i < 7; i++)
                    w.emit(DUST, to.x + w.rng.f(-7, 7) * s, to.y - 1, w.rng.f(-70, 70) * s, -w.rng.f(5, 55) * s, w.rng.f(1.2f, 2.5f) * s, w.rng.f(0.3f, 0.8f), 0).vol = 0;
            }
            break;
        }
        case PERCHED: {
            if (!L || !L->can || L->away) {
                birdFlee({b.p.x - b.face, b.p.y}, true);
                break;
            }
            const bool moved = std::fabs(L->x - b.hostX) + std::fabs(L->y - b.hostY) > 1.5f;
            const float cd = len(w.cur - V2{b.p.x, b.p.y - 12 * s});
            const int c = std::clamp(int(b.lx / L->cell), 0, L->n - 1);
            const bool scared = cd < 62 * s || (cd < 135 * s && len(w.curV) > 160 * s);
            if (moved || scared || !L->open[size_t(c)]) {
                birdFlee(moved ? V2{b.p.x - b.face, b.p.y} : w.cur, true);
                break;
            }
            if (w.now > b.until) {
                birdFlee({b.p.x - b.face, b.p.y}, false);
                break;
            }
            if (b.hops > 0) {  // hop, hop
                b.hop += dt / 0.19f;
                const float q = std::min(1.f, b.hop);
                b.lx = mix(b.hopFrom, b.hopTo, q);
                b.p = {L->x + b.lx, mix(groundY(b.hopFrom), groundY(b.hopTo), q) - std::sin(q * PI) * 7.5f * s};
                if (q >= 1) {
                    const int cc = std::clamp(int(b.lx / L->cell), 1, L->n - 2);  // little feet leave little dents
                    L->h[cc] = std::max(1.5f * s, L->h[cc] - 1.9f * s);
                    L->h[cc - 1] = std::max(1.5f * s, L->h[cc - 1] - 0.7f * s);
                    L->h[cc + 1] = std::max(1.5f * s, L->h[cc + 1] - 0.7f * s);
                    if (--b.hops > 0) {
                        b.hop = -0.22f;
                        b.hopFrom = b.lx;
                        b.hopTo = b.lx + b.face * w.rng.f(9, 14) * s;
                        const int nc = int(b.hopTo / L->cell);
                        if (b.hopTo < 24 * s || b.hopTo > L->w - 24 * s || !L->open[size_t(std::clamp(nc, 0, L->n - 1))]) b.hops = 0;
                    }
                    b.act = w.now + w.rng.f(0.5f, 1.8f);
                }
                if (b.hop < 0) b.p.y = groundY(b.lx);
            } else {
                b.p = {L->x + b.lx, groundY(b.lx)};
                if (b.peck > 0) {
                    b.beat += dt;
                    if (b.beat > 0.34f) {
                        b.beat = 0, b.peck--;
                        w.emit(DUST, b.p.x + b.face * 13 * s, b.p.y - 1, b.face * w.rng.f(0, 50) * s, -w.rng.f(20, 60) * s, 1.8f * s, 0.4f, 0).vol = 0;
                        b.act = w.now + w.rng.f(0.6f, 1.6f);
                    }
                } else if (w.now > b.act) {
                    const float r = w.rng.f();
                    if (r < 0.30f) {
                        b.face = -b.face;
                        b.act = w.now + w.rng.f(0.35f, 1.5f);
                    } else if (r < 0.62f) {
                        b.peck = 2 + w.rng.i(3), b.beat = 0;
                    } else {
                        if (b.lx < 60 * s) b.face = 1;
                        if (b.lx > L->w - 60 * s) b.face = -1;
                        b.hops = 1 + w.rng.i(4), b.hop = 0;
                        b.hopFrom = b.lx, b.hopTo = std::clamp(b.lx + b.face * w.rng.f(9, 14) * s, 24 * s, L->w - 24 * s);
                    }
                }
            }
            break;
        }
        case LEAVING: {
            b.t += dt;
            b.v.x += b.face * 330 * dt;
            b.v.y += (std::sin(b.t * 5) * 120 - 60) * dt;
            b.v.y = std::max(b.v.y, -330.f);
            b.p = b.p + b.v * dt;
            const Monitor* m = w.desk.monitorAt(b.p.x, b.p.y);
            if (!m || b.t > 9) {
                bool visible = false;
                for (auto& q : w.desk.mons) visible |= b.p.x > float(q.rc.left) - 50 && b.p.x < float(q.rc.right) + 50 && b.p.y > float(q.rc.top) - 50 && b.p.y < float(q.rc.bottom) + 50;
                if (!visible || b.t > 9) {
                    b.st = AWAY, b.host = nullptr;
                    b.next = w.now + (g_life.birdAfter > 0 ? g_life.birdAfter : w.rng.f(45, 130));
                    return;
                }
            }
            break;
        }
    }
    birdDraw(dt);
}

void Life::birdDraw(float) {
    const Bird& b = bird_;
    if (b.st == AWAY) return;
    const Monitor* m = w_.desk.monitorAt(b.p.x, b.p.y);
    const float s = m ? m->scale : 1.f;
    const float W = 37 * s, H = W * 100 / 120;
    const bool flip = b.face < 0;
    if (b.st == PERCHED) {
        Ledge* L = w_.findLedge(b.host);
        const float depth = L ? w_.zDepth(float(L->z) - 0.6f) : 0.f;
        // a soft shadow on the snow
        w_.sprite(w_.front, SP_GLOW, b.p.x - 1 * s, b.p.y + 1.2f * s, 27 * s, 0, 0.55f, depth);
        GpuSprite& g = w_.front.back();
        g.hy *= 0.26f, g.r = 0.25f, g.g = 0.34f, g.b = 0.52f;
        const bool down = b.peck > 0 && b.beat < 0.18f;
        const float bob = b.hops > 0 ? 0 : 0.5f * s * std::sin(w_.time * 3.1f);
        w_.sprite(w_.front, down ? SP_BIRD_PECK : SP_BIRD_STAND, b.p.x, b.p.y - H * 0.455f + (down ? 0.f : bob * 0.4f), W, 0, 1, depth, -0.42f, 0, flip);
        return;
    }
    // wing beats in bursts, with short glides in between
    const bool hard = b.st == LEAVING || b.t > 0.72f;
    const float cyc = std::fmod(b.flap, 0.95f);
    static const int beat[4] = {SP_BIRD_UP, SP_BIRD_MID, SP_BIRD_DOWN, SP_BIRD_MID};
    const int pose = (hard || cyc < 0.62f) ? beat[int(b.flap * 40) & 3] : SP_BIRD_MID;
    float tilt = std::atan2(b.v.y, std::fabs(b.v.x) + 60) * 0.5f;
    if (b.st == COMING && b.t > 0.8f) tilt -= (b.t - 0.8f) * 3.2f;  // flares up to brake
    w_.sprite(w_.front, pose, b.p.x, b.p.y - H * 0.42f, W * 1.06f, flip ? -tilt : tilt, 1, 0, -0.42f, 0, flip);
}

// ------------------------------------------------------------------ the pointer

void Life::capStep(float dt) {
    static const HCURSOR arrow = LoadCursorW(nullptr, IDC_ARROW);
    static const float base = [] {  // the pointer size chosen in Settings
        DWORD v = 32, n = sizeof v;
        RegGetValueW(HKEY_CURRENT_USER, L"Control Panel\\Cursors", L"CursorBaseSize", RRF_RT_REG_DWORD, nullptr, &v, &n);
        return float(std::clamp<DWORD>(v, 32, 256)) / 32.f;
    }();
    const Monitor* m = w_.desk.monitorAt(w_.cur.x, w_.cur.y);
    if (!m || m->covered) return void(cap_ = 0);
    const float s = m->scale * base;
    const double still = w_.now - w_.curMoved;
    bool rests = false;
    if (still > g_life.capAfter) {
        CURSORINFO ci{};
        ci.cbSize = sizeof ci;
        rests = GetCursorInfo(&ci) && (ci.flags & CURSOR_SHOWING) && ci.hCursor == arrow;  // not a text caret, not hidden
    }
    if (rests) cap_ = std::min(1.f, cap_ + dt / 22 * w_.hurry);
    // little heaps along the upper edge of the arrow
    static const float heap[6][3] = {{0.5f, -1.4f, 2.5f}, {2.8f, 0.0f, 3.1f}, {5.4f, 2.4f, 3.4f}, {8.0f, 5.0f, 3.1f}, {10.4f, 7.6f, 2.5f}, {12.2f, 9.8f, 1.7f}};
    if (cap_ > 0 && !rests) {
        for (auto& h : heap)
            for (int k = 0; k < 3; k++) {
                Bit& b = w_.emit(k ? DUST : CLOD, w_.curPrev.x + h[0] * s + w_.rng.f(-2, 2) * s, w_.curPrev.y + h[1] * s, w_.curV.x * w_.rng.f(0.1f, 0.35f) + w_.rng.f(-45, 45) * s,
                                 w_.curV.y * 0.15f - w_.rng.f(10, 90) * s, (k ? w_.rng.f(1.4f, 2.8f) : h[2] * 1.4f * cap_) * s, k ? 0.9f : 4.f, 0);
                b.vol = k ? 1.f : 5 * s * s;
            }
        cap_ = 0;
    }
    if (cap_ <= 0) return;
    for (int i = 0; i < 6; i++) {
        const float r = heap[i][2] * sstep(0.05f * float(i), 0.55f + 0.08f * float(i), cap_) * s;
        if (r > 0.3f * s) w_.sprite(w_.front, SP_CLOD0 + i, w_.cur.x + heap[i][0] * s, w_.cur.y + heap[i][1] * s, r * 2.5f, 0, 1, 0, 0.5f);
    }
}

// ------------------------------------------------------------------ the sleigh

void Life::sleighStep(float dt, const SYSTEMTIME& st) {
    auto& q = sleigh_;
    const bool tonight = st.wMonth == 12 && ((st.wDay == 24 && st.wHour >= 16) || (st.wDay == 25));
    if (q.t < 0) {
        if (!tonight) return;
        if (q.next == 0) q.next = w_.now + 14;
        if (w_.now < q.next) return;
        q.t = 0, q.dir = w_.rng.chance(0.5f) ? 1.f : -1.f, q.y = w_.rng.f(0.10f, 0.22f);
    }
    const Monitor* m = nullptr;
    for (auto& k : w_.desk.mons)
        if (k.primary) m = &k;
    if (!m || m->covered) return;
    q.t += dt;
    const float s = m->scale, W = float(m->rc.right - m->rc.left), span = W + 640 * s;
    const float speed = 150 * s, go = q.t * speed;
    if (go > span + 260 * s) {
        q.t = -1, q.next = w_.now + w_.rng.f(500, 1100);
        return;
    }
    const float head = q.dir > 0 ? float(m->rc.left) - 60 * s + go : float(m->rc.right) + 60 * s - go;
    auto path = [&](float x) { return float(m->rc.top) + q.y * float(m->rc.bottom - m->rc.top) + 26 * s * std::sin(x / (190 * s)) + 9 * s * std::sin(x / (71 * s)); };
    const bool flip = q.dir < 0;
    float px = head, py = path(head);
    for (int k = 0; k < 5; k++) {
        const bool cart = k == 4;
        const float x = head - q.dir * (float(k) * 37 + (cart ? 16 : 0)) * s, y = path(x);
        const float tilt = std::atan2(path(x + 6 * s) - path(x - 6 * s), 12 * s);
        if (k > 0) {  // reins
            const float dx = px - x, dy = py - y, l = std::sqrt(dx * dx + dy * dy);
            w_.sprite(w_.front, SP_DOT, (px + x) / 2, (py + y) / 2, l, std::atan2(dy, dx), 0.5f, 0);
            GpuSprite& g = w_.front.back();
            g.hy = 0.7f * s, g.r = 1, g.g = 0.85f, g.b = 0.6f, g.lit = 0;
        }
        const int spr = cart ? SP_SLEIGH : (int(w_.time * 5.2f + float(k) * 0.5f) & 1) ? SP_DEER_A : SP_DEER_B;
        w_.sprite(w_.front, SP_GLOW, x, y, (cart ? 110 : 62) * s, 0, 0.20f, 0, 0, 1);
        w_.front.back().r = 1, w_.front.back().g = 0.72f, w_.front.back().b = 0.35f;
        w_.sprite(w_.front, spr, x, y, (cart ? 56 : 33) * s, tilt, 1, 0, 0.3f, 0, flip);
        w_.front.back().lit = 0;
        if (k == 0) {  // the one with the nose
            const float nx = x + q.dir * 11 * s, ny = y - 7 * s + tilt * q.dir * 11 * s;
            w_.sprite(w_.front, SP_GLOW, nx, ny, 22 * s, 0, 0.9f, 0, 0, 1);
            w_.front.back().r = 1, w_.front.back().g = 0.15f, w_.front.back().b = 0.12f;
        }
        if (cart)
            for (int i = w_.rng.poisson(95, dt); i > 0; i--) {
                Bit& b = w_.emit(SPARK, x - q.dir * w_.rng.f(10, 34) * s, y + w_.rng.f(4, 18) * s, -q.dir * w_.rng.f(0, 40) * s, w_.rng.f(-12, 22) * s, w_.rng.f(2.4f, 6) * s, w_.rng.f(0.8f, 2.6f), 0);
                b.r = 1, b.g = w_.rng.f(0.72f, 0.95f), b.b = w_.rng.f(0.35f, 0.75f);
            }
        px = x, py = y;
    }
}

// ------------------------------------------------------------------ New Year

// Samples a word into points, so that a cloud of flakes can spell it.
void Life::spell(const std::wstring& text, V2 centre, float height) {
    const int H = 150, W = 190 * int(std::max<size_t>(text.size(), 1)) + 60;
    BITMAPINFO bi{};
    bi.bmiHeader.biSize = sizeof bi.bmiHeader;
    bi.bmiHeader.biWidth = W, bi.bmiHeader.biHeight = -H;
    bi.bmiHeader.biPlanes = 1, bi.bmiHeader.biBitCount = 32;
    void* px = nullptr;
    HDC dc = CreateCompatibleDC(nullptr);
    HBITMAP bm = CreateDIBSection(dc, &bi, DIB_RGB_COLORS, &px, nullptr, 0);
    if (!bm) {
        DeleteDC(dc);
        return;
    }
    HGDIOBJ ob = SelectObject(dc, bm);
    HFONT f = CreateFontW(-H + 14, 0, 0, 0, FW_BOLD, 0, 0, 0, DEFAULT_CHARSET, 0, 0, ANTIALIASED_QUALITY, 0, L"Segoe UI");
    HGDIOBJ of = SelectObject(dc, f);
    SetBkMode(dc, TRANSPARENT);
    SetTextColor(dc, RGB(255, 255, 255));
    RECT r{0, 0, W, H};
    DrawTextW(dc, text.c_str(), int(text.size()), &r, DT_CENTER | DT_VCENTER | DT_SINGLELINE | DT_NOPREFIX);
    GdiFlush();
    std::vector<V2> pts;
    const uint32_t* q = static_cast<const uint32_t*>(px);
    const int step = 5;
    for (int y = step / 2; y < H; y += step)
        for (int x = step / 2 + ((y / step) & 1) * step / 2; x < W; x += step)
            if ((q[y * W + x] & 0xFF) > 120) pts.push_back({(float(x) - float(W) / 2) / float(H) * height, (float(y) - float(H) / 2) / float(H) * height});
    SelectObject(dc, of), SelectObject(dc, ob);
    DeleteObject(f), DeleteObject(bm), DeleteDC(dc);
    if (pts.empty()) return;
    for (size_t i = pts.size(); i > 1; i--) std::swap(pts[i - 1], pts[size_t(w_.rng.i(int(i)))]);
    // Existing flakes fly over to the new shape; missing ones join from around it.
    const size_t had = sign_.size();
    if (sign_.size() < pts.size()) sign_.resize(pts.size());
    for (size_t i = 0; i < sign_.size(); i++) {
        Mote& m = sign_[i];
        if (i >= had) {
            const float a = w_.rng.f(0, 2 * PI), d = height * w_.rng.f(0.7f, 1.9f);
            m.p = centre + V2{std::cos(a) * d, std::sin(a) * d * 0.7f};
            m.v = {};
            m.hue = w_.rng.f(), m.tw = w_.rng.f(0, 2 * PI);
        }
        m.to = centre + pts[i % pts.size()];
    }
    signText_ = text;
}

void Life::burst(V2 p, int color, float k) {
    const Monitor* m = w_.desk.monitorAt(p.x, p.y);
    const float s = m ? m->scale : 1;
    const float* h = HUES[color % 6];
    const float* h2 = HUES[(color + 1 + w_.rng.i(4)) % 6];
    const int kind = w_.rng.i(3), n = int(125 * k);
    for (int i = 0; i < n; i++) {
        const float a = w_.rng.f(0, 2 * PI), v = kind == 1 ? 1.f : std::sqrt(w_.rng.f(0.04f, 1));
        const float sp = (kind == 2 ? 250.f : 320.f) * k * s * v;
        Bit& b = w_.emit(SPARK, p.x, p.y, std::cos(a) * sp, std::sin(a) * sp * (kind == 1 ? 0.62f : 1) - 30 * s, w_.rng.f(4.5f, 8.5f) * s, w_.rng.f(1.1f, kind == 2 ? 2.9f : 2.0f), 0);
        const float* c = w_.rng.chance(0.28f) ? h2 : h;
        b.r = c[0], b.g = c[1], b.b = c[2];
    }
    flashes_.push_back({p, 0, h[0], h[1], h[2]});
}

void Life::newYearStep(float dt, const SYSTEMTIME& st) {
    const Monitor* m = nullptr;
    for (auto& k : w_.desk.mons)
        if (k.primary) m = &k;
    if (!m) return;
    const float s = m->scale, W = float(m->rc.right - m->rc.left), H = float(m->rc.bottom - m->rc.top);
    const V2 centre{float(m->rc.left) + W * 0.5f, float(m->rc.top) + H * 0.30f};
    const float sec = clockSeconds(st);
    const bool eve = st.wMonth == 12 && st.wDay == 31 && sec >= 86400 - 10.2f;
    const bool day = st.wMonth == 1 && st.wDay == 1 && sec < 150;

    if (eve) {
        const int left = std::clamp(int(std::ceil(86400 - sec)), 1, 10);
        const std::wstring t = std::to_wstring(left);
        if (t != signText_) spell(t, centre, 230 * s);
    } else if (day && sec < 14) {
        const std::wstring t = std::to_wstring(st.wYear);
        if (t != signText_) {
            spell(t, centre, 250 * s);
            for (int i = 0; i < 3; i++) burst(centre + V2{(float(i) - 1) * 420 * s, w_.rng.f(-40, 60) * s}, i, 1.25f);
        }
    } else if (!signText_.empty()) {  // the year comes down as snow
        for (auto& q : sign_) {
            Bit& b = w_.emit(SPARK, q.p.x, q.p.y, q.v.x * 0.2f + w_.rng.f(-20, 20) * s, w_.rng.f(-20, 40) * s, w_.rng.f(3, 6) * s, w_.rng.f(1.5f, 3.4f), 0);
            b.r = 1, b.g = 0.86f, b.b = 0.55f;
        }
        sign_.clear();
        signText_.clear();
        signFade_ = 0;
    }

    if (!sign_.empty()) {
        signFade_ = std::min(1.f, signFade_ + dt * 2.2f);
        const bool gold = signText_.size() > 2;
        for (auto& q : sign_) {
            const V2 to = q.to + V2{std::sin(w_.time * 1.3f + q.tw) * 1.6f * s, std::cos(w_.time * 1.1f + q.tw * 2) * 1.6f * s};
            q.v = q.v + (to - q.p) * (46 * dt);
            q.v = q.v * std::exp(-dt * 9.5f);
            q.p = q.p + q.v * dt;
            const float tw = 0.76f + 0.24f * std::sin(w_.time * 5 + q.tw * 3);
            w_.sprite(w_.front, SP_DOT, q.p.x, q.p.y, (gold ? 7.4f : 6.6f) * s, 0, signFade_ * tw, 0, 0.5f);
            GpuSprite& g = w_.front.back();
            g.lit = 0;
            g.r = 1, g.g = gold ? mix(0.80f, 0.97f, q.hue) : 1, g.b = gold ? mix(0.35f, 0.72f, q.hue) : 1;
            if (q.hue > 0.72f) {
                w_.sprite(w_.front, SP_GLOW, q.p.x, q.p.y, 26 * s, 0, signFade_ * tw * 0.5f, 0, 0, 1);
                GpuSprite& l = w_.front.back();
                l.r = gold ? 1.f : 0.6f, l.g = gold ? 0.72f : 0.8f, l.b = gold ? 0.3f : 1.f;
            }
        }
    }

    if (day && sec < 120 && !m->covered && w_.now > nextRocket_) {
        nextRocket_ = w_.now + w_.rng.f(0.18f, sec < 40 ? 0.75f : 1.5f);
        const float x = float(m->rc.left) + W * w_.rng.f(0.08f, 0.92f);
        const float rise = H * w_.rng.f(0.52f, 0.80f), T = w_.rng.f(0.95f, 1.25f);
        rockets_.push_back({{x, float(m->work.bottom)}, {w_.rng.f(-50, 50) * s, -2 * rise / T}, T, w_.rng.i(6)});
        w_.puff(x, float(m->work.bottom) - 26 * s, 1.1f, 0);
    }
    for (size_t i = 0; i < rockets_.size();) {
        Rocket& r = rockets_[i];
        r.fuse -= dt;
        r.v.y *= std::exp(-dt * 1.9f);
        r.p = r.p + r.v * dt;
        Bit& b = w_.emit(SPARK, r.p.x + w_.rng.f(-1, 1) * s, r.p.y, w_.rng.f(-14, 14) * s, w_.rng.f(20, 70) * s, w_.rng.f(3, 5.5f) * s, w_.rng.f(0.25f, 0.6f), 0);
        b.r = 1, b.g = 0.78f, b.b = 0.45f;
        if (r.fuse <= 0) {
            burst(r.p, r.color, w_.rng.f(0.85f, 1.3f));
            rockets_[i] = rockets_.back();
            rockets_.pop_back();
        } else {
            i++;
        }
    }
    // every burst lights up the drifts below
    for (size_t i = 0; i < flashes_.size();) {
        Flash& f = flashes_[i];
        f.t += dt;
        const float k = std::exp(-f.t * 2.6f);
        if (k < 0.03f) {
            flashes_[i] = flashes_.back();
            flashes_.pop_back();
            continue;
        }
        if (w_.lights.size() < size_t(MAX_LIGHTS)) w_.lights.push_back({f.p.x, f.p.y, 560 * s, 0.75f * k, f.r, f.g, f.b});
        w_.sprite(w_.front, SP_GLOW, f.p.x, f.p.y, 620 * s, 0, 0.34f * k, 0, 0, 1);
        GpuSprite& g = w_.front.back();
        g.r = f.r, g.g = f.g, g.b = f.b;
        i++;
    }
}

std::string Life::describe() const {
    static const char* names[] = {"away", "coming", "perched", "leaving"};
    char b[320];
    snprintf(b, sizeof b, ",\"bird\":{\"st\":\"%s\",\"x\":%.0f,\"y\":%.0f,\"visits\":%d},\"tree\":{\"grow\":%.2f,\"lit\":%.1f,\"snow\":%.2f},\"man\":%.1f,\"wave\":%.2f,\"sleigh\":%.1f,\"sign\":%zu,\"rockets\":%zu,\"cap\":%.2f",
             names[bird_.st], bird_.p.x, bird_.p.y, visits_, tree_.grow, tree_.lit, tree_.snow, man_.t, man_.wave, sleigh_.t, sign_.size(), rockets_.size(), cap_);
    return b;
}
