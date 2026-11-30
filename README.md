# 3D Assets

A collection of self-contained web assets: Three.js scenes, WebGL shaders, GPU simulations and scroll-driven film sites. Each folder runs on its own.

Open `index.html` in this folder for a catalog with links to every asset.

## Use an asset on your site

1. Copy the asset's folder into your project, for example `your-site/public/black-hole/`.
2. Link to its `index.html`, or embed it in an `<iframe>`:

```html
<iframe src="/black-hole/index.html" width="100%" height="600" style="border:0"></iframe>
```

Keep the folder structure intact. Paths are relative, so the folder works under any URL prefix.

## Run locally

Browsers block some features (video, WebGL assets, module loading) when you open a file directly. Run a local server from this folder instead:

```bash
cd 3d-assets
python3 -m http.server 8090
```

Then open `http://localhost:8090/<folder>/`.

## Assets

| Folder | What it is | Stack | Notes |
| --- | --- | --- | --- |
| `black-hole/` | Interactive 3D singularity | Three.js | Controls panel, 4 palettes |
| `my-room-in-3d/` | Isometric room diorama | Three.js | Monitor modes, Night / Sunset / Day presets |
| `organic-sphere/` | Noise-displaced sphere | Three.js, GLSL | Matches brunosimon/organic-sphere |
| `attractors-particles/` | 262,144 GPU particles | Three.js, GPGPU | Parameter panel |
| `webgl-fluid/` | Fluid simulation | WebGL2 only | No libraries |
| `ocean-shader/` | Sky, reflections, waves | Three.js | Planar reflection |
| `gpgpu-birds/` | 1,024 flocking boids | Three.js, GPGPU | Theme select, scatter button |
| `aviator-flight/` | Low-poly flight game | Three.js | Mouse steering |
| `bruno-drive/` | Driving scene | Three.js | WASD / arrows |
| `orbit-fluid/` | Orbit intro | Three.js | Scroll to descend |
| `solar-orrery/` | Solar system model | Three.js | **Incomplete:** `main.js` is missing |
| `filmora/` | Scroll-driven film, six sections | HTML, video | |
| `filmora-edit/` | Full-screen film | HTML, video | |
| `cementing-a-nation/` | Film site | HTML, video | Includes `serve.py` |
| `space-pollution/` | NASA making-of film | HTML, video | |
| `websline/` | Hotel marketing site | HTML, video | |
| `apiant/` | Landing page | HTML, video | Also holds the shared `three.min.js` |
| `aashish-ride/` | Portfolio | HTML | |
| `robin-capital/` | Landing page | HTML, SVG, GIF | |
| `bruno-folio-2025/` | Folio game | Vite, Three.js | See below |

### Three.js builds

Most Three.js assets include their own copy of `three.min.js` (about 670 KB). To share one copy, point the `<script src>` in each `index.html` at `../apiant/three.min.js`.

### bruno-folio-2025

This is a Vite project, not a static page. Run it with Node.js:

```bash
cd bruno-folio-2025
npm install --force
npm run dev      # http://localhost:1234
npm run build    # output in dist/
```

Create a `.env` file from `.env.example` first.

## Known issues

- `solar-orrery/main.js` is missing, so the scene will not run.
- `crystal-garden/` is not in this repo. It only has a `three.min.js` file.
