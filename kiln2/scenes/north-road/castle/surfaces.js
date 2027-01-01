import * as T from 'three';
import {
  Break,
  color,
  Fn,
  float,
  If,
  Loop,
  mix,
  normalMap,
  parallaxDirection,
  positionLocal,
  positionView,
  positionWorld,
  smoothstep,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
} from 'three/tsl';

// Occlusion search at close range. 29 mm of relief in a repeating patch of 5.85 m.
// A first crossing brackets the stone surface; interpolate between its two samples.
function stoneSurface(source, relief, clock, comparison) {
  const m = new T.MeshStandardNodeMaterial({ vertexColors: true });
  m.name = 'ashlar';
  const offset = Fn(() => {
    const st = uv().toVar(),
      d = positionView.length(),
      look = parallaxDirection.toVar();
    If(d.lessThan(13), () => {
      const fade = smoothstep(4, 13, d).oneMinus();
      const step = look.xy.mul(fade.mul(0.029 / 5.85 / 10)).div(look.z.abs().max(0.24));
      const depth = float(0).toVar(),
        last = float(1).toVar();
      Loop(11, () => {
        const delta = texture(relief, st).level(0).r.oneMinus().sub(depth).toVar();
        If(delta.lessThanEqual(0), () => {
          st.addAssign(step.mul(delta.negate().div(last.sub(delta).max(0.0001))));
          Break();
        });
        last.assign(delta);
        depth.addAssign(0.1);
        st.subAssign(step);
      });
    });
    return st;
  })();
  const pig = texture(source.map, offset).rgb;
  m.colorNode = pig;
  m.roughnessNode = pig.r.mul(-0.17).add(0.96);
  m.normalNode = normalMap(texture(source.normalMap, offset), vec2(0.74, 0.74));
  const v = positionWorld;
  const hearth = v.sub(vec3(14.56, 1.55, 70.25)).length();
  const hall = vec3(v.x.abs(), v.y, v.z)
    .sub(vec3(7.3, 0.75, 90.65))
    .length();
  const home = v
    .sub(vec3(-14.79, 0.75, 70.77))
    .length()
    .min(v.sub(vec3(-14.79, 0.75, 76.77)).length());
  const glow = hearth.min(hall).min(home).mul(0.54).oneMinus().saturate().pow(2);
  m.emissiveNode = vec3(0.75, 0.19, 0.04).mul(glow).mul(clock.mul(8).sin().mul(0.16).add(0.88)).mul(pig);
  if (!comparison || comparison === 'tide') {
    const wet = smoothstep(-0.76, -0.22, v.y.add(pig.g.mul(0.25))).oneMinus();
    m.colorNode = pig.mul(mix(vec3(1), vec3(0.45, 0.61, 0.45), wet));
    m.roughnessNode = mix(m.roughnessNode, float(0.32), wet);
  }
  return m;
}

// The GLB has solid water for ordinary viewers. In play use only the top at y=-.85.
// A 1.15 m channel tapers towards the outer mud bank and retains depth at the quay.
function moatSurface(source, clock) {
  const m = new T.MeshStandardNodeMaterial();
  m.name = 'moat';
  const p = positionWorld.xz.sub(vec2(0, 67)).abs(),
    outer = p.x.sub(34).max(p.y.sub(41)).negate();
  const inner = p.x.sub(24).max(p.y.sub(31)),
    st = positionWorld.xz.div(7);
  const flow = st.add(vec2(0.019, -0.015).mul(clock));
  const chop = texture(source.normalMap, flow).xyz;
  const second = texture(
    source.normalMap,
    st.mul(1.61).add(vec2(-0.023, 0.036).mul(clock)).add(chop.xy.mul(0.019)),
  ).xyz;
  const wake = chop.x.add(second.y).sub(1);
  const depth = smoothstep(-0.13, 3.7, outer.add(wake.mul(0.38)))
    .mul(smoothstep(-2.2, 1.34, inner))
    .mul(1.15);
  const bed = texture(source.map, st.add(chop.xy.mul(0.034))).r;
  const stain = mix(color(0x756447), color(0x174542), smoothstep(0.02, 0.65, depth));
  const bottom = mix(stain, color(0x0a2630), smoothstep(0.55, 1.15, depth));
  const foam = smoothstep(0.09, 0.22, wake).mul(smoothstep(0, 0.82, inner.min(outer)).oneMinus());
  m.colorNode = bottom.mul(bed.add(0.53)).add(vec3(0.16, 0.21, 0.2).mul(foam));
  m.normalNode = normalMap(chop.add(second).mul(0.5), vec2(0.94, 0.88));
  m.roughnessNode = depth.mul(-0.11).add(0.31);
  return m;
}
export async function surfaces(scene, comparison = '') {
  const clock = uniform(0);
  const relief = await new T.TextureLoader().loadAsync(
    new URL('./castle/relief.png', import.meta.url).href,
  );
  relief.wrapS = relief.wrapT = T.RepeatWrapping;
  relief.flipY = false;
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const source = o.material;
    if (source.name === 'ashlar') o.material = stoneSurface(source, relief, clock, comparison);
    if (source.name === 'flame') {
      const m = new T.MeshStandardNodeMaterial({ vertexColors: true });
      const p = positionLocal;
      const pulse = p.x.mul(14.3).add(p.z.mul(19.2)).add(clock.mul(9)).sin();
      const base = p.x.greaterThan(12).select(1.25, p.x.lessThan(-12).select(0.38, 0.41));
      const h = p.y
        .sub(base)
        .saturate()
        .mul(smoothstep(2, 3, p.y).oneMinus());
      m.positionNode = p.add(
        vec3(pulse.mul(0.13), clock.mul(6.27).add(pulse.mul(2)).sin().mul(0.35), pulse.mul(0.085)).mul(
          h,
        ),
      );
      m.emissiveNode = vec3(1.6, 0.56, 0.08).mul(pulse.mul(0.23).add(1));
      if (!comparison || comparison === 'embers') {
        const fireY = positionWorld.y.sub(base);
        const wind = positionWorld.z
          .mul(35)
          .add(positionWorld.x.mul(23))
          .sub(clock.mul(4.3))
          .add(fireY.mul(17))
          .sin();
        const heat = smoothstep(0.06, 0.65, fireY.add(wind.mul(0.12)));
        m.emissiveNode = mix(vec3(2.9, 1.1, 0.14), vec3(0.64, 0.032, 0.002), heat).mul(
          pulse.mul(0.23).add(1),
        );
        m.opacityNode = positionWorld.y
          .greaterThan(3)
          .select(1, smoothstep(0.31, 0.67, heat.mul(0.58).add(wind.mul(0.24))).oneMinus());
        m.alphaTest = 0.36;
      }
      o.material = m;
    }
    if (source.name === 'water' && comparison !== 'flat') {
      o.geometry = new T.PlaneGeometry(68, 82).rotateX(-Math.PI / 2).translate(0, -0.85, 67);
      o.material = moatSurface(source, clock);
      o.castShadow = false;
    }
  });
  return (dt) => {
    clock.value += dt;
  };
}
