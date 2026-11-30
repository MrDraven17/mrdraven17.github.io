// Sound for the opening walk. Every voice is synthesised with Web Audio: there are
// no audio files, no licences to track and nothing to fetch. createEngine() builds the
// instrument on any BaseAudioContext, so the same code renders offline for measurement.
const clamp=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v));
const hz=note=>440*2**((note-69)/12);
function mulberry(a){
  return ()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};
}

// Eight bars of six slow beats. D major, written to leave air between the notes.
const BEAT=1.02,BAR=6*BEAT;
const SCORE=[
  {pad:[50,54,57,64],bass:[[0,38],[1,45],[2,54]],melody:[[0,69],[1.5,66],[3,76],[4.5,74]]},      // Dadd9
  {pad:[47,50,54,57],bass:[[0,35],[1,42],[2,50]],melody:[[.5,74],[2,69],[3.5,71]]},              // Bm7
  {pad:[43,47,50,54],bass:[[0,43],[1,50],[2,54]],melody:[[0,71],[1.5,74],[3,78]]},               // Gmaj7
  {pad:[45,52,57,59],bass:[[0,33],[1,45],[2,52]],melody:[[0,76],[2,74],[4,73]]},                 // Asus2, C sharp resolves
  {pad:[43,47,54,57],bass:[[0,43],[1,50],[2,57]],melody:[[.5,71],[1.5,74],[2.5,81],[4.5,78]]},   // Gmaj9
  {pad:[42,50,57,62],bass:[[0,42],[1,50],[2,57]],melody:[[0,78],[1.5,76],[3,74],[4.5,69]]},      // D over F sharp
  {pad:[40,47,50,54,55],bass:[[0,40],[1,47],[2,55]],melody:[[0,67],[1.5,71],[3,78],[4,76]]},     // Em9
  {pad:[45,52,57,59],bass:[[0,33],[1.5,45]],melody:[[0,76],[3,69]]}                              // Asus2, breath
];

export function createEngine(ctx,{seed=20261128,level=0,air=true}={}){
  const R=mulberry(seed),rr=(a,b)=>a+(b-a)*R(),sr=ctx.sampleRate;
  let voices=0;
  function noise(seconds,pink){
    const n=Math.floor(sr*seconds),buffer=ctx.createBuffer(1,n,sr),d=buffer.getChannelData(0);
    let a=0,b=0,c=0;
    for(let i=0;i<n;i++){
      const w=R()*2-1;
      if(pink){a=.99765*a+w*.099046;b=.963*b+w*.2965164;c=.57*c+w*1.0526913;d[i]=(a+b+c+w*.1848)*.2;}
      else d[i]=w;
    }
    // The buffers loop. Fold the tail into the head so the seam carries no step.
    const fold=Math.min(4096,n>>2);
    for(let i=0;i<fold;i++){const k=i/fold;d[i]=d[i]*k+d[n-fold+i]*(1-k);}
    return buffer;
  }
  function room(seconds){
    const n=Math.floor(sr*seconds),buffer=ctx.createBuffer(2,n,sr);
    for(let ch=0;ch<2;ch++){
      const d=buffer.getChannelData(ch),lead=Math.floor(sr*(.017+.006*ch));let low=0;
      for(let i=lead;i<n;i++){
        const t=(i-lead)/sr;
        low+=(.5*Math.exp(-t*1.5)+.05)*((R()*2-1)-low);      // the tail darkens as it fades
        d[i]=low*Math.exp(-t*2.1)*(1-Math.exp(-t*80));
      }
    }
    return buffer;
  }
  const white=noise(2.2,false),pinkNoise=noise(5.5,true);

  const master=ctx.createGain();master.gain.value=level;master.connect(ctx.destination);
  // A soft knee instead of a compressor: nothing pumps, and no sum can reach full scale.
  const guard=ctx.createWaveShaper(),curve=new Float32Array(2049);
  for(let i=0;i<curve.length;i++){
    const x=i/1024-1,m=Math.abs(x);
    curve[i]=Math.sign(x)*(m<=.6?m:.6+.34*Math.tanh((m-.6)/.34));
  }
  guard.curve=curve;guard.oversample='2x';guard.connect(master);
  const mix=ctx.createGain();mix.connect(guard);
  const verbIn=ctx.createGain(),verb=ctx.createConvolver(),verbOut=ctx.createGain();
  verb.buffer=room(3.4);verbOut.gain.value=.62;verbIn.connect(verb).connect(verbOut).connect(mix);

  const airTone=ctx.createBiquadFilter();airTone.type='lowpass';airTone.frequency.value=1500;airTone.Q.value=.3;
  const airBus=ctx.createGain();airBus.gain.value=air?1:0;airBus.connect(airTone).connect(mix);
  const musicBus=ctx.createGain(),musicTone=ctx.createBiquadFilter(),musicLift=ctx.createGain(),musicSend=ctx.createGain(),musicIn=ctx.createGain();
  musicIn.gain.value=0;musicBus.gain.value=.55;musicTone.type='lowpass';musicTone.frequency.value=15000;musicTone.Q.value=.3;musicSend.gain.value=.5;
  musicBus.connect(musicTone).connect(musicIn).connect(musicLift).connect(mix);musicLift.connect(musicSend).connect(verbIn);
  const fxBus=ctx.createGain();fxBus.gain.value=2;fxBus.connect(mix);
  const fxSend=ctx.createGain();fxSend.connect(verbIn);

  function route(node,o,t,length){
    let tail=node;
    if(o.pan){const p=ctx.createStereoPanner();p.pan.value=clamp(o.pan,-1,1);tail.connect(p);tail=p;}
    tail.connect(o.to||fxBus);
    let send;
    if(o.verb){send=ctx.createGain();send.gain.value=o.verb;tail.connect(send).connect(o.verbTo||fxSend);}
    return ()=>{tail.disconnect();send?.disconnect();};
  }
  function shape(g,t,o){
    const a=o.a??.004,hold=o.h||0,fall=Math.max(.004,o.d-a-hold);
    g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(o.g,t+a);
    if(hold)g.gain.setValueAtTime(o.g,t+a+hold);
    g.gain.setTargetAtTime(0,t+a+hold,fall/4.6);
  }
  function finish(source,t,o,release,offset){
    voices++;source.onended=()=>{voices--;release();};
    if(offset===undefined)source.start(t);else source.start(t,offset);
    source.stop(t+o.d+.03);
  }
  /** A burst of filtered noise: grass, cloth, curtain, mirror. */
  function burst(t,o){
    const s=ctx.createBufferSource(),f=ctx.createBiquadFilter(),g=ctx.createGain();
    s.buffer=o.pink?pinkNoise:white;s.loop=true;
    f.type=o.type||'bandpass';f.Q.value=o.q??1;f.frequency.setValueAtTime(o.f,t);
    if(o.f2)f.frequency.exponentialRampToValueAtTime(o.f2,t+o.d);
    shape(g,t,o);s.connect(f).connect(g);
    finish(s,t,o,route(g,o,t),R()*1.6);
  }
  /** A pitched voice with an optional glide. */
  function ping(t,o){
    const s=ctx.createOscillator(),g=ctx.createGain();
    s.type=o.type||'sine';s.frequency.setValueAtTime(o.f,t);
    if(o.f2)s.frequency.exponentialRampToValueAtTime(o.f2,t+(o.glide||o.d));
    shape(g,t,o);s.connect(g);
    finish(s,t,o,route(g,o,t));
  }

  // ---------- air: wind, leaves, grass, birds ----------
  const loops=[];
  function loop(buffer,type,f,q,gain){
    const s=ctx.createBufferSource(),flt=ctx.createBiquadFilter(),g=ctx.createGain();
    s.buffer=buffer;s.loop=true;flt.type=type;flt.frequency.value=f;flt.Q.value=q;g.gain.value=gain;
    s.connect(flt).connect(g).connect(airBus);s.start(0,R()*2);loops.push(s);return {filter:flt,gain:g};
  }
  function sway(rate,depth,param){
    const o=ctx.createOscillator(),g=ctx.createGain();o.frequency.value=rate;g.gain.value=depth;
    o.connect(g).connect(param);o.start(0);loops.push(o);
  }
  const wind=loop(pinkNoise,'bandpass',410,.45,.085);
  sway(.061,.034,wind.gain.gain);sway(.173,.016,wind.gain.gain);sway(.047,120,wind.filter.frequency);
  const leaves=loop(white,'bandpass',5200,.5,.0075);
  sway(.113,.0034,leaves.gain.gain);sway(.31,.0018,leaves.gain.gain);sway(.083,900,leaves.filter.frequency);
  const rustle=loop(white,'bandpass',2700,.7,0);
  let lift=0,birdAt=1.6,finder=0;
  function bird(t){
    const pan=rr(-.85,.85),far=rr(.45,1),to=airBus,verbTo=verbIn,kind=R();
    const voice=o=>ping(o.t,{...o,to,verbTo,pan,verb:.9,g:o.g*far});
    if(kind<.3){                      // two falling whistles, a tit calling through the mist
      const f=rr(3500,4100);
      voice({t,f:f*1.01,f2:f,d:.3,a:.035,h:.14,g:.02});
      voice({t:t+.37,f:f*.842,f2:f*.83,d:.36,a:.035,h:.17,g:.018});
      if(R()<.4)voice({t:t+.80,f:f*.842,f2:f*.83,d:.36,a:.035,h:.17,g:.014});
    }else if(kind<.58){               // a warbler's quickening trill
      const f=rr(4300,5200),count=6+Math.floor(R()*5),up=R()<.5;
      let at=t,gap=.095;
      for(let i=0;i<count;i++){
        voice({t:at,f:up?f*.84:f,f2:up?f:f*.84,d:.055,a:.008,g:.016*(.55+.45*Math.sin(Math.PI*(i+.5)/count))});
        at+=gap;gap*=.93;
      }
    }else if(kind<.78){               // a cuckoo far down the valley: a falling third
      const f=rr(640,690),o={type:'sine',a:.03,h:.12,d:.3};
      voice({...o,t,f,f2:f*.985,g:.03});voice({...o,t:t+.42,f:f*.8,f2:f*.79,d:.4,g:.027});
      ping(t,{type:'triangle',f:f*2,d:.2,a:.03,g:.004*far,to,verbTo,pan,verb:.9});
    }else{                            // two bright upward chips
      const f=rr(5200,6200);
      voice({t,f:f*.78,f2:f,d:.05,a:.006,g:.014});voice({t:t+.13,f:f*.8,f2:f*1.03,d:.05,a:.006,g:.014});
    }
  }

  // ---------- music ----------
  let bar=0,barAt=-1,pass=0,sections=[];
  function section(t,life){
    const g=ctx.createGain();g.connect(musicBus);
    // Release each bar's node once every voice written into it has finished.
    const now=ctx.currentTime;
    sections=sections.filter(s=>s.until>now||(s.g.disconnect(),false));
    sections.push({g,until:t+life});
    return g;
  }
  /** Felt piano: a few slightly stretched partials under a low-passed hammer. */
  function piano(t,note,vel,to){
    const f=hz(note),life=clamp(5.2-(note-36)*.05,1.6,5.2);
    const tone=ctx.createBiquadFilter(),out=ctx.createGain();
    tone.type='lowpass';tone.Q.value=.4;
    tone.frequency.setValueAtTime(Math.min(5200,f*(3+5*vel)),t);tone.frequency.setTargetAtTime(Math.min(2400,f*2.4),t,.5);
    out.gain.value=.17*vel;tone.connect(out).connect(to);
    const partials=[[1,1,1],[1.0018,.5,.92],[2.002,.34,.55],[3.006,.13,.34],[4.012,.05,.22]];
    let pending=partials.length;
    for(const [ratio,gain,span] of partials){
      const o=ctx.createOscillator(),g=ctx.createGain(),d=life*span;
      o.frequency.value=f*ratio;
      g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(gain,t+.007);g.gain.setTargetAtTime(0,t+.007,d/4.6);
      o.connect(g).connect(tone);voices++;
      o.onended=()=>{voices--;if(!--pending)out.disconnect();};
      o.start(t);o.stop(t+d+.05);
    }
    burst(t,{pink:true,type:'lowpass',f:Math.min(1800,f*3),q:.5,d:.05,g:.05*vel,a:.002,to});
  }
  function pad(t,notes,length,to,air){
    const tone=ctx.createBiquadFilter(),out=ctx.createGain();
    tone.type='lowpass';tone.frequency.value=560+1050*lift;tone.Q.value=.5;
    out.gain.setValueAtTime(0,t);out.gain.linearRampToValueAtTime(1,t+2.4);
    out.gain.setValueAtTime(1,t+length);out.gain.setTargetAtTime(0,t+length,1.3);
    tone.connect(out).connect(to);
    const end=t+length+6.5;let pending=0;
    const voice=(f,type,gain,cents)=>{
      const o=ctx.createOscillator(),g=ctx.createGain();o.type=type;o.frequency.value=f;o.detune.value=cents;g.gain.value=gain;
      o.connect(g).connect(tone);pending++;voices++;
      o.onended=()=>{voices--;if(!--pending)out.disconnect();};
      o.start(t);o.stop(end);
    };
    for(const note of notes){
      voice(hz(note),'triangle',.024,-5);voice(hz(note),'sine',.03,6);
    }
    if(air>.3)voice(hz(notes[notes.length-1]+12),'sine',.011*air,3);
  }
  function writeBar(index,t,withMelody=true){
    const data=SCORE[index%SCORE.length],to=section(t,BAR+7);
    pad(t,data.pad,BAR,to,lift);
    const soft=.74+.26*lift;
    for(const [beat,note] of data.bass){
      if(beat>1&&R()<.25)continue;
      piano(t+beat*BEAT+rr(0,.03),note,(beat?.4:.52)*rr(.85,1.05)*soft,to);
    }
    if(!withMelody)return;
    for(const [beat,note] of data.melody){
      if(pass%2&&beat>0&&R()<.3)continue;                    // every other pass leaves more silence
      const at=t+beat*BEAT+rr(-.015,.035),vel=(beat?.56:.66)*rr(.82,1.08)*soft;
      piano(at,note,vel,to);
      if(pass%2&&R()<.28)piano(at+BEAT*.75,note+12,vel*.42,to); // and answers itself an octave above
    }
  }
  /** The fog opens: restart on the tonic and let it bloom once. */
  function reveal(t){
    for(const s of sections)s.g.gain.setTargetAtTime(0,t,.5);
    const to=section(t,16);
    [50,57,62,66,69,74,76,81].forEach((note,i)=>piano(t+.25+i*.21+i*i*.012,note,.44+.05*i,to));
    // Bowed warmth under the arpeggio.
    const tone=ctx.createBiquadFilter(),out=ctx.createGain();
    tone.type='lowpass';tone.Q.value=.6;tone.frequency.setValueAtTime(420,t);
    tone.frequency.linearRampToValueAtTime(2300,t+3.6);tone.frequency.linearRampToValueAtTime(900,t+9);
    out.gain.setValueAtTime(0,t);out.gain.linearRampToValueAtTime(1,t+3.2);out.gain.setTargetAtTime(0,t+5.2,1.5);
    tone.connect(out).connect(to);
    let pending=0;
    for(const note of [38,50,57,66,69,76])for(const cents of [-7,8]){
      const o=ctx.createOscillator(),g=ctx.createGain();o.type='sawtooth';o.frequency.value=hz(note);o.detune.value=cents;
      g.gain.value=note<45?.03:.017;o.connect(g).connect(tone);pending++;voices++;
      o.onended=()=>{voices--;if(!--pending)out.disconnect();};o.start(t);o.stop(t+13);
    }
    [[2.5,81],[2.95,88],[3.5,90],[4.3,93]].forEach(([at,note])=>{
      ping(t+at,{f:hz(note),d:2.6,a:.004,g:.016,to,pan:rr(-.4,.4)});
      ping(t+at,{f:hz(note)*2.76,d:.9,a:.004,g:.004,to});
    });
    musicLift.gain.cancelScheduledValues(t);musicLift.gain.setValueAtTime(musicLift.gain.value,t);
    musicLift.gain.linearRampToValueAtTime(1.34,t+3.4);musicLift.gain.setTargetAtTime(1.1,t+6,3);
    bar=0;pass=0;barAt=t+.02;writeBar(bar++,barAt,false);barAt+=BAR;
  }
  /** Keep the score and the birds written a little ahead of the clock. */
  function schedule(until,music=true){
    const now=ctx.currentTime;
    if(music&&barAt<0){
      barAt=now+.6;
      musicIn.gain.setValueAtTime(0,now);musicIn.gain.linearRampToValueAtTime(1,now+5);
    }
    while(music&&barAt<until){
      writeBar(bar,barAt);barAt+=BAR;
      if(++bar%SCORE.length===0)pass++;
    }
    while(birdAt<until){
      if(birdAt>=now)bird(birdAt);
      birdAt+=rr(2.6,8.5)/(.6+.9*lift)*(finder>.5?1.15:1);
    }
  }
  /** Follow the walk: fog muffles the air, the viewfinder quiets the music. */
  function scene(s){
    const t=ctx.currentTime;
    lift=clamp(s.lift);finder=s.finder||0;
    airTone.frequency.setTargetAtTime(1500+9500*lift*lift,t,.5);
    if(air)airBus.gain.setTargetAtTime(.9+.25*lift,t,.6);
    rustle.gain.gain.setTargetAtTime(Math.min(.03,(s.speed||0)*.0085),t,.09);
    musicBus.gain.setTargetAtTime(finder>.5?.25:.55,t,.28);
    musicTone.frequency.setTargetAtTime(finder>.5?1700:15000,t,.25);
  }

  // ---------- actions ----------
  const cloth=(t,d,g,f,f2,pan)=>burst(t,{pink:true,f,f2,q:.55,d,a:d*.42,g,pan});
  const buckle=(t,g=.03)=>{ping(t,{type:'triangle',f:rr(3000,3400),d:.02,a:.001,g});ping(t+.004,{type:'triangle',f:rr(4500,4900),d:.016,a:.001,g:g*.6});};
  const cues={
    /** One boot meeting turf: heel thump, the sod giving, blades against leather. */
    step(t,{run=false,side=0,soft=1}={}){
      const v=(run?.86:.7)*soft,pan=(side?1:-1)*.11;
      ping(t,{f:run?108:88,f2:46,d:run?.1:.14,a:.006,g:.17*v,pan});
      burst(t,{pink:true,f:rr(650,980),q:.7,d:run?.1:.16,a:.006,g:.12*v,pan});
      burst(t+(run?.02:.045),{f:rr(2500,4300),q:.9,d:run?.09:.17,a:.014,g:.048*v,pan});
      if(R()<.55)burst(t+rr(.05,.13),{type:'highpass',f:5400,q:.5,d:.03,a:.002,g:.014*v,pan:-pan});
    },
    /** Rising from the grass: lean, lift the camera by its strap, stand. */
    rise(t){
      cloth(t+.12,.5,.05,480,900);cloth(t+.92,.36,.04,700,1200);buckle(t+1.24,.022);
      cloth(t+1.62,.78,.065,520,1250);
      cues.step(t+2.42,{side:0,soft:.55});cues.step(t+2.78,{side:1,soft:.5});
    },
    raise(t){
      cloth(t,.3,.07,560,1500);buckle(t+.2);
      ping(t+.34,{f:170,f2:90,d:.07,a:.004,g:.06});
    },
    lower(t){
      cloth(t,.34,.06,1400,520);ping(t+.3,{f:125,f2:70,d:.09,a:.005,g:.055});buckle(t+.34,.02);
    },
    /** Zoom ring: damped grease under the fingers, detents, then the end stop. */
    zoom(t,{from=50,to=70,span=.42}={}){
      const tele=to>from,count=3+Math.round(Math.abs(Math.log2(to/from))*5);
      burst(t,{pink:true,f:tele?1250:1700,f2:tele?1750:1200,q:1.3,d:span,a:span*.3,g:.085});
      for(let i=0;i<count;i++){
        const k=(i+.5)/count,at=t+span*.9*(1-(1-k)*(1-k));    // the hand slows into the stop
        burst(at,{f:3300+(tele?700:-500)*k,q:5,d:.014,a:.0006,g:.04});
      }
      ping(t+span*.93,{type:'triangle',f:860,f2:640,d:.035,a:.001,g:.05});
      burst(t+span*.93,{type:'lowpass',f:1400,q:.6,d:.03,a:.001,g:.05});
    },
    /** Focus confirmation, the camera's quiet double pip. */
    focus(t){
      burst(t,{f:6200,q:7,d:.08,a:.02,g:.01});
      ping(t+.06,{f:2637,d:.05,a:.004,h:.03,g:.04});ping(t+.15,{f:2637,d:.06,a:.004,h:.03,g:.04});
    },
    /** Reflex shutter: mirror up, first curtain, second curtain, mirror down, spring. */
    shutter(t){
      const verbMix=.1;
      burst(t,{pink:true,f:1150,q:1.1,d:.046,a:.001,g:.3,verb:verbMix});
      ping(t,{f:150,f2:68,d:.06,a:.002,g:.14});
      ping(t+.002,{type:'triangle',f:2950,d:.03,a:.001,g:.03});ping(t+.003,{type:'triangle',f:4380,d:.022,a:.001,g:.018});
      burst(t+.058,{type:'highpass',f:2800,q:.6,d:.012,a:.0005,g:.14});
      burst(t+.124,{type:'highpass',f:2400,q:.6,d:.014,a:.0005,g:.12});
      burst(t+.166,{pink:true,f:880,q:1,d:.06,a:.001,g:.23,verb:verbMix});
      ping(t+.166,{f:120,f2:58,d:.07,a:.002,g:.11});
      burst(t+.205,{f:1900,f2:1250,q:2.4,d:.11,a:.02,g:.04});
    },
    /** The print sliding onto the table. */
    paper(t){
      burst(t,{f:2600,f2:4300,q:.8,d:.3,a:.12,g:.075});ping(t+.3,{f:210,f2:120,d:.06,a:.004,g:.06});
    },
    saved(t){
      [[0,74,.06],[.12,81,.055],[.27,86,.03]].forEach(([at,note,g])=>{
        const o={to:fxBus,verb:.55};
        ping(t+at,{...o,f:hz(note),d:1.2,a:.004,g});ping(t+at,{...o,f:hz(note)*2,d:.6,a:.004,g:g*.26});
        ping(t+at,{...o,f:hz(note)*3.01,d:.3,a:.004,g:g*.1});
      });
    },
    tick(t){ping(t,{f:620,f2:880,d:.09,a:.006,g:.045});},
    /** A Siamese voice: a buzzy source through two moving vowel formants. */
    meow(t,{pan=0,gain=1,trill=false}={}){
      const d=trill?rr(.24,.3):rr(.52,.7),top=trill?rr(600,680):rr(610,700);
      const o=ctx.createOscillator(),vib=ctx.createOscillator(),vibGain=ctx.createGain(),sum=ctx.createGain(),out=ctx.createGain();
      o.type='sawtooth';vib.frequency.value=trill?27:5.6;vibGain.gain.value=trill?0:9;vib.connect(vibGain).connect(o.frequency);
      o.frequency.setValueAtTime(trill?390:440,t);
      if(trill)o.frequency.linearRampToValueAtTime(top,t+d);
      else{o.frequency.linearRampToValueAtTime(top,t+d*.3);o.frequency.linearRampToValueAtTime(top*.62,t+d);}
      const formant=(a,b,c,q,g)=>{
        const f=ctx.createBiquadFilter(),fg=ctx.createGain();f.type='bandpass';f.Q.value=q;fg.gain.value=g;
        f.frequency.setValueAtTime(a,t);f.frequency.linearRampToValueAtTime(b,t+d*.35);f.frequency.linearRampToValueAtTime(c,t+d);
        o.connect(f).connect(fg).connect(sum);
      };
      formant(trill?620:520,trill?900:1080,trill?950:640,5,1);formant(trill?1700:1500,trill?2250:2350,trill?2300:1350,7,.7);
      formant(3100,3400,2900,6,.16);
      const peak=(trill?.16:.2)*gain;
      out.gain.setValueAtTime(0,t);out.gain.linearRampToValueAtTime(peak,t+(trill?.03:.07));
      out.gain.setValueAtTime(peak,t+d*.55);out.gain.linearRampToValueAtTime(0,t+d);
      const trem=ctx.createGain();
      if(trill){const flutter=ctx.createGain();flutter.gain.value=.45;vib.connect(flutter).connect(trem.gain);}
      sum.connect(trem).connect(out);
      const release=route(out,{pan,verb:.3});
      voices++;o.onended=()=>{voices--;vib.stop();release();};
      o.start(t);vib.start(t);o.stop(t+d+.03);
    }
  };
  function cue(name,detail,delay=0){cues[name]?.(ctx.currentTime+.012+delay,detail);}
  return {ctx,master,mix,cue,cues,schedule,scene,reveal:delay=>reveal(ctx.currentTime+.05+(delay||0)),
    get voices(){return voices;},
    stop(){for(const s of loops){try{s.stop();}catch{/* already stopped */}}}};
}

/** Offline render used by the lab to measure level and to export listening proofs. */
export async function renderProof(kind,seconds=4,detail){
  const rate=44100,ctx=new OfflineAudioContext(2,Math.ceil(rate*seconds),rate);
  const engine=createEngine(ctx,{level:1,air:['air','all'].includes(kind)});
  if(kind==='air'){engine.scene({lift:detail?.lift??0,speed:detail?.speed||0});engine.schedule(seconds,false);}
  else if(kind==='music'||kind==='all'||kind==='reveal'){
    engine.scene({lift:detail?.lift??0});
    if(kind==='reveal'){engine.schedule(.8);engine.reveal(detail?.at??8);}
    engine.schedule(seconds);
    if(kind==='all')for(let t=1;t<seconds;t+=.52)engine.cues.step(t,{side:Math.round(t/.52)%2});
  }else if(kind==='walk'){for(let i=0;i<8;i++)engine.cues.step(.1+i*.52,{side:i%2});}
  else if(kind==='run'){for(let i=0;i<10;i++)engine.cues.step(.1+i*.31,{side:i%2,run:true});}
  else engine.cues[kind](.1,detail);
  const buffer=await ctx.startRendering(),l=buffer.getChannelData(0),r=buffer.getChannelData(1);
  let peak=0,sum=0,over=0;
  for(let i=0;i<l.length;i++){
    const m=Math.max(Math.abs(l[i]),Math.abs(r[i]));
    if(m>peak)peak=m;if(m>=.999)over++;sum+=(l[i]*l[i]+r[i]*r[i])*.5;
  }
  const db=v=>v>0?Math.round(200*Math.log10(v))/10:-Infinity;
  return {kind,seconds,peak:db(peak),rms:db(Math.sqrt(sum/l.length)),clipped:over,voices:engine.voices,left:l,right:r,rate};
}

/**
 * The page's sound starts with the opening, respects autoplay restrictions, and falls silent whenever
 * the opening is not being watched.
 */
export function createSound(hero,{canAct,lab=false}={}){
  const button=hero.querySelector('.sound-toggle');
  // A new visit begins with sound on; the speaker switch mutes the current visit.
  let muted=false,wanted=false,engine=null,ctx=null,timer=0,sleep=0,revealed=false,last={lift:0,finder:0,speed:0};
  let revision=0;
  const Context=window.AudioContext||window.webkitAudioContext;
  if(!Context){if(button)button.closest('.field-sound').hidden=true;}
  const running=()=>Boolean(engine)&&ctx.state==='running'&&!muted&&wanted;
  function paint(){
    if(!button)return;
    const on=running();
    button.setAttribute('aria-pressed',String(on));
    const english=window.PortfolioLanguage?.current==='en';
    const label=on?(english?'Mute opening music':'关闭声音'):(english?'Enable opening music':'打开声音');
    button.setAttribute('aria-label',label);
    button.title=label+' (M)';
    button.dataset.state=on?'on':muted?'off':wanted||!engine?'waiting':'idle';
  }
  function pump(){if(running())engine.schedule(ctx.currentTime+.7);}
  function apply(){
    const attempt=++revision;
    if(!engine){paint();return;}
    const play=wanted&&!muted,t=ctx.currentTime;
    clearTimeout(sleep);sleep=0;
    engine.master.gain.cancelScheduledValues(t);
    if(play){
      const start=()=>{
        if(attempt!==revision||!running())return;
        const now=ctx.currentTime;
        engine.master.gain.cancelScheduledValues(now);
        engine.master.gain.setTargetAtTime(.85,now,.22);
        engine.scene(last);
        if(!timer)timer=setInterval(pump,140);
        pump();
        paint();
      };
      if(ctx.state==='running')start();
      else ctx.resume().then(start).catch(paint);
    }else{
      engine.master.gain.setTargetAtTime(0,t,.05);
      clearInterval(timer);timer=0;
      sleep=setTimeout(()=>{if(!(wanted&&!muted))ctx.suspend().catch(()=>{});},320);
    }
    paint();
  }
  function unlock(){
    if(!Context||muted||!wanted)return;
    if(!engine){
      try{
        ctx=window.FogOpening?.takeAudioContext?.()??new Context({latencyHint:'interactive'});
        engine=createEngine(ctx);
      }
      catch{ctx?.close().catch(()=>{});engine=null;ctx=null;return;}
      if(lab)window.fogSound.attach?.();
    }
    apply();
  }
  function gesture(e){
    if(!e.isTrusted)return;
    if(e.type==='keydown'&&(e.key==='Escape'||e.key==='Tab'||e.altKey||e.ctrlKey||e.metaKey))return;
    if(e.code==='KeyM'||e.target?.closest?.('.sound-toggle'))return;
    if(!running())unlock();
  }
  for(const type of ['pointerdown','pointerup','click','keydown','touchend'])window.addEventListener(type,gesture,{capture:true,passive:true});
  function toggle(){
    if(!Context)return;
    if(running()){muted=true;apply();return;}
    muted=false;
    unlock();
    paint();
  }
  button?.addEventListener('click',toggle);
  document.addEventListener('portfolio:language',paint);
  window.addEventListener('keydown',e=>{
    if(e.code!=='KeyM'||e.repeat||e.altKey||e.ctrlKey||e.metaKey||!canAct?.())return;
    if(e.target.closest?.('input,select,textarea,[contenteditable="true"]'))return;
    e.preventDefault();toggle();
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&wanted){wanted=false;apply();}});
  function cue(name,detail,delay){if(running())engine.cue(name,detail,delay);}
  if(lab){
    let analyser,samples,peak=0;
    window.fogSound={
      renderProof,
      attach(){analyser=ctx.createAnalyser();analyser.fftSize=2048;samples=new Float32Array(2048);engine.master.connect(analyser);peak=0;},
      /** Peak of the live output since the last call, in dBFS. */
      meter(){
        if(!analyser)return null;
        analyser.getFloatTimeDomainData(samples);
        let now=0;for(const v of samples)now=Math.max(now,Math.abs(v));
        peak=Math.max(peak,now);const held=peak;peak=0;
        return {now:now?20*Math.log10(now):-Infinity,peak:held?20*Math.log10(held):-Infinity};
      },
      sample(){if(analyser){analyser.getFloatTimeDomainData(samples);for(const v of samples)peak=Math.max(peak,Math.abs(v));}},
      get state(){return {context:ctx?.state||'none',muted,wanted,voices:engine?.voices??0,time:ctx?.currentTime??0,button:button?.dataset.state};}
    };
  }
  paint();
  return {
    cue,toggle,
    /** The director says whether the opening is on screen and moving. */
    setActive(on){on=Boolean(on);if(on===wanted)return;wanted=on;if(wanted&&!muted)unlock();else apply();},
    /** Per frame: how far the fog has lifted, the eye at the finder, the walking speed. */
    scene(state){
      last=state;
      if(!running())return;
      engine.scene(state);
      if(state.revealing&&!revealed){revealed=true;engine.reveal();}
      else if(revealed&&state.progress<.7)revealed=false;
    },
    get running(){return running();},get muted(){return muted;}
  };
}
