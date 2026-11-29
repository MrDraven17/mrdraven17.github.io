import {frameCamera} from './character/framing.js';
import { fitCameraCuff } from './character/cuff-contact.js';
import { carryHand, carryToShutter } from './character/carry-hand.js';
import { cameraHands, articulateFingers } from './character/photographer-hands.js';
import {bindHumanoidMotion} from './character/bind-motion.js';
import { makeShoulderStrap } from './camera-strap.js';
import { kneelPole } from './character/rise-knee.js';
import { tailorHem, bindHemDrape } from './character/jacket-drape.js';
import { guideRiseElbow, bindRiseSleeves, bindThighBrace } from './character/rise-sleeve.js';
import { sampleRise, standing } from './character/rise.js';
import { shortenLegs } from './character/proportion.js';
import * as sitClips from './character/sit-clips.js';
import { denimTexture, hemSwayGLSL, highTopGLSL, trouserGLSL } from './character/wardrobe.js';
import { sampleWalkingBody } from './character/humanoid-motion.js';
import { createFootsteps } from './character/footsteps.js';
import { SOLE_PROFILE, BOOT_SCALE, SHOE_SHAPE } from './character/sole-profile.js';
import { WALK, RUN } from './character/gaits.js';
import { GLTFLoader } from '../js/vendor/three/examples/jsm/loaders/GLTFLoader.js';

// The VRM was authored in VRoid Studio. All animation is applied to its preserved humanoid skeleton.
const MAN = new URL('./character/draven.vrm', import.meta.url).href;
const CAMERA = new URL('./character/camera.glb', import.meta.url).href;
const saturate=x=>Math.max(0,Math.min(1,x));
const blend=(a,b,x)=>a+(b-a)*x;
function smooth(a,b,x){const u=saturate((x-a)/(b-a));return u*u*(3-2*u);}

async function studioSkin(T,original,gltf){
  const id=gltf.parser.associations.get(original).materials;
  const definition=gltf.parser.json.materials[id];
  const toon=gltf.parser.json.extensions.VRM.materialProperties[id];
  const shade=new T.Color().fromArray(toon.vectorProperties._ShadeColor).convertSRGBToLinear();
  const material=new T.MeshPhongMaterial({map:original.map,color:original.color,side:original.side,
    vertexColors:original.vertexColors,alphaTest:original.alphaTest,transparent:original.transparent,
    depthWrite:original.depthWrite,opacity:original.opacity});
  material.name=original.name;
  if(definition.normalTexture){
    material.normalMap=await gltf.parser.getDependency('texture',definition.normalTexture.index);
    const scale=definition.normalTexture.scale??1;
    material.normalScale.set(scale,-scale);
  }
  material.onBeforeCompile=shader=>{
    shader.uniforms.studioShade={value:shade};
    shader.uniforms.studioShift={value:toon.floatProperties._ShadeShift};
    shader.uniforms.studioToony={value:toon.floatProperties._ShadeToony};
    shader.fragmentShader='uniform vec3 studioShade; uniform float studioShift; uniform float studioToony;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      // Use the posed normals and the shot's key light. The wide diffuse ramp
      // keeps the source skin planes legible at the web scene's full-body scale.
      vec3 key=normalize(mat3(viewMatrix)*vec3(-6.,9.,4.));
      #if NUM_DIR_LIGHTS > 0
        key=directionalLights[0].direction;
      #endif
      float facing=dot(normal,key);
      float ramp=clamp(.5+.5*facing,0.,1.);
      float band=clamp((facing-studioShift)/max(.001,(1.-studioToony)*(1.-studioShift)),0.,1.);
      outgoingLight=diffuseColor.rgb*mix(studioShade,vec3(1.),mix(ramp,band,.36))*mix(.66,.985,ramp);
      // A warm, lightly sunned complexion. The source texture alone renders as porcelain.
      outgoingLight*=vec3(.885,.735,.610);
      #include <opaque_fragment>`);
  };
  material.customProgramCacheKey=()=>'studio-mtoon-skin-tan';
  return material;
}
function celSurface(T,original,sway,bootPivot){
  const m=new T.MeshBasicMaterial({map:original.map,color:original.color,vertexColors:original.vertexColors,alphaTest:original.alphaTest,
    transparent:original.transparent,side:original.side,depthWrite:original.depthWrite,fog:true});
  m.name=original.name;
  const boot=/Trail_Boots/.test(m.name),jacket=/Tops.*CLOTH/.test(m.name),jeans=/Bottoms/.test(m.name);
  if(jacket)m.map=denimTexture(T,original.map);
  if(boot)m.side=T.DoubleSide;
  m.onBeforeCompile=shader=>{
    shader.uniforms.clothSway=sway;shader.uniforms.bootPivot=bootPivot;shader.uniforms.shoeShape={value:new T.Vector4(...SHOE_SHAPE)};
    shader.vertexShader='varying vec3 portraitNormal; varying vec3 portraitView; varying vec3 restPosition; uniform vec4 bootPivot; uniform vec4 shoeShape; attribute vec3 bindPosition;\n'+(jacket?hemSwayGLSL:'')+(jeans?trouserGLSL:'')+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      restPosition=bindPosition;
      ${boot?'vec3 anklePivot=vec3(sign(position.x)*bootPivot.x,bootPivot.y,bootPivot.z);vec3 fromAnkle=transformed-anklePivot;transformed=anklePivot+fromAnkle*vec3(shoeShape.x,shoeShape.y,fromAnkle.z<0.?shoeShape.z:shoeShape.w);':''}
      ${jeans?'transformed=straightLeg(transformed,bindPosition.y);':''}
      ${jacket?'transformed+=hemSway(bindPosition,normal);':''}`);
    shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',`
      vec3 portraitN=normal;
      #ifdef USE_SKINNING
        mat4 portraitSkin=skinWeight.x*boneMatX+skinWeight.y*boneMatY+skinWeight.z*boneMatZ+skinWeight.w*boneMatW;
        portraitN=(bindMatrixInverse*portraitSkin*bindMatrix*vec4(portraitN,0.)).xyz;
      #endif
      portraitNormal=normalize(normalMatrix*portraitN);
      portraitView=-(modelViewMatrix*vec4(transformed,1.)).xyz;
      #include <project_vertex>`);
    shader.fragmentShader='varying vec3 portraitNormal; varying vec3 portraitView; varying vec3 restPosition;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      ${boot?highTopGLSL:''}
      vec3 inkKey=normalize(mat3(viewMatrix)*vec3(-.50,.87,.39));
      vec3 n=normalize(portraitNormal)*(gl_FrontFacing?1.:-1.);
      float l=dot(n,inkKey);
      float mids=smoothstep(-.16,-.09,l), light=smoothstep(.47,.55,l);
      diffuseColor.rgb*=mix(vec3(.68,.72,.77),vec3(.91,.92,.92),mids)+vec3(.14,.13,.10)*light;
      ${boot?`
        // Vulcanised rubber takes a soft highlight; the canvas stays matt.
        vec3 h=normalize(normalize(portraitView)+inkKey);
        float rubberGloss=step(restPosition.y,.047)*pow(max(0.,dot(n,h)),22.);
        diffuseColor.rgb+=vec3(.10,.10,.09)*rubberGloss;
      `:''}
      ${jacket?`
        // Heavy cotton: a broad sheen across the twill and darker cloth inside the hem.
        float sheen=pow(1.-abs(dot(n,normalize(portraitView))),2.4);
        diffuseColor.rgb+=vec3(.030,.045,.070)*sheen;
        if(!gl_FrontFacing)diffuseColor.rgb*=.55;
      `:''}
      ${jeans?`
        // The jacket hangs clear of the jeans and shades them below its hem.

        diffuseColor.rgb*=mix(1.,.56,smoothstep(.60,.78,restPosition.y));
      `:''}`);
  };
  m.customProgramCacheKey=()=>boot?'v15-low-flat':jacket?'v14-denim-jacket':jeans?'v14-straight-jeans':'v06-cloth';
  return m;
}
function inkMaterial(T,colour,width,sway,legPivot){
  return new T.ShaderMaterial({side:T.BackSide,depthWrite:true,uniforms:{ink:{value:new T.Color(colour)},viewport:{value:new T.Vector2(1024,768)},inkWidth:{value:width},clothSway:sway||{value:new T.Vector3()},bootPivot:legPivot||{value:new T.Vector4()}},
    vertexShader:`uniform vec2 viewport;uniform float inkWidth;attribute vec3 bindPosition;
      ${sway?hemSwayGLSL:''}
      ${legPivot?'uniform vec4 bootPivot;'+trouserGLSL:''}
      #include <common>
      #include <morphtarget_pars_vertex>
      #include <skinning_pars_vertex>
      void main(){
        #include <morphinstance_vertex>
        #include <beginnormal_vertex>
        #include <morphnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        ${sway?'transformed+=hemSway(bindPosition,normal);':''}
        ${legPivot?'transformed=straightLeg(transformed,bindPosition.y);':''}
        #include <morphtarget_vertex>
        #include <skinning_vertex>
        vec4 mv=modelViewMatrix*vec4(transformed,1.);
        vec3 n=normalize(normalMatrix*objectNormal);
        vec4 clip=projectionMatrix*mv;
        vec4 tangent=projectionMatrix*vec4(n,0.);
        vec2 dir=tangent.xy*clip.w-clip.xy*tangent.w;
        dir*=viewport;
        float weight=inkWidth*(.83+.21*max(0.,-n.y)+.09*sin(position.y*32.+position.x*45.));
        clip.xy+=dir/max(length(dir),.001)*2./viewport*clip.w*weight;
        clip.z+=.000009*clip.w;
        gl_Position=clip;
      }`,
    fragmentShader:`uniform vec3 ink;void main(){gl_FragColor=vec4(ink,1.);
      #include <colorspace_fragment>
    }`});
}
async function installPortrait(T,gltf){
  const figure=gltf.scene;
  const strokes=[],faces=[],skins=[];
  const sway={value:new T.Vector3()};figure.userData.clothSway=sway.value;
  // The shoes shrink about each ankle in the bind pose, whatever joints a vertex follows.
  const bootPivot={value:new T.Vector4(.08,.121,0,1)};figure.userData.bootPivot=bootPivot.value;
  figure.userData.seatedHems=[];
  figure.traverse(item=>{if(item.isSkinnedMesh)skins.push(item);});
  // The hem is refolded on the source mesh, then the legs are rebound shorter.
  for(const skin of skins)if(/Tops.*CLOTH/.test(skin.material.name)){tailorHem(skin);skin.material.side=T.DoubleSide;}
  const human={};
  for(const h of gltf.parser.json.extensions.VRM.humanoid.humanBones)human[h.bone]=figure.getObjectByName(gltf.parser.json.nodes[h.node].name);
  figure.userData.legs=shortenLegs(T,figure,skins,human);
  await Promise.all(skins.map(async skin=>{
    const original=skin.material, n=original.name;
    if(/Tops.*CLOTH/.test(n)){
      figure.userData.drape=await bindHemDrape(skin);
      figure.userData.sleeveFolds=await bindRiseSleeves(skin);
      figure.userData.thighBrace=await bindThighBrace(T);
    }
    skin.frustumCulled=false;
    if(/_SKIN|FaceMouth/.test(n))skin.material=await studioSkin(T,original,gltf);
    else if(!/^N00_/.test(n))skin.material=celSurface(T,original,sway,bootPivot);
    if(skin.morphTargetDictionary?.SeatedHem===0) figure.userData.seatedHems.push(skin.morphTargetInfluences);
    else if(skin.morphTargetInfluences?.length) faces.push(skin.morphTargetInfluences);
    const width=/Diary_Fringe/.test(n)?0:/Trail_Boots/.test(n)?0:/Tops|Bottom|Shoes/.test(n)?1.42:/HAIR/i.test(n)?1.24:0;
    if(!width)return;
    const ink=inkMaterial(T,/HAIR/.test(n)?0x292629:/SKIN/.test(n)?0x705348:/Tops/.test(n)?0x1c2a3d:0x2b373c,width,/Tops.*CLOTH/.test(n)?sway:null,/Bottoms/.test(n)?bootPivot:null);
    const edge=new T.SkinnedMesh(skin.geometry,ink);
    edge.name=n+' · ink';edge.frustumCulled=false;
    edge.position.copy(skin.position);edge.rotation.copy(skin.rotation);edge.scale.copy(skin.scale);
    edge.bind(skin.skeleton,skin.bindMatrix);edge.bindMode=skin.bindMode;
    edge.morphTargetInfluences=skin.morphTargetInfluences;
    edge.onBeforeRender=(renderer)=>{renderer.getCurrentViewport(scratchViewport);ink.uniforms.viewport.value.set(scratchViewport.z,scratchViewport.w);};
    const scratchViewport=new T.Vector4();
    strokes.push([skin.parent,edge]);
  }));
  for(const [parent,edge] of strokes)parent.add(edge);
  return faces;
}
function buildPhotographicProp(T,source){
  const rig=new T.Group();rig.name='Camera · grip, lens and shoulder strap';
  const frame=new T.Group();frame.name='Prism Frame DSLR';rig.add(frame);
  frame.scale.set(-1.19,1.04,1.1);
  const tones=[0x2e3031,0x767a76,0x29424c,0x202326,0xa9a69a];
  const batches=[[],[],[],[],[]];
  source.updateMatrixWorld(true);
  source.traverse(mesh=>{
    if(!mesh.isMesh)return;
    const n=mesh.material.name;
    const index=/galvanized/.test(n)?1:/glass/.test(n)?2:/felt/.test(n)?3:/ivory/.test(n)?4:0;
    const geometry=(mesh.geometry.index?mesh.geometry.toNonIndexed():mesh.geometry.clone()).applyMatrix4(mesh.matrixWorld);
    batches[index].push(geometry);
  });
  for(const [i,batch] of batches.entries()){
    if(!batch.length)continue;
    const pos=[],normal=[];
    for(const g of batch){
      for(const value of g.attributes.position.array)pos.push(value);
      for(const value of g.attributes.normal.array)normal.push(value);
      g.dispose();
    }
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    g.setAttribute('normal',new T.Float32BufferAttribute(normal,3));
    const finish=new T.MeshStandardMaterial({color:tones[i],roughness:i===2?.24:.78,metalness:i===1?.26:.04});
    frame.add(new T.Mesh(g,finish));
  }
  const reflection=new T.Mesh(new T.CircleGeometry(.010,14),new T.MeshBasicMaterial({color:0x536d73}));
  reflection.position.set(-.009,.048,.1056);reflection.scale.set(.71,.28,1);reflection.rotation.z=.60;frame.add(reflection);
  const ocular=new T.Mesh(new T.BoxGeometry(.036,.023,.012),new T.MeshStandardMaterial({color:0x252526,roughness:.94}));
  ocular.name='Rubber eyecup';ocular.position.set(0,.098,-.045);rig.add(ocular);
  const shutter=new T.Mesh(new T.CylinderGeometry(.0074,.0083,.006,20),
    new T.MeshStandardMaterial({color:0x47494a,roughness:.48,metalness:.36}));
  shutter.name='Grip shutter release';shutter.position.set(-.067,.1015,.032);rig.add(shutter);
  return {rig,shutter,strap:makeShoulderStrap(T,rig)};
}

/* Actor-local forward kinematics. Reading a wrist or knee does not traverse meshes,
 * fingers or hair. The renderer propagates the completed skeleton once per draw. */
function makeKinematics(T, root) {
  const entries = new Map();
  const base = {p:new T.Vector3(), q:new T.Quaternion(), scale:new T.Vector3(1,1,1)};
  let generation=0;
  function register(node) {
    if (node===root) return base;
    if (entries.has(node)) return entries.get(node);
    const e={node,parent:register(node.parent),p:new T.Vector3(),q:new T.Quaternion(),scale:new T.Vector3(),generation:-1};
    entries.set(node,e);
    return e;
  }
  function read(e) {
    if(e===base || e.generation===generation) return e;
    const par=read(e.parent);
    e.p.copy(e.node.position).multiply(par.scale).applyQuaternion(par.q).add(par.p);
    e.q.multiplyQuaternions(par.q,e.node.quaternion);
    e.scale.multiplyVectors(par.scale,e.node.scale);
    e.generation=generation;
    return e;
  }
  return {register,read,begin(){generation++;}};
}

// Periodic linear interpolation of the 120 Hz motion capture, reduced to 33 samples per stride.
// Right leg, opposing left wrist/elbow, pelvis translation/yaw and chest pitch are synchronized.
function sampleGait(clip,phase,output) {
  const samples=clip.samples, u=(phase-Math.floor(phase))*samples.length, i=Math.floor(u);
  const a=samples[i], b=samples[(i+1)%samples.length], alpha=u-i;
  for(let c=0;c<a.length;c++) output[c]=blend(a[c],b[c],alpha);
}
function animatePortrait(T,root,avatar,prop,faces,humanoid,soleContacts) {
  const rising=new Float32Array(12);
  const bones={};
  for(const h of humanoid) bones[h.bone]=avatar.scene.getObjectByName(avatar.parser.json.nodes[h.node].name);
  if(!bones.rightEye || !bones.rightHand || !bones.leftFoot) throw Error('Incomplete VRoid humanoid skeleton');
  const V=()=>new T.Vector3(), Q=()=>new T.Quaternion();
  {
    const pivot=V();
    for(let node=bones.leftFoot;node&&node!==avatar.scene;node=node.parent)pivot.add(node.position);
    avatar.scene.userData.bootPivot.set(Math.abs(pivot.x),pivot.y,pivot.z,BOOT_SCALE);
  }
  const retarget=bindHumanoidMotion(T,root,bones);
  const fk=makeKinematics(T,root), eye=fk.register(bones.rightEye);
  const ray=V(), pole=V(), end=V(), joint=V(), inverse=Q(), nextQ=Q();
  const frame=new T.Matrix4(), bx=V(),by=V(),bz=V(),dorsal=V(),fingers=V();
  const orientation=new T.Euler(0,0,0,'YXZ'), nativeFacing=new T.Quaternion(0,1,0,0);
  const rigX=V().set(1,0,0),rigUp=V().set(0,1,0);
  const thighAxis=V(),shinAxis=V(),hingeAxis=V(),sittingFoot=Q(),standingFoot=Q(),neutralToe=V().set(0,0,-1),ankleBend=Q(),flatAnkle=Q();
  function jointFrame(direction,hinge,out){
    by.copy(direction).normalize().negate();bx.copy(hinge).addScaledVector(by,-hinge.dot(by)).normalize();
    bz.crossVectors(bx,by).normalize();return out.setFromRotationMatrix(frame.makeBasis(bx,by,bz));
  }
  function chain(a,b,c){
    return {a:fk.register(a),b:fk.register(b),c:fk.register(c),l1:b.position.length(),l2:c.position.length(),
      first:b.position.clone().normalize(),second:c.position.clone().normalize(),
      restUpper:jointFrame(b.position,rigX,Q()).invert(),restLower:jointFrame(c.position,rigX,Q()).invert()};
  }
  function aim(e,axis,target) {
    fk.read(e);ray.subVectors(target,e.p).applyQuaternion(inverse.copy(e.parent.q).invert()).normalize();
    e.node.quaternion.setFromUnitVectors(axis,ray); e.generation=-1;
  }
  function solve(limb,target,hint,knee=false) {
    const {a,b,l1,l2}=limb;
    const start=fk.read(a).p;
    ray.subVectors(target,start);const actual=ray.length();ray.multiplyScalar(1/Math.max(.00001,actual));
    const d=Math.max(Math.abs(l1-l2)+.00001,Math.min(l1+l2-.00001,actual));
    const along=(l1*l1-l2*l2+d*d)/(2*d);
    pole.subVectors(hint,start).addScaledVector(ray,-pole.dot(ray)).normalize();
    joint.copy(start).addScaledVector(ray,along).addScaledVector(pole,Math.sqrt(Math.max(0,l1*l1-along*along)));
    end.copy(start).addScaledVector(ray,d);
    if(knee){
      // The femur and tibia share a hinge plane. A shortest-arc swing alone can twist a
      // crossed shin by almost half a turn while its knee and ankle still land on target.
      thighAxis.subVectors(joint,start);shinAxis.subVectors(end,joint);
      hingeAxis.crossVectors(thighAxis,shinAxis).normalize().negate();
      orient(a,jointFrame(thighAxis,hingeAxis,nextQ).multiply(limb.restUpper));
      orient(b,jointFrame(shinAxis,hingeAxis,nextQ).multiply(limb.restLower));
    }else{
      aim(a,limb.first,joint);
      // The sampled FK forearm was cached before this shoulder changed. Refresh
      // its pivot before aiming the forearm at the grip or the grasp lags a frame.
      b.generation=-1;aim(b,limb.second,end);limb.c.generation=-1;
    }
  }
  function orient(e,q) {
    e.node.quaternion.copy(fk.read(e.parent).q).invert().multiply(q);
    e.generation=-1;
  }
  function wristFrame(sign,out) {
    bx.copy(fingers).normalize().multiplyScalar(sign);
    bz.crossVectors(bx,dorsal).normalize();by.crossVectors(bz,bx).normalize();
    return out.setFromRotationMatrix(frame.makeBasis(bx,by,bz));
  }
  function frameFor(side,hand,out) {
    fingers.copy(hand.direction).applyQuaternion(cameraQuat);
    dorsal.copy(hand.dorsal).applyQuaternion(cameraQuat);
    return wristFrame(-side,out);
  }
  const limbs=['right','left'].map((name,i)=>{
    const key=s=>bones[name+s];
    return {side:i===0?-1:1,bootFlex:avatar.scene.getObjectByName('Draven_'+(i===0?'R':'L')+'_BootFlex'),
      coatFlex:avatar.scene.getObjectByName('Draven_'+(i===0?'R':'L')+'_CoatEase'),leg:chain(key('UpperLeg'),key('LowerLeg'),key('Foot')),arm:chain(key('UpperArm'),key('LowerArm'),key('Hand')),
      digits:['Thumb','Index','Middle','Ring','Little'].map(f=>['Proximal','Intermediate','Distal'].map(k=>key(f+k)).filter(Boolean)),
      walk:new Float32Array(14),run:new Float32Array(14),pose:new Float32Array(14),clipKnee:V(),clipAnkle:V(),clipElbow:V(),clipWrist:V()};
  });
  const compressCuff=fitCameraCuff(T,avatar.scene,[bones.rightLowerArm,bones.leftLowerArm],prop.rig);
  const handFrames=[...cameraHands,carryHand].map(pose=>({
    wrist:V().fromArray(pose.wrist), direction:V().fromArray(pose.fingers), dorsal:V().fromArray(pose.dorsal)
  }));
  const looseWrist=Q(), heldWrist=Q(), forearmAxis=V(), sleeveNormal=V(), wristNormal=V(), twist=Q();
  const strapContacts=limbs.map(({leg,arm})=>({hip:leg.a.p,knee:leg.b.p,ankle:leg.c.p,rotation:leg.c.q,elbow:arm.b.p,wrist:arm.c.p}));
  const foldedSole=SOLE_PROFILE.map(point=>V().fromArray(point));
  // Proportions after the artist's paint-over: a smaller head and low, lighter shoes.
  bones.head.scale.setScalar(.905);

  const groups=avatar.parser.json.extensions.VRM.blendShapeMaster.blendShapeGroups;
  const blinkId=groups.find(x=>x.presetName==='blink')?.binds[0]?.index;
  const smileId=groups.find(x=>x.presetName==='joy')?.binds[0]?.index;
  const baseHip=bones.hips.position.clone(),target=V(),hint=V(),temp=V(),carry=V(),grip=V(),support=V(),eyeLocal=V();
  const carryingGrip=V(),carryRotation=Q(),photoRotation=Q(),desiredWrist=Q(),elbowGoal=V(),longAxis=V();
  const ground=V().set(-.356,.009,.317),eyeCup=V().set(0,.098,-.102);
  const cameraQuat=Q(),aimQuat=Q(),framingTurn=Q(),framingOffset=V();
  const steps=createFootsteps(T,root,standing);
  const capturedBody=new Float32Array(9),capturedRay=V(),bendDirection=V();
  let hipLift=0,previousDistance=0,phase=0,aimWeight=0,lastTime=0,lastHeading=root.rotation.y,lastSpeed=0,acceleration=0,legCompression=0,turnMemory=0,gait=0,runWeight=0,runningHold=0;

  /* Sitting on the grass and getting up are an animator's clips (sit-clips.js),
   * played joint for joint. Only the pelvis height is seated on the ground, and
   * the right arm reaches for the camera. The last moments ease into the stance
   * the walking controller starts from. */
  const captureKeys=['hips','spine','chest','upperChest','neck','head','leftShoulder','leftUpperArm','leftLowerArm','leftHand',
    'rightShoulder','rightUpperArm','rightLowerArm','rightHand','leftUpperLeg','leftLowerLeg','leftFoot','rightUpperLeg','rightLowerLeg','rightFoot'].filter(k=>bones[k]);
  const captureBones=captureKeys.map(k=>bones[k]);
  const standQ=captureKeys.map(()=>Q()),footWorld=Q(),kneeNow=V(),restCamera=Q(),carryCamera=Q(),anchor=V();
  const KNEE_FOLD=-.35,TOE_REST=-.55;
  const SEAT=.060; // the capture's floor reference lies at the toe joints, below this avatar's pelvis marker
  // The jacket's skirt is a damped pendulum in the avatar's bind space (-Z ahead).
  const hem=avatar.scene.userData.clothSway,hemGoal=V(),hemVelocity=V();
  function swingHem(dt,speed,push,turnRate,stride,stridePhase){
    const beat=Math.sin(stridePhase*Math.PI*2);
    hemGoal.set(.013*turnRate*stride+.009*stride*beat,-.005*stride*Math.abs(beat),.011*Math.min(speed,3.2)+.034*push);
    const steps=Math.max(1,Math.ceil(dt*90)),h=dt/steps;
    for(let i=0;i<steps;i++){
      hemVelocity.x+=((hemGoal.x-hem.x)*85-hemVelocity.x*8.5)*h;
      hemVelocity.y+=((hemGoal.y-hem.y)*110-hemVelocity.y*10)*h;
      hemVelocity.z+=((hemGoal.z-hem.z)*85-hemVelocity.z*8.5)*h;
      hem.addScaledVector(hemVelocity,h);
    }
  }
  function dressLeg(i,limb,footRotation){
    limb.bootFlex.quaternion.identity().slerp(limb.leg.c.node.quaternion,.5);
    const thigh=fk.read(limb.leg.a).p,knee=fk.read(limb.leg.b).p;
    const forwardFlex=smooth(.040,.29,knee.z-thigh.z);
    const kneeHeight=smooth(-.34,.02,knee.y-thigh.y);
    const sideways=smooth(.10,.32,Math.abs(knee.x-thigh.x))*smooth(-.18,.012,knee.y-thigh.y);
    const clothLift=Math.max(forwardFlex*(.25+.75*kneeHeight),sideways);
    const legParent=fk.read(limb.leg.a.parent).q;
    temp.subVectors(knee,thigh).applyQuaternion(inverse.copy(legParent).invert()).normalize();
    ankleBend.setFromUnitVectors(bendDirection.copy(limb.leg.first).normalize(),temp);
    limb.coatFlex.quaternion.identity().slerp(ankleBend,.88);
    for(const shape of avatar.scene.userData.seatedHems)shape[i===0?2:1]=clothLift;
    const ankle=fk.read(limb.leg.c).p,contactPoint=soleContacts[i];
    let bottom=Infinity;
    for(const point of foldedSole)bottom=Math.min(bottom,temp.copy(point).applyQuaternion(footRotation).y);
    let wsum=0;contactPoint.set(0,0,0);
    for(const point of foldedSole){
      temp.copy(point).applyQuaternion(footRotation);
      const w=Math.max(0,1-(temp.y-bottom)/.011);
      wsum+=w;contactPoint.addScaledVector(temp,w);
    }
    contactPoint.multiplyScalar(1/Math.max(.001,wsum));contactPoint.y=bottom;contactPoint.add(ankle);
  }
  function shareForearmTwist(limb,wristRotation){
    const elbow=fk.read(limb.arm.b).p, wrist=fk.read(limb.arm.c).p;
    forearmAxis.subVectors(wrist,elbow).normalize();
    sleeveNormal.set(0,1,0).applyQuaternion(fk.read(limb.arm.b).q);
    wristNormal.set(0,1,0).applyQuaternion(wristRotation);
    sleeveNormal.addScaledVector(forearmAxis,-sleeveNormal.dot(forearmAxis));
    wristNormal.addScaledVector(forearmAxis,-wristNormal.dot(forearmAxis));
    if(sleeveNormal.lengthSq()>.015 && wristNormal.lengthSq()>.015){
      sleeveNormal.normalize();wristNormal.normalize();
      const roll=Math.atan2(temp.crossVectors(sleeveNormal,wristNormal).dot(forearmAxis),sleeveNormal.dot(wristNormal));
      const share=roll*.76*(1-smooth(2.50,Math.PI,Math.abs(roll)));
      twist.setFromAxisAngle(forearmAxis,share).multiply(fk.read(limb.arm.b).q);
      orient(limb.arm.b,twist);
    }
    orient(limb.arm.c,wristRotation);fk.read(limb.arm.c);
  }
  const groundRest=Q().setFromEuler(new T.Euler(0,-.71,0,'YXZ')),wristGoal=V(),handNow=Q(),seatHip=V(),standHip=V();
  const clipHip=V(),idleHip=V(),endHip=V();
  function prepareClip(clip){
    if(!clip)return null;
    const keys=Object.keys(clip.tracks).filter(k=>bones[k]);
    const h=clip.hips,n=clip.frames,last=(n-1)*3;
    return {clip,keys,targets:keys.map(k=>bones[k]),held:keys.map(()=>Q()),end:V().set(h[last],h[last+1],h[last+2])};
  }
  const seatedLoop=prepareClip(sitClips.sitIdle),risingClip=prepareClip(sitClips.standUp),standingLoop=prepareClip(sitClips.standIdle);
  const RISE_SECONDS=2.65,seatDepth=sitClips.sitIdle.hips[1];
  const sampleQ=Q(),toeKeys=['leftToes','rightToes'].filter(k=>bones[k]);
  // Sets the clip's joint rotations, blended over what is already on the bones by w.
  function playClip(c,time,w,out){
    const {clip}=c,f=clip.loop?((time*clip.fps)%(clip.frames-1)+clip.frames-1)%(clip.frames-1):Math.max(0,Math.min(clip.frames-1.0001,time*clip.fps));
    const i=Math.floor(f),a=f-i,j=Math.min(clip.frames-1,i+1);
    for(let k=0;k<c.keys.length;k++){
      const track=clip.tracks[c.keys[k]];
      sampleQ.fromArray(track,i*4);
      if(a>0){c.held[k].fromArray(track,j*4);sampleQ.slerp(c.held[k],a);}
      if(w>=1)c.targets[k].quaternion.copy(sampleQ);else c.targets[k].quaternion.slerp(sampleQ,w);
    }
    const h=clip.hips;
    return out.set(blend(h[i*3],h[j*3],a),blend(h[i*3+1],h[j*3+1],a),blend(h[i*3+2],h[j*3+2],a));
  }
  // Root-space clip pelvis (relative to the clip's own end) to the avatar's pelvis position.
  function hipFromClip(c,hip,out){
    return out.set(standHip.x-(hip.x-c.end.x),hip.y,standHip.z-(hip.z-c.end.z));
  }
  function lowest(limb){
    const ankle=fk.read(limb.leg.c);let low=Infinity;
    for(const point of foldedSole)low=Math.min(low,temp.copy(point).applyQuaternion(ankle.q).y+ankle.p.y);
    return low;
  }
  function poseRise(p,t,dt,mode){
    const u=saturate(p/.255);
    avatar.scene.userData.drape(.255);
    // Seated idle loops in real time; the stand-up runs on the rise timeline.
    // The clip plays at the animator's pace; the stand idle carries the last beat into the walk stance.
    const clipTime=u*RISE_SECONDS,D=risingClip.clip.duration,into=1,settle=smooth(D/RISE_SECONDS,1,u);
    for(const key of toeKeys)bones[key].quaternion.identity();
    playClip(seatedLoop,t,1,idleHip);hipFromClip(seatedLoop,idleHip,idleHip);
    if(u>0){
      if(clipTime<D||!standingLoop){playClip(risingClip,Math.min(clipTime,D),into,clipHip);hipFromClip(risingClip,clipHip,clipHip);}
      else{playClip(standingLoop,clipTime-D,1,clipHip);hipFromClip(standingLoop,clipHip,clipHip);}
      carry.copy(clipHip);
    }else carry.copy(idleHip);
    for(let k=0;k<captureKeys.length;k++)if(settle>0)captureBones[k].quaternion.slerp(standQ[k],settle);
    carry.lerp(standHip,settle);
    bones.hips.position.copy(carry);
    fk.begin();
    // Rest the lowest of the soles, knees and seat on the ground.
    let floor=0;
    if(mode.groundHeight){
      root.updateWorldMatrix(true,false);
      temp.set(baseHip.x-carry.x,0,baseHip.z-carry.z).applyMatrix4(root.matrixWorld);
      floor=mode.groundHeight(temp.x,temp.z)-root.matrixWorld.elements[13];
    }
    // The clips were seated on level ground for the source leg length. With the legs rebound
    // shorter, rest whichever is lower: the seat (the clip's seated pelvis height) or a sole.
    const low=Math.min(lowest(limbs[0]),lowest(limbs[1]),bones.hips.position.y-seatDepth);
    bones.hips.position.y+=(floor-low-.095*(1-smooth(0,.38,u)))*(1-settle);
    const up=saturate((bones.hips.position.y-.12)/.78);
    for(const shape of avatar.scene.userData.seatedHems)shape[0]=1-smooth(.25,.9,up);
    const hipX=-bones.hips.position.x+baseHip.x,hipY=bones.hips.position.y,hipZ=-bones.hips.position.z+baseHip.z;
    fk.begin();
    for(let i=0;i<2;i++)dressLeg(i,limbs[i],fk.read(limbs[i].leg.c).q);
    const blinkTime=(t+1.26)%4.75;
    for(const f of faces){
      // Eyes closed while he sits; they open as he leans to get up.
      const resting=.97*(1-smooth(.03,.14,u));
      if(blinkId!==undefined) f[blinkId]=Math.max(resting,blinkTime<.17?Math.sin(Math.PI*blinkTime/.17)**2*.96:0);
      if(smileId!==undefined) f[smileId]=.024;
    }
    // The camera waits on the grass by the right hand. As he leans to get up the
    // hand closes on the grip, then carries it to the side for the walk.
    const arm=limbs[0].arm,shoulder=fk.read(arm.a).p;
    const reachW=smooth(.02,.13,u)*(1-settle),held=smooth(.12,.17,u),lower=smooth(.20,.86,u);
    carryCamera.setFromEuler(orientation.set(.031,-1.647,.295,'YXZ'));
    cameraQuat.copy(groundRest).slerp(carryCamera,lower);
    anchor.set(baseHip.x-seatHip.x-.300,floor+.009,baseHip.z-seatHip.z+.330);
    wristGoal.copy(handFrames[2].wrist).applyQuaternion(groundRest).add(anchor);
    // Once held, the wrist follows the animator's own hand path towards the carry position.
    const clipWrist=fk.read(arm.c).p;
    carry.copy(shoulder).add(temp.set(-.143,-.433,.060));
    target.copy(clipWrist).lerp(wristGoal,reachW);
    if(held>0){
      temp.copy(wristGoal).lerp(clipWrist,smooth(.20,.55,u)).lerp(carry,lower);
      target.lerp(temp,held);
    }
    target.y+=.070*Math.sin(Math.PI*reachW)*(1-held);
    temp.subVectors(target,shoulder);const span=arm.l1+arm.l2-.004;
    if(temp.length()>span)target.copy(shoulder).addScaledVector(temp,span/temp.length());
    const grip=Math.max(reachW,held);
    if(grip>.001){
      hint.copy(fk.read(arm.b).p);
      solve(arm,target,hint);
    }
    prop.rig.position.copy(fk.read(arm.c).p).sub(temp.copy(handFrames[2].wrist).applyQuaternion(cameraQuat));
    prop.rig.position.lerpVectors(anchor,prop.rig.position,held);
    prop.rig.position.y=Math.max(prop.rig.position.y,floor+.009);
    prop.rig.quaternion.copy(cameraQuat);prop.shutter.position.y=.1015;
    handNow.copy(fk.read(arm.c).q);
    frameFor(-1,handFrames[2],desiredWrist);
    handNow.slerp(desiredWrist,grip);
    shareForearmTwist(limbs[0],handNow);
    articulateFingers(limbs[0],0,reachW,held,0,0,0);
    articulateFingers(limbs[1],1,0,0,0,0,1);
    for(const limb of limbs){fk.read(limb.arm.b);fk.read(limb.arm.c);fk.read(limb.leg.a);fk.read(limb.leg.b);fk.read(limb.leg.c);}
    avatar.scene.userData.sleeveFolds.restore();
    compressCuff();
    prop.strap(lower,t,dt,mode,root,hipX,hipY,hipZ,0,strapContacts);
    swingHem(dt,0,0,0,0,0);
    steps.reset();
    previousDistance=0;phase=0;aimWeight=0;gait=0;runWeight=0;runningHold=0;legCompression=0;lastSpeed=0;acceleration=0;turnMemory=0;
    lastHeading=root.rotation.y;resting=true;
  }
  let standReady=false,resting=true;
  const FIRST_STEP=.241;
  function pose(p=0,t=0,distance=0,totalDistance=19.6,mode={}) {
    const manual=!!mode.manual;
    avatar.scene.userData.drape(.255);
    const dt=Math.max(.001,Math.min(.1,mode.dt || t-lastTime || 1/60)); lastTime=t;
    if(!manual && standReady){poseRise(p,t,dt,mode);return;}
    const shot=manual?standing:sampleRise(p,rising);
    const rise=saturate((shot[2]-.155)/(.997-.155));
    const reach=manual?0:smooth(.003,.062,p)*(1-smooth(.085,.18,p));
    const grab=manual?1:smooth(.061,.079,p),lift=manual?1:smooth(.083,.167,p);
    const press=shot[10];
    const d=manual?Math.max(0,mode.distance??distance):Math.min(totalDistance,distance);
    const delta=d-previousDistance;previousDistance=d;
    const speed=manual?(mode.speed||0):Math.max(0,delta/dt);
    const speedChange=(speed-lastSpeed)/dt;lastSpeed=speed;
    const push=Math.max(-1,Math.min(1,speedChange/5));
    acceleration=mode.instant?0:blend(acceleration,push,1-Math.exp(-8*dt));
    const travel=manual?Math.pow(smooth(.02,.82,speed),.72):smooth(.247,.31,p)*(1-smooth(.89,.973,p));
    const yawDelta=root.rotation.y-lastHeading;lastHeading=root.rotation.y;
    const spin=mode.instant?0:Math.max(Math.abs(mode.turnRate||0),Math.abs(Math.atan2(Math.sin(yawDelta),Math.cos(yawDelta)))/dt);
    const pivot=manual?Math.min(1.18,spin*.23)*(1-runWeight*.30):0;
    const targetRun=manual?smooth(1.95,2.72,speed):0;
    const targetAim=saturate(mode.aim||0);
    const moveToEye=(targetAim-aimWeight)*(1-Math.exp(-dt*(targetAim>aimWeight?10:12)));
    aimWeight=mode.instant?targetAim:aimWeight+Math.max(-1.10*dt,Math.min(1.20*dt,moveToEye));
    gait=mode.instant?travel:blend(gait,travel,1-Math.exp(-dt*(travel>gait?14:9)));
    runWeight=mode.instant?targetRun:blend(runWeight,targetRun,1-Math.exp(-dt*9));
    const stride=blend(blend(.29,1.44,smooth(0,1.65,speed)),2.14,runWeight);
    turnMemory=mode.instant?0:Math.max(Math.min(1,spin*.32),turnMemory*Math.exp(-dt*3));
    const cadence=blend(1,steps.cadenceCorrection(),turnMemory);
    if(mode.instant) phase=d/stride;
    else if(delta<-.05 || delta>1.2 || p===0) phase=0;
    else if(resting && speed>.05 && steps.feet[0].step==='idle' && steps.feet[1].step==='idle'){
      // Leaving a stand, the right boot is under the hip in mid-support and the
      // left takes a short first step. Any other phase asks a planted foot to
      // span a stride it never took.
      phase=FIRST_STEP;resting=false;
    }
    else phase=(phase+Math.max(0,delta)/stride*cadence+pivot*dt*1.65)%2;
    if(speed<.03 && gait<.05 && pivot<.05)resting=true;else if(speed>.05)resting=false;
    for(let i=0;i<2;i++){
      const leg=limbs[i],u=phase+i*.5;
      sampleGait(WALK,u,leg.walk);sampleGait(RUN,u,leg.run);
      for(let c=0;c<14;c++) leg.pose[c]=blend(leg.walk[c],leg.run[c],runWeight);
    }
    const body=limbs[0].pose, idle=Math.sin(t*1.65),turn=Math.max(-1,Math.min(1,(mode.turnRate||0)*.22));
    sampleWalkingBody(phase,capturedBody);
    if(manual)steps.update(mode,dt,phase,stride/cadence,pivot,gait,runWeight,capturedBody);
    else steps.reset();
    // Transfer weight onto the stance leg. Walking crests at single support;
    // running compresses at midstance and crests in the following flight.
    const hipSway=blend(capturedBody[0],-.014*Math.sin(phase*Math.PI*2),runWeight);
    const walkHeight=-.025+capturedBody[1];
    const runHeight=-.050-.036*Math.cos((phase-.145)*Math.PI*4);
    // Pivoting, the pelvis sits over the planted inside foot and the torso leads the turn.
    const pivotLean=manual?steps.pivotLean:0;
    const hipX=shot[1]-reach*.030+gait*hipSway+.030*pivotLean;
    let hipY=shot[2]-.002*reach+gait*blend(walkHeight,runHeight,runWeight);
    const hipZ=shot[3]+reach*.032+gait*(capturedBody[2]*(1-runWeight)-.012);
    bones.hips.position.set(baseHip.x-hipX,hipY,baseHip.z-hipZ);
    bones.hips.rotation.set(-.008-.47*press-.035*runWeight*gait,-body[12]*gait*.75,-.04*reach+body[10]*gait*1.65);
    bones.spine.rotation.set(-.018-.348*reach-.93*press-body[13]*.55*gait+.006*idle,-.023*body[12]*gait+.10*pivotLean,-.17*reach+.034*turn*gait-.025*pivotLean);
    bones.chest.rotation.set(-.008-.216*reach-.35*press-body[13]*.26*gait,-.075*reach+body[12]*gait*.94,-.12*reach);
    if(bones.upperChest) bones.upperChest.rotation.set(-.15*aimWeight,-.065*reach-.22*aimWeight,0);
    bones.neck.rotation.set(.055+.24*reach-.17*aimWeight,.12*reach,.055*reach);
    bones.head.rotation.set(.045+.24*reach+.18*aimWeight+.006*idle,-.018+.17*reach+.032*aimWeight,.018+.045*reach+.085*aimWeight);
    bones.leftShoulder.rotation.set(0,-.34*reach,.42*reach);
    bones.rightShoulder.rotation.set(0,.12*reach,-.08*reach);
    for(const shape of avatar.scene.userData.seatedHems)shape[0]=1-rise;
    // Read the actual, independently captured left and right trajectories before adding
    // camera, reach and pressure constraints. Never mirror a leg or double a walking clip.
    retarget(phase,runWeight,gait);
    if(manual){
      // Moving the chest ahead of the supporting ankle gives the camera operator a
      // coherent push-off. The neck counter-rotates to keep his gaze on the route.
      const lean=(.063+.018*runWeight+.070*acceleration)*gait;
      bones.hips.rotateX(-lean*.74);bones.spine.rotateX(-lean*.46);
      bones.neck.rotateX(lean*.34);bones.head.rotateX(lean*.17);
    }
    fk.begin();
    const strideAngle=phase*Math.PI*2;
    if(manual && gait>.001 && runWeight<.995){
      // Retarget the captured joint span to the boot and the actual leg lengths.
      // Pressure at each heel transfer determines which leg can lift the pelvis.
      let weight=0,offset=0;
      for(let i=0;i<2;i++){
        const leg=limbs[i].leg,hip=fk.read(leg.a).p,step=steps.feet[i],foot=step.local;
        const rawFlex=capturedBody[i?8:5];
        const flex=step.step==='support'?Math.max(.10,rawFlex*.70-.075):rawFlex;
        const spanSq=leg.l1**2+leg.l2**2+2*leg.l1*leg.l2*Math.cos(flex);
        const height=Math.sqrt(Math.max(.03,spanSq-(hip.x-foot.x)**2-(hip.z-foot.z)**2));
        const load=step.step==='support'?smooth(0,.115,step.phase)*(1-smooth(.45,.60,step.phase)):0;
        offset+=(foot.y+height-hip.y)*load;weight+=load;
        if(step.step==='swing'){
          const contact=foot.y-step.clearance;
          // Lift with the captured knee flexion, then let the boot come down over the
          // second half of the swing so the heel meets the ground instead of dropping onto it.
          const shape=smooth(0,.14,step.swing)*(1-smooth(.48,.90,step.swing));
          foot.y=blend(foot.y,Math.max(contact+.010,Math.min(contact+.105,hip.y-height)),shape*(1-runWeight)*gait);
        }
      }
      // The load switches at every heel strike. Ease the pelvis between the two
      // supports instead of letting it jump with the weights; the knees follow it.
      const lift=weight>.0001?Math.max(-.020,Math.min(.026,offset/weight))*gait*(1-runWeight):0;
      hipLift=mode.instant?lift:hipLift+(lift-hipLift)*(1-Math.exp(-dt*11));
      hipY+=hipLift;bones.hips.position.y=hipY;fk.begin();
    }else hipLift=0;
    if(manual){
      // A planted ankle is a hard constraint. Allow the pelvis to yield even on a
      // turn or a slope where a recorded flat-ground hip track overextends a leg.
      let compression=0;
      for(let i=0;i<limbs.length;i++){
        const leg=limbs[i].leg,hip=fk.read(leg.a).p,step=steps.feet[i],foot=step.local;
        if(step.step==='swing'){
          // On a corner an unloading boot follows the new direction under its hip.
          const horizontal=Math.hypot(foot.x-hip.x,foot.z-hip.z);
          const limit=blend(.51,.59,runWeight);
          if(horizontal>limit){
            const follow=smooth(0,.032,step.clearance)*(1-limit/horizontal);
            foot.x+=follow*(hip.x-foot.x);foot.z+=follow*(hip.z-foot.z);
          }
        }
        const dx=foot.x-hip.x,dz=foot.z-hip.z;
        const reach=leg.l1+leg.l2-.0015;
        const vertical=Math.sqrt(Math.max(.01,reach*reach-dx*dx-dz*dz));
        compression=Math.max(compression,hip.y-foot.y-vertical);
      }
      // The supporting knee releases the extra compression over the next step.
      // This also prevents an upward snap on the first airborne frame of a turn.
      // A walker never drops into a lunge to keep a sole planted: past a few
      // centimetres the trailing heel peels off instead.
      compression=Math.min(compression,.055);
      // Rising out of a compression is eased as well as rate limited.
      // Settle into a compression over a few frames: a heel meeting the ground a little
      // early reads as a soft landing, a pelvis dropping 3 cm in one frame does not.
      const settleTo=mode.instant?compression:Math.max(compression,legCompression-dt*.57,legCompression*Math.exp(-dt*9));
      legCompression=mode.instant||settleTo<=legCompression?settleTo:legCompression+(settleTo-legCompression)*(1-Math.exp(-dt*30));
      if(legCompression>0){hipY-=legCompression;bones.hips.position.y=hipY;fk.begin();}
    }else legCompression=0;
    if(gait>.0001)for(const limb of limbs) {
      limb.clipKnee.copy(fk.read(limb.leg.b).p);
      limb.clipAnkle.copy(fk.read(limb.leg.c).p);
      limb.clipElbow.copy(fk.read(limb.arm.b).p);
      limb.clipWrist.copy(fk.read(limb.arm.c).p);
    }
    const blinkTime=(t+1.26)%4.75;
    for(const f of faces){
      if(blinkId!==undefined) f[blinkId]=Math.max(manual?0:1-smooth(.003,.049,p),(manual||p>.17)&&blinkTime<.17?Math.sin(Math.PI*blinkTime/.17)**2*.96:0);
      if(smileId!==undefined) f[smileId]=.024*(1-reach);
    }
    // Camera anchors are in the measured DSLR's own coordinate system. The rig is solved
    // first, then the eye, both wrists and the optical axis share its rigid transform.
    eyeLocal.copy(fk.read(eye).p);
    // VRoid eye bones are set inside the eyeball. Advance to the eyepiece contact plane.
    eyeLocal.add(temp.set(0,.002,-.027).applyQuaternion(fk.read(eye).q));
    const runSupport=smooth(.12,.87,gait*runWeight);
    // Both hands must finish transferring the load even if the operator
    // releases the movement key in the middle of a running stride.
    runningHold=mode.instant?runSupport:Math.max(runningHold-dt*1.05,Math.min(runSupport,runningHold+dt*1.35));
    // Running uses the same approach, support and regrip as raising the camera.
    // Stop at the chest, with enough space for the moving front of the jacket.
    const handling=Math.max(aimWeight,.79*runningHold);
    const twoHands=smooth(.060,.52,handling);
    const cradle=smooth(0,.56,handling);
    const tipUp=smooth(.08,.39,handling)*(1-smooth(.45,.79,handling));
    const frameLift=Math.max(smooth(.44,1,aimWeight),.32*smooth(.44,1,handling));
    const regrip=smooth(.47,.78,handling);
    const shutter=saturate(mode.shutter||0)*frameLift;
    prop.shutter.position.y=.1015-.0016*shutter;
    const shoulder=fk.read(limbs[0].arm.a).p;
    const carrySwing=gait*(1-runWeight)*Math.cos(strideAngle-.31);
    const atSide=manual?1:smooth(.207,.248,p);
    const pitch=blend(.42+.070*carrySwing,.031,atSide);
    const yaw=blend(-1.19,-1.647,atSide),bank=blend(-.035,.295,atSide);
    cameraQuat.setFromEuler(orientation.set(pitch,yaw,bank,'YXZ'));
    // The shoulder carries the load. The wrist hangs above the grip, beside
    // the side seam, with a small fore/aft excursion of the weighted arm.
    carry.copy(shoulder).add(temp.set(blend(-.090,-.143,atSide),
      blend(-.396+.006*gait+.004*carrySwing*carrySwing,-.433+.008*gait,atSide),
      blend(.130-.046*carrySwing,.060-.040*carrySwing,atSide)));
    carry.sub(temp.copy(handFrames[2].wrist).applyQuaternion(cameraQuat));
    // Leave the inward-facing side of the camera clear of the thigh even
    // during compression and when the seated character first lifts the grip.
    carry.z=blend(Math.max(carry.z,hipZ+.277-.012*carrySwing),carry.z,atSide);
    carry.lerp(temp.set(hipX-.012,hipY+.206+.003*idle,Math.max(hipZ+.190,shoulder.z+.122)),cradle);
    const carryArc=Math.sin(Math.PI*cradle);
    carry.z+=.014*carryArc;carry.x-=.012*carryArc;carry.y+=.038*carryArc;
    prop.rig.position.copy(ground).lerp(carry,lift);
    prop.rig.position.y+=.061*Math.sin(Math.PI*lift);
    prop.rig.position.z+=.055*Math.sin(Math.PI*lift);
    cameraQuat.setFromEuler(orientation.set(blend(0,blend(pitch,.08,cradle),lift)-.68*tipUp,
      blend(-.71,blend(yaw,.03,cradle),lift),blend(0,blend(bank,-.025,cradle),lift),'YXZ'));
    aimQuat.setFromEuler(orientation.set(mode.aimPitch||0,mode.aimYaw||0,0,'YXZ'));
    cameraQuat.slerp(aimQuat,frameLift);
    frameCamera(handling,framingOffset,framingTurn,orientation);
    prop.rig.quaternion.copy(cameraQuat.premultiply(framingTurn));
    temp.copy(eyeCup).applyQuaternion(aimQuat);
    eyeLocal.sub(temp); prop.rig.position.lerp(eyeLocal,frameLift);
    // Move the lens out from the hip on the way to the eye. A straight line
    // between those positions would take the body of the DSLR through the jacket.
    const raiseArc=Math.sin(Math.PI*frameLift)*.25;
    prop.rig.position.z+=.235*raiseArc;
    prop.rig.position.x-=.075*raiseArc;
    framingOffset.z+=.056*tipUp+.072*runningHold*(1-aimWeight);
    prop.rig.position.add(framingOffset);
    carryToShutter(regrip,carryingGrip);
    grip.copy(carryingGrip).applyQuaternion(cameraQuat).add(prop.rig.position);
    if(lift>0){
      // Keep a closed grip rigid even at the furthest point of the lifting arc.
      const arm=limbs[0].arm,span=arm.l1+arm.l2-.002;
      temp.subVectors(grip,shoulder);const length=temp.length();
      if(length>span){
        temp.multiplyScalar((span/length-1)*smooth(0,.08,lift));
        prop.rig.position.add(temp);grip.add(temp);
      }
    }
    // Approach from outside the right grip so the open fingertips clear its front edge.
    if(!manual){
      const wrap=Math.sin(Math.PI*grab);
      grip.add(temp.set(-.024*(1-grab)-.019*wrap,.060*(1-grab)+.034*wrap,.014*(1-grab)+.008*wrap).applyQuaternion(cameraQuat));
    }
    support.copy(handFrames[1].wrist).applyQuaternion(cameraQuat).add(prop.rig.position);
    if(twoHands<1)support.add(temp.set(.032,-.016,.008).applyQuaternion(cameraQuat).multiplyScalar(1-twoHands));
    for(let i=0;i<2;i++) {
      const limb=limbs[i],side=limb.side;
      const open=manual?1:smooth(i===1?.098:.108,i===1?.140:.169,p);
      const ankleChannel=i===0?4:7;
      const step=steps.feet[i];
      let floor=0,slopeX=0,slopeZ=0;
      if(manual){
        target.copy(step.local);
        standingFoot.setFromEuler(orientation.set(step.pitch,step.ankleYaw,step.bank,'YXZ')).multiply(nativeFacing);
      }else{
        target.set(shot[ankleChannel],shot[ankleChannel+1],shot[ankleChannel+2]);
        standingFoot.setFromEuler(orientation.set(i===0?shot[11]*1.01:0,side*.048,0,'YXZ')).multiply(nativeFacing);
        if(mode.groundHeight){
          root.updateWorldMatrix(true,false);temp.copy(target).applyMatrix4(root.matrixWorld);
          const mat=root.matrixWorld.elements,x=temp.x,z=temp.z,groundAt=mode.groundHeight;
          floor=groundAt(x,z)-mat[13];
          slopeX=(groundAt(x+.055*mat[0],z+.055*mat[2])-groundAt(x-.055*mat[0],z-.055*mat[2]))/.11;
          slopeZ=(groundAt(x+.055*mat[8],z+.055*mat[10])-groundAt(x-.055*mat[8],z-.055*mat[10]))/.11;
          target.y+=floor;
        }
      }
      hint.set(side*blend(i===0?.33754:.4023,.144,open),
        blend(i===0?.17212:.1640,hipY-.32,open),blend(i===0?.41683:.2212,.56,open));
      const pivotHip=fk.read(limb.leg.a).p;
      if(manual){
        // The captured tibia supplies the bend plane. Near full extension its
        // projection becomes noisy, so retain the shoe's direction of travel.
        capturedRay.subVectors(limb.clipAnkle,pivotHip).normalize();
        bendDirection.subVectors(limb.clipKnee,pivotHip);
        bendDirection.addScaledVector(capturedRay,-bendDirection.dot(capturedRay));
        const trust=smooth(.023,.120,bendDirection.length())*gait;
        const bendYaw=Math.atan2(bendDirection.x,bendDirection.z);
        const toeLine=step.ankleYaw*.88,spread=blend(.135,.21,runWeight);
        const goalHeading=toeLine+Math.max(-spread,Math.min(spread,bendYaw-toeLine))*trust;
        // The captured knee direction is noisy near full extension; let the kneecap
        // turn smoothly rather than following every sample.
        if(mode.instant||!Number.isFinite(limb.kneeHeading))limb.kneeHeading=goalHeading;
        else limb.kneeHeading+=Math.atan2(Math.sin(goalHeading-limb.kneeHeading),Math.cos(goalHeading-limb.kneeHeading))*(1-Math.exp(-dt*13));
        const heading=limb.kneeHeading;
        hint.copy(pivotHip).add(temp.set(.55*Math.sin(heading),-.15,.55*Math.cos(heading)));
      }else{
        hint.lerp(kneelPole(p,i,temp),1-smooth(.237,.255,p));
      }
      solve(limb.leg,target,hint,true);

      if(open<.999){
        // Crossed shins carry each boot onto its outside edge. Direct the toe under
        // the opposite leg in the tibia's local space, within a booted ankle's range.
        sittingFoot.copy(fk.read(limb.leg.b).q);
        temp.set(-side*.67,.070,.74).normalize()
          .applyQuaternion(inverse.copy(sittingFoot).invert());
        ankleBend.setFromUnitVectors(neutralToe,temp);
        const angle=2*Math.acos(Math.min(1,Math.abs(ankleBend.w)));
        if(angle>1.27)ankleBend.copy(flatAnkle.identity().slerp(ankleBend,1.27/angle));
        sittingFoot.multiply(ankleBend);
        standingFoot.copy(sittingFoot.slerp(standingFoot,smooth(0,.90,open)));
      }
      if(!manual){
        let bottom=Infinity;
        for(const point of foldedSole){
          temp.copy(point).applyQuaternion(standingFoot);
          bottom=Math.min(bottom,temp.y-slopeX*temp.x-slopeZ*temp.z);
        }
        const unthread=i===1?smooth(.098,.142,p):smooth(.142,.184,p);
        const toeClearance=(i===0?.032:.030)*Math.sin(Math.PI*unthread);
        const liftFromGround=floor+.001+toeClearance-target.y-bottom;
        if(liftFromGround>0){target.y+=liftFromGround;solve(limb.leg,target,hint,true);}
      }
      orient(limb.leg.c,standingFoot);
      limb.bootFlex.quaternion.identity().slerp(limb.leg.c.node.quaternion,.5);
      const thigh=fk.read(limb.leg.a).p,knee=fk.read(limb.leg.b).p;
      const forwardFlex=smooth(.040,.29,knee.z-thigh.z);
      const kneeHeight=smooth(-.34,.02,knee.y-thigh.y);
      const sideways=smooth(.10,.32,Math.abs(knee.x-thigh.x))*smooth(-.18,.012,knee.y-thigh.y);
      const clothLift=Math.max(forwardFlex*(.25+.75*kneeHeight),sideways);
      // A skirt panel follows the swing of the thigh. Twisting it with
      // the patella's hinge frame turns the lining through the outer shell.
      const legParent=fk.read(limb.leg.a.parent).q;
      temp.subVectors(knee,thigh).applyQuaternion(inverse.copy(legParent).invert()).normalize();
      ankleBend.setFromUnitVectors(bendDirection.copy(limb.leg.first).normalize(),temp);
      limb.coatFlex.quaternion.identity().slerp(ankleBend,.88);
      for(const shape of avatar.scene.userData.seatedHems)shape[i===0?2:1]=clothLift;
      // Store the centre of the lowest part of the leather boot's outsole. At a
      // heel strike or toe-off the contact patch moves along the actual sole.
      const ankle=fk.read(limb.leg.c).p,contactPoint=soleContacts[i];
      let bottom=Infinity;
      for(const point of foldedSole)bottom=Math.min(bottom,temp.copy(point).applyQuaternion(standingFoot).y);
      let wsum=0;contactPoint.set(0,0,0);
      for(const point of foldedSole){
        temp.copy(point).applyQuaternion(standingFoot);
        const w=Math.max(0,1-(temp.y-bottom)/.011);
        wsum+=w;contactPoint.addScaledVector(temp,w);
      }
      contactPoint.multiplyScalar(1/Math.max(.001,wsum));contactPoint.y=bottom;contactPoint.add(ankle);
      target.set(knee.x+side*.019,knee.y+.107,knee.z-.055);
      // Both sides use separate half-strides. The gait file stores the arm opposing its sampled leg.
      const armData=limbs[1-i].pose;
      const armRoot=fk.read(limb.arm.a).p;
      temp.set(blend(armRoot.x+side*.035,side*armData[4]+hipX,gait),
        blend(armRoot.y-.462,hipY+armData[5],gait),blend(armRoot.z+.019,hipZ+armData[6],gait));
      target.lerp(temp,rise);
      if(gait>.0001)target.lerp(limb.clipWrist,gait*.91);
      // Keep the recorded free shoulder, wrist and elbow in the same take.
      // The loaded right side is subsequently constrained to the camera.
      if(i===1){
        // The denim hem is wider than the capture subject. Keep the relaxed
        // wrist outside the side seam through the back swing.
        const seam=Math.max(hipX+.222,armRoot.x+.074);
        target.x=blend(target.x,Math.max(target.x,seam),rise);
      }
      if(i===1 && !manual){
        // Stabilise on the upper inside of the lead thigh during the half-kneel.
        // Choose a point close to the hip so the left elbow can remain bent.
        const brace=smooth(.106,.155,p)*(1-smooth(.204,.242,p));
        const lead=limbs[1].leg;
        temp.copy(fk.read(lead.a).p).lerp(fk.read(lead.b).p,.46);
        temp.x+=.032;temp.y+=.112;temp.z-=.012;
        target.lerp(temp,brace);
      }
      const interact=i===0?(manual?1:smooth(.003,.061,p)):twoHands;
      if(i===1 && manual){
        // Bend the elbow beside the coat before rotating the palm up under
        // the lens. A direct interpolation crosses the zipper at thigh height.
        const gather=smooth(0,.42,interact)*(1-smooth(.58,.95,interact));
        target.lerp(temp.set(hipX+.142,hipY+.13,hipZ+.145),gather);
        target.lerp(support,smooth(.30,.995,interact));
      }else target.lerp(i===0?grip:support,interact);
      if(i===0 && !manual){
        target.y+=.075*Math.sin(Math.PI*interact);
      }else if(i===1 && interact>0 && interact<1){
        // Pass under the barrel, clearing its rim before the palm turns up.
        temp.set(.014+(manual?0:.128*(1-smooth(.175,.198,p))),manual?-.092:-.09,manual?.004:.067).applyQuaternion(cameraQuat);
        target.addScaledVector(temp,Math.sin(Math.PI*interact));
        // The index pad passes the projecting rim just before the palm seats.
        const rimClearance=smooth(.74,.95,interact)*(1-smooth(.968,1,interact));
        target.addScaledVector(temp.set(-.002,-.003,.002).applyQuaternion(cameraQuat),rimClearance);
      }
      hint.set(side*blend(.30,armData[7]+.035,gait)+hipX,hipY+blend(.17,armData[8],gait),blend(-.15,armData[9]-.05,gait));
      if(gait>.0001)hint.lerp(limb.clipElbow,gait*.90);

      if(i===0){
        hint.lerp(temp.set(armRoot.x-.025,armRoot.y-.27,armRoot.z-.10),grab*(1-cradle)*(1-aimWeight));
        hint.lerp(temp.set(armRoot.x-.105,armRoot.y-.25,armRoot.z-.065),Math.max(cradle,reach)*(1-aimWeight));
      }
      if(i===1){
        hint.x=blend(hint.x,Math.max(hint.x,hipX+.226),rise);
        if(!manual)hint.lerp(temp.set(armRoot.x+.045,armRoot.y-.22,armRoot.z+.044),1-rise);
        hint.lerp(temp.set(.22+hipX,hipY+.07,.15+.16*reach),twoHands);
      }
      // The elbows stay beside the ribs as the camera comes up; the
      // right elbow points slightly forward rather than behind the shoulder.
      temp.set(i===0?-.36:.20,i===0?-.27:-.29,i===0?-.045:.12)
        .applyQuaternion(cameraQuat).add(prop.rig.position);
      hint.lerp(temp,frameLift);
      if(i===0){
        frameFor(side,handFrames[2],carryRotation);
        frameFor(side,handFrames[0],photoRotation);
        desiredWrist.copy(carryRotation).slerp(photoRotation,regrip);
      }else frameFor(side,handFrames[1],desiredWrist);
      // The elbow lies on a circle around the shoulder-to-wrist axis. Guide
      // it using the direction of the metacarpals as well as its resting pole.
      // Both constraints matter when the hand changes its purchase on the grip.
      longAxis.set(-side,0,0).applyQuaternion(desiredWrist);
      elbowGoal.copy(target).addScaledVector(longAxis,-limb.arm.l2);
      const directing=smooth(.25,.90,interact);
      // Even when the fingers point down, the load never requires the elbow
      // to rise above the shoulder on the way to eye level.
      elbowGoal.y=Math.min(elbowGoal.y,armRoot.y-.12);
      if(i===0)elbowGoal.x=Math.min(elbowGoal.x,armRoot.x-.115*cradle);
      hint.lerp(elbowGoal,(i===0?.84:.90)*directing);
      if(i===1 && !manual)avatar.scene.userData.thighBrace(p,target,null);
      if(!manual)guideRiseElbow(i,p,armRoot,target,hint,longAxis,limb.arm,temp,forearmAxis,sleeveNormal,wristNormal);
      if(i===0){
        // In side view the unloaded elbow points back. Under the weight of
        // the camera the upper arm stays behind the forward-flexing forearm.
        const hanging=atSide*(1-smooth(.018,.32,handling));
        hint.lerp(temp.copy(armRoot).add(elbowGoal.set(-.014,-.19,-.12)),hanging);
      }
      solve(limb.arm,target,hint);
      const elbow=fk.read(limb.arm.b).p, wrist=fk.read(limb.arm.c).p;
      forearmAxis.subVectors(wrist,elbow).normalize();
      // At the knee the hand faces down. In free swing the fingertips continue
      // the forearm and the thumb points forward alongside the thigh.
      fingers.set(-side*.32,-.10,.94).normalize();
      const reachAngle=fingers.angleTo(forearmAxis);
      if(reachAngle>.49){
        // A planted hand turns over the knee as the torso leans across it.
        twist.setFromUnitVectors(forearmAxis,fingers);
        heldWrist.identity().slerp(twist,.49/reachAngle);
        fingers.copy(forearmAxis).applyQuaternion(heldWrist);
      }
      dorsal.set(side*.13,.96,.08);
      wristFrame(-side,looseWrist);
      fingers.copy(forearmAxis);fingers.y-=.10;
      dorsal.set(side,.015,.10);
      looseWrist.slerp(wristFrame(-side,heldWrist),rise);
      looseWrist.slerp(desiredWrist,i===1?smooth(.35,.94,interact):smooth(.24,.99,interact));
      if(i===1 && !manual)avatar.scene.userData.thighBrace(p,null,looseWrist);
      // Share pronation with the forearm. Rotating about elbow-to-wrist
      // leaves the solved contact point fixed and avoids twisting the cuff.
      sleeveNormal.set(0,1,0).applyQuaternion(fk.read(limb.arm.b).q);
      wristNormal.set(0,1,0).applyQuaternion(looseWrist);
      sleeveNormal.addScaledVector(forearmAxis,-sleeveNormal.dot(forearmAxis));
      wristNormal.addScaledVector(forearmAxis,-wristNormal.dot(forearmAxis));
      if(sleeveNormal.lengthSq()>.015 && wristNormal.lengthSq()>.015){
        sleeveNormal.normalize();wristNormal.normalize();
        const roll=Math.atan2(temp.crossVectors(sleeveNormal,wristNormal).dot(forearmAxis),sleeveNormal.dot(wristNormal));
        // Dampen the transition across the back of the forearm at ±pi.
        const share=roll*.76*(1-smooth(2.50,Math.PI,Math.abs(roll)));
        twist.setFromAxisAngle(forearmAxis,share).multiply(fk.read(limb.arm.b).q);
        orient(limb.arm.b,twist);
      }
      orient(limb.arm.c,looseWrist);fk.read(limb.arm.c);
      const hold=i===0?grab:smooth(.22,1,twoHands);
      const approach=i===0?interact:smooth(.04,.67,twoHands);
      articulateFingers(limb,i,approach,hold,gait*Math.sin((phase+i*.5)*2*Math.PI),shutter,regrip);
    }
    avatar.scene.userData.sleeveFolds.restore();
    compressCuff();
    prop.strap(lift,t,dt,mode,root,hipX,hipY,hipZ,Math.max(cradle,aimWeight),strapContacts);
    if(mode.instant){hem.set(0,0,0);hemVelocity.set(0,0,0);}
    else swingHem(dt,speed,acceleration,mode.turnRate||0,gait,phase);
  }
  standHip.set(baseHip.x-standing[1],standing[2],baseHip.z-standing[3]);
  // Where the pelvis rests while seated, for placing the camera on the grass.
  playClip(risingClip,0,1,clipHip);hipFromClip(risingClip,clipHip,seatHip);
  // The stance the rise ends in. Record it once, on level ground.
  pose(.4,0,0,19.6,{manual:true,instant:true,dt:1/60,speed:0,distance:0});
  for(let k=0;k<captureKeys.length;k++)standQ[k].copy(captureBones[k].quaternion);
  steps.reset();lastTime=0;standReady=true;
  return pose;
}


export function createActor(T){
  const root=new T.Group();root.name='Draven · VRoid photographer';
  const soleContacts=[new T.Vector3(),new T.Vector3()];
  let animate=null,params=[0,0,0,19.6,{}],cameraRig=null,pelvisBone=null;
  function update(p=0,t=0,distance=0,totalDistance=19.6,mode={}){
    if(animate)animate(p,t,distance,totalDistance,mode);
    else params=[p,t,distance,totalDistance,mode];
  }
  const loader=new GLTFLoader();
  const ready=Promise.all([loader.loadAsync(MAN),loader.loadAsync(CAMERA)]).then(async ([avatar,object])=>{
    const vrm=avatar.parser.json.extensions.VRM;
    if(!vrm?.humanoid?.humanBones?.length)throw Error('Avatar asset has no VRM humanoid definition');
    const faces=await installPortrait(T,avatar);avatar.scene.rotation.y=Math.PI;
    root.add(avatar.scene);pelvisBone=avatar.scene.getObjectByName('J_Bip_C_Hips');
    const prop=buildPhotographicProp(T,object.scene);cameraRig=prop.rig;root.add(cameraRig);
    animate=animatePortrait(T,root,avatar,prop,faces,vrm.humanoid.humanBones,soleContacts);
    root.userData.characterSource='VRoid Studio 2.17.0 Masculine base / project body and hair';
    root.userData.humanoidBoneCount=vrm.humanoid.humanBones.length;
    update(...params);
    return root;
  });
  // Director can use the prop's actual optical axis when entering the photographic view.
  function lensPose(position,direction){
    if(!cameraRig)return false;
    cameraRig.updateWorldMatrix(true,false);position.set(0,.049,.122).applyMatrix4(cameraRig.matrixWorld);
    direction.set(0,0,1).transformDirection(cameraRig.matrixWorld);return true;
  }
  function soles(leftOut,rightOut){
    if(!animate)return false;
    root.updateWorldMatrix(true,false);
    leftOut.copy(soleContacts[1]).applyMatrix4(root.matrixWorld);
    rightOut.copy(soleContacts[0]).applyMatrix4(root.matrixWorld);
    return true;
  }
  // Seated, the body rests behind the spot where he will stand. Shadows follow the pelvis.
  function pelvis(out){
    if(!pelvisBone)return false;
    return pelvisBone.getWorldPosition(out),true;
  }
  return {root,ready,update,lensPose,soles,pelvis};
}
