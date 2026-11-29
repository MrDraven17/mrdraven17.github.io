// Phase-normalized change in sagittal knee flexion, in degrees. Median of the
// comfortable overground trials of WBDS01–04, Fukuchi et al. (2018).
// The VRM joint centres use their own neutral offset at heel contact.
const kneeChange=[0,6.7,12.3,13.3,11.7,8.9,5.6,3.3,2.1,2.9,6.9,14.8,29.1,48.2,61.2,63.7,56.7,42.9,22.8,3,0];
function kneeAngle(u){
  const sample=u*20,i=Math.min(19,Math.floor(sample)),t=sample-i;
  const before=kneeChange[(i+19)%20],a=kneeChange[i],b=kneeChange[i+1],after=kneeChange[(i+2)%20];
  // Cubic interpolation preserves continuous angular velocity across samples.
  const value=a+.5*t*(b-before+t*(2*before-5*a+4*b-after+t*(3*(a-b)+after-before)));
  return (8.5+value)*Math.PI/180;
}
export function kneeVertical(leg,hip,foot,phase,forward=0){
  const dx=hip.x-foot.x,dz=hip.z+forward-foot.z;
  const reachSq=leg.l1*leg.l1+leg.l2*leg.l2+2*leg.l1*leg.l2*Math.cos(kneeAngle(phase));
  return Math.sqrt(Math.max(.04,reachSq-dx*dx-dz*dz));
}
