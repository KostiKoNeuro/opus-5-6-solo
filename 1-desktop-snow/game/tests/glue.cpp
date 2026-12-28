// Measures how closely a drift follows a dragged window, in the frames the compositor really shows
// (Desktop Duplication). It only looks at rows of its own window and saves nothing.
#include <windows.h>
#include <d3d11.h>
#include <dxgi1_2.h>
#include <wrl/client.h>
#include <atomic>
#include <cstdio>
#include <cmath>
#include <thread>
#include <vector>
#include <algorithm>
using Microsoft::WRL::ComPtr;
static double now() { LARGE_INTEGER c, f; QueryPerformanceCounter(&c); QueryPerformanceFrequency(&f); return double(c.QuadPart) / f.QuadPart; }
int main(int argc, char** argv) {
    SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    timeBeginPeriod(1);
    const int settle = argc > 1 ? atoi(argv[1]) : 8;
    WNDCLASSW wc{}; wc.lpfnWndProc = DefWindowProcW; wc.hInstance = GetModuleHandleW(nullptr); wc.lpszClassName = L"GlueTest";
    wc.hbrBackground = CreateSolidBrush(RGB(10, 60, 10)); RegisterClassW(&wc);
    std::atomic<bool> run{true}; std::atomic<double> vx{0}, vy{0}; std::atomic<int> reset{0};
    std::atomic<HWND> wnd{nullptr};
    const int X0 = 300, Y0 = 420, WW = 520, WH = 320;
    std::thread mover([&] {
        HWND h = CreateWindowExW(0, L"GlueTest", L"Glue test", WS_OVERLAPPEDWINDOW, X0, Y0, WW, WH, nullptr, nullptr, wc.hInstance, nullptr);
        ShowWindow(h, SW_SHOWNOACTIVATE);
        SetWindowPos(h, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
        SetWindowPos(h, HWND_NOTOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
        wnd = h;
        double x = X0, y = Y0, t = now();
        while (run) {
            MSG m; while (PeekMessageW(&m, nullptr, 0, 0, PM_REMOVE)) DispatchMessageW(&m);
            double n = now(), dt = n - t; t = n;
            if (reset.exchange(0)) x = X0, y = Y0;
            x += vx * dt; y += vy * dt;
            SetWindowPos(h, nullptr, int(x), int(y), 0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE);
            Sleep(1);
        }
        DestroyWindow(h);
    });
    while (!wnd) Sleep(5);
    ComPtr<ID3D11Device> dev; ComPtr<ID3D11DeviceContext> ctx;
    D3D11CreateDevice(nullptr, D3D_DRIVER_TYPE_HARDWARE, nullptr, 0, nullptr, 0, D3D11_SDK_VERSION, &dev, nullptr, &ctx);
    ComPtr<IDXGIDevice> dx; dev.As(&dx); ComPtr<IDXGIAdapter> ad; dx->GetAdapter(&ad); ComPtr<IDXGIOutput> out; ComPtr<IDXGIOutput1> o1; ComPtr<IDXGIOutputDuplication> dup;
    for (UINT i = 0; SUCCEEDED(ad->EnumOutputs(i, &out)); i++) { DXGI_OUTPUT_DESC d; out->GetDesc(&d); if (d.DesktopCoordinates.left == 0 && d.DesktopCoordinates.top == 0) break; }
    out.As(&o1);
    HRESULT hr = o1->DuplicateOutput(dev.Get(), &dup);
    if (FAILED(hr)) { printf("duplication failed %08lx\n", hr); run = false; mover.join(); return 1; }
    Sleep(settle * 1000);
    const int BW = 1500, BH = 60;
    ComPtr<ID3D11Texture2D> st; D3D11_TEXTURE2D_DESC td{}; td.Width = BW; td.Height = WH; td.MipLevels = td.ArraySize = 1; td.Format = DXGI_FORMAT_B8G8R8A8_UNORM; td.SampleDesc.Count = 1; td.Usage = D3D11_USAGE_STAGING; td.CPUAccessFlags = D3D11_CPU_ACCESS_READ;
    dev->CreateTexture2D(&td, nullptr, &st);
    auto look = [&](int& wx, int& sx) -> bool {   // window left edge and the drift's left end
        DXGI_OUTDUPL_FRAME_INFO fi; ComPtr<IDXGIResource> r;
        if (FAILED(dup->AcquireNextFrame(100, &fi, &r))) return false;
        bool ok = false;
        if (fi.LastPresentTime.QuadPart) {
            ComPtr<ID3D11Texture2D> t; r.As(&t);
            D3D11_BOX b{200, UINT(Y0 - BH), 0, UINT(200 + BW), UINT(Y0 - BH + WH), 1};
            ctx->CopySubresourceRegion(st.Get(), 0, 0, 0, 0, t.Get(), 0, &b);
            D3D11_MAPPED_SUBRESOURCE m; ctx->Map(st.Get(), 0, D3D11_MAP_READ, 0, &m);
            auto px = [&](int x, int y) { return ((const unsigned char*)m.pData) + y * m.RowPitch + x * 4; };
            wx = sx = -1;
            for (int x = 0; x < BW && wx < 0; x++) { int hit = 0; for (int y = BH + 150; y < BH + 190; y += 4) { auto p = px(x, y); hit += abs(p[0] - 10) + abs(p[1] - 60) + abs(p[2] - 10) < 24; } if (hit >= 8) wx = x; }
            // drift: a long run of bright pixels a few px above the title bar
            for (int x = 0; x < BW - 60 && sx < 0; x++) { int hit = 0; for (int k = 0; k < 60; k += 3) { auto p = px(x + k, BH - 6); hit += p[0] > 190 && p[1] > 175 && p[2] > 150; } auto p0 = px(x, BH - 6); if (hit >= 19 && p0[0] > 190 && p0[1] > 175) sx = x; }
            ctx->Unmap(st.Get(), 0);
            ok = wx >= 0 && sx >= 0;
        }
        dup->ReleaseFrame();
        return ok;
    };
    int wx, sx, rest = 0; std::vector<int> r0;
    for (double t = now(); now() - t < 1;) if (look(wx, sx)) r0.push_back(sx - wx);
    if (r0.empty()) { printf("no drift seen\n"); run = false; mover.join(); return 1; }
    std::sort(r0.begin(), r0.end()); rest = r0[r0.size() / 2];
    printf("at rest: drift starts %+d px from the window edge (%zu frames)\n", rest, r0.size());
    // Calm swings, left and right, at three speeds; one line per frame: time, offset in px, speed.
    FILE* f = fopen(argc > 3 ? argv[3] : "lag.txt", "w");
    const int V[3] = {300, 700, 1400};
    const double until = now() + (argc > 2 ? atof(argv[2]) : 20);
    for (int k = 0; now() < until; k++) {
        const double v = V[k / 6 % 3], leg = std::min(1.1, 740 / v), turn = now();
        vx = k & 1 ? -v : v;
        while (now() - turn < leg)
            if (look(wx, sx) && now() - turn > 0.08) fprintf(f, "%.6f %d %.0f\n", now(), rest - (sx - wx), double(vx));
    }
    fclose(f);
    run = false; mover.join();
}
