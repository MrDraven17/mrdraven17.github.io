import {walkClip, runClip} from './humanoid-motion.js';

// Both clips target the named bones of this avatar, in its actual local bind frames.
export function bindHumanoidMotion(T, root, bones) {
  function prepare(data, name) {
    const times=Float32Array.from({length:data.samples},(_,i)=>i*data.duration/(data.samples-1));
    const tracks=Object.entries(data.tracks).map(([key,values])=>
      new T.QuaternionKeyframeTrack(bones[key].name+'.quaternion',times,values));
    const clip=new T.AnimationClip(name,data.duration,tracks);
    clip.userData={source:data.source,stride:data.stride};
    root.animations.push(clip);
    return tracks.map(t=>t.createInterpolant());
  }
  const names=Object.keys(walkClip.tracks);
  const walk=prepare(walkClip,'Draven · CMU 07_06 / two walking strides');
  const run=prepare(runClip,'Draven · CMU 02_03 / running');
  const qa=new T.Quaternion(), qb=new T.Quaternion();
  const controlled=/^(hips|spine|chest|upperChest|head|neck|.*Shoulder)$/;
  return function apply(phase,runWeight,gait) {
    if(gait<.0001)return;
    const u=phase-Math.floor(phase);
    for(let i=0;i<names.length;i++) {
      const key=names[i], bone=bones[key];
      qa.fromArray(walk[i].evaluate(((phase%2+2)%2)*.5*walkClip.duration));
      qb.fromArray(run[i].evaluate(u*runClip.duration));qa.slerp(qb,runWeight);
      if(controlled.test(key)){
        // The operator keeps the horizon in view. Attenuate the performer's head
        // and torso roll while retaining the photographed shoulders' counter-turn.
        const gain=key==='head'||key==='neck'?.69:.93;
        bone.quaternion.slerp(qa,gait*gain);
      }else bone.quaternion.copy(qa);
    }
  };
}
