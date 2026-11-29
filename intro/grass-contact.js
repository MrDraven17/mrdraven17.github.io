// Persistent, world-anchored grass depression. The direction of travel bends
// each blade forward while a radial component parts the grass at either boot.
export function createContactField(T){
  const width=160,height=184,cell=.32,left=-25.6,back=-48;
  const pixels=new Uint8Array(width*height*4),bendX=new Float32Array(width*height);
  const bendZ=new Float32Array(width*height),flatten=new Float32Array(width*height),active=new Set();
  for(let k=0;k<pixels.length;k+=4){pixels[k]=pixels[k+1]=128;pixels[k+3]=255;}
  const texture=new T.DataTexture(pixels,width,height,T.RGBAFormat);
  texture.magFilter=texture.minFilter=T.LinearFilter;texture.needsUpdate=true;
  let last=-1;
  const walkers=[{prev:null,radius:.90,load:.96},{prev:null,radius:.48,load:.60}];
  function stamp(x,z,radius,load,vx,vz,gain){
    const col=Math.floor((x-left)/cell),row=Math.floor((z-back)/cell),steps=Math.ceil(radius/cell);
    for(let j=Math.max(0,row-steps);j<=Math.min(height-1,row+steps);j++)for(let i=Math.max(0,col-steps);i<=Math.min(width-1,col+steps);i++){
      const dx=left+(i+.5)*cell-x,dz=back+(j+.5)*cell-z,d=Math.hypot(dx,dz);
      if(d>=radius)continue;
      const shape=1-d/radius,pressure=shape*shape*(3-2*shape)*load,id=j*width+i;
      const inv=1/Math.max(.12,d),tx=.63*dx*inv+.52*vx,tz=.63*dz*inv+.52*vz;
      bendX[id]+=(tx*pressure-bendX[id])*gain;
      bendZ[id]+=(tz*pressure-bendZ[id])*gain;
      flatten[id]=Math.max(flatten[id],flatten[id]+(pressure-flatten[id])*gain);
      active.add(id);
    }
  }
  function update(time,person,cat){
    if(last>=0&&time>=last&&time-last<1/28)return;
    const dt=last<0?1/28:Math.min(.20,Math.max(1/48,time-last));last=time;
    const touched=active.size>0;
    const spring=Math.exp(-dt*1.26);
    for(const id of active){
      bendX[id]*=spring;bendZ[id]*=spring;flatten[id]*=spring;
      if(flatten[id]<.009 && Math.abs(bendX[id])+Math.abs(bendZ[id])<.012){
        active.delete(id);bendX[id]=bendZ[id]=flatten[id]=0;
        const k=id*4;pixels[k]=pixels[k+1]=128;pixels[k+2]=0;
      }
    }
    [person,cat].forEach((body,i)=>{
      if(!body || !Number.isFinite(body.x) || !Number.isFinite(body.z))return;
      const walker=walkers[i],from=walker.prev||body;
      let dx=body.x-from.x,dz=body.z-from.z,d=Math.hypot(dx,dz);
      if(d>3){dx=dz=d=0;} // Lab seeks do not trample the valley between shots.
      const n=Math.min(10,Math.max(1,Math.ceil(d/(walker.radius*.40))));
      const speed=Math.min(1,d/(dt*(i?1.8:1.6))),inv=1/Math.max(.0001,d);
      const gain=1-Math.exp(-dt*(i?12:16)/n);
      for(let j=1;j<=n;j++)stamp(body.x-dx*(1-j/n),body.z-dz*(1-j/n),walker.radius,walker.load,dx*inv*speed,dz*inv*speed,gain);
      if(!walker.prev)walker.prev={x:0,z:0};walker.prev.x=body.x;walker.prev.z=body.z;
    });
    for(const id of active){
      const k=id*4;pixels[k]=Math.round(128+127*bendX[id]);pixels[k+1]=Math.round(128+127*bendZ[id]);pixels[k+2]=Math.round(255*flatten[id]);
    }
    if(touched||active.size)texture.needsUpdate=true;
  }
  return {texture,rect:new T.Vector4(left,back,width*cell,height*cell),update};
}

