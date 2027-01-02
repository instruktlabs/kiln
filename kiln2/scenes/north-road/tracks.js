import * as T from 'three';
import {
  clamp,
  dot,
  Fn,
  float,
  instanceIndex,
  materialColor,
  mix,
  normalize,
  normalLocal,
  positionGeometry,
  positionLocal,
  smoothstep,
  storage,
  uint,
  uniform,
  vec2,
  vec3,
} from 'three/tsl';
import { bootSamples } from './feet.js';
import { pools } from './layout.mjs';

// 6.25 cm texels. The top 24 bits record time at 60 Hz. New prints beat old
// prints and in one tick atomicMax keeps the deepest of coincident impacts.
const code = /*wgsl*/ `
struct Args { t:vec4f, contacts:array<vec4f,12>, pools:array<vec4f,16> }
@group(0) @binding(0) var<uniform> input:Args;
@group(0) @binding(1) var<storage,read_write> map:array<atomic<u32>>;
@group(0) @binding(2) var<storage,read> people:array<vec4f>;
@group(0) @binding(3) var<storage,read> joints:array<vec4f>;
@group(0) @binding(4) var<storage,read_write> prev:array<vec4f>;
@group(0) @binding(6) var<storage,read> surfaces:array<u32>;
@group(0) @binding(5) var<storage,read_write> drops:array<vec4f>;
fn noise(p:f32)->f32{return fract(sin(p*12.718)*13289.821);}
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid:vec3u){
 let i=gid.x;if(i>=6u+u32(input.t.z)*2u){return;}
 let car=i<4u;
 var p:vec3f;var yaw:f32;var force:f32;var speed:f32;
 if(i<6u){
  let at=input.contacts[2u*i];p=at.xyz;force=at.w;
  let how=input.contacts[2u*i+1u];yaw=how.x;speed=how.y;
 }else{
  let id=(i-6u)/2u;
  let loc=people[id*5u];
  if(people[id*5u+1u].y<=0.||people[id*5u+2u].w>.5){return;}
  yaw=loc.z;
  let j=48u*id+select(24u,30u,i%2u==1u);
  p=joints[j].xyz;
  speed=people[id*5u+1u].x;
  force=select(0.,.65,p.y<=joints[48u*id+select(30u,24u,i%2u==1u)].y+.012);
 }
 let old=prev[i];prev[i]=vec4f(p,force);
 if(force<=0.){return;}
 let axis=vec2f(sin(yaw),cos(yaw));let crossway=vec2f(axis.y,-axis.x);
 let center=p.xz+select(.056,0.,car)*axis;
 if(any(abs(center-vec2f(0.,16.))>vec2f(63.))){return;}
 let stretch=select(0.,min(2.5,distance(p.xz,old.xz)),car&&old.w>0.);
 if(!car && old.w>0. && distance(old.xz,p.xz)<.018){return;}
 let struck=old.w<=0.||car;
 let radius=select(.091,.164,car);
 let n=u32(ceil(stretch*16.))+1u;
 for(var s=0u;s<n;s++){
  let c=center-(p.xz-old.xz)*f32(s)/f32(n);
  let k=(c+vec2f(64.,48.))*16.;
  for(var y=-3;y<=3;y++){for(var x=-3;x<=3;x++){
   let cell=vec2i(k)+vec2i(x,y);
   let v=(vec2f(cell)+.5-k)/16.;
   let along=dot(v,axis);let lateral=dot(v,crossway);
   let r=length(vec2f(lateral/radius,along/.172));
   let tread=select(1.,.67,car&&fract((dot(c,axis)+along+abs(lateral)*.72)*7.)<.38);
   let press=(1.-smoothstep(.61,1.19,r))*tread*clamp(force,.35,1.);
   if(press>.01){atomicMax(&map[u32(cell.y)*2048u+u32(cell.x)],u32(input.t.x*60.)*256u+u32(press*255.));}
  }}
 }
 if(!struck||abs(speed)<.2){return;}
 let cell=vec2u((center+vec2f(64.,48.))*4.);
 if(surfaces[cell.x+512u*cell.y]==0u){return;}
 var wet=0.;
 for(var j=0u;j<16u;j+=2u){
  let a=input.pools[j];let b=input.pools[j+1u];let d=center-a.xy;
  wet=max(wet,1.-length(vec2f(dot(d,b.xy),dot(d,b.zw))/a.zw));
 }
 if(wet<.03){return;}
 let signV=select(-1.,1.,speed>0.);
 let vel=min(abs(speed),14.);
 // Rate per second for tyres, per contact for a step. A random fractional
 // tail avoids producing twice the clods on a 120 Hz display.
 let budget=select(5.,min(30.,input.t.y*60.*min(15.,3.8+vel*2.1)),car);
 let number=u32(budget+noise(input.t.x+f32(i)));
 for(var k=0u;k<number;k++){
  let seed=f32(i*471u+k*113u)+input.t.x;
  let edge=select(-1.,1.,i%2u==0u);
  let lateral=(noise(seed)-.5)*(.8+vel*.38)+select(0.,edge*(.25+vel*.081),car);
  let v=-axis*signV*vel*(.21+.65*noise(seed+.3))+crossway*lateral;
  let lift=select(.6+.56*vel,min(5.25,1.05+.76*vel),car)*(.35+noise(seed+.8))*min(1.,wet*4.)*sqrt(min(force,1.35));
  // Keep tyre and foot contacts in disjoint ranges, including in the horde.
  let tire=i*384u+((u32(input.t.w)*31u+k)%384u);
  let foot=1536u+((i*31u+k+u32(input.t.w)*127u)%512u);
  let id=select(foot,tire,car)*2u;
  drops[id]=vec4f(p.x,p.y+.036,p.z,input.t.x);
  drops[id+1u]=vec4f(v.x,lift,v.y,select(.003,.005,car)+select(.014,.024,car)*pow(noise(seed+.17),2.));
 }
}`;

export async function createTracks(ctx) {
  const { renderer, body, buggy, crowd, scene } = ctx,
    backend = renderer.backend,
    { device } = backend;
  const clock = uniform(1);
  const depth = new T.StorageBufferAttribute(2048 ** 2, 1, Uint32Array);
  const spray = new T.StorageBufferAttribute(4096, 4);
  for (const a of [depth, spray]) backend.createStorageAttribute(a);
  const store = storage(depth, 'uint', depth.count).toReadOnly(),
    drop = storage(spray, 'vec4', spray.count).toReadOnly();
  const packed = Fn(([v]) => {
    const cell = v.add(vec2Origin).mul(16).floor().clamp(0, 2047);
    return store.element(uint(cell.y).mul(uint(2048)).add(uint(cell.x)));
  });
  const vec2Origin = vec2(64, 48);
  const trace = Fn(([v, fade]) => {
    const n = packed(v),
      age = clock.sub(float(n.shiftRight(uint(8))).div(60));
    return float(n.bitAnd(uint(255)))
      .div(255)
      .mul(clamp(float(1).sub(age.div(fade)), 0, 1));
  });
  const mat = new T.MeshStandardNodeMaterial({ color: 0x4b311f, roughness: 0.56 });
  mat.positionNode = Fn(() => {
    const j = instanceIndex.mul(uint(2)),
      o = drop.element(j),
      v = drop.element(j.add(uint(1)));
    const t = clock.sub(o.w),
      ballistic = t.mul(v.y.sub(t.mul(4.905)));
    // Stretch droplets along their instantaneous velocity. A soft cap prevents
    // thin streaks on hard launches. Use the inverse stretch for the normals.
    const velocity = vec3(v.x, v.y.sub(t.mul(9.81)), v.z);
    const axis = velocity.div(velocity.length().max(0.001));
    const stretch = velocity.length().mul(0.19).min(0.96);
    const point = positionLocal.add(axis.mul(dot(axis, positionLocal)).mul(stretch));
    const n = normalLocal.toVar();
    normalLocal.assign(normalize(n.sub(axis.mul(dot(axis, n)).mul(stretch.div(stretch.add(1))))));
    return o.xyz
      .add(vec3(v.x.mul(t), ballistic, v.z.mul(t)))
      .add(point.mul(v.w).mul(ballistic.greaterThan(0).select(1, 0)));
  })();
  const lump = new T.IcosahedronGeometry(1, 0);
  lump.setAttribute('normal', lump.attributes.position.clone());
  const mesh = new T.Mesh(lump, mat);
  mesh.count = 2048;
  mesh.name = 'mud spray';
  mesh.frustumCulled = false;
  scene.add(mesh);
  const blank = (size, usage = GPUBufferUsage.STORAGE) => device.createBuffer({ size, usage });
  const data = new Float32Array(116);
  for (let i = 0; i < pools.length; i++) {
    const [x, z, a, b, r] = pools[i],
      c = Math.cos(r),
      s = Math.sin(r);
    data.set([x, z, a, b, c, s, -s, c], 52 + i * 8);
  }
  const args = blank(data.byteLength, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
  const source = device.createShaderModule({ code });
  const errors = (await source.getCompilationInfo()).messages.filter((m) => m.type === 'error');
  if (errors.length) throw Error(errors.map((m) => `${m.lineNum} ${m.message}`).join('/'));
  const pipeline = await device.createComputePipelineAsync({
    layout: 'auto',
    compute: { module: source, entryPoint: 'main' },
  });
  const mudMap = new Uint32Array(512 * 512);
  for (const [x, z, r, h] of pools) {
    const span = Math.ceil(Math.max(r, h) * 4);
    for (
      let j = Math.max(0, Math.floor((z + 48) * 4) - span);
      j < Math.min(512, (z + 48) * 4 + span + 1);
      j++
    )
      for (
        let i = Math.max(0, Math.floor((x + 64) * 4) - span);
        i < Math.min(512, (x + 64) * 4 + span + 1);
        i++
      )
        mudMap[j * 512 + i] = +(ctx.surface((i + 0.5) / 4 - 64, (j + 0.5) / 4 - 48) === 'mud');
  }
  const mud = blank(mudMap.byteLength, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
  device.queue.writeBuffer(mud, 0, mudMap);
  const resources = [
    args,
    backend.get(depth).buffer,
    crowd?.resources[1] ?? blank(80),
    crowd?.resources[3] ?? blank(768),
    blank(2100 * 16),
    backend.get(spray).buffer,
    mud,
  ];
  const group = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: resources.map((buffer, binding) => ({ binding, resource: { buffer } })),
  });
  const boots = body.getObjectByName('boots') ?? body.getObjectByName('left_boot'),
    stain = uniform(0);
  const leather = new T.MeshStandardNodeMaterial();
  for (const key of [
    'map',
    'normalMap',
    'roughnessMap',
    'roughness',
    'color',
    'vertexColors',
    'metalness',
    'metalnessMap',
  ])
    leather[key] = boots.material[key];
  const speckle = positionGeometry
    .mul(61)
    .sin()
    .dot(vec3(1.4, 1.7, 2.1))
    .mul(84.19)
    .sin()
    .mul(0.5)
    .add(0.5);
  const staining = stain
    .mul(smoothstep(0.02, 0.4, positionGeometry.y).oneMinus())
    .mul(smoothstep(0.39, 0.76, speckle));
  leather.colorNode = mix(materialColor.rgb, vec3(0.14, 0.064, 0.024), staining);
  boots.material = leather;
  const right = body.getObjectByName('right_boot');
  if (right) right.material = leather;
  const soles = [bootSamples(body, 0), bootSamples(body, 1)],
    foot = new T.Vector3();
  let tick = 0;
  function update(dt, frame) {
    const stats = crowd?.stats();
    clock.value += dt;
    data.set([clock.value, dt, stats ? stats.count + stats.town : 0, ++tick]);
    buggy.wheels.forEach((w, j) => {
      data.set([...w.point.toArray(), w.load * 0.51, buggy.yaw, buggy.speed, 0, 0], 4 + j * 8);
    });
    for (const [j, { sole, points }] of soles.entries()) {
      sole.getVertexPosition(points[1], foot).applyMatrix4(sole.matrixWorld);
      if (!frame.riding && foot.y - body.position.y < 0.02) {
        const wet = ctx.surface(foot.x, foot.z) === 'mud';
        stain.value = T.MathUtils.clamp(stain.value + dt * (wet ? 1.9 : -0.006), 0, 1);
      }
      data.set(
        [
          ...foot.toArray(),
          frame.riding || foot.y - body.position.y > 0.02 ? 0 : 0.87,
          frame.yaw,
          frame.clip.startsWith('run') ? 3 : frame.clip.startsWith('walk') ? 1.4 : 0,
          0,
          0,
        ],
        36 + j * 8,
      );
    }
    device.queue.writeBuffer(args, 0, data);
    const enc = device.createCommandEncoder(),
      pass = enc.beginComputePass();
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, group);
    pass.dispatchWorkgroups(Math.ceil((6 + data[2] * 2) / 64));
    pass.end();
    device.queue.submit([enc.finish()]);
  }
  async function inspect(x, z) {
    const read = blank(64 * 64 * 4, GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ),
      enc = device.createCommandEncoder();
    const start = (Math.round((z + 48) * 16) - 32) * 2048 + Math.round((x + 64) * 16) - 32;
    for (let r = 0; r < 64; r++)
      enc.copyBufferToBuffer(resources[1], (start + r * 2048) * 4, read, r * 256, 256);
    device.queue.submit([enc.finish()]);
    await read.mapAsync(GPUMapMode.READ);
    const a = new Uint32Array(read.getMappedRange()).slice();
    read.unmap();
    read.destroy();
    return { changed: a.filter((k) => k > 0).length, peak: Math.max(...a.map((k) => k & 255)) };
  }
  return { trace, clock, update, inspect };
}
