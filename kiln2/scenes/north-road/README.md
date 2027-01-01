# North Road

Explore the gate, drive through the mud or walk up the east stair. The town has 36 residents. A slider changes the number of zombies outside the walls. The scene starts with 500.

## Controls

| Action                                | Keyboard or mouse                                                   |
| ------------------------------------- | ------------------------------------------------------------------- |
| Walk and run                          | WASD or arrows, Shift to run                                        |
| Draw or sheathe                       | R                                                                   |
| Cut or slash                          | J or K                                                              |
| Operate the bridge or board the buggy | E                                                                   |
| Drive                                 | W to accelerate, S to reverse, A and D to steer                     |
| Brake, recover and exit               | Space, F and E                                                      |
| Capture the mouse                     | Capture mouse or click in the scene. Escape releases it             |
| Look around                           | Move the captured mouse or drag the view. Scroll to zoom            |
| Explore scene or control the knight   | V                                                                   |
| Fly                                   | WASD and Q/E for height. Shift to go faster. Scroll to adjust speed |
| Show or hide statistics               | P                                                                   |

On a touch screen, drag the left stick and swipe the view. The actions change when you enter the buggy or fly.

## Local build

This is the scene source for the preview. The current build takes prepared media. A checkout alone cannot yet recreate the knight, castle, car, maps and tree bakes. Generated files stay out of Git and the package. From the package directory, after installing the locked dependencies, use the following with the prepared media folder and the motion timing file for the same knight.

```sh
rustc --target wasm32-unknown-unknown --crate-type=cdylib -C opt-level=3 -C panic=abort -C strip=symbols scenes/north-road/kernel.rs -o "$MEDIA/pose.wasm"
node tools/road.mjs "$MEDIA" "$CLOCKS" "$KNIGHT_GLB"
```

Serve `.kiln/site` on localhost with a static server. Open `/north-road/` in a WebGPU browser. All URLs resolve inside the directory. The clock file maps clip time to motion. The live cloak uses the triangle order of the exported wool panel, including its hem and lining. Rebuild its binding when the cut or the export changes.

The builder packs the full knight GLB, castle, pedal assembly and nine oak meshes without reordering their triangles. It also reads the packed buggy in `buggy/` and textures under `castle/`, `crowd/pictures/` and `oaks/`. It emits a self-contained JavaScript module, relocates large textures without resampling and derives the rig from the crowd programs. Omit the last argument to reuse a prepared web/sizes.json and compressed models. Geometry, maps and poses must be from the same revision.

## Where to look

- The example programs live under [examples](../../examples/). The scene owns the camera, input, collision, weathering and detail switches.
- [The town layout](castle/settlement.mjs) locates the wall sections, market, dwellings and gate. The moving bridge has a separate pivot.
- [The crowd](crowd/index.js) shares body meshes and pose tables. WebGPU compute updates contacts and movement. Indirect draws select the visible people at each detail level.
- [The woodland](wood.js) instances three oak variants and selects distance levels. Each distant canopy blends three views from a 49-picture atlas.
- [The vehicle](buggy/index.js) updates suspension and tyre forces. [The tracks](tracks.js) use GPU storage for displaced ground and ballistic spray.
- [The clothing solver](kernel.rs) runs in WebAssembly. It uses the same local coordinates as the driver's seated pose.

For reproducible views use `?start=market`, `?start=wood` or `?start=bridge`. Add `explore` for free flight. The optional quality setting accepts `full`, `balanced` or `light`.
