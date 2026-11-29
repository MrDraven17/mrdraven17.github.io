// Real crown envelopes and the trunk foot come from the loaded Kenney tree.
// Tapering limbs connect those measured volumes; leaf and needle plates are
// shaped at their edges so that the sky shows through individual branch gaps.
const tau=Math.PI*2;
export function grownTree(T,{groups,wood,pine,slim,low,far,rand,write}){
  if(!groups.length)return;
  const V=(x,y,z)=>new T.Vector3(x,y,z),key=V(-.72,.63,.27).normalize();
  const c=new T.Color(),dark=new T.Color(pine?'#364e4c':slim?'#506452':'#415a4e');
  const green=new T.Color(pine?'#527368':slim?'#91a176':'#718a6a'),sun=new T.Color(pine?'#889980':'#aeb48a');
  const woodColor=new T.Color(slim?'#a59b81':pine?'#615b4c':'#72614f');
  const woodTip=new T.Color(slim?'#bfbba3':'#8b7a61');
  function limb(points,radii){
    const n=radii[0]>.023?7:radii[0]>.010?5:3,ring=[];
    const axis=points.at(-1).clone().sub(points[0]).normalize();
    const tangent=V(0,0,1).cross(axis);if(tangent.lengthSq()<.001)tangent.set(1,0,0);tangent.normalize();
    const ortho=axis.clone().cross(tangent).normalize();
    for(let j=0;j<n;j++){const a=tau*j/n;ring.push(tangent.clone().multiplyScalar(Math.cos(a)).addScaledVector(ortho,Math.sin(a)));}
    const vertex=(j,k)=>{const normal=ring[k%n],p=points[j].clone().addScaledVector(normal,radii[j]);
      c.copy(woodColor).lerp(woodTip,.17*j/(points.length-1)+.09*(k%2));write(p,normal,c,3);};
    for(let j=0;j<points.length-1;j++)for(let k=0;k<n;k++){
      vertex(j,k);vertex(j+1,k);vertex(j,k+1);vertex(j,k+1);vertex(j+1,k);vertex(j+1,k+1);
    }
  }
  function spray(center,length,height,angle,n,mark,type){
    const h=V(Math.cos(angle)*length,(rand()-.45)*height*.28,Math.sin(angle)*length);
    const v=V(-Math.sin(angle)*height*.41,height,Math.cos(angle)*height*.41);
    const l=center.clone().sub(h),r=center.clone().add(h),a=l.clone().sub(v),b=r.clone().sub(v),d=l.add(v),e=r.add(v);
    const light=clamp(.32+.49*n.dot(key)+mark*.23),paint=dark.clone().lerp(green,clamp(light*1.40+.08));
    paint.lerp(sun,clamp((light-.50)*1.65));
    [[a,0,0],[b,1,0],[e,1,1],[a,0,0],[e,1,1],[d,0,1]].forEach(([p,x,y])=>write(p,n,paint,type,x,y));
  }
  function clamp(v){return Math.max(0,Math.min(1,v));}
  const roots=wood.filter(v=>v.y<.08),base=V(0,0,0),bounds=new T.Box3();
  for(const v of roots)base.add(v);if(roots.length)base.multiplyScalar(1/roots.length);base.y=0;
  groups.forEach(g=>{bounds.expandByPoint(g.mid.clone().sub(g.dim));bounds.expandByPoint(g.mid.clone().add(g.dim));});
  const mid=bounds.getCenter(V(0,0,0)),dim=bounds.getSize(V(0,0,0)).multiplyScalar(.5);
  const top=bounds.max.y,leanX=mid.x-base.x,leanZ=mid.z-base.z,twist=rand()*tau;
  const stem=y=>V(base.x+leanX*y*.68+Math.sin(y*5.1+twist)*.012*y,y,base.z+leanZ*y*.68+Math.sin(y*4.2-twist)*.016*y);
  let radius=.029;if(roots.length){const r=roots.map(v=>Math.hypot(v.x-base.x,v.z-base.z)).sort((a,b)=>a-b);radius=Math.max(.020,Math.min(.046,r[Math.floor(r.length*.67)]));}
  limb([base,stem(.10),stem(.32),stem(.52),stem(.73),stem(.92*top)],[radius*1.19,radius*.93,radius*.74,radius*.58,radius*.36,radius*.15]);
  if(pine){
    // Each whorl has irregular gaps and sweeps downward before the growing tip
    // turns up. The silhouette belongs to those boughs, not solid cone tiers.
    const width=Math.max(.19,Math.max(dim.x,dim.z)*1.55),floor=.12+bounds.min.y*.12;
    const whorls=far?9:13;
    for(let j=0;j<whorls;j++){
      const f=(j+.18)/whorls,y=floor+(top-floor)*f,arms=j<8?7:5;
      const sweep=width*(.09+1.01*(1-f)**.79)*(.85+.15*Math.sin(f*11+twist));
      for(let k=0;k<arms;k++){
        const a=twist+k*tau/arms+j*2.36+(rand()-.5)*.53,len=sweep*(.66+.45*rand()),stemBase=stem(y+(rand()-.47)*.057);
        const dx=Math.cos(a),dz=Math.sin(a),lift=(j/whorls-.35)*.024;
        const joint=stemBase.clone().add(V(dx*len*.56,-.096*(1-f)+lift,dz*len*.56));
        const end=stemBase.clone().add(V(dx*len,-.105*(1-f)+lift+.016*rand(),dz*len));
        if(j%2===0&&k%2===0)limb([stemBase,joint,end],[.007*(1-f*.6),.0038,.0007]);
        const norm=V(dx*.72,.18+.35*f,dz*.72).normalize(),pitch=Math.max(.025,len*.47);
        const thick=.037+.044*(1-f),side=V(-dz,0,dx),half=.34*len;
        const flank=joint.clone().addScaledVector(side,half),other=joint.clone().addScaledVector(side,-half);
        const belly=joint.clone().add(V(-.10*len*dx,-thick*.72,-.10*len*dz));
        const crown=joint.clone().add(V(-.19*len*dx,thick,-.19*len*dz));
        const underside=dark.clone().lerp(green,.32),facing=green.clone().lerp(sun,.17);
        for(const face of [[stemBase,other,crown],[stemBase,crown,flank],[flank,crown,end],[crown,other,end],
          [belly,flank,end],[other,belly,end]]){
          const nn=face[1].clone().sub(face[0]).cross(face[2].clone().sub(face[0])).normalize();
          if(nn.dot(norm)<0)nn.negate();
          const paint=nn.y<0?underside:facing;for(const v of face)write(v,nn,paint,1);
        }
        spray(joint,pitch*1.29,thick*1.39,a,norm,rand(),6);
        spray(joint.clone().lerp(end,.52),pitch*1.03,thick*.89,a+.36,norm,rand(),6);
        if(!far)spray(joint.clone().lerp(end,.77),pitch*.75,thick*.71,a-.58,norm,rand(),6);
      }
    }
    for(let j=0;j<6;j++){
      const y=top-.100+j*.018,stemTop=stem(y),a=twist+j*1.9;
      spray(stemTop,.029*(1-j*.09),.035*(1-j*.07),a,V(Math.cos(a),.70,Math.sin(a)).normalize(),.66,6);
    }
    return;
  }
  const crownGroups=groups.map(g=>({mid:g.mid.clone(),dim:g.dim.clone()})).sort((a,b)=>b.dim.lengthSq()-a.dim.lengthSq());
  const rad=Math.max(dim.x,dim.z)*(slim?1.06:1.20),vSpan=bounds.max.y-bounds.min.y;
  for(let j=0;j<9;j++){
    const t=(j+.53)/9,a=twist+2.399*j,outer=rad*(.54+.34*Math.sin(Math.PI*t))*(.84+.22*rand());
    const limbCenter=V(mid.x+Math.cos(a)*outer,bounds.min.y+vSpan*(.16+t*.62),mid.z+Math.sin(a)*outer);
    const wh=rad*(.25+.15*rand()),vh=wh*(.72+.28*rand());
    crownGroups.push({mid:limbCenter,dim:V(wh,vh,wh*(.87+.20*rand()))});
    if(j%2===0){const join=limbCenter.clone().lerp(mid,.42);join.y-=.035;
      crownGroups.push({mid:join,dim:V(wh*.95,vh*.84,wh*.97)});}
  }
  // Distinct side crowns let light reach the split limbs. The low branches
  // follow smaller measured volumes rather than all ending at the same level.
  crownGroups.forEach(({mid:m,dim:d},index)=>{
    const size=Math.max(d.x,d.z,.035),extent=d.x+d.y+d.z;
    const offset=V(m.x-base.x,0,m.z-base.z),bearing=offset.lengthSq()>.0001?Math.atan2(offset.z,offset.x):twist+index*2.16;
    const y0=clamp(m.y-.42-Math.min(.09,size*.25)),start=stem(Math.max(.17,y0));
    const count=far?Math.max(3,Math.min(6,Math.round(extent*12))):Math.max(4,Math.min(12,Math.round(extent*(slim?16:19))));
    const from=start.clone().lerp(m,.46);from.y-=.052;
    from.x+=.028*Math.sin(index*2.14+twist);from.z+=.031*Math.cos(index*2.52-twist);
    if(index<(far?7:16)){
      const joint=start.clone().lerp(from,.46);joint.y+=.022;joint.x-=.012*Math.sin(index+.3);
      const twig=from.clone().lerp(m,.58);twig.y-=.012;
      limb([start,joint,from,twig,m],[Math.min(.020,.006+size*.057),.005+size*.049,.004+size*.030,.003+size*.021,.0015]);
      for(let k=0;k<(far?0:3);k++){
        const theta=bearing+(k%2?-1:1)*(.58+k*.27);
        const baseTwig=from.clone().lerp(m,.22+k*.19),span=.044+.24*size;
        const sideTwig=baseTwig.clone().add(V(Math.cos(theta)*span,span*(.23+.26*rand()),Math.sin(theta)*span));
        const elbow=baseTwig.clone().lerp(sideTwig,.46);elbow.y+=span*.21;
        limb([baseTwig,elbow,sideTwig],[.0037,.0021,.0006]);
        const normal=V(Math.cos(theta),-.25+.50*rand(),Math.sin(theta)).normalize();
        for(let f=0;f<3;f++){const tip=elbow.clone().lerp(sideTwig,(f+.4)/3);
          spray(tip,span*(.39+.09*f),span*(.30+.08*f),theta+f*.77,normal,rand(),5);}
      }
    }
    for(let j=0;j<count;j++){
      const a=bearing+j*2.399+(rand()-.5)*.43,vy=(j+.5)/count,yy=vy*1.7-.80,rr=Math.sqrt(Math.max(.07,1-yy*yy));
      const n=V(Math.cos(a)*rr,yy,Math.sin(a)*rr),center=m.clone().add(V(n.x*d.x*.88,n.y*d.y*.86,n.z*d.z*.88));
      const branch=m.clone().lerp(center,.45);branch.y-=.023;
      if(!far&&j%5===0&&index<5)limb([from,branch,center],[.004+size*.019,.002+size*.010,.001]);
      const l=size*(.42+rand()*.18),dh=Math.max(.020,(d.y*.40+size*.15)*(.78+.37*rand()));
      // Loosely interlocking bodies and detached rim flecks, all lit from a
      // consistent normal. Coverage in the crown is strongest at the core.
      for(let t=0;t<(far?3:low?5:7);t++){
        const b=t*2.399+rand()*.53,u=t===0?0:(rand()-.38)*.91;
        const pt=center.clone().add(V(Math.cos(b)*l*u,(rand()-.55)*dh*.83,Math.sin(b)*l*u));
        const local=V(n.x+Math.cos(b)*.32,n.y+.25+(rand()-.5)*.29,n.z+Math.sin(b)*.32).normalize();
        spray(pt,l*(.60+.40*rand()),dh*(.62+.38*rand()),a+b*.77,local,rand(),5);
      }
    }
  });
}
export function foliageBrush(T,pine){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=176;
  const ctx=canvas.getContext('2d');let state=pine?94711:63819;
  const random=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
  function tone(v){const n=Math.floor(v);return 'rgb('+n+','+n+','+n+')';}
  function leaf(x,y,length,width,a,light){
    const dx=Math.cos(a)*length,dy=Math.sin(a)*length,nx=-Math.sin(a)*width,ny=Math.cos(a)*width;
    ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(x+dx*.48+nx,y+dy*.48+ny,x+dx,y+dy);
    ctx.quadraticCurveTo(x+dx*.62-nx*.56,y+dy*.62-ny*.56,x,y);ctx.fillStyle=tone(light);ctx.fill();
  }
  ctx.lineCap='round';ctx.lineJoin='round';
  if(pine){
    for(let j=0;j<12;j++){
      const a=-Math.PI+.10+j*(Math.PI-.20)/11+(random()-.5)*.19,len=50+36*random(),ox=87+(random()-.5)*18,oy=113+random()*13;
      const dx=Math.cos(a)*len,dy=Math.sin(a)*len,nx=-Math.sin(a),ny=Math.cos(a);
      ctx.strokeStyle=tone(105+20*random());ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(ox,oy);ctx.quadraticCurveTo(ox+dx*.49,oy+dy*.20,ox+dx,oy+dy);ctx.stroke();
      for(let k=0;k<26;k++){const f=k/26,side=k%2?1:-1,x=ox+dx*f,y=oy+dy*(.35*f+.65*f*f);
        const ang=a+side*(.50+.39*random());leaf(x+nx*side,y+ny*side,(10+11*random())*(1-.52*f),1.7+random()*1.35,ang,124+random()*104);}
    }
  }else{
    for(let j=0;j<11;j++){
      const a=random()*Math.PI*2,rad=(j===0?0:Math.sqrt(random())*.75),ox=84+Math.cos(a)*rad*63,oy=86+Math.sin(a)*rad*48;
      const size=18+random()*12,shade=117+random()*71;
      for(let k=0;k<44;k++){
        const ang=random()*Math.PI*2,r=Math.sqrt(random())*size,x=ox+Math.cos(ang)*r,y=oy+Math.sin(ang)*r;
        leaf(x,y,7+random()*10,3.3+random()*3.9,ang+.30,shade+random()*48);
      }
    }
    for(let j=0;j<43;j++){
      const a=random()*tau,x=84+Math.cos(a)*(37+random()*32),y=83+Math.sin(a)*(28+random()*32);
      leaf(x,y,6+random()*7,2.4+random()*2.3,a+(random()-.5),148+random()*88);
    }
  }
  const t=new T.CanvasTexture(canvas);t.colorSpace=T.NoColorSpace;return t;
}

