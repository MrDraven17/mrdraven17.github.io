import {forwardYaw} from './signature.js';
const halfTurn=80*Math.PI/180;
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const ease=(a,b,v)=>{const t=clamp((v-a)/(b-a),0,1);return t*t*(3-2*t);};
const damp=(a,b,k,dt)=>a+(b-a)*(1-Math.exp(-k*dt));
const angleDelta=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
export const roadX=z=>-.1*z+1.58*Math.sin((-z-3)*.124)*ease(8,25,-z);
const GATE_Z=-17.4;
// Seconds from the first key press to the first step (the stand-up clip plus its hand-over).
const RISE=2.65;
export const END_Z=-21.6;
export function createWalk(T,world) {
  const position=new T.Vector3(), velocity=new T.Vector3(), target=new T.Vector3(),previousPosition=new T.Vector3();
  const state={position,velocity,heading:0,speed:0,distance:0,progress:0,started:false,gate:false,phase:'idle'};
  const height=(x,z)=>world.groundHeight?.(x,z) ?? -.032;
  let riseTime=0,opening=0,turnSense=1;
  function reset(){
    position.set(0,height(0,0),0);velocity.set(0,0,0);riseTime=0;opening=0;turnSense=1;
    Object.assign(state,{heading:0,turnRate:0,dirX:0,dirZ:1,speed:0,distance:0,progress:0,started:false,gate:false,phase:'idle'});
  }
  function start(){if(state.started)return;state.started=true;state.phase='pickup';}
  function stop(){velocity.set(0,0,0);state.speed=0;state.turnRate=0;}
  function update(dt,input,orbit,paused){
    if(!state.started || paused)return;
    const manual=Math.hypot(input.side,input.ahead)>.025;
    if(riseTime<RISE){
      riseTime=Math.min(RISE,riseTime+dt);state.progress=.255*riseTime/RISE;
      if(riseTime<RISE)return;
      state.phase='walking';
    }
    if(manual){
      const x=input.side*Math.cos(orbit)-input.ahead*Math.sin(orbit);
      const z=-input.side*Math.sin(orbit)-input.ahead*Math.cos(orbit);
      target.set(x,0,z).clampLength(0,1).multiplyScalar(input.fast?3.15:1.65);
    }else target.set(0,0,0);
    // Steer from the requested direction even during a reversal. Let the feet
    // slow and pivot instead of waiting for the old velocity to pass through zero.
    const goalSpeed=target.length();
    let requestedRate=0, facingError=0;
    if(goalSpeed>.015){
      const bearing=Math.atan2(target.x,target.z);
      let diff=angleDelta(state.heading,bearing);
      if(Math.abs(diff)>Math.PI-.045) diff=Math.abs(diff)*turnSense;
      else if(Math.abs(diff)>.02) turnSense=Math.sign(diff);
      facingError=diff;
      const maxRate=state.speed>2.15?4.35:4.9;
      requestedRate=clamp(diff*5.2,-maxRate,maxRate);
    }
    // A planted leg resists a sudden change of heading. Start the pivot with
    // angular acceleration, then brake the turn as the chest faces the new path.
    const previousRate=state.turnRate;
    state.turnRate=damp(previousRate,requestedRate,21,dt);
    state.heading+=(previousRate+state.turnRate)*.5*dt;
    if(goalSpeed>.015){
      const pace=goalSpeed*(.14+.86*Math.max(0,Math.cos(facingError))**1.25);
      target.set(Math.sin(state.heading)*pace,0,Math.cos(state.heading)*pace);
    }
    // Give a planted walking foot time to finish its step as the stride opens into a run.
    const changingGait=goalSpeed>2 && state.speed>1.0;
    const response=goalSpeed?(changingGait?5.0:9.5):11;
    velocity.lerp(target,1-Math.exp(-response*dt));
    if(goalSpeed>.015){
      // During a change of direction the outside foot brakes the old lateral
      // velocity. Keep forward momentum as the body steps onto its new path.
      const rightX=Math.cos(state.heading), rightZ=-Math.sin(state.heading);
      const sideways=velocity.x*rightX+velocity.z*rightZ;
      const braking=1-Math.exp(-22*dt);
      velocity.x-=rightX*sideways*braking;
      velocity.z-=rightZ*sideways*braking;
    }
    if(velocity.lengthSq()<.00008)velocity.set(0,0,0);
    previousPosition.copy(position);
    const ox=position.x, oz=position.z;
    position.x=clamp(ox+velocity.x*dt,-18,18);position.z=clamp(oz+velocity.z*dt,-36,3);
    world.constrainMove?.(position,previousPosition,.27);
    position.y=height(position.x,position.z);
    const travel=Math.hypot(position.x-ox,position.z-oz);
    if(travel>.00001){
      const dx=(position.x-ox)/travel,dz=(position.z-oz)/travel;
      const sin=Math.sin(state.heading),cos=Math.cos(state.heading);
      state.dirX=cos*dx-sin*dz;
      state.dirZ=sin*dx+cos*dz;
    }
    state.distance+=travel;
    state.speed=dt?Math.min(velocity.length(),travel/dt):0;
    if(!state.gate){
      const near=Math.abs(position.x-roadX(GATE_Z))<4.9;
      const approaching=clamp(-position.z/-GATE_Z,0,near?1:.86);
      state.progress=Math.max(state.progress,.255+approaching*.505);
      if(near && position.z<=GATE_Z){state.gate=true;state.phase='revealing';}
    }
    if(state.gate){opening=Math.min(1,opening+dt/2.85);state.progress=.76+.24*ease(0,1,opening);if(opening===1)state.phase='roaming';}
  }
  function seek(p){
    reset();if(p<=0)return;
    start();state.progress=p;riseTime=Math.min(RISE,RISE*p/.255);
    const z=p<.255?0:p<=.76?GATE_Z*(p-.255)/.505:GATE_Z+(END_Z-GATE_Z)*ease(.76,1,p);
    position.set(roadX(z),height(roadX(z),z),z);state.distance=-z;
    state.gate=p>=.76;state.heading=(Math.PI+forwardYaw)*ease(.255,.31,p);
    state.phase=p<.255?'pickup':p<.76?'walking':p<1?'revealing':'roaming';state.speed=p>.26&&p<.99?1.63:0;
    if(state.gate){let lo=0,hi=1;for(let i=0;i<18;i++){const mid=(lo+hi)/2;if(ease(0,1,mid)<(p-.76)/.24)lo=mid;else hi=mid;}opening=(lo+hi)/2;}
  }
  reset();return {state,start,stop,reset,update,seek,height};
}

export function createLens(T,camera,world){
  const anchor=new T.Vector3(),aimPoint=new T.Vector3(),eye=new T.Vector3(),third=new T.Vector3(),forward=new T.Vector3();
  let yaw=0,yawWanted=0,pitch=.15,pitchWanted=.15,boost=0,photoBlend=0,hasOrbit=false,clearance=1;
  let lastWidth=0,lastHeight=0,lastShiftX=NaN,lastShiftY=NaN,lastFov=NaN;
  // Hands are never perfectly still: breath, a lean into each pan, the slap of the mirror.
  let clock=0,roll=0,panRate=0,heldYaw=0,kick=0,kickAge=0,eyeAmount=0;
  function turn(dx,dy,photo=false){
    hasOrbit=true;yawWanted=clamp(yawWanted-dx*.0051,forwardYaw-halfTurn,forwardYaw+halfTurn);pitchWanted=clamp(pitchWanted+dy*.0032,photo?-1.05:-.13,photo?1.22:.82);
  }
  function reset(){yaw=yawWanted=0;pitch=pitchWanted=.15;photoBlend=0;hasOrbit=false;boost=0;clearance=1;roll=panRate=kick=eyeAmount=0;heldYaw=0;}
  function prepare(p,dt,photo,instant=false){
    const drift=ease(.04,.30,p);
    if(!hasOrbit)yawWanted=forwardYaw*drift-.48*Math.sin(Math.PI*drift);
    const t=instant?1:1-Math.exp(-22*dt);
    if(!photo)pitchWanted=clamp(pitchWanted,-.13,.82);
    yaw+=angleDelta(yaw,yawWanted)*t;pitch+=(pitchWanted-pitch)*t;
  }
  function update(state,dt,w,h,photo,lens,instant=false,opticalOrigin=null,groundHeight=null,opticalAxis=null){
    const p=state.progress,tall=w/h<1.02;
    const rate=instant?1:1-Math.exp(-7*dt);
    const rise=ease(.10,.255,p);
    const close=ease(.46,.69,p)*(1-ease(.73,.96,p));
    // In portrait, widen the lens as the signature appears. A small dolly preserves forward travel.
    const signRoom=ease(.205,.435,p)*(1-ease(.52,.72,p));
    const portraitAmount=1-ease(.47,.80,w/h);
    const rad=(tall?5.75:5.25)-.16*rise-.94*close+2.0*portraitAmount*signRoom;
    const lead=state.velocity;
    const ax=state.position.x+lead.x*.075,az=state.position.z+lead.z*.075;
    if(instant)anchor.set(ax,state.position.y,az);
    else{
      // Follow the ground separately from horizontal motion. Individual footfalls
      // and the small steps at the footbridge must not move the spectator's head.
      anchor.x+=(ax-anchor.x)*rate;
      anchor.z+=(az-anchor.z)*rate;
      anchor.y=damp(anchor.y,state.position.y,3.6,dt);
    }
    const focal=.59+.39*rise;
    third.set(anchor.x+Math.sin(yaw)*Math.cos(pitch)*rad,anchor.y+focal+rad*Math.sin(pitch)+.21,anchor.z+Math.cos(yaw)*Math.cos(pitch)*rad);
    if(groundHeight)third.y=Math.max(third.y,groundHeight(third.x,third.z)+.35);
    aimPoint.set(anchor.x,anchor.y+focal,anchor.z);
    const limit=world?.cameraClearance(aimPoint,third)??1;
    clearance=instant||limit<clearance?limit:damp(clearance,limit,5,dt);
    third.lerp(aimPoint,1-clearance);
    // Raising the camera takes a beat and eases at both ends; lowering it is a little quicker.
    photoBlend=instant?(photo?1:0):clamp(photoBlend+(photo?dt/.66:-dt/.5),0,1);
    const fp=photoBlend*photoBlend*photoBlend*(photoBlend*(photoBlend*6-15)+10);
    if(opticalOrigin)eye.copy(opticalOrigin);else eye.set(state.position.x,state.position.y+1.58,state.position.z);
    camera.position.lerpVectors(third,eye,fp);
    forward.set(-Math.sin(yaw)*Math.cos(pitch-.15),Math.sin(.15-pitch),-Math.cos(yaw)*Math.cos(pitch-.15));
    if(opticalAxis && fp>.85)forward.lerp(opticalAxis,ease(.85,1,fp)).normalize();
    aimPoint.lerp(eye.addScaledVector(forward,4),fp);camera.lookAt(aimPoint);
    eyeAmount=fp;
    if(fp>0&&!instant&&dt>0){
      clock+=dt;kickAge+=dt;
      panRate=damp(panRate,angleDelta(heldYaw,yaw)/dt,9,dt);
      roll=damp(roll,clamp(panRate*.018,-.03,.03)+.0024*Math.sin(clock*.83)+.0011*Math.sin(clock*2.1+1),5.5,dt);
    }else if(fp===0)roll=panRate=0;
    heldYaw=yaw;
    if(fp>0){
      const slap=kick*Math.exp(-kickAge*17);
      camera.rotateX(fp*((Math.sin(clock*1.31+.7)+.5*Math.sin(clock*3.7))*.0011+slap*.0042*Math.cos(kickAge*58)));
      camera.rotateY(fp*(Math.sin(clock*1.73)+.5*Math.sin(clock*2.9+1.3))*.0009);
      camera.rotateZ(fp*(roll+slap*.003*Math.sin(kickAge*47)));
    }
    boost=damp(boost,clamp((state.speed-1.6)/1.5,0,1),4,dt);
    const cinematic=(tall?42.5:37)+6*rise+1.1*boost+18.3*portraitAmount*signRoom;
    const photographic=T.MathUtils.radToDeg(2*Math.atan(36/(2*lens*Math.max(1,w/h))));
    const fov=cinematic+(photographic-cinematic)*fp;
    const frameOffset=1-ease(.58,1,Math.abs(yaw-forwardYaw)/halfTurn);
    const shiftX=frameOffset*w*((tall?.158-.211*rise:.17)+.04*close+.072*portraitAmount*signRoom)*(1-fp);
    const shiftY=-h*(.12+.02*(1-rise)+.07*close)*(1-fp);
    if(w!==lastWidth||h!==lastHeight||!Number.isFinite(lastFov)||
        Math.abs(fov-lastFov)>.002||Math.abs(shiftX-lastShiftX)>.04||Math.abs(shiftY-lastShiftY)>.04){
      camera.fov=fov;
      // setViewOffset updates both the aspect and the projection matrix.
      camera.setViewOffset(w,h,shiftX,shiftY,w,h);
      lastWidth=w;lastHeight=h;lastFov=fov;lastShiftX=shiftX;lastShiftY=shiftY;
    }
    camera.updateMatrixWorld();
    return fp;
  }
  return {turn,reset,prepare,update,
    /** The mirror and shutter jolt the body for a fraction of a second. */
    kick(amount=1){kick=amount;kickAge=0;},
    /** Roll of the horizon in radians while the eye is at the finder. */
    get roll(){return roll*eyeAmount;},
    get pitch(){return pitch;},get transitioning(){return photoBlend>0 && photoBlend<1;},get moving(){return Math.abs(angleDelta(yaw,yawWanted))>.003||Math.abs(pitch-pitchWanted)>.003;},get yaw(){return yaw;},get orbitAngle(){return yawWanted;}};
}

