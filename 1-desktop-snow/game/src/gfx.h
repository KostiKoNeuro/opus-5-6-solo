// Direct3D 11 + DirectComposition: one transparent, click-through sky per monitor.
#pragma once
#include <d3d11_1.h>
#include <dcomp.h>
#include <dxgi1_3.h>

#include "world.h"

struct Sky {
    Monitor mon;
    HWND hwnd = nullptr;
    ComPtr<IDXGISwapChain1> chain;
    ComPtr<IDCompositionTarget> target;
    ComPtr<IDCompositionVisual> visual;
    ComPtr<ID3D11RenderTargetView> rtv;
    ComPtr<ID3D11DepthStencilView> dsv;
    ComPtr<ID3D11Query> done;  // tells when the GPU has finished the last picture
    HANDLE ready = nullptr;  // signalled when the compositor has taken the previous frame
    bool open = false;       // ... and it has: there is room for one more
    float fade = 0;
    bool shown = false;
    double last = 0;
    int frames = 0;  // drawn since the last trace line

    bool canDraw(DWORD ms) {
        if (!ready) return true;
        while (WaitForSingleObject(ready, 0) == WAIT_OBJECT_0) open = true;
        if (!open && ms) open = WaitForSingleObject(ready, ms) == WAIT_OBJECT_0;
        return open;
    }
};

class Gfx {
public:
    bool create();                    // device, shaders, atlas
    bool attach(Sky& sky);            // swap chain on a window
    bool upload(World& w);            // this frame's data, shared by all skies
    bool draw(Sky& sky, const World& w);
    static void release(Sky& sky);
    bool lost() const { return lost_; }
    void pretendLost() { lost_ = true; }  // for tests
    bool finished(const Sky& sky) const;  // the GPU is through with the last picture
    Atlas atlas;

private:
    struct Buf {
        ComPtr<ID3D11Buffer> buf;
        ComPtr<ID3D11ShaderResourceView> srv;
        UINT cap = 0;
    };
    bool fill(Buf& b, const void* data, UINT count, UINT stride);
    void frame(const Sky& sky, const World& w, UINT base);
    bool check(HRESULT hr);

    ComPtr<ID3D11Device> dev_;
    ComPtr<ID3D11DeviceContext> ctx_;
    ComPtr<IDCompositionDevice> comp_;
    ComPtr<IDXGIFactory2> factory_;
    ComPtr<ID3D11VertexShader> vsOcc_, vsSprite_, vsStrip_;
    ComPtr<ID3D11PixelShader> psOcc_, psSprite_, psStrip_;
    ComPtr<ID3D11Buffer> cb_;
    ComPtr<ID3D11BlendState> blend_, noColor_;
    ComPtr<ID3D11DepthStencilState> zWrite_, zTest_;
    ComPtr<ID3D11RasterizerState> raster_;
    ComPtr<ID3D11SamplerState> samp_;
    ComPtr<ID3D11ShaderResourceView> atlasView_, heightView_;
    ComPtr<ID3D11Texture2D> heightTex_;
    Buf sprites_, strips_, occ_;
    std::vector<GpuSprite> all_;
    std::vector<GpuOcc> allOcc_;
    UINT nFar_ = 0, nBack_ = 0, nFront_ = 0;
    bool lost_ = false;
};
