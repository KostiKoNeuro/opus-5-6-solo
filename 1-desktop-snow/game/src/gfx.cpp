#include "gfx.h"

#include <d3d11.h>

#include "psOcc.h"
#include "psSprite.h"
#include "psStrip.h"
#include "vsOcc.h"
#include "vsSprite.h"
#include "vsStrip.h"

bool Gfx::check(HRESULT hr) {
    if (hr == DXGI_ERROR_DEVICE_REMOVED || hr == DXGI_ERROR_DEVICE_RESET || hr == DXGI_ERROR_DEVICE_HUNG) lost_ = true;
    return SUCCEEDED(hr);
}

bool Gfx::create() {
    const D3D_FEATURE_LEVEL want[] = {D3D_FEATURE_LEVEL_11_1, D3D_FEATURE_LEVEL_11_0};
    HRESULT hr = E_FAIL;
    for (D3D_DRIVER_TYPE type : {D3D_DRIVER_TYPE_HARDWARE, D3D_DRIVER_TYPE_WARP}) {
        hr = D3D11CreateDevice(nullptr, type, nullptr, D3D11_CREATE_DEVICE_BGRA_SUPPORT, want, 2, D3D11_SDK_VERSION, &dev_, nullptr, &ctx_);
        if (SUCCEEDED(hr)) break;
    }
    if (FAILED(hr)) return false;

    ComPtr<IDXGIDevice1> dxgi;
    ComPtr<IDXGIAdapter> adapter;
    if (FAILED(dev_.As(&dxgi)) || FAILED(dxgi->GetAdapter(&adapter)) || FAILED(adapter->GetParent(IID_PPV_ARGS(&factory_)))) return false;
    if (FAILED(DCompositionCreateDevice(dxgi.Get(), IID_PPV_ARGS(&comp_)))) return false;

    dev_->CreateVertexShader(g_vsOcc, sizeof g_vsOcc, nullptr, &vsOcc_);
    dev_->CreateVertexShader(g_vsSprite, sizeof g_vsSprite, nullptr, &vsSprite_);
    dev_->CreateVertexShader(g_vsStrip, sizeof g_vsStrip, nullptr, &vsStrip_);
    dev_->CreatePixelShader(g_psOcc, sizeof g_psOcc, nullptr, &psOcc_);
    dev_->CreatePixelShader(g_psSprite, sizeof g_psSprite, nullptr, &psSprite_);
    dev_->CreatePixelShader(g_psStrip, sizeof g_psStrip, nullptr, &psStrip_);

    D3D11_BUFFER_DESC bd{};
    bd.ByteWidth = (sizeof(GpuFrame) + 15) & ~15u;
    bd.Usage = D3D11_USAGE_DYNAMIC;
    bd.BindFlags = D3D11_BIND_CONSTANT_BUFFER;
    bd.CPUAccessFlags = D3D11_CPU_ACCESS_WRITE;
    dev_->CreateBuffer(&bd, nullptr, &cb_);

    D3D11_BLEND_DESC bl{};
    auto& rt = bl.RenderTarget[0];
    rt.BlendEnable = TRUE;
    rt.SrcBlend = rt.SrcBlendAlpha = D3D11_BLEND_ONE;
    rt.DestBlend = rt.DestBlendAlpha = D3D11_BLEND_INV_SRC_ALPHA;
    rt.BlendOp = rt.BlendOpAlpha = D3D11_BLEND_OP_ADD;
    rt.RenderTargetWriteMask = D3D11_COLOR_WRITE_ENABLE_ALL;
    dev_->CreateBlendState(&bl, &blend_);
    rt.BlendEnable = FALSE;
    rt.RenderTargetWriteMask = 0;
    dev_->CreateBlendState(&bl, &noColor_);

    D3D11_DEPTH_STENCIL_DESC ds{};
    ds.DepthEnable = TRUE;
    ds.DepthFunc = D3D11_COMPARISON_LESS_EQUAL;
    ds.DepthWriteMask = D3D11_DEPTH_WRITE_MASK_ALL;
    dev_->CreateDepthStencilState(&ds, &zWrite_);
    ds.DepthWriteMask = D3D11_DEPTH_WRITE_MASK_ZERO;
    dev_->CreateDepthStencilState(&ds, &zTest_);

    D3D11_RASTERIZER_DESC rs{};
    rs.FillMode = D3D11_FILL_SOLID;
    rs.CullMode = D3D11_CULL_NONE;
    rs.DepthClipEnable = TRUE;
    dev_->CreateRasterizerState(&rs, &raster_);

    D3D11_SAMPLER_DESC sm{};
    sm.Filter = D3D11_FILTER_MIN_MAG_MIP_LINEAR;
    sm.AddressU = sm.AddressV = sm.AddressW = D3D11_TEXTURE_ADDRESS_CLAMP;
    sm.MaxLOD = D3D11_FLOAT32_MAX;
    sm.MipLODBias = -0.4f;
    dev_->CreateSamplerState(&sm, &samp_);

    // Atlas with mips: flakes are mostly drawn far smaller than they are painted.
    D3D11_TEXTURE2D_DESC td{};
    td.Width = UINT(atlas.w), td.Height = UINT(atlas.h);
    td.MipLevels = 6, td.ArraySize = 1;
    td.Format = DXGI_FORMAT_B8G8R8A8_UNORM;
    td.SampleDesc.Count = 1;
    td.BindFlags = D3D11_BIND_SHADER_RESOURCE | D3D11_BIND_RENDER_TARGET;
    td.MiscFlags = D3D11_RESOURCE_MISC_GENERATE_MIPS;
    ComPtr<ID3D11Texture2D> tex;
    if (FAILED(dev_->CreateTexture2D(&td, nullptr, &tex))) return false;
    ctx_->UpdateSubresource(tex.Get(), 0, nullptr, atlas.px.data(), UINT(atlas.w) * 4, 0);
    dev_->CreateShaderResourceView(tex.Get(), nullptr, &atlasView_);
    ctx_->GenerateMips(atlasView_.Get());

    D3D11_TEXTURE2D_DESC hd{};
    hd.Width = ROWLEN, hd.Height = ROWS;
    hd.MipLevels = hd.ArraySize = 1;
    hd.Format = DXGI_FORMAT_R32_FLOAT;
    hd.SampleDesc.Count = 1;
    hd.BindFlags = D3D11_BIND_SHADER_RESOURCE;
    if (FAILED(dev_->CreateTexture2D(&hd, nullptr, &heightTex_))) return false;
    dev_->CreateShaderResourceView(heightTex_.Get(), nullptr, &heightView_);
    lost_ = false;
    return vsOcc_ && vsSprite_ && vsStrip_ && psOcc_ && psSprite_ && psStrip_ && atlasView_ && heightView_;
}

bool Gfx::attach(Sky& sky) {
    DXGI_SWAP_CHAIN_DESC1 d{};
    d.Width = UINT(sky.mon.rc.right - sky.mon.rc.left);
    d.Height = UINT(sky.mon.rc.bottom - sky.mon.rc.top);
    d.Format = DXGI_FORMAT_B8G8R8A8_UNORM;
    d.SampleDesc.Count = 1;
    d.BufferUsage = DXGI_USAGE_RENDER_TARGET_OUTPUT;
    d.BufferCount = 2;
    d.Scaling = DXGI_SCALING_STRETCH;
    d.SwapEffect = DXGI_SWAP_EFFECT_FLIP_DISCARD;
    d.AlphaMode = DXGI_ALPHA_MODE_PREMULTIPLIED;
    // Each screen paces itself: a 60 Hz monitor must not hold back the 144 Hz one next to it.
    d.Flags = DXGI_SWAP_CHAIN_FLAG_FRAME_LATENCY_WAITABLE_OBJECT;
    if (!check(factory_->CreateSwapChainForComposition(dev_.Get(), &d, nullptr, &sky.chain))) return false;
    ComPtr<IDXGISwapChain2> sc2;
    if (SUCCEEDED(sky.chain.As(&sc2))) {
        sc2->SetMaximumFrameLatency(1);
        sky.ready = sc2->GetFrameLatencyWaitableObject();
    }
    if (!check(comp_->CreateTargetForHwnd(sky.hwnd, TRUE, &sky.target))) return false;
    comp_->CreateVisual(&sky.visual);
    sky.visual->SetContent(sky.chain.Get());
    sky.target->SetRoot(sky.visual.Get());
    comp_->Commit();

    ComPtr<ID3D11Texture2D> bb, z;
    if (!check(sky.chain->GetBuffer(0, IID_PPV_ARGS(&bb)))) return false;
    dev_->CreateRenderTargetView(bb.Get(), nullptr, &sky.rtv);
    D3D11_TEXTURE2D_DESC td{};
    td.Width = d.Width, td.Height = d.Height;
    td.MipLevels = td.ArraySize = 1;
    td.Format = DXGI_FORMAT_D16_UNORM;
    td.SampleDesc.Count = 1;
    td.BindFlags = D3D11_BIND_DEPTH_STENCIL;
    if (!check(dev_->CreateTexture2D(&td, nullptr, &z))) return false;
    dev_->CreateDepthStencilView(z.Get(), nullptr, &sky.dsv);
    const D3D11_QUERY_DESC qd{D3D11_QUERY_EVENT, 0};
    dev_->CreateQuery(&qd, &sky.done);
    return sky.rtv && sky.dsv;
}

bool Gfx::finished(const Sky& sky) const {
    return !sky.done || ctx_->GetData(sky.done.Get(), nullptr, 0, D3D11_ASYNC_GETDATA_DONOTFLUSH) == S_OK;
}

void Gfx::release(Sky& sky) {
    if (sky.ready) CloseHandle(sky.ready);
    sky = Sky{};
}

bool Gfx::fill(Buf& b, const void* data, UINT count, UINT stride) {
    if (!count) return true;
    if (b.cap < count) {
        b.cap = std::max(count * 3 / 2, 256u);
        b.buf.Reset(), b.srv.Reset();
        D3D11_BUFFER_DESC d{};
        d.ByteWidth = b.cap * stride;
        d.Usage = D3D11_USAGE_DYNAMIC;
        d.BindFlags = D3D11_BIND_SHADER_RESOURCE;
        d.CPUAccessFlags = D3D11_CPU_ACCESS_WRITE;
        d.MiscFlags = D3D11_RESOURCE_MISC_BUFFER_STRUCTURED;
        d.StructureByteStride = stride;
        if (!check(dev_->CreateBuffer(&d, nullptr, &b.buf)) || !check(dev_->CreateShaderResourceView(b.buf.Get(), nullptr, &b.srv))) {
            b.cap = 0;
            return false;
        }
    }
    D3D11_MAPPED_SUBRESOURCE m;
    if (!check(ctx_->Map(b.buf.Get(), 0, D3D11_MAP_WRITE_DISCARD, 0, &m))) return false;
    memcpy(m.pData, data, size_t(count) * stride);
    ctx_->Unmap(b.buf.Get(), 0);
    return true;
}

bool Gfx::upload(World& w) {
    for (int r = 0; r < ROWS; r++) {
        if (!w.rowDirty[r]) continue;
        w.rowDirty[r] = 0;
        D3D11_BOX box{0, UINT(r), 0, ROWLEN, UINT(r) + 1, 1};
        ctx_->UpdateSubresource(heightTex_.Get(), 0, &box, &w.heights[size_t(r) * ROWLEN], ROWLEN * 4, 0);
    }
    nFar_ = UINT(w.far_.size()), nBack_ = UINT(w.back.size()), nFront_ = UINT(w.front.size());
    all_.clear();
    all_.insert(all_.end(), w.far_.begin(), w.far_.end());
    all_.insert(all_.end(), w.back.begin(), w.back.end());
    all_.insert(all_.end(), w.front.begin(), w.front.end());
    allOcc_ = w.occ;
    allOcc_.insert(allOcc_.end(), w.corners.begin(), w.corners.end());
    return fill(sprites_, all_.data(), UINT(all_.size()), sizeof(GpuSprite)) &&
           fill(strips_, w.strips.data(), UINT(w.strips.size()), sizeof(GpuStrip)) &&
           fill(occ_, allOcc_.data(), UINT(allOcc_.size()), sizeof(GpuOcc));
}

void Gfx::frame(const Sky& sky, const World& w, UINT base) {
    D3D11_MAPPED_SUBRESOURCE m;
    if (!check(ctx_->Map(cb_.Get(), 0, D3D11_MAP_WRITE_DISCARD, 0, &m))) return;
    GpuFrame f{};
    f.ox = float(sky.mon.rc.left), f.oy = float(sky.mon.rc.top);
    f.w = float(sky.mon.rc.right - sky.mon.rc.left), f.h = float(sky.mon.rc.bottom - sky.mon.rc.top);
    f.time = std::fmod(w.time, 3600.f), f.fade = sky.fade, f.base = base;
    f.tint[0] = w.tint[0], f.tint[1] = w.tint[1], f.tint[2] = w.tint[2], f.tint[3] = 1;
    f.nLights = std::min(UINT(w.lights.size()), UINT(MAX_LIGHTS));
    for (UINT i = 0; i < f.nLights; i++) {
        const Light& l = w.lights[i];
        const float p[4] = {l.x, l.y, l.radius, l.power}, c[4] = {l.r, l.g, l.b, 0};
        memcpy(f.lightPos[i], p, sizeof p);
        memcpy(f.lightCol[i], c, sizeof c);
    }
    memcpy(m.pData, &f, sizeof f);
    ctx_->Unmap(cb_.Get(), 0);
}

bool Gfx::draw(Sky& sky, const World& w) {
    auto* c = ctx_.Get();
    const float clear[4] = {0, 0, 0, 0};
    c->ClearRenderTargetView(sky.rtv.Get(), clear);
    c->ClearDepthStencilView(sky.dsv.Get(), D3D11_CLEAR_DEPTH, 1, 0);
    c->OMSetRenderTargets(1, sky.rtv.GetAddressOf(), sky.dsv.Get());
    D3D11_VIEWPORT vp{0, 0, float(sky.mon.rc.right - sky.mon.rc.left), float(sky.mon.rc.bottom - sky.mon.rc.top), 0, 1};
    c->RSSetViewports(1, &vp);
    c->RSSetState(raster_.Get());
    c->IASetPrimitiveTopology(D3D11_PRIMITIVE_TOPOLOGY_TRIANGLESTRIP);
    c->IASetInputLayout(nullptr);
    c->PSSetSamplers(0, 1, samp_.GetAddressOf());
    c->VSSetConstantBuffers(0, 1, cb_.GetAddressOf());
    c->PSSetConstantBuffers(0, 1, cb_.GetAddressOf());

    // 1. windows, into the depth buffer only
    frame(sky, w, 0);
    if (!w.occ.empty()) {
        c->OMSetBlendState(noColor_.Get(), nullptr, ~0u);
        c->OMSetDepthStencilState(zWrite_.Get(), 0);
        c->VSSetShader(vsOcc_.Get(), nullptr, 0);
        c->PSSetShader(nullptr, nullptr, 0);
        c->VSSetShaderResources(0, 1, occ_.srv.GetAddressOf());
        c->DrawInstanced(4, UINT(w.occ.size()), 0, 0);
        if (!w.corners.empty()) {
            frame(sky, w, UINT(w.occ.size()));
            c->PSSetShader(psOcc_.Get(), nullptr, 0);
            c->DrawInstanced(4, UINT(w.corners.size()), 0, 0);
        }
    }
    c->OMSetBlendState(blend_.Get(), nullptr, ~0u);
    c->OMSetDepthStencilState(zTest_.Get(), 0);

    auto drawSprites = [&](UINT from, UINT n) {
        if (!n) return;
        frame(sky, w, from);
        c->VSSetShader(vsSprite_.Get(), nullptr, 0);
        c->PSSetShader(psSprite_.Get(), nullptr, 0);
        ID3D11ShaderResourceView* v[2] = {sprites_.srv.Get(), atlasView_.Get()};
        c->VSSetShaderResources(0, 2, v);
        c->PSSetShaderResources(0, 2, v);
        c->DrawInstanced(4, n, 0, 0);
    };
    // 2. distant flakes, 3. things rooted in the snow
    drawSprites(0, nFar_);
    drawSprites(nFar_, nBack_);
    // 4. drifts and falling slabs
    if (!w.strips.empty()) {
        frame(sky, w, 0);
        c->VSSetShader(vsStrip_.Get(), nullptr, 0);
        c->PSSetShader(psStrip_.Get(), nullptr, 0);
        ID3D11ShaderResourceView* v[2] = {strips_.srv.Get(), heightView_.Get()};
        c->VSSetShaderResources(0, 2, v);
        c->PSSetShaderResources(0, 2, v);
        c->DrawInstanced(4, UINT(w.strips.size()), 0, 0);
    }
    // 5. everything in front
    drawSprites(nFar_ + nBack_, nFront_);

    ID3D11ShaderResourceView* none[2] = {};
    c->VSSetShaderResources(0, 2, none);
    c->PSSetShaderResources(0, 2, none);
    sky.open = false;
    if (sky.done) c->End(sky.done.Get());
    return check(sky.chain->Present(0, 0));
}
