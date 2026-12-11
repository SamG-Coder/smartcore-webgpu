# Smart Core - WebGPU

An endless land made from a seed, drawn in the browser: seas, rivers and mountains, each kind of
country with its own grass and bare ground, under a sky of volumetric clouds that lights it.
Nothing of the land, the grass or the sky is a stored mesh or a painted texture; the trees that stand on it are the one thing brought in.

**[Open it: samg-coder.github.io/smartcore-webgpu](https://samg-coder.github.io/smartcore-webgpu/?seed=7)** (needs WebGPU: a current Chrome or Edge on a desktop GPU).

[![Woods on the open land](screenshots/forest.jpg)](https://samg-coder.github.io/smartcore-webgpu/?seed=7)

| [![Under the trees](screenshots/crowns.jpg)](https://samg-coder.github.io/smartcore-webgpu/?seed=7&pitch=30) | [![The land from above](screenshots/land.jpg)](https://samg-coder.github.io/smartcore-webgpu/?seed=7&fly&eye-height=60&pitch=-8) |
| --- | --- |
| Under the trees | The land from above |

This is a port of the land of [Smart Core](https://github.com/SamG-Coder/SmartCore) (C# / Vulkan,
`SmartCore --map biomes`) to JavaScript and WGSL on [three.js](https://threejs.org)'s WebGPU renderer.
Measured against stills of the original, the pictures agree to within about 0.3 / 255 on average.

## Controls

| Input | Action |
| --- | --- |
| Click | Give the mouse to the camera (`Esc` gives it back); or hold the right button |
| `W` `A` `S` `D` | Walk; `Shift` runs, `Ctrl` crouches, `Space` jumps |
| `F` | Fly / walk. Flying: `E` / `Space` up, `Q` down, wheel = speed |
| `V` | Next view: standing, looking up, looking down, blade level |
| `Z` / `X` | Weather: Clear, Scattered, Broken, Overcast, Towering |
| `1` - `5` | Lawn (the flat map): Parched, Patchy, Mown, Meadow, Bare |
| `L` | Lawn on / off |
| `[` / `]` | Wind weaker / stronger |
| `T` / `G` | Later / earlier in the day |
| `P`, `-` / `=` | Pause, sky slower / faster |

## Options

As the original's command line has them, in the address:
`?seed=7&weather=broken&time=16&pitch=-12&yaw=90&fov=70&eye-height=30&east=0&south=0&paused&fly`
`&timescale=10&wind=3&exposure=0.3&turn=5&no-far-tiles&far-pictures=2048&workers=8&direct-blades&blade-slots=16777216&baked-far-light&no-taa&no-lawn&map=flat&samples=4&width=1600&height=900&no-intro&no-trees&trees=1500&trees-reach=900`

## What is in it

| Folder | What it makes |
| --- | --- |
| `smartcore/world` | The land from a seed, in a Web Worker: land and sea, rivers, climate, biomes, and the land round the camera as fifteen squares of samples, 5 cm apart underfoot |
| `smartcore/grass` | The ground and every plant on it, grown on the GPU from a recipe; shadows; the far ground kept in pictures |
| `smartcore/sky` | Atmosphere, volumetric clouds, weather, and the sunlight and skylight that reach the ground |
| `smartcore/core` | Puts the three together, and the camera's last step: exposure and tone |
| `smartcore/engine` | What they share: shader loading, pipelines, camera, sun, walking and flying |
| `smartcore/three` | The trees: drawn by three.js into a picture of their own, which the scene lays over itself by depth |
| `addons` | three.js addons the trees use: the meshlet pipeline (three.js's own), and two written for this - `ImpostorForest` (many copies of things made of many parts, near ones as meshes, far ones simpler) and `OctahedralImpostorAtlas` (impostors with depth, marched by rays) |
| `trees` | The trees' models, packed (see Trees, below) |
| `vendor/three` | three.js (WebGPU build) |

The modules run their own passes on the renderer's device; three.js puts the picture on screen.

## Trees

The original has no trees; these are an addition. About 1,500 oaks, beeches and hazels stand in
woods round where the camera starts, each turned its own way, of its own size and a little of its
own colour.

- **Near the camera** a tree is drawn as it is modelled (17 to 27 million triangles), through
  three.js's meshlet pipeline, which leaves out what is hidden and draws each part no finer than
  the screen shows.
- **Further off** it is one of two reduced trees (about 85 and 28 thousand triangles).
- **Far away** it is an impostor with depth: the tree pictured from 144 directions, and a box
  about it whose every pixel follows its ray through the nearest picture to the spot of the tree
  it meets. It turns as the tree does when one walks past, and is lit spot by spot.
- All three are lit alike, from a small block of cells about each kind of tree that holds how much
  of the sky and of the sun reaches each spot inside it.

The reduced trees, the impostor's ray march and the idea of keeping light in the impostor are
those of [SmartImposter](https://github.com/SamG-Coder/SmartImposter-WebGPU), whose pack the
models are cut from.

**The tree models are Quixel Megascans plants from [Fab](https://www.fab.com), used under the Fab
Standard License.** They are here only as the packed files in `trees/` that this page draws. They
are not covered by this repository's licence and are not offered for any other use: to use the
plants yourself, get them from Fab.

## The start

The far ground is kept in pictures that are made as it comes into view. So the page begins by
turning the camera once all the way round, the picture out of focus behind the name, and brings
it into focus when everything round the camera is there (`no-intro` does without).

## Running it yourself

Any static server from this folder, for example `python -m http.server`, then open `http://localhost:8000/?seed=7`.

## What differs from the original

- Four samples a pixel, not eight (WebGPU's most).
- The land is made by a pool of workers (up to eight) while the sky and the lawn are set up; 2,048 pictures of the far ground are kept, not 4,096 (`far-pictures`).
- Blades are listed before they are drawn: compute passes go through a draw's slots once and list those that hold a blade, in order, so nothing is drawn for an empty slot. The picture is the same to the bit (`direct-blades` draws as the original does).
- The far ground's pictures hold what the ground gives back of the sun's light and of the sky's, apart, and the light there is is put on as they are shown: clouds passing and the light changing leave no picture out of date, where the original keeps the light of the moment each was drawn (`baked-far-light`).
- The picture is gathered over the frames, the camera moved a fraction of a pixel each: far ground does not sparkle and a ridge against the sky is smooth (`no-taa` shows each frame as it is).
- Added: trees (see Trees, above), and the look round at the start.
- Left out: path-traced clouds, upscalers, the interface, and what stands on level ground only (street, buildings, tools).

## Licence

MIT, as Smart Core (see `LICENSE`); three.js and its addons in `addons/` under three.js's own MIT licence (`vendor/three/LICENSE`).
The licence covers the code only, not the tree models in `trees/` (Quixel Megascans, Fab Standard License: see Trees).
