import {createPaintedFrame} from './painted-frame.js';
import {presentOpening,loaded,setSceneState} from './opening.js';
import * as T from '../js/vendor/three/build/three.module.js';
import {createActor} from './actor.js';
import {createWorld} from './world.js';
import {createCompanion} from './companion.js';
import {createSignature} from './signature.js';
import {createExhibits} from './exhibits.js';
import {createInput} from './input.js';
import {createWalk,createLens,roadX,END_Z} from './roam.js';
import {createPhotography} from './photography.js';
import {createSound} from './sound.js?v=opening-audio-v23';

const hero=document.querySelector('.fog-intro'),find=s=>hero.querySelector(s);
const stage=find('.fog-canvas'),sr=find('.fog-announcement');
const guide=find('.field-guide'),stick=find('.field-stick');
const motion=matchMedia('(prefers-reduced-motion: reduce)'),lab=new URLSearchParams(location.search).has('lab');
const enabled=()=>!motion.matches && window.PortfolioMotion?.enabled!==false;
const times=[0,.102,.38,.473,.644,1];
const names=['盘坐','拾起相机','同行','见字','显影','作品'];
const clamp=v=>Math.max(0,Math.min(1,v));
let w=1,h=1,ready=false,failed=false,visible=true,request=0,previous=0,nextPaint=0,elapsed=0,force=true;
let renderer,paintedFrame,scene,camera,canonical,character,companion,world,walk,rig,exhibits,signature,input,photo,shadow,catShadow;
const soleTargets=[new T.Vector3(),new T.Vector3()];
let footShadows=[],shadowMap;
const shadowPlane=new T.PlaneGeometry(1,1);
let seekHold=false,phase='',labRange;
let eyeBlend=0, presentedLens=0, raised=0, uiKey='', lastLab=-1;
let baseRatio=1, quality=1, measuring=0, slowFrames=0, stableWindows=0;
const actorMotion={manual:false,distance:0,speed:0,aim:0,dirX:0,dirZ:1,dt:0,turnRate:0};
const followMotion={dt:0,time:0,actorPosition:null,heading:0,speed:0,progress:0,groundHeight:null,constrainMove:null,photographing:false};
function fitBuffer(){
  const ratio=baseRatio*quality,canvas=renderer.domElement;
  if(canvas.width!==Math.floor(w*ratio)||canvas.height!==Math.floor(h*ratio))
    renderer.setDrawingBufferSize(w,h,ratio);
}
// Hold a quality level for a full measurement window before resizing. This avoids
// reallocating the framebuffer on individual slow frames or during a shutter release.
function sampleFrame(ms){
  if(ms<1||ms>160)return;
  measuring++;if(ms>24)slowFrames++;
  if(measuring<100)return;
  if(slowFrames>23 && quality>.74){quality=Math.max(.74,quality-.12);stableWindows=0;fitBuffer();}
  else if(slowFrames<3 && quality<1 && ++stableWindows>=5){quality=Math.min(1,quality+.06);stableWindows=0;fitBuffer();}
  else if(slowFrames>=3)stableWindows=0;
  measuring=0;slowFrames=0;
}
let focusDistance=5;
// The zoom ring carries a little momentum; autofocus hunts once and then holds.
let sound,lensNow=50,lensRate=0,lensSettled=true,softness=0,hunt=0,huntRate=0,stillFor=0,locked=false,focusMetres=0,confirmFocus=false,wasArrived=false;
let catMode='',catSpoke=-99;
const planted=[true,true],stepAt=[0,0],toCat=new T.Vector3(),camRight=new T.Vector3();
// A tap on the cat (press and release within a few pixels and a moment, so a drag to look around never counts) startles it.
const catRay=new T.Raycaster(),catPointer=new T.Vector2();
let catPress=null,catHover=false,hoverPoint=null;
function catUnder(e,slackPx){
  if(!ready||failed||!enabled()||!companion||photo?.modal||!renderer)return null;
  const box=renderer.domElement.getBoundingClientRect();
  if(!box.width||!box.height)return null;
  catPointer.set((e.clientX-box.left)/box.width*2-1,-(e.clientY-box.top)/box.height*2+1);
  catRay.setFromCamera(catPointer,camera);
  // A little grace around the body, in pixels on screen, turned into metres at the cat's distance.
  const far=camera.position.distanceTo(companion.root.position);
  return companion.hitTest(catRay,slackPx*far*2*Math.tan(camera.fov*Math.PI/360)/box.height);
}
function setCatHover(on){
  if(on===catHover)return;
  catHover=on;document.body.classList.toggle('cat-hover',on);
}
function catTap(){
  if(!companion.startle(camera.position))return;
  const cat=companion.root.position;
  if(elapsed-catSpoke>4&&Math.random()<.75){
    catSpoke=elapsed;
    toCat.copy(cat).sub(camera.position);camRight.setFromMatrixColumn(camera.matrixWorld,0);
    const far=toCat.length();
    sound.cue('meow',{trill:true,pan:clamp(.5+.6*toCat.dot(camRight)/Math.max(1,far))*2-1,gain:Math.max(.3,Math.min(1,3.2/(1.6+far)))},.05);
  }
  invalidate();
}
function watchCatTaps(){
  // Listen beside input.js on the same element; never preventDefault, so dragging to look is untouched.
  stage.addEventListener('pointerdown',e=>{
    if(e.button!==0)return;
    hoverPoint=null;setCatHover(false);
    catPress=catPress&&catPress.id!==e.pointerId?{...catPress,moved:99}:{id:e.pointerId,x:e.clientX,y:e.clientY,at:performance.now(),moved:0};
  });
  stage.addEventListener('pointermove',e=>{
    if(catPress?.id===e.pointerId){catPress.moved=Math.max(catPress.moved,Math.hypot(e.clientX-catPress.x,e.clientY-catPress.y));return;}
    if(e.pointerType==='mouse'&&!e.buttons){hoverPoint={clientX:e.clientX,clientY:e.clientY};setCatHover(catUnder(hoverPoint,4)!==null);}
  });
  stage.addEventListener('pointerup',e=>{
    const press=catPress;catPress=null;
    if(!press||press.id!==e.pointerId||e.button!==0)return;
    if(Math.max(press.moved,Math.hypot(e.clientX-press.x,e.clientY-press.y))>=6||performance.now()-press.at>=350)return;
    if(catUnder(e,e.pointerType==='mouse'?5:16)!==null)catTap();
  });
  stage.addEventListener('pointercancel',e=>{if(catPress?.id===e.pointerId)catPress=null;});
  stage.addEventListener('pointerleave',()=>{hoverPoint=null;setCatHover(false);});
}
const aboutSection=document.getElementById('about');
// Sound belongs to the opening: it stops once the next section covers most of the first screen.
function syncSound(){sound?.setActive(ready&&!failed&&visible&&!document.hidden&&enabled()&&aboutSection.getBoundingClientRect().top>innerHeight*.45);}
function zoomRing(dt,snap,using){
  const wanted=photo?.focalLength||50;
  if(snap||!(lensNow>0)){lensNow=wanted;lensRate=0;hunt=huntRate=0;}
  else{
    let x=Math.log(lensNow/wanted);
    const steps=Math.max(1,Math.ceil(dt*240)),h=dt/steps;
    for(let i=0;i<steps;i++){
      lensRate+=(-144*x-18.7*lensRate)*h;x+=lensRate*h;      // 12 rad/s, damping 0.78: about 2% overshoot
      huntRate+=(-480*hunt-15*huntRate)*h;hunt+=huntRate*h;
    }
    lensNow=wanted*Math.exp(x);
  }
  const settled=Math.abs(lensNow/wanted-1)<.004&&Math.abs(lensRate)<.03;
  const arrived=using&&eyeBlend>=.997;
  // Focus breathes once as the ring stops or the eye reaches the finder.
  if(using&&!snap&&((settled&&!lensSettled)||(arrived&&!wasArrived))){huntRate=16;confirmFocus=true;}
  lensSettled=settled;wasArrived=arrived;
  const seeking=!arrived||!settled||rig.moving||Math.abs(hunt)>.07;
  stillFor=seeking?0:stillFor+dt;
  if(seeking||!using)locked=false;
  else if(!locked&&stillFor>.16){
    locked=true;focusMetres=paintedFrame.focusDistance();
    if(confirmFocus){confirmFocus=false;sound.cue('focus');}
  }
  const blur=using||eyeBlend>0?Math.max(.95*Math.sin(Math.PI*eyeBlend)**2,settled?0:.5,Math.abs(hunt)*.9):0;
  softness=snap?0:softness+(blur-softness)*(1-Math.exp(-16*dt));
  if(softness<.004)softness=0;
}

const chest=new T.Vector3(),hips=new T.Vector3();
const lensOrigin=new T.Vector3(),lensAxis=new T.Vector3();
let cueVisible=false,cueTimer=0;
function cancelCue(){
  clearTimeout(cueTimer);cueTimer=0;cueVisible=false;
  hero.classList.remove('needs-direction');guide.hidden=true;stick.hidden=true;
  uiKey='';
}
function scheduleCue(){
  if(cueTimer||cueVisible||!ready||!enabled()||!visible||document.hidden||failed)return;
  cueTimer=setTimeout(()=>{
    cueTimer=0;
    if(!visible||document.hidden||!enabled()||failed)return;
    cueVisible=true;ui();
  },1000);
}
function light(){
  scene.add(new T.HemisphereLight(0xfff3e1,0x958f99,1.35));
  const sun=new T.DirectionalLight(0xffe1ad,2.05);sun.position.set(-6,9,4);scene.add(sun);
  const rim=new T.DirectionalLight(0xffd29a,.58);rim.position.set(3,4,-5);scene.add(rim);
}
function contactShadow(){
  if(!shadowMap){
    const c=document.createElement('canvas');c.width=c.height=96;
    const ctx=c.getContext('2d'),g=ctx.createRadialGradient(48,48,0,48,48,48);
    for(const [k,a] of [[0,.94],[.32,.72],[.62,.30],[.84,.08],[1,0]])g.addColorStop(k,'rgba(38,33,31,'+a+')');
    ctx.fillStyle=g;ctx.fillRect(0,0,96,96);shadowMap=new T.CanvasTexture(c);
    shadowMap.colorSpace=T.SRGBColorSpace;
  }
  const m=new T.Mesh(shadowPlane,new T.MeshBasicMaterial({map:shadowMap,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-3}));
  m.rotation.x=-Math.PI/2;m.renderOrder=1;scene.add(m);return m;
}
function resize(){
  if(!renderer || !world || !walk)return;
  w=hero.clientWidth;h=hero.clientHeight;
  baseRatio=Math.min(devicePixelRatio||1,1.6,Math.sqrt(1850000/(w*h)));
  fitBuffer();
  const z=END_Z,x=roadX(z);
  const finalState={progress:1,position:new T.Vector3(x,walk.height(x,z),z),velocity:new T.Vector3(),speed:0};
  const finalRig=createLens(T,canonical);finalRig.prepare(1,1,false,true);
  finalRig.update(finalState,1,w,h,false,50,true);
  invalidate();
}
function ui(){
  const s=walk.state,active=ready&&enabled()&&!failed,using=photo?.active||false;
  const done=s.progress>=.987,canRoam=s.progress>=.255;
  const controls=active&&cueVisible&&visible&&!using;
  const key=[controls,active,using,s.started,done,canRoam].join('/');
  if(key!==uiKey){
    uiKey=key;
    hero.classList.toggle('fog-done',done);
    hero.classList.toggle('needs-direction',controls&&!s.started);
    guide.hidden=!controls;stick.hidden=!controls;
    photo?.setAvailable(active&&s.started&&canRoam);
  }
  if(labRange){
    const value=Math.round(s.progress*1000);
    if(value!==lastLab){labRange.value=value;lastLab=value;hero.dataset.progress=s.progress.toFixed(4);}
  }
  if(phase!==s.phase){
    if(s.phase==='pickup'&&phase==='idle'&&!seekHold)sound.cue('rise');
    phase=s.phase;hero.dataset.phase=phase;
    sr.textContent=({pickup:'俯身拿起相机。',walking:'可以移动、环顾或取景拍照。',revealing:'雾散了。',roaming:'选择任一作品卡，进入关于我。'})[phase]||'';
  }

}
function pose(dt,snap=false){
  const s=walk.state,p=s.progress,using=photo?.active||false;

  rig.prepare(p,dt,using,snap);
  zoomRing(dt,snap,using);
  const target=using?1:0;
  raised=snap?target:raised+(target-raised)*(1-Math.exp(-8.5*dt));
  if(using){
    const yaw=rig.yaw+Math.PI-s.heading;
    s.heading+=Math.atan2(Math.sin(yaw),Math.cos(yaw))*(snap?1:1-Math.exp(-10*dt));
  }
  character.root.position.copy(s.position);character.root.rotation.y=s.heading;
  Object.assign(actorMotion,{manual:p>=.255,distance:s.distance,speed:s.speed,dirX:s.dirX,dirZ:s.dirZ,aim:raised,dt,turnRate:s.turnRate,instant:snap,aimPitch:rig.pitch-.15,
    aimYaw:using?Math.max(-.72,Math.min(.72,Math.atan2(Math.sin(rig.yaw+Math.PI-s.heading),Math.cos(rig.yaw+Math.PI-s.heading)))):0});
  character.update(p,elapsed,s.distance,19.6,actorMotion);
  const lens=using && character.lensPose?.(lensOrigin,lensAxis)?lensOrigin:null;
  const eye=rig.update(s,dt,w,h,using,lensNow*(1+.012*hunt),snap,lens,walk.height,lens?lensAxis:null);
  eyeBlend=eye;presentedLens=using&&lensSettled?photo.focalLength:0;
  if(using)photo.view({focal:lensNow,zooming:!lensSettled,locked,roll:rig.roll,distance:focusMetres,lift:p>.72?1:0});
  character.root.visible=eye<.57;

  Object.assign(followMotion,{dt,time:elapsed,actorPosition:s.position,heading:s.heading,speed:s.speed,progress:p,groundHeight:walk.height,constrainMove:world.constrainMove,photographing:using});
  companion.update(followMotion);
  world.update(p,elapsed,s.position,camera,companion.root.position);
  // The body's shadow lies under the pelvis: seated, that is behind the walking origin.
  if(character.pelvis?.(hips))shadow.position.set(hips.x,walk.height(hips.x,hips.z)+.012,hips.z);
  else shadow.position.set(s.position.x+.04,s.position.y+.012,s.position.z-.025);
  const rise=clamp(p/.25);shadow.scale.set(1.47-.58*rise,1.13-.44*rise,1);
  shadow.material.opacity=1.-.24*rise;
  const solesReady=character.soles(...soleTargets);
  for(let i=0;i<footShadows.length;i++){
    const patch=footShadows[i],foot=soleTargets[i],floor=walk.height(foot.x,foot.z);
    const contact=clamp(1.-Math.max(0,foot.y-floor-.008)/.14);
    if(solesReady&&!snap&&dt>0){
      // A boot that has swung clear and comes back to the turf is a footfall.
      const lifted=foot.y-floor;
      if(planted[i]){if(lifted>.055)planted[i]=false;}
      else if(lifted<.024){
        planted[i]=true;
        if(p>=.255&&s.speed>.3&&elapsed-stepAt[i]>.17){stepAt[i]=elapsed;sound.cue('step',{run:s.speed>2.3,side:i});}
      }
    }
    patch.visible=solesReady && contact>.02 && eyeBlend<.57;
    if(!patch.visible)continue;
    patch.position.set(foot.x,floor+.018,foot.z);
    patch.rotation.set(-Math.PI/2,s.heading,0,'YXZ');
    patch.scale.set(.23,.36,1);patch.material.opacity=.80*contact*contact;
  }
  const cat=companion.root.position;
  if(companion.mode!==catMode){
    const mode=companion.mode,trill=mode==='follow'&&catMode==='observe',call=mode==='observe'&&catMode==='sniff';
    catMode=mode;
    if(!snap&&p>=.2&&(trill||call)&&elapsed-catSpoke>11&&Math.random()<(trill?.7:.5)){
      catSpoke=elapsed;
      toCat.copy(cat).sub(camera.position);camRight.setFromMatrixColumn(camera.matrixWorld,0);
      const far=toCat.length();
      sound.cue('meow',{trill,pan:clamp(.5+.6*toCat.dot(camRight)/Math.max(1,far))*2-1,gain:Math.max(.3,Math.min(1,3.2/(1.6+far)))},trill?.15:.4);
    }
  }
  sound.scene({lift:T.MathUtils.smoothstep(p,.55,.9),finder:using?1:0,speed:using?0:s.speed,revealing:s.phase==='revealing'&&!seekHold,progress:p});
  catShadow.position.set(cat.x,walk.height(cat.x,cat.z)+.018,cat.z);
  catShadow.scale.set(.56,.41,1);
  signature.update(p);exhibits.update(p,camera,canonical,w,h,dt,elapsed,using);
  chest.copy(s.position);chest.y+=.60+.42*rise;
  focusDistance=camera.position.distanceTo(chest);
  if(hoverPoint)setCatHover(catUnder(hoverPoint,4)!==null);
  paintedFrame.render(scene,camera,focusDistance,eyeBlend,lensNow,p,softness);ui();force=false;
}
function tick(now){
  request=0;syncSound();if(!ready||failed||!visible||document.hidden||!enabled())return;
  if(photo.modal){previous=nextPaint=0;return;}
  const busy=walk.state.started||rig.moving;
  const interval=1000/(busy?60:24);
  // Pointer events wake a sleeping stage. They must never advance the deadline
  // once for each event: that would accrue a pause to repay after the drag.
  if(previous && now+.65<nextPaint && (busy||!force)){wake();return;}
  const frameMs=previous?now-previous:0;
  if(busy&&!seekHold&&frameMs>0)sampleFrame(frameMs);
  nextPaint=!previous||nextPaint>now+.65?now+interval:
    nextPaint+interval*Math.max(1,Math.floor((now-nextPaint)/interval)+1);
  const dt=Math.min(frameMs/1000,.075);previous=now;
  elapsed+=dt;
  if(!seekHold && !photo.modal){
    const control=input.read();
    const steps=Math.max(1,Math.ceil(dt*60));
    for(let step=0;step<steps;step++)walk.update(dt/steps,control,rig.yaw,photo.active);
  }
  pose(dt);if(!seekHold || walk.state.progress>.785 || photo.active || rig.moving || rig.transitioning)wake();
}
function wake(){if(!request&&visible&&ready&&!failed&&enabled()&&!document.hidden)request=requestAnimationFrame(tick);}
function invalidate(){force=true;wake();}
function manualMotion(){
  if(!ready||!enabled())return;
  if(!walk.state.started||seekHold){
    seekHold=false;walk.start();previous=0;invalidate();ui();
  }
}
async function cleanPNG(onExpose){
  // A quick P + Space queues the shutter while the eye reaches the viewfinder.
  // A shot taken during a pan uses the last displayed camera and focal length.
  while(ready && visible && enabled() && !document.hidden && photo.active && !failed &&
        (eyeBlend<.997 || presentedLens!==photo.focalLength)){
    invalidate();
    await new Promise(resolve=>setTimeout(resolve,16));
  }
  if(!ready||!visible||!enabled()||document.hidden||!photo.active||failed)
    throw new Error('取景器已关闭');
  const exposureRatio=Math.min(devicePixelRatio||1,Math.sqrt(8294400/(w*h)));
  renderer.setDrawingBufferSize(w,h,exposureRatio);
  try{
    paintedFrame.render(scene,camera,focusDistance,eyeBlend,photo.focalLength,walk.state.progress);
    onExpose?.();rig.kick(1);
    return new Promise((resolve,reject)=>renderer.domElement.toBlob(blob=>blob?resolve(blob):reject(new Error('无法生成照片')),'image/png'));
  }finally{fitBuffer();invalidate();}
}
function frame(p){
  photo.close();seekHold=true;input.clear();walk.seek(clamp(p));rig.reset();
  companion.reset(walk.state.position,walk.state.heading);previous=0;
  pose(0,true);invalidate();
}
function resetMotion(){
  if(!ready)return;
  syncSound();
  uiKey='';presentOpening(enabled()&&!failed);
  if(!enabled()||failed){
    cancelAnimationFrame(request);request=0;previous=nextPaint=0;seekHold=false;raised=0;elapsed=0;
    hoverPoint=null;setCatHover(false);cancelCue();input.clear();photo.close();walk.reset();rig.reset();companion.reset(walk.state.position,0);
    stage.hidden=true;hero.classList.remove('fog-animated','fog-done');guide.hidden=true;stick.hidden=true;
    photo.setAvailable(false);hero.querySelectorAll('.fog-card-hit').forEach(el=>el.hidden=true);
  }else{previous=nextPaint=0;resize();ui();scheduleCue();invalidate();}
}
function labTools(){
  const bar=document.createElement('div');bar.className='fog-lab';
  times.forEach((p,i)=>{const b=document.createElement('button');b.type='button';b.textContent=i+1;b.title=names[i];b.onclick=()=>frame(p);bar.append(b);});
  labRange=document.createElement('input');labRange.type='range';labRange.min=0;labRange.max=1000;labRange.setAttribute('aria-label','分镜进度');labRange.oninput=()=>frame(Number(labRange.value)/1000);bar.append(labRange);hero.append(bar);
  window.fogReview={seek:frame,times,get renderer(){return renderer;},
    // Lab: where the cat's body is on screen (client px), for tapping it in tests.
    catScreen(){const p=companion.root.localToWorld(new T.Vector3(0,.2,0)).project(camera),box=renderer.domElement.getBoundingClientRect();return {x:box.left+(p.x+1)/2*box.width,y:box.top+(1-p.y)/2*box.height,visible:p.z<1&&Math.abs(p.x)<1&&Math.abs(p.y)<1};},
    get state(){return {started:walk.state.started,catStartled:companion.startled,catFear:companion.fear,cards:exhibits.positions,yaw:rig.yaw,look:camera.getWorldDirection(new T.Vector3()).toArray(),signature:signature.position.toArray(),ink:signature.opacity,fov:camera.fov,focalLength:photo.focalLength,lensNow,softness,locked,focusMetres,eye:eyeBlend,roll:rig.roll,soles:soleTargets.map(v=>v.y-walk.height(v.x,v.z)),quality,turnRate:walk.state.turnRate,position:walk.state.position.toArray(),heading:walk.state.heading,distance:walk.state.distance,speed:walk.state.speed,progress:walk.state.progress,cat:companion.root.position.toArray(),phase:walk.state.phase,catMode:companion.mode,camera:camera.position.toArray()};},get wildlife(){return world.wildlife;}};
}
// Let the loading sheet paint its caption before a long synchronous stretch.
const breathe=()=>new Promise(resolve=>{
  const timer=setTimeout(resolve,120);
  requestAnimationFrame(()=>requestAnimationFrame(()=>{clearTimeout(timer);resolve();}));
});
async function boot(){
  try{
    await breathe();
    renderer=new T.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});
    paintedFrame=createPaintedFrame(renderer);
    renderer.outputColorSpace=T.SRGBColorSpace;scene=new T.Scene();camera=new T.PerspectiveCamera(40,1,.045,170);canonical=camera.clone();
    world=createWorld(T,scene);walk=createWalk(T,world);actorMotion.groundHeight=walk.height;rig=createLens(T,camera,world);light();
    character=createActor(T);scene.add(character.root);companion=createCompanion(T,scene);
    shadow=contactShadow();catShadow=contactShadow();footShadows=[contactShadow(),contactShadow()];signature=createSignature(T,scene);
    exhibits=createExhibits(T,scene,find('.fog-cards'),invalidate);
    sound=createSound(hero,{lab,canAct:()=>ready&&enabled()&&visible&&!failed});
    photo=createPhotography(hero,{cue:(name,detail,delay)=>sound.cue(name,detail,delay),requestRender:invalidate,capture:cleanPNG,canEnter:()=>ready&&visible&&walk.state.progress>=.255,suspend:on=>{input?.clear();if(on)walk.stop();invalidate();}});
    input=createInput(stage,guide,stick,{
      canAct:()=>ready&&enabled()&&visible&&document.getElementById('about').getBoundingClientRect().top>innerHeight*.7,
      onMove:manualMotion,togglePhoto:()=>photo.toggle(),shoot:()=>photo.shoot(),
      escape:()=>{if(photo.active)photo.close();else {input.clear();walk.stop();}},
      isPhoto:()=>photo.active,hasDialog:()=>photo.modal,
      onLook:(dx,dy)=>{rig.turn(dx,dy,photo.active);invalidate();},
      zoom:direction=>photo.stepLens(direction),chooseLens:index=>photo.setLens(photo.lenses[index])
    });
    loaded('engine');
    await Promise.all([character.ready.then(()=>loaded('actor')),companion.ready.then(()=>loaded('cat')),world.ready.then(()=>loaded('world'))]);
    await breathe();
    ready=true;resize();stage.append(renderer.domElement);companion.reset(walk.state.position,0);watchCatTaps();
    if(lab)labTools();visibility();if(enabled())pose(0,true);
    // The first frame is on the canvas: only now does the loading sheet lift.
    setSceneState('ready');resetMotion();syncSound();
    renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();failed=true;resetMotion();});
    renderer.domElement.addEventListener('webglcontextrestored',()=>{failed=false;resetMotion();});
  }catch(e){failed=true;setSceneState('failed');cancelCue();presentOpening(false);stage.hidden=true;hero.classList.remove('fog-animated','fog-done');console.error('无法载入本地三维开场',e);}
}
document.addEventListener('portfolio:enter-about',()=>{input?.clear();walk?.stop();photo?.close();});
function visibility(){
  const box=hero.getBoundingClientRect(),about=document.getElementById('about').getBoundingClientRect();
  const show=box.bottom>0&&box.top<innerHeight&&about.top>0;
  if(visible===show){syncSound();return;}
  visible=show;previous=0;if(!show){cancelCue();input?.clear();photo?.close();}else {scheduleCue();invalidate();}
  syncSound();
}
addEventListener('scroll',visibility,{passive:true});
document.addEventListener('visibilitychange',()=>{
  previous=0;syncSound();
  if(document.hidden){cancelCue();input?.clear();}else{scheduleCue();invalidate();}
});
document.addEventListener('portfolio:motion',resetMotion);motion.addEventListener('change',resetMotion);
new ResizeObserver(resize).observe(hero);
boot();
