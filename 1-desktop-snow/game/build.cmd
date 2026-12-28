@echo off
rem Builds Snowdrift.exe. Needs Visual Studio 2022 (or its Build Tools) with the C++ workload.
setlocal
cd /d "%~dp0"
set "VSWHERE=%ProgramFiles(x86)%\Microsoft Visual Studio\Installer\vswhere.exe"
for /f "usebackq tokens=*" %%i in (`"%VSWHERE%" -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath`) do set "VS=%%i"
set "PATH=%PATH%;%ProgramFiles(x86)%\Microsoft Visual Studio\Installer"
if not defined VS echo Visual Studio C++ tools not found& exit /b 1
if not defined VSCMD_VER call "%VS%\VC\Auxiliary\Build\vcvars64.bat" >nul || exit /b 1
if not exist build mkdir build
for %%s in (vsOcc:vs_5_0 vsSprite:vs_5_0 vsStrip:vs_5_0 psOcc:ps_5_0 psSprite:ps_5_0 psStrip:ps_5_0) do (
  for /f "tokens=1,2 delims=:" %%a in ("%%s") do fxc /nologo /O3 /T %%b /E %%a /Vn g_%%a /Fh build\%%a.h src\shaders.hlsl >build\fxc.log 2>&1 || (type build\fxc.log & exit /b 1)
)
rc /nologo /fo build\app.res res\app.rc || exit /b 1
cl /nologo /std:c++20 /O2 /GL /MT /W4 /EHsc /utf-8 /MP /DNDEBUG /DNOMINMAX /DWIN32_LEAN_AND_MEAN /DUNICODE /D_UNICODE /Ibuild /Isrc /Fobuild\ /Fdbuild\ ^
   src\main.cpp src\desk.cpp src\world.cpp src\life.cpp src\art.cpp src\gfx.cpp build\app.res ^
   /Fe:Snowdrift.exe /link /LTCG /OPT:REF /OPT:ICF /SUBSYSTEM:WINDOWS ^
   user32.lib gdi32.lib shell32.lib ole32.lib advapi32.lib uuid.lib d3d11.lib dxgi.lib dxguid.lib dcomp.lib dwmapi.lib shcore.lib d2d1.lib windowscodecs.lib || exit /b 1
echo Built %cd%\Snowdrift.exe
