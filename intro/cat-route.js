// Cache a short grid route between collision-checked positions. The final movement
// still uses the world's swept collision solver, including during turns.
export function catNavigator(constrain) {
  let route=[], lastGoal=null, nextCheck=0;
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
  function clear(a,b) {
    const n=Math.max(1,Math.ceil(distance(a,b)/.5));
    let from=a;
    for(let i=1;i<=n;i++){
      const x=a.x+(b.x-a.x)*i/n,z=a.z+(b.z-a.z)*i/n;
      const tested={x,z};
      constrain(tested,from,.15);
      if(Math.hypot(tested.x-x,tested.z-z)>.008)return false;
      from=tested;
    }
    return true;
  }
  function plan(start,goal){
    if(clear(start,goal))return [];
    const first={x:start.x,z:start.z,i:0,j:0,g:0,h:distance(start,goal)};
    const open=[first], costs=new Map([['0/0',0]]);
    let best=first;
    for(let tries=0;open.length&&tries<1100;tries++){
      let k=0;
      for(let j=1;j<open.length;j++)if(open[j].g+open[j].h<open[k].g+open[k].h)k=j;
      const p=open.splice(k,1)[0];
      if(p.h<best.h)best=p;
      if(clear(p,goal)){best=p;break;}
      for(let di=-1;di<=1;di++)for(let dj=-1;dj<=1;dj++){
        if(!di&&!dj)continue;
        const i=p.i+di,j=p.j+dj,key=i+'/'+j,g=p.g+.55*Math.hypot(di,dj);
        if((costs.get(key)??Infinity)<=g+.0001)continue;
        const n={x:start.x+i*.55,z:start.z+j*.55,i,j,g,prev:p};
        if(!clear(p,n))continue;
        costs.set(key,g);n.h=distance(n,goal);open.push(n);
      }
    }
    const path=[];
    for(let node=best;node.prev;node=node.prev)path.unshift(node);
    return path;
  }
  return (start,goal,time)=>{
    if(!lastGoal || time<nextCheck-1 || time>=nextCheck || distance(goal,lastGoal)>1){
      const reachable={x:goal.x,z:goal.z};
      constrain(reachable,goal,.165);
      route=plan(start,reachable);
      if(distance(reachable,goal)>.02)route.push(reachable);
      lastGoal={x:goal.x,z:goal.z};nextCheck=time+(route.length ? .85 : .30);
    }
    while(route.length && distance(start,route[0])<.18)route.shift();
    while(route.length>1 && clear(start,route[1]))route.shift();
    return route[0]||goal;
  };
}
