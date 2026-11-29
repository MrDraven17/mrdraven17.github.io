// Wardrobe finishes for the photographer: washed indigo denim for the jacket and a
// canvas high-top boot on a white rubber sole. Both are derived from the avatar's
// own UV layout and rest-space geometry, so the rig and its outlines are unchanged.

const hash=(x,y)=>{const s=Math.sin(x*127.1+y*311.7)*43758.5453;return s-Math.floor(s);};

/** Repaint the jacket's blue cloth as denim. The mustard hood lining keeps its colour. */
export function denimTexture(T,map){
  const source=map.image,S=1536,k=S/768;
  const canvas=document.createElement('canvas');canvas.width=canvas.height=S;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(source,0,0,S,S);
  const image=ctx.getImageData(0,0,S,S),d=image.data;
  // Slubs run down the warp. One value per column with a slow drift along the length.
  const slub=new Float32Array(S);for(let x=0;x<S;x++)slub[x]=hash(x,7.3)*.6+hash(Math.floor(x/3),1.9)*.4;
  for(let y=0;y<S;y++)for(let x=0;x<S;x++){
    const i=(y*S+x)*4,r=d[i],g=d[i+1],b=d[i+2];
    if(b<r*1.12)continue; // hood lining, drawcord tips
    // The painted folds stay as the wash: bright ridges fade, the valleys stay dark.
    let l=(r*.30+g*.45+b*.25)/255;
    l=Math.max(0,Math.min(1,(l-.30)/.36));l=l*l*(3-2*l);
    const twill=((x+y)%6<2?-.055:0)+((x-2*y+4096)%13===0?.03:0);
    const streak=(slub[x]-.5)*.11*(.6+.4*hash(Math.floor(y/41),x*.013));
    const grain=(hash(x,y)-.5)*.05;
    const v=Math.max(0,Math.min(1,l+twill+streak+grain));
    // Raw indigo to stone-washed blue.
    d[i]=24+v*(118-24);d[i+1]=40+v*(150-40);d[i+2]=70+v*(186-70);
  }
  ctx.putImageData(image,0,0);
  // Seams in the 768 px template: placket, hem band, pockets, side panels and cuffs.
  const seams=[
    [[372,404],[372,720]],[[396,404],[396,720]],
    [[78,694],[690,694]],[[78,700],[690,700]],[[80,737],[688,737]],
    [[282,495],[360,497],[357,540],[322,563],[287,543],[282,495]],
    [[410,497],[487,495],[482,543],[447,563],[412,540],[410,497]],
    [[286,506],[356,508]],[[414,508],[483,506]],
    [[233,498],[233,694]],[[536,498],[536,694]],
    [[8,300],[230,300]],[[538,300],[760,300]],[[8,306],[230,306]],[[538,306],[760,306]],
    [[10,338],[228,338]],[[540,338],[758,338]],
    [[20,128],[226,132]],[[542,132],[748,128]],
  ];
  const path=points=>{ctx.beginPath();points.forEach(([x,y],n)=>n?ctx.lineTo(x*k,y*k):ctx.moveTo(x*k,y*k));};
  // Abrasion along each seam, then the copper topstitching.
  ctx.lineCap='round';ctx.lineJoin='round';
  ctx.strokeStyle='rgba(176,201,226,.20)';ctx.lineWidth=13;for(const s of seams){path(s);ctx.stroke();}
  ctx.strokeStyle='rgba(18,30,52,.42)';ctx.lineWidth=3.2;for(const s of seams){path(s);ctx.stroke();}
  ctx.setLineDash([6.5,4.5]);ctx.lineCap='butt';
  ctx.strokeStyle='#d79a4b';ctx.lineWidth=2.6;for(const s of seams){path(s);ctx.stroke();}
  ctx.setLineDash([]);
  // Copper shank buttons down the placket.
  for(const y of [452,508,564,623,682]){
    ctx.fillStyle='#8a5a2c';ctx.beginPath();ctx.arc(384*k,y*k,5.2*k,0,7);ctx.fill();
    ctx.fillStyle='#d6a15c';ctx.beginPath();ctx.arc(383.2*k,(y-.8)*k,3.3*k,0,7);ctx.fill();
  }
  const texture=new T.CanvasTexture(canvas);
  texture.flipY=map.flipY;texture.colorSpace=map.colorSpace;
  texture.wrapS=map.wrapS;texture.wrapT=map.wrapT;
  texture.anisotropy=8;texture.generateMipmaps=true;texture.minFilter=T.LinearMipmapLinearFilter;
  texture.needsUpdate=true;
  return texture;
}

// Loose cloth below the ribs trails the body's motion and stands off the jeans.
export const hemSwayGLSL=`
uniform vec3 clothSway;
vec3 hemSway(vec3 p,vec3 n){
  // p is the source (bind) position; see character/proportion.js.
  float torso=1.-smoothstep(.19,.29,abs(p.x));
  float w=(1.-smoothstep(.84,1.13,p.y))*torso;
  // The back panel lies flat on the spine instead of ballooning behind the hips.
  float back=smoothstep(.0,.11,p.z)*torso*(1.-smoothstep(1.30,1.48,p.y));
  // Broad across the shoulder blades and straight down to the hem.
  return clothSway*w*w+n*(.003*w)+vec3(0.,0.,(.128-p.z)*.80*back);
}
`;

// Straight-leg trousers: the same width from the knee down, hem resting on the shoe.
export const trouserGLSL=`
vec3 straightLeg(vec3 p,float sourceY){
  float low=1.-smoothstep(.26,.78,sourceY);
  vec2 c=vec2(sign(p.x)*bootPivot.x,bootPivot.z);
  p.xz=c+(p.xz-c)*(1.+.22*low);
  p.y-=.040*(1.-smoothstep(.162,.34,sourceY));
  return p;
}
`;

// Rest-space finish for the boots. The avatar faces -Z, so the toe is at z = -.162.
// Vertex colour still tells laces, eyelets and stitching (tan) from the upper.
export const highTopGLSL=`
  vec3 bootRest=restPosition;
  // Low-cut: the collar ends at the ankle and the trouser leg drops into it.
  if(bootRest.y>.160)discard;
  float lx=abs(bootRest.x);
  vec3 rubber=vec3(.80,.77,.67),canvasBlack=vec3(.020,.021,.024),lace=vec3(.78,.76,.69);
  float tanThread=smoothstep(.22,.30,vColor.r);
  // Canvas upper with a plain weave that reads at arm's length.
  float weave=.5+.5*sin(bootRest.y*2300.)*sin((bootRest.z+lx*.6)*2300.);
  vec3 boot=canvasBlack*(1.+.55*weave);
  boot=mix(boot,lace,tanThread);
  // Brushed metal eyelets sit in the tan clusters beside the tongue; keep them pale.
  // Rubber toe cap and its bumper line.
  float cap=1.-smoothstep(-.112,-.104,bootRest.z+.42*abs(lx-.056));
  cap*=1.-smoothstep(.078,.086,bootRest.y);
  boot=mix(boot,rubber,cap);
  float bumper=cap*(1.-smoothstep(.0012,.0026,abs(bootRest.z+.42*abs(lx-.056)+.119)));
  boot=mix(boot,rubber*.62,bumper*.8);
  // Foxing tape around the sole with one dark pinstripe, over a gum outsole.
  float foxing=1.-smoothstep(.045,.049,bootRest.y);
  boot=mix(boot,rubber,foxing);
  float stripe=(1.-smoothstep(.0016,.0026,abs(bootRest.y-.0375)))*foxing;
  boot=mix(boot,vec3(.05,.045,.05),stripe);
  boot=mix(vec3(.21,.13,.07),boot,smoothstep(.004,.011,bootRest.y));
  // Round ankle patch on the inside of each boot.
  float inner=1.-smoothstep(.050,.058,lx);
  float ring=length(vec2(bootRest.z-.030,bootRest.y-.112));
  float badge=inner*(1.-smoothstep(.0195,.0210,ring));
  boot=mix(boot,rubber,badge);
  boot=mix(boot,vec3(.07,.09,.16),badge*smoothstep(.0140,.0150,ring)*(1.-smoothstep(.0165,.0175,ring)));
  boot=mix(boot,vec3(.07,.09,.16),badge*(1.-smoothstep(.0040,.0052,ring)));
  // White heel stay up the back seam.
  float heel=smoothstep(.086,.090,bootRest.z)*(1.-smoothstep(.012,.016,abs(lx-.056)))*smoothstep(.049,.052,bootRest.y);
  boot=mix(boot,rubber,heel*.9);
  if(!gl_FrontFacing)boot=vec3(.035,.034,.036);
  diffuseColor.rgb=boot;
`;
