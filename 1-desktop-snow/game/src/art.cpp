#include "art.h"

#include <d2d1.h>
#include <wincodec.h>

namespace {

// A float RGBA canvas (premultiplied) that ends up as one cell of the atlas.
struct Cell {
    int w, h;
    std::vector<float> p;
    Cell(int W, int H) : w(W), h(H), p(size_t(W) * size_t(H) * 4, 0.f) {}
    void set(int x, int y, float r, float g, float b, float a) {
        float* q = &p[(size_t(y) * size_t(w) + size_t(x)) * 4];
        q[0] = r * a, q[1] = g * a, q[2] = b * a, q[3] = a;
    }
};

struct Packer {
    Atlas& a;
    int x = 4, y = 4, row = 0;
    explicit Packer(Atlas& at) : a(at) { a.px.assign(size_t(a.w) * size_t(a.h), 0u); }
    void rect(int id, int w, int h, int& ox, int& oy) {
        if (x + w + 4 > a.w) x = 4, y += row + 8, row = 0;
        ox = x, oy = y;
        x += w + 8;
        row = std::max(row, h);
        SprRect& r = a.r[id];
        r.u0 = float(ox) / float(a.w), r.v0 = float(oy) / float(a.h);
        r.u1 = float(ox + w) / float(a.w), r.v1 = float(oy + h) / float(a.h);
        r.w = float(w), r.h = float(h);
    }
    void put(int id, const Cell& c) {
        int ox, oy;
        rect(id, c.w, c.h, ox, oy);
        for (int j = 0; j < c.h; j++)
            for (int i = 0; i < c.w; i++) {
                const float* q = &c.p[(size_t(j) * size_t(c.w) + size_t(i)) * 4];
                auto b8 = [](float v) { return uint32_t(clamp01(v) * 255.f + 0.5f); };
                a.px[size_t(oy + j) * size_t(a.w) + size_t(ox + i)] =
                    b8(q[2]) | b8(q[1]) << 8 | b8(q[0]) << 16 | b8(q[3]) << 24;
            }
    }
};

float segDist(V2 p, V2 a, V2 b, float& t) {
    const V2 ab = b - a, ap = p - a;
    t = clamp01((ap.x * ab.x + ap.y * ab.y) / std::max(1e-6f, ab.x * ab.x + ab.y * ab.y));
    return len(ap - ab * t);
}

// A six-fold crystal. No two seeds give the same one.
struct Crystal {
    struct Twig { float at, len, thick; };
    std::vector<Twig> twigs;
    float plate = 0, arm = 0.052f, tip = 0;

    explicit Crystal(uint32_t seed) {
        Rng r;
        r.s = seed * 7919u + 17u;
        for (int i = 0; i < 9; i++) r.u();
        const int n = 2 + r.i(3);
        for (int i = 0; i < n; i++) {
            const float at = 0.24f + 0.58f * (float(i) + r.f(0.25f, 0.75f)) / float(n);
            twigs.push_back({at, (1 - at) * r.f(0.42f, 0.86f) + 0.05f, r.f(0.036f, 0.05f)});
        }
        plate = r.chance(0.55f) ? r.f(0.13f, 0.27f) : 0;
        arm = r.f(0.044f, 0.062f);
        tip = r.chance(0.4f) ? r.f(0.06f, 0.10f) : 0;
    }

    // Signed distance in units of the radius.
    float dist(V2 p, float fat) const {
        const float r = len(p);
        float th = std::fmod(std::fabs(std::atan2(p.y, p.x)), PI / 3);
        if (th > PI / 6) th = PI / 3 - th;
        const V2 q{r * std::cos(th), r * std::sin(th)};
        float t = 0;
        float d = segDist(q, {0, 0}, {0.9f, 0}, t);
        d -= arm * fat * (1.15f - 0.55f * t);
        for (auto& w : twigs) {
            const V2 a{w.at, 0}, b{w.at + w.len * 0.5f, w.len * 0.866f};
            const float e = segDist(q, a, b, t);
            d = std::min(d, e - w.thick * fat * (1.1f - 0.5f * t));
        }
        if (plate > 0) {
            const float hex = q.x * 0.866f + q.y * 0.5f - plate;
            d = std::min(d, std::fabs(hex + 0.02f) - 0.025f * fat);
        }
        if (tip > 0) d = std::min(d, len(q - V2{0.86f, 0}) - tip);
        return d;
    }
};

Cell crystal(uint32_t seed, int N, float fat, float soft) {
    Crystal k(seed);
    Cell c(N, N);
    for (int j = 0; j < N; j++)
        for (int i = 0; i < N; i++) {
            const V2 p{(float(i) + 0.5f) / float(N) * 2 - 1, (float(j) + 0.5f) / float(N) * 2 - 1};
            const float d = k.dist(p * 1.12f, fat);
            const float glow = 0.30f * std::exp(-std::max(d, 0.f) * 14) * sstep(1.0f, 0.55f, len(p));
            const float a = std::max(sstep(soft, -soft, d), glow);
            c.set(i, j, 1, 1, 1, a);
        }
    return c;
}

// The same crystal far out of focus, for flakes that drift by close to the glass.
Cell softCrystal(uint32_t seed, int N) {
    Crystal k(seed);
    Cell c(N, N);
    for (int j = 0; j < N; j++)
        for (int i = 0; i < N; i++) {
            float sum = 0, wsum = 0;
            for (int q = 0; q < 72; q++) {  // golden-angle disc
                const float r = std::sqrt((float(q) + 0.5f) / 72.f) * 0.33f, a = float(q) * 2.39996f;
                const V2 p{(float(i) + 0.5f) / float(N) * 2 - 1 + r * std::cos(a), (float(j) + 0.5f) / float(N) * 2 - 1 + r * std::sin(a)};
                sum += sstep(0.03f, -0.03f, k.dist(p * 1.35f, 1.6f));
                wsum += 1;
            }
            const float rr = len(V2{(float(i) + 0.5f) / float(N) * 2 - 1, (float(j) + 0.5f) / float(N) * 2 - 1});
            c.set(i, j, 1, 1, 1, clamp01(sum / wsum * 1.25f + 0.22f * sstep(0.85f, 0.0f, rr)) * sstep(1.0f, 0.75f, rr));
        }
    return c;
}

Cell blob(int N, float hard) {
    Cell c(N, N);
    for (int j = 0; j < N; j++)
        for (int i = 0; i < N; i++) {
            const float r = len(V2{(float(i) + 0.5f) / float(N) * 2 - 1, (float(j) + 0.5f) / float(N) * 2 - 1});
            const float a = hard > 0 ? sstep(1.0f, hard, r) : std::pow(clamp01(1 - r), 2.2f);
            c.set(i, j, 1, 1, 1, a);
        }
    return c;
}

Cell cloud(int N, uint32_t seed) {
    Cell c(N, N);
    Rng r;
    r.s = seed;
    struct B { V2 p; float r, a; };
    std::vector<B> b;
    for (int i = 0; i < 16; i++) {
        const float an = 2.4f * float(i) + r.f(0, 0.8f), d = 0.52f * std::sqrt(float(i) / 16.f);
        b.push_back({{d * std::cos(an), d * std::sin(an)}, r.f(0.34f, 0.52f), r.f(0.14f, 0.34f)});
    }
    for (int j = 0; j < N; j++)
        for (int i = 0; i < N; i++) {
            const V2 p{(float(i) + 0.5f) / float(N) * 2 - 1, (float(j) + 0.5f) / float(N) * 2 - 1};
            float a = 0;
            for (auto& q : b) {
                const float t = clamp01(1 - len(p - q.p) / q.r);
                a += q.a * t * t * (3 - 2 * t);
            }
            c.set(i, j, 0.96f, 0.98f, 1, clamp01(a) * sstep(1, 0.7f, len(p)));
        }
    return c;
}

// Lumps and fluffy flakes: a handful of merged balls, optionally lit from above.
Cell lump(int N, uint32_t seed, bool lit) {
    Cell c(N, N);
    Rng r;
    r.s = seed * 2654435761u + 5u;
    for (int i = 0; i < 5; i++) r.u();
    struct B { V2 p; float r; };
    std::vector<B> b;
    const int n = lit ? 6 : 4;
    for (int i = 0; i < n; i++) {
        const float an = 2.4f * float(i) + r.f(0, 1.2f), d = r.f(0.08f, lit ? 0.30f : 0.28f);
        b.push_back({{d * std::cos(an), d * std::sin(an)}, r.f(0.27f, 0.42f)});
    }
    auto field = [&](V2 p) {
        float f = 0;
        for (auto& q : b) {
            const V2 d = p - q.p;
            f += std::exp(-(d.x * d.x + d.y * d.y) / (q.r * q.r) * 1.9f);
        }
        return f;
    };
    for (int j = 0; j < N; j++)
        for (int i = 0; i < N; i++) {
            const V2 p = V2{(float(i) + 0.5f) / float(N) * 2 - 1, (float(j) + 0.5f) / float(N) * 2 - 1} * (lit ? 0.66f : 0.72f);
            const float f = field(p);
            const float a = lit ? sstep(0.50f, 0.62f, f) : sstep(0.30f, 1.05f, f);
            const float edge = sstep(0.72f, 0.60f, len(p));
            if (!lit) {
                c.set(i, j, 1, 1, 1, a * edge);
                continue;
            }
            const float e = 0.03f;
            const float gx = field(p + V2{e, 0}) - field(p - V2{e, 0}), gy = field(p + V2{0, e}) - field(p - V2{0, e});
            const float g = std::sqrt(gx * gx + gy * gy) + 1e-4f;
            const float bulge = clamp01((f - 0.5f) / 1.1f);
            const float l = clamp01(0.62f + 0.42f * (gx * 0.45f + gy * 0.85f) / g * (1 - bulge * 0.75f) * std::min(1.f, g * 9) + 0.22f * bulge);
            c.set(i, j, mix(0.68f, 1.f, l), mix(0.77f, 1.f, l), mix(0.93f, 1.f, l), a * edge);
        }
    return c;
}


// ------------------------------------------------------------------ vector pictures

// A little SVG-ish canvas on Direct2D: paths are "M x y L x y C ... Q ... Z", absolute units.
class Canvas {
public:
    Canvas(int W, int H, float units) : w_(W), h_(H) {
        static ComPtr<ID2D1Factory> d2d;
        static ComPtr<IWICImagingFactory> wic;
        if (!d2d) D2D1CreateFactory(D2D1_FACTORY_TYPE_SINGLE_THREADED, d2d.GetAddressOf());
        if (!wic) CoCreateInstance(CLSID_WICImagingFactory, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&wic));
        d2d_ = d2d;
        if (!d2d || !wic || FAILED(wic->CreateBitmap(UINT(W), UINT(H), GUID_WICPixelFormat32bppPBGRA, WICBitmapCacheOnLoad, &bmp_))) return;
        d2d->CreateWicBitmapRenderTarget(bmp_.Get(), D2D1::RenderTargetProperties(), &rt_);
        if (!rt_) return;
        k_ = float(W) / units;
        rt_->BeginDraw();
        rt_->Clear(D2D1::ColorF(0, 0));
        rt_->SetTransform(D2D1::Matrix3x2F::Scale(k_, k_));
        D2D1_STROKE_STYLE_PROPERTIES sp = D2D1::StrokeStyleProperties(D2D1_CAP_STYLE_ROUND, D2D1_CAP_STYLE_ROUND, D2D1_CAP_STYLE_ROUND, D2D1_LINE_JOIN_ROUND);
        d2d->CreateStrokeStyle(sp, nullptr, 0, &round_);
    }
    void turn(float deg, float cx, float cy, float dx = 0, float dy = 0) {
        if (rt_) rt_->SetTransform(D2D1::Matrix3x2F::Rotation(deg, {cx, cy}) * D2D1::Matrix3x2F::Translation(dx, dy) * D2D1::Matrix3x2F::Scale(k_, k_));
    }
    void fill(const char* path, uint32_t rgb, float a = 1) {
        auto g = parse(path);
        auto b = solid(rgb, a);
        if (g && b) rt_->FillGeometry(g.Get(), b.Get());
    }
    void fill(const char* path, uint32_t top, uint32_t bottom, float y0, float y1) {
        auto g = parse(path);
        auto b = vertical(top, bottom, y0, y1);
        if (g && b) rt_->FillGeometry(g.Get(), b.Get());
    }
    void line(const char* path, float width, uint32_t rgb, float a = 1) {
        auto g = parse(path);
        auto b = solid(rgb, a);
        if (g && b) rt_->DrawGeometry(g.Get(), b.Get(), width, round_.Get());
    }
    void disc(float x, float y, float rx, float ry, uint32_t rgb, float a = 1) {
        if (auto b = solid(rgb, a)) rt_->FillEllipse(D2D1::Ellipse({x, y}, rx, ry), b.Get());
    }
    void ball(float x, float y, float r, uint32_t lit, uint32_t dark) {  // shaded from the upper left
        if (!rt_) return;
        D2D1_GRADIENT_STOP st[3] = {{0, D2D1::ColorF(lit)}, {0.55f, D2D1::ColorF(lit)}, {1, D2D1::ColorF(dark)}};
        ComPtr<ID2D1GradientStopCollection> c;
        ComPtr<ID2D1RadialGradientBrush> b;
        rt_->CreateGradientStopCollection(st, 3, &c);
        rt_->CreateRadialGradientBrush(D2D1::RadialGradientBrushProperties({x, y}, {-r * 0.35f, -r * 0.45f}, r * 1.25f, r * 1.25f), c.Get(), &b);
        if (b) rt_->FillEllipse(D2D1::Ellipse({x, y}, r, r), b.Get());
    }
    Cell done() {
        Cell c(w_, h_);
        if (!rt_ || FAILED(rt_->EndDraw())) return c;
        std::vector<uint8_t> px(size_t(w_) * size_t(h_) * 4);
        if (FAILED(bmp_->CopyPixels(nullptr, UINT(w_) * 4, UINT(px.size()), px.data()))) return c;
        for (size_t i = 0; i < size_t(w_) * size_t(h_); i++) {
            c.p[i * 4 + 0] = float(px[i * 4 + 2]) / 255.f;
            c.p[i * 4 + 1] = float(px[i * 4 + 1]) / 255.f;
            c.p[i * 4 + 2] = float(px[i * 4 + 0]) / 255.f;
            c.p[i * 4 + 3] = float(px[i * 4 + 3]) / 255.f;
        }
        return c;
    }

private:
    ComPtr<ID2D1SolidColorBrush> solid(uint32_t rgb, float a) {
        ComPtr<ID2D1SolidColorBrush> b;
        if (rt_) rt_->CreateSolidColorBrush(D2D1::ColorF(rgb, a), &b);
        return b;
    }
    ComPtr<ID2D1LinearGradientBrush> vertical(uint32_t top, uint32_t bottom, float y0, float y1) {
        ComPtr<ID2D1LinearGradientBrush> b;
        if (!rt_) return b;
        D2D1_GRADIENT_STOP st[2] = {{0, D2D1::ColorF(top)}, {1, D2D1::ColorF(bottom)}};
        ComPtr<ID2D1GradientStopCollection> c;
        rt_->CreateGradientStopCollection(st, 2, &c);
        rt_->CreateLinearGradientBrush(D2D1::LinearGradientBrushProperties({0, y0}, {0, y1}), c.Get(), &b);
        return b;
    }
    ComPtr<ID2D1PathGeometry> parse(const char* s) {
        ComPtr<ID2D1PathGeometry> g;
        ComPtr<ID2D1GeometrySink> k;
        if (!rt_ || FAILED(d2d_->CreatePathGeometry(&g)) || FAILED(g->Open(&k))) return nullptr;
        k->SetFillMode(D2D1_FILL_MODE_WINDING);
        bool open = false;
        auto num = [&] {
            char* e;
            float v = strtof(s, &e);
            s = e;
            return v;
        };
        auto pt = [&] {
            float x = num(), y = num();
            return D2D1::Point2F(x, y);
        };
        while (*s) {
            const char c = *s;
            if (c == ' ' || c == ',' || c == '\n') {
                s++;
                continue;
            }
            s++;
            if (c == 'M') {
                if (open) k->EndFigure(D2D1_FIGURE_END_OPEN);
                k->BeginFigure(pt(), D2D1_FIGURE_BEGIN_FILLED), open = true;
            } else if (c == 'L') {
                k->AddLine(pt());
            } else if (c == 'C') {
                D2D1_BEZIER_SEGMENT b;
                b.point1 = pt(), b.point2 = pt(), b.point3 = pt();
                k->AddBezier(b);
            } else if (c == 'Q') {
                D2D1_QUADRATIC_BEZIER_SEGMENT b;
                b.point1 = pt(), b.point2 = pt();
                k->AddQuadraticBezier(b);
            } else if (c == 'Z') {
                k->EndFigure(D2D1_FIGURE_END_CLOSED), open = false;
            }
        }
        if (open) k->EndFigure(D2D1_FIGURE_END_OPEN);
        k->Close();
        return g;
    }

    int w_, h_;
    float k_ = 1;
    ComPtr<ID2D1Factory> d2d_;
    ComPtr<IWICBitmap> bmp_;
    ComPtr<ID2D1RenderTarget> rt_;
    ComPtr<ID2D1StrokeStyle> round_;
};

// A different visitor every winter.
struct Plumage {
    uint32_t breast, breastLow, belly, back, cap, cheek, wing, bar, beak;
    bool crest;
};
const Plumage BIRDS[] = {
    {0xE4503C, 0xEE7458, 0xF5F1EE, 0x9CA9BC, 0x23252F, 0xE4503C, 0x2C303D, 0xEEF2F7, 0x2E3038, false},  // 2026 bullfinch
    {0xEC7A2C, 0xF0965A, 0xF4EFE7, 0x8F7A5E, 0x8F7A5E, 0xEC7A2C, 0x75634C, 0xA28C70, 0x3A322B, false},  // 2027 robin
    {0xF7D23F, 0xF9E07A, 0xFBF3C4, 0x86A673, 0x3D80D6, 0xFFFFFF, 0x3E72C0, 0xFFFFFF, 0x2B2F38, false},  // 2028 blue tit
    {0xD9272C, 0xE04440, 0xE25A50, 0xB02227, 0xD9272C, 0x241A1C, 0x8E1B20, 0xB53034, 0xF1893A, true},   // 2029 cardinal
    {0xCDA78E, 0xDDC2AC, 0xEFE4D6, 0xA88A76, 0xC48F6C, 0xCDA78E, 0x494A54, 0xF6D24A, 0x25252B, true},   // 2030 waxwing
};

void birdBody(Canvas& c, const Plumage& b) {
    c.fill("M 35 64 L 9 83 L 17 90 L 43 78 Z", b.wing);
    c.fill("M 35 62 C 33 40 52 25 69 25 C 88 25 97 42 95 58 C 92 77 76 87 60 87 C 45 87 36 79 35 62 Z", b.breast, b.breastLow, 30, 86);
    c.fill("M 37 70 C 40 81 50 88 64 87 C 68 86 70 85 72 84 C 60 80 50 74 37 70 Z", b.belly);
    c.fill("M 35 64 C 33 40 52 24 70 25 C 66 38 58 50 47 61 C 42 67 37 70 35 64 Z", b.back);
    c.fill("M 40 52 C 48 41 63 41 69 50 C 63 65 46 77 24 82 C 29 71 34 60 40 52 Z", b.wing);
    c.fill("M 47 58 C 53 55 60 54 66 53 L 63 59 C 56 60 50 62 44 65 Z", b.bar);
    if (b.crest) c.fill("M 64 22 C 62 12 58 6 52 2 C 64 3 76 6 84 13 Z", b.cap);
    c.disc(77, 30, 17.5f, 17, b.cheek);
    c.fill("M 59 28 C 60 15 70 10 79 11 C 90 12 97 20 97 30 C 92 27 88 28 85 32 C 79 25 69 23 59 28 Z", b.cap);
    c.fill("M 92 26 L 105 32 L 92 38 C 88 35 88 29 92 26 Z", b.beak);
    c.disc(84.5f, 26.5f, 3.2f, 3.2f, 0x0B0B0E);
    c.disc(85.6f, 25.4f, 1.2f, 1.2f, 0xFFFFFF);
}
void birdLegs(Canvas& c) {
    c.line("M 57 84 L 56 96 M 56 96 L 63 97.5 M 56 96 L 51 97.5", 2.4f, 0x5B4638);
    c.line("M 67 84 L 67 96 M 67 96 L 74 97.5 M 67 96 L 62 97.5", 2.4f, 0x6B5344);
}
void birdFlying(Canvas& c, const Plumage& b, int wing) {
    const char* far_[3] = {"M 72 44 C 70 28 62 14 50 4 C 48 22 50 36 58 48 Z", "M 72 46 C 64 36 50 28 34 26 C 42 38 52 48 62 52 Z", "M 72 52 C 74 66 68 80 56 90 C 52 76 54 62 60 52 Z"};
    const char* near_[3] = {"M 70 47 C 64 30 48 12 28 2 C 30 21 36 38 47 53 C 55 58 68 56 70 47 Z", "M 71 49 C 58 40 38 33 14 35 C 25 45 40 55 54 59 C 65 61 73 57 71 49 Z", "M 71 51 C 67 67 54 85 37 97 C 35 82 38 66 47 52 C 55 43 69 42 71 51 Z"};
    const char* bar[3] = {"M 62 41 C 54 36 46 33 38 32 L 40 38 C 48 40 56 43 62 47 Z", "M 60 47 C 50 43 40 41 31 41 L 37 46 C 45 47 54 50 60 53 Z", "M 62 58 C 56 64 48 68 40 70 L 41 64 C 48 61 55 57 60 52 Z"};
    c.fill(far_[wing], b.wing, 0.92f);
    c.fill("M 31 55 L 5 57 L 6 67 L 33 66 Z", b.wing);
    c.fill("M 27 60 C 32 46 50 40 69 40 C 85 40 94 46 93 54 C 90 65 76 71 58 71 C 43 71 31 68 27 60 Z", b.breast, b.breastLow, 42, 70);
    c.fill("M 31 64 C 42 71 56 72 66 70 C 56 65 44 62 31 64 Z", b.belly);
    c.fill("M 27 60 C 32 46 50 39 72 39 C 63 49 46 57 27 60 Z", b.back);
    if (b.crest) c.fill("M 76 34 C 72 27 66 22 58 20 C 70 19 82 22 90 30 Z", b.cap);
    c.disc(87, 45, 13.5f, 13, b.cheek);
    c.fill("M 73 43 C 73 33 81 29 89 30 C 97 31 102 37 102 44 C 98 42 95 42 92 45 C 88 39 80 38 73 43 Z", b.cap);
    c.fill("M 98 41 L 110 46 L 98 51 C 95 48 95 44 98 41 Z", b.beak);
    c.disc(92.5f, 41.5f, 2.8f, 2.8f, 0x0B0B0E);
    c.disc(93.4f, 40.6f, 1.f, 1.f, 0xFFFFFF);
    c.fill(near_[wing], b.wing);
    c.fill(bar[wing], b.bar);
}

// The fir: tiers of drooping boughs. `snow` paints only what lies on them.
Cell fir(bool snow) {
    Canvas c(200, 280, 200);
    if (!snow) c.fill("M 92 236 L 108 236 L 111 279 L 89 279 Z", 0x6B4A34, 0x4A3224, 250, 279);
    Rng r;
    r.s = 20261201u;
    char buf[1400];
    for (int k = 4; k >= 0; k--) {
        const float top = 14.f + 36.f * float(k), bot = top + 70 + 5.f * float(k), half = 30.f + 14.5f * float(k);
        const int teeth = 3 + k;
        std::string p;
        auto add = [&](const char* f, float a, float b, float d = 0, float e = 0) {
            snprintf(buf, sizeof buf, f, double(a), double(b), double(d), double(e));
            p += buf;
        };
        if (!snow) {
            add("M %g %g ", 100, top);
            add("Q %g %g %g %g ", 100 + half * 0.30f, top + (bot - top) * 0.55f, 100 + half, bot - 7);
            for (int i = 0; i < teeth; i++) {  // needles hang in soft points
                const float x0 = 100 + half - 2 * half * float(i) / float(teeth), x1 = 100 + half - 2 * half * float(i + 1) / float(teeth);
                const float sag = 9.f * (1 - std::pow((x0 + x1 - 200) / (2 * half), 2.f));
                add("Q %g %g %g %g ", (x0 + x1) * 0.5f + 5, bot + 10 + sag, x1 + (i + 1 < teeth ? 1.5f : 0.f), bot - 7 + (i + 1 < teeth ? sag + r.f(-1, 2) : 0.f));
            }
            add("Q %g %g %g %g Z", 100 - half * 0.30f, top + (bot - top) * 0.55f, 100, top);
            c.fill(p.c_str(), 0x2F7A57, 0x15402F, top, bot + 10);
            p.clear();  // the right side is in shade
            add("M %g %g ", 100, top);
            add("Q %g %g %g %g ", 100 + half * 0.30f, top + (bot - top) * 0.55f, 100 + half, bot - 7);
            add("Q %g %g %g %g ", 100 + half * 0.6f, bot + 6, 100 + half * 0.30f, bot + 4);
            add("Q %g %g %g %g Z", 100 + half * 0.22f, top + (bot - top) * 0.6f, 100, top);
            c.fill(p.c_str(), 0x0B2A20, 0.42f);
        } else {
            // icing along both shoulders, thicker at the tips, with a wavy underside
            for (int side = -1; side <= 1; side += 2) {
                const float S = float(side);
                p.clear();
                add("M %g %g ", 100 + S * 1, top + (k ? 22.f : -3.f));
                add("Q %g %g %g %g ", 100 + S * half * 0.30f, top + (bot - top) * 0.55f - 4, 100 + S * (half + 1), bot - 11);
                add("Q %g %g %g %g ", 100 + S * (half + 3), bot - 4, 100 + S * (half - 6), bot - 5);
                add("Q %g %g %g %g ", 100 + S * half * 0.84f, bot - 13, 100 + S * half * 0.74f, bot - 12);
                add("Q %g %g %g %g ", 100 + S * half * 0.62f, bot - 12, 100 + S * half * 0.55f, bot - 23);
                add("Q %g %g %g %g ", 100 + S * half * 0.42f, bot - 22, 100 + S * half * 0.30f, bot - 38);
                add("Q %g %g %g %g Z", 100 + S * half * 0.15f, top + (bot - top) * 0.36f, 100 + S * 1, top + (k ? 24.f : 9.f));
                c.fill(p.c_str(), 0xFFFFFF, side < 0 ? 0xE3ECFA : 0xC9D8F0, top, bot);
            }
        }
    }
    return c.done();
}

Cell deer(bool gather) {
    Canvas c(240, 200, 120);
    const uint32_t G = 0xFFD58A, D = 0xE9A84C;
    c.line(gather ? "M 62 58 L 57 72 L 49 78 M 36 58 L 43 70 L 52 74" : "M 62 58 L 77 72 L 88 77 M 36 58 L 23 72 L 12 77", 4.2f, D);
    c.fill("M 24 50 C 26 40 44 38 60 40 C 70 40 76 46 72 54 C 66 62 46 62 34 61 C 26 60 23 56 24 50 Z", G);
    c.line("M 68 46 L 80 28", 10.5f, G);
    c.line("M 81 25 L 92 28", 9.f, G);
    c.line("M 78 24 L 71 20", 3.2f, G);
    c.line("M 25 48 L 19 43", 4.f, G);
    c.line("M 80 21 C 78 12 72 8 66 8 M 77 13 L 76 4 M 82 20 C 84 12 88 8 94 6 M 85 13 L 86 4", 2.6f, G);
    c.line(gather ? "M 66 57 L 71 70 L 62 79 M 32 57 L 38 71 L 48 79" : "M 66 57 L 83 67 L 96 65 M 32 57 L 17 67 L 5 64", 4.4f, G);
    return c.done();
}

Cell sleigh() {
    Canvas c(300, 200, 150);
    const uint32_t G = 0xFFD58A, D = 0xE9A84C;
    c.disc(44, 38, 21, 20, D);
    c.fill("M 40 22 L 34 10 L 46 14 L 54 9 L 52 23 Z", D);
    c.disc(86, 46, 15, 17, G);
    c.disc(90, 25, 9, 9, G);
    c.fill("M 101 21 C 99 8 86 4 75 9 L 64 13 L 76 17 C 79 18 80 21 80 25 C 87 20 95 19 101 21 Z", D);
    c.disc(63, 14, 4.5f, 4.5f, 0xFFF3D6);
    c.line("M 81 24 Q 91 18 101 22", 3.6f, 0xFFF3D6);
    c.line("M 92 42 L 112 46", 6.f, G);
    c.fill("M 12 42 C 14 72 28 78 58 78 L 104 78 C 122 78 130 64 126 48 C 118 60 102 62 88 60 C 70 58 60 52 54 44 C 42 48 24 46 12 42 Z", G);
    c.line("M 36 78 L 32 90 M 96 78 L 100 90", 3.4f, G);
    c.line("M 12 88 C 40 93 100 93 122 89 C 138 86 142 74 133 68", 4.f, G);
    return c.done();
}

}  // namespace

void buildAtlas(Atlas& a, int year) {
    Packer k(a);
    k.put(SP_DOT, blob(64, 0.28f));
    k.put(SP_GLOW, blob(128, 0));
    k.put(SP_PUFF, cloud(128, 4242));
    for (int i = 0; i < 4; i++) k.put(SP_FLUFF0 + i, lump(64, 11u + uint32_t(i), false));
    for (int i = 0; i < 6; i++) k.put(SP_CLOD0 + i, lump(96, 41u + uint32_t(i), true));
    for (int i = 0; i < 8; i++) k.put(SP_FLAKE0 + i, crystal(3u + uint32_t(i) * 5u, 128, 1.45f, 0.03f));
    for (int i = 0; i < 4; i++) k.put(SP_SOFT0 + i, softCrystal(3u + uint32_t(i) * 7u, 64));

    const int kinds = int(sizeof BIRDS / sizeof *BIRDS);
    const Plumage& b = BIRDS[(((year - 2026) % kinds) + kinds) % kinds];
    {
        Canvas c(240, 200, 120);
        birdLegs(c), birdBody(c, b);
        k.put(SP_BIRD_STAND, c.done());
    }
    {
        Canvas c(240, 200, 120);
        birdLegs(c);
        c.turn(43, 60, 82, -17, 3);
        birdBody(c, b);
        k.put(SP_BIRD_PECK, c.done());
    }
    for (int i = 0; i < 3; i++) {
        Canvas c(240, 200, 120);
        birdFlying(c, b, i);
        k.put(SP_BIRD_UP + i, c.done());
    }
    k.put(SP_TREE, fir(false));
    k.put(SP_TREE_SNOW, fir(true));
    {
        Canvas c(96, 96, 96);
        c.fill("M 48 6 L 58.6 33.4 L 88 35.4 L 65.2 54 L 72.7 82.6 L 48 66.8 L 23.3 82.6 L 30.8 54 L 8 35.4 L 37.4 33.4 Z", 0xFFF0B8, 0xFFC23C, 8, 82);
        k.put(SP_STAR, c.done());
    }
    {
        Canvas c(128, 128, 128);
        c.ball(64, 64, 58, 0xFFFFFF, 0xB9CBEA);
        c.disc(44, 86, 7, 4, 0xDCE7F8, 0.8f), c.disc(82, 92, 9, 4, 0xC9D8F0, 0.7f), c.disc(88, 50, 6, 3, 0xDCE7F8, 0.7f);
        k.put(SP_BALL, c.done());
    }
    {
        Canvas c(128, 128, 128);  // same frame as the ball it sits on
        c.disc(46, 48, 6.5f, 7.5f, 0x22242C), c.disc(80, 48, 6.5f, 7.5f, 0x22242C);
        c.disc(48, 45.5f, 2, 2, 0xFFFFFF), c.disc(82, 45.5f, 2, 2, 0xFFFFFF);
        c.line("M 42 82 Q 62 98 84 81", 5.5f, 0x22242C);
        c.fill("M 60 58 C 66 54 70 58 72 62 L 112 74 L 68 74 C 60 74 56 64 60 58 Z", 0xFF9A3D, 0xEE6A1C, 56, 74);
        k.put(SP_FACE, c.done());
    }
    {
        Canvas c(160, 128, 160);
        c.fill("M 82 34 L 112 98 L 92 108 L 66 40 Z", 0xC22F35);
        c.line("M 96 100 L 92 114 M 103 98 L 101 111 M 109 96 L 110 108", 3.4f, 0xC22F35);
        c.fill("M 14 18 Q 80 44 146 16 L 150 34 Q 82 64 12 38 Z", 0xE8474C, 0xC93238, 16, 56);
        c.line("M 40 30 L 38 46 M 70 36 L 70 52 M 102 34 L 104 50 M 128 26 L 132 42", 4, 0xFFE9E2, 0.9f);
        k.put(SP_SCARF, c.done());
    }
    {
        Canvas c(128, 96, 128);  // a twig with fingers, shoulder at the left
        c.line("M 8 62 L 70 40 L 104 18 M 70 40 L 96 46 M 86 29 L 88 8", 6, 0x6B4A34);
        k.put(SP_ARM, c.done());
    }
    {
        Canvas c(128, 112, 128);
        c.fill("M 22 78 C 26 40 54 14 78 14 C 96 14 110 30 116 52 C 104 46 100 58 106 78 Z", 0xEC4B50, 0xBE2A31, 14, 80);
        c.fill("M 14 74 C 40 66 88 66 114 74 C 122 78 122 94 114 96 C 88 90 40 90 14 96 C 6 92 6 78 14 74 Z", 0xFFFFFF, 0xD5E1F5, 68, 96);
        c.ball(116, 56, 11, 0xFFFFFF, 0xC4D4EE);
        k.put(SP_HAT, c.done());
    }
    k.put(SP_DEER_A, deer(false));
    k.put(SP_DEER_B, deer(true));
    k.put(SP_SLEIGH, sleigh());
}

HICON makeTrayIcon(int N, bool lightTaskbar) {
    Crystal k(18);
    k.twigs = {{0.46f, 0.40f, 0.075f}};
    k.plate = 0, k.tip = 0, k.arm = 0.085f;
    std::vector<uint32_t> px(size_t(N) * size_t(N));
    const int SS = 6;
    const V2 turn{std::cos(PI / 6), std::sin(PI / 6)};  // one arm straight up
    for (int j = 0; j < N; j++)
        for (int i = 0; i < N; i++) {
            float a = 0;
            for (int v = 0; v < SS; v++)
                for (int u = 0; u < SS; u++) {
                    const V2 p{(float(i) + (float(u) + 0.5f) / SS) / float(N) * 2 - 1, (float(j) + (float(v) + 0.5f) / SS) / float(N) * 2 - 1};
                    const V2 q{p.x * turn.x - p.y * turn.y, p.x * turn.y + p.y * turn.x};
                    a += k.dist(q * 0.98f, N < 24 ? 1.25f : 1.0f) < 0 ? 1.f : 0.f;
                }
            a /= SS * SS;
            const float t = float(j) / float(N);
            const float R = lightTaskbar ? 0.10f : mix(1.f, 0.62f, t), G = lightTaskbar ? 0.35f : mix(1.f, 0.85f, t), B = lightTaskbar ? 0.65f : 1.f;
            auto b8 = [](float v) { return uint32_t(clamp01(v) * 255.f + 0.5f); };
            px[size_t(j) * size_t(N) + size_t(i)] = b8(B * a) | b8(G * a) << 8 | b8(R * a) << 16 | b8(a) << 24;
        }
    BITMAPV5HEADER bh{};
    bh.bV5Size = sizeof bh;
    bh.bV5Width = N, bh.bV5Height = -N;
    bh.bV5Planes = 1, bh.bV5BitCount = 32, bh.bV5Compression = BI_BITFIELDS;
    bh.bV5RedMask = 0xFF0000, bh.bV5GreenMask = 0xFF00, bh.bV5BlueMask = 0xFF, bh.bV5AlphaMask = 0xFF000000;
    void* bits = nullptr;
    HDC dc = GetDC(nullptr);
    HBITMAP color = CreateDIBSection(dc, reinterpret_cast<BITMAPINFO*>(&bh), DIB_RGB_COLORS, &bits, nullptr, 0);
    ReleaseDC(nullptr, dc);
    if (!color) return nullptr;
    memcpy(bits, px.data(), px.size() * 4);
    HBITMAP mask = CreateBitmap(N, N, 1, 1, nullptr);
    ICONINFO ii{TRUE, 0, 0, mask, color};
    HICON icon = CreateIconIndirect(&ii);
    DeleteObject(color);
    DeleteObject(mask);
    return icon;
}
