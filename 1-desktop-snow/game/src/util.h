// Small shared helpers: maths, noise, random numbers.
#pragma once
#include <windows.h>
#include <wrl/client.h>

#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>

using Microsoft::WRL::ComPtr;

constexpr float PI = 3.14159265358979f;

struct V2 {
    float x = 0, y = 0;
};
inline V2 operator+(V2 a, V2 b) { return {a.x + b.x, a.y + b.y}; }
inline V2 operator-(V2 a, V2 b) { return {a.x - b.x, a.y - b.y}; }
inline V2 operator*(V2 a, float k) { return {a.x * k, a.y * k}; }
inline float len(V2 a) { return std::sqrt(a.x * a.x + a.y * a.y); }

inline float clamp01(float v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
inline float mix(float a, float b, float t) { return a + (b - a) * t; }
inline float sstep(float a, float b, float v) {
    float t = clamp01((v - a) / (b - a));
    return t * t * (3 - 2 * t);
}
inline float sgn(float v) { return v < 0 ? -1.f : 1.f; }

// Frame-rate independent "move a fraction towards": 1 - e^(-dt/tau)
inline float ease(float dt, float tau) { return 1.f - std::exp(-dt / tau); }

struct Rng {
    uint32_t s = 0x9E3779B9u;
    uint32_t u() {
        s ^= s << 13;
        s ^= s >> 17;
        s ^= s << 5;
        return s;
    }
    float f() { return float(u() >> 8) * (1.f / 16777216.f); }
    float f(float a, float b) { return a + (b - a) * f(); }
    int i(int n) { return n > 0 ? int(u() % uint32_t(n)) : 0; }
    bool chance(float p) { return f() < p; }
    // An event that happens `rate` times per second, asked once per frame.
    int poisson(float rate, float dt) {
        float e = rate * dt;
        int k = int(e);
        return k + (f() < e - float(k) ? 1 : 0);
    }
};

inline float hash1(int n, uint32_t seed) {
    uint32_t h = uint32_t(n) * 374761393u + seed * 668265263u;
    h = (h ^ (h >> 13)) * 1274126177u;
    return float((h ^ (h >> 16)) & 0xFFFFFFu) * (1.f / 16777216.f);
}
// Smooth 1-D value noise in 0..1
inline float noise1(float x, uint32_t seed) {
    float fl = std::floor(x);
    int i = int(fl);
    float t = x - fl;
    t = t * t * (3 - 2 * t);
    return mix(hash1(i, seed), hash1(i + 1, seed), t);
}

inline double seconds() {
    static LARGE_INTEGER f = [] {
        LARGE_INTEGER q;
        QueryPerformanceFrequency(&q);
        return q;
    }();
    LARGE_INTEGER c;
    QueryPerformanceCounter(&c);
    return double(c.QuadPart) / double(f.QuadPart);
}
