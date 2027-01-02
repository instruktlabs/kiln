# North Road

Explore the gate, drive through the mud or walk up the east stair. The town has 36 residents. A slider changes the number of zombies outside the walls. The scene starts with 500 zombies. You can increase the count to 5,000.

## Controls

| Action                                | Keyboard or mouse                                                   |
| ------------------------------------- | ------------------------------------------------------------------- |
| Walk and run                          | WASD or arrows, Shift to run                                        |
| Draw or sheathe                       | R                                                                   |
| Cut or slash                          | J or K                                                              |
| Operate the bridge or board the buggy | E                                                                   |
| Drive                                 | W to accelerate, S to reverse, A and D to steer                     |
| Brake, recover and exit               | Space, F and E                                                      |
| Drift while driving                   | Hold Shift or the Drift button                                      |
| Capture the mouse                     | Capture mouse or click in the scene. Escape releases it             |
| Look around                           | Move the captured mouse or drag the view. Scroll to zoom            |
| Explore scene or control the knight   | V                                                                   |
| Fly                                   | WASD and Q/E for height. Shift to go faster. Scroll to adjust speed |
| Show or hide statistics               | P                                                                   |

On a touch screen, drag the left stick and swipe the view. The actions change when you enter the buggy or fly.

## Local build

From a checkout, install the locked dependencies at the repository root and in `kiln2/`. The site build uses Sharp from the root and the 2.0 engine in `kiln2/`. Use the pinned Bun and Node toolchains, a WebGPU-capable Chrome installation and Rust with the `wasm32-unknown-unknown` target installed. Set `KILN_CHROME` if Chrome is outside the default location.

```sh
bun install --frozen-lockfile
cd kiln2
bun install --frozen-lockfile
bun run build:road
```

Serve `.kiln/site` on localhost and open `/north-road/`. The browser editor is at `/north-road/editor.html`. The website build on the announcement branch runs this recipe and stages its outputs automatically.

Each build starts with an empty directory. It compiles the cloth solver, builds the five sets of assets and checks the resulting models. Allow time for the rider’s skin, clothing and armor to be fitted. The fit and motion solves run locally. It bakes three oak variants, crowd skinning data and material maps. The portrait and clothing sheets use the four checked-in picture inputs under `pictures/inputs/`. No image generation service or downloaded model is needed to rebuild the scene.

The page loads 13 packed models. Mesh compression retains triangle order so the live cloth can follow the exported panel. The boot contacts and action clocks come from the same build as the knight. Chrome renders the loading picture from the scene and the gallery cards from the five downloadable GLBs. The browser editor embeds the local SDK. After a successful build, the previous page stays under the printed staging directory as `previous/`. Generated files stay outside Git and the npm package.

## The playable knight

The [rider recipe](../../tools/road-knight.mjs) assembles the [original knight](rider/patterns/knight/whole-d/knight/knight.js) from source. Its tooling runs as trusted project code in Node. Run it only from a checkout you trust. The editor's smaller knight study is a separate example.

The recipe sculpts the body, binds the skeleton, fits the coat with the sword hand on the hilt, lays out the armor and computes the ten motion clips. It uses a pinned build of Manifold for the sculpt because remeshing can change the indices used to bind the skin. The [rig adapter](rider/patterns/knight/whole-d/engine/native-rig.mjs) submits geometry, skin weights, material maps and animation tracks to the Kiln 2 SDK. The build joins the separately generated head to the neck. The browser adds live cloth, contact with the ground and steering poses.

The [gallery packer](../../tools/knight-gallery.mjs) creates a smaller download with embedded textures. The road loads the larger textures separately and warms its shaders before enabling play.

## Where to look

- The other example programs live under [examples](../../examples/). The scene owns the camera, input, collision, weathering and detail switches.
- [The town layout](castle/settlement.mjs) locates the wall sections, market, dwellings and gate. The moving bridge has a separate pivot.
- [The crowd](crowd/index.js) shares body meshes and pose tables. WebGPU compute updates contacts, movement and the limbs released by a finishing hit. Indirect draws select the visible people at each detail level.
- [The woodland](wood.js) instances three oak variants and switches from full trees to octahedral impostors. Each distant canopy blends three views from a 49-picture atlas.
- [The vehicle](buggy/index.js) updates suspension and tyre forces. [The tracks](tracks.js) use GPU storage for displaced ground and ballistic spray.
- [The clothing solver](kernel.rs) runs in WebAssembly. It uses the same local coordinates as the driver's seated pose.

For reproducible views use `?start=market`, `?start=wood` or `?start=bridge`. Add `explore` for free flight. The optional quality setting accepts `full`, `balanced` or `light`.
