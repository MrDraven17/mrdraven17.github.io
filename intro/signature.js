/* The three channels retain the artist's pen pressure at three optical spreads. */
// The signature stands over the first stretch of path. The four prints hang farther along it.
export const signatureSite=Object.freeze({x:1.52,y:2.02,z:-11.1});
export const forwardYaw=Math.atan2(-signatureSite.x,-signatureSite.z);
export function createSignature(T,scene) {
  const ink=new T.TextureLoader().load('intro/signature-ink.png');
  ink.anisotropy=4;
  const face=new T.PlaneGeometry(1,507/2228);
  const uniforms={ink:{value:ink},clarity:{value:0},veil:{value:0},edge:{value:0}};
  const group=new T.Group();
  function surface(isEdge){
    return new T.ShaderMaterial({
      uniforms:{...uniforms,edge:{value:isEdge?1:0}},transparent:true,
      side:T.DoubleSide,depthWrite:false,
      vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec2 vUv;uniform sampler2D ink;uniform float clarity,veil,edge;
      void main(){
        vec3 sampleInk=texture2D(ink,vUv).rgb;
        float opacity=mix(sampleInk.b*.80+sampleInk.g*.2,sampleInk.r,clarity)*veil;
        if(opacity<.004)discard;
        float bevel=clamp(sampleInk.r-texture2D(ink,vUv+vec2(-.0006,.0022)).r,0.,1.);
        vec3 graphite=mix(vec3(.077,.084,.080),vec3(.16,.145,.116),smoothstep(.1,.95,vUv.x)*.55);
        vec3 color=mix(graphite,vec3(.43,.25,.122),bevel*.33);
        color=mix(color,vec3(.31,.201,.105),edge);
        gl_FragColor=vec4(color,opacity);
        #include <colorspace_fragment>
      }`
    });
  }
  const sideMat=surface(true),frontMat=surface(false);
  for(const depth of [-.007,-.0035,0]){
    const strip=new T.Mesh(face,depth===0?frontMat:sideMat);
    strip.position.set(depth*.14,depth*.27,depth);
    strip.renderOrder=depth===0?4:3;group.add(strip);
  }
  group.name='Mr.Draven · valley signature';
  group.position.set(signatureSite.x,signatureSite.y,signatureSite.z);
  group.rotation.set(-.012,-.065,.012);group.scale.setScalar(5.80);
  scene.add(group);
  const ease=(a,b,p)=>{const t=Math.max(0,Math.min(1,(p-a)/(b-a)));return t*t*(3-2*t);};
  return {get position(){return group.position;},get opacity(){return uniforms.veil.value;},update(p){
    group.visible=p>.285;
    uniforms.clarity.value=ease(.32,.46,p);
    uniforms.veil.value=ease(.285,.445,p);
  }};
}
