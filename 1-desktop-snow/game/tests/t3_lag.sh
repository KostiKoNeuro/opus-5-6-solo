#!/bin/bash
# How far does a drift trail behind a dragged window? Looks at the frames the compositor really shows.
# The window swings calmly left and right. Growing snow shifts the measured edge a little; that shift is the
# same in both directions while lag changes sign, so comparing the two directions leaves the lag alone.
cd "$(dirname "$0")/.."; mkdir -p tests/out
if [ ! -f tests/out/glue.exe ] || [ tests/glue.cpp -nt tests/out/glue.exe ]; then
cat > tests/out/glue.cmd <<'C'
@echo off
cd /d "%~dp0"
set "PATH=%PATH%;%ProgramFiles(x86)%\Microsoft Visual Studio\Installer"
call "C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Auxiliary\Build\vcvars64.bat" >nul
cl /nologo /std:c++20 /O2 /EHsc /MT /DNOMINMAX /DUNICODE ..\glue.cpp /Fe:glue.exe /link user32.lib gdi32.lib d3d11.lib dxgi.lib winmm.lib
C
sed -i 's/$/\r/' tests/out/glue.cmd; cmd //c ".\\tests\\out\\glue.cmd" 2>&1 | iconv -f cp866 -t utf-8 | grep -iE "error|warning C" ; fi
./Snowdrift.exe --hurry 12 ${1:+--margin $1} --trace tests/out/lag.jsonl & sleep 1
./tests/out/glue.exe 4 27 tests/out/lagline.txt; ./Snowdrift.exe --quit; wait
python - <<'P'
import collections, json, statistics as st
legs=[]
for l in open('tests/out/lagline.txt'):
    p=l.split()
    if len(p)!=3: continue
    t,px,v=float(p[0]),int(p[1]),float(p[2])
    if not legs or legs[-1][0]!=v: legs.append((v,[]))
    legs[-1][1].append(px)
D=collections.defaultdict(list)
for k in range(1,len(legs)-1):
    v,a=legs[k]; near=[st.median(b) for w,b in (legs[k-1],legs[k+1]) if w==-v]
    if near: bias=(st.median(a)+sum(near)/len(near))/2; D[abs(v)]+=[(px-bias)*(1 if v>0 else -1) for px in a]
for v in sorted(D):
    a=sorted(D[v]); print('%5d px/s: %4d frames, trails by %.1f px on average (%.1f ms), 95%% of frames within %.1f px'%(v,len(a),sum(a)/len(a),sum(a)/len(a)*1000/v,a[int(len(a)*.95)]))
rows=[json.loads(l) for l in open('tests/out/lag.jsonl',encoding='utf-8') if l.endswith('}\n')]; fast=max(rows,key=lambda r:r['fps'])
print('frames per second: still %.0f, dragging %.0f; screens %s'%(rows[30]['fps'],fast['fps'],[s['fps'] for s in fast['skies']]))
P
