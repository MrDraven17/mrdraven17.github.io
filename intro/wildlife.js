// Life in the valley air: flocks crossing before the far range, butterflies over the
// meadow, and now and then leaves and grass carried on the wind.
// Three instanced meshes, a handful of triangles each. Wings fold in the vertex shader;
// everything else is a few dozen matrices written into existing buffers each frame.
const TAU=Math.PI*2;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const smooth=(a,b,v)=>{const t=clamp((v-a)/(b-a),0,1);return t*t*(3-2*t);};
const turn=(from,to)=>Math.atan2(Math.sin(to-from),Math.cos(to-from));

// Each triangle list is [x,y,z, span, chord, side] per vertex. `span` runs 0..1 from the
// wing root to its tip and is -1 on a body; `side` is -1 or 1 on a wing and 0 on a body.
function shape(T,vertices){
  const position=[],uv=[],side=[];
  for(const [x,y,z,u,v,s] of vertices){position.push(x,y,z);uv.push(u,v);side.push(s);}
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(position,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setAttribute('aSide',new T.Float32BufferAttribute(side,1));
  return g;
}
function mirrored(triangles,reach,chord){
  const out=[];
  for(const s of [1,-1])for(const tri of triangles){
    const corners=tri.map(([x,z])=>[s*x,0,z,Math.min(1,Math.hypot(x,z*.35)/reach),(z-chord[0])/(chord[1]-chord[0]),s]);
    out.push(...(s>0?corners:corners.reverse()));
  }
  return out;
}
function birdShape(T){
  const r1=[.05,.13],r2=[.05,-.07],e1=[.38,.16],e2=[.38,-.04],tip=[.90,-.07],trail=[.62,-.11];
  const wings=mirrored([[r1,e1,r2],[r2,e1,e2],[e1,tip,e2],[e2,tip,trail]],.9,[-.11,.16]);
  // The body is drawn twice: from above, and as a profile with neck and tail so that a
  // bird crossing the view side-on still reads as a bird.
  const profile=[[.012,.50],[.05,.36],[.045,.12],[.075,-.08],[.03,-.44],[-.05,-.14],[-.05,.10],[-.012,.34]];
  const body=[[0,0,.40],[.065,0,.04],[0,0,-.30],[0,0,.40],[0,0,-.30],[-.065,0,.04],[0,0,-.26],[.10,0,-.47],[-.10,0,-.47]];
  for(let i=1;i<profile.length-1;i++)for(const [y,z] of [profile[0],profile[i],profile[i+1]])body.push([0,y,z]);
  for(let i=0;i<body.length;i++){const [x,y,z]=body[i];body[i]=[x,y,z,-1,.5,0];}
  return shape(T,[...wings,...body]);
}
function butterflyShape(T){
  const o=[.004,0],a=[.03,.07],b=[.085,.066],c=[.092,.02],notch=[.058,-.004],d=[.078,-.046],e=[.022,-.058];
  const wings=mirrored([[o,a,b],[o,b,c],[o,c,notch],[o,notch,d],[o,d,e]],.1,[-.06,.07]);
  const body=[[0,-.002,.04],[.006,-.002,0],[0,-.002,-.046],[0,-.002,.04],[0,-.002,-.046],[-.006,-.002,0]]
    .map(([x,y,z])=>[x,y,z,-1,.5,0]);
  return shape(T,[...wings,...body]);
}
function leafShape(T){
  // A folded kite: chord 0 along the midrib, 1 at the edge.
  const tail=[0,0,-.5,0,0,0],tip=[0,0,.5,1,0,0],right=[.26,.07,.05,.55,1,0],left=[-.26,.07,.05,.55,1,0];
  return shape(T,[tail,right,tip,tail,tip,left]);
}

export function createWildlife(T,scene,common,grade,output,ground,roadX,roadWidth){
  const low=matchMedia('(max-width:700px)').matches;
  let seed=40917;
  const rnd=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;};
  const span=(a,b)=>a+(b-a)*rnd();
  const dummy=new T.Object3D();dummy.rotation.order='YXZ';
  const view=new T.Vector3(),tint=new T.Color();
  const group=new T.Group();group.name='Birds, butterflies and windblown leaves';scene.add(group);

  function material(pattern,elbow,warm){
    return new T.ShaderMaterial({side:T.DoubleSide,
      uniforms:{...common,uWarm:{value:warm},uElbow:{value:elbow},uPattern:{value:pattern}},
      vertexShader:`
        attribute float aSide;attribute vec2 aFlap;uniform float uElbow;
        varying vec3 vWorld;varying float vDepth;varying vec3 vPaint;varying vec2 vUv;varying float vLit;
        void main(){
          vUv=uv;vec3 p=position;vec3 n=vec3(0.,1.,0.);
          if(aSide!=0.){
            // A wing hinges at the body and again at the elbow.
            float reach=abs(p.x),inner=min(reach,uElbow),outer=max(0.,reach-uElbow);
            float a=aFlap.x,b=aFlap.x+aFlap.y;
            p.x=aSide*(inner*cos(a)+outer*cos(b));
            p.y+=inner*sin(a)+outer*sin(b);
            float fold=outer>0.?b:a;n=vec3(-aSide*sin(fold),cos(fold),0.);
          }
          vec4 w=modelMatrix*instanceMatrix*vec4(p,1.);
          vLit=.74+.38*abs(dot(normalize(mat3(instanceMatrix)*n),vec3(-.51,.77,.38)));
          vPaint=instanceColor;vWorld=w.xyz;
          vec4 v=viewMatrix*w;vDepth=max(0.,-v.z);gl_Position=projectionMatrix*v;
        }`,
      fragmentShader:`
        ${grade}
        uniform float uPattern;varying vec3 vPaint;varying vec2 vUv;varying float vLit;
        void main(){
          vec3 paint=vPaint;
          if(uPattern<.5){
            // Bird: dark primaries, a slightly paler mantle.
            paint*=vUv.x<0.?.88:mix(1.16,.72,smoothstep(.42,1.,vUv.x));
          }else if(uPattern<1.5){
            // Butterfly: an inked margin, one eye spot, a dark body.
            float margin=smoothstep(.66,.92,vUv.x+.07*sin(vUv.y*11.));
            float spot=1.-smoothstep(.055,.095,distance(vUv,vec2(.6,.66)));
            paint=mix(paint,paint*vec3(.20,.18,.19),max(margin*.88,spot*.72));
            paint=mix(paint,paint*1.16,(1.-smoothstep(.1,.5,vUv.x))*.5);
            if(vUv.x<0.)paint=vec3(.085,.08,.075);
          }else{
            // Leaf: lighter towards the edge, darker along the midrib and at the stalk.
            paint*=mix(.80,1.10,vUv.y)*mix(.86,1.04,smoothstep(0.,.5,vUv.x));
          }
          gl_FragColor=vec4(grade(paint*vLit),1.);
          ${output}
        }`});
  }
  function flight(geometry,count,pattern,elbow,warm,name){
    const flap=new T.InstancedBufferAttribute(new Float32Array(count*2),2);
    flap.setUsage(T.DynamicDrawUsage);geometry.setAttribute('aFlap',flap);
    const mesh=new T.InstancedMesh(geometry,material(pattern,elbow,warm),count);
    mesh.name=name;mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.instanceMatrix.array.fill(0);
    for(let i=0;i<count;i++)mesh.setColorAt(i,tint.set('#444'));
    group.add(mesh);
    return {mesh,flap:flap.array,flapAttribute:flap,matrix:mesh.instanceMatrix.array};
  }
  function place(target,i,x,y,z,pitch,yaw,roll,sx,sy=sx,sz=sx){
    dummy.position.set(x,y,z);dummy.rotation.set(pitch,yaw,roll);dummy.scale.set(sx,sy,sz);
    dummy.updateMatrix();dummy.matrix.toArray(target.matrix,i*16);
  }
  const vanish=(target,i)=>target.matrix.fill(0,i*16,i*16+16);

  // ---------------------------------------------------------------- birds
  const PER=low?8:11,FLOCKS=2;
  const birds=flight(birdShape(T),PER*FLOCKS,0,.38,.16,'Flocks before the far range');
  const feather=['#353d41','#3f4649','#2f3a40','#4a4f4e','#3a4144'];
  for(let i=0;i<PER*FLOCKS;i++)birds.mesh.setColorAt(i,tint.set(feather[i%feather.length]));
  const flocks=Array.from({length:FLOCKS},()=>({active:false,u:0,duration:1,ax:0,az:0,bx:0,bz:0,cx:0,cz:0,alt:0,y:0,count:0,phase:0,lean:1,size:1}));
  let nextFlock=5,lifted=false,birdsDirty=false;
  function launch(f,camera){
    camera.getWorldDirection(view);
    const n=Math.hypot(view.x,view.z)||1,dx=view.x/n,dz=view.z/n;
    // An oblique crossing: far away on one side of the view, nearer on the other (or the
    // reverse), so the flock is seen three-quarters on and its wings read as strokes.
    const s=rnd()<.5?-1:1,ox=camera.position.x,oz=camera.position.z;
    const at=(angle,r,out)=>{const c=Math.cos(angle),n=Math.sin(angle);f[out+'x']=ox+(dx*c-dz*n)*r;f[out+'z']=oz+(dx*n+dz*c)*r;};
    const far=rnd()<.5?'a':'b',near=far==='a'?'b':'a';
    at(-s*span(.62,.85),span(72,84),far);at(s*span(1.25,1.45),span(36,44),near);at(s*span(.05,.3),span(54,62),'c');
    f.alt=camera.position.y+span(5.5,9.5);
    f.count=Math.round(span(low?4:5,PER));f.phase=span(0,TAU);f.lean=rnd()<.5?-1:1;f.size=span(.92,1.12);
    const length=Math.hypot(f.cx-f.ax,f.cz-f.az)+Math.hypot(f.bx-f.cx,f.bz-f.cz);
    f.duration=length*.86/span(4.2,5.2);
    f.u=0;f.y=Math.max(f.alt,ground(f.ax,f.az)+5.5);f.active=true;
    return f;
  }
  function flyBirds(dt,time,p,camera){
    nextFlock-=dt;
    if(p<.5)lifted=false;
    else if(p>.8&&!lifted){
      // As the fog lifts, a flock should be on its way across the newly visible range.
      lifted=true;
      let coming=false;for(const f of flocks)if(f.active&&f.u<.45)coming=true;
      if(!coming)nextFlock=Math.min(nextFlock,.5);
    }
    if(nextFlock<=0){
      const free=!flocks[0].active?flocks[0]:!flocks[1].active?flocks[1]:null;
      if(free){launch(free,camera);nextFlock=free.duration*.6+span(12,30);}
      else nextFlock=4;
    }
    for(let k=0;k<FLOCKS;k++){
      const f=flocks[k];
      if(!f.active)continue;
      birdsDirty=true;
      f.u+=dt/f.duration;
      if(f.u>=1){f.active=false;for(let i=0;i<PER;i++)vanish(birds,k*PER+i);continue;}
      const u=f.u,v=1-u;
      const px=v*v*f.ax+2*u*v*f.cx+u*u*f.bx,pz=v*v*f.az+2*u*v*f.cz+u*u*f.bz;
      const tx=v*(f.cx-f.ax)+u*(f.bx-f.cx),tz=v*(f.cz-f.az)+u*(f.bz-f.cz);
      const yaw=Math.atan2(tx,tz),fx=Math.sin(yaw),fz=Math.cos(yaw),rx=fz,rz=-fx;
      const wanted=Math.max(f.alt+1.1*Math.sin(u*7+f.phase),ground(px,pz)+5.5);
      f.y+=(wanted-f.y)*(1-Math.exp(-.8*dt));
      // The formation breathes between a V and a trailing echelon.
      const loose=.5+.5*Math.sin(time*.17+f.phase),show=smooth(0,.05,u)*(1-smooth(.95,1,u));
      for(let i=0;i<PER;i++){
        const id=k*PER+i;
        if(i>=f.count){vanish(birds,id);continue;}
        const rank=Math.ceil(i/2),sign=i%2?1:-1;
        const back=(rank*1.5)*(1-loose)+(i*1.15)*loose+.35*Math.sin(time*.37+i*1.3+f.phase);
        const lat=(sign*rank*1.2)*(1-loose)+f.lean*(i*.8-.02*i*i)*loose+.45*Math.sin(time*.5+i*2.1+f.phase);
        const beat=time*(13.2+(i*37%5)*.45)+i*1.9+f.phase;
        const glide=smooth(.62,.9,Math.sin(time*.21+i*1.3+f.phase)),reach=.52*(1-.82*glide);
        birds.flap[id*2]=.10+.10*glide+reach*Math.sin(beat);
        birds.flap[id*2+1]=.55*reach*Math.sin(beat-1.15)-.10*(1-glide);
        place(birds,id,px-fx*back+rx*lat,f.y-.1*rank+.35*Math.sin(time*.6+i*1.7+f.phase)-.05*Math.sin(beat),pz-fz*back+rz*lat,
          -.04,yaw+.06*Math.sin(time*.4+i),.13*Math.sin(time*.5+i*2.1+f.phase),f.size*show*(.92+.16*((i*29%7)/6)));
      }
    }
    if(birdsDirty){birds.mesh.instanceMatrix.needsUpdate=true;birds.flapAttribute.needsUpdate=true;birdsDirty=flocks[0].active||flocks[1].active;}
  }

  // ---------------------------------------------------------------- butterflies
  const B=low?7:10,FLY=0,LAND=1,PERCH=2,FLEE=3;
  const moths=flight(butterflyShape(T),B,1,9,.06,'Meadow butterflies');
  const wingColours=['#f3eeda','#ecc94c','#e08a3a','#7da7d6','#b79ad6','#ea948c','#f0d98a','#93c7c0'];
  const bp=new Float32Array(B*3),bv=new Float32Array(B*3),bt=new Float32Array(B*3),bh=new Float32Array(B*2);
  const state=new Uint8Array(B),wait=new Float32Array(B),phase=new Float32Array(B),grown=new Float32Array(B);
  const facing=new Float32Array(B),size=new Float32Array(B),pace=new Float32Array(B);
  const onGrass=(x,z)=>Math.abs(x-roadX(z))>roadWidth(z)+.25&&ground(x,z)>-.2;
  function wander(i){
    const a=span(0,TAU),r=span(.6,3.1),x=bh[i*2]+Math.cos(a)*r,z=bh[i*2+1]+Math.sin(a)*r;
    bt[i*3]=x;bt[i*3+1]=ground(x,z)+span(.7,1.7);bt[i*3+2]=z;state[i]=FLY;wait[i]=span(2.4,5);
  }
  function settle(i){
    for(let tries=0;tries<5;tries++){
      const a=span(0,TAU),r=span(.3,2),x=bh[i*2]+Math.cos(a)*r,z=bh[i*2+1]+Math.sin(a)*r;
      if(!onGrass(x,z))continue;
      bt[i*3]=x;bt[i*3+1]=ground(x,z)+span(.56,.8);bt[i*3+2]=z;state[i]=LAND;wait[i]=7;return;
    }
    wander(i);
  }
  function rehome(i,cx,cz,yaw,near,far){
    let x=cx,z=cz;
    for(let tries=0;tries<6;tries++){
      const a=yaw+span(-1.25,1.25),r=span(near,far);
      x=cx+Math.sin(a)*r;z=cz+Math.cos(a)*r;
      if(onGrass(x,z))break;
    }
    bh[i*2]=x;bh[i*2+1]=z;
    bp[i*3]=x;bp[i*3+1]=ground(x,z)+span(.7,1.4);bp[i*3+2]=z;
    bv[i*3]=bv[i*3+1]=bv[i*3+2]=0;grown[i]=0;facing[i]=span(0,TAU);wander(i);
  }
  for(let i=0;i<B;i++){
    moths.mesh.setColorAt(i,tint.set(wingColours[i%wingColours.length]));
    phase[i]=span(0,TAU);size[i]=span(1.2,1.6);pace[i]=span(.8,1.3);
    const z=-1.5-i*(13/B)-span(0,1.2);
    rehome(i,roadX(z),z,i%2?Math.PI/2:-Math.PI/2,1.4,4.6);
  }
  function startle(i,fromX,fromZ){
    const x=bp[i*3]-fromX,z=bp[i*3+2]-fromZ,d=Math.hypot(x,z)||1;
    bv[i*3]=x/d*2.3;bv[i*3+1]=1.5;bv[i*3+2]=z/d*2.3;
    // Its patch of meadow moves a little away from whoever came by.
    bh[i*2]+=x/d*1.6;bh[i*2+1]+=z/d*1.6;
    state[i]=FLEE;wait[i]=span(.9,1.4);
  }
  function flyButterflies(dt,time,p,player,camera,cat){
    const show=smooth(.24,.40,p);
    if(show<=0){
      if(moths.shown){moths.matrix.fill(0);moths.mesh.instanceMatrix.needsUpdate=true;moths.shown=false;}
      return;
    }
    moths.shown=true;
    camera.getWorldDirection(view);
    const ahead=Math.atan2(view.x,view.z);
    for(let i=0;i<B;i++){
      const j=i*3;
      let x=bp[j],y=bp[j+1],z=bp[j+2];
      const fromPlayer=Math.hypot(x-player.x,z-player.z);
      if(fromPlayer>16){rehome(i,player.x,player.z,ahead,5,10.5);x=bp[j];y=bp[j+1];z=bp[j+2];}
      grown[i]=Math.min(1,grown[i]+dt/.8);
      if(state[i]!==FLEE){
        if(fromPlayer<(state[i]===PERCH?1.55:1.15)&&Math.abs(y-player.y-.8)<2)startle(i,player.x,player.z);
        else if(cat&&Math.hypot(x-cat.x,z-cat.z)<.8&&y-cat.y<1.1)startle(i,cat.x,cat.z);
      }
      let wing,pitch=-.35,roll=.25*Math.sin(time*4.1+phase[i]);
      if(state[i]===PERCH){
        wait[i]-=dt;if(wait[i]<=0)wander(i);
        // At rest the wings open and close slowly.
        wing=.80+.50*Math.sin(time*1.7+phase[i]);pitch=-.28;roll=0;
      }else if(state[i]===FLEE){
        const drag=Math.exp(-1.3*dt);
        x+=bv[j]*dt;y+=bv[j+1]*dt;z+=bv[j+2]*dt;
        bv[j]*=drag;bv[j+1]*=drag;bv[j+2]*=drag;
        wait[i]-=dt;if(wait[i]<=0)wander(i);
        wing=.30+1.0*Math.sin(time*34+phase[i]);
      }else{
        const landing=state[i]===LAND;
        const tx=bt[j]-x,ty=bt[j+1]-y,tz=bt[j+2]-z,far=Math.hypot(tx,ty,tz)||1e-4;
        const speed=landing?Math.min(.6,.25+far):pace[i],ease=1-Math.exp(-2.4*dt);
        bv[j]+=(tx/far*speed-bv[j])*ease;bv[j+1]+=(ty/far*speed-bv[j+1])*ease;bv[j+2]+=(tz/far*speed-bv[j+2])*ease;
        // An erratic path: side slips and a bob with each wingbeat, calmer on approach.
        const loose=landing?clamp(far*1.2,0,1):1;
        const slip=(.45*Math.sin(time*4.1+phase[i])+.3*Math.sin(time*6.7+phase[i]*2.3))*loose;
        const flat=Math.hypot(bv[j],bv[j+2])||1e-4;
        x+=(bv[j]-bv[j+2]/flat*slip)*dt;z+=(bv[j+2]+bv[j]/flat*slip)*dt;
        y+=(bv[j+1]+.38*Math.sin(time*8.3+phase[i])*loose)*dt;
        wait[i]-=dt;
        if(landing){if(far<.05){x=bt[j];y=bt[j+1];z=bt[j+2];state[i]=PERCH;wait[i]=span(3.5,9);}else if(wait[i]<=0)wander(i);}
        else if(far<.3||wait[i]<=0){if(rnd()<.42)settle(i);else wander(i);}
        wing=.30+1.0*Math.sin(time*(24+pace[i]*4)+phase[i]);
      }
      const floor=ground(x,z)+.12;if(y<floor)y=floor;
      bp[j]=x;bp[j+1]=y;bp[j+2]=z;
      if(state[i]!==PERCH&&Math.hypot(bv[j],bv[j+2])>.08)
        facing[i]+=turn(facing[i],Math.atan2(bv[j],bv[j+2]))*(1-Math.exp(-6*dt));
      moths.flap[i*2]=wing;
      place(moths,i,x,y,z,pitch,facing[i],roll,size[i]*grown[i]*show);
    }
    moths.mesh.instanceMatrix.needsUpdate=true;moths.flapAttribute.needsUpdate=true;
  }

  // ---------------------------------------------------------------- leaves and grass on the wind
  const D=low?16:26,windX=.88,windZ=.47;
  const drift=flight(leafShape(T),D,2,9,.18,'Leaves and grass on the wind');
  const leafColours=['#b8923e','#8c9c4f','#a96b39','#cab66a','#7f8f52'],bladeColours=['#a2b36d','#c4c17d','#8fa765'];
  const dp=new Float32Array(D*3),dv=new Float32Array(D*3),dr=new Float32Array(D*3),dw=new Float32Array(D*3);
  const age=new Float32Array(D),life=new Float32Array(D),dsize=new Float32Array(D*3),sway=new Float32Array(D);
  let nextGust=4,nextLeaf=2.5,burst=0,burstIn=0,driftLive=false;
  function loose(fx,fz,gust){
    let i=0;while(i<D&&life[i]>0)i++;
    if(i===D)return;
    const leaf=rnd()<.55,upwind=span(gust?4:3,gust?11:8),across=span(-7,7),j=i*3;
    const x=fx-windX*upwind-windZ*across,z=fz-windZ*upwind+windX*across,pull=leaf?span(2.2,3.6):span(1.8,2.9);
    dp[j]=x;dp[j+1]=ground(x,z)+(leaf?span(1,3.6):span(.25,1.1));dp[j+2]=z;
    dv[j]=windX*pull;dv[j+1]=leaf?span(-.2,.3):span(.5,1.2);dv[j+2]=windZ*pull;
    for(let k=0;k<3;k++){dr[j+k]=span(0,TAU);dw[j+k]=span(-1,1)*(leaf?3.4:5.2);}
    const length=leaf?span(.075,.115):span(.10,.16);
    dsize[j]=leaf?length:length*.2;dsize[j+1]=length;dsize[j+2]=leaf?length:length*1.5;
    age[i]=0;life[i]=span(4.5,7.5);sway[i]=span(0,TAU);
    const palette=leaf?leafColours:bladeColours;
    drift.mesh.setColorAt(i,tint.set(palette[Math.floor(rnd()*palette.length)]));
    drift.mesh.instanceColor.needsUpdate=true;
  }
  function blowLeaves(dt,time,player,camera){
    camera.getWorldDirection(view);
    const fx=(camera.position.x+player.x)*.5+view.x*3,fz=(camera.position.z+player.z)*.5+view.z*3;
    nextGust-=dt;nextLeaf-=dt;
    if(nextGust<=0){nextGust=span(10,22);burst=5+Math.floor(rnd()*(low?4:6));burstIn=0;}
    if(burst>0){burstIn-=dt;if(burstIn<=0){burst--;burstIn=span(.1,.3);loose(fx,fz,true);}}
    if(nextLeaf<=0){nextLeaf=span(3,6.5);loose(fx,fz,false);}
    let live=false;
    for(let i=0;i<D;i++){
      if(life[i]<=0)continue;
      const j=i*3;
      age[i]+=dt;
      if(age[i]>=life[i]){life[i]=0;vanish(drift,i);live=true;continue;}
      live=true;
      const flutter=Math.sin(age[i]*2.1+sway[i]);
      dv[j+1]+=(-.45-dv[j+1]*.9+.7*Math.sin(age[i]*3.1+sway[i]))*dt;
      dp[j]+=(dv[j]-windZ*flutter*.5)*dt;dp[j+1]+=dv[j+1]*dt;dp[j+2]+=(dv[j+2]+windX*flutter*.5)*dt;
      const floor=ground(dp[j],dp[j+2])+.03;
      let spin=1;
      if(dp[j+1]<floor){
        // Landed: it slides to rest and is gone before it can lie on bare ground for long.
        dp[j+1]=floor;const drag=Math.exp(-4*dt);dv[j]*=drag;dv[j+2]*=drag;dv[j+1]=0;spin=.15;
        life[i]=Math.min(life[i],age[i]+.8);
      }
      dr[j]+=dw[j]*dt*spin;dr[j+1]+=dw[j+1]*dt*spin;dr[j+2]+=dw[j+2]*dt*spin;
      const show=smooth(0,.35,age[i])*(1-smooth(life[i]-.7,life[i],age[i]));
      place(drift,i,dp[j],dp[j+1],dp[j+2],dr[j],dr[j+1],dr[j+2],dsize[j]*show,dsize[j+1]*show,dsize[j+2]*show);
    }
    if(live||driftLive)drift.mesh.instanceMatrix.needsUpdate=true;
    driftLive=live;
  }

  let clock=0,previous=-1,running=true;
  const seen={p:0,player:null,camera:null,cat:null};
  function step(dt,p,player,camera,cat){
    clock+=dt;
    flyBirds(dt,clock,p,camera);
    flyButterflies(dt,clock,p,player,camera,cat);
    blowLeaves(dt,clock,player,camera);
  }
  return {
    /** Called once per rendered frame with the director's clock. Nothing runs between frames. */
    update(time,p,player,camera,cat){
      const dt=previous<0?0:clamp(time-previous,0,.1);previous=time;
      seen.p=p;seen.player=player;seen.camera=camera;seen.cat=cat;
      if(running&&dt>0&&player&&camera)step(dt,p,player,camera,cat);
    },
    // Review handles (the ?lab page exposes them as fogReview.wildlife).
    get enabled(){return running;},
    set enabled(value){running=Boolean(value);group.visible=running;},
    /** Send a flock across the view now. */
    flock(){if(seen.camera)launch(flocks.find(f=>!f.active)||flocks[0],seen.camera);},
    gust(){nextGust=0;},
    /** Run the simulation forward without rendering. */
    advance(seconds){if(seen.camera)for(let t=0;t<seconds;t+=1/30)step(1/30,seen.p,seen.player,seen.camera,seen.cat);},
    /** Where things are on screen, in 0..1 from the top left (z > 1: behind the camera or beyond the far plane). */
    get screen(){
      if(!seen.camera)return null;
      const at=(x,y,z)=>{view.set(x,y,z).project(seen.camera);return [+(view.x*.5+.5).toFixed(4),+(.5-view.y*.5).toFixed(4),+view.z.toFixed(4)];};
      const birdAt=[],leaves=[];
      flocks.forEach((f,k)=>{if(f.active)for(let i=0;i<f.count;i++){const m=birds.matrix,o=(k*PER+i)*16;birdAt.push(at(m[o+12],m[o+13],m[o+14]));}});
      for(let i=0;i<D;i++)if(life[i]>0)leaves.push(at(dp[i*3],dp[i*3+1],dp[i*3+2]));
      return {birds:birdAt,butterflies:Array.from(state,(s,i)=>[...at(bp[i*3],bp[i*3+1],bp[i*3+2]),s]),leaves};
    },
    get state(){return {flocks:flocks.filter(f=>f.active).map(f=>({u:f.u,count:f.count,y:f.y})),
      butterflies:Array.from(state),positions:Array.from(bp),drifting:Array.from(life).filter(v=>v>0).length};},
  };
}
