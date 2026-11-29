// Every boulder uses the projected outline of its source mesh, transformed
// with the instance's actual scale and rotation. Pebbles remain walkable.
export function convexFootprint(points){
  const pts=points.slice().sort((a,b)=>a.x-b.x||a.z-b.z);
  const cross=(a,b,c)=>(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x);
  const chain=list=>{const h=[];for(const p of list){while(h.length>1&&cross(h[h.length-2],h[h.length-1],p)<=1e-8)h.pop();h.push(p);}return h;};
  const a=chain(pts),b=chain(pts.reverse());a.pop();b.pop();return a.concat(b);
}
export function fitRock(collider,local,site){
  const scale=site.h*site.stretch,cs=Math.cos(site.angle),sn=Math.sin(site.angle);
  const polygon=local.map(v=>({x:site.x+scale*(cs*v.x+sn*v.z),z:site.z+scale*(cs*v.z-sn*v.x)}));
  collider.edges=polygon.map((a,i)=>{
    const b=polygon[(i+1)%polygon.length],dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);
    return {x:a.x,z:a.z,ux:dx/len,uz:dz/len,nx:dz/len,nz:-dx/len,len};
  });
  collider.r=Math.max(...polygon.map(v=>Math.hypot(v.x-site.x,v.z-site.z)));
}
function nearest(c,x,z){
  if(!c.edges){const dx=x-c.x,dz=z-c.z,d=Math.hypot(dx,dz);return {distance:d-c.r,nx:d>.000001?dx/d:1,nz:d>.000001?dz/d:0};}
  let edge=null,bestPlane=-Infinity,bestSq=Infinity,dx=0,dz=0;
  for(const e of c.edges){
    const rx=x-e.x,rz=z-e.z,sd=rx*e.nx+rz*e.nz;
    if(sd>bestPlane){bestPlane=sd;edge=e;}
    const t=Math.max(0,Math.min(e.len,rx*e.ux+rz*e.uz)),ox=rx-t*e.ux,oz=rz-t*e.uz,sq=ox*ox+oz*oz;
    if(sq<bestSq){bestSq=sq;dx=ox;dz=oz;}
  }
  if(bestPlane<=0||bestSq<1e-12)return {distance:bestPlane,nx:edge.nx,nz:edge.nz};
  const d=Math.sqrt(bestSq);return {distance:d,nx:dx/d,nz:dz/d};
}
function firstContact(c,x,z,dx,dz,r){
  let best=1,nx=0,nz=0;const len2=dx*dx+dz*dz;
  function cap(cx,cz,radius){
    const ox=x-cx,oz=z-cz,h=ox*dx+oz*dz;
    if(h>=0)return;
    const disc=h*h-len2*(ox*ox+oz*oz-radius*radius);
    if(disc<0)return;
    const t=(-h-Math.sqrt(disc))/len2;
    if(t<-.00001||t>=best)return;
    best=Math.max(0,t);const a=ox+best*dx,b=oz+best*dz,inv=1/(Math.hypot(a,b)||1);nx=a*inv;nz=b*inv;
  }
  if(!c.edges)cap(c.x,c.z,c.r+r);
  else for(const e of c.edges){
    const toward=dx*e.nx+dz*e.nz;
    const rx=x-e.x,rz=z-e.z;
    if(toward<-.000001){
      const t=(r-rx*e.nx-rz*e.nz)/toward;
      if(t>=-.00001&&t<best){const along=(rx+t*dx)*e.ux+(rz+t*dz)*e.uz;
        if(along>=0&&along<=e.len){best=Math.max(0,t);nx=e.nx;nz=e.nz;}}
    }
    cap(e.x,e.z,r);
  }
  return best<1?{t:best,nx,nz}:null;
}
function clipCamera(c,from,to,padding){
  let lo=0,hi=1;
  function half(q,v){if(Math.abs(v)<1e-9)return q<=0;const t=-q/v;if(v<0)lo=Math.max(lo,t);else hi=Math.min(hi,t);return lo<=hi;}
  const dx=to.x-from.x,dy=to.y-from.y,dz=to.z-from.z,ox=from.x-c.x,oz=from.z-c.z;
  if(!half(c.base-padding-from.y,-dy)||!half(from.y-c.top-padding,dy))return 2;
  if(c.edges){
    for(const e of c.edges)if(!half((from.x-e.x)*e.nx+(from.z-e.z)*e.nz-padding,dx*e.nx+dz*e.nz))return 2;
  }else{
    const a=dx*dx+dz*dz,r=c.r+padding,b=dx*ox+dz*oz,q=ox*ox+oz*oz-r*r;
    if(a<1e-9){if(q>0)return 2;}else{
      const k=b*b-a*q;if(k<0)return 2;const h=Math.sqrt(k);
      lo=Math.max(lo,(-b-h)/a);hi=Math.min(hi,(-b+h)/a);if(lo>hi)return 2;
    }
  }
  return lo;
}
export function valleyCollision(shapes){
  function nearby(c,x,z,tx,tz,r){
    const a=c.r+r;
    return c.x>=Math.min(x,tx)-a&&c.x<=Math.max(x,tx)+a&&c.z>=Math.min(z,tz)-a&&c.z<=Math.max(z,tz)+a;
  }
  function constrain(to,from=to,r=.27){
    let x=from.x,z=from.z,dx=to.x-x,dz=to.z-z;
    // Recover a caller starting inside several adjoining rocks after a seek.
    for(let k=0;k<10;k++){
      let deepest=0,hit=null;
      for(const shape of shapes){if(!nearby(shape,x,z,x,z,r))continue;
        const h=nearest(shape,x,z),overlap=r-h.distance;
        if(overlap>deepest+.00001){deepest=overlap;hit=h;}}
      if(!hit)break;
      x+=(deepest+.00012)*hit.nx;z+=(deepest+.00012)*hit.nz;
    }
    for(let pass=0;pass<5&&dx*dx+dz*dz>1e-11;pass++){
      let first=null;
      for(const shape of shapes){if(!nearby(shape,x,z,x+dx,z+dz,r))continue;
        const h=firstContact(shape,x,z,dx,dz,r);
        if(h&&(!first||h.t<first.t))first=h;}
      if(!first){x+=dx;z+=dz;break;}
      const t=Math.max(0,first.t-.0001/Math.max(.0001,Math.hypot(dx,dz)));
      x+=t*dx;z+=t*dz;dx*=1-t;dz*=1-t;
      const inward=Math.min(0,dx*first.nx+dz*first.nz);
      dx-=inward*first.nx;dz-=inward*first.nz;
    }
    to.x=x;to.z=z;return to;
  }
  function cameraClearance(from,to){
    let limit=1;
    for(const c of shapes){
      if(!nearby(c,from.x,from.z,to.x,to.z,.70))continue;
      const inner=.09,band=.57;
      if(clipCamera(c,from,to,inner+band)>1)continue;
      const hard=clipCamera(c,from,to,inner);
      if(hard<=1){limit=Math.min(limit,hard);continue;}
      let lo=0,hi=band;
      for(let i=0;i<7;i++){const mid=(lo+hi)*.5;if(clipCamera(c,from,to,inner+mid)<=1)hi=mid;else lo=mid;}
      const edge=clipCamera(c,from,to,inner+hi),t=hi/band,weight=(1-t)*(1-t)*(1+2*t);
      limit=Math.min(limit,1-(1-edge)*weight);
    }
    return limit;
  }
  return {constrain,cameraClearance};
}

