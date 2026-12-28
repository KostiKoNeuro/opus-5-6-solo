// Plain structs shared with shaders.hlsl (keep both in step).
#pragma once
#include <cstdint>

constexpr int ROWS = 192;      // height profiles alive at once (ledges + falling slabs)
constexpr int ROWLEN = 2048;   // cells per profile
constexpr int MAX_LIGHTS = 12;

struct GpuSprite {
    float x, y, hx, hy;        // centre (screen px), half size
    float c, s, depth, shadow; // rotation, depth, strength of the soft outline
    float u0, v0, u1, v1;
    float r, g, b, a;
    float add, lit, p0, p1;    // add: 1 = light only; lit: 1 = takes the time-of-day tint
};

struct GpuStrip {              // a drift on a ledge, or a slab of one falling down
    float ox, oy, c, s;        // screen position of local (0,0), rotation
    float px, py, x0, x1;      // pivot, local range
    float row, cell, n, radius;
    float lip, seed, depth, maxH;
    float scale, erode, loose, over;
    float width, alpha, p0, p1;
};

struct GpuOcc {                // a window, for the depth buffer
    float l, t, r, b;
    float depth, radius, cx, cy;  // radius > 0: a corner square, rounded around (cx, cy)
};

struct GpuFrame {
    float ox, oy, w, h;
    float time, fade;
    uint32_t base, nLights;
    float tint[4];
    float lightPos[MAX_LIGHTS][4];  // x, y, radius, strength
    float lightCol[MAX_LIGHTS][4];
};
