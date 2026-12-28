// Everything is drawn in screen pixels with premultiplied alpha.
#define MAX_LIGHTS 12

cbuffer Frame : register(b0) {
    float2 org;
    float2 size;
    float time;
    float fade;
    uint base;
    uint nLights;
    float4 tint;
    float4 lightPos[MAX_LIGHTS];
    float4 lightCol[MAX_LIGHTS];
};

float4 toClip(float2 p, float z) {
    p -= org;
    return float4(p.x / size.x * 2 - 1, 1 - p.y / size.y * 2, z, 1);
}

// ---------------------------------------------------------------- noise
float hash(float n) { return frac(sin(n * 127.1) * 43758.5453); }
float hash2(float2 p) {
    float3 q = frac(float3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return frac((q.x + q.y) * q.z);
}
float vn(float x) {
    float i = floor(x), f = x - i;
    f = f * f * (3 - 2 * f);
    return lerp(hash(i), hash(i + 1), f);
}
float vn2(float2 p) {
    float2 i = floor(p), f = p - i;
    f = f * f * (3 - 2 * f);
    return lerp(lerp(hash2(i), hash2(i + float2(1, 0)), f.x),
                lerp(hash2(i + float2(0, 1)), hash2(i + 1), f.x), f.y);
}
float smin(float a, float b, float k) {
    float h = max(k - abs(a - b), 0) / max(k, 1e-3);
    return min(a, b) - h * h * k * 0.25;
}

// ---------------------------------------------------------------- windows -> depth only
struct Occ { float4 rect; float4 k; };
StructuredBuffer<Occ> occs : register(t0);

struct OccV {
    float4 pos : SV_Position;
    float2 p : TEXCOORD0;               // from the centre of the corner's circle
    nointerpolation float r : TEXCOORD1;
};

OccV vsOcc(uint v : SV_VertexID, uint i : SV_InstanceID) {
    Occ o = occs[base + i];
    float2 p = lerp(o.rect.xy, o.rect.zw, float2(v & 1, v >> 1));
    OccV r;
    r.pos = toClip(p, o.k.x);
    r.p = p - o.k.zw;
    r.r = o.k.y;
    return r;
}

// Only the little corner squares need a shader; the bodies of windows are plain depth.
void psOcc(OccV i) {
    if (dot(i.p, i.p) > i.r * i.r) discard;
}

// ---------------------------------------------------------------- sprites
struct Sprite { float4 box; float4 rot; float4 uv; float4 tint; float4 ext; };
StructuredBuffer<Sprite> sprites : register(t0);
Texture2D atlas : register(t1);
SamplerState samp : register(s0);

struct SprV {
    float4 pos : SV_Position;
    float2 uv : TEXCOORD0;
    nointerpolation float4 tint : COLOR0;
    nointerpolation float2 ext : TEXCOORD1;
};

SprV vsSprite(uint v : SV_VertexID, uint i : SV_InstanceID) {
    Sprite s = sprites[base + i];
    float2 q = float2(v & 1, v >> 1);
    float2 p = (q * 2 - 1) * s.box.zw;
    p = float2(p.x * s.rot.x - p.y * s.rot.y, p.x * s.rot.y + p.y * s.rot.x) + s.box.xy;
    SprV o;
    o.pos = toClip(p, s.rot.z);
    o.uv = lerp(s.uv.xy, s.uv.zw, q);
    o.tint = s.tint;
    o.tint.rgb *= lerp(1, tint.rgb, s.ext.y);
    o.ext = float2(s.rot.w, s.ext.x);
    return o;
}

float4 psSprite(SprV i) : SV_Target {
    float4 c = atlas.Sample(samp, i.uv);
    c.rgb *= i.tint.rgb;
    c *= i.tint.a;
    c.a *= 1 - i.ext.y;
    if (i.ext.x != 0) {
        // A faint outline: blue around snow, so it still reads on a white document;
        // pale around the inhabitants, so a black-capped bird reads on a dark one.
        float sh = atlas.SampleBias(samp, i.uv, i.ext.x > 0 ? 1.6 : 2.0).a * abs(i.ext.x) * i.tint.a * (1 - c.a);
        c.rgb += (i.ext.x > 0 ? float3(0.22, 0.32, 0.48) : float3(0.80, 0.87, 1.0)) * sh;
        c.a += sh;
    }
    return c * fade;
}

// ---------------------------------------------------------------- drifts
struct Strip {
    float2 o; float2 rot;
    float2 piv; float2 range;
    float row, cell, n, radius;
    float lip, seed, depth, maxH;
    float scale, erode, loose, over;
    float width, alpha; float2 pad;
};
StructuredBuffer<Strip> strips : register(t0);
Texture2D<float> heights : register(t1);

struct StripV {
    float4 pos : SV_Position;
    float2 p : TEXCOORD0;       // local px, y up
    float2 scr : TEXCOORD1;
    nointerpolation uint id : TEXCOORD2;
};

StripV vsStrip(uint v : SV_VertexID, uint i : SV_InstanceID) {
    Strip s = strips[base + i];
    float2 q = float2(v & 1, v >> 1);
    float pad = 9 * s.scale;
    float2 p = float2(lerp(s.range.x - pad, s.range.y + pad, q.x),
                      lerp(s.maxH + pad, -(s.lip + s.radius + pad), q.y));
    float2 r = float2(p.x, -p.y) - s.piv;
    r = float2(r.x * s.rot.x - r.y * s.rot.y, r.x * s.rot.y + r.y * s.rot.x) + s.piv + s.o;
    StripV o;
    o.pos = toClip(r, s.depth);
    o.p = p;
    o.scr = r;
    o.id = base + i;
    return o;
}

// Cubic B-spline through the height cells: x -> (height, slope)
float2 heightAt(float x, Strip st) {
    float u = x / st.cell - 0.5, b = floor(u), f = u - b;
    int m = int(st.n) - 1, r = int(st.row), k = int(b);
    float4 a = float4(heights.Load(int3(clamp(k - 1, 0, m), r, 0)),
                      heights.Load(int3(clamp(k, 0, m), r, 0)),
                      heights.Load(int3(clamp(k + 1, 0, m), r, 0)),
                      heights.Load(int3(clamp(k + 2, 0, m), r, 0)));
    float f2 = f * f, f3 = f2 * f;
    float4 w = float4(1 - 3 * f + 3 * f2 - f3, 4 - 6 * f2 + 3 * f3, 1 + 3 * f + 3 * f2 - 3 * f3, f3) / 6;
    float4 d = float4(-1 + 2 * f - f2, -4 * f + 3 * f2, 1 + 2 * f - 3 * f2, f2) * 0.5;
    return float2(dot(w, a), dot(d, a) / st.cell);
}

float4 psStrip(StripV i) : SV_Target {
    Strip st = strips[i.id];
    const float s = st.scale;
    const float x = i.p.x, y = i.p.y;
    const float2 hh = heightAt(x, st);
    const float h = hh.x, slope = hh.y;
    const float2 w = float2(x / s + st.seed * 97, y / s);

    float present = smoothstep(0.2, 1.5, h / s);
    if (present <= 0) return 0;

    // --- outline: crest above, ragged lip below, rounded ends
    float corner = 0;  // a rounded window corner drops away under the snow
    if (st.radius > 0) {
        float cx = clamp(max(st.radius - x, x - (st.width - st.radius)), 0, st.radius);
        corner = -(st.radius - sqrt(st.radius * st.radius - cx * cx));
    }
    float rough = (vn(w.x * 0.19) - 0.5) * 1.7 + (vn(w.x * 0.77 + 7) - 0.5) * 0.9;
    float top = h + corner * 0.8 + rough * s * saturate(h / (7 * s));
    float dTop = (top - y) * rsqrt(1 + slope * slope);
    float hang, bot;
    if (st.loose > 0.5) {
        bot = (vn(w.x * 0.17 + 31) - 0.5) * 5 * s;
    } else {
        hang = 0.22 + 0.78 * smoothstep(0.25, 0.95, vn(w.x * 0.062 + 3)) + 0.25 * (vn(w.x * 0.21 + 11) - 0.5);
        bot = corner - st.lip * hang * smoothstep(1, 13, h / s);
    }
    float dBot = y - bot;

    float dSide = min(x - st.range.x, st.range.y - x) + st.over;
    if (st.loose > 0.5) dSide += (vn(w.y * 0.23 + st.range.x) - 0.5) * 9 * s;

    float d = smin(dTop, dSide, min(9 * s, h));
    d = smin(d, dBot, min(3 * s, h * 0.4));
    if (st.loose > 0.5) d -= st.erode * (0.3 + 1.4 * vn2(w * 0.23));
    float a = saturate(d + 0.5) * present;

    // --- volume: soft light from the upper left, bluish in the folds
    float deep = saturate(dTop / (13 * s));
    float low = saturate(dBot / (6 * s));
    float3 n = float3(-slope * (1 - deep * 0.88), (1 - deep) - (1 - low) * 0.95, 0.38 + 0.85 * deep);
    n.x += (vn2(w * float2(0.30, 0.42)) - 0.5) * 0.34;
    n.y += (vn2(w * float2(0.34, 0.50) + 19) - 0.5) * 0.30;
    n = normalize(n);
    float l = dot(n, normalize(float3(-0.45, 0.72, 0.55)));
    float3 c = lerp(float3(0.60, 0.71, 0.90), float3(1, 1, 1), smoothstep(-0.05, 0.92, l));
    c *= lerp(1, float3(0.90, 0.94, 0.99), smoothstep(10, 46, dTop / s));
    c *= 0.985 + 0.03 * hash2(floor(w * 1.0));
    c *= tint.rgb;

    // --- warm or coloured light from the tree, from fireworks
    [loop] for (uint k = 0; k < nLights; k++) {
        float2 to = lightPos[k].xy - i.scr;
        float r = lightPos[k].z;
        float q = dot(to, to) / (r * r);
        float face = 0.35 + 0.65 * saturate(dot(n.xy, normalize(float2(to.x, -to.y) + 1e-3)));
        float pw = lightPos[k].w * face / (1 + q * q * 2 + q);
        c *= lerp(1, 0.50 + 0.62 * lightCol[k].rgb, saturate(pw * 1.7));  // colours snow even by day
        c += lightCol[k].rgb * pw * 0.55;
    }

    // --- a few crystals catch the light
    float2 g = floor(w / 3.2);
    float r1 = hash2(g + st.seed * 13);
    if (r1 > 0.955) {
        float r2 = hash2(g + 71.7);
        float tw = pow(saturate(sin(time * (0.7 + 1.7 * r2) + r2 * 61)), 22);
        float2 q = w - (g + 0.25 + 0.5 * float2(r2, frac(r2 * 7.3))) * 3.2;
        c += tw * exp(-dot(q, q) * 1.7) * 0.75;
    }
    c = saturate(c);

    // --- what the snow does to its surroundings: a contact shadow under the lip and a
    //     hairline above the crest, both invisible on dark windows and vital on white ones
    float under = 0;
    if (st.loose < 0.5) {
        float inside = saturate(min(x, st.width - x) + 0.5);
        under = 0.34 * exp(-max(bot - y, 0) / (3.2 * s)) * step(y, bot + 1) * inside *
                step(y, corner + 1);
    }
    float edge = 0.24 * exp(-max(-d, 0) / (1.25 * s));
    float sh = max(under, edge) * present * saturate(h / (4 * s));

    float4 o;
    o.rgb = c * a + float3(0.10, 0.16, 0.28) * sh * (1 - a);
    o.a = a + sh * (1 - a);
    return o * (st.alpha * fade);
}
