import {valleyCollision} from './landscape-collision.js';
import {loadOil,oilGLSL} from './oil.js';
import { seedMeadow } from './meadow.js';
import { createAtmosphere } from './atmosphere.js';
import { plantValley } from './groves.js';
import { createWildlife } from './wildlife.js';

const clamp=x=>Math.max(0,Math.min(1,x));
const TAU=Math.PI*2;
function ease(a,b,v){const t=clamp((v-a)/(b-a));return t*t*(3-2*t);}
function randomSequence(seed){return ()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;};}
function makeCanvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c.getContext('2d');}
function noiseTable(seed){
  const rand=randomSequence(seed),field=Float32Array.from({length:4096},rand);
  return(x,y)=>{
    const i=Math.floor(x),j=Math.floor(y),a=ease(0,1,x-i),b=ease(0,1,y-j);
    const at=(xx,yy)=>field[(xx&63)+(yy&63)*64];
    return (at(i,j)*(1-a)+at(i+1,j)*a)*(1-b)+(at(i,j+1)*(1-a)+at(i+1,j+1)*a)*b;
  };
}
function roadX(z){return .10*Math.max(0,-z)+2.5*Math.sin((-z-3)*.14)*ease(8,25,-z);}
function roadWidth(z){return 1.07+.13*Math.cos(z*.23)+.24*ease(-18,1,z);}
const riverX=z=>-13.2+2.15*Math.sin(z*.13)+.9*Math.sin(z*.34);
const riverWidth=z=>.70+.38*ease(-3,-32,z);
function terrainHeight(x,z){
  const lane=ease(1.24,6.2,Math.abs(x-roadX(z)));
  const meadow=.19*Math.cos(z*.44+x*.23)+.24*Math.sin(x*.54-z*.097)+.20*Math.cos(x*.19+z*.19);
  const verge=lane*(.18+meadow)*ease(2.0,8,Math.hypot(x,z));
  const radius=Math.hypot(x*.96,(z+14)*1.07),bearing=Math.atan2(x,-z-14);
  const hill=ease(27,62,radius)*(4.8+2.35*Math.sin(bearing*4.4+.62)+1.34*Math.sin(x*.112+z*.05)+1.22*Math.cos(x*.089-z*.107));
  const land=-.035+verge+hill;
  const ch=Math.abs(x-riverX(z)),bed=1.-ease(riverWidth(z)*.70,riverWidth(z)+1.1,ch);
  return land*(1.-bed)-.77*bed;
}
function rampGeometry(T,pos,col){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('color',new T.Float32BufferAttribute(col,3));return g;}
const gradeGLSL=`
${oilGLSL}
uniform float uP;uniform vec3 uHaze;uniform float uDensity;uniform float uWarm;
varying vec3 vWorld;varying float vDepth;
float localWash(){
  float reach=min(distance(vWorld.xz,vec2(2.4,-14.))/29.,1.);
  float edge=.018*sin(vWorld.x*.57+vWorld.z*.22)+.010*sin(vWorld.z*.91-vWorld.x*.42);
  return smoothstep(.69+.070*reach+edge,.870+.075*reach+edge,uP);
}
vec3 grade(vec3 pigment){
  float val=dot(pigment,vec3(.25,.57,.18));
  vec3 quiet=vec3(.89,.865,.809)*(.135+val*.67);
  quiet=mix(quiet,vec3(.68,.66,.60),uWarm);
  vec3 color=mix(quiet,pigment,localWash());
  float f=1.-exp(-uDensity*uDensity*vDepth*vDepth);
  return mix(color,uHaze,f);
}`;
const output=`
#include <tonemapping_fragment>
#include <colorspace_fragment>`;
const baseVertex=`
varying vec3 vWorld;varying float vDepth;varying vec2 vUv;
void main(){vUv=uv;vec4 w=modelMatrix*vec4(position,1.);vWorld=w.xyz;vec4 view=viewMatrix*w;vDepth=max(0.,-view.z);gl_Position=projectionMatrix*view;}`;
function colorMeshMaterial(T,common,warm){
  return new T.ShaderMaterial({uniforms:{...common,uWarm:{value:warm}},vertexColors:true,side:T.DoubleSide,
    vertexShader:`varying vec3 vWorld;varying float vDepth;varying vec3 vPigment;
    void main(){vPigment=color;vec4 w=modelMatrix*vec4(position,1.);vWorld=w.xyz;vec4 v=viewMatrix*w;vDepth=max(0.,-v.z);gl_Position=projectionMatrix*v;}`,
    fragmentShader:`${gradeGLSL}
    varying vec3 vPigment;void main(){
      vec3 n=abs(normalize(cross(dFdx(vWorld),dFdy(vWorld))));
      vec2 panel=n.y>max(n.x,n.z)?vWorld.xz:n.x>n.z?vWorld.zy:vWorld.xy;
      gl_FragColor=vec4(grade(oilPigment(vPigment,panel*.53,1.55)),1.);
    ${output}
    }`});
}

function noiseTexture(T){
  const ctx=makeCanvas(128,128),a=ctx.createImageData(128,128),r=randomSequence(120);
  for(let i=0;i<a.data.length;i+=4){a.data[i]=a.data[i+1]=a.data[i+2]=r()*255;a.data[i+3]=255;}
  ctx.putImageData(a,0,0);const tex=new T.CanvasTexture(ctx.canvas);tex.wrapS=tex.wrapT=T.RepeatWrapping;return tex;
}
function landscapeShadowTexture(T,colliders){
  const ctx=makeCanvas(512,512);ctx.fillStyle='#fff';ctx.fillRect(0,0,512,512);
  // The same plant locations supply navigation and a baked, broken canopy shadow.
  const rand=randomSequence(915);
  for(const {x,z,r,name,top,base} of colliders) {
    const px=(x+36)/72*512,py=(-z+12)/72*512;
    const stone=name.startsWith('rock'),s=stone?r*6.85:(r+(top-base)*.070)*7.12;
    const gradient=ctx.createRadialGradient(px,py,.2,px,py,s*1.8);
    gradient.addColorStop(0,'rgba(16,19,22,.63)');gradient.addColorStop(1,'rgba(16,19,22,0)');
    ctx.fillStyle=gradient;ctx.fillRect(px-s*2,py-s*2,s*4,s*4);
    if(stone)continue;
    for(let i=0;i<13;i++){
      const along=rand()*6.2*s,off=(rand()-.5)*s*3.0;
      ctx.fillStyle='rgba(28,37,45,'+(.06+.06*rand())+')';
      ctx.beginPath();ctx.ellipse(px+along*.63+off,py+along*.47+off*.22,(.61+rand()*.9)*s,(.32+rand()*.55)*s,.52,0,TAU);ctx.fill();
    }
  }
  const t=new T.CanvasTexture(ctx.canvas);return t;
}
function fieldMarks(T){
  const ctx=makeCanvas(1024,1024),rand=randomSequence(8776),noise=noiseTable(318);
  ctx.fillStyle='#eeeae0';ctx.fillRect(0,0,1024,1024);
  const paint=['#899e78','#8b9b70','#aeb381','#bbb28a','#a9ad8a'];
  for(let n=0;n<34000;n++){
    const x=rand()*1024,y=rand()*1024;
    const field=noise(x*.012,y*.016);
    const dir=-.6+field*1.2,sz=.8+rand()**1.5*9;
    ctx.strokeStyle=paint[n%paint.length];ctx.globalAlpha=.23+.46*rand();
    ctx.lineWidth=.6+1.5*rand();ctx.beginPath();ctx.moveTo(x,y);
    ctx.quadraticCurveTo(x+sz*dir*.30,y-sz*.43,x+sz*dir,y-sz);ctx.stroke();
  }
  ctx.globalAlpha=1;const tex=new T.CanvasTexture(ctx.canvas);tex.wrapS=tex.wrapT=T.RepeatWrapping;return tex;
}function makeGround(T,scene,common,shadows){
  const xs=[-92,-78,-67,-58,-50,-44,-38,-33,-29,-26], zs=[-101,-89,-80,-71,-63,-57,-52,-47];
  for(let x=-24;x<=24;x+=.65)xs.push(x);
  xs.push(26,29,33,38,44,50,58,67,78,92);
  for(let z=-44;z<=8;z+=.70)zs.push(z);
  zs.push(10,13,17,22,29,38,50,63,76);
  const verts=[],texcoords=[],idx=[];
  for(let j=0;j<zs.length;j++)for(let i=0;i<xs.length;i++){
    const x=xs[i],z=zs[j];verts.push(x,terrainHeight(x,z),z);texcoords.push(x/128,z/128);
    if(i+1<xs.length&&j+1<zs.length){const k=j*xs.length+i;idx.push(k,k+xs.length,k+1,k+1,k+xs.length,k+xs.length+1);}
  }
  const geom=new T.BufferGeometry();geom.setAttribute('position',new T.Float32BufferAttribute(verts,3));geom.setAttribute('uv',new T.Float32BufferAttribute(texcoords,2));geom.setIndex(idx);  const mat=new T.ShaderMaterial({uniforms:{...common,uWarm:{value:.21},uNoise:{value:noiseTexture(T)},uShadow:{value:shadows},uMarks:{value:fieldMarks(T)}},
    vertexShader:baseVertex,fragmentShader:`
      ${gradeGLSL}
      uniform sampler2D uNoise;uniform sampler2D uShadow;uniform sampler2D uMarks;uniform float uTime;
      float n(vec2 p){return texture2D(uNoise,(p+.5)/128.).r;}
      void main(){
        vec2 q=vWorld.xz;
        float mid=smoothstep(8.,25.,-q.y),center=.10*max(0.,-q.y)+2.5*sin((-q.y-3.)*.14)*mid;
        float w=1.07+.13*cos(q.y*.23)+.24*smoothstep(-18.,1.,q.y);
        float large=n(q*.22),m=n(q*.82),small=n(q*vec2(2.1,6.5)),detail=n(q*vec2(17.,24.));
        float brush=large*.51+m*.27+small*.22;
        float dist=abs(q.x-center)-w+(m-.5)*.46+(small-.5)*.14;
        float trail=1.-smoothstep(-.15,.14,dist);
        trail*=1.-smoothstep(40.,65.,-q.y);trail=max(trail,.82*(1.-smoothstep(1.5,4.2,length(q))));
        float ch=abs(q.x-(-13.2+2.15*sin(q.y*.13)+.9*sin(q.y*.34)));
        vec3 meadow=mix(vec3(.087,.158,.110),vec3(.227,.368,.188),smoothstep(.21,.75,brush));
        meadow=mix(meadow,vec3(.409,.446,.210),smoothstep(.49,.735,brush+.04*sin(q.y*.32-q.x*.14))*.79);
        vec3 marks=texture2D(uMarks,q/48.+.5).rgb;meadow*=mix(vec3(.64,.71,.62),vec3(1.06,1.06,1.01),smoothstep(vec3(.57),vec3(.91),marks));
        float light=smoothstep(.34,.70,n(q*.10+vec2(uTime*.008,0.))*.92+large*.12);
        meadow*=mix(vec3(.77,.87,.92),vec3(1.22,1.14,.96),light);
        vec3 sand=mix(vec3(.205,.165,.127),vec3(.443,.356,.254),smoothstep(.22,.77,brush*.86+detail*.14));
        sand*=.94+.08*detail+.035*smoothstep(.64,.84,n(q*vec2(23.,51.)));vec3 terrain=mix(meadow,sand,trail);
        terrain=mix(mix(vec3(.21,.247,.183),terrain,.36),terrain,smoothstep(.72,1.60,ch));
        float shadow=texture2D(uShadow,vec2((q.x+36.)/72.,(q.y+60.)/72.)).r;
        terrain*=mix(vec3(.48,.60,.64),vec3(1.),shadow);
        terrain=oilPigment(terrain,vec2(q.x*.25+q.y*.12,q.y*.22-q.x*.06),1.46);
        gl_FragColor=vec4(grade(terrain),1.);
        ${output}
      }`});
  const ground=new T.Mesh(geom,mat);scene.add(ground);
}
function makeFoundry(THREE,scene,common) {
  const group=new THREE.Group();group.position.set(15.1,terrainHeight(15.1,-43)-.08,-43);group.rotation.y=-.23;group.scale.setScalar(.88);
  const pos=[],rgb=[],cache=new Map(),rand=randomSequence(60);
  const ink=(hex)=>{
    if(!cache.has(hex))cache.set(hex,new THREE.Color(hex));
    return cache.get(hex);
  };
  function polygon(verts,hex) {
    const c=ink(hex);
    for(let i=1;i<verts.length-1;i++)for(const v of [verts[0],verts[i],verts[i+1]]) {
      pos.push(...v);rgb.push(c.r,c.g,c.b);
    }
  }
  function house(x,z,w,d,h,rise,front,side,roof,glass=true) {
    const a=x-w/2,b=x+w/2,zf=z+d/2,zb=z-d/2;
    polygon([[a,0,zf],[b,0,zf],[b,h,zf],[x,h+rise,zf],[a,h,zf]],front);
    polygon([[a,0,zf],[a,h,zf],[a,h,zb],[a,0,zb]],side);
    polygon([[b,0,zb],[b,h,zb],[b,h,zf],[b,0,zf]],side);
    polygon([[a-.08,h,zf+.06],[x,h+rise,zf+.06],[x,h+rise,zb-.06],[a-.08,h,zb-.06]],roof);
    polygon([[x,h+rise,zf+.06],[b+.08,h,zf+.06],[b+.08,h,zb-.06],[x,h+rise,zb-.06]],'#796e68');
    // Thin timber eaves and rain streaks belong to the architecture, so they remain
    // registered as the camera moves past it.
    polygon([[a-.07,h,zf+.071],[x,h+rise,zf+.071],[x,h+rise+.043,zf+.071],[a-.07,h+.043,zf+.071]],'#645d53');
    polygon([[x,h+rise,zf+.071],[b+.07,h,zf+.071],[b+.07,h+.043,zf+.071],[x,h+rise+.043,zf+.071]],'#716456');
    const courses=Math.ceil(h*3.2);
    for(let line=1;line<courses;line++){
      const y=h*line/courses,begin=a+w*(.055+rand()*.26),end=Math.min(b-.04,begin+w*(.10+rand()*.29));
      polygon([[begin,y,zf+.006],[end,y,zf+.006],[end,y+.014,zf+.006],[begin,y+.014,zf+.006]],'#9b7a65');
    }
    if(glass) {
      const count=Math.max(2,Math.round(w/.72));
      const pane=w/(count*2.12),py=h*.41,ph=h*.35;
      for(let i=0;i<count;i++) {
        const cx=a+(i+.5)*w/count;
        polygon([[cx-pane*.58,py-.035,zf+.010],[cx+pane*.58,py-.035,zf+.010],[cx+pane*.58,py+ph+.045,zf+.010],[cx-pane*.58,py+ph+.045,zf+.010]],'#a78c76');
        polygon([[cx-pane/2,py,zf+.015],[cx+pane/2,py,zf+.015],[cx+pane/2,py+ph,zf+.015],[cx-pane/2,py+ph,zf+.015]],i%2?'#716b62':'#646866');
        polygon([[cx-.013,py,zf+.020],[cx+.013,py,zf+.020],[cx+.013,py+ph,zf+.020],[cx-.013,py+ph,zf+.020]],'#a2957d');
        polygon([[cx-pane*.5,py+ph*.61,zf+.021],[cx+pane*.5,py+ph*.61,zf+.021],[cx+pane*.5,py+ph*.65,zf+.021],[cx-pane*.5,py+ph*.65,zf+.021]],'#ae9a80');
        polygon([[cx-pane/2-.03,py,zf+.018],[cx+pane/2+.03,py,zf+.018],[cx+pane/2+.03,py+.035,zf+.018],[cx-pane/2-.03,py+.035,zf+.018]],'#c59e7b');
      }
    }
  }
  function stack(x,z,h,r) {
    const n=10,rTop=r*.58;
    const ring=(a,y,rad)=>[x+Math.sin(a)*rad,y,z+Math.cos(a)*rad];
    const brick=['#906957','#987660','#ac826c','#ba8b75','#b28972','#9d7e6e','#8a7065','#756056','#716156','#836a5d'];
    for(let j=0;j<n;j++) {
      const a=j/n*TAU,b=(j+1)/n*TAU;
      polygon([ring(a,0,r),ring(b,0,r),ring(b,h,rTop),ring(a,h,rTop)],brick[j]);
      for(const [level,width] of [[.62,.035],[.91,.048],[.98,.064]]) {
        const rad=r+(rTop-r)*level+.018;
        polygon([ring(a,h*level,rad),ring(b,h*level,rad),ring(b,h*level+width,rad),ring(a,h*level+width,rad)],'#7f7268');
      }
    }
  }
  // A strip of weathered brick below the gables, and repeated shed roofs on the left.
  house(-3.74,-.86,1.32,.98,1.04,.34,'#aa8a74','#847e72','#ad927c');
  house(-2.54,-.90,1.26,.98,1.08,.31,'#bd9779','#8f8171','#ac9179');
  house(1,-.9,2.8,2.5,2.20,.70,'#ba8b75','#84685b','#ad9780');
  house(-1.10,.34,2.35,1.72,1.28,.53,'#b98e78','#817368','#ac9985');
  house(2.67,-.67,1.62,2.0,1.42,.33,'#a6816b','#9a7a68','#998370');
  house(-3.25,.25,1.90,1, .69,.23,'#b0987d','#8a8071','#998a78',false);
  for(const [x,y,z,hw,hex] of [[-1.12,.18,1.23,.29,'#806e5e'],[1.11,.20,.365,.39,'#7c7165']]){
    polygon([[x-hw,0,z],[x+hw,0,z],[x+hw,y+.38,z],[x-hw,y+.38,z]],hex);
    polygon([[x-.014,0,z+.005],[x+.012,0,z+.005],[x+.012,y+.38,z+.005],[x-.014,y+.38,z+.005]],'#a48b70');
  }
  for(let j=0;j<35;j++){
    const x=-2.20+rand()*2.15,y=.10+rand()*.35,w=.035+rand()*.09;
    polygon([[x,y,1.225],[x+w,y,1.225],[x+w,y+.016,1.225],[x,y+.016,1.225]],j%2?'#b18b72':'#a88570');
  }
  stack(1.78,-1.75,5.57,.26);stack(-.20,-1.75,3.98,.19);
  // Small roof ventilators give the silhouette an industrial cadence.
  for(let j=0;j<5;j++){const x=1.5+j*.30;stack(x,-.6-rand()*.25,1.91,.05);}
  const mesh=new THREE.Mesh(rampGeometry(THREE,pos,rgb),colorMeshMaterial(THREE,common,.20));
  group.add(mesh);scene.add(group);
}

function makeFarForest(T,scene,common){
  const ctx=makeCanvas(256,128),rand=randomSequence(19207);
  // Transparent brush impressions for a stand of spruce and broadleaf trees.
  // One two-triangle patch replaces hundreds of individually drawn far branches.
  for(let j=0;j<31;j++){
    const x=(.025+.95*rand())*256,h=(.35+rand()*.61)*104,y=122-rand()*8,w=h*(.12+.12*rand());
    const gray=Math.round(109+rand()*98);
    ctx.fillStyle='rgb('+gray+','+gray+','+gray+')';
    const conifer=j%4===0;
    ctx.strokeStyle='rgb('+gray+','+gray+','+gray+')';ctx.lineWidth=Math.max(.5,w*.14);
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x,y-h*.88);ctx.stroke();
    if(conifer){
      for(let k=0;k<28;k++){const t=k/28,yy=y-h*(.12+.83*t),n=w*(1.-t)*(.66+.31*rand());
        const side=k%2?1:-1;
        ctx.beginPath();ctx.moveTo(x,yy-h*.06);ctx.quadraticCurveTo(x+side*n*.52,yy+h*.04,x+side*n,yy+h*.025);ctx.lineTo(x+side*n*.23,yy+h*.095);ctx.fill();}
    }else for(let k=0;k<31;k++){
      const a=rand()*TAU,rad=Math.sqrt(rand()),xx=x+Math.cos(a)*rad*w*.78,yy=y-h*.49+Math.sin(a)*rad*h*.29;
      ctx.beginPath();ctx.ellipse(xx,yy,(.18+.25*rand())*w,(.061+.10*rand())*h,(rand()-.5)*.5,0,TAU);ctx.fill();
    }
  }
  const brush=new T.CanvasTexture(ctx.canvas);brush.generateMipmaps=true;
  const verts=[],cols=[],uv=[],idx=[],rng=randomSequence(984),fn=noiseTable(508);
  const green=new T.Color('#365e54'),light=new T.Color('#78936b');
  for(let i=0;i<3400;i++){
    const angle=rng()*TAU,dist=48+rng()*38,x=Math.sin(angle)*dist,z=-14-Math.cos(angle)*dist;
    const band=.67*fn(x*.08,z*.08)+.33*fn(x*.20,z*.21);
    if(band<.435||Math.abs(x-roadX(z))<2.2)continue;
    const y=terrainHeight(x,z)-.18,h=.51+1.31*band+.52*rng(),w=(.92+rng()*1.3)*(1.06+band),dx=Math.cos(angle)*w,dz=Math.sin(angle)*w;
    const p=verts.length/3;
    verts.push(x-dx,y,z-dz,x+dx,y,z+dz,x-dx,y+h,z-dz,x+dx,y+h,z+dz);uv.push(0,0,1,0,0,1,1,1);
    const c=green.clone().lerp(light,(.45*rng()+.35*(1.-band)));for(let k=0;k<4;k++)cols.push(c.r,c.g,c.b);
    idx.push(p,p+1,p+2,p+2,p+1,p+3);
  }
  const g=rampGeometry(T,verts,cols);g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(idx);
  const mat=new T.ShaderMaterial({side:T.DoubleSide,vertexColors:true,uniforms:{...common,uWarm:{value:.21},uTreeBrush:{value:brush}},
    vertexShader:`varying vec3 vWorld;varying float vDepth;varying vec2 vUv;varying vec3 vPaint;
      void main(){vPaint=color;vUv=uv;vWorld=position;vec4 v=viewMatrix*vec4(position,1.);vDepth=max(0.,-v.z);gl_Position=projectionMatrix*v;}`,
    fragmentShader:`${gradeGLSL}
      varying vec3 vPaint;varying vec2 vUv;uniform sampler2D uTreeBrush;
      void main(){vec4 b=texture2D(uTreeBrush,vUv);if(b.a<.35)discard;gl_FragColor=vec4(grade(vPaint*(.63+b.r*.49)),1.);
      ${output}
      }`});const forest=new T.Mesh(g,mat);forest.name='Distant forest belts';scene.add(forest);
}const crossingZ=-22.6;
const deckH=x=>.11+.16*Math.cos(clamp(Math.abs(x-riverX(crossingZ))/2.25)*Math.PI*.5);
function surfaceHeight(x,z){
  if(Math.abs(z-crossingZ)<.65 && Math.abs(x-riverX(crossingZ))<2.23)return Math.max(terrainHeight(x,z),deckH(x));
  return terrainHeight(x,z);
}
function makeCreek(T,scene,common){
  const verts=[],uv=[],indices=[],r=randomSequence(492);
  for(let i=0;i<=196;i++){
    const z=11-i*.36,x=riverX(z),w=riverWidth(z)*1.32;
    verts.push(x-w,-.45,z,x+w,-.45,z);uv.push(0,i/196,1,i/196);
    if(i<196){const j=i*2;indices.push(j,j+1,j+2,j+1,j+3,j+2);}
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(verts,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(indices);
  const mat=new T.ShaderMaterial({uniforms:{...common,uWarm:{value:.25}},side:T.DoubleSide,vertexShader:baseVertex,
    fragmentShader:`
    ${gradeGLSL}
    uniform float uTime;varying vec2 vUv;
    void main(){vec2 q=vWorld.xz;float ripple=sin(q.y*10.+q.x*2.+.66*sin(q.y*2.+uTime*.72)-uTime*1.06);
      float glint=smoothstep(.80,.97,ripple)*smoothstep(.01,.79,sin(q.x*6.5+q.y*.76+uTime*.36));
      vec3 water=mix(vec3(.05,.272,.276),vec3(.23,.54,.45),.4+.30*sin(q.y*.27+q.x*.13));
      water=mix(water,vec3(.86,.77,.51),glint*.66);
      gl_FragColor=vec4(grade(water),1.);
      ${output}
    }`});
  scene.add(new T.Mesh(g,mat));
  const cx=riverX(crossingZ),pos=[],col=[];
  function beam(x,y,z,w,h,d,c,rot=0){
    const geo=new T.BoxGeometry(w,h,d).toNonIndexed();geo.rotateY(rot);geo.translate(x,y,z);
    const points=geo.attributes.position,n=geo.attributes.normal,ink=new T.Color(c),shade=new T.Color();
    for(let j=0;j<points.count;j++){
      shade.copy(ink).multiplyScalar(.79+.27*Math.max(0,n.getY(j))-.085*n.getX(j));
      pos.push(points.getX(j),points.getY(j),points.getZ(j));col.push(shade.r,shade.g,shade.b);
    }
    geo.dispose();
  }
  for(let j=0;j<25;j++){
    const x=cx-2.17+j*.18;beam(x,deckH(x)-.047,crossingZ,.174,.09,1.15+r()*.11,j%4===0?'#98765a':'#ae8b65',(r()-.5)*.017);
  }
  for(const side of [-1,1]){
    const z=crossingZ+side*.64;
    for(const off of [-1.8,0,1.8])beam(cx+off,deckH(cx+off)+.23,z,.096,.94,.096,'#866b53',.11);
    beam(cx,deckH(cx)+.54,z,3.77,.065,.095,'#a37e58');
    beam(cx,-.045,z,4.32,.14,.09,'#77614e');
  }
  scene.add(new T.Mesh(rampGeometry(T,pos,col),colorMeshMaterial(T,common,.22)));
}
function makeAir(T,scene,common){
  const r=randomSequence(233),points=[],size=[];
  for(let i=0;i<86;i++){points.push((r()-.5)*36,.25+r()**1.8*3.6,3-r()*46);size.push(1+r()*2.6);}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(points,3));g.setAttribute('spark',new T.Float32BufferAttribute(size,1));
  const m=new T.ShaderMaterial({uniforms:common,transparent:true,depthWrite:false,
    vertexShader:`uniform float uTime;uniform float uP;attribute float spark;varying float strength;
    void main(){vec3 p=position;p.x+=.31*sin(uTime*.29+p.z);p.y+=.13*sin(uTime*.64+p.x);vec4 v=modelViewMatrix*vec4(p,1.);
      gl_Position=projectionMatrix*v;gl_PointSize=clamp(37.*spark/max(3.,-v.z),1.,4.);
      strength=smoothstep(.77,.95,uP)*(.20+.42*pow(.5+.5*cos(uTime*.48+p.x),3.));}`,
    fragmentShader:`varying float strength;void main(){float l=length((gl_PointCoord-.5)*vec2(.78,1.));if(l>.47)discard;gl_FragColor=vec4(.99,.89,.63,strength*(1.-smoothstep(.12,.47,l)));}`});
  scene.add(new T.Points(g,m));
}
export function createWorld(T,scene){
  const warm=new T.Color('#ded8ca'),dusk=new T.Color('#d7e2da'),oil=loadOil(T);
  scene.background=warm.clone();const fog=new T.FogExp2(warm,.041);scene.fog=fog;
  const stones=makeCanvas(512,512);stones.fillStyle='#000';stones.fillRect(0,0,512,512);
  const stoneMask=new T.CanvasTexture(stones.canvas);stoneMask.flipY=false;stoneMask.colorSpace=T.NoColorSpace;
  const common={uOutcrop:{value:stoneMask},uOil:{value:oil.texture},uSkyTime:{value:0},uP:{value:0},uTime:{value:0},uHaze:{value:fog.color},uDensity:{value:fog.density}};
  const skyLoaded=createAtmosphere(T,scene,common,output);
  const planted=plantValley(T,scene,common,gradeGLSL,output,terrainHeight,roadX,roadWidth);
  const collisions=valleyCollision(planted.colliders);
  const bareStone=planted.ready.then(()=>{
    stones.fillStyle='#fff';
    for(const rock of planted.colliders){
      if(!rock.edges)continue;
      stones.beginPath();
      rock.edges.forEach((e,i)=>{const x=(e.x+26)*512/52,y=(e.z+48)*512/56;if(i)stones.lineTo(x,y);else stones.moveTo(x,y);});
      stones.closePath();stones.fill();
    }
    stoneMask.needsUpdate=true;
  });
  const shadows=landscapeShadowTexture(T,planted.colliders);
  makeGround(T,scene,common,shadows);makeCreek(T,scene,common);
  makeFarForest(T,scene,common);const meadow=seedMeadow(T,scene,common,gradeGLSL,output,shadows,terrainHeight,roadX,roadWidth,riverX,riverWidth,noiseTable(805)); meadow();
  makeFoundry(T,scene,common);makeAir(T,scene,common);
  const wildlife=createWildlife(T,scene,common,gradeGLSL,output,terrainHeight,roadX,roadWidth);
  let previousWeather=performance.now()/1000;
  return {
    ready:Promise.all([skyLoaded,bareStone,oil.ready]),
    groundHeight:surfaceHeight,
    wildlife,
    roadX,
    cameraClearance:collisions.cameraClearance,
    constrainMove(position,previous=position,radius=.27){
      const oldX=previous.x,oldZ=previous.z;
      collisions.constrain(position,previous,radius);
      if(Math.abs(position.z-crossingZ)>.65){
        const side=oldX>=riverX(oldZ)?1:-1;
        const bank=z=>riverX(z)+side*(riverWidth(z)+.04+radius*.36);
        const miss=(position.x-bank(position.z))*side;
        if(miss<0){
          const slope=(bank(position.z+.025)-bank(position.z-.025))/.05,n=1/(1+slope*slope);
          position.x-=side*miss*n;position.z+=side*miss*slope*n;
          collisions.constrain(position,{x:oldX,z:oldZ},radius);
        }
      }
      return position;
    },
    update(p,time,player,camera,catPosition){
      const now=performance.now()/1000;
      common.uSkyTime.value+=Math.max(0,Math.min(.15,now-previousWeather));
      previousWeather=now;
      meadow(player,camera,catPosition,now);
      const open=ease(.69,.93,p);
      common.uP.value=p;common.uTime.value=time;
      fog.density=.041-.008*ease(.14,.62,p)-.0235*open;
      common.uDensity.value=fog.density;fog.color.copy(warm).lerp(dusk,open);
      wildlife.update(time,p,player,camera,catPosition);
    }
  };
}







