---

name: kiln-scene
description: Compose saved Kiln assets in a playable or inspectable scene. Use for placement, terrain, controls, crowds and runtime integration.
---

# Compose a scene

Pin each GLB and its saved record. Read scale, orientation, support points, pivots and playable clearances from those files. Transform from asset space to the scene once. Keep terrain, controllers, device tiers and runtime derivatives in the scene. Recheck the standalone export separately.

Block out the camera route and walkable space first. Walk through openings, along stairs and around props. Drive over slopes, wet ground and trail edges. Align collision and visible terrain sampling. Track wheels and planted feet against the actual surface. Test entering and leaving vehicles in motion and at rest.

Separate crowd steering from animation. Give blocked agents a stable resting state and limit corrective impulses. Inspect pressure at a stationary obstacle. Check canopy lighting from both sides, silhouettes across distance changes and cached shadows from a moving camera. Check fullscreen and ordinary touch layouts with browser controls visible. Time loading, shader warmup and traversal on the intended devices. Report the tested route, resolution, population, frame times and missing coverage.
