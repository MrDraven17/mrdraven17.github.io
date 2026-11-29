// The texture is assembled from the eight original Patch bristle cells.
export function loadOil(T){
  const texture=new T.Texture();
  const ready=new Promise((resolve,reject)=>{
    new T.ImageLoader().load(new URL('./environment/loaded-brush-field.webp',import.meta.url).href,image=>{
      texture.image=image;
      texture.colorSpace=T.NoColorSpace;
      texture.wrapS=texture.wrapT=T.RepeatWrapping;
      texture.magFilter=T.LinearFilter;
      texture.minFilter=T.LinearMipmapLinearFilter;
      texture.needsUpdate=true;resolve();
    },undefined,reject);
  });
  return {texture,ready};
}
// RGB holds raised paint, the second pigment and bristle raking respectively.
// UVs come from object or terrain space so the marks stay on the surface.
export const oilGLSL=`
uniform sampler2D uOil;
vec3 oilPigment(vec3 base,vec2 uv,float application){
  vec3 loaded=texture2D(uOil,uv).rgb;
  float furrow=loaded.r-.61, pigment=loaded.g-.50, rake=loaded.b-.50;
  float key=dot(base,vec3(.24,.62,.14));
  vec3 value=base*(1.+application*(.42*furrow+.29*pigment+.31*rake));
  value+=application*(.065+key*.44)*pigment*vec3(.52,.12,-.32);
  return max(vec3(0.),value);
}`;

