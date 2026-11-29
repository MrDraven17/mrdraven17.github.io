// Shoulder sling in metres. Both end eyes move with the real DSLR; all other
// particles persist in world space, including while the wearer changes heading.
const sections=28, rings=sections*2, perimeter=8;
const tau=Math.PI*2;
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const smooth=(a,b,v)=>{const n=clamp((v-a)/(b-a));return n*n*(3-2*n);};
const floorShape=[
  [-.095,.069,0],[-.132,.031,.022],[-.179,.002,.074],[-.212,.001,.176],
  [-.222,.001,.274],[-.171,.001,.343],[-.074,.001,.370],[.025,.001,.355],
  [.100,.001,.296],[.109,.001,.214],[.081,.001,.122],[.075,.020,.055],[.095,.069,0]
];
const crossSection=[[.90,1],[-.90,1],[-1,.49],[-1,-.49],[-.90,-1],[.90,-1],[1,-.49],[1,.49]];
const eyeX=.06815*1.19,eyeY=(.082-.0115)*1.04;
function outline(T,knots,radius,closed=true){
  const curve=new T.CatmullRomCurve3(knots.map(p=>new T.Vector3(...p)),closed,'centripetal');
  return new T.TubeGeometry(curve,closed?32:9,radius,6,closed);
}
function bandMaterial(T){
  const m=new T.MeshStandardMaterial({vertexColors:true,roughness:.91,metalness:.018});
  m.name='Carbon nylon twill · rose woven panel';
  m.onBeforeCompile=s=>{
    s.vertexShader='varying vec2 slingUV;\n'+s.vertexShader;
    s.vertexShader=s.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\nslingUV=uv;');
    s.fragmentShader='varying vec2 slingUV;\n'+s.fragmentShader;
    s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      // Filter fine warp / weft and the heavier edge stitch by pixel footprint.
      float warp=slingUV.x*34.+slingUV.y*690.;
      float weft=slingUV.x*18.-slingUV.y*495.;
      float yarn=sin(6.28318*warp)*(1.-smoothstep(.17,.58,fwidth(warp)))+
                 .6*sin(6.28318*weft)*(1.-smoothstep(.16,.55,fwidth(weft)));
      diffuseColor.rgb*=1.+yarn*.092;
      float margin=min(slingUV.x,1.-slingUV.x);
      float seam=(1.-smoothstep(.009,.041,abs(margin-.101)))*(1.-smoothstep(.035,.2,fwidth(slingUV.x)));
      float pick=slingUV.y*116.;
      float lock=mix(.37,.68+.32*cos(6.28318*pick),1.-smoothstep(.16,.54,fwidth(pick)));
      diffuseColor.rgb+=vec3(.050,.046,.042)*seam*lock;
    `);
  };
  return m;
}
function trim(T,rig){
  const steel=new T.MeshStandardMaterial({color:0x9c9d98,roughness:.43,metalness:.64});
  for(const direction of [-1,1]){
    // The original torus lies in YZ. This captive triangular ring lies across
    // that plane and wraps around the source eye's wire at its lower edge.
    const path=[[eyeX,eyeY+.004,-.001],[eyeX+.003,eyeY+.006,-.001],
      [.095,.072,-.001],[.095,.063,-.001],[eyeX+.003,eyeY-.004,-.001],[eyeX-.001,eyeY-.003,-.001]];
    const mesh=new T.Mesh(outline(T,path.map(([x,y,z])=>[x*direction,y,z]),.00165),steel);
    mesh.name='Captive split ring';rig.add(mesh);
  }
  const frame=outline(T,[[-.0125,.0020,-.0085],[.0125,.0020,-.0085],[.0143,.0020,-.0064],
    [.0143,.0020,.0072],[.0125,.0020,.0094],[-.0125,.0020,.0094],[-.0143,.0020,.0072],[-.0143,.0020,-.0064]],.00245);
  const bar=outline(T,[[-.013,.0012,0],[0,.003,0],[.013,.0012,0]],.0023,false);
  const acetal=new T.MeshStandardMaterial({color:0x292a2b,roughness:.59,metalness:.035});
  return [.14,.86].map(at=>{
    const slide=new T.Group();slide.name='Webbing length slide';slide.add(new T.Mesh(frame,acetal),new T.Mesh(bar,acetal));
    rig.add(slide);return {at:Math.round(at*rings),slide};
  });
}
export function makeShoulderStrap(T,rig){
  const V=()=>new T.Vector3(),nodes=Array.from({length:sections+1},V),prior=nodes.map(V);
  const lastEnds=[V(),V()],ends=[V(),V()],subEnds=[V(),V()];
  const floorCurve=new T.CatmullRomCurve3(floorShape.map(p=>new T.Vector3(...p)),false,'centripetal');
  const groundRest=floorCurve.getSpacedPoints(sections),rest=floorCurve.getLength()/sections;
  const inverseMass=nodes.map((_,i)=>i===0||i===sections?0:1/(.65+.49*Math.sin(Math.PI*i/sections)));
  const mesh=new T.BufferGeometry(),array=new Float32Array((rings+1)*perimeter*3),normals=new Float32Array(array.length);
  const xyz=new T.BufferAttribute(array,3).setUsage(T.DynamicDrawUsage),normal=new T.BufferAttribute(normals,3).setUsage(T.DynamicDrawUsage);
  const uv=[],colors=[],idx=[],c=new T.Color(),black=new T.Color('#303137'),rose=new T.Color('#c97f94'),selvedge=new T.Color('#1d2024');
  const halfWidths=[],halfThick=[];
  for(let i=0;i<=rings;i++){
    const u=i/rings,pad=smooth(.125,.255,u)*(1-smooth(.745,.875,u));
    halfWidths[i]=.0056+.0036*smooth(.018,.08,Math.min(u,1-u))+.0123*pad;
    halfThick[i]=.00155+.00115*pad;
    for(const [a,b] of crossSection){
      const pink=smooth(.327,.345,u)*(1-smooth(.571,.590,u));
      c.copy(black).lerp(rose,pink);
      if(u>.323 && u<.340 || u>.583&&u<.602)c.multiplyScalar(.77);
      if(b<-.51)c.multiplyScalar(.83);
      if(Math.abs(a)>.98)c.lerp(selvedge,.24+.44*(1-pink));
      colors.push(c.r,c.g,c.b);uv.push(a*.5+.5,u);
    }
    if(i<rings)for(let j=0;j<perimeter;j++){
      const a=i*perimeter+j,b=i*perimeter+(j+1)%perimeter;
      idx.push(a,b,a+perimeter,b,b+perimeter,a+perimeter);
    }
  }
  // Both cuff ends are sewn shut. End rings conceal the two tiny cap faces.
  for(const i of [0,rings])for(let j=1;j<perimeter-1;j++){
    const a=i*perimeter;if(i)idx.push(a,a+j,a+j+1);else idx.push(a,a+j+1,a+j);
  }
  mesh.setAttribute('position',xyz);mesh.setAttribute('normal',normal);
  mesh.setAttribute('uv',new T.Float32BufferAttribute(uv,2));mesh.setAttribute('color',new T.Float32BufferAttribute(colors,3));mesh.setIndex(idx);
  const web=new T.Mesh(mesh,bandMaterial(T));web.frustumCulled=false;
  web.name='Closed woven shoulder strap';rig.add(web);
  const adjusters=trim(T,rig);
  const inverse=new T.Matrix4(),inverseRotation=new T.Quaternion(),rigRot=new T.Quaternion(),basis=new T.Matrix4();
  const rootAt=V(),ax=V(),az=V(),front=V(),side=V(),preferred=V(),face=V(),tan=V(),point=V(),tmp=V();
  const probe=V(),a0=V(),a1=V(),rel=V(),wAxis=V(),nAxis=V(),tAxis=V();
  const hanging=Array.from({length:65},V),arc=new Float32Array(hanging.length);
  const guide=nodes.map(V),chord=V(),lugMid=V(),drop=new Float32Array(sections+1);
  const centers=Array.from({length:rings+1},V),floorAt=new Float32Array(sections+1);
  const limbs=Array.from({length:8},()=>({a:V(),d:V(),lengthSq:1,r0:0,r1:0}));
  const local=V(),heel=V(),toe=V();
  let lastTime=NaN,lastStep=0,ready=false,hipX=0,hipY=1,hipZ=0,ground=null,frontHold=0;
  let seatedClearance=0,tabTurn=0;
  function height(x,z){return ground?ground(x,z):rootAt.y;}
  function worldEnds(){
    rig.updateWorldMatrix(true,false);inverse.copy(rig.matrixWorld).invert();
    rigRot.setFromRotationMatrix(rig.matrixWorld);inverseRotation.copy(rigRot).invert();
    ends[0].set(-.095,.069,0).applyMatrix4(rig.matrixWorld);
    ends[1].set( .095,.069,0).applyMatrix4(rig.matrixWorld);
  }
  function layout(held){
    a0.copy(ends[0]);a1.copy(ends[1]);front.copy(az).multiplyScalar(.045);
    // The hanging U is reparameterised by arclength just like the floor loop.
    // A seek into any pose therefore starts with slack, without wound-up springs.
    for(let i=0;i<hanging.length;i++){
      const u=i/(hanging.length-1),s=Math.sin(Math.PI*u),v=hanging[i];
      v.lerpVectors(a0,a1,u);v.y-=s*(floorCurveLength*.471);
      v.addScaledVector(front,s*s).addScaledVector(ax,-.029*Math.sin(tau*u));
      if(i)arc[i]=arc[i-1]+v.distanceTo(hanging[i-1]);
    }
    let j=1;
    for(let i=0;i<=sections;i++){
      const u=i/sections,s=u*arc[arc.length-1];
      while(j<hanging.length-1&&arc[j]<s)j++;
      tmp.lerpVectors(hanging[j-1],hanging[j],(s-arc[j-1])/Math.max(.00001,arc[j]-arc[j-1]));
      const p=nodes[i];p.copy(groundRest[i]).applyMatrix4(rig.matrixWorld);
      if(i>0&&i<sections){
        const contact=smooth(.02,.14,Math.min(u,1-u));
        p.y+=(height(p.x,p.z)+.0041-p.y)*contact;
      }
      p.lerp(tmp,held);prior[i].copy(p);
    }
  }
  const floorCurveLength=rest*sections;
  function distancePair(i,j,length,soft=1){
    const a=nodes[i],b=nodes[j],dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z;
    const d=Math.sqrt(dx*dx+dy*dy+dz*dz);if(d<.000001)return;
    const wa=inverseMass[i],wb=inverseMass[j],correction=(d-length)*soft/(d*(wa+wb));
    const w1=correction*wa,w2=correction*wb;a.x+=w1*dx;a.y+=w1*dy;a.z+=w1*dz;b.x-=w2*dx;b.y-=w2*dy;b.z-=w2*dz;
  }
  function bodyCapsules(legs,aim){
    function segment(c,a,b,r0,r1){c.a.copy(a);c.d.subVectors(b,a);c.lengthSq=Math.max(.0001,c.d.lengthSq());c.r0=r0;c.r1=r1;}
    legs.forEach((leg,i)=>{
      segment(limbs[i*4],leg.hip,leg.knee,.112,.084);
      segment(limbs[i*4+1],leg.knee,leg.ankle,.089,.064);
      heel.set(0,-.046,.044).applyQuaternion(leg.rotation).add(leg.ankle);
      toe.set(0,-.060,-.155).applyQuaternion(leg.rotation).add(leg.ankle);
      segment(limbs[i*4+2],heel,toe,.075,.068);
      segment(limbs[i*4+3],leg.elbow,leg.wrist,.103+.027*aim,.080+.013*aim);
    });
  }
  function bodyContact(p,held){
    rel.copy(p).sub(rootAt);local.set(rel.dot(ax),rel.y,rel.dot(az));
    const y=local.y;
    if(held>.35 && y>hipY-.268 && y<hipY+.43){
      // The parka flares at its hem. While the camera is carried at the chest
      // the loop is on its front, even as the running torso changes direction.
      const chest=smooth(hipY+.035,hipY+.24,y),rx=.246-.029*chest,rz=.223-.026*chest,cz=.024;
      const x=local.x-hipX,z=local.z-hipZ-cz;
      const radial=Math.sqrt(x*x/(rx*rx)+z*z/(rz*rz));
      if(radial<1){
        const frontBias=smooth(-.025,.077,z);
        const frontWeight=smooth(.22,.75,frontHold)*(frontBias+(1-frontBias)*smooth(.78,.97,frontHold));
        const outward=radial>.0001?1/radial-1:0;
        const frontZ=rz*Math.sqrt(Math.max(0,1-x*x/(rx*rx)))-z;
        local.x+=x*outward*(1-frontWeight);
        local.z+=z*outward*(1-frontWeight)+frontZ*frontWeight;
      }
    }
    for(const c of limbs){
      if(y>Math.max(c.a.y,c.a.y+c.d.y)+c.r0+.02 || y<Math.min(c.a.y,c.a.y+c.d.y)-c.r0-.02)continue;
      const xx=local.x-c.a.x,yy=local.y-c.a.y,zz=local.z-c.a.z;
      const along=clamp((xx*c.d.x+yy*c.d.y+zz*c.d.z)/c.lengthSq);
      const dx=xx-c.d.x*along,dy=yy-c.d.y*along,dz=zz-c.d.z*along;
      const boot=c===limbs[2]||c===limbs[6];
      const r=c.r0+(c.r1-c.r0)*along+(boot?.040*seatedClearance:0),d=Math.hypot(dx,dy,dz);
      if(d>=r||d<.00001)continue;
      // While the feet uncross, the loop lies in front of the high boot upper.
      // Slide around the toe instead of taking the nearest route through its back.
      if(boot&&seatedClearance>.01&&dz>-.028){
        const front=Math.sqrt(Math.max(0,r*r-dx*dx-dy*dy));
        local.z+=Math.max(0,front-dz)*seatedClearance;continue;
      }
      const factor=r/d-1;local.x+=dx*factor;local.y+=dy*factor;local.z+=dz*factor;
    }
    p.copy(rootAt).addScaledVector(ax,local.x).addScaledVector(az,local.z);p.y=rootAt.y+local.y;
  }
  function caseContact(p){
    probe.copy(p).applyMatrix4(inverse);
    const x=probe.x,y=probe.y,z=probe.z;
    if(Math.abs(x)<.091&&y>-.003&&y<.114&&z>-.039&&z<.042){
      const mx=.091-Math.abs(x),my=Math.min(y+.003,.114-y),mz=Math.min(z+.039,.042-z);
      if(mx<my && mx<mz)probe.x=x<0?-.091:.091;
      else if(my<mz)probe.y=y<.055?-.003:.114;
      else probe.z=z<.001?-.039:.042;
      p.copy(probe).applyMatrix4(rig.matrixWorld);
    }else if(z>.036&&z<.119){
      const dy=y-.0465,r=Math.hypot(x,dy),rad=.042;
      if(r<rad){const s=rad/Math.max(.0001,r);probe.x=x*s;probe.y=.0465+dy*s;p.copy(probe).applyMatrix4(rig.matrixWorld);}
    }
  }
  function contacts(held){
    for(let i=1;i<sections;i++){
      const p=nodes[i];
      const beforeX=p.x,beforeY=p.y,beforeZ=p.z;
      bodyContact(p,held);
      // During the side-to-chest transfer, clothing yields where it meets the
      // rigidly held camera. A broad coat proxy cannot pull the sewn tabs away
      // from the lugs or impart the motion of the hand to the whole loop.
      const transfer=smooth(.025,.33,frontHold)*(1-smooth(.64,.985,frontHold));
      const yieldAtLug=transfer*(1-smooth(.018,.16,Math.min(i,sections-i)*rest));
      p.x+=(beforeX-p.x)*yieldAtLug;p.y+=(beforeY-p.y)*yieldAtLug;p.z+=(beforeZ-p.z)*yieldAtLug;
      caseContact(p);
      // Correct interpenetration without turning a coat/boot correction into
      // a spurious outward velocity on the next Verlet step.
      const old=prior[i];old.x+=(p.x-beforeX)*.92;old.y+=(p.y-beforeY)*.92;old.z+=(p.z-beforeZ)*.92;
      const floor=floorAt[i]+.0045;
      if(p.y<floor){p.y=floor;const before=prior[i];before.x+=(p.x-before.x)*.46;before.z+=(p.z-before.z)*.46;}
    }
  }
  function limitSpan(i,j){
    const max=rest*(j-i)*1.003;
    if(nodes[i].distanceToSquared(nodes[j])>max*max)distancePair(i,j,max);
  }
  function suspendedShape(){
    const a=subEnds[0],b=subEnds[1];
    chord.subVectors(b,a);chord.y=0;
    const r=Math.max(.013,chord.length()*.5),arc=Math.PI*r,straight=(floorCurveLength-arc)*.5;
    chord.normalize();lugMid.lerpVectors(a,b,.5);
    for(let i=0;i<=sections;i++){
      const s=i*rest,p=guide[i];let across;
      if(s<=straight){across=-r;drop[i]=s;}
      else if(s>=straight+arc){across=r;drop[i]=floorCurveLength-s;}
      else{const angle=(s-straight)/r;across=-r*Math.cos(angle);drop[i]=straight+r*Math.sin(angle);}
      p.copy(lugMid).addScaledVector(chord,across);p.y+=(b.y-a.y)*across/(2*r)-drop[i];
      p.addScaledVector(az,.054*frontHold*Math.sin(Math.PI*i/sections));
    }
  }
  function preserveLoop(stiffness){
    // Wide padded webbing resists turning inside-out. Keep its two descending
    // runs separated across the lugs, while allowing the entire U to swing.
    for(let i=1;i<sections/2-1;i++){
      const j=sections-i,a=nodes[i],b=nodes[j];
      const separation=(b.x-a.x)*chord.x+(b.z-a.z)*chord.z;
      const min=(guide[j].x-guide[i].x)*chord.x+(guide[j].z-guide[i].z)*chord.z;
      const push=.5*Math.max(0,.54*min-separation)*stiffness;
      a.addScaledVector(chord,-push);b.addScaledVector(chord,push);
    }
    for(let i=1;i<sections;i++){
      const maxHeight=guide[i].y+drop[i]*.43+.015;
      if(nodes[i].y>maxHeight)nodes[i].y-=(nodes[i].y-maxHeight)*stiffness*.67;
    }
  }
  function advance(dt,held){
    const displacement=Math.max(lastEnds[0].distanceTo(ends[0]),lastEnds[1].distanceTo(ends[1]));
    const steps=Math.max(1,Math.ceil(dt*105),Math.min(9,Math.ceil(displacement/.022))),h=dt/steps;
    const maxStep=h*Math.min(6.2,3.4+displacement/dt*.65);
    // Internal webbing friction follows the lugs during steady translation.
    const carried=smooth(.75,1,held)*(1-Math.exp(-3.65*h))*.88/(2*steps);
    const followX=carried*(ends[0].x+ends[1].x-lastEnds[0].x-lastEnds[1].x);
    const followZ=carried*(ends[0].z+ends[1].z-lastEnds[0].z-lastEnds[1].z);
    for(let step=1;step<=steps;step++){
      const alpha=step/steps;
      subEnds[0].lerpVectors(lastEnds[0],ends[0],alpha);subEnds[1].lerpVectors(lastEnds[1],ends[1],alpha);
      nodes[0].copy(subEnds[0]);nodes[sections].copy(subEnds[1]);
      suspendedShape();
      // Verlet acceleration follows world gravity while anchor motion introduces
      // linear and angular inertia. Air and webbing friction dissipate that motion.
      const hanging=smooth(.15,.83,held),spring=(13+7*frontHold)*h*h*hanging;
      const damp=Math.exp(-3.65*h)*(lastStep>0?Math.min(2,h/lastStep):1),g=-9.81*h*h;
      lastStep=h;
      for(let i=1;i<sections;i++){
        const p=nodes[i],before=prior[i],target=guide[i],dx=(p.x-before.x)*damp,dy=(p.y-before.y)*damp,dz=(p.z-before.z)*damp;
        before.copy(p);p.x+=dx+followX+(target.x-p.x)*spring;p.y+=dy+g+(target.y-p.y)*spring;p.z+=dz+followZ+(target.z-p.z)*spring;
        floorAt[i]=p.y<rootAt.y+.64?height(p.x,p.z):rootAt.y-.3;
      }
      for(let pass=0;pass<11;pass++){
        if(pass%2){for(let i=sections-1;i>=0;i--)distancePair(i,i+1,rest);}
        else for(let i=0;i<sections;i++)distancePair(i,i+1,rest);
        if(pass%2===0){
          for(let i=1;i<sections;i++){limitSpan(0,i);limitSpan(i,sections);}
          for(let i=0;i<=sections-4;i++)limitSpan(i,i+4);
        }
        if(pass%3===1){
          for(let i=0;i<sections-1;i++){
            if(nodes[i].distanceToSquared(nodes[i+2])<(1.88*rest)**2)distancePair(i,i+2,rest*1.88,.46);
          }
          if(hanging>.001)preserveLoop(hanging*.43);
          contacts(held);
        }
      }
      contacts(held);
      // Tension is the last solve. Especially if the two hands move around the
      // camera in one 30 Hz frame, a deep sleeve contact cannot stretch nylon.
      const transfer=smooth(.025,.33,frontHold)*(1-smooth(.64,.985,frontHold));
      let stretched=0;
      for(let i=0;i<sections;i++)stretched+=nodes[i].distanceTo(nodes[i+1]);
      if(transfer>.008||stretched>floorCurveLength*1.065){
        for(let pass=0;pass<8;pass++){
          for(let i=0;i<=sections-4;i++)limitSpan(i,i+4);
          for(let i=1;i<sections;i++){limitSpan(0,i);limitSpan(i,sections);}
          if(pass%2){for(let i=sections-1;i>=0;i--)distancePair(i,i+1,rest);}
          else for(let i=0;i<sections;i++)distancePair(i,i+1,rest);
        }
      }
      // During pickup the loose loop still rests on the earth. The short tabs
      // can ride over the edge of the seated cuff without moving their eyes.
      if(held<.55)contacts(held);
      for(let i=1;i<sections;i++){
        const b=prior[i],p=nodes[i];tmp.subVectors(p,b);
        const len=tmp.length();if(len>maxStep)b.copy(p).addScaledVector(tmp,-maxStep/len);
      }
    }
  }
  function buildSurface(){
    for(let i=0;i<=sections;i++){centers[i*2].copy(nodes[i]);if(i===sections)break;
      const p=nodes[i],q=nodes[i+1],prev=nodes[Math.max(0,i-1)],next=nodes[Math.min(sections,i+2)];
      centers[2*i+1].lerpVectors(p,q,.5).addScaledVector(p,.0625).addScaledVector(q,.0625).addScaledVector(prev,-.0625).addScaledVector(next,-.0625);
    }
    // The short sewn tail turns out of the right ring as the camera passes
    // the folded knee. Its end remains captured by the same metal link.
    for(let back=1;back<4;back++){
      const bend=Math.sin(Math.PI*back/4)*(1-smooth(.01,.080,back*rest*.5));
      centers[rings-back].addScaledVector(ax,-tabTurn*bend);
    }
    side.set(0,0,1).applyQuaternion(rigRot);
    for(let i=0;i<=rings;i++){
      const center=centers[i],w=halfWidths[i],h=halfThick[i];
      tan.subVectors(centers[Math.min(rings,i+1)],centers[Math.max(0,i-1)]).normalize();
      side.addScaledVector(tan,-side.dot(tan));
      if(side.lengthSq()<1e-8)side.copy(ax).addScaledVector(tan,-ax.dot(tan));
      if(side.lengthSq()<1e-8)side.copy(az).addScaledVector(tan,-az.dot(tan));
      side.normalize();
      const floor=center.y<rootAt.y+.63?height(center.x,center.z):rootAt.y-.3;
      const inAir=smooth(.018,.115,center.y-floor);
      preferred.set(-tan.z,0,tan.x);
      if(preferred.lengthSq()<.00001)preferred.copy(side);else preferred.normalize();
      if(preferred.dot(side)<0)preferred.negate();
      tmp.copy(ax).addScaledVector(tan,-ax.dot(tan));
      if(tmp.lengthSq()<.0001)tmp.copy(az).addScaledVector(tan,-az.dot(tan));
      if(tmp.lengthSq()>.0001){tmp.normalize();if(tmp.dot(side)<0)tmp.negate();preferred.lerp(tmp,inAir*.82);}
      side.lerp(preferred,inAir*.27+(1-inAir)*.97).normalize();
      face.crossVectors(tan,side).normalize();
      point.copy(center);
      if(center.y<floor+.045){
        const leftFloor=height(center.x-side.x*w,center.z-side.z*w),rightFloor=height(center.x+side.x*w,center.z+side.z*w);
        point.y=Math.max(point.y,Math.max(leftFloor,rightFloor)+Math.abs(side.y)*w+Math.abs(face.y)*h+.00065);
      }
      point.applyMatrix4(inverse);wAxis.copy(side).applyQuaternion(inverseRotation);nAxis.copy(face).applyQuaternion(inverseRotation);tAxis.copy(tan).applyQuaternion(inverseRotation);
      for(let j=0;j<perimeter;j++){
        const [x,y]=crossSection[j],idx=(i*perimeter+j)*3;
        tmp.copy(point).addScaledVector(wAxis,x*w).addScaledVector(nAxis,y*h).toArray(array,idx);
        const edge=Math.abs(x)>.98;
        tmp.copy(nAxis).multiplyScalar(edge?y*.38:y).addScaledVector(wAxis,edge?x:x*.085).normalize().toArray(normals,idx);
      }
      for(const {at,slide} of adjusters)if(i===at){
        slide.position.copy(point);basis.makeBasis(wAxis,nAxis,tAxis);slide.quaternion.setFromRotationMatrix(basis);
      }
    }
    xyz.needsUpdate=true;normal.needsUpdate=true;
  }
  return function update(held,time,delta,mode,root,hx,hy,hz,cradle,legs){
    worldEnds();const re=root.matrixWorld.elements;rootAt.set(re[12],re[13],re[14]);ax.set(re[0],re[1],re[2]).normalize();az.set(re[8],re[9],re[10]).normalize();
    hipX=hx;hipY=hy;hipZ=hz;ground=mode.groundHeight;frontHold=cradle;bodyCapsules(legs,clamp(mode.aim||0));
    seatedClearance=mode.manual?0:1-smooth(.65,.88,hy);
    tabTurn=.022*seatedClearance*smooth(.02,.15,held)*(1-smooth(.42,.68,held));
    const flat=held<.0001;
    const jump=!ready||mode.instant||time<lastTime-.001||time-lastTime>.20||ends[0].distanceToSquared(lastEnds[0])>.64;
    // Duplicate renders, tab resumption and lab seeks cannot inject an impulse.
    if(jump||flat){
      layout(held);
      if(!flat){
        for(let i=1;i<sections;i++)floorAt[i]=height(nodes[i].x,nodes[i].z);
        for(let pass=0;pass<6;pass++){for(let i=0;i<sections;i++)distancePair(i,i+1,rest);contacts(held);}
        for(let i=0;i<=sections;i++)prior[i].copy(nodes[i]);
      }
      for(let j=0;j<2;j++)lastEnds[j].copy(ends[j]);lastStep=0;
    }
    else if(time>lastTime+.00001 && delta>0){
      advance(Math.min(.075,delta),held);
    }
    nodes[0].copy(ends[0]);nodes[sections].copy(ends[1]);
    lastEnds[0].copy(ends[0]);lastEnds[1].copy(ends[1]);lastTime=time;ready=true;
    buildSurface();
  };
}

