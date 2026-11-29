import {grownTree,foliageBrush} from './botanical.js';
import {convexFootprint,fitRock} from './landscape-collision.js';
import { GLTFLoader } from '../js/vendor/three/examples/jsm/loaders/GLTFLoader.js';

const names = ['tree_detailed','tree_oak','tree_thin','tree_plateau','tree_pineTallB_detailed','tree_pineRoundE','rock_largeA','rock_largeC','rock_largeE','rock_smallFlatC','plant_bushDetailed','grass_leafsLarge','flower_yellowA','flower_purpleC'];
const tau=Math.PI*2;
function rng(seed){return ()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;};}

function makeProp(T,gltf,name,low,far=false){
  const rand=rng(3171+names.indexOf(name)*177),pos=[],normal=[],col=[],type=[],uv=[];
  const tree=name.startsWith('tree'), pine=name.includes('pine'), slim=name==='tree_thin';
  const boulder=name.startsWith('rock'), shrub=name.startsWith('plant_');
  const green=new T.Color(pine?'#516f62':slim?'#909e76':'#759273');
  const bark=new T.Color(slim?'#b6aa8c':'#625448');
  const moss=new T.Color('#8e947a'),stone=new T.Color('#929a94');
  const deep=new T.Color('#445e56');
  const box=new T.Box3().setFromObject(gltf.scene);
  const height=Math.max(.001,box.max.y-box.min.y),cx=(box.max.x+box.min.x)*.5,cz=(box.max.z+box.min.z)*.5;
  const normMatrix=new T.Matrix3(),vec=new T.Vector3(),nrm=new T.Vector3();
  const canopy=[],wood=[];
  const point=(v,n,c,k,u=0,t=0)=>{pos.push(v.x,v.y,v.z);normal.push(n.x,n.y,n.z);col.push(c.r,c.g,c.b);type.push(k);uv.push(u,t);};
  function getColor(material){
    if(material.includes('colorYellow'))return new T.Color('#d5b46f');
    if(material.includes('colorPurple'))return new T.Color('#a395aa');
    if(material.includes('colorWhite'))return new T.Color('#ede0c2');
    if(material.includes('wood'))return bark;
    if(boulder)return material==='grass'?moss:stone;
    return green;
  }
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse(o=>{
    if(!o.isMesh)return;
    const geo=o.geometry,pi=geo.getAttribute('position'),ni=geo.getAttribute('normal'),idx=geo.index;
    const mat=Array.isArray(o.material)?o.material[0]:o.material,material=mat.name;
    const leaf=material.includes('leaf') || shrub;
    const kind=leaf?1:boulder?2:material.includes('wood')?3:name.startsWith('flower')?4:0;
    const base=getColor(material);
    normMatrix.getNormalMatrix(o.matrixWorld);
    const flowerHead=name.startsWith('flower')&&(material==='colorYellow'||material==='colorPurple');
    let heart=null,petalSize=0;
    if(flowerHead){
      const bb=new T.Box3();
      for(let j=0;j<pi.count;j++){
        const v=vec.fromBufferAttribute(pi,j).applyMatrix4(o.matrixWorld);
        bb.expandByPoint(new T.Vector3((v.x-cx)/height,(v.y-box.min.y)/height,(v.z-cz)/height));
      }
      heart=bb.getCenter(new T.Vector3());
      petalSize=Math.max(bb.max.x-bb.min.x,bb.max.z-bb.min.z)*.52;
      const petals=material==='colorYellow'?9:6,n=new T.Vector3(-.12,1,.14).normalize();
      const pale=new T.Color(material==='colorYellow'?'#efe2b4':'#cec2d1'),tint=base.clone().lerp(pale,.33);
      for(let j=0;j<petals;j++){
        const a=j/petals*tau+.18*rand(),dx=Math.cos(a),dz=Math.sin(a),l=petalSize*(.92+.18*rand());
        const posAt=(len,side,y)=>new T.Vector3(heart.x+dx*len-dz*side,heart.y+y,heart.z+dz*len+dx*side);
        const root=posAt(.08*l,0,l*.05),mid1=posAt(.61*l,-.23*l,l*.16),mid2=posAt(.60*l,.24*l,l*.17);
        const edge1=posAt(l,-.12*l,l*.37),edge2=posAt(l,.12*l,l*.38);
        for(const p of [root,mid1,mid2,mid1,edge1,mid2,mid2,edge1,edge2])point(p,n,tint,4);
      }
    }
    for(let f=0;f<(idx?idx.count:pi.count);f+=3){
      const vs=[],ns=[];
      for(let j=0;j<3;j++){
        const id=idx?idx.getX(f+j):f+j;
        const v=vec.fromBufferAttribute(pi,id).applyMatrix4(o.matrixWorld);
                const local=new T.Vector3((v.x-cx)/height,(v.y-box.min.y)/height,(v.z-cz)/height);
        if(heart){local.sub(heart);local.x*=.40;local.z*=.40;local.y*=.55;local.add(heart);}
        vs.push(local);
        ns.push(nrm.fromBufferAttribute(ni,id).applyMatrix3(normMatrix).normalize().clone());
      }
      if(leaf){
        const ar=new T.Triangle(...vs).getArea();
        if(ar>.000001)canopy.push(vs);
      }
      const shade=base.clone();
      if(leaf)shade.lerp(deep,.32);
      if(tree&&kind===3)wood.push(...vs);
      if(!leaf&&!(tree&&kind===3))for(let j=0;j<3;j++)point(vs[j],ns[j],shade,kind);
    }
  });
  // Recover connected crown volumes from the published mesh. The wood and branch
  // geometry remains visible. Painted sprays fill the softened crown volumes.
  if(canopy.length){
    const edges=new Map(),keys=canopy.map(tri=>tri.map(v=>[v.x,v.y,v.z].map(k=>Math.round(k*5000)).join('/')));
    keys.forEach((face,i)=>face.forEach(k=>{if(!edges.has(k))edges.set(k,[]);edges.get(k).push(i);}));
    const used=new Set(),groups=[];
    for(let i=0;i<canopy.length;i++){
      if(used.has(i))continue;
      let queue=[i];used.add(i);const bounds=new T.Box3();
      for(let j=0;j<queue.length;j++){
        const id=queue[j];canopy[id].forEach(v=>bounds.expandByPoint(v));
        for(const k of keys[id])for(const other of edges.get(k))if(!used.has(other)){used.add(other);queue.push(other);}
      }
      const mid=bounds.getCenter(new T.Vector3()),dim=bounds.getSize(new T.Vector3()).multiplyScalar(.5);
      if(dim.x+dim.y+dim.z>.002)groups.push({mid,dim});
    }
    const sky=new T.Vector3(0,1,0),key=new T.Vector3(-.67,.67,.31).normalize();
    if(tree)grownTree(T,{groups,wood,pine,slim,low,far,rand,write:point});
    else for(const {mid,dim} of groups){
      const size=Math.max(dim.x,dim.z,.04);
      const area=dim.x*dim.y+dim.z*dim.y+dim.x*dim.z;
      const count=Math.min(750,Math.max(shrub?2:21,Math.ceil(area*(shrub?75:low?815:1220))));
      const th=dim.y/Math.max(dim.x,dim.z,.015);
      for(let j=0;j<count;j++){
        const az=rand()*tau,zeta=rand()*2-1,rr=Math.sqrt(1-zeta*zeta),normal=new T.Vector3(Math.cos(az)*rr,zeta,Math.sin(az)*rr);
        const radius=(j%4?Math.pow(rand(),.23):Math.pow(rand(),.62))*(.97+.14*rand());
        const silhouette=pine?(1.-.58*(zeta*.5+.5)):1;
        const x=mid.x+normal.x*dim.x*radius*silhouette,y=mid.y+normal.y*dim.y*radius,z=mid.z+normal.z*dim.z*radius*silhouette;
        const center=new T.Vector3(x,y,z);
        const n=normal.clone().multiplyScalar(.78).addScaledVector(sky,.33).normalize();
        const angle=rand()*tau;
        const cardW=Math.max(.013,size*(shrub?.61:.43)*(.71+rand()*.87)),cardH=cardW*(pine?.74:th>.85?1:.73);
        const horiz=new T.Vector3(Math.cos(angle)*cardW,(rand()-.5)*cardH*.67,Math.sin(angle)*cardW);
        const vertical=new T.Vector3(-Math.sin(angle)*cardH*.33,cardH,Math.cos(angle)*cardH*.33);
        const p0=center.clone().sub(horiz).sub(vertical),p1=center.clone().add(horiz).sub(vertical),p2=center.clone().add(horiz).add(vertical),p3=center.clone().sub(horiz).add(vertical);
        const light=normal.dot(key)*.5+.5, fleck=rand();
        const tint=new T.Color(pine?'#4e685d':slim?'#899574':shrub?'#748768':'#769177');
        tint.lerp(new T.Color('#b5b681'),Math.max(0,light*.68+fleck*.26-.34));
        if(fleck<.25)tint.lerp(deep,.29);
        const k=5;
        point(p0,n,tint,k,0,0);point(p1,n,tint,k,1,0);point(p2,n,tint,k,1,1);
        point(p0,n,tint,k,0,0);point(p2,n,tint,k,1,1);point(p3,n,tint,k,0,1);
      }
    }
  }  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('normal',new T.Float32BufferAttribute(normal,3));
  g.setAttribute('color',new T.Float32BufferAttribute(col,3));g.setAttribute('kind',new T.Float32BufferAttribute(type,1));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  if(boulder)g.userData.footprint=convexFootprint(Array.from({length:pos.length/3},(_,i)=>({x:pos[i*3],z:pos[i*3+2]})));
  return g;
}

export function plantValley(T,scene,common,grade,output,height,road,width) {
  const low=matchMedia('(max-width: 700px)').matches, rand=rng(9117);
  const sites=Object.fromEntries(names.map(n=>[n,[]])),colliders=[];
  const c=new T.Color(),q=new T.Quaternion(),yAxis=new T.Vector3(0,1,0);
  const add=(name,x,z,h,variant,angle=rand()*tau,stretch=1)=>{
    const y=height(x,z);
    const site={x,y,z,h,angle,stretch,tint:new T.Color(variant||'#ffffff')};sites[name].push(site);
    if(name.startsWith('tree') || (name.startsWith('rock') && h>=.065)){
      const collider={name,x,z,base:y,top:y+h,r:name.startsWith('tree')?h*.039:h*1.70};
      site.collider=collider;colliders.push(collider);
    }
  };
  const tones=['#f4e6d5','#eee2c1','#d1e0d7','#d8e4cf','#e5dabc','#e4d1ad'];
  function tree(n,x,z,h){add(n,x,z,h,tones[Math.floor(rand()*tones.length)],rand()*tau,.87+.31*rand());}
  // A particular tree or grove serves as an orienting landmark as the camera turns.
  for(const [n,x,z,h] of [
    [0,-6.4,-12.7,6.1],[2,-5.2,-14.6,4.8],[2,-7.1,-15.4,4.15],
    [3,-8.0,-21.6,6.3],[0,-7.0,-23.7,4.7],[2,-6.5,-23.6,4.5],
    [0,15.1,-24.4,5.6],[2,16.4,-23.8,4.5],[2,17.3,-26.2,4.3],
    [1,12.5,-5.9,4.7],[3,-13.4,1.1,5.0],[0,-16.2,-30.2,6.1],
    [2,7.8,-36.2,3.7],[2,8.9,-37.5,3.5],[0,20.2,-32.1,5.8]])tree(names[n],x,z,h);
  const clusters=[[-16,-19,4.7,7],[18,-15,5.1,8],[-12,-35,6.2,9],[26,-34,9.4,9],[-26,2,9.0,10],[20,8,8,10],[1,-49,11.4,12],[-21,-48,9.2,12],[28,-50,15,14]];
  for(const [cx,cz,r,count] of clusters){
    for(let i=0;i<count;i++){
      const x=cx+(rand()-.5)*r*1.7,z=cz+(rand()-.5)*r;
      if(Math.abs(x-road(z))<2.1)continue;
      const choose=rand(),species=cz<-40||Math.abs(cx)>20?(choose<.20?4:choose<.37?5:choose<.59?0:choose<.81?1:3):Math.floor(choose*6);
      tree(names[species],x,z,1.75+rand()**.75*(cz<-40?1.9:2.6));
    }
  }
  for(const [cx,cz,scale] of [[-3.9,-15.8,.98],[7.2,-20.4,1.1],[-8.7,-30.2,1.5],[11.6,-31.4,1.1],[6,-3.7,.52],[-8.5,-5,.72],[-11.9,-24.6,.86],[-5,-43,.78],[18,0,.86]]){
    for(let i=0;i<7;i++){const x=cx+(rand()-.5)*2.3*scale,z=cz+(rand()-.5)*1.7*scale;add(names[6+i%4],x,z,(.135+rand()**1.4*.61)*scale,'#e6e7dc');}
  }
  for(let i=0;i<210;i++){
    const z=3-rand()*45,x=road(z)+(rand()-.5)*5.7;
    if(Math.hypot(x,z)>.65 && (Math.abs(x-road(z))>width(z)*.48 || rand()<.22)){
      add('rock_smallFlatC',x,z,.009+rand()**2*.025,'#d5c3a5');
    }
  }
  for(let i=0;i<(low?91:143);i++){
    const z=6-rand()*52,x=(rand()-.5)*48;
    if(Math.abs(x-road(z))<width(z)+.52||Math.hypot(x,z)<4.4)continue;
    add(rand()<.23?'plant_bushDetailed':'grass_leafsLarge',x,z,.10+rand()**1.5*.27,tones[i%tones.length]);
  }
  // Clumps follow soil bands; isolated blossoms do not cover the road or the starting clearing.
  for(let i=0;i<(low?36:61);i++){
    const z=-4-rand()*39,side=rand()<.5?-1:1,x=road(z)+side*(1.7+rand()**1.75*9);
    const species=rand()<.77?'flower_yellowA':'flower_purpleC';
    for(let j=0;j<3+rand()*4;j++){
      const xx=x+(rand()-.5)*1.9,zz=z+(rand()-.5)*1.2;
      if(Math.abs(xx-road(zz))>width(zz)+.08)add(species,xx,zz,.20+rand()*.14,'#fff5d5',rand()*tau,.56);
    }
  }
  const mat=new T.ShaderMaterial({
    uniforms:{...common,uWarm:{value:.19},uSpray:{value:foliageBrush(T,false)},uNeedles:{value:foliageBrush(T,true)}},vertexColors:true,side:T.DoubleSide,
    vertexShader:`
      attribute float kind;
      uniform float uTime;uniform float uP;uniform sampler2D uOutcrop;varying vec3 vWorld;varying float vDepth;varying vec3 vN;varying vec3 vPaint;varying float vKind;varying vec2 vTex;
      void main(){
        vec4 w=instanceMatrix*vec4(position,1.);vKind=kind;vTex=uv;
        float wind=sin(uTime*.72+w.z*.52+w.x*.23)+.44*sin(uTime*1.28+w.x*1.27-w.z*.37);
        float bend=(kind==1. || kind>=5.)?pow(clamp(position.y,0.,1.1),2.)*.037:kind==4.?position.y*.025:0.;
        w.x+=wind*bend;w.z+=wind*bend*.25;
                if(kind==0.||kind==4.){
          float grow=smoothstep(.065,.40,uP);
          float open=(1.-smoothstep(mix(-18.,6.,grow)-2.,mix(-18.,6.,grow)+1.,instanceMatrix[3].z))*mix(.16,1.,grow);
          float stone=texture2D(uOutcrop,(instanceMatrix[3].xz+vec2(26.,48.))/vec2(52.,56.)).r;
          w.y=mix(instanceMatrix[3].y-.05,w.y,open*(1.-smoothstep(.36,.64,stone)));
        }
        vN=normalize(mat3(instanceMatrix)*normal);
        vPaint=color*instanceColor;
        vWorld=w.xyz;vec4 view=viewMatrix*w;vDepth=max(0.,-view.z);gl_Position=projectionMatrix*view;
      }`,
    fragmentShader:`
      ${grade}
      varying vec3 vN;varying vec3 vPaint;varying float vKind;varying vec2 vTex;uniform float uTime; uniform sampler2D uSpray;uniform sampler2D uNeedles;
      void main(){
        vec4 spray=vec4(1.);if(vKind>4.5){spray=vKind>5.5?texture2D(uNeedles,vTex):texture2D(uSpray,vTex);if(spray.a<.27)discard;}
        vec3 n=normalize(vN);vec3 eye=normalize(cameraPosition-vWorld);
        float sun=dot(n,normalize(vec3(-.69,.62,.31)));
        float light=abs(vKind-3.)<.4?smoothstep(-.46,.59,sun):smoothstep(-.22,.22,sun);
        vec3 shadow=vPaint*vec3(.59,.73,.78),sunny=vPaint*vec3(1.30,1.21,.98)+vec3(.024,.015,.003);
        vec3 paint=mix(shadow,sunny,light*.77+.18*smoothstep(.40,.74,sun));
        float rim=1.-smoothstep(.04,.21,abs(dot(n,eye)));
        paint*=1.-rim*(abs(vKind-3.)<.4?.30:.105);
        if(abs(vKind-3.)<.4){
          // Long fibre, short broken shadow lines, and pale bark scale.
          vec2 grain=vec2((vWorld.x*.61+vWorld.z*.73)*1.75,vWorld.y*.19);
          vec3 load=texture2D(uOil,grain).rgb;
          float fibre=sin(46.*(vWorld.x*.76+vWorld.z*.66)+vWorld.y*1.7+3.*load.r);
          float split=smoothstep(.74,.97,fibre)*smoothstep(.49,.63,load.g);
          paint=mix(paint,paint*vec3(.60,.65,.67),split*.75);
          paint=mix(paint,vec3(.38,.352,.263),smoothstep(.58,.71,load.g)*.21);
        }
        if(abs(vKind-2.)<.4){
          vec2 rockFace=abs(n.y)>.60?vWorld.xz*.38:vec2(vWorld.x*.46+vWorld.z*.38,vWorld.y*.86-vWorld.x*.11);
          vec3 mineral=texture2D(uOil,rockFace).rgb;
          float level=vWorld.y*12.+vWorld.x*1.9+vWorld.z*.73+mineral.r*5.;
          float seam=1.-smoothstep(.04,.19+fwidth(level)*.66,abs(sin(level)));
          paint=mix(paint,paint*vec3(.61,.69,.70),seam*smoothstep(.46,.58,mineral.g)*.64);
          float moss=smoothstep(.46,.65,mineral.g+.069*sin(4.1*vWorld.x+2.8*vWorld.z))*smoothstep(.22,.85,n.y);
          paint=mix(paint,vec3(.219,.253,.157),.52*moss);
          paint+=vec3(.037,.034,.022)*smoothstep(.60,.70,mineral.r);
        }
        if(vKind>4.5){
          float margin=1.-smoothstep(.31,.64,spray.a);
          paint*=.58+.76*spray.r;
          paint*=mix(vec3(1.),vec3(.65,.76,.72),margin);
        }
        vec2 canvas=vec2(vWorld.x*.30+vWorld.z*.17,vWorld.y*.40+vWorld.z*.09);
        if(abs(vKind-2.)<.4 && abs(n.y)>.60)canvas=vWorld.xz*vec2(.34,.39);
        paint=oilPigment(paint,canvas,vKind>4.5?.83:1.28);
        vec3 graded=grade(paint);graded=mix(graded,uHaze,.22*(1.-smoothstep(.02,.50,uP)));gl_FragColor=vec4(graded,1.);
        ${output}
      }`
  });
  const loader=new GLTFLoader(), root=new T.Group();root.name='Kenney Nature Kit · wind-painted plantings';scene.add(root);
  const ready=Promise.all(names.map(async name=>{
    const gltf=await loader.loadAsync(new URL('./environment/'+name+'.glb',import.meta.url).href);
    const spots=sites[name],tree=name.startsWith('tree'),family=new T.Group();
    family.name='Kenney / '+name;root.add(family);
    // One seed and one crown shape per species. Partitioning trees by site
    // lets the renderer skip the entire grove behind the viewer. Trees that
    // cannot be reached use wider foliage sprays and fewer inner twigs.
    const groups=new Map(),prototypes=[];
    spots.forEach(site=>{
      const far=tree&&Math.hypot(Math.max(0,Math.abs(site.x)-18),Math.max(0,-36-site.z,site.z-3))>7;
      const key=tree?[far,site.x<0,site.z>-11?0:site.z>-31?1:2].join('/'):name;
      if(!groups.has(key))groups.set(key,{far,sites:[]});groups.get(key).sites.push(site);
    });
    for(const {far,sites:members} of groups.values()){
      const level=Number(far),g=prototypes[level]||(prototypes[level]=makeProp(T,gltf,name,low,far));
      const batch=new T.InstancedMesh(g,mat,members.length),matrix=new T.Matrix4();batch.name=family.name;
      members.forEach((site,i)=>{
        const {x,y,z,h,angle,stretch,tint}=site;
        if(site.collider&&g.userData.footprint)fitRock(site.collider,g.userData.footprint,site);
        q.setFromAxisAngle(yAxis,angle);
        matrix.compose(new T.Vector3(x,y,z),q,new T.Vector3(h*stretch,h,h*stretch));
        batch.setMatrixAt(i,matrix);batch.setColorAt(i,c.copy(tint));
      });
      batch.computeBoundingSphere();family.add(batch);
    }
    gltf.scene.traverse(o=>{if(o.isMesh){o.geometry.dispose();if(o.material.dispose)o.material.dispose();}});
  }));
  return {ready,colliders};
}





