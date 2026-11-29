// Adapted from blendi/oil-paint, src/oilpaint/finish.js (MIT, Copyright 2026 Patch).
// This scene keeps local VRoid materials and original photographic prints. Finish the
// existing drawing with depth-aware ink, optical softness and a small amount of linen.
import * as T from 'three';

export function createPaintedFrame(renderer) {
  const size=new T.Vector2();
  const target=new T.WebGLRenderTarget(1,1,{
    minFilter:T.LinearFilter,magFilter:T.LinearFilter,generateMipmaps:false,
    depthBuffer:true,stencilBuffer:false,samples:Math.min(2,renderer.capabilities.maxSamples),colorSpace:T.SRGBColorSpace
  });
  target.depthTexture=new T.DepthTexture(1,1,T.UnsignedIntType);
  const uniforms={
    tColor:{value:target.texture},tDepth:{value:target.depthTexture},
    texel:{value:new T.Vector2(1,1)},size:{value:new T.Vector2(1,1)},
    clip:{value:new T.Vector2()},subject:{value:5},finder:{value:0},lens:{value:50},
    fogLift:{value:0},inkWidth:{value:1},canvasAmount:{value:.18},soft:{value:0}
  };
  const material=new T.ShaderMaterial({
    uniforms,depthTest:false,depthWrite:false,toneMapped:false,
    vertexShader:`varying vec2 vUv;
    void main(){vUv=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`
    uniform sampler2D tColor,tDepth;
    uniform vec2 texel,size,clip;
    uniform float subject,finder,lens,fogLift,inkWidth,canvasAmount,soft;
    varying vec2 vUv;
    float depthAt(vec2 uv){
      float z=texture2D(tDepth,uv).r;
      return clip.x*clip.y/(clip.y-z*(clip.y-clip.x));
    }
    float lightOf(vec3 c){return sqrt(max(0.,dot(c,vec3(.2126,.7152,.0722))));}
    // Linen and upper-left rake adapted from Patch's canvas finish.
    float weave(vec2 px){
      vec2 q=px/2.6;
      return sin(q.x*3.14159)*sin(q.y*3.14159+floor(q.x)*3.14159);
    }
    void main(){
      vec2 h=vec2(texel.x*inkWidth,0.),v=vec2(0.,texel.y*inkWidth);
      vec3 center=texture2D(tColor,vUv).rgb;
      vec3 l=texture2D(tColor,vUv-h).rgb,r=texture2D(tColor,vUv+h).rgb;
      vec3 b=texture2D(tColor,vUv-v).rgb,t=texture2D(tColor,vUv+v).rgb;
      float z=depthAt(vUv);
      float zl=depthAt(vUv-h),zr=depthAt(vUv+h),zb=depthAt(vUv-v),zt=depthAt(vUv+v);
      float lum=lightOf(center);
      // Mark the foreground side of a silhouette. A linear depth gradient across
      // a continuous surface cancels, keeping the grass free of horizon stripes.
      float dz=max(zl+zr-2.*z,zb+zt-2.*z)/max(1.,z);
      float contrast=max(lightOf(l)+lightOf(r)-2.*lum,lightOf(b)+lightOf(t)-2.*lum);
      float contour=max(smoothstep(.022,.16,dz),.78*smoothstep(.038,.17,contrast));
      float focus=subject;
      if(finder>.5){
        // Median around the centre mark rejects a single thin blade crossing the lens.
        float a=depthAt(vec2(.5)),d=depthAt(vec2(.487,.502)),e=depthAt(vec2(.513,.498));
        focus=clamp(max(min(a,d),min(max(a,d),e)),1.,90.);
      }
      float coc=abs(z-focus)/max(z,1.);
      float radius=smoothstep(.16,1.05,coc)*mix(1.26,mix(.75,2.7,(lens-24.)/111.),finder)*inkWidth;
      vec3 col=center;
      if(radius>.12){
        vec2 gather=texel*radius;
        vec3 rim=texture2D(tColor,vUv+gather*vec2(.86,.49)).rgb+
          texture2D(tColor,vUv+gather*vec2(-.49,.86)).rgb+
          texture2D(tColor,vUv-gather*vec2(.86,.49)).rgb+
          texture2D(tColor,vUv-gather*vec2(-.49,.86)).rgb;
        col=mix(center,rim*.25,.68);
      }
      // The whole frame swims while the lens is raised, zoomed or hunting for focus.
      if(soft>.015){
        vec2 wide=texel*soft*6.5*inkWidth,near=wide*.52;
        vec3 ring=texture2D(tColor,vUv+vec2(wide.x,0.)).rgb+texture2D(tColor,vUv-vec2(wide.x,0.)).rgb+
          texture2D(tColor,vUv+vec2(0.,wide.y)).rgb+texture2D(tColor,vUv-vec2(0.,wide.y)).rgb+
          texture2D(tColor,vUv+near).rgb+texture2D(tColor,vUv-near).rgb+
          texture2D(tColor,vUv+vec2(near.x,-near.y)).rgb+texture2D(tColor,vUv-vec2(near.x,-near.y)).rgb;
        col=mix(col,(ring+center)/9.,min(1.,soft*1.6));
      }
      // Colour the stroke with its local pigment. Distant contours thin into grey air.
      float strength=mix(.44,.28,smoothstep(14.,85.,z));
      strength*=mix(mix(1.,.34,smoothstep(8.,66.,z)),1.,fogLift);
      strength*=1.-.8*min(1.,soft*1.6);
      col=mix(col,col*vec3(.30,.33,.34),contour*strength);
      vec2 px=vUv*size;
      float w=weave(px);
      float dx=weave(px+vec2(1.,0.))-w,dy=weave(px+vec2(0.,1.))-w;
      col*=1.+((.6*dx-.8*dy)*.022+w*.006)*canvasAmount;
      vec3 over=max(col-.8,0.);
      col=mix(col,min(col,.8)+over/(1.+over*5.),.28);
      gl_FragColor=vec4(col,1.);
      #include <colorspace_fragment>
    }`
  });
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
  const triangle=new T.Mesh(geometry,material);triangle.frustumCulled=false;
  const screen=new T.Scene();screen.add(triangle);
  const flat=new T.Camera();
  // One pixel that reports where the viewfinder's centre mark is focused.
  const probeTarget=new T.WebGLRenderTarget(1,1,{depthBuffer:false,stencilBuffer:false,minFilter:T.NearestFilter,magFilter:T.NearestFilter});
  const probe=new T.Mesh(geometry,new T.ShaderMaterial({
    uniforms:{tDepth:uniforms.tDepth,clip:uniforms.clip},depthTest:false,depthWrite:false,toneMapped:false,
    vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:`
    uniform sampler2D tDepth;uniform vec2 clip;
    float depthAt(vec2 uv){float z=texture2D(tDepth,uv).r;return clip.x*clip.y/(clip.y-z*(clip.y-clip.x));}
    void main(){
      float a=depthAt(vec2(.5)),d=depthAt(vec2(.487,.502)),e=depthAt(vec2(.513,.498));
      float metres=clamp(max(min(a,d),min(max(a,d),e)),.25,160.);
      float v=floor(log2(metres*4.)/log2(640.)*65535.+.5);
      gl_FragColor=vec4(floor(v/256.)/255.,mod(v,256.)/255.,0.,1.);
    }`
  }));
  probe.frustumCulled=false;
  const probeScene=new T.Scene();probeScene.add(probe);
  const probePixel=new Uint8Array(4);
  renderer.info.autoReset=false;
  return {
    /** Distance in metres under the centre mark of the frame rendered last. */
    focusDistance(){
      renderer.setRenderTarget(probeTarget);
      try{renderer.render(probeScene,flat);renderer.readRenderTargetPixels(probeTarget,0,0,1,1,probePixel);}
      finally{renderer.setRenderTarget(null);}
      return .25*640**((probePixel[0]*256+probePixel[1])/65535);
    },
    render(scene,camera,subjectDistance,eyeBlend,focalLength,progress,softness=0){
      renderer.getDrawingBufferSize(size);
      if(target.width!==size.x||target.height!==size.y){
        target.setSize(size.x,size.y);
        uniforms.texel.value.set(1/size.x,1/size.y);
        uniforms.size.value.copy(size);
      }
      uniforms.clip.value.set(camera.near,camera.far);
      uniforms.inkWidth.value=Math.max(.85,Math.min(1.65,renderer.getPixelRatio()));
      uniforms.subject.value=subjectDistance;
      uniforms.finder.value=eyeBlend;uniforms.soft.value=softness;
      uniforms.lens.value=focalLength;uniforms.fogLift.value=T.MathUtils.smoothstep(progress,.55,.90);
      renderer.info.reset();
      renderer.setRenderTarget(target);
      try{renderer.render(scene,camera);}finally{renderer.setRenderTarget(null);}
      renderer.render(screen,flat);
    }
  };
}