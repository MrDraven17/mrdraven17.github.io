// Shorter legs, rebound in the bind pose (6.5 heads with the 0.93 head). The ground stays
// where it is: shins shrink to SHIN_SCALE and thighs to THIGH_SCALE of the source avatar,
// and everything above the hip joints comes down by the difference. Vertices, morph deltas
// and bone rest positions are mapped by the same height function in the avatar's bind space
// (each mesh through its own bind matrix), then each skeleton's inverse bind matrices are
// recomputed. Primitives of one glTF mesh share their vertex buffers, so every buffer is
// mapped once. The source positions are kept as the attribute `bindPosition` so the wardrobe
// shaders can keep measuring the clothes in their own space.
import { THIGH_SCALE, SHIN_SCALE } from './rise.js';

export function shortenLegs(T, figure, skins, bones) {
  figure.updateMatrixWorld(true);
  const world = new Map();
  figure.traverse(node => world.set(node, node.getWorldPosition(new T.Vector3()).y));
  const U = world.get(bones.leftUpperLeg), K = world.get(bones.leftLowerLeg), A = world.get(bones.leftFoot);
  const knee = A + (K - A) * SHIN_SCALE, hip = knee + (U - K) * THIGH_SCALE, drop = U - hip;
  const map = y => y < A ? y : y < K ? A + (y - A) * SHIN_SCALE : y < U ? knee + (y - K) * THIGH_SCALE : y - drop;
  const toWorld = new T.Matrix4(), toLocal = new T.Matrix4(), p = new T.Vector3(), q = new T.Vector3(), d = new T.Vector3();
  const done = new Map();
  for (const skin of skins) {
    const g = skin.geometry, position = g.getAttribute('position');
    if (done.has(position)) { g.setAttribute('bindPosition', done.get(position)); continue; }
    const source = position.clone();
    done.set(position, source);
    g.setAttribute('bindPosition', source);
    toWorld.copy(skin.bindMatrix); toLocal.copy(toWorld).invert();
    const morphs = (g.morphAttributes.position || []).filter(m => !done.has(m));
    for (const m of morphs) done.set(m, m);
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(source, i).applyMatrix4(toWorld);
      const y = p.y;
      p.y = map(y); p.applyMatrix4(toLocal);
      for (const m of morphs) {
        q.fromBufferAttribute(source, i).add(d.fromBufferAttribute(m, i)).applyMatrix4(toWorld);
        q.y = map(q.y); q.applyMatrix4(toLocal).sub(p);
        m.setXYZ(i, q.x, q.y, q.z);
      }
      position.setXYZ(i, p.x, p.y, p.z);
    }
    position.needsUpdate = true;
    for (const m of morphs) m.needsUpdate = true;
  }
  for (const skin of skins) { skin.geometry.computeBoundingBox(); skin.geometry.computeBoundingSphere(); }
  figure.traverse(node => {
    if (node === figure || node.isSkinnedMesh || !world.has(node.parent)) return;
    node.position.y = map(world.get(node)) - map(world.get(node.parent));
  });
  figure.updateMatrixWorld(true);
  for (const skin of skins) skin.skeleton.calculateInverses();
  return { drop, thigh: (U - K) * THIGH_SCALE, shin: (K - A) * SHIN_SCALE };
}
