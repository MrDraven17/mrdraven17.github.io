function ease(start, end, value) {
  const t = Math.max(0, Math.min(1, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

// The elbow can rotate about the shoulder-to-wrist line while both hand
// contacts stay fixed. Open the leading elbow around each folded knee.
export function guideRiseElbow(side, phase, shoulder, wrist, pole, handAxis, chain, axis, radial, up, lateral) {
  axis.subVectors(wrist, shoulder);
  const distance = axis.length();
  if (distance < .001) return;
  axis.multiplyScalar(1 / distance);
  if (side === 1) {
    const angle = (-.42 - .60 * ease(.003, .043, phase)) * (1 - ease(.095, .123, phase));
    if (angle) pole.sub(shoulder).applyAxisAngle(axis, angle).add(shoulder);
    return;
  }
  const weight = ease(.012, .048, phase) * (1 - ease(.118, .143, phase));
  if (!weight) return;
  // On the elbow circle, the radial direction opposite the metacarpals
  // gives the straightest wrist. Bound elbow height on that same circle.
  const along = (chain.l1 * chain.l1 - chain.l2 * chain.l2 + distance * distance) / (2 * distance);
  const radius = Math.sqrt(Math.max(0, chain.l1 * chain.l1 - along * along));
  radial.copy(handAxis).negate().addScaledVector(axis, handAxis.dot(axis));
  if (radius < .001 || radial.lengthSq() < .00001) return;
  radial.normalize();
  up.set(0, 1, 0).addScaledVector(axis, -axis.y);
  const height = up.length();
  if (height > .001) {
    up.multiplyScalar(1 / height);
    const limit = Math.max(-1, Math.min(1, (.012 - axis.y * along) / (radius * height)));
    if (radial.dot(up) > limit) {
      lateral.crossVectors(axis, up).normalize();
      const sign = radial.dot(lateral) < 0 ? -1 : 1;
      radial.copy(up).multiplyScalar(limit).addScaledVector(lateral, sign * Math.sqrt(1 - limit * limit));
    }
  }
  // Blend the direction on the circle without shrinking the elbow radius.
  up.subVectors(pole, shoulder).addScaledVector(axis, -up.dot(axis)).normalize();
  const angle = Math.atan2(lateral.crossVectors(up, radial).dot(axis), up.dot(radial));
  pole.copy(up.applyAxisAngle(axis, weight * angle)).add(shoulder);
}

// Contact folds are fitted to the actual skinned trouser triangles. The
// bind-local deltas use the same joint weights as the rendered denim.
export async function bindRiseSleeves(mesh) {
  const response = await fetch(new URL('./rise-sleeve.bin', import.meta.url));
  if (!response.ok) throw Error('Unable to load the sleeve folds');
  const buffer = await response.arrayBuffer(), header = new DataView(buffer);
  if (header.getUint32(0, false) !== 0x534c5631) throw Error('Invalid sleeve folds');
  const frames = header.getUint16(4, true), count = header.getUint16(6, true);
  const times = new Float32Array(buffer, 8, frames);
  const ids = new Uint16Array(buffer, 8 + 4 * frames, count);
  const offsets = new Int16Array(buffer, ids.byteOffset + ids.byteLength);
  const previous = new Float32Array(count * 3), touched = new Uint8Array(count);
  const first = Math.min(...ids) * 3, end = (1 + Math.max(...ids)) * 3;
  function upload(p) {
    const range = p.updateRanges[0];
    if (range) {
      const last = Math.max(end, range.start + range.count);
      range.start = Math.min(first, range.start);
      range.count = last - range.start;
    } else p.addUpdateRange(first, end - first);
    p.needsUpdate = true;
  }
  let active = false;
  return {
    // The camera contact pass resets only vertices it pressed. Restore our
    // own previous input first so poses can be played, sought or repeated.
    restore() {
      if (!active) return;
      const p = mesh.geometry.getAttribute('position');
      for (let j = 0; j < count; j++) if (touched[j]) {
        const k = 3 * j;
        p.setXYZ(ids[j], previous[k], previous[k + 1], previous[k + 2]);
        touched[j] = 0;
      }
      upload(p);
      active = false;
    },
    apply(phase) {
      if (phase < times[0] || phase > times[frames - 1]) return;
      let lo = 0, hi = frames - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (phase < times[mid]) hi = mid;
        else lo = mid;
      }
      const u = (phase - times[lo]) / (times[hi] - times[lo]);
      const p = mesh.geometry.getAttribute('position');
      for (let j = 0; j < count; j++) {
        const id = ids[j], k = 3 * j, a = 3 * count * lo + k, b = 3 * count * hi + k;
        const dx = offsets[a] + u * (offsets[b] - offsets[a]);
        const dy = offsets[a + 1] + u * (offsets[b + 1] - offsets[a + 1]);
        const dz = offsets[a + 2] + u * (offsets[b + 2] - offsets[a + 2]);
        if (dx === 0 && dy === 0 && dz === 0) continue;
        previous[k] = p.getX(id); previous[k + 1] = p.getY(id); previous[k + 2] = p.getZ(id);
        p.setXYZ(id, previous[k] + dx * .0001, previous[k + 1] + dy * .0001, previous[k + 2] + dz * .0001);
        touched[j] = 1; active = true;
      }
      if (active) upload(p);
    }
  };
}

// Root-space wrist poses sampled against the leading thigh. The palm heel
// takes the load and the fingertips run across the outside of the knee.
export async function bindThighBrace(T) {
  const response = await fetch(new URL('./rise-brace.bin', import.meta.url));
  if (!response.ok) throw Error('Unable to load the thigh brace');
  const data = await response.arrayBuffer(), header = new DataView(data);
  if (header.getUint32(0, false) !== 0x42524831) throw Error('Invalid thigh brace');
  const samples = new Float32Array(data, 8), count = header.getUint32(4, true);
  const position = new T.Vector3(), rotation = new T.Quaternion(), nextRotation = new T.Quaternion();
  return (phase, target, output) => {
    if (phase > .249) return;
    let lo = 0, hi = count - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (samples[mid * 8] > phase) hi = mid;
      else lo = mid;
    }
    const a = lo * 8, b = hi * 8;
    const u = Math.max(0, Math.min(1, (phase - samples[a]) / (samples[b] - samples[a])));
    if (target) target.fromArray(samples, a + 1).lerp(position.fromArray(samples, b + 1), u);
    if (output) output.copy(rotation.fromArray(samples, a + 4)).slerp(nextRotation.fromArray(samples, b + 4), u);
  };
}
