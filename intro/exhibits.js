const plates = [
  { id:'silence', title:'Traces of Silence', page:'7-024', field:'工业遗存摄影', alt:'穿过旧厂房的纵深，天光从钢架之间落下。' },
  { id:'analog', title:'Draven’s analoge album', page:'1-008', field:'胶片摄影', alt:'街角的绿色电车在胶片里留下运动的残影。' },
  { id:'wolne', title:'Wolne Tory', cover:new URL('./../assets/web-m/original-pages/6-033.webp',import.meta.url).href, field:'空间设计', alt:'Wolne Tory 厂房、步行桥和公共空间的整体鸟瞰图。' },
  { id:'current', title:'In the Current', page:'3-012', field:'摄影', alt:'我在洪流之中，系列摄影作品。' },
];
const clamp = (v, low, high) => Math.max(low,Math.min(high,v));
function smooth(a,b,v){ const u=clamp((v-a)/(b-a),0,1);return u*u*(3-2*u); }

function printedTexture(T, record, notify) {
  const surface = document.createElement('canvas');
  surface.width=768; surface.height=508;
  const ctx=surface.getContext('2d');
  const map=new T.CanvasTexture(surface);
  map.colorSpace=T.SRGBColorSpace;
  const image=new Image();
  let cssWidth=220;
  function draw() {
    ctx.clearRect(0,0,768,508);
    ctx.fillStyle='#efead7';ctx.fillRect(0,0,768,508);
    if (image.complete && image.naturalWidth) {
      const scale=Math.max(754/image.width,423/image.height);
      ctx.save();ctx.beginPath();ctx.rect(7,7,754,423);ctx.clip();
      ctx.drawImage(image,7+(754-image.width*scale)/2,7+(423-image.height*scale)/2,image.width*scale,image.height*scale);
      ctx.restore();
    }
    ctx.fillStyle='#263830';
    ctx.font=Math.round(clamp(768*13/cssWidth,34,58))+'px Georgia';
    ctx.fillText(record.title,18,484,730);
    map.needsUpdate=true;
  }
  draw();
  return {map, resize(width){if(Math.abs(cssWidth-width)>2){cssWidth=width;draw();}},
    load(){ image.onload=()=>{draw();notify();};image.src=record.cover || 'assets/hero-cards/pages-'+record.page+'.webp'; }};
}

function reverseTexture(T, record) {
  const canvas=document.createElement('canvas');
  canvas.width=512;canvas.height=340;
  const g=canvas.getContext('2d');
  g.fillStyle='#e6e1d0';g.fillRect(0,0,512,340);
  g.strokeStyle='#97a18f';g.lineWidth=1;g.strokeRect(13,13,486,314);
  g.fillStyle='#31433b';g.font='21px "Microsoft YaHei",sans-serif';g.fillText(record.field,32,66);
  g.font='34px Georgia';g.fillText(record.title,32,201,448);
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
  return map;
}

// Physical placements are defined only by the canonical end camera. Free look changes projections.
const wide=[[-.72,.20,.173,9.4],[-.28,.375,.187,8.1],[.29,.17,.196,7.8],[.72,.37,.176,9.5]];
const tall=[[-.50,.565,.325,8.6],[.50,.553,.325,8],[-.49,.245,.325,7.9],[.50,.235,.325,9.4]];
const corners=[[-.52,-.352],[.52,-.352],[.52,.352],[-.52,.352]];

export function createExhibits(T,scene,container,onReady=()=>{}) {
  const outline=new T.BoxGeometry(1.04,.704,.019), edges=new T.EdgesGeometry(outline);
  const plate=new T.PlaneGeometry(1,.6615);
  const edgeMaterial=new T.LineBasicMaterial({color:0xffedc4,transparent:true,opacity:.89});
  const glassMat=new T.MeshBasicMaterial({color:0xe4ecdf,transparent:true,opacity:.18,side:T.DoubleSide,depthWrite:false});
  const target=new T.Vector3(),forward=new T.Vector3(),eye=new T.Vector3(),corner=new T.Vector3(),origin=new T.Vector3();
  const pieces=plates.map((work,index)=>{
    const obj=new T.Group();obj.visible=false;obj.name='Portfolio plate '+work.title;
    const print=printedTexture(T,work,onReady);
    const front=new T.Mesh(plate,new T.MeshBasicMaterial({map:print.map,fog:false,side:T.FrontSide,depthWrite:true}));
    front.position.z=.012;front.renderOrder=3;
    const reverse=new T.Mesh(plate,new T.MeshBasicMaterial({map:reverseTexture(T,work),fog:false,side:T.FrontSide}));
    reverse.position.z=-.012;reverse.rotation.y=Math.PI;
    const gloss=new T.Mesh(plate,new T.ShaderMaterial({
      transparent:true,depthWrite:false,uniforms:{strength:{value:0},sweep:{value:0}},
      vertexShader:'varying vec2 uv0; void main(){uv0=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
      fragmentShader:'varying vec2 uv0; uniform float strength;uniform float sweep;void main(){float d=abs(uv0.x*.72+uv0.y*.28-sweep);float a=(1.-smoothstep(.025,.23,d))*.22*strength;gl_FragColor=vec4(1.,.90,.69,a);}',
    }));gloss.position.z=.015;gloss.renderOrder=4;
    obj.add(new T.Mesh(outline,glassMat),new T.LineSegments(edges,edgeMaterial),front,reverse,gloss);scene.add(obj);
    // A button, not a link: no address in the status bar. The card's own lift and
    // sheen answer hover and keyboard focus; the click takes the page's passage to About.
    const a=document.createElement('button');a.type='button';a.className='fog-card-hit';a.draggable=false;a.hidden=true;
    a.setAttribute('aria-label',work.title+' · 进入关于我');
    a.addEventListener('click',()=>{
      const passage=container.closest('.fog-intro')?.querySelector('a.fog-continue');
      if(passage)passage.click();else location.hash='#about';
    });
    container.append(a);
    const state={obj,print,gloss,a,index,hover:false,focus:false,level:0,px:0,py:0};
    function pointer(e){const r=a.getBoundingClientRect();state.px=clamp((e.clientX-r.left)/r.width*2-1,-1,1);
      state.py=clamp((e.clientY-r.top)/r.height*2-1,-1,1);onReady();}
    a.addEventListener('pointerenter',e=>{if(e.pointerType!=='touch'){state.hover=true;pointer(e);}});
    a.addEventListener('pointermove',e=>{if(e.pointerType!=='touch')pointer(e);});
    a.addEventListener('pointerleave',()=>{state.hover=false;state.px=state.py=0;onReady();});
    a.addEventListener('focus',()=>{state.focus=true;onReady();});a.addEventListener('blur',()=>{state.focus=false;onReady();});
    return state;
  });
  let loaded=false,allowed=false,showing=false;
  function update(p,camera,canonical,w,h,dt=1/60,time=0,disabled=false) {
    allowed=p>.975 && !disabled;
    if(p>.30 && !loaded){loaded=true;pieces.forEach(piece=>piece.print.load());}
    if(p<=.785 || disabled){
      if(showing)for(const {obj,a} of pieces){obj.visible=false;a.hidden=true;}
      showing=false;return;
    }
    showing=true;
    const layout=w/h<1.08?tall:wide;
    origin.set(2.1,2.55,-32);
    forward.set(0,0,-1).applyQuaternion(canonical.quaternion);
    for(const item of pieces) {
      const {obj,print,gloss,a,index:i}=item,flight=smooth(.785+i*.013,.934+i*.013,p);
      obj.visible=flight>.001 && !disabled;
      if(!obj.visible){a.hidden=true;continue;}
      const [x,y,widthFraction,layoutDepth]=layout[i];
      const frac=layout===tall?Math.min(widthFraction,.177*h/w):widthFraction;
      const depth=layoutDepth+4.2;
      const desired=allowed && (item.hover||item.focus) ? 1 : 0;
      item.level+=(desired-item.level)*(1-Math.exp(-12*clamp(dt||1/60,.008,.12)));
      if(Math.abs(desired-item.level)>.012)onReady();
      const lift=item.level;
      target.set(x,y,.15).unproject(canonical).sub(canonical.position);
      target.multiplyScalar(depth/target.dot(forward)).add(canonical.position);
      obj.position.lerpVectors(origin,target,flight);
      const breath=Math.sin(time*(1.21+i*.055)+i*1.43);
      obj.position.y+=Math.sin(Math.PI*flight)*(.34+i*.10)+lift*.105+breath*.085*flight;

      const span=2*depth*Math.tan(T.MathUtils.degToRad(canonical.fov)*.5)*canonical.aspect;
      obj.scale.setScalar(span*frac*(.13+.87*flight)*(1+.10*lift));
      obj.quaternion.copy(canonical.quaternion);
      obj.rotateY((i%2?1:-1)*(.12+(1-flight)*1.0)+lift*(.07+item.px*.16));
      obj.rotateX(lift*(-.06-item.py*.13));obj.rotateZ((i%2?1:-1)*(.012+(1-flight)*.15));
      gloss.visible=lift>.01;gloss.material.uniforms.strength.value=lift;
      gloss.material.uniforms.sweep.value=.46+.28*item.px+.15*Math.sin(time*1.65+i);
      print.resize(w*frac);
      if(!allowed){a.hidden=true;continue;}
      obj.updateMatrixWorld();let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity,clipped=false;
      for(const [cx,cy] of corners){
        corner.set(cx,cy,0).applyMatrix4(obj.matrixWorld);
        eye.copy(corner).applyMatrix4(camera.matrixWorldInverse);
        if(eye.z >= -Math.max(camera.near,.10)){clipped=true;break;}
        corner.project(camera);minX=Math.min(minX,corner.x);maxX=Math.max(maxX,corner.x);minY=Math.min(minY,corner.y);maxY=Math.max(maxY,corner.y);
      }
      const visible=!clipped && maxX>-.998 && minX<.998 && maxY>-.998 && minY<.998;
      if(a.hidden===visible)a.hidden=!visible;
      if(!visible){item.hover=false;item.px=item.py=0;continue;}
      // Clip touch targets to the viewport when the player approaches the edge of a physical print.
      minX=clamp(minX,-1,1);maxX=clamp(maxX,-1,1);minY=clamp(minY,-1,1);maxY=clamp(maxY,-1,1);
      const left=Math.round((1+(minX+maxX)/2)*w/2),top=Math.round((1-(minY+maxY)/2)*h/2);
      const width=Math.round((maxX-minX)*w/2),height=Math.round((maxY-minY)*h/2);
      if(left!==item.left||top!==item.top||width!==item.width||height!==item.height){
        Object.assign(a.style,{left:left+'px',top:top+'px',width:width+'px',height:height+'px'});
        Object.assign(item,{left,top,width,height});
      }
      a.style.zIndex=String(Math.max(0,Math.round(500-obj.position.distanceTo(camera.position)*4)));
    }
  }
  return {update,get positions(){return pieces.map(({obj})=>obj.position.toArray());}};
}
