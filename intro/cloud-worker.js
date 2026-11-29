// A seeded three-dimensional density field is lit from above-left, then
// integrated front to back. Only the finished optical maps reach the GPU.
const clamp=x=>Math.max(0,Math.min(1,x));
const smooth=(a,b,v)=>{const t=clamp((v-a)/(b-a));return t*t*(3-2*t);};
function random(seed){return()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;};}
function noise(seed){
  const rand=random(seed),a=Float32Array.from({length:32768},rand);
  const at=(i,j,k)=>a[(i&31)+((j&31)<<5)+((k&31)<<10)];
  return(x,y,z=0)=>{
    const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z);
    let u=x-i,v=y-j,w=z-k;u=u*u*(3-2*u);v=v*v*(3-2*v);w=w*w*(3-2*w);
    const p=at(i,j,k)*(1-u)+at(i+1,j,k)*u,q=at(i,j+1,k)*(1-u)+at(i+1,j+1,k)*u;
    const s=at(i,j,k+1)*(1-u)+at(i+1,j,k+1)*u,t=at(i,j+1,k+1)*(1-u)+at(i+1,j+1,k+1)*u;
    return (p*(1-v)+q*v)*(1-w)+(s*(1-v)+t*v)*w;
  };
}
const towers=[
 [[.19,.64,.125,.135],[.30,.57,.145,.17],[.44,.47,.16,.20],[.49,.30,.115,.16],[.58,.39,.13,.19],[.64,.53,.18,.19],[.77,.62,.15,.14],[.86,.65,.075,.075]],
 [[.13,.62,.075,.088],[.24,.59,.135,.136],[.34,.45,.13,.22],[.43,.48,.155,.19],[.57,.53,.17,.175],[.68,.43,.125,.168],[.77,.56,.13,.155],[.86,.61,.095,.107]],
 [[.11,.55,.084,.075],[.22,.55,.10,.102],[.35,.50,.17,.14],[.50,.475,.18,.155],[.62,.51,.14,.125],[.76,.55,.155,.105],[.89,.57,.081,.069]],
 [[.16,.65,.092,.122],[.27,.56,.145,.19],[.37,.42,.145,.215],[.44,.32,.105,.146],[.52,.50,.155,.19],[.67,.59,.18,.145],[.79,.64,.13,.11]]
];
function drawCloud(kind,w,h,low){
  const nx=low?126:175,ny=low?85:111,nz=low?34:44,stride=nx*ny;
  const shape=new Float32Array(stride*nz).fill(-1),optical=new Float32Array(shape.length);
  const rand=random(398011+kind*7851),f=noise(943+kind*71);
  const puffs=[];
  for(const [x,y,rx,ry] of towers[kind]){
    const z=.46+(rand()-.5)*.22,rz=.24+rand()*.095;
    puffs.push([x,y,z,rx,ry,rz]);
    // Piled, asymmetric updrafts have a few broad shoulders, with torn vapour
    // on their windward edge; the centres keep broad surfaces for cloud shadow.
    for(let j=0;j<8;j++){
      const a=rand()*6.283,s=.24+.24*rand(),l=.68+.28*rand();
      const xx=x+Math.cos(a)*rx*l,yy=y+Math.sin(a)*ry*l,zz=z+(rand()-.48)*rz*1.12;
      puffs.push([xx,yy,zz,rx*s,ry*s*(.81+.36*rand()),rz*s*1.42]);
      if(j%2===0)puffs.push([xx+rx*s*(rand()-.50),yy-ry*s*.61,zz+.028,rx*s*.53,ry*s*.55,rz*s*.73]);
    }
  }
  for(const [cx,cy,cz,rx,ry,rz] of puffs){
    const left=Math.max(1,Math.floor((cx-1.26*rx)*nx)),right=Math.min(nx-2,Math.ceil((cx+1.26*rx)*nx));
    const top=Math.max(1,Math.floor((cy-1.26*ry)*ny)),bottom=Math.min(ny-2,Math.ceil((cy+1.26*ry)*ny));
    const back=Math.max(1,Math.floor((cz-1.26*rz)*nz)),front=Math.min(nz-2,Math.ceil((cz+1.26*rz)*nz));
    for(let k=back;k<=front;k++)for(let j=top;j<=bottom;j++){
      const yz=((k/nz-cz)/rz)**2+((j/ny-cy)/ry)**2;
      if(yz>1.46)continue;
      for(let i=left;i<=right;i++){
        const d=1-yz-((i/nx-cx)/rx)**2,id=i+j*nx+k*stride,last=shape[id],blend=Math.max(0,.24-Math.abs(d-last));
        shape[id]=Math.max(last,d)+blend*blend/.96;
      }
    }
  }
  for(let k=1;k<nz-1;k++)for(let j=1;j<ny-1;j++)for(let i=1;i<nx-1;i++){
    const id=i+j*nx+k*stride,u=i/nx,v=j/ny,d=k/nz,old=shape[id];
    if(old<-.43){shape[id]=0;continue;}
    const rough=(f(u*15,v*10,d*4)-.5)*.56+(f(u*39+7,v*24,d*9)-.5)*.36+(f(u*88,v*62+2,d*16)-.5)*.15;
    const base=.737+.050*f(u*7,kind,d*2)+.030*f(u*19,d*3);
    shape[id]=smooth(-.14,.54,old+rough)*(1-smooth(base,base+.068,v))*(.68+.32*f(u*14+2,v*12,d*4));
  }
  function atlas(j,i,k){return i>=0&&i<nx&&k<nz?optical[i+j*nx+k*stride]:0;}
  // Transport optical depth along the sunlight direction. This gives the
  // lee sides and lower cloud shelf one coherent body of cool shadow.
  for(let j=1;j<ny-1;j++)for(let k=nz-2;k>=1;k--)for(let i=1;i<nx-1;i++){
    const id=i+j*nx+k*stride;
    const prev=.18*atlas(j-1,i-1,k)+.25*atlas(j-1,i-2,k)+.23*atlas(j-1,i-1,k+1)+.34*atlas(j-1,i-2,k+1);
    optical[id]=prev+Math.max(0,shape[id])*1.20;
  }
  const front=new Float32Array(stride*4);
  for(let j=1;j<ny-1;j++)for(let i=1;i<nx-1;i++){
    let trans=1,lit=0,body=0;const id=i+j*nx;
    for(let k=nz-2;k>=1&&trans>.004;k--){
      const v=id+k*stride,rho=shape[v];if(rho<=0)continue;
      const extinction=1-Math.exp(-rho*12/nz),sun=Math.exp(-optical[v]*(ny>90?.114:.151));
      const sky=.09*(1-j/ny)+.045*(k/nz),g=.16+.77*sun+sky;
      lit+=trans*extinction*g;body+=trans*extinction*sun;trans*=1-extinction;
    }
    const a=1-trans,off=id*4;front[off]=lit;front[off+1]=body;front[off+2]=a*(1-j/ny);front[off+3]=a;
  }
  const pix=new Uint8Array(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const u=x/w,v=y/h,fx=(f(u*36+3,v*22)-.5)*.020+(f(u*102,v*64)-.5)*.007;
    const fy=(f(u*29,v*21+3)-.5)*.026+(f(u*110,v*85,5)-.5)*.007;
    const sx=Math.max(0,Math.min(nx-2,(u+fx)*nx)),sy=Math.max(0,Math.min(ny-2,(v+fy)*ny)),i=Math.floor(sx),j=Math.floor(sy);
    const a=sx-i,b=sy-j,off=(i+j*nx)*4;
    const get=k=>(1-b)*((1-a)*front[off+k]+a*front[off+4+k])+b*((1-a)*front[off+4*nx+k]+a*front[off+4*nx+4+k]);
    const alpha=get(3);if(alpha<.012)continue;
    const id=(x+y*w)*4,russet=.024*(f(u*93,v*57)-.5);
    pix[id]=255*clamp(get(0)/alpha+russet);pix[id+1]=255*clamp(get(1)/alpha);pix[id+2]=255*clamp(get(2)/alpha);
    pix[id+3]=255*clamp(alpha);
  }
  return pix;
}
self.onmessage=({data})=>{
  const w=data.low?360:572,h=data.low?232:364;
  for(let i=0;i<4;i++){
    const pixels=drawCloud(i,w,h,data.low);
    self.postMessage({i,w,h,pixels:pixels.buffer},[pixels.buffer]);
  }
};

