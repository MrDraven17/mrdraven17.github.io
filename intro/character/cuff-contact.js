// The photographer's buttoned denim cuff compresses at the back corner of the DSLR.
// Solve the contact in prop space, then return the displacement to the cloth's bind space.
const cameraShell = [
  { centre: [0, .0536, -.0044], half: [.0863, .052, .0347], radius: .005 },
  { centre: [-.0673, .0505, .011], half: [.0225, .0505, .0424], radius: .004 },
  { centre: [0, .0815, -.005], half: [.031, .0535, .0347], radius: .004 }
];

function pushOutside(p, box) {
  const [cx, cy, cz] = box.centre, [hx, hy, hz] = box.half, r = box.radius;
  const x = p.x - cx, y = p.y - cy, z = p.z - cz;
  const dx = Math.abs(x) - hx + r, dy = Math.abs(y) - hy + r, dz = Math.abs(z) - hz + r;
  const nx = Math.max(0, dx), ny = Math.max(0, dy), nz = Math.max(0, dz);
  const outer = Math.sqrt(nx*nx + ny*ny + nz*nz);
  const nearest = Math.max(dx, dy, dz);
  const depth = r + .0012 - outer - Math.min(nearest, 0);
  if (depth <= 0) return false;
  if (outer > .00001) {
    p.x += Math.sign(x) * nx * depth / outer;
    p.y += Math.sign(y) * ny * depth / outer;
    p.z += Math.sign(z) * nz * depth / outer;
  } else if (nearest === dz) p.z += Math.sign(z) * depth;
  else if (nearest === dx) p.x += Math.sign(x) * depth;
  else p.y += Math.sign(y) * depth;
  return true;
}

export function fitCameraCuff(T, scene, forearms, rig) {
  let jacket;
  scene.traverse(mesh => { if (mesh.isSkinnedMesh && /Tops_01_CLOTH/.test(mesh.material.name)) jacket = mesh; });
  if (!jacket) return () => {};
  const geometry = jacket.geometry, joints = geometry.attributes.skinIndex, weights = geometry.attributes.skinWeight;
  // Both sleeves share a single writable attribute. Each has its own bind transform.
  const positions = geometry.attributes.position.clone();
  geometry.setAttribute('position', positions);
  positions.setUsage(T.DynamicDrawUsage);
  const ids = geometry.index ? new Set(geometry.index.array) : Array.from({length:positions.count}, (_, i) => i);
  const cuffs = [];
  for (const forearm of forearms) {
    const boneIndex = jacket.skeleton.bones.indexOf(forearm);
    if (boneIndex < 0) continue;
    const vertices = [];
    for (const i of ids) {
      for (let j = 0; j < 4; j++) {
        if (joints.getComponent(i, j) === boneIndex && weights.getComponent(i, j) > .82) {
          vertices.push({i, rest:new T.Vector3().fromBufferAttribute(positions, i), pressed:false});
          break;
        }
      }
    }
    const bind = new T.Matrix4().multiplyMatrices(jacket.skeleton.boneInverses[boneIndex], jacket.bindMatrix);
    cuffs.push({forearm, bind, vertices});
  }
  const cameraInverse = new T.Matrix4(), toCamera = new T.Matrix4(), fromCamera = new T.Matrix4(), point = new T.Vector3();
  return function update() {
    rig.updateWorldMatrix(true, false);
    cameraInverse.copy(rig.matrixWorld).invert();
    let first = positions.count, last = -1;
    for (const {forearm, bind, vertices} of cuffs) {
      forearm.updateWorldMatrix(true, false);
      toCamera.copy(cameraInverse).multiply(forearm.matrixWorld).multiply(bind);
      fromCamera.copy(toCamera).invert();
      for (const vertex of vertices) {
        point.copy(vertex.rest).applyMatrix4(toCamera);
        let pressed = false;
        if (point.x > -.095 && point.x < .090 && point.y > -.004 && point.y < .140 && point.z > -.045 && point.z < .059) {
          for (const box of cameraShell) pressed = pushOutside(point, box) || pressed;
        }
        if (pressed || vertex.pressed) {
          if (pressed) point.applyMatrix4(fromCamera);
          else point.copy(vertex.rest);
          positions.setXYZ(vertex.i, point.x, point.y, point.z);
          first = Math.min(first, vertex.i); last = Math.max(last, vertex.i);
        }
        vertex.pressed = pressed;
      }
    }
    if (last >= first) {
      // The photographer is hidden in the viewfinder. Keep one pending range
      // until the mesh is drawn again, including vertices that have recovered.
      const pending = positions.updateRanges[0];
      if (pending) {
        const end = Math.max(pending.start + pending.count, (last + 1) * 3);
        pending.start = Math.min(first * 3, pending.start);
        pending.count = end - pending.start;
      } else {
        positions.addUpdateRange(first * 3, (last - first + 1) * 3);
      }
      positions.needsUpdate = true;
    }
  };
}
