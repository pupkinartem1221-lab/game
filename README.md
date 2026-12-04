# NEON STRIKE — 3D FPS web game

A browser **3D first-person shooter** built with **Three.js**. No external
asset files are required — all 3D models, textures, sounds and the location
are generated procedurally in code. Works on **desktop and mobile**
(WebGL), with on-screen touch controls on phones.

![status](https://img.shields.io/badge/status-playable-brightgreen)
![three.js](https://img.shields.io/badge/engine-three.js%20r128-blue)

## ▶ Play

- **Online (no build):** open `index.html` — it loads Three.js from a CDN.
  Just double-click `index.html`, or serve the folder:
  ```bash
  # from the repo folder
  python3 -m http.server 8000
  # then open http://localhost:8000
  ```
- **GitHub Pages:** enable Pages in the repo settings (source: `main`),
  the game runs at `https://<user>.github.io/game/`.

## 🎮 Controls

| Action          | Desktop            | Mobile            |
|-----------------|--------------------|-------------------|
| Look            | Mouse              | Right joystick    |
| Move            | `W A S D`          | Left joystick     |
| Shoot           | Left click / hold  | **FIRE** button   |
| Reload          | `R`                | **RELOAD**        |
| Jump            | `Space`            | **JUMP**          |
| Aim (ADS)       | Right click        | —                 |
| Switch weapon   | `1` `2` `3`        | (cycle `R`/auto)  |
| Pause           | `Esc` / `II`       | **II**            |

## ✨ Features

- **Procedural 3D models** — weapon, enemies (3 types), crates, pillars,
  neon towers, floating platforms — all built from geometry at runtime.
- **Procedural sounds** — gunshots, hits, kills, reload, hurt, jump and
  wave chimes synthesized with the Web Audio API (no audio files).
- **3 weapons** — Plasma Rifle (auto), Ion SMG (fast auto), Pulse Shotgun
  (spread). Each has its own damage / rate / magazine / recoil.
- **Waves** of enemies with simple chase AI, headshot bonus damage,
  kill feed, score and wave counters.
- **Nice location** — a neon arena with a glowing grid floor, a sky dome,
  stars, fog, dynamic neon lights and shadows.
- **Juice** — muzzle flash, recoil, tracers, hit markers, damage vignette,
  particle explosions, wave banners.
- **Fully responsive** — desktop (pointer lock) and touch (dual joysticks
  + buttons).

## 📁 Files

```
index.html        Game shell, HUD & overlays
css/style.css     HUD / mobile-control / overlay styling
js/game.js        All game logic (scene, models, audio, AI, loop)
```

## ⚙️ Requirements

A WebGL-capable browser (Chrome, Firefox, Edge, Safari). Needs internet
only to fetch Three.js from the CDN — after that it runs offline.

## 🛠 Build / tech

- [Three.js r128](https://threejs.org/) (WebGL)
- Web Audio API (synthesized sound)
- No build step, no bundler, no external 3D model files.

---
Made with ❤️ and pure code.
