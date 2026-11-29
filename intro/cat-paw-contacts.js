/**
 * Keeps a loaded paw on its touchdown point while the body turns or changes pace.
 * The DreamNoms rig drives each paw with its own bone (Paw / Foot, children of the
 * root joint); the leg chain (UpperArm-Arm or Hip-Thigh-Heel) is re-solved to reach it.
 */
export function createPawContacts(T, root, coat) {
  const byName=new Map(coat.skeleton.bones.map(bone=>[bone.name.split('_')[0].replaceAll('.',''),bone]));
  const vector=()=>new T.Vector3(), quaternion=()=>new T.Quaternion();
  const legs=[],affected=new Map();
  for(const side of ['L','R'])for(const front of [true,false]){
    const bone=name=>byName.get(name+side);
    const upper=bone(front?'UpperArm':'Hip'),lower=bone(front?'Arm':'Thigh'),heel=front?null:bone('Heel'),paw=bone(front?'Paw':'Foot');
    if(!(upper&&lower&&paw&&(front||heel)))continue;
    for(const n of [upper,lower,paw])affected.set(n,{p:vector(),q:quaternion()});
    legs.push({front,pad:front?.1405:.1339,upper,lower,heel,paw,anchor:vector(),offset:vector(),yaw:0,turnOffset:0,planted:false,step:-1});
  }
  // leg.pad: height of the paw joint above the sole in rig units (bind pose, sole at -1.762).
  const upperPos=vector(),kneePos=vector(),endPos=vector(),pawPos=vector(),target=vector(),scale=vector();
  const direction=vector(),pole=vector(),targetKnee=vector(),from=vector(),to=vector(),tmp=vector(),axis=vector();
  const rot=quaternion(),parent=quaternion(),orientation=quaternion(),up=vector().set(0,1,0);
  let applied=false;
  function place(node,point){node.position.copy(node.parent.worldToLocal(tmp.copy(point)));node.updateWorldMatrix(false,true);}
  function rotateWorld(node,q){
    node.getWorldQuaternion(orientation);node.parent.getWorldQuaternion(parent);
    node.quaternion.copy(parent.invert().multiply(q).multiply(orientation));node.updateWorldMatrix(false,true);
  }
  function turnSegment(node,before,after){if(before.lengthSq()<1e-12 || after.lengthSq()<1e-12)return;rotateWorld(node,rot.setFromUnitVectors(before.normalize(),after.normalize()));}
  function restore(){if(!applied)return;for(const [n,s] of affected){n.position.copy(s.p);n.quaternion.copy(s.q);}applied=false;}
  function reset(){restore();for(const leg of legs){leg.planted=false;leg.offset.set(0,0,0);leg.turnOffset=0;leg.step=-1;}}
  const angle=a=>Math.atan2(Math.sin(a),Math.cos(a));
  const stepFrom=legs.map(()=>vector());
  function apply(dt,gait,heading,groundHeight){
    if(dt<=0 || !legs.length)return;
    if(dt>.10){reset();return;}
    for(const [n,s] of affected){s.p.copy(n.position);s.q.copy(n.quaternion);}
    root.updateMatrixWorld(true);applied=true;
    const unit=legs[0].paw.getWorldScale(scale).y,moving=gait>.2;
    // When the body has stopped, a paw left away from its resting place is
    // lifted and set down again, one at a time, farthest first.
    let stepping=legs.some(leg=>leg.step>=0),next=null,far=.012;
    if(!moving && !stepping)for(const leg of legs){const s=Math.hypot(leg.offset.x,leg.offset.z);if(leg.planted && s>far){far=s;next=leg;}}
    for(let i=0;i<legs.length;i++){
      const leg=legs[i],{upper,lower,heel,paw}=leg;
      paw.getWorldPosition(pawPos);
      const ground=groundHeight?.(pawPos.x,pawPos.z);
      const height=pawPos.y-(Number.isFinite(ground)?ground:root.position.y)-leg.pad*unit;
      const stretch=Math.hypot(leg.offset.x,leg.offset.z);
      let lift=0;
      if(leg===next || (leg.planted && leg.step<0 && stretch>.085)){leg.step=0;stepFrom[i].copy(leg.offset);leg.planted=false;}
      if(leg.step>=0){
        leg.step+=dt/.19;
        const u=Math.min(1,leg.step),ease=u*u*(3-2*u);
        leg.offset.copy(stepFrom[i]).multiplyScalar(1-ease);leg.turnOffset*=1-ease;
        lift=.017*Math.sin(Math.PI*u)*Math.min(1,stepFrom[i].length()/.03);
        if(u>=1){leg.step=-1;leg.offset.set(0,0,0);leg.turnOffset=0;}
      }else{
        if(leg.planted && height>.014)leg.planted=false;
        if(!leg.planted && height<.006 && stretch<.03){
          leg.anchor.copy(pawPos).add(leg.offset);leg.yaw=heading+leg.turnOffset;leg.planted=true;
        }
        if(leg.planted){leg.offset.copy(leg.anchor).sub(pawPos);leg.offset.y=0;leg.turnOffset=angle(leg.yaw-heading);}
        else{leg.offset.multiplyScalar(Math.exp(-dt*18));leg.turnOffset*=Math.exp(-dt*18);}
      }
      if(Math.abs(leg.turnOffset)>1e-4)rotateWorld(paw,rot.setFromAxisAngle(up,leg.turnOffset));
      if(leg.offset.lengthSq()<1e-10 && lift<=0)continue;
      leg.offset.y=lift;
      // Chain end that must follow the paw: wrist end of the forearm, or the hock.
      upper.getWorldPosition(upperPos);lower.getWorldPosition(kneePos);
      if(heel)heel.getWorldPosition(endPos);else endPos.copy(pawPos);
      const l1=upperPos.distanceTo(kneePos),l2=kneePos.distanceTo(endPos);
      target.copy(endPos).add(leg.offset);direction.copy(target).sub(upperPos);
      const distance=direction.length();if(distance<1e-6)continue;
      direction.divideScalar(distance);
      const d=Math.max(Math.abs(l1-l2)+.0003,Math.min(l1+l2-.0003,distance));
      const along=(l1*l1-l2*l2+d*d)/(2*d),bend=Math.sqrt(Math.max(0,l1*l1-along*along));
      pole.copy(kneePos).sub(upperPos);pole.addScaledVector(direction,-pole.dot(direction));
      if(pole.lengthSq()<1e-9){pole.set(Math.sin(heading),0,Math.cos(heading)).multiplyScalar(leg.front?-1:1);pole.addScaledVector(direction,-pole.dot(direction));}
      targetKnee.copy(upperPos).addScaledVector(direction,along).addScaledVector(pole.normalize(),bend);
      turnSegment(upper,from.copy(kneePos).sub(upperPos),to.copy(targetKnee).sub(upperPos));
      lower.getWorldPosition(kneePos);
      // Both lower segments run along the bone's local Y towards the wrist / hock.
      lower.getWorldQuaternion(orientation);axis.set(0,1,0).applyQuaternion(orientation);
      to.copy(upperPos).addScaledVector(direction,d).sub(kneePos);
      turnSegment(lower,axis,to);
      place(paw,pawPos.add(leg.offset));
    }
  }
  return {apply,restore,reset};
}
