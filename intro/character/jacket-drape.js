const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};

// Refold the existing double-sided hem around the waistband. The inner return
// of the original hem closes in toward the jeans even in the bind pose. Keep
// its lining close to the outer denim, then gather the front and side panels
// above each bent thigh; the zipper, pockets, hood and sleeves retain their rig.
export function tailorHem(mesh){
  const geometry=mesh.geometry.clone(),p=geometry.getAttribute('position');
  const original=geometry.index.array,open=[],hem=[],lining=new Map();
  // Replace the cone that sealed the opening to a single point in the pelvis
  // with a sewn facing from each hem segment up to the inner waistband.
  const centre=i=>p.getY(i)>.92 && p.getY(i)<.97 && Math.hypot(p.getX(i),p.getZ(i))<.025;
  const key=i=>[p.getX(i),p.getY(i),p.getZ(i)].map(x=>x.toFixed(5)).join('/');
  for(let i=0;i<original.length;i+=3){
    const tri=[original[i],original[i+1],original[i+2]],j=tri.findIndex(centre);
    if(j<0){open.push(...tri);continue;}
    const a=tri[(j+1)%3],b=tri[(j+2)%3];
    hem.push([a,b]);lining.set(key(a),[a,tri[j]]);
  }
  const uv=geometry.getAttribute('uv'),normal=geometry.getAttribute('normal');
  for(const [edge,inside] of lining.values()){
    const x=p.getX(edge),z=p.getZ(edge)+.011,az=Math.atan2(x/.201,z/.151);
    p.setXYZ(inside,Math.sin(az)*.163,.995,Math.cos(az)*.133-.011);
    uv.setXY(inside,uv.getX(edge),uv.getY(edge));
    normal.setXYZ(inside,-Math.sin(az),0,-Math.cos(az));
  }
  for(const [a,b] of hem){
    const innerA=lining.get(key(a))[1],innerB=lining.get(key(b))[1];
    open.push(a,b,innerB,a,innerB,innerA);
  }
  geometry.setIndex(open);
  const [seat,left,right]=geometry.morphAttributes.position;
  const joints=geometry.getAttribute('skinIndex'),weights=geometry.getAttribute('skinWeight');
  const bones=mesh.skeleton.bones.map(b=>b.name),hip=bones.indexOf('J_Bip_C_Hips');
  const leftGuide=bones.indexOf('Draven_L_CoatEase'),rightGuide=bones.indexOf('Draven_R_CoatEase');
  const vertices=new Set(geometry.index.array);
  for(const i of vertices){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    if(y>=1.155)continue;
    const low=1-smooth(.895,1.105,y);
    const radius=Math.hypot(x/.204,(z+.010)/.147);
    if(radius>.15){
      const outer=Math.max(radius,.885),amount=(outer/radius-1)*low;
      const corner = smooth(.09,.19,Math.abs(x))*(1-smooth(.87,1.03,y));
      p.setXYZ(i,x*(1+amount)*(1-.085*corner),y+.062*corner,(z+.010)*(1+amount)-.010);
    }
    const front=1-smooth(-.092,.125,z);
    const fold=Math.max(0,1.155-y);
    const waist=1-smooth(.935,1.155,y);
    // The front and side panels lie along the femurs while sitting. The
    // back panel retains its length over the buttocks. This distributes
    // the hem's original length across the lap instead of hiking the belt.
    if(y<1.105){
      const side=Math.min(1,Math.abs(x)/.16),back=smooth(.030,.12,z);
      const loose=(1-smooth(.80,1.10,y))*(.14+.82*Math.max(front,.72*side*(1-.85*back)));
      const l=1-smooth(-.047,.047,x);
      joints.setXYZW(i,hip,leftGuide,rightGuide,hip);
      weights.setXYZW(i,1-loose,loose*l,loose*(1-l),0);
    }
    seat.setXYZ(i,x*.035*low,fold*(.15+.18*front),-front*low*.015);
    for(const [target,side] of [[left,-1],[right,1]]){
      const panel=smooth(-.055,.108,side*x)*(.45+.55*front);
      target.setXYZ(i,side*.034*waist*panel,fold*.14*panel,-.035*waist*front*panel);
    }
  }
  p.needsUpdate=true;uv.needsUpdate=true;normal.needsUpdate=true;joints.needsUpdate=true;weights.needsUpdate=true;
  for(const a of [seat,left,right])a.needsUpdate=true;
  mesh.geometry=geometry;
}

// Pose-space correctives compiled against the deformed jeans and boots.
// Only affected denim vertices are present. Each delta is bind-local so
// the same surface also drives the ink outlines under the final skeleton.
export async function bindHemDrape(mesh){
  const response=await fetch(new URL('./hem-drape.bin',import.meta.url));
  if(!response.ok)throw Error('Unable to load the seated jacket drape');
  const buffer=await response.arrayBuffer(),header=new DataView(buffer);
  if(header.getUint32(0,false)!==0x484d4431)throw Error('Invalid jacket drape');
  const frames=header.getUint16(4,true),count=header.getUint16(6,true);
  const times=new Float32Array(buffer,8,frames);
  const ids=new Uint16Array(buffer,8+4*frames,count);
  const offsets=new Int16Array(buffer,8+4*frames+2*count);
  const original=mesh.geometry.getAttribute('position'),base=new Float32Array(count*3);
  const loVertex=Math.min(...ids),hiVertex=Math.max(...ids);
  for(let j=0;j<count;j++)base.set([original.getX(ids[j]),original.getY(ids[j]),original.getZ(ids[j])],j*3);
  let last=NaN;
  return phase=>{
    const t=Math.max(times[0],Math.min(times[frames-1],phase));
    if(last===t)return;last=t;
    let l=0,h=frames-1;
    while(h-l>1){const mid=(h+l)>>1;if(t<times[mid])h=mid;else l=mid;}
    const mix=(t-times[l])/Math.max(.000001,times[h]-times[l]);
    const stride=count*3,lo=l*stride,hi=h*stride;
    // The cuff solver installs the final shared writable buffer at rig setup.
    const p=mesh.geometry.getAttribute('position');
    for(let j=0;j<count;j++){
      const k=j*3;
      p.setXYZ(ids[j],
        base[k]+(offsets[lo+k]*(1-mix)+offsets[hi+k]*mix)*.0001,
        base[k+1]+(offsets[lo+k+1]*(1-mix)+offsets[hi+k+1]*mix)*.0001,
        base[k+2]+(offsets[lo+k+2]*(1-mix)+offsets[hi+k+2]*mix)*.0001);
    }
    const start=loVertex*3,end=(hiVertex+1)*3,pending=p.updateRanges[0];
    if(pending){
      const last=Math.max(end,pending.start+pending.count);
      pending.start=Math.min(start,pending.start);pending.count=last-pending.start;
    }else p.addUpdateRange(start,end-start);
    p.needsUpdate=true;
  };
}
