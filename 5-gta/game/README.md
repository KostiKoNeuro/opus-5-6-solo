# LOOPHOLE

A GTA-style browser game about Penny, who spent eleven years collecting tolls on a bridge that ends in mid-air. Cars served: zero. Tonight she steals one.

**Play:** open `index.html` in Chrome or Edge (a double-click is enough, no server or internet needed). Headphones recommended: the game is fully voiced.

The mission, "Exact Change", takes about 6-8 minutes. After it the city stays open for free roam.

## Controls

| Key | On foot | In a car |
|---|---|---|
| W A S D / arrows | walk | drive |
| Mouse | look | look |
| E (or F) | steal a car, use a phone | get out |
| Shift | run | |
| Space | jump | handbrake |
| Left click / G | punch | |
| H | | horn, siren or ice cream jingle |
| Q / C | | radio / look back |
| M / Esc | map / pause | map / pause |
| Enter | skip a cutscene line | |
| R | you will be told | |

A gamepad works too. Graphics adjust to your computer; you can also fix the level in the pause menu.

## Things worth knowing

- Every car can be stolen, parked or moving: hatchbacks, sports cars, taxis, buses, ambulances, police cars, an ice cream van. Press E next to a car in traffic and its driver slams on the brakes. (Police only stop for you when they want to.)
- Crimes add stars. More stars bring more cars, then roadblocks, then a helicopter. Officers get out, chase you on foot, use tasers and arrest you.
- To lose the police, break their line of sight and stay hidden until the stars go out. If you swap cars while nobody is looking, they keep searching for the old one.
- If you are arrested, wrecked or drowned, the mission restarts from the last checkpoint, and the police go a little easier on you each time.
- To jump straight to a scene, add one of these to the address: `index.html?at=steal`, `?at=hall`, `?at=chase`, `?at=bridge`, `?at=phone` or `?at=free`.

<details>
<summary><b>Spoilers: the twists</b></summary>

1. The Master Plan you steal is not a map of the city, it *is* the city. When the bridge runs out, you hold R and roll the city up like a sheet of paper until both halves of the broken bridge meet. You jump the gap and arrive at the other end of town, at your own toll booth, as the first car it has ever served. This is not a cutscene trick: the ring is the real world, still simulated, and in free roam you can roll and unroll it at any time.
2. The voice on the phone, the Architect, is Penny. She has to make the same call to start the story.
3. The camera pulls out of the rolled city onto the Architect's desk, where eleven more cities are waiting.

In free roam, crossing the bridge clears your wanted level ("technically, you left town"), and a full lap around the world is timed.

</details>

## Sources and licences

| What | Source | Licence |
|---|---|---|
| People (14 characters, recoloured) | [Quaternius](https://quaternius.com), Ultimate Modular Men and Ultimate Modular Women | CC0 1.0 |
| Cars, taxi, police cars, sports cars | Quaternius, Realistic Car Pack | CC0 1.0 |
| Bus, ambulance (also the base of the ice cream van) | Quaternius, Public Transport Pack | CC0 1.0 |
| Fonts: Anton, Barlow Condensed, Monoton, Pacifico, Righteous, Share Tech Mono | [Google Fonts](https://fonts.google.com) | SIL OFL 1.1 |
| [three.js](https://threejs.org) 0.188 | npm | MIT |
| [Rapier](https://rapier.rs) physics 0.21 | npm | Apache-2.0 |
| Voices: 143 lines written for this game, generated locally with [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) | own | model: Apache-2.0 |

The two car packs were downloaded from the mirror [FreeAssetsByKenneyNLandQuaternius](https://github.com/beep2bleep/FreeAssetsByKenneyNLandQuaternius).

**Music** by Kevin MacLeod ([incompetech.com](https://incompetech.com)), licensed under [Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/): "Crossing the Chasm", "Deep Haze", "Funkorama", "Local Forecast - Elevator", "Neon Laser Horizon", "Protofunk", "Volatile Reaction". Changes: re-encoded and levelled to the same loudness.

Everything else was made for this game in code: the city, bridge, signs, props, water, sky, shaders, the final desk scene, and all sound effects (engines, sirens, crashes). Licence texts are in `assets/licenses`.

## Files

- `index.html` - the page, HUD styles and loader
- `assets/game.js` - the built game, including three.js and Rapier
- `assets/data` - models, voices and fonts, packed so the game also runs without a server
- `assets/music` - radio stations and score
- `assets/src` - readable source code

To rebuild after editing the source, run this in the folder with `index.html`:

```
npm install --no-save three@0.188.0 @dimforge/rapier3d-compat@0.21.0 esbuild@0.28.2
npx esbuild assets/src/main.js --bundle --minify --format=iife --target=es2021 --outfile=assets/game.js
```
