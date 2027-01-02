import { CAPACITY } from './capacity.js';
export const physics = /*wgsl*/ `
struct Agent {
  loc:vec4f, // x z heading stride
  act:vec4f, // speed health stagger/fall clock hit ID
  fit:vec4f, // height walk distance gait living
  work:vec4f, // next xz, previous or impulse xz
  home:vec4f, // town centre OR prior speed & rest blend, phase offset, stall
}
struct Data {
  step:vec4f, // dt seconds count bridge
  player:vec4f,
  swordA:vec4f,swordB:vec4f,endA:vec4f,endB:vec4f,
  car:vec4f,lastCar:vec4f,
  eye:vec4f,
  planes:array<vec4f,6>,
  cuts:vec4f,
}
struct Joint { p:vec4f, q:vec4f }
struct Body { joints:array<Joint,16>, prev:array<vec4f,16>,socket:vec4f,priorSocket:vec4f }
@group(0) @binding(0) var<uniform> in_:Data;
@group(0) @binding(1) var<storage,read_write> people:array<Agent>;
@group(0) @binding(2) var<storage,read> poses:array<Joint>;
@group(0) @binding(3) var<storage,read_write> bodies:array<Body>;
@group(0) @binding(4) var<storage,read_write> order:array<u32>;
@group(0) @binding(5) var<storage,read_write> counts:array<atomic<u32>>;
@group(0) @binding(6) var<storage,read_write> links:array<atomic<u32>>;
@group(0) @binding(7) var<storage,read> height:array<f32>;
@group(0) @binding(8) var<storage,read> trees:array<vec4f>;
fn sampleY(i:u32,j:u32)->f32{return height[i+j*513u];}
fn terrain(p:vec2f)->f32{
 if(abs(p.x)<3.5&&p.y>25.66&&p.y<36.&&in_.step.w<.5){return -2.;}
 if(abs(p.x)<24.&&p.y>25.&&p.y<98.){return 0.;}
 let u=clamp(p*2.+vec2f(256.,192.),vec2f(0.),vec2f(511.999));
 let a=u32(u.x); let b=u32(u.y);
 return mix(mix(sampleY(a,b),sampleY(a+1,b),fract(u.x)),mix(sampleY(a,b+1),sampleY(a+1,b+1),fract(u.x)),fract(u.y));
}
fn cell(p:vec2f)->u32{
 let c=vec2u(floor(p)+vec2f(1024.))%vec2u(128u);
 return c.x+128u*c.y;
}
fn rot(q:vec4f,v:vec3f)->vec3f{return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
fn mul(a:vec4f,b:vec4f)->vec4f{return vec4f(a.w*b.xyz+b.w*a.xyz+cross(a.xyz,b.xyz),a.w*b.w-dot(a.xyz,b.xyz));}
fn turn(y:f32)->vec4f{return vec4f(0,sin(y*.5),0,cos(y*.5));}
fn dir(y:f32)->vec2f{return vec2f(sin(y),cos(y));}
fn unit(d:vec2f)->vec2f{return d/max(length(d),.00001);}
fn hitPoint(a:vec3f,b:vec3f,p:vec3f)->f32{
 let l=b-a;return distance(p,a+l*clamp(dot(l,p-a)/max(dot(l,l),.00001),0.,1.));
}
const parents=array<u32,16>(0,0,1,2,1,4,5,1,7,8,0,10,11,0,13,14);
const radii=array<f32,16>(.139,.155,.081,.102,.075,.062,.046,.075,.062,.046,.093,.071,.057,.093,.071,.057);
// A 0 region is a miss. Return the first contact in time, then the
// nearest capsule at that time. A forearm absent at spawn cannot be struck.
fn absent(id:u32,j:u32)->bool{
 return (j==6u&&id%13u!=5u&&id%17u==7u)||(j==9u&&id%13u==5u);
}
fn sword(id:u32)->u32{
 let r=in_.swordB.xyz-in_.swordA.xyz;
 let s=in_.endB.xyz-in_.endA.xyz;
 let travel=max(distance(in_.swordA.xyz,in_.endA.xyz),distance(in_.swordB.xyz,in_.endB.xyz));
 let n=clamp(u32(ceil(travel/.035)),1u,96u);
 let h=people[id].fit.x;
 for(var k=0u;k<=n;k++){
  let t=f32(k)/f32(n);let a=mix(in_.swordA.xyz,in_.endA.xyz,t);let b=a+mix(r,s,t);
  var best=0.;var region=0u;
  for(var j=0u;j<16u;j++){
   if(absent(id,j)){continue;}
   let p=bodies[id].joints[j].p.xyz;
   let e=bodies[id].joints[parents[j]].p.xyz;
   let radius=radii[j]*h+.015;
   var d=hitPoint(a,b,p);
   for(var m=1;m<=5;m++){d=min(d,hitPoint(a,b,mix(p,e,f32(m)*.2)));}
   if(j==3u){d=min(d,hitPoint(a,b,p+rot(bodies[id].joints[j].q,vec3f(0,.13,.024)*h)));}
   if(d<=radius&&(region==0u||d-radius<best)){best=d-radius;region=j+1u;}
  }
  if(region!=0u){return region;}
 }
 return 0u;
}
fn releaseJoint(id:u32,root:u32){
 if(root!=5u&&root!=8u&&root!=11u&&root!=14u){return;}
 bodies[id].socket=vec4f(bodies[id].joints[root].p.xyz,f32(root));
}
// A sweeping front or rear tyre can catch a lower leg. The higher
// bodywork can clip an outstretched arm outside its wheel track.
fn vehicleJoint(id:u32,axis:vec2f,across:vec2f)->u32{
 let car=in_.car;
 if(abs(car.w)<7.||bodies[id].joints[0].p.w<=0.){return 0u;}
 var best=1e4;var joint=0u;
 for(var j=5u;j<=14u;j+=3u){
  if(absent(id,j+1u)){continue;}
  let leg=j>8u;
  for(var sample=0;sample<=4;sample++){
   let p=mix(bodies[id].joints[j].p.xyz,bodies[id].joints[j+1u].p.xyz,f32(sample)*.25);
   let r=p.xz-car.xy;
   let y=p.y-in_.lastCar.z;
   let side=abs(dot(r,across));
   let z=dot(r,axis)*sign(car.w);
   let near=select(abs(side-.98),abs(side-.83),leg);
   if(near>select(.14,.225,leg)||y<.01||y>select(1.24,.66,leg)||(!leg&&y<.68)){continue;}
   if(z< -1.79-abs(car.w)*in_.step.x||z>1.8){continue;}
   let score=near+abs(z-1.4)*.08;
   if(score<best){best=score;joint=j;}
  }
 }
 return joint;
}
fn zone(p:vec2f,old:vec2f,alive:bool)->vec2f{
 if(alive){
  return vec2f(sign(old.x)*clamp(abs(p.x),4.,select(8.29,9.3,p.y>65.)),clamp(p.y,45.,81.));
 }
 // The crowd approaches through the gate and never steps onto the moat.
 let bridgeDown=in_.step.w>.5;
 if(old.y<=25.66&&(!bridgeDown||abs(p.x)>2.38)){return vec2f(p.x,min(p.y,25.66));}
 if(p.y>25.66||old.y>25.66){
  return vec2f(clamp(p.x,-2.38,2.38),min(p.y,35.6));
 }
 return p;
}
@compute @workgroup_size(64)
fn walk(@builtin(global_invocation_id) idx:vec3u){
 let id=idx.x;if(id>=u32(in_.step.z)){return;}
 var a=people[id];let dt=in_.step.x;let x=a.loc.xy;
 if(x.y>25.66&&x.y<36.&&abs(x.x)<2.5&&in_.step.w<.5&&a.fit.w<.5&&a.act.y!=-2.){
  a.act.y=-2.;a.act.z=0.;a.work=vec4f(x,0.,-.41);
  people[id]=a;atomicAdd(&counts[23],1u);return;
 }
 if(a.act.y<=0.){return;}
 bodies[id].socket=vec4f(0.);
 let town=a.fit.w>.5;
 let player=in_.player.xz;
 let gap=distance(x,player);
 let toward=unit(player-x);
 let car=in_.car;let axis=dir(car.z);
 let offset=x-car.xy;
 let across=vec2f(axis.y,-axis.x);
 let along=clamp(dot(axis,offset),-1.42,1.42);
 let nearest=car.xy+along*axis;
 let d=dot(offset,axis);
 let v=dot(offset,across);
 var push=vec2f(0.);
 if(!town){
  if(abs(car.w)>1.4 && abs(v)<1.16 && d>=-1.8-max(0.,car.w*dt)&&d<=1.8+max(0.,-car.w*dt) && abs(in_.lastCar.z-terrain(x))<1.16){
   releaseJoint(id,vehicleJoint(id,axis,across));
   a.act.y=0.;a.work=vec4f(x,axis*car.w*.71+unit(offset)*1.2);a.act.z=0.;
   atomicAdd(&counts[22],1u);
  }else if(in_.swordA.w>0.&&a.act.w!=in_.swordA.w&&gap<3.45 ){
   let region=sword(id);
   if(region>0u){
   a.act.w=in_.swordA.w;a.act.y-=in_.swordB.w;atomicAdd(&counts[20],1u);
   a.act.z=.63;
   if(a.act.y<=0.){releaseJoint(id,region-2u);a.work=vec4f(x,-toward*3.65);a.act.z=0.;atomicAdd(&counts[21],1u);}
   }
  }
  if(a.act.y<=0.){people[id]=a;return;}
 }
 a.act.z=max(0.,a.act.z-dt);
 var goal=player;
 if(town){
  let t=in_.step.y*(.194+.054*cos(a.home.z))+a.home.z;
  goal=a.home.xy+vec2f(1.32*cos(t),4.36*sin(t));
  if(a.home.w>.5){goal=a.home.xy+dir(a.home.z+t)*.043;}
 }else{
  if(player.y>25.66&&x.y<=25.66){goal=vec2f(clamp(player.x,-1.54,1.54),select(24.8,32.,in_.step.w>.5));}
  if(player.y<26.&&x.y>36.){goal=vec2f(0.,30.);}
 }
 let delta=goal-x;let lengthTo=length(delta);
 let drift=select(.092*sin(a.home.z+in_.step.y*.72),0.,gap<3.||town);
 let diff=atan2(delta.x,delta.y)+drift-a.loc.z;
 let yaw=a.loc.z+clamp(atan2(sin(diff),cos(diff)),-3.7*dt,3.7*dt);
 a.loc.z=select(yaw,sign(x.x)*select(1.06,2.15,id%4u>=2u)+.11*sin(in_.step.y*.64+a.home.z),a.home.w>.5&&dt>0.);
 let speed=a.act.x*smoothstep(.05,.95,lengthTo)*smoothstep(-.3,.87,cos(diff));
 var step=dir(yaw)*speed*dt;
 if(a.home.w>.5){step=(goal-x)*min(dt*1.71,1.);}
 if(!town&&gap<1.){step*=smoothstep(.66,1.,gap);}
 if(a.act.z>0.){step=-toward*dt*2.55*smoothstep(.22,.57,a.act.z);}
 if(gap<.72 && abs(in_.player.y-terrain(x))<1.6){push-=toward*(.72-gap);}
 if(distance(x,nearest)<1.24){push+=unit(x-nearest)*(1.24-distance(x,nearest));}
 if(!town){
  // Approach the parked capsule from its free side. Keep the tangent so
  // shoulders at the corners can still slide around the vehicle.
  let carN=unit(x-nearest);
  let inward=dot(step,carN);
  step+=carN*max(0.,-inward-max(0.,distance(x,nearest)-1.24));
  for(var j=0u;j<u32(in_.cuts.w);j++){
   let tree=trees[j];let deltaTree=x-tree.xy;
   let radiusTree=tree.z*.6+.38;
   let dTree=length(deltaTree);
   if(dTree<radiusTree+1.2){
    let normal=select(unit(deltaTree),vec2f(1.,0.),dTree<.00001);
    let tangent=vec2f(normal.y,-normal.x);
    step+=tangent*select(-1.,1.,dot(step,tangent)>=0.)*length(step)*smoothstep(0.,1.2,radiusTree+1.2-dTree);
    push+=normal*max(0.,radiusTree-dTree);
   }
  }
 }
 a.work=vec4f(zone(x+step+push,x,town),x);
 people[id]=a;
}
@compute @workgroup_size(64)
fn bin(@builtin(global_invocation_id) idx:vec3u){
 let i=idx.x;if(i>=u32(in_.step.z)||people[i].act.y<=0.){return;}
 let c=cell(people[i].work.xy);
 let j=atomicExchange(&links[c],i+1u);
 atomicStore(&links[16384u+i],j);
}
@compute @workgroup_size(64)
fn space(@builtin(global_invocation_id) idx:vec3u){
 let i=idx.x;if(i>=u32(in_.step.z)||people[i].act.y<=0.){return;}
 let p=people[i].work.xy;var push=vec2f(0.);
 for(var x=-1;x<=1;x++){for(var z=-1;z<=1;z++){
  var j=atomicLoad(&links[cell(p+vec2f(f32(x),f32(z)))]);
  while(j!=0u){j-=1u;if(i!=j){
   let d=p-people[j].work.xy;let l=length(d);
   let required=.378*(people[i].fit.x+people[j].fit.x);
   // Six simultaneous neighbours share the correction.
   if(l<required){push+=select(unit(d),vec2f(select(-1.,1.,i<j),0.),l<.00001)*(required-l)*.155;}
  }j=atomicLoad(&links[16384u+j]);}
 }}
 people[i].loc.x=p.x+push.x;people[i].loc.y=p.y+push.y;
}
@compute @workgroup_size(64)
fn apply(@builtin(global_invocation_id) idx:vec3u){
 let i=idx.x;if(i>=u32(in_.step.z)||people[i].act.y<=0.){return;}
 var a=people[i];var p=zone(a.loc.xy,a.work.zw,a.fit.w>.5);
 // Keep the clearance in every pressure pass, including the last one.
 let axis=dir(in_.car.z);
 let ab=p-in_.car.xy;
 let q=ab-axis*clamp(dot(axis,ab),-1.42,1.42);
 if(length(q)<1.24){p=zone(p+unit(q)*(1.24-length(q)),a.work.zw,a.fit.w>.5);}
 a.work.x=p.x;a.work.y=p.y;people[i]=a;
}
@compute @workgroup_size(64)
fn spacing(@builtin(global_invocation_id) idx:vec3u){
 // A finite number of Jacobi passes alone lets a long queue compress. Reserve half
 // the initial gap per participant on every old separating axis. The two budgets
 // add up to the actual available space even if one participant is blocked.
 let i=idx.x;if(i>=u32(in_.step.z)||people[i].act.y<=0.){return;}
 let p=people[i].work.zw;
 let movement=people[i].work.xy-p;
 var limit=min(1.,.122/max(length(movement),.0001));
 for(var x=-1;x<=1;x++){for(var z=-1;z<=1;z++){
  var j=atomicLoad(&links[cell(p+vec2f(f32(x),f32(z)))]);
  while(j!=0u){j-=1u;if(i!=j){
   let d=people[j].work.zw-p;let l=length(d);
   let required=.333*(people[i].fit.x+people[j].fit.x);
   if(l<required+.25){
    let closing=dot(movement,unit(d));
    if(closing>0.){limit=min(limit,max(0.,(l-required)*.5/closing));}
   }
  }j=atomicLoad(&links[16384u+j]);}
 }}
 // Ease back into motion as gaps open in a queue. Emergency pushes
 // from a weapon, moving vehicle or player must still resolve immediately.
 let dt=in_.step.x;
 let car=in_.car;
 let ab=p-car.xy;
 let axis=dir(car.z);
 let radius=length(ab-axis*clamp(dot(axis,ab),-1.42,1.42));
 if(people[i].fit.w<.5 && people[i].act.z<=0. && radius>=1.239 && distance(p,in_.player.xz)>.72){
   let allowed=(people[i].home.x+dt*3.6)*dt;
   limit=min(limit,allowed/max(length(movement),.00001));
 }
 let destination=p+movement*limit;
 people[i].work.x=destination.x;people[i].work.y=destination.y;
}
@compute @workgroup_size(64)
fn pose(@builtin(global_invocation_id) idx:vec3u){
 let i=idx.x;if(i>=u32(in_.step.z)){return;}
 var a=people[i];let h=a.fit.x;
 let p=a.work.xy;
 if(a.act.y<=0.){return;}
 let dt=in_.step.x;
 var rest=0.;
 if(a.fit.w<.5 && dt>0.){
   a.home.x=distance(p,a.work.zw)/dt;
   let idleGoal=1.-smoothstep(.025,.30,a.home.x);
   a.home.y=mix(a.home.y,idleGoal,1.-exp(-dt*5.));
   rest=a.home.y;
 }
 let stride=select(fract(a.loc.w+distance(p,a.work.zw)/(a.fit.y*h)),0.,a.home.w>.5);
 a.loc=vec4f(p,a.loc.z,stride);
 let key=stride*64.;
 let frame=u32(key);
 let clip=select(u32(a.fit.z)*1024u,4096u,a.home.w>.5);
 let root=vec3f(p.x,terrain(p),p.y);let yaw=turn(a.loc.z);
 let impulse=sin(a.act.z*4.98665);
 let recoil=vec4f(-sin(impulse*.43),0,0,cos(impulse*.43));
 var waist=vec3f(0.);
 for(var j=0u;j<16u;j++){
  let b=poses[clip+16u*frame+j];let c=poses[clip+16u*((frame+1u)%64u)+j];
  var offset=mix(b.p.xyz,c.p.xyz,fract(key));
  var q=normalize(mix(b.q,c.q,fract(key)));
  // Let a blocked walker plant both feet. Keep the undead arm pose,
  // with a little breathing and a slow independent look instead of a frozen stride.
  if(rest>0.001){
   let phase=in_.step.y*(1.38+.2*sin(a.home.z))+a.home.z;
   let idle=poses[4096u+j];
   let planted=select(0.,rest,j==0u||j>=10u);
   offset=mix(offset,idle.p.xyz,planted);
   let signQ=select(-1.,1.,dot(q,idle.q)>=0.);
   q=normalize(mix(q,idle.q*signQ,planted));
   if(j>=1u&&j<10u){
     offset.y+=.009*rest*sin(phase);
     offset.z+=.014*rest*cos(phase);
   }
   if(j==3u){q=mul(q,turn(.13*rest*sin(phase*.77)));}
  }
  if(j==1u){waist=offset;}
  if(a.home.w>.5&&j==3u){q=mul(q,turn(.28*sin(in_.step.y*.8+a.home.z)));}
  if(j>=1u&&j<10u){offset=waist+rot(recoil,offset-waist);q=mul(recoil,q);}
  let position=root+h*rot(yaw,offset);
  bodies[i].joints[j]=Joint(vec4f(position,h),mul(yaw,q));
 }
 people[i]=a;
}
@compute @workgroup_size(64)
fn cull(@builtin(global_invocation_id) idx:vec3u){
 let i=idx.x;if(i>=u32(in_.step.z)){return;}
 if(people[i].act.y==-2.&&people[i].act.z>1.2){return;}
 let p=bodies[i].joints[0].p;
 let detached=u32(bodies[i].socket.w);
 for(var j=0;j<6;j++){
  if(dot(in_.planes[j],vec4f(p.xyz,1.))< -2. &&
     (detached==0u||dot(in_.planes[j],vec4f(bodies[i].joints[detached].p.xyz,1.))< -1.)){return;}
 }
 let px=in_.eye.w*p.w/max(.1,distance(in_.eye.xyz,p.xyz));
 var level=select(0u,1u,px<in_.cuts.x);
 if(px<in_.cuts.y){level=2u;}
 if(px<in_.cuts.z&&people[i].act.y>0.){level=3u;}
 if(level==3u){
  let loc=people[i].loc;
  let look=unit(in_.eye.xz-loc.xy);
  let view=floor(fract((atan2(look.x,look.y)-loc.z)/6.2831853+.0625)*8.);
  let phase=people[i].fit.z*8.+floor(loc.w*8.);
  bodies[i].prev[0]=vec4f(loc.x,terrain(loc.xy),loc.y,view+phase*8.);
  bodies[i].prev[1]=vec4f(look.y,0.,-look.x,p.w);
 }
 let k=atomicAdd(&counts[level*5u+1u],1u);
 order[level*${CAPACITY}u+k]=i;
}
`;
