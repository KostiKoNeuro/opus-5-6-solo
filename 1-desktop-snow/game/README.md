# Snowdrift

Snow for the Windows 11 desktop. It falls, piles up on your windows and on the taskbar, and behaves like snow.

![An evening with Snowdrift](docs/evening.png)

## Start it

```powershell
.\Snowdrift.exe
```

One file, nothing to install, no network, no admin rights. Stop it from the tray icon: **Exit**.
(Windows 11 hides new tray icons behind the **^** arrow. Drag the snowflake out if you want it in sight.)

## What it does

- **Drifts** grow on the top edges of windows and on the taskbar, only where the sky is open: a window underneath another one stays dry there.
- **Shake a window** and chunks break off. Three quick swings and the edge is clean.
- **Close or minimise a window** and its snow drops onto whatever is below.
- **The cursor** cuts a groove through a drift, pushes snow ahead and leaves glitter in the air. Swipe a drift away if it covers something.
- **Clicks and typing** go straight through. The snow never takes the focus, and it leaves a screen alone while a film, game or slide show fills it.
- **Tray menu:** More snow, Less snow, Exit. There are 7 levels, and it remembers yours.

![Shake a window and its drift falls off](docs/shake.png)

## Look out for

<details><summary>Spoilers: what else lives in the snow</summary>

- A **fir tree** on the taskbar is an advent calendar: one bulb for every day of December. Its star lights up on the 24th. Brush it with the cursor and the snow comes off.
- A **bird** drops by, hops about and pecks at the snow. It is shy. Every December brings another one: bullfinch, robin, blue tit, cardinal, waxwing.
- Leave the PC alone for four minutes and somebody builds a **snowman**. He waves when you come back. He does not survive a fast swipe.
- Leave only the **pointer** alone and it gets snowed on too.
- On the evening of **24 December**, and on the 25th, look up.
- Be at the desktop at **midnight on New Year's Eve**.
- Start the program a second time and the wind answers.

No need to wait for the date:

```powershell
.\Snowdrift.exe --date 2026-12-24T20:00:00     # wait about 15 seconds
.\Snowdrift.exe --date 2026-12-31T23:59:40
.\Snowdrift.exe --away 10                      # a snowman after 10 seconds without mouse or keyboard
```

(Exit the running copy first. `--hurry 10` makes snow pile up ten times faster.)

</details>

## Every December

To have it start with Windows, press Win+R, type `shell:startup`, and put a shortcut to `Snowdrift.exe` there. Delete the shortcut in January.
The program sets up nothing by itself. It only writes `snowdrift.ini` next to the exe, to remember the snow level.

## Build it yourself

`build.cmd` needs the Visual Studio 2022 C++ build tools and a Windows 11 SDK, and nothing else.

| Where | What |
|---|---|
| `src/desk.*` | which windows and screens there are, front to back |
| `src/world.*` | flakes, drifts, falling slabs, the cursor |
| `src/life.*` | tree, bird, snowman, sleigh, New Year |
| `src/art.*` | all artwork, painted by code at start-up |
| `src/gfx.*`, `src/shaders.hlsl` | Direct3D 11 + DirectComposition drawing |
| `src/main.cpp` | tray icon, overlay windows, frame timing |
| `tests/` | scripts that open real windows, then drag, shake, close and measure them (Python 3 with Pillow) |
