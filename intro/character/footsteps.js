import { SOLE_SIDE, SOLE_PROFILE } from './sole-profile.js';

const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const mix=(a,b,t)=>a+(b-a)*t;
const ease=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
const turn=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
const PI=Math.PI;
const swingDistance=[0,.044,.118,.204,.299,.408,.524,.654,.790,.920,1];

// Pitch is defined at contact, loading, heel lift, push-off, recovery and heel preparation.
// A positive angle lowers the toe of this VRoid boot.
const runPitch=[[0,-.10],[.18,.015],[.49,.045],[.77,.29],[1,.75]];
const runSwing=[[0,.75],[.24,1.06],[.46,.83],[.73,.08],[.90,-.12],[1,-.10]];
function angleAt(keys,u){
  let i=1;
  while(i<keys.length-1 && u>keys[i][0])i++;
  const [a,x]=keys[i-1],[b,y]=keys[i];
  return mix(x,y,ease((u-a)/(b-a)));
}
function outsole(yaw,pitch,out){
  const c=Math.cos(pitch),s=Math.sin(pitch);
  let low=Infinity,forward=0;
  for(const [y,z] of SOLE_SIDE){
    const h=y*c+z*s;
    if(h<low){low=h;forward=y*s-z*c;}
  }
  out.low=low;out.forward=forward;out.x=Math.sin(yaw)*forward;out.z=Math.cos(yaw)*forward;
}
function rollOnSlope(start,end,slope){
  // When a low frame rate spans heel contact and a flat sole, the tread
  // changes pivots within that frame. Integrate those short rolling arcs
  // about the heel, middle and ball with the ground normal as reference.
  const pieces=Math.max(1,Math.ceil(Math.abs(end-start)/.035)),step=(end-start)/pieces;
  const grade=Math.atan(slope);
  let along=0;
  for(let i=0;i<pieces;i++){
    const a=start+i*step,b=a+step,mid=(a+b)*.5+grade;
    const c=Math.cos(mid),s=Math.sin(mid);
    let low=Infinity,heelY=0,heelZ=0;
    for(const [y,z] of SOLE_SIDE){
      const height=y*c+z*s;
      if(height<low){low=height;heelY=y;heelZ=z;}
    }
    along+=heelY*(Math.sin(a)-Math.sin(b))-heelZ*(Math.cos(a)-Math.cos(b));
  }
  return along;
}

export function createFootsteps(T,root,standing){
  const world=new T.Vector3(), inverse=new T.Matrix4();
  const feet=[0,1].map(i=>({
    side:i?1:-1,homeX:standing[i?7:4],homeZ:standing[i?9:6],
    world:new T.Vector3(),local:new T.Vector3(),from:new T.Vector3(),to:new T.Vector3(),
    yaw:0,pitch:0,bank:0,ankleYaw:0,step:'idle',phase:0,swing:0,swingStart:0,clearance:0,initialLift:0,initialPitch:0,turnFrom:0,
    sole:{low:-.121,forward:0,x:0,z:0}
  }));
  const flatGround=()=>root.position.y;
  const patches=Array.from({length:3},()=>({score:0,x:0,z:0,y:0}));
  let initialized=false,stopping=false,stopAge=0,first=0,anchor=1,anchorWeight=0;
  const state={lean:0};
  function home(f){
    return world.set(f.homeX,0,f.homeZ).applyMatrix4(root.matrixWorld);
  }
  function update(mode,dt,phase,stride,pivot,gait,run,body){
    root.updateWorldMatrix(true,false);inverse.copy(root.matrixWorld).invert();
    const yaw=root.rotation.y, speed=mode.speed||0;
    const stepping=speed>.04 || pivot>.085;
    const corner=ease(Math.abs(mode.turnRate||0)/3.7);
    const width=mix(.074,.091,run)+.073*corner,duty=mix(.609,.385,run);
    const cycles=speed/stride+pivot*1.65;
    const travel=cycles>.001?speed/cycles:0;
    const lead=travel*duty*mix(.396,.39,run);
    const lx=mode.dirX??0,lz=mode.dirZ??1;
    const sin=Math.sin(yaw),cos=Math.cos(yaw);
    const vx=cos*lx+sin*lz,vz=cos*lz-sin*lx;
    const ground=mode.groundHeight??flatGround;
    if(!initialized||mode.instant){
      for(const f of feet){
        f.world.copy(home(f));f.yaw=yaw+f.side*.045;f.pitch=0;
        outsole(f.yaw,0,f.sole);f.step='idle';f.clearance=0;
      }
      initialized=true;stopping=false;
    }
    if(!stepping&&!stopping){
      first=feet[1].clearance>feet[0].clearance+.001 || feet[1].step==='swing' && feet[0].step!=='swing'?1:0;
      stopAge=0;stopping=true;
      for(const f of feet){f.from.copy(f.world);f.turnFrom=f.yaw;f.initialLift=f.clearance;f.initialPitch=f.pitch;}
    }
    if(stepping)stopping=false;
    else stopAge+=dt;
    // Turning on the spot, the foot on the inside of the turn stays planted and takes
    // the weight; the outside foot steps round it. A left turn (turnRate > 0) pivots on
    // the left boot. The pivot changes feet only once the new inside foot is down.
    const turnRate=mode.turnRate||0;
    const wantPivot=ease((Math.abs(turnRate)-.35)/1.1)*(1-ease((speed-.30)/.55));
    const inside=turnRate>0?1:0;
    if(Math.abs(turnRate)>.35 && inside!==anchor && feet[inside].step!=='swing')anchor=inside;
    anchorWeight=mode.instant?wantPivot:anchorWeight+(wantPivot-anchorWeight)*(1-Math.exp(-dt*8));
    // Weight shifts across to the new pivot foot over about a third of a second.
    const leanTo=anchorWeight*(anchor===1?1:-1);
    state.lean=mode.instant?leanTo:state.lean+(leanTo-state.lean)*(1-Math.exp(-dt*7));
    for(let i=0;i<feet.length;i++){
      const f=feet[i],u=(phase+i*.5)%1,stance=u<duty;
      f.phase=u;f.swing=clamp((u-duty)/(1-duty),0,1);
      // Calibrate marker yaw to these broad boots. Swinging feet can toe out;
      // loaded soles retain the heading on which that step actually landed.
      const footYaw=yaw+mix(clamp(body[i?7:4]*.35,-.095,.095),f.side*.035,run);
      const prevYaw=f.yaw,prevPitch=f.pitch;
      let roll=false,pitch=0,clearance=0,swingBlend=0;
      const anchored=stepping && i===anchor && anchorWeight>.45 && f.step!=='swing' && !mode.instant;
      if(anchored){
        // Planted: no roll, no slide. The boot swivels on its ball only once the
        // leg above has turned more than a comfortable 26 degrees past it.
        f.step='support';pitch=0;
        f.yaw=yaw+clamp(turn(yaw,f.yaw),-.45,.45);
      }else if(stepping){
        let sub=stance?u/duty:(u-duty)/(1-duty);
        if(!stance){
          // The first step out of a stand starts part-way through the cycle. Give
          // it the whole lift, travel and landing over the time that remains.
          if(f.step==='idle')f.swingStart=Math.min(.6,sub);
          else if(f.step==='support')f.swingStart=0;
          sub=clamp((sub-f.swingStart)/(1-f.swingStart),0,1);f.swing=sub;
        }
        const markerPitch=body[i?6:3];
        const rocker=stance?mix(.14,.80,ease((u-.37)/.24)):mix(.80,1,ease(sub/.18));
        const leatherPitch=clamp(markerPitch>0?markerPitch*rocker:markerPitch,-.36,1.01);
        pitch=mix(leatherPitch,angleAt(stance?runPitch:runSwing,sub),run)*(.18+.82*gait);
        if(stance){
          if(f.step==='swing')f.world.copy(f.to);
          if(f.step!=='idle' && !mode.instant){
            // Once loaded, the boot keeps its world heading. The next
            // airborne step turns it toward the new walking direction.
            roll=true;
          }
          f.step='support';
        }else{
          const predictedYaw=yaw+clamp((mode.turnRate||0)*(1-u)/Math.max(.1,cycles)*.46,-.48,.48);
          let tx=root.position.x+f.side*width*Math.cos(predictedYaw)+lead*Math.sin(predictedYaw)+travel*(1-u)*vx;
          let tz=root.position.z-f.side*width*Math.sin(predictedYaw)+lead*Math.cos(predictedYaw)+travel*(1-u)*vz;
          if(corner>.001){
            // On a pivot, place the inner and outer feet on their own sides of
            // the other boot. Measure spacing normal to the intended heading.
            const other=feet[1-i].world,nx=Math.cos(predictedYaw),nz=-Math.sin(predictedYaw);
            const dx=tx-other.x,dz=tz-other.z,along=Math.abs(dx*(-nz)+dz*nx);
            const margin=Math.max(0,.176-f.side*(dx*nx+dz*nz))*(1-ease((along-.11)/.25))*corner;
            tx+=f.side*nx*margin;tz+=f.side*nz*margin;
          }
          if(f.step!=='swing'){
            f.from.copy(f.world);f.to.set(tx,0,tz);f.turnFrom=f.yaw;
          }else{
            const follow=(1-Math.exp(-14*dt))*(1-ease((sub-.67)/.27));
            f.to.x=mix(f.to.x,tx,follow);f.to.z=mix(f.to.z,tz,follow);
          }
          // Sticky endpoints let the heel approach vertically for the last centimetres.
          // CMU 02_01: positions of the ankle from push-off to the next strike.
          // Retain the photographed delayed extension through the middle of swing.
          const runTravel=sub*sub*sub*(sub*(sub*6-15)+10);
          const sample=sub*10,index=Math.min(9,Math.floor(sample));
          const walkTravel=mix(swingDistance[index],swingDistance[index+1],sample-index);
          const plant=1-ease((sub-.84)/.16);
          const alpha=mix(1-(1-walkTravel)*plant,runTravel,mix(.38,1,run));
          swingBlend=alpha;
          f.world.x=mix(f.from.x,f.to.x,alpha);f.world.z=mix(f.from.z,f.to.z,alpha);
          // The broad boot clears the standing calf as it passes. Both ends
          // meet the planted lane without a lateral jump at toe-off or strike.
          const passing=Math.sin(PI*sub)**2;
          const outside=(.010*gait*(1-run)*passing+.058*corner*Math.sin(PI*sub))*f.side;
          f.world.x+=outside*cos;f.world.z-=outside*sin;
          f.yaw=f.turnFrom+turn(f.turnFrom,footYaw)*alpha;
          // The heel folds up behind the body. The knee advances as the boot drops again.
          const peak=mix(.37,.40,run);
          const arc=sub<peak?Math.sin(PI*.5*sub/peak):Math.sin(PI*.5*(1-sub)/(1-peak));
          clearance=(mix(.067,.225,run)*(.23+.77*gait)+.038*pivot)*arc;
          f.step='swing';
        }
        if(mode.instant){
          const release=clamp((u-duty)/(1-duty),0,1);
          const forward=lead-u*travel+travel*ease(release);
          f.world.x=root.position.x+cos*f.side*width+vx*forward;
          f.world.z=root.position.z-sin*f.side*width+vz*forward;
          f.yaw=footYaw;roll=false;
        }
      }else{
        const wait=i===first?0:.235,duration=i===first?.235:.295;
        const progress=clamp((stopAge-wait)/duration,0,1),alpha=ease(progress);
        const dest=home(f);
        const span=Math.hypot(dest.x-f.from.x,dest.z-f.from.z);
        f.world.x=mix(f.from.x,dest.x,alpha);f.world.z=mix(f.from.z,dest.z,alpha);
        f.yaw=f.turnFrom+turn(f.turnFrom,footYaw)*alpha;
        const landing=ease(stopAge/.13);
        pitch=f.initialPitch*(1-landing);
        clearance=f.initialLift*(1-landing)+Math.sin(PI*alpha)*Math.min(.065,span*.36);
        f.step='idle';
      }
      const fx=Math.sin(f.yaw),fz=Math.cos(f.yaw);
      const heel=ground(f.world.x-.055*fx,f.world.z-.055*fz);
      const toe=ground(f.world.x+.18*fx,f.world.z+.18*fz);
      const slope=clamp((toe-heel)/.235,-.46,.46);
      const left=ground(f.world.x-.05*fz,f.world.z+.05*fx);
      const right=ground(f.world.x+.05*fz,f.world.z-.05*fx);
      f.bank=Math.atan(clamp((right-left)/.10,-.38,.38));
      f.pitch=pitch-Math.atan(slope);
      outsole(f.yaw,f.pitch,f.sole);
      // If toe-off falls between display frames, complete the remaining
      // rotation about the loaded tread before transitioning into free swing.
      const departing=f.step==='swing' && !mode.instant && f.swing<.16 ? 1-ease(clearance/.032):0;
      if(roll||departing>0){
        // Use the same sole vertex on both sides of the rotation, including heel/toe switches.
        const c=Math.cos(f.pitch),s=Math.sin(f.pitch);
        const localY=f.sole.low*c+f.sole.forward*s;
        const localZ=f.sole.low*s-f.sole.forward*c;
        const previousForward=localY*Math.sin(prevPitch)-localZ*Math.cos(prevPitch);
        let dx=Math.sin(prevYaw)*previousForward-f.sole.x,dz=Math.cos(prevYaw)*previousForward-f.sole.z;
        if(roll && Math.abs(slope)>.002 && Math.abs(f.pitch-prevPitch)>.035){
          const rolling=rollOnSlope(prevPitch,f.pitch,slope);
          dx=rolling*fx;dz=rolling*fz;
        }
        if(roll){f.world.x+=dx;f.world.z+=dz;}
        else{
          f.from.x+=dx*departing;f.from.z+=dz*departing;
          f.world.x+=dx*departing*(1-swingBlend);f.world.z+=dz*departing*(1-swingBlend);
        }
      }
      // Evaluate the ground plane under both the heel and the forefoot, including on slopes.
      let ankleY=-Infinity;
      const c=Math.cos(f.pitch),s=Math.sin(f.pitch);
      for(const [y,z] of SOLE_SIDE){
        const forward=y*s-z*c;
        ankleY=Math.max(ankleY,heel+(.055+forward)*slope-y*c-z*s);
      }
      if(Math.abs(slope)+Math.abs(f.bank)>.002){
        // On cross-slopes include the boot width and the shift made by the
        // heel rocker this frame. Test the winning heel, midsole and toe patch
        // against the actual ground rather than extrapolating one long plane.
        const cb=Math.cos(f.bank),sb=Math.sin(f.bank),crossSlope=(right-left)/.10;
        for(const patch of patches)patch.score=-Infinity;
        for(const [px,py,pz] of SOLE_PROFILE){
          const lateral=-px*cb-py*sb,bankedY=-px*sb+py*cb;
          const forward=bankedY*s-pz*c,height=bankedY*c+pz*s;
          const score=forward*slope+lateral*crossSlope-height;
          const patch=patches[pz>0?0:pz>-.10?1:2];
          if(score>patch.score){patch.score=score;patch.x=lateral;patch.z=forward;patch.y=height;}
        }
        ankleY=-Infinity;
        for(const patch of patches){
          const x=f.world.x+patch.x*fz+patch.z*fx,z=f.world.z-patch.x*fx+patch.z*fz;
          ankleY=Math.max(ankleY,ground(x,z)-patch.y);
        }
      }
      f.clearance=clearance;f.world.y=ankleY+.0006+clearance;
      f.local.copy(f.world).applyMatrix4(inverse);f.ankleYaw=turn(yaw,f.yaw);
    }
  }
  function cadenceCorrection(){
    if(!initialized)return 1;
    const sin=Math.sin(root.rotation.y),cos=Math.cos(root.rotation.y);
    let reach=0;
    for(const f of feet){
      if(f.step!=='support')continue;
      const dx=f.world.x-root.position.x,dz=f.world.z-root.position.z;
      const behind=-(dx*sin+dz*cos);
      if(behind>.20)reach=Math.max(reach,Math.hypot(dx-f.side*.085*cos,dz+f.side*.085*sin));
    }
    // An inside foot that landed during a turn has a shorter usable support phase.
    return 1+1.45*ease((reach-.29)/.20);
  }
  return {feet,update,cadenceCorrection,reset(){initialized=false;anchorWeight=0;state.lean=0;},get pivotLean(){return state.lean;}};
}
