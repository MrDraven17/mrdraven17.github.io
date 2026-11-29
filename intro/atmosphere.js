import {oilGLSL} from './oil.js';
// Peaks, cirques, strata and the clouds all originate from numerical fields.
// The distal terrain is a mesh, so its ridges retain their profile on a turn.
const tau=Math.PI*2;
const bounded=x=>Math.max(0,Math.min(1,x));
function smooth(a,b,x){const t=bounded((x-a)/(b-a));return t*t*(3-2*t);}
function random(seed){return()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
function noise(seed){
  const r=random(seed),a=Float32Array.from({length:4096},r);
  return (x,y)=>{const i=Math.floor(x),j=Math.floor(y),u=smooth(0,1,x-i),v=smooth(0,1,y-j);
    const at=(xx,zz)=>a[(xx&63)+(zz&63)*64];
    return (at(i,j)*(1-u)+at(i+1,j)*u)*(1-v)+(at(i,j+1)*(1-u)+at(i+1,j+1)*u)*v;};
}
function makeRange(T){
  const n=noise(7103),r=random(6775);
  // A dominant left-hand horn and a chain of smaller passes around the horizon.
  const summits=[[-.46,82,31.5,14,16],[-.24,86,23,15,14],[.11,91,13,18,15],[.39,93,14,17,18],[.61,86,19.8,20,17],[.80,89,17.0,18,16],
    [1.11,90,30,17,19],[1.34,84,20,16,16],[1.67,88,25,15,14],[2.05,84,29,15,21],[2.3,89,21,13,16],
    [2.67,91,25,15,21],[3.01,86,18,18,17],[-2.92,87,28,16,18],[-2.49,84,25,15,15],[-2.28,88,23,16,18],
    [-1.94,88,29,18,21],[-1.68,92,24,17,18],[-1.37,86,23,18,20],[-1.05,87,29,16,17],[-.75,85,19,14,17]];
  const peaks=summits.map(([a,d,h,w,b],i)=>({x:Math.sin(a)*d,z:-Math.cos(a)*d,h,w,b,k:i*.74,xx:Math.cos(a),zz:Math.sin(a)}));
  const companions=[];
  peaks.forEach((p,i)=>{
    const off=(i%2?1:-1)*(.42+.20*r())*p.w;
    companions.push({...p,x:p.x+off*p.xx+2.9*p.zz,z:p.z+off*p.zz-2.9*p.xx,h:p.h*(.60+.22*r()),w:p.w*.72,b:p.b*.80,k:p.k+2.13});
    p.w*=1.23;p.b*=1.15;
  });
  peaks.push(...companions);
  function h(x,z){
    let tallest=0;
    const coarse=n(x*.13+7,z*.13),med=n(x*.35,z*.35),fine=n(x*.83,z*.83);
    for(const p of peaks){
      const dx=x-p.x,dz=z-p.z;
      if(Math.abs(dx)>41||Math.abs(dz)>41)continue;
      const lx=(dx*p.xx+dz*p.zz)/p.w,ly=(-dx*p.zz+dz*p.xx)/p.b;
      const angle=Math.atan2(ly,lx),dist=Math.hypot(lx,ly);
      const spurs=1+.18*Math.cos(angle*3+p.k)+.13*Math.cos(angle*5-p.k+dist*1.1)+.075*Math.cos(angle*7+p.k*.23);
      const erode=(coarse-.50)*.092+(med-.50)*.053;
      const shape=Math.max(0,1-Math.max(0,dist/spurs+erode));
      tallest=Math.max(tallest,p.h*shape**1.22);
    }
    const d=Math.hypot(x,z),a=Math.atan2(x,-z),crest=4.0+1.0*Math.sin(a*4.1)+1.1*Math.sin(a*6.0)+1.2*coarse;
    const bulk=smooth(56,74,d)*(1-smooth(92,108,d));
    const crestCut=(1-Math.abs(2*n(x*.28+z*.12,z*.21)-1))**2;
    const gullies=((.50*med+.25*coarse+.25*fine-.50)*3.6-crestCut*.86)*smooth(2,15,tallest);
    return -3+smooth(54,66,d)*(4.2+crest*bulk+.623*tallest+1.42*coarse+.86*med+.38*fine+gullies);
  }
  const verts=[],idx=[],segments=600,bands=31;
  for(let z=0;z<=bands;z++)for(let i=0;i<=segments;i++){
    const seam=i===segments?0:i;
    const jitter=Math.sin(seam*57.534+z*19.75)*.24;
    const a=(seam+jitter)/segments*tau,dist=54+z*(51/bands)+Math.sin(seam*32.94+z*71.21)*.65;
    const x=Math.sin(a)*dist,zz=-Math.cos(a)*dist;
    verts.push(x,h(x,zz),zz);
    if(z<bands && i<segments){
      const k=z*(segments+1)+i,j=k+segments+1;
      if((i+z)%2)idx.push(k,j,k+1,k+1,j,j+1);else idx.push(k,j,j+1,k,j+1,k+1);
    }
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(verts,3));g.setIndex(idx);g.computeVertexNormals();return g;
}
const vert=`
varying vec3 vLocal;varying vec3 vTerrainN;void main(){vLocal=position;vTerrainN=normal;vec3 p=position+vec3(cameraPosition.x*.85,0.,cameraPosition.z*.85);
gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`;
function createMountains(T,scene,common,output){
  const mat=new T.ShaderMaterial({side:T.DoubleSide,uniforms:common,vertexShader:vert,
    fragmentShader:`
    ${oilGLSL}
    varying vec3 vLocal;varying vec3 vTerrainN;uniform float uP;uniform vec3 uHaze;
    float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
    float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
    void main(){
      vec3 p=vLocal,n=normalize(cross(dFdx(p),dFdy(p)));if(n.y<0.)n=-n;vec3 smoothN=normalize(vTerrainN);if(smoothN.y<0.)smoothN=-smoothN;n=normalize(mix(n,smoothN,.66));
      float side=dot(n,normalize(vec3(-.72,.66,.29)));
      float flakes=noise(p.xz*1.34+p.y*.33)*.46+noise(p.xz*.41-p.y*.19)*.54;
            float fissure=noise(vec2(p.x*.49-p.y*.18,p.z*.66+p.y*.68))*.62+noise(p.xz*1.13+p.y*.18)*.38;
      float scars=abs(sin(.62*p.y+p.x*.47-p.z*.40+4.8*noise(p.xz*.22)+2.2*fissure));
            float cleft=abs(noise(vec2((p.x*.52+p.z*.37)+p.y*.23,p.y*.31-p.z*.15))-.5);
      float crag=smoothstep(.018,.14,cleft);
      float relief=smoothstep(.13,.67,side+.32*(flakes-.5)+.17*(crag-.5));
      vec3 shadow=mix(vec3(.056,.094,.113),vec3(.134,.207,.220),flakes);
      vec3 rock=mix(shadow,mix(vec3(.298,.348,.315),vec3(.514,.504,.425),flakes),relief);
      rock*=.64+.15*smoothstep(.025,.19,scars)+.15*fissure+.21*crag;
      float ice=smoothstep(14.,24.5,p.y+5.1*n.y+2.8*(flakes-.5)+1.5*scars);
      float ledge=clamp(n.y*.95+.34*(flakes-.5),0.,1.);
            float shelf=smoothstep(.19,.66,ledge+.27*clamp(.55-abs(side-.32),0.,1.)+.46*(crag-.57));
      float snow=smoothstep(.40,.55,ice*(.19+.80*shelf)+(1.-scars)*.10+.23*(flakes-.50));
      vec3 firn=mix(vec3(.421,.514,.541),vec3(.936,.899,.772),smoothstep(.17,.65,side+.14*flakes));
      vec3 pigment=mix(rock,firn,snow);
      float foothill=1.-smoothstep(7.4,14.2,p.y+2.*flakes);
      pigment=mix(pigment,mix(vec3(.166,.288,.286),vec3(.416,.482,.388),clamp(.3+.48*relief+.22*flakes,0.,1.)),foothill);
      // A broken, cool ink follows the eroded ravine and snow ledge, only on
      // the shaded faces. A derivative-scaled width filters receding lines.
      float width=clamp(fwidth(scars),.023,.18);
      float cragInk=(1.-smoothstep(.02,.035+width*.66,scars))*smoothstep(.12,.60,1.-relief)*smoothstep(8.,17.,p.y);
      pigment*=mix(vec3(1.),vec3(.66,.75,.79),cragInk*(.35+.46*flakes));
      pigment=oilPigment(pigment,vec2(.068*p.x-.055*p.z,.124*p.y+.019*p.x),1.46);
      pigment=mix(pigment,vec3(.66,.738,.726),.115+.09*(1.-smoothstep(8.,28.,p.y)));
      float wash=smoothstep(.64,.86,uP);
      vec3 quiet=mix(uHaze,vec3(.56,.58,.54)+dot(pigment,vec3(.22,.64,.14))*.16,.045+.13*smoothstep(.13,.60,uP));
      gl_FragColor=vec4(mix(quiet,pigment,wash),1.);
      ${output}
    }`});
  const ridge=new T.Mesh(makeRange(T),mat);ridge.frustumCulled=false;ridge.name='Procedural alpine watershed';scene.add(ridge);
}

export function createAtmosphere(T,scene,common,output){
  const sky=new T.Mesh(new T.SphereGeometry(29,32,16),new T.ShaderMaterial({
    uniforms:common,side:T.BackSide,depthWrite:false,depthTest:false,
    vertexShader:`varying vec3 vDir;void main(){vDir=position;gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+position,1.);gl_Position.z=gl_Position.w*.999999;}`,
    fragmentShader:`
      uniform float uP;varying vec3 vDir;
      void main(){
        vec3 d=normalize(vDir);float h=smoothstep(-.025,.385,d.y);
        vec3 blue=mix(vec3(.693,.789,.752),vec3(.126,.327,.422),h);
        float sun=pow(max(0.,dot(d,normalize(vec3(-.68,.23,-.55)))),7.);
        blue=mix(blue,vec3(.951,.872,.713),sun*.36);
        vec3 pale=mix(vec3(.751,.724,.657),vec3(.868,.851,.792),smoothstep(-.09,.50,d.y));
        gl_FragColor=vec4(mix(pale,blue,smoothstep(.66,.884,uP)),1.);
        ${output}
      }`
  }));sky.frustumCulled=false;sky.renderOrder=-12;scene.add(sky);createMountains(T,scene,common,output);

  const layouts=[
    [0,.34,.287,.52,.253],[1,-.79,.308,.48,.225],[2,-.37,.157,.32,.041],[2,.82,.155,.24,.046],
    [3,1.10,.42,.62,.30],[1,1.85,.34,.62,.24],[2,2.25,.21,.54,.135],
    [0,2.80,.47,.64,.32],[2,-2.86,.22,.55,.12],[3,-2.44,.40,.59,.30],
    [1,-1.78,.37,.64,.25],[2,-1.08,.21,.45,.11],[2,.83,.24,.34,.078],
    [2,-.43,.163,.181,.071,1],[2,.21,.135,.212,.057,1],[2,1.41,.151,.22,.075,1],[2,2.32,.148,.24,.071,1],[2,-2.27,.145,.25,.063,1],[2,-1.34,.157,.21,.075,1]];
  const family=Array.from({length:4},()=>[]);
  layouts.forEach(([kind,az,el,sx,sy,veil=0],idx)=>family[kind].push({az,el,sx,sy,idx,veil}));
  const group=new T.Group();group.name='Procedurally rolled cumulus / haze banks';scene.add(group);
  function spawn(kind,w,h,bytes){
    const tex=new T.DataTexture(new Uint8Array(bytes),w,h,T.RGBAFormat);
    tex.flipY=true;tex.generateMipmaps=true;tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;tex.needsUpdate=true;
    const list=family[kind],positions=[],uv=[],indices=[],attrs=[],veils=[];
    list.forEach(({az,el,sx,sy,idx,veil},i)=>{
      for(const [cx,cy,u,v] of [[-1,-1,0,0],[1,-1,1,0],[-1,1,0,1],[1,1,1,1]]){
        const a=az+cx*sx,b=el+cy*sy;
        const rad=veil?66:113;
        positions.push(Math.sin(a)*Math.cos(b)*rad,Math.sin(b)*rad,-Math.cos(a)*Math.cos(b)*rad);uv.push(u,v);attrs.push(idx);veils.push(veil);
      }
      const k=i*4;indices.push(k,k+1,k+2,k+2,k+1,k+3);
    });
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setAttribute('phase',new T.Float32BufferAttribute(attrs,1));g.setAttribute('veil',new T.Float32BufferAttribute(veils,1));g.setIndex(indices);
    const mat=new T.ShaderMaterial({side:T.DoubleSide,transparent:true,depthWrite:false,depthTest:true,uniforms:{...common,uPuffs:{value:tex}},
      vertexShader:`uniform float uSkyTime;attribute float phase;attribute float veil;varying float vVeil;varying float vPhase;varying vec2 vUv;void main(){vUv=uv;vVeil=veil;vPhase=phase;float a=mod(uSkyTime*(.0028+.00070*sin(phase)+.0011*veil),6.283185);
      a+=.0018*sin(.13*uSkyTime+phase);
      vec3 p=position;p.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*p.xz;
      p.y+=(.10+.22*veil)*sin(uSkyTime*.09+phase);
      gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition*vec3(1.-veil*.15,1.-veil,1.-veil*.15)+p,1.);if(veil<.5)gl_Position.z=gl_Position.w*.99998;}`,
      fragmentShader:`${oilGLSL}
      varying vec2 vUv;varying float vVeil;varying float vPhase;uniform sampler2D uPuffs;uniform float uP;uniform float uSkyTime;
      void main(){
        float age=uSkyTime*mix(.079,.119,vVeil)+vPhase;
        vec2 eddy=vec2(sin(vUv.y*8.3+age)+.42*sin(vUv.x*6.-age*.65),cos(vUv.x*8.9-age*.82)+.34*sin(vUv.y*7.3+age*.68));
        vec2 local=vUv+eddy*mix(.0035,.0060,vVeil);
        vec4 data=texture2D(uPuffs,local);if(data.a<.018)discard;
        float warm=smoothstep(.38,.89,data.g);
        vec3 umbra=mix(vec3(.274,.310,.388),vec3(.416,.459,.490),data.b*.73);
        vec3 light=mix(vec3(.762,.770,.699),vec3(.995,.952,.809),warm);
        vec3 dry=texture2D(uOil,vec2(vUv.x*2.6-vUv.y*.24,vUv.y*2.05)).rgb;
        float fold=data.r+(dry.g-.5)*.058;
        float face=.47*smoothstep(.46,.75,fold)+.53*smoothstep(.53,.68,fold);
        vec3 cloud=mix(umbra,light,face*.89+.085*smoothstep(.52,.82,data.r));
        cloud=mix(cloud,vec3(.98,.947,.822),smoothstep(.68,.88,fold)*.70);
        float penumbra=1.-smoothstep(.016,.105+fwidth(data.g),abs(data.g-.36));
        cloud*=1.-.038*penumbra;
        float silver=smoothstep(.10,.66,1.-data.a)*smoothstep(.34,.78,data.g);
        cloud=mix(cloud,vec3(1.,.949,.799),silver*.51);
        cloud=oilPigment(cloud,vec2(1.68*vUv.x+vUv.y*.29,1.04*vUv.y),.43);
        vec3 subdued=mix(vec3(.793,.769,.708),vec3(.865,.843,.786),data.r);
        gl_FragColor=vec4(mix(subdued,cloud,smoothstep(.65,.89,uP)),smoothstep(.21,.73,data.a+(dry.g-.5)*.27)*mix(1.,.41,vVeil));
        ${output}
      }`});
    const m=new T.Mesh(g,mat);m.frustumCulled=false;m.renderOrder=-11+kind*.01;group.add(m);
  }
  // Wait for the inexpensive worker bake; no volume marching in the frame loop.
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./cloud-worker.js',import.meta.url));
    let count=0;worker.onmessage=e=>{const {i,w,h,pixels}=e.data;spawn(i,w,h,pixels);if(++count===4){worker.terminate();resolve();}};
    worker.onerror=e=>{worker.terminate();reject(Error('Cloud field could not be generated: '+e.message));};
    worker.postMessage({low:matchMedia('(max-width:700px)').matches});
  });
}






