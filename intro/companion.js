import { catNavigator } from './cat-route.js';
import { createPawContacts } from './cat-paw-contacts.js';
import { GLTFLoader } from '../js/vendor/three/examples/jsm/loaders/GLTFLoader.js';

const clamp = (v, low, high) => Math.max(low, Math.min(high, v));
const smooth = (low, high, v) => {
  const t = clamp((v - low) / (high - low), 0, 1);
  return t * t * (3 - 2 * t);
};
const shortestTurn = angle => Math.atan2(Math.sin(angle), Math.cos(angle));
// Rig units to metres: top of the back about 29 cm, ear tips about 42 cm.
const MODEL_SCALE = .112;
// Planted-paw travel per cycle of each clip, in rig units.
const STRIDE = { walk:2.208, trot:4.98, run:10.34 };
// Where the cat may be sent while the photographer looks through the viewfinder.
const FIELD = { minX:-26, maxX:26, minZ:-46, maxZ:10 };
// The sandy path through the meadow, as world.js lays it out. The grass either side
// stands as tall as the cat, so the path is where a photograph can see all of it.
// update() takes the real functions (roadX, roadWidth) when the caller passes them.
const pathCentre = z => .10*Math.max(0,-z)+2.5*Math.sin((-z-3)*.14)*smooth(8,25,-z);
const pathHalfWidth = z => 1.07+.13*Math.cos(z*.23)+.24*smooth(-18,1,z);

// Sample the actual weighted sole vertices (including the toes) so blending
// two planted clips cannot make a paw disappear into the soil.
function createGroundContact(T, model, coat) {
  const skeleton = coat.skeleton, geometry = coat.geometry;
  const pos = geometry.getAttribute('position'), indices = geometry.getAttribute('skinIndex');
  const weights = geometry.getAttribute('skinWeight'), cells = new Map();
  const joints = [], byBone = new Map(), probes = [], local = new T.Matrix4();
  function track(bone) {
    if (!bone || bone === model) return null;
    if (byBone.has(bone)) return byBone.get(bone);
    const node = { bone, parent:track(bone.parent), world:new T.Matrix4() };
    byBone.set(bone,node);joints.push(node);return node;
  }
  for (let i=0;i<pos.count;i++) {
    const x=pos.getX(i), y=pos.getY(i), z=pos.getZ(i);
    if(y > -1.49) continue;
    const key=Math.floor(x/.055)+'/'+Math.floor(z/.052)+'/'+indices.getX(i)+'/'+Math.round(weights.getX(i)*10);
    const previous=cells.get(key);
    if(previous===undefined || y<pos.getY(previous))cells.set(key,i);
  }
  for (const i of cells.values()) {
    const vertex=new T.Vector3().fromBufferAttribute(pos,i).applyMatrix4(coat.bindMatrix);
    const links=[];
    for(let k=0;k<4;k++){
      const weight=weights.getComponent(i,k);
      if(weight<.001)continue;
      const idx=indices.getComponent(i,k);
      links.push({node:track(skeleton.bones[idx]),point:vertex.clone().applyMatrix4(skeleton.boneInverses[idx]),weight});
    }
    probes.push(links);
  }
  // `airborne` (0..1) is the gallop weight: only the gallop may leave the ground.
  // Walk, trot and their blends always rest on the lowest sole, a little below
  // standing height if a blend leaves every paw slightly raised.
  return function ground(airborne=0) {
    for (const {bone,parent,world} of joints) {
      local.compose(bone.position,bone.quaternion,bone.scale);
      if(parent)world.multiplyMatrices(parent.world,local);else world.copy(local);
    }
    let lowest=Infinity;
    for(const links of probes){
      let y=0;
      for(const {node,point,weight} of links){
        const m=node.world.elements;
        y+=weight*(m[1]*point.x+m[5]*point.y+m[9]*point.z+m[13]);
      }
      lowest=Math.min(lowest,y);
    }
    if(Number.isFinite(lowest)){
      const rest=Math.max(1.753-.16,-lowest), flight=Math.max(1.753,-lowest);
      model.position.y=(rest+(flight-rest)*airborne)*model.scale.y-.00035;
    }
  };
}


// Only the fur primitives need a contour. Eyes and whiskers remain part of the painted subject.
function addInk(T, coat, onCamera) {
  const uniforms = T.UniformsUtils.merge([
    T.UniformsLib.fog,
    { viewport: { value:new T.Vector2(1,1) }, inkPixels: { value:1.25 }, inkColor: { value:new T.Color(0x554e49) } },
  ]);
  const material = new T.ShaderMaterial({
    name:'Suanmiao fur contour',side:T.BackSide,depthWrite:false,depthTest:true,fog:true,uniforms,
    vertexShader:`
      #include <common>
      #include <morphtarget_pars_vertex>
      #include <skinning_pars_vertex>
      #include <fog_pars_vertex>
      uniform vec2 viewport;
      uniform float inkPixels;
      void main(){
        #include <beginnormal_vertex>
        #include <morphnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <morphtarget_vertex>
        #include <skinning_vertex>
        #include <project_vertex>
        #include <fog_vertex>
        vec4 direction=projectionMatrix*vec4(normalize(normalMatrix*objectNormal),0.);
        vec2 normalPx=(direction.xy-direction.w*gl_Position.xy/max(.001,gl_Position.w))*viewport;
        float lengthPx=length(normalPx);
        if(lengthPx>.0001){
          gl_Position.xy+=(normalPx/lengthPx)*(inkPixels*2./viewport)*gl_Position.w;
        }
        gl_Position.z+=.00006*gl_Position.w;
      }`,
    fragmentShader:`
      #include <common>
      #include <fog_pars_fragment>
      uniform vec3 inkColor;
      void main(){
        gl_FragColor=vec4(inkColor,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const shell=new T.SkinnedMesh(coat.geometry,material);
  shell.name=coat.geometry.getAttribute('position').count>1000 ? 'Suanmiao coat contour' : 'Suanmiao tail contour';
  shell.bindMode=coat.bindMode;
  shell.bind(coat.skeleton,coat.bindMatrix);
  shell.position.copy(coat.position);
  shell.quaternion.copy(coat.quaternion);
  shell.scale.copy(coat.scale);
  shell.frustumCulled=false;
  shell.renderOrder=1;
  shell.onBeforeRender=(renderer,_scene,camera)=>{
    onCamera?.(camera);
    renderer.getSize(uniforms.viewport.value);
    uniforms.inkPixels.value=uniforms.viewport.value.x<650 ? .39 : .53;
  };
  coat.parent.add(shell);
}
/** Independent, ground-following companion. The actor faces local +Z in world space. */
export function createCompanion(T, scene) {
  const root = new T.Group();
  root.name = '蒜苗 · 暹罗猫';
  root.rotation.order = 'YXZ';
  scene.add(root);
  const anchor = new T.Vector3(), target = new T.Vector3(), previousActor = new T.Vector3();
  const headPose = new T.Quaternion(), neckPose = new T.Quaternion(), tailPose = new T.Quaternion(), tailBasePose = new T.Quaternion();
  const wanderTarget = new T.Vector3(), previousPosition = new T.Vector3();
  const photoTarget = new T.Vector3(), probe = new T.Vector3(), scratch = new T.Vector3();
  let mixer, idle, walk, trot, run, sitDown, sit, standUp, head, neck, tail, tailBase, groundPaws, earL, earR;
  const lids=[];
  const headAxis=new T.Vector3(), parentRotation=new T.Quaternion(), headTurn=new T.Quaternion();
  const earBaseL=new T.Quaternion(), earBaseR=new T.Quaternion();
  const tipRest=new T.Quaternion();
  let distalTail,tailPitch=0,tailYaw=0,tipPitch=0,tipYaw=0;
  let stridePhase=0,runBlend=0,trotBlend=0,gaitMode=0,pawContacts,lastActorHeading=0,actorTurnRate=0,flankWidth=.74;
  let initialized = false, poseApplied = false, gait = 0, velocity = 0, headingNow = 0;
  let timer = 0, cycle = 0, mode = 'observe', headDip = 0, gazeYaw = 0;
  let previousProgress = 0, previousTime = -Infinity, shoulder = 1;
  // Viewfinder roaming.
  let photographingNow=false, activity='', activityTimer=0, pace=.5, returning=false, lastActivity='';
  let checkTimer=0, checkDistance=0, scanPhase=0, seed=20261129, photoTime=0, outTimer=0, lensCamera=null, stay=0;
  let roadCentre=pathCentre, roadHalfWidth=pathHalfWidth;
  // What the lens covers, read from the camera that last drew the cat.
  const lens={ready:false,yaw:0,down:0,half:.2,halfWide:.34,height:1.5,x:0,z:0};
  const lensPoint=new T.Vector3(), lensForward=new T.Vector3();
  // Sitting: 0 standing, 1 lowering, 2 seated, 3 rising.
  let sitState=0, sitTime=0, sitDownWeight=0, sitWeight=0, standUpWeight=0;
  let nextBlink=2.4, blinkStart=-10, blinkLength=.17;
  const random=()=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
  // Startled by a tap: ears flat and a lash of the tail, a dash of a couple of metres away from
  // whoever tapped, then a stop and a long look back before the cat goes about its business again.
  const scare={phase:'',t:0,cool:0,hold:0,pace:2.4,fear:0,from:new T.Vector3(),goal:new T.Vector3()};
  const hitCentre=new T.Vector3(),hitPoint=new T.Vector3(),hitSphere=new T.Sphere(),stepFrom=new T.Vector3(),lastActor=new T.Vector3();
  let lastGround=null,lastConstrain=null;
  // Body volume in the cat's own frame (metres, facing +Z): hindquarters and chest; the head is added from its bone.
  const HIT=[[0,.19,-.07,.13],[0,.2,.06,.13]];

  const ready = new GLTFLoader().loadAsync(new URL('./xiaohei.glb', import.meta.url).href).then(gltf => {
    const model=gltf.scene;
    model.scale.setScalar(MODEL_SCALE);
    model.rotation.y=Math.PI;
    model.position.y=.19;
    root.add(model);
    let coat,tailMesh;
    model.traverse(object=>{
      if(object.isSkinnedMesh){
        object.frustumCulled=false;
        if(object.material.name==='Suanmiao coat'){
          // Body and tail share the painted coat; the tail is the small primitive.
          if(object.geometry.getAttribute('position').count>1000)coat=object;else tailMesh=object;
        }
        if(object.material.name==='Suanmiao lid' && object.morphTargetInfluences)lids.push(object);
      }
      if(!object.isBone)return;
      if(object.name==='Head_22')head=object;
      if(object.name==='Neck_23')neck=object;
      if(object.name==='TailBase_11')tailBase=object;
      if(object.name==='TailBaseMiddle_10')tail=object;
      if(object.name==='TailTipMiddle_9')distalTail=object;
      if(object.name==='EarL_15')earL=object;
      if(object.name==='EarR_17')earR=object;
    });
    if(coat){
      const vertices=coat.geometry.getAttribute("position");
      for(let i=0;i<vertices.count;i++){
        const y=vertices.getY(i), z=vertices.getZ(i);
        const rear=smooth(.74,1.58,z)*smooth(-.46,.48,y);
        vertices.setXYZ(i,vertices.getX(i)*(1-.08*rear),y-.11*rear,z-.25*rear);
      }
      vertices.needsUpdate=true;
      coat.geometry.computeVertexNormals();
    }
    if(coat){pawContacts=createPawContacts(T,root,coat);addInk(T,coat,camera=>{lensCamera=camera;});groundPaws=createGroundContact(T,model,coat);}
    if(tailMesh && tailBase){
      // Keep the tail inset in rump-local space, including clips that key its position.
      const inset=new T.Vector3(0,-.048,.028);
      // The first rings are also skinned to Butt_12. Seat those vertices in
      // the tapered rump while the animated tail base carries the free length.
      const rings=tailMesh.geometry.getAttribute('position');
      for(let i=0;i<rings.count;i++){
        const z=rings.getZ(i), attached=1-smooth(1.24,1.84,z);
        const flare=1+.43*(1-smooth(1.45,2.5,z));
        const shoulder=smooth(1.25,1.5,z)*(1-smooth(1.52,1.84,z));
        const tip=smooth(3.95,4.28,z);
        rings.setXYZ(i,rings.getX(i)*flare,.675+(rings.getY(i)-.675)*flare+.02*attached-.09*shoulder-.065*tip,z-.29*attached);
      }
      rings.needsUpdate=true;
      tailMesh.geometry.computeVertexNormals();
      tailBase.position.add(inset);
      for(const clip of gltf.animations){
        const track=clip.tracks.find(channel=>channel.name===tailBase.name+'.position');
        if(!track)continue;
        for(let i=0;i<track.values.length;i+=3){
          track.values[i+1]+=inset.y;
          track.values[i+2]+=inset.z;
        }
      }
      tailBase.scale.multiplyScalar(.92);
      addInk(T,tailMesh);
    }
    mixer=new T.AnimationMixer(model);
    const action = name => mixer.clipAction(T.AnimationClip.findByName(gltf.animations, name)).play();
    idle = action('Idle');
    walk = action('Walk');
    trot = action('Trot');
    run = action('Run');
    sitDown = action('SitDown');
    sit = action('Sit');
    standUp = action('StandUp');
    // Every clip but the idle is driven by hand: stride phase or sitting time.
    for(const action of [walk,trot,run,sitDown,sit,standUp])action.setEffectiveWeight(0).setEffectiveTimeScale(0);
    mixer.update(0);groundPaws?.();
    return root;
  });

  function restoreRigPose() {
    if (!poseApplied) return;
    head?.quaternion.copy(headPose);
    neck?.quaternion.copy(neckPose);
    distalTail?.quaternion.copy(tipRest);
    tail?.quaternion.copy(tailPose);
    tailBase?.quaternion.copy(tailBasePose);
    earL?.quaternion.copy(earBaseL);earR?.quaternion.copy(earBaseR);
    poseApplied = false;
  }

  function localGoal(vector, actor, heading, side, forward) {
    const s = Math.sin(heading), c = Math.cos(heading);
    return vector.set(actor.x + side*c + forward*s, actor.y, actor.z - side*s + forward*c);
  }

  const navigate=catNavigator((to,from,radius)=>lastConstrain(to,from,radius));
  function reset(actor, heading = 0) {
    pawContacts?.reset();lastActorHeading=heading;actorTurnRate=0;flankWidth=.74;
    shoulder = Math.cos(heading) >= 0 ? 1 : -1;
    // The opening has the person seated about 0.6 m behind the standing point,
    // knees forward. The cat waits beside their hip, clear of legs and camera hand.
    localGoal(root.position, actor, heading, shoulder * .78, -.38);
    headingNow = heading - shoulder * .55;
    root.rotation.set(0,headingNow,0,'YXZ');
    tailPitch=tailYaw=tipPitch=tipYaw=0;
    velocity = gait = headDip = gazeYaw = stridePhase = runBlend = trotBlend = 0; gaitMode = 0;
    scare.phase=''; scare.t=scare.cool=scare.fear=0;
    timer = 2.05;
    mode = 'observe';
    cycle = 0;
    photographingNow=returning=false;activity='';
    sitState=sitTime=sitDownWeight=sitWeight=standUpWeight=0;
    previousActor.copy(actor);
    previousTime = -Infinity;
    previousProgress = 0;
    initialized = true;
    if (mixer) {
      restoreRigPose();
      idle.setEffectiveWeight(1);
      for(const action of [walk,trot,run,sitDown,sit,standUp])action.setEffectiveWeight(0);
      mixer.setTime(0);
    }
  }

  function nextIdle(actor, heading) {
    cycle++;
    const side = shoulder * (.82 + .30 * Math.sin(cycle * 1.73));
    const front = .22 + .72 * Math.cos(cycle * 2.24);
    localGoal(wanderTarget, actor, heading, side, front);
    timer = 2.65;
    mode = 'wander';
  }

  // ---- viewfinder roaming -------------------------------------------------
  // The cat works the ground the lens is actually looking at. The camera that
  // drew the last frame gives the direction, tilt and angle of view; until the
  // eye has reached the viewfinder a plain fan ahead of the person stands in.
  function readLens(actor, heading) {
    const camera=lensCamera;
    if (camera?.isPerspectiveCamera && photoTime>1.1) {
      camera.getWorldDirection(lensForward); camera.getWorldPosition(lensPoint);
      lens.ready=true;
      lens.yaw=Math.atan2(lensForward.x,lensForward.z); lens.down=Math.asin(clamp(-lensForward.y,-1,1));
      lens.half=camera.fov*Math.PI/360; lens.halfWide=Math.atan(Math.tan(lens.half)*camera.aspect);
      lens.height=Math.max(.6,lensPoint.y-root.position.y); lens.x=lensPoint.x; lens.z=lensPoint.z;
    } else {
      lens.ready=false; lens.yaw=heading; lens.down=0; lens.half=.2; lens.halfWide=.34; lens.height=1.5;
      lens.x=actor.x; lens.z=actor.z;
    }
  }
  /** Would a cat standing at this point be inside the picture? */
  function inPicture(point, margin, low=-margin) {
    const rx=point.x-lens.x, rz=point.z-lens.z, range=Math.hypot(rx,rz);
    if (range>14.5) return false;
    if (!lens.ready) {
      const ahead=rx*Math.sin(lens.yaw)+rz*Math.cos(lens.yaw), side=rx*Math.cos(lens.yaw)-rz*Math.sin(lens.yaw);
      return ahead>2.1 && Math.abs(Math.atan2(side,ahead))<.68*margin;
    }
    // Paws above the lower limit, ear tips below the upper one.
    scratch.set(point.x,point.y,point.z).project(lensCamera);
    if (!(scratch.z<1 && Math.abs(scratch.x)<margin && scratch.y>low)) return false;
    scratch.set(point.x,point.y+.45,point.z).project(lensCamera);
    return scratch.y<margin-.08;
  }
  // A spot counts only if it is in the picture, a straight walk to it is clear of
  // boulders and stays on this bank of the river, and nothing stands between it and the lens.
  function chooseSpot(actor, groundHeight, constrainMove, opening) {
    for (let tries=0; tries<26; tries++) {
      let range, bearing;
      if (tries<14) {
        // First choice: open ground on the path, wherever the picture crosses it.
        const z=lens.z+(random()*2-1)*13, x=roadCentre(z)+(random()*2-1)*Math.max(.2,roadHalfWidth(z)-.4);
        range=Math.hypot(x-lens.x,z-lens.z); bearing=shortestTurn(Math.atan2(x-lens.x,z-lens.z)-lens.yaw);
        if (range<2.6 || range>(lens.ready ? 13 : 10) || Math.abs(bearing)>(lens.ready ? 1.2 : opening ? .3 : .55)) continue;
      } else if (lens.ready) {
        // Somewhere between just under the centre of the frame and well clear of its lower edge.
        const below=lens.down+(.12+.58*random())*lens.half;
        range=clamp(below>.02 ? lens.height/Math.tan(below) : 99, 2.6, 13);
        bearing=(random()*2-1)*Math.min(.6,.78*lens.halfWide);
      } else if (opening) { range=6.2+2.2*random(); bearing=(random()*2-1)*.2; }
      else { range=3.6+5.4*Math.pow(random(),.8); bearing=(random()*2-1)*.5; }
      probe.set(lens.x+Math.sin(lens.yaw+bearing)*range, root.position.y, lens.z+Math.cos(lens.yaw+bearing)*range);
      if (probe.x<FIELD.minX || probe.x>FIELD.maxX || probe.z<FIELD.minZ || probe.z>FIELD.maxZ) continue;
      if (Math.hypot(probe.x-root.position.x, probe.z-root.position.z) < (lens.ready ? .9 : 1.25)) continue;
      if (groundHeight) { const ground=groundHeight(probe.x,probe.z); if (!Number.isFinite(ground)) continue; probe.y=ground; }
      if (lens.ready && !inPicture(probe,.84,-.78)) continue;
      if (constrainMove) {
        scratch.copy(probe);
        constrainMove(scratch, root.position, .24);
        if (Math.hypot(scratch.x-probe.x, scratch.z-probe.z) > .06) continue;
        scratch.copy(probe);
        constrainMove(scratch, actor, .12);
        if (Math.hypot(scratch.x-probe.x, scratch.z-probe.z) > .06) continue;
      }
      photoTarget.copy(probe);
      return true;
    }
    return false;
  }
  function setOut(actor, groundHeight, constrainMove, opening=false, keep=false) {
    if (!chooseSpot(actor, groundHeight, constrainMove, opening)) { if (!keep) settle('look'); return false; }
    const far = Math.hypot(photoTarget.x-root.position.x, photoTarget.z-root.position.z);
    // Mostly an unhurried walk. A trot for a long crossing, to get back into the picture, or on a whim.
    const hurry = opening || far>5 || outTimer>0 || random()<.22;
    pace = hurry ? 1.32+.3*random() : .43+.09*random();
    activity='go'; activityTimer=far/pace*1.5+2.5; checkTimer=.9; checkDistance=far; stay=0;
    return true;
  }
  function settle(next) {
    if (!next) {
      const roll=random();
      next = roll<.30 ? 'look' : roll<.56 ? 'sniff' : roll<.78 ? 'gaze' : 'sit';
      // Never the same thing twice running.
      if (next===lastActivity) next = { look:'sniff', sniff:'gaze', gaze:'look', sit:'look' }[next];
    }
    lastActivity=next; activity = next==='sit' ? 'face' : next;
    scanPhase=random()*6.283;
    activityTimer = next==='look' ? 2.4+1.8*random() : next==='sniff' ? 2.1+1.3*random() : next==='gaze' ? 2.2+1.6*random() : 1.7;
  }
  function roam(dt, actor, heading, groundHeight, constrainMove) {
    photoTime+=dt;
    readLens(actor, heading);
    // Out of the picture for a moment is fine (the photographer may be panning past);
    // out for longer and the cat makes its way back in.
    outTimer = inPicture(root.position,.97,-1.04) ? 0 : outTimer+dt;
    activityTimer-=dt;
    if (activity==='go') {
      const left=Math.hypot(photoTarget.x-root.position.x, photoTarget.z-root.position.z);
      checkTimer-=dt;
      if (left<.16 || activityTimer<=0) settle();
      else if (checkTimer<=0) {
        // The lens has moved off the spot, or something is in the way: head elsewhere.
        if (!inPicture(photoTarget,1.04,-1.1) || checkDistance-left < .10) setOut(actor, groundHeight, constrainMove, false, checkDistance-left >= .10);
        checkTimer=.9; checkDistance=Math.hypot(photoTarget.x-root.position.x, photoTarget.z-root.position.z);
      }
    } else if (activity==='face') {
      // Turn towards the photographer before sitting, with a few small steps.
      const away=Math.abs(shortestTurn(Math.atan2(lens.x-root.position.x,lens.z-root.position.z)-headingNow));
      if (away<.85 || activityTimer<=0) { activity='sit'; sitState=1; sitTime=0; activityTimer=4.2+3.4*random(); }
    } else if (activity==='sit') {
      if (sitState===2 && (activityTimer<=0 || outTimer>2.4)) { sitState=3; sitTime=0; }
      if (sitState===0) setOut(actor, groundHeight, constrainMove);
    } else if (activityTimer<=0) {
      // Now and then one more thing on the same spot, never a third.
      if (outTimer===0 && stay<1 && random()<.25) { stay++; settle(); } else setOut(actor, groundHeight, constrainMove);
    } else if (outTimer>1.6) {
      if (!setOut(actor, groundHeight, constrainMove, false, true)) outTimer=.6;
    }
  }
  // ---- startle ----------------------------------------------------------------
  /** A clear straight dash from here to `goal`: same collision as walking (boulders, the river bank). */
  function clearRun(goal) {
    const length=Math.hypot(goal.x-root.position.x, goal.z-root.position.z), steps=Math.max(2,Math.ceil(length/.25));
    stepFrom.copy(root.position);
    for (let i=1;i<=steps;i++) {
      const k=i/steps;
      probe.set(root.position.x+(goal.x-root.position.x)*k, root.position.y, root.position.z+(goal.z-root.position.z)*k);
      scratch.copy(probe);
      lastConstrain(scratch, stepFrom, .2);
      if (Math.hypot(scratch.x-probe.x, scratch.z-probe.z) > .05) return false;
      if (lastGround && !Number.isFinite(lastGround(probe.x,probe.z))) return false;
      stepFrom.copy(probe);
    }
    return true;
  }
  /** Would a cat at `p` stand hidden behind the person, seen from where the tap came from? */
  function behindPerson(p) {
    const ax=lastActor.x-scare.from.x, az=lastActor.z-scare.from.z, al=Math.hypot(ax,az);
    if (al<.3) return false;
    const gx=p.x-scare.from.x, gz=p.z-scare.from.z;
    const along=(gx*ax+gz*az)/al, across=Math.abs(gx*az-gz*ax)/al;
    return along>al-.3 && across<.36+.1*(along-al);
  }
  /** Does the straight line from the cat to `p` brush past the person? */
  function pastPerson(p) {
    const sx=p.x-root.position.x, sz=p.z-root.position.z, l2=sx*sx+sz*sz;
    const k=l2>1e-6 ? clamp(((lastActor.x-root.position.x)*sx+(lastActor.z-root.position.z)*sz)/l2,0,1) : 0;
    return Math.hypot(root.position.x+sx*k-lastActor.x, root.position.z+sz*k-lastActor.z) < .6;
  }
  function chooseFlight() {
    const away=Math.atan2(root.position.x-scare.from.x, root.position.z-scare.from.z);
    // Veer towards the side the cat is already on (as seen past the person), so it does not cross in front of them.
    const sideOf=(root.position.x-lastActor.x)*Math.cos(away)-(root.position.z-lastActor.z)*Math.sin(away);
    const lean=Math.abs(sideOf)>.05 ? Math.sign(sideOf) : (random()<.5 ? 1 : -1);
    for (let tries=0; tries<26; tries++) {
      // Away from the tap, veering to one side (then the other), farther first, shorter if the way is blocked.
      const turn=lean*(tries%2 ? -1 : 1)*(.5+.1*Math.floor(tries/2)+.2*random());
      const range=Math.max(1.5, 2.9-.11*Math.floor(tries/2)-.4*random());
      const bearing=away+turn;
      probe.set(root.position.x+Math.sin(bearing)*range, root.position.y, root.position.z+Math.cos(bearing)*range);
      if (probe.x<FIELD.minX || probe.x>FIELD.maxX || probe.z<FIELD.minZ || probe.z>FIELD.maxZ) continue;
      if (Math.hypot(probe.x-lastActor.x, probe.z-lastActor.z) < .75 || pastPerson(probe) || behindPerson(probe)) continue;
      if (lastGround) { const g=lastGround(probe.x,probe.z); if (!Number.isFinite(g)) continue; probe.y=g; }
      const goal=probe.clone();
      if (lastConstrain && !clearRun(goal)) continue;
      scare.goal.copy(goal);
      return true;
    }
    return false;
  }
  /**
   * Startle the cat from a world-space point (normally the camera that was tapped through).
   * Returns false while it is still recovering from the last scare (or not yet loaded).
   */
  function startle(fromPoint) {
    if (!mixer || !initialized || !fromPoint) return false;
    if (scare.cool>0 || scare.phase==='flinch' || scare.phase==='flee') return false;
    scare.from.set(fromPoint.x, root.position.y, fromPoint.z);
    if (!chooseFlight()) {
      // Hemmed in: a flinch on the spot is still an answer.
      scare.goal.copy(root.position);
    }
    // Seated: get up at once (the rise is played quickly); the flinch waits for the feet.
    if (sitState===1) { sitState=3; sitTime=Math.max(0, standUp.getClip().duration-sitTime); }
    else if (sitState===2) { sitState=3; sitTime=standUp.getClip().duration*.45; }
    scare.phase='flinch'; scare.t=0; scare.cool=2.6; scare.hold=0;
    scare.pace=2.25+.5*random();
    activity=''; returning=false;
    return true;
  }
  /** Distance along the ray to the cat's body, or null. `slack` widens the volumes (metres) for small screens and fingers. */
  function hitTest(raycaster, slack=0) {
    if (!mixer || !root.visible) return null;
    root.updateMatrixWorld(true);
    let best=null;
    const test=(c,r)=>{ hitSphere.set(c, r+slack); if (raycaster.ray.intersectSphere(hitSphere, hitPoint)) { const d=hitPoint.distanceTo(raycaster.ray.origin); if (best===null || d<best) best=d; } };
    for (const [x,y,z,r] of HIT) test(hitCentre.set(x,y,z).applyMatrix4(root.matrixWorld), r);
    if (head) { head.getWorldPosition(hitCentre); test(hitCentre, .095); }
    return best;
  }
  function update({ dt = 0, time = 0, actorPosition: actor, heading = 0,
                    speed = 0, progress = 0, groundHeight, constrainMove, photographing = false,
                    roadX, roadWidth }) {
    if (!actor) return;
    if (roadX) roadCentre=roadX;
    if (roadWidth) roadHalfWidth=roadWidth;
    if (!initialized || time < previousTime - .02 || Math.abs(progress - previousProgress) > .16 ||
        previousActor.distanceToSquared(actor) > 30) reset(actor, heading);
    previousProgress = progress;
    previousTime = time;
    dt = clamp(dt, 0, .16);
    if (groundHeight) lastGround=groundHeight;
    if (constrainMove) lastConstrain=constrainMove;
    lastActor.copy(actor);
    scare.cool=Math.max(0, scare.cool-dt);
    const scared=scare.phase!=='';
    // A slightly forward shoulder position lets a walking person see the cat alongside them.
    const travel = Math.max(0, Math.abs(speed));
    // Keep the nearer shoulder through a reversal, so the cat can turn beside the actor.
    const lateral = (root.position.x - actor.x) * Math.cos(heading) -
                    (root.position.z - actor.z) * Math.sin(heading);
    const angularVelocity=dt>0?shortestTurn(heading-lastActorHeading)/dt:0;
    lastActorHeading=heading;
    actorTurnRate+=(clamp(angularVelocity,-4.5,4.5)-actorTurnRate)*(1-Math.exp(-dt*6));
    photographing=!!photographing;
    if (photographing!==photographingNow) {
      photographingNow=photographing;
      if (photographing) { returning=false; photoTime=outTimer=0; readLens(actor, heading); setOut(actor, groundHeight, constrainMove, true); }
      else {
        // Out of the viewfinder: get up if seated, then come back at an easy trot.
        returning=true; activity='';
        if (sitState===1) { sitState=3; sitTime=Math.max(0, standUp.getClip().duration-sitTime); }
        else if (sitState===2) { sitState=3; sitTime=0; }
        shoulder = lateral>=0 ? 1 : -1;
      }
    }
    const seatedNow = sitState!==0;
    const separation = Math.hypot(actor.x - root.position.x, actor.z - root.position.z);
    let walking, desiredSpeed, look, headLimit=1.15, headGain, dipGoal, turnOnTheSpot=false;
    if (photographing) {
      if (!scared) roam(dt, actor, heading, groundHeight, constrainMove);
      const toCamera=Math.atan2(lens.x-root.position.x, lens.z-root.position.z);
      target.copy(activity==='go' ? photoTarget : root.position);
      const dx = target.x - root.position.x, dz = target.z - root.position.z, distance = Math.hypot(dx, dz);
      walking = activity==='go';
      desiredSpeed = walking ? Math.min(pace, Math.max(.16, distance*1.7)) : 0;
      mode = activity==='go' ? 'wander' : activity==='sniff' ? 'sniff' : activity==='sit' ? 'sit' : 'observe';
      if (walking) { look = distance>.1 ? Math.atan2(dx, dz) : headingNow; headGain=.22; dipGoal=0; }
      else if (activity==='look') {
        // Stand and look about: a slow sweep with a pause at each end.
        look = headingNow + 1.25*Math.sin(scanPhase+time*.85)*smooth(.15,.75,Math.abs(Math.sin(scanPhase+time*.85)));
        headLimit=1.3; headGain=.6; dipGoal=-.08;
      } else if (activity==='sniff') { look=headingNow; headGain=.3; dipGoal=.62+.07*Math.sin(time*5.7); }
      else if (activity==='face') { look=toCamera; turnOnTheSpot=true; headGain=.55; dipGoal=-.12; }
      else { look=toCamera; headLimit=1.45; headGain=.86; dipGoal=-.26; } // gaze, sit: eyes on the lens
    } else {
      const bend=smooth(.20,1.65,Math.abs(actorTurnRate));
      if(travel<.12 && Math.abs(lateral)>.40)shoulder=Math.sign(lateral);
      // When the person rounds a corner towards the cat, drop back to the trailing
      // shoulder but stay a full pace out, so the cat never brushes their leg.
      const desiredFlank=.74-(actorTurnRate*shoulder>0?.22:.10)*bend;
      flankWidth+=(desiredFlank-flankWidth)*(1-Math.exp(-dt*4.2));
      const forward=.44+.31*smooth(.15,1.4,travel)-.74*bend;
      localGoal(anchor,actor,heading,shoulder*flankWidth,forward);
      timer -= dt;
      if (returning && (separation<1.5 || travel>.9)) returning=false;
      if (travel > .10 || separation > 1.95) {
        mode = 'follow'; timer = 1.15;
      } else if (mode === 'follow' && timer <= 0) {
        mode = 'observe'; timer = 1.3;
      } else if (mode === 'observe' && timer <= 0) {
        nextIdle(actor, heading);
      } else if (mode === 'sniff' && timer <= 0) {
        mode = 'observe'; timer = 1.8 + .52 * (1 + Math.sin(cycle * 1.44));
      } else if (mode === 'sit') { mode = 'observe'; timer = 1.3; }
      target.copy(mode === 'wander' ? wanderTarget : anchor);
      const dx = target.x - root.position.x, dz = target.z - root.position.z;
      const distance = Math.hypot(dx, dz);
      if (mode === 'wander' && (distance < .10 || timer <= 0)) {
        mode = 'sniff'; timer = 1.55 + .50 * (1 + Math.cos(cycle));
      }
      walking = mode === 'follow' || mode === 'wander';
      const catchup = mode !== 'follow' ? .65 : returning ? 1.5 : Math.max(2.85, travel * 1.48 + .65);
      const pursuit = Math.max(0, distance-.068) * (mode==='follow' ? 2.70 : 1.65);
      const matchingPace=mode==='follow' ? travel*.64*smooth(.1,.42,distance) : 0;
      desiredSpeed = walking ? Math.min(catchup,pursuit+matchingPace) : 0;
      look = walking && distance>.12 ? Math.atan2(dx, dz) :
        mode==='observe' ? Math.atan2(actor.x-root.position.x,actor.z-root.position.z) : headingNow;
      headGain = walking ? .22 : .53;
      dipGoal = mode==='sniff' ? .56+.08*Math.sin(time*5.7) : mode==='observe' ? -.10 : 0;
    }
    // Startled: this overrides following and roaming until the cat has looked back and calmed down.
    let turnRate=0;
    if (scared) {
      const fromYaw=Math.atan2(scare.from.x-root.position.x, scare.from.z-root.position.z);
      const gx=scare.goal.x-root.position.x, gz=scare.goal.z-root.position.z, left=Math.hypot(gx,gz);
      if (sitState===0) scare.t+=dt;
      headLimit=1.45;
      if (scare.phase==='flinch') {
        // A crouch and a half-turn on the spot: ears back, tail lashing, then away.
        target.copy(root.position); walking=false; desiredSpeed=0;
        look=left>.2 ? Math.atan2(gx,gz) : fromYaw+Math.PI; turnOnTheSpot=sitState===0; turnRate=5.5;
        headGain=.5; dipGoal=.18;
        scare.fear=Math.min(1, scare.fear+dt*9);
        if (scare.t>.34) { scare.phase=left>.3 ? 'flee' : 'look'; scare.t=0; }
      } else if (scare.phase==='flee') {
        target.copy(scare.goal); walking=true;
        desiredSpeed=Math.min(scare.pace, Math.max(.35, left*2.3));
        look=Math.atan2(gx,gz); headGain=.18; dipGoal=.06;
        scare.fear=1;
        if (left<.14 || scare.t>left/.6+2.2) { scare.phase='look'; scare.t=0; scare.hold=2.4+1.8*random(); }
      } else {
        // Stopped: turn back to see what that was, ears slowly forward again.
        target.copy(root.position); walking=false; desiredSpeed=0;
        look=fromYaw; headGain=.95; dipGoal=-.16;
        const behind=Math.abs(shortestTurn(fromYaw-headingNow));
        turnOnTheSpot=behind>1.25 && scare.t>.35; turnRate=1.6;
        scare.fear=Math.max(0, scare.fear-dt*.55);
        if (scare.t>scare.hold) {
          scare.phase=''; scare.fear=0;
          if (photographing) { activity='look'; activityTimer=.6; lastActivity='look'; }
          else { mode='observe'; timer=.6; returning=true; }
        }
      }
      if (scare.phase) mode = scare.phase==='flee' ? 'flee' : scare.phase==='look' ? 'observe' : 'startle';
    } else scare.fear=0;
    // Seated or getting up: the paws stay where they are.
    if (seatedNow) { walking=false; turnOnTheSpot=false; desiredSpeed=0; }
    if(walking && !scared && lastConstrain){
      const waypoint=navigate(root.position,target,time);
      if(waypoint!==target){target.x=waypoint.x;target.z=waypoint.z;look=Math.atan2(target.x-root.position.x,target.z-root.position.z);}
    }
    const dx = target.x - root.position.x, dz = target.z - root.position.z;
    const distance = Math.hypot(dx, dz);
    const turn = shortestTurn(look-headingNow);
    // At rest the paws carry weight. Only turn the body once there is a
    // step to carry it. The head can still turn towards the photographer.
    const maxTurn = walking ? (1.65 + 1.65 * smooth(.25,1.5,velocity) + (scare.phase==='flee' ? 2.2 : 0)) * dt : turnOnTheSpot ? (turnRate || 1.5)*dt : 0;
    const turned = clamp(turn,-maxTurn,maxTurn);
    headingNow += turned;
    velocity += (desiredSpeed-velocity) * (1-Math.exp(-dt*(walking ? 7.8 : 12)));
    const intendedSpeed = velocity * Math.max(.18,Math.cos(turn*.8));
    const step = Math.min(distance, intendedSpeed*dt);
    previousPosition.copy(root.position);
    root.position.x += Math.sin(headingNow)*step;
    root.position.z += Math.cos(headingNow)*step;
    // Keep a clear pace from the person: never through them, never against a leg.
    const ax=root.position.x-actor.x, az=root.position.z-actor.z, clearance=Math.hypot(ax,az);
    const keepOut = seatedNow ? 0 : .52;
    if (clearance<keepOut && clearance>.0001) {
      const push=Math.min(keepOut-clearance, Math.max(step, 3.5*dt));
      root.position.x += ax/clearance*push;
      root.position.z += az/clearance*push;
    }
    // While the person is still seated (opening), also keep clear of the seat itself.
    const seated = 1 - smooth(.05, .24, progress);
    if (seated > .01) {
      const sx = actor.x - .6*Math.sin(heading), sz = actor.z - .6*Math.cos(heading);
      const bx = root.position.x - sx, bz = root.position.z - sz, gap = Math.hypot(bx, bz), keep = .56*seated;
      if (gap < keep && gap > .0001) { root.position.x = sx + bx*keep/gap; root.position.z = sz + bz*keep/gap; }
    }
    constrainMove?.(root.position, previousPosition, .15);
    const ground = groundHeight?.(root.position.x,root.position.z);
    root.position.y = Number.isFinite(ground) ? ground : (actor.y || 0);
    root.rotation.y = headingNow;
    if (Number.isFinite(ground)) {
      const x=root.position.x,z=root.position.z,s=Math.sin(headingNow),c=Math.cos(headingNow);
      const ahead=groundHeight(x+.21*s,z+.21*c),back=groundHeight(x-.21*s,z-.21*c);
      const right=groundHeight(x+.09*c,z-.09*s),left=groundHeight(x-.09*c,z+.09*s);
      root.rotation.x=clamp(-Math.atan2(ahead-back,.42),-.31,.31);
      root.rotation.z=clamp(Math.atan2(right-left,.18),-.29,.29);
    }
    previousActor.copy(actor);
    if (!mixer) return;
    const stepDistance=Math.hypot(root.position.x-previousPosition.x,root.position.z-previousPosition.z);
    const strideSpeed=dt>0 ? stepDistance/dt : 0;
    const turningDistance=Math.abs(turned)*.265;
    const gaitDistance=Math.max(stepDistance,turningDistance);
    const pawSpeed=dt>0 ? gaitDistance/dt : 0;
    gait += (smooth(.012,.22,pawSpeed)-gait)*(1-Math.exp(-dt*11));
    // One gait at a time. Walk, trot and gallop have different footfall orders,
    // so a speed-proportional mix would drag paws; switch with hysteresis and
    // cross-fade briefly while the planted paws stay pinned.
    if(gaitMode===0 && strideSpeed>.64)gaitMode=1;else if(gaitMode===1 && strideSpeed<.50)gaitMode=0;
    if(gaitMode===1 && strideSpeed>2.35)gaitMode=2;else if(gaitMode===2 && strideSpeed<1.9)gaitMode=1;
    trotBlend+=((gaitMode>0?1:0)-trotBlend)*(1-Math.exp(-dt*13));
    runBlend+=((gaitMode>1?1:0)-runBlend)*(1-Math.exp(-dt*11));
    const trotting=trotBlend;
    const running=runBlend;
    const walkWeight=(1-running)*(1-trotting);
    const trotWeight=(1-running)*trotting;
    // Sitting: lower, hold, rise. Each clip's clock is set by hand.
    if (sitState===1 || sitState===3) {
      sitTime+=dt*(scare.phase && sitState===3 ? 2.2 : 1);
      const length=(sitState===1 ? sitDown : standUp).getClip().duration;
      if (sitTime>=length) { sitState = sitState===1 ? 2 : 0; sitTime=0; }
    }
    const ease=1-Math.exp(-dt*10);
    sitDownWeight+=((sitState===1?1:0)-sitDownWeight)*ease;
    sitWeight+=((sitState===2?1:0)-sitWeight)*ease;
    standUpWeight+=((sitState===3?1:0)-standUpWeight)*ease;
    const seatWeight=Math.min(1,sitDownWeight+sitWeight+standUpWeight), standing=1-seatWeight;
    sitDown.setEffectiveWeight(sitDownWeight);
    sit.setEffectiveWeight(sitWeight);
    standUp.setEffectiveWeight(standUpWeight);
    sitDown.time = sitState===1 ? Math.min(sitTime, sitDown.getClip().duration-.002) : sitDown.getClip().duration-.002;
    standUp.time = sitState===3 ? Math.min(sitTime, standUp.getClip().duration-.002) : sitState===0 ? standUp.getClip().duration-.002 : 0;
    sit.time = time % sit.getClip().duration;
    idle.setEffectiveWeight((1-gait)*standing);
    walk.setEffectiveWeight(gait*walkWeight*standing);
    trot.setEffectiveWeight(gait*trotWeight*standing);
    run.setEffectiveWeight(gait*running*standing);
    const strideLength=MODEL_SCALE*(STRIDE.walk*walkWeight+STRIDE.trot*trotWeight+STRIDE.run*running);
    stridePhase=(stridePhase+gaitDistance/strideLength)%1;
    // Offsets line the three cycles up on the left forepaw's touchdown.
    walk.time=((stridePhase+.958)%1)*walk.getClip().duration;
    trot.time=((stridePhase+.067)%1)*trot.getClip().duration;
    run.time=((stridePhase+.167)%1)*run.getClip().duration;
    restoreRigPose();
    pawContacts?.restore();
    mixer.update(dt);
    groundPaws?.(gait*running*standing);
    if (seatWeight>.02) pawContacts?.reset(); else pawContacts?.apply(dt,gait,headingNow,groundHeight);
    if(earL)earBaseL.copy(earL.quaternion);
    if(earR)earBaseR.copy(earR.quaternion);
    if (head) headPose.copy(head.quaternion);
    if (neck) neckPose.copy(neck.quaternion);
    if(distalTail)tipRest.copy(distalTail.quaternion);
    if (tail) tailPose.copy(tail.quaternion);
    if (tailBase) tailBasePose.copy(tailBase.quaternion);
    headDip += (dipGoal*(seatedNow && dipGoal>0 ? 0 : 1)-headDip)*(1-Math.exp(-dt*4));
    gazeYaw += (clamp(turn-turned,-headLimit,headLimit)*headGain-gazeYaw)*(1-Math.exp(-dt*5.5));
    // The source joints have rolled local frames. Express gaze about the
    // world's up and the cat's own right to keep both eyes level. The neck
    // carries part of every turn, and most of the reach down to the ground.
    const lean = headDip>0 ? headDip : 0;
    if(neck){
      neck.parent.getWorldQuaternion(parentRotation).invert();
      headAxis.set(0,1,0).applyQuaternion(parentRotation);
      neck.quaternion.premultiply(headTurn.setFromAxisAngle(headAxis,gazeYaw*.38));
      headAxis.set(Math.cos(headingNow),0,-Math.sin(headingNow)).applyQuaternion(parentRotation);
      neck.quaternion.premultiply(headTurn.setFromAxisAngle(headAxis,1.85*lean));
      neck.updateMatrixWorld(true);
    }
    if(head){
      head.parent.getWorldQuaternion(parentRotation).invert();
      headAxis.set(0,1,0).applyQuaternion(parentRotation);
      head.quaternion.premultiply(headTurn.setFromAxisAngle(headAxis,gazeYaw*(neck ? .62 : 1)));
      headAxis.set(Math.cos(headingNow),0,-Math.sin(headingNow)).applyQuaternion(parentRotation);
      head.quaternion.premultiply(headTurn.setFromAxisAngle(headAxis,.73*headDip-.25*lean));
    }
    // The tail hangs (the clips carry the pose); the sway is small, and almost none once it lies on the ground beside a seated cat.
    const tailSway=(1-running)*(1-.85*seatWeight);
    if(tailBase)tailBase.rotateZ(clamp(turn,-.8,.8)*.10*gait);
    if(tail){tail.rotateX(.045*Math.sin(time*1.63)*tailSway);tail.rotateZ((.08*Math.sin(time*1.35)+clamp(turn,-.8,.8)*.17*gait)*(1-.85*seatWeight));}
    // A gallop and a change of heading reach the tip a fraction after the middle joint.
    const flex=running*gait*standing, midResponse=1-Math.exp(-dt*18),tipResponse=1-Math.exp(-dt*11);
    tailPitch+=(flex*.032*Math.sin(stridePhase*2*Math.PI)-tailPitch)*midResponse;
    tailYaw+=(-flex*.025*clamp(turned/Math.max(dt,.001),-1,1)-tailYaw)*midResponse;
    tipPitch+=(tailPitch-tipPitch)*tipResponse;tipYaw+=(tailYaw-tipYaw)*tipResponse;
    if(tail){tail.rotateX(tailPitch);tail.rotateZ(tailYaw);}
    if(distalTail){distalTail.rotateX(tipPitch);distalTail.rotateZ(tipYaw);}
    const twitch=Math.pow(Math.max(0,Math.cos(time*1.21)),19);
    // Blink at uneven intervals. Seated and watching the lens, some blinks are slow.
    if (time>=nextBlink || time<blinkStart) {
      blinkStart=time;
      blinkLength = sitState===2 && random()<.4 ? .55 : .17;
      nextBlink=time+blinkLength+1.9+3.6*random();
    }
    const since=(time-blinkStart)/blinkLength;
    const closed = since>=0 && since<1 ? smooth(0,.38,since)*(1-smooth(.55,1,since)) : 0;
    for(const lid of lids)lid.morphTargetInfluences[0]=closed;
    if(earL)earL.rotateZ(.095*twitch);
    if(earR)earR.rotateZ(-.065*Math.pow(Math.max(0,Math.cos(time*1.47+.9)),15));
    // Startled: both ears laid back and out ("flat"), the tail lashes side to side for a moment.
    if(scare.fear>.002){
      const fear=smooth(0,1,scare.fear);
      for(const [ear,side] of [[earL,1],[earR,-1]]){
        if(!ear)continue;
        ear.parent.getWorldQuaternion(parentRotation).invert();
        headAxis.set(Math.cos(headingNow),0,-Math.sin(headingNow)).applyQuaternion(parentRotation);
        ear.quaternion.premultiply(headTurn.setFromAxisAngle(headAxis,-.85*fear));
        headAxis.set(Math.sin(headingNow),0,Math.cos(headingNow)).applyQuaternion(parentRotation);
        ear.quaternion.premultiply(headTurn.setFromAxisAngle(headAxis,-side*.5*fear));
      }
      const lash=scare.phase==='flinch' ? 1 : scare.phase==='flee' ? Math.max(0,1-scare.t/.6) : 0;
      if(tail&&lash>0)tail.rotateZ(.55*Math.sin(scare.t*23)*lash);
      if(tailBase&&lash>0)tailBase.rotateZ(.22*Math.sin(scare.t*23-.8)*lash);
    }
    poseApplied = true;
  }
  return { root, ready, update, reset, startle, hitTest, get mode(){ return mode; }, get activity(){ return activity; },
    get startled(){ return scare.phase; }, get fear(){ return scare.fear; } };
}
