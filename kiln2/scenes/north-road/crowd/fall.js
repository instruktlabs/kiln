// Constrained point bodies. Each particle starts at the last displayed joint.
// Endpoint rotations transport the original skin frame, preserving its twist.
export const fall = /*wgsl*/ `
const linksA=array<u32,24>(0,1,2,1,4,5,1,7,8,0,10,11,0,13,14,4,10,0,0,1,1,4,7,0);
const linksB=array<u32,24>(1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,7,13,4,7,10,13,2,2,2);
const span=array<f32,24>(.24,.33,.072,.318,.311,.265,.318,.311,.265,.104,.43,.415,.104,.43,.415,.414,.208,.524,.524,.262,.262,.225,.225,.57);
const next=array<u32,16>(1,2,3,2,5,6,5,8,9,8,11,12,11,14,15,14);
const radius=array<f32,16>(.156,.142,.129,.163,.084,.066,.054,.084,.066,.054,.11,.083,.082,.11,.083,.082);
fn align(a:vec3f,b:vec3f)->vec4f{
 let av=a/max(.00001,length(a));
 let bv=b/max(.00001,length(b));
 return normalize(vec4f(cross(av,bv),max(.000001,1.+dot(av,bv))));
}
@compute @workgroup_size(64)
fn tumble(@builtin(global_invocation_id) idx:vec3u){
 let id=idx.x;if(id>=u32(in_.step.z)){return;}
 var a=people[id];
 if(a.act.y>0.||a.act.z>3.1||in_.step.x<=0.){return;}
 let h=a.fit.x;
 let n=clamp(u32(ceil(in_.step.x*90.)),1u,10u);
 let dt=in_.step.x/f32(n);
 var x:array<vec3f,17>;var prior:array<vec3f,17>;var p:array<vec3f,17>;
 let impulse=a.work.zw;
 let lift=min(5.,length(impulse)*.32+.99);
 // Split one joint into two particles, each retaining its own link.
 let root=u32(bodies[id].socket.w);let points=select(16u,17u,root!=0u);
 let centre=bodies[id].joints[0].p.xyz;
 for(var j=0u;j<16u;j++){
  let v=bodies[id].joints[j].p.xyz;
  x[j]=v;p[j]=v;
  if(a.act.z<=0.){
   let spin=1.+(v.y-centre.y)*.72;
   let kick=vec3f(impulse.x*spin,lift+.34*sin(f32(j)),impulse.y*spin);
   prior[j]=v-kick*dt;
   if(j==root&&root!=0u){x[16]=v;prior[16]=prior[j];}
   if(root!=0u&&(j==root||j==root+1u)){
    let lateral=unit(bodies[id].joints[root].p.xz-centre.xz)*2.1;
    prior[j]-=vec3f(lateral.x,1.55+f32(j-root)*1.3,lateral.y)*dt;
   }
  }else{
   let old=bodies[id].prev[j];
   prior[j]=v-(v-old.xyz)*dt/max(old.w,.0001);
  }
 }
 if(root!=0u&&a.act.z>0.){x[16]=bodies[id].socket.xyz;prior[16]=x[16]-(x[16]-bodies[id].priorSocket.xyz)*dt/max(.0001,bodies[id].priorSocket.w);}
 p[16]=x[16];
 for(var sub=0u;sub<n;sub++){
  for(var j=0u;j<points;j++){
   let v=x[j];let velocity=(v-prior[j])*.996;
   prior[j]=v;
   x[j]=v+velocity+vec3f(0,-12.,0)*dt*dt;
  }
  for(var round=0;round<6;round++){
   for(var k=0;k<24;k++){
    let l=linksA[k];let r=select(linksB[k],16u,root!=0u&&linksB[k]==root);
    let line=x[r]-x[l];let d=max(.000001,length(line));
    let pull=line*(.5-.5*h*span[k]/d);
    x[l]+=pull;x[r]-=pull;
   }
   for(var j=0u;j<points;j++){
    let g=terrain(x[j].xz)+radius[select(j,root,j==16u)]*h;
    if(x[j].y<g){
     let shift=x[j]-prior[j];
     x[j]=vec3f(x[j].x,g,x[j].z);
     prior[j]=x[j]-vec3f(shift.x*.72,max(0.,-shift.y*.05),shift.z*.72);
    }
   }
  }
 }
 for(var j=0u;j<16u;j++){
  let k=next[j];let endpoint=select(k,16u,root!=0u&&k==root&&j<root);
  var q=bodies[id].joints[j].q;
  q=normalize(mul(align(p[endpoint]-p[j],x[endpoint]-x[j]),q));
  bodies[id].joints[j]=Joint(vec4f(x[j],h),q);
  bodies[id].prev[j]=vec4f(prior[j],dt);
 }
 if(root!=0u){
  bodies[id].socket=vec4f(x[16],f32(root));bodies[id].priorSocket=vec4f(prior[16],dt);
 }
 a.act.z+=in_.step.x;a.loc.x=x[0].x;a.loc.y=x[0].z;
 people[id]=a;
}
`;
