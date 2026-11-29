const bindings=new Map([
  ['KeyW','KeyW'],['ArrowUp','KeyW'],['KeyA','KeyA'],['ArrowLeft','KeyA'],
  ['KeyS','KeyS'],['ArrowDown','KeyS'],['KeyD','KeyD'],['ArrowRight','KeyD']
]);

// In the viewfinder: 1-4 choose a lens, Q and E (or the brackets) step wider and longer.
const lensKeys=new Map([['Digit1',0],['Digit2',1],['Digit3',2],['Digit4',3],['Numpad1',0],['Numpad2',1],['Numpad3',2],['Numpad4',3]]);
const zoomKeys=new Map([['KeyQ',-1],['BracketLeft',-1],['KeyE',1],['BracketRight',1]]);

export function createInput(stage,guide,stick,{canAct,onMove,togglePhoto,shoot,escape,isPhoto,hasDialog,onLook,zoom=()=>{},chooseLens=()=>{}}){
  const presses=new Map();
  const runHoldMs=800;
  const buttons=[...guide.querySelectorAll('button[data-key]')];
  const knob=stick.querySelector('i'),hero=stage.closest('.fog-intro');
  let forwardSince=null,joy=null,joyX=0,joyY=0,stickForward=false,look=null;
  const axes={side:0,ahead:0,fast:false};
  const held=key=>{for(const value of presses.values())if(value===key)return true;return false;};
  function trackForward(){
    const forward=(held('KeyW') || stickForward) && !held('KeyS') && joyY > -.35;
    if(!forward)forwardSince=null;
    else if(forwardSince===null)forwardSince=performance.now();
  }
  function paintKeys(){for(const b of buttons)b.classList.toggle('is-held',held(b.dataset.key));}
  function press(id,key){
    if(presses.has(id))return;
    presses.set(id,key);trackForward();paintKeys();onMove();
  }
  function release(id){
    if(!presses.delete(id))return false;
    trackForward();paintKeys();return true;
  }
  function center(){joy=null;joyX=joyY=0;stickForward=false;trackForward();knob.style.transform='';}
  function clear(){presses.clear();look=null;pinch=null;center();paintKeys();}
  const canMove=()=>canAct()&&!hasDialog()&&!isPhoto();
  window.addEventListener('keydown',e=>{
    if(!canAct()||e.altKey||e.metaKey||e.ctrlKey)return;
    if(isPhoto()&&!e.repeat&&(e.code==='KeyP'||e.code==='Escape')){e.preventDefault();escape();return;}
    if(isPhoto()&&!hasDialog()&&!e.shiftKey&&(lensKeys.has(e.code)||zoomKeys.has(e.code))){
      e.preventDefault();
      if(!e.repeat){if(lensKeys.has(e.code))chooseLens(lensKeys.get(e.code));else zoom(zoomKeys.get(e.code));}
      return;
    }
    if(hasDialog()||e.target.closest?.('input,select,textarea,[contenteditable="true"]'))return;
    const virtual=e.target.closest?.('.field-guide button[data-key]');
    if(e.code==='Escape'){escape();return;}
    if(e.code==='Space'&&e.target===stage&&!isPhoto()){e.preventDefault();return;}
    const key=bindings.get(e.code)||(virtual&&['Enter','Space'].includes(e.code)?virtual.dataset.key:null);
    if(key&&canMove()){
      e.preventDefault();e.stopImmediatePropagation();
      if(!e.repeat)press(e.code,key);
    }else if(e.code==='KeyP'&&!e.repeat){e.preventDefault();togglePhoto();}
    else if(isPhoto()&&e.code==='Space'&&!e.repeat&&!e.target.closest?.('button,a')){e.preventDefault();shoot();}
  },{capture:true});
  window.addEventListener('keyup',e=>{
    if(release(e.code)){e.preventDefault();e.stopPropagation();}
  },{capture:true});
  for(const b of buttons){
    b.addEventListener('pointerdown',e=>{
      if(e.button!==0||!canMove())return;
      e.preventDefault();b.setPointerCapture(e.pointerId);press(e.pointerId,b.dataset.key);
    });
    for(const name of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(name,e=>release(e.pointerId));
    // Assistive technology can activate a native button without a key or pointer.
    b.addEventListener('click',e=>{
      if(e.detail!==0||!canMove()||presses.size)return;
      const id=Symbol();press(id,b.dataset.key);setTimeout(()=>release(id),160);
    });
  }
  for(const type of ['selectstart','dragstart'])hero.addEventListener(type,e=>{
    const el=e.target.nodeType===1?e.target:e.target.parentElement;
    if(hero.classList.contains('fog-animated')&&!el?.closest('dialog,input,textarea'))e.preventDefault();
  });
  // Two fingers on the finder turn the zoom ring: spread for a longer lens, pinch for a wider one.
  let pinch=null;
  const spread=()=>Math.hypot(pinch.x-look.x,pinch.y-look.y);
  stage.addEventListener('pointerdown',e=>{
    if(e.button!==0||!canAct()||hasDialog())return;
    if(look){
      if(pinch||!isPhoto()||e.pointerType==='mouse')return;
      pinch={id:e.pointerId,x:e.clientX,y:e.clientY};pinch.base=Math.max(24,spread());
      stage.setPointerCapture(e.pointerId);return;
    }
    if(e.pointerType==='mouse')e.preventDefault();
    look={id:e.pointerId,x:e.clientX,y:e.clientY};
    stage.setPointerCapture(e.pointerId);stage.focus({preventScroll:true});
  });
  stage.addEventListener('pointermove',e=>{
    if(pinch&&look&&(e.pointerId===pinch.id||e.pointerId===look.id)){
      const finger=e.pointerId===pinch.id?pinch:look;
      finger.x=e.clientX;finger.y=e.clientY;
      const ratio=spread()/pinch.base;
      if(ratio>1.24||ratio<.8){zoom(ratio>1?1:-1);pinch.base=Math.max(24,spread());}
      return;
    }
    if(look?.id!==e.pointerId)return;
    const dx=e.clientX-look.x,dy=e.clientY-look.y;
    look.x=e.clientX;look.y=e.clientY;onLook(dx,dy);
  });
  // After a pinch, the finger that stays down continues to pan.
  for(const event of ['pointerup','pointercancel','lostpointercapture'])stage.addEventListener(event,e=>{
    if(pinch?.id===e.pointerId)pinch=null;
    else if(look?.id===e.pointerId){look=pinch?{id:pinch.id,x:pinch.x,y:pinch.y}:null;pinch=null;}
  });
  // The wheel is the zoom ring. Outside the viewfinder it scrolls the page as before.
  let wheelTravel=0,wheelAt=0;
  hero.addEventListener('wheel',e=>{
    if(!isPhoto()||hasDialog()||e.ctrlKey)return;
    e.preventDefault();
    const now=performance.now();
    if(now-wheelAt>320)wheelTravel=0;
    wheelTravel+=e.deltaMode===1?e.deltaY*32:e.deltaY;
    if(Math.abs(wheelTravel)<48||now-wheelAt<170)return;
    zoom(wheelTravel<0?1:-1);wheelTravel=0;wheelAt=now;
  },{passive:false});
  function joystick(e){
    const box=stick.getBoundingClientRect(),r=box.width*.37;
    const x=(e.clientX-box.x-box.width/2)/r,y=(e.clientY-box.y-box.height/2)/r;
    const magnitude=Math.hypot(x,y),len=Math.max(1,magnitude);
    joyX=x/len;joyY=-y/len;
    if(magnitude<.12)joyX=joyY=0;
    stickForward=joyY > (stickForward ? .46 : .65);trackForward();
    if(joyX||joyY)onMove();
    knob.style.transform='translate('+joyX*r*.73+'px,'+(-joyY*r*.73)+'px)';
  }
  stick.addEventListener('pointerdown',e=>{
    if(joy!==null||!canMove())return;
    joy=e.pointerId;stick.setPointerCapture(joy);joystick(e);
  });
  stick.addEventListener('pointermove',e=>{if(joy===e.pointerId)joystick(e);});
  for(const name of ['pointerup','pointercancel','lostpointercapture'])stick.addEventListener(name,e=>{if(joy===e.pointerId)center();});
  window.addEventListener('blur',clear);document.addEventListener('visibilitychange',()=>{if(document.hidden)clear();});
  return {clear,read(){
    axes.side=joyX+Number(held('KeyD'))-Number(held('KeyA'));
    axes.ahead=joyY+Number(held('KeyW'))-Number(held('KeyS'));
    axes.fast=forwardSince!==null&&performance.now()-forwardSince>=runHoldMs&&axes.ahead>0;
    return axes;
  }};
}