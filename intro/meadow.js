import {createContactField} from './grass-contact.js';
// Near tufts use curved ribbons. Across the field they become procedurally
// painted clumps. Both representations use the same roots, hue and wind phase.
const tau=Math.PI*2;
function random(seed){return()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;};}
function grassBrush(T){
  const c=document.createElement('canvas');c.width=192;c.height=128;const ctx=c.getContext('2d'),r=random(73091);
  function blade(x,y,height,spread,width){
    const turn=(r()-.36)*height*.62+spread;
    const edge=.47+r()*.35;
    const gr=ctx.createLinearGradient(x,y,x+turn,y-height);
    gr.addColorStop(0,'#7a7a7a');gr.addColorStop(.39,'#adadad');gr.addColorStop(.78,'#dedede');gr.addColorStop(1,'#f5f5f5');
    ctx.fillStyle=gr;ctx.beginPath();ctx.moveTo(x-width,y);ctx.quadraticCurveTo(x+turn*.16,y-height*.65,x+turn,y-height);
    ctx.quadraticCurveTo(x+turn*.32+width*edge,y-height*.48,x+width,y);ctx.closePath();ctx.fill();
  }
  for(let i=0;i<56;i++){
    const x=18+r()*145,y=116+r()*9,t=1-Math.abs((x-94)/90);
    blade(x,y,(.37+r()*.56)*(51+54*t),.14*(x-93),1.7+r()*1.9);
  }
  const tex=new T.CanvasTexture(c);tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;return tex;
}
function ribbons(T){
  const pos=[],uv=[];const r=random(334);
  const point=(x,y,z,t)=>{pos.push(x,y,z);uv.push(t,0);};
  for(let i=0;i<9;i++){
    const a=i*tau/9+r()*.55,spread=(.045+r()*.21),x=Math.cos(a)*spread,z=Math.sin(a)*spread;
    const h=.23+r()**.9*.42,w=.0095+r()*.011;
    const wx=Math.cos(a+.75)*w,wz=Math.sin(a+.75)*w;
    const leanX=.035+Math.cos(a)*h*(.20+r()*.31),leanZ=Math.sin(a)*h*(.21+r()*.39);
    const bx=x+leanX*.28,bz=z+leanZ*.27,by=h*.57;
    point(x-wx,0,z-wz,0);point(x+wx,0,z+wz,0);point(bx-wx*.60,by,bz-wz*.60,.56);
    point(x+wx,0,z+wz,0);point(bx+wx*.52,by,bz+wz*.52,.56);point(bx-wx*.60,by,bz-wz*.60,.56);
    point(bx-wx*.60,by,bz-wz*.60,.56);point(bx+wx*.52,by,bz+wz*.52,.56);point(x+leanX,h,z+leanZ,1);
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));return g;
}
function brushPlanes(T){
  const pos=[],uv=[],idx=[];
  for(let j=0;j<2;j++){
    const a=j*Math.PI*.53,dx=Math.cos(a)*.58,dz=Math.sin(a)*.58,k=4*j;
    pos.push(-dx,.0,-dz,dx,.0,dz,-dx+.075,.78,-dz+.022,dx+.075,.78,dz+.022);
    uv.push(0,0,1,0,0,1,1,1);idx.push(k,k+1,k+2,k+2,k+1,k+3);
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(idx);return g;
}
export function seedMeadow(T,scene,common,grade,output,shadows,terrain,road,width,river,riverWidth,noise){
  const low=matchMedia('(max-width:700px)').matches,r=random(81177),strokes=grassBrush(T),tileWidth=7.5;
  const contact=createContactField(T);
  const limits=low?[5.8,9.3,18,25]:[7.1,10.9,23,30];
  function material(level){
    const flat=level!==0;
    return new T.ShaderMaterial({side:T.DoubleSide,uniforms:{...common,uBend:{value:contact.texture},uBendRect:{value:contact.rect},uWarm:{value:.21},uStrokes:{value:strokes},uShadow:{value:shadows}},
      vertexShader:`uniform float uTime;uniform float uP;uniform sampler2D uBend;uniform sampler2D uOutcrop;uniform vec4 uBendRect;
        varying float vCoverage;
        varying vec3 vWorld;varying float vDepth;varying vec3 vPaint;varying vec2 vUv;
        void main(){vUv=uv;vec3 root=instanceMatrix[3].xyz;vec4 w=instanceMatrix*vec4(position,1.);
          float h=${flat?'uv.y':'uv.x'};
          float d=distance(cameraPosition.xz,root.xz)+.27*sin(root.x*2.6+root.z*3.1);
          float near=1.-smoothstep(${limits[0].toFixed(2)},${limits[1].toFixed(2)},d);
          float mid=1.-smoothstep(${limits[2].toFixed(2)},${limits[3].toFixed(2)},d);
          float cover=${level===0?'near':level===1?'(1.-near)*mid':'(1.-mid)*(1.-smoothstep(50.,58.,d))'};
          vCoverage=cover;
          if(cover<.002){gl_Position=vec4(2.,2.,2.,1.);vWorld=root;vPaint=vec3(0.);vDepth=0.;return;}
          vec3 press=texture2D(uBend,(root.xz-uBendRect.xy)/uBendRect.zw).rgb;
          vec2 push=(press.rg-vec2(128./255.))*2.;
          float sprout=smoothstep(.065,.40,uP);
          float stone=texture2D(uOutcrop,(root.xz+vec2(26.,48.))/vec2(52.,56.)).r;
          if(stone>.56){gl_Position=vec4(2.,2.,2.,1.);vWorld=root;vPaint=vec3(0.);vDepth=0.;return;}
          float growth=(1.-smoothstep(mix(-18.,7.,sprout)-2.,mix(-18.,7.,sprout)+1.,root.z))*mix(.15,1.,sprout);
          w.xz=root.xz+(w.xz-root.xz)*mix(.46,1.,cover);
          w.y=mix(root.y-.032,w.y,growth*mix(.26,1.,cover));
          w.xz+=push*(.60*h*h+.064*h)*growth;
          w.y-=min(.39,max(0.,w.y-root.y))*.69*press.b*h;
          float front=sin(uTime*.87-root.x*.50-root.z*.27);
          float roll=sin(uTime*1.71-root.x*.92+root.z*.69+.66*front);
          w.x+=h*h*(.066*front+.018*roll)*growth;w.z+=h*h*(.028*front-.013*roll)*growth;
          vPaint=instanceColor*mix(vec3(.46,.56,.42),vec3(1.21,1.14,.90),h);
          vPaint+=vec3(.020,.020,.001)*pow(h,3.)*(1.+front);
          vWorld=w.xyz;vec4 view=viewMatrix*w;vDepth=max(0.,-view.z);gl_Position=projectionMatrix*view;
        }`,
      fragmentShader:`
      ${grade}
      varying vec3 vPaint;varying vec2 vUv;varying float vCoverage;uniform sampler2D uShadow;uniform sampler2D uStrokes;
      void main(){vec3 paint=vPaint;
        ${flat?'vec4 fleck=texture2D(uStrokes,vUv);if(fleck.a<mix(.93,.35,vCoverage))discard;paint*=.60+.51*fleck.r;paint*=mix(.78,1.,smoothstep(.38,.70,fleck.a));':''}
        float shade=texture2D(uShadow,vec2((vWorld.x+36.)/72.,(vWorld.z+60.)/72.)).r;
        paint*=mix(vec3(.61,.72,.72),vec3(1.),shade);
        paint=oilPigment(paint,vec2(vWorld.x*.29-vWorld.z*.14,vWorld.y*.45+vWorld.z*.19),.85);
        gl_FragColor=vec4(grade(paint),1.);
        ${output}
      }`});
  }
  const gNear=ribbons(T),gFar=brushPlanes(T),mNear=material(0),mMid=material(1),mFar=material(2),map=new Map();
  const palette=['#4c6c5b','#597a61','#698862','#7d9b70','#90aa7d','#a5b17b','#adb37a','#b7b781'].map(s=>new T.Color(s));
  function seed(x,z,scale){
    if(Math.abs(x-road(z))<width(z)*.92+.04||Math.abs(x-river(z))<riverWidth(z)+.17||Math.hypot(x,z)<2.57)return;
    const h=scale*(.73+.58*r());
    const n=noise(x*.24,z*.26)*.62+noise(x*.54,z*.52)*.25+.13*noise(x*.12,z*.91);
    const tint=palette[Math.min(7,Math.floor(Math.max(0,Math.min(.999,(n-.5)*1.55+.46+(r()-.5)*.18))*8))].clone();
    tint.multiplyScalar(.69+.48*n+.15*r());
    const tx=Math.floor(x/tileWidth),tz=Math.floor(z/tileWidth),id=tx+','+tz;
    if(!map.has(id))map.set(id,{x:(tx+.5)*tileWidth,z:(tz+.5)*tileWidth,sites:[]});
    map.get(id).sites.push([x,terrain(x,z)-.012,z,h,r()*tau,tint]);
  }
  // Blue-noise-like jittered cells avoid isolated spikes and obvious parallel rows.
  const jump=low?.49:.415;
  for(let z=-50;z<7;z+=jump)for(let x=-24;x<24;x+=jump){
    const xx=x+r()*jump,zz=z+r()*jump;
    seed(xx,zz,.73+.48*noise(x*.55,z*.52)+r()*.21);
  }
  for(let i=0;i<(low?650:1050);i++){
    const z=1-r()*45;seed(road(z)+(r()<.5?-1:1)*(width(z)+.07+r()*.82),z,.69+r()*.64);
  }
  const obj=new T.Object3D(),tiles=[...map.values()];
  for(const tile of tiles){
    const sites=tile.sites,n=sites.length;
    tile.near=new T.InstancedMesh(gNear,mNear,n);tile.mid=new T.InstancedMesh(gFar,mMid,Math.ceil(n/2));
    tile.far=new T.InstancedMesh(gFar,mFar,Math.ceil(n/7));
    [tile.near,tile.mid,tile.far].forEach(m=>{m.name='Windlit meadow';scene.add(m);m.visible=false;});
    sites.forEach(([x,y,z,h,angle,paint],i)=>{
      obj.position.set(x,y,z);obj.rotation.y=angle;obj.scale.set(h,h,h);obj.updateMatrix();
      tile.near.setMatrixAt(i,obj.matrix);tile.near.setColorAt(i,paint);
      if(i%2===0){obj.scale.set(h*1.20,h*.99,h*1.20);obj.updateMatrix();tile.mid.setMatrixAt(i/2,obj.matrix);tile.mid.setColorAt(i/2,paint);}
      if(i%7===0){obj.scale.set(h*1.64,h*.93,h*1.64);obj.updateMatrix();tile.far.setMatrixAt(i/7,obj.matrix);tile.far.setColorAt(i/7,paint);}
    });
    [tile.near,tile.mid,tile.far].forEach(m=>m.computeBoundingSphere());
    tile.sites=null;
  }
  let lastX=1e4,lastZ=1e4;
  return (player,camera,cat,time=0)=>{
    contact.update(time,player,cat);
    const v=camera?.position||player||{x:1,z:4};if(Math.abs(v.x-lastX)+Math.abs(v.z-lastZ)<.65)return;
    lastX=v.x;lastZ=v.z;
    for(const tile of tiles){
      const dist=Math.hypot(tile.x-v.x,tile.z-v.z);
      // A mesh disappears only after every root in it has finished blending.
      const margin=.71*tileWidth+1.08;
      tile.near.visible=dist-margin<limits[1];
      tile.mid.visible=dist+margin>limits[0]&&dist-margin<limits[3];
      tile.far.visible=dist+margin>limits[2]&&dist-margin<58;
    }
  };
}

