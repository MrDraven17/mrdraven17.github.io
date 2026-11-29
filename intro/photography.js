/** The director supplies a freshly rendered, UI-free PNG Blob for the current lens. */
export function createPhotography(hero, { requestRender, capture, canEnter, suspend, cue = () => {} }) {
  const localFile = location.protocol === 'file:';
  const sequenceKey = 'fog.field-photo.last-version';
  let lastLocalVersion = 0;
  const field = hero.querySelector('.field-photo');
  const enter = field.querySelector('.photo-enter');
  const finder = hero.querySelector('.viewfinder');
  const lens = finder.querySelector('.lens');
  let focalLength = Number(lens.querySelector(':checked').value);
  const lenses = [...lens.querySelectorAll('input')].map(input => Number(input.value));
  // What a photographer would plausibly dial in for each lens on this overcast morning.
  const exposure = { 24: ['1/60', 'F4'], 50: ['1/125', 'F1.8'], 70: ['1/160', 'F2.8'], 135: ['1/250', 'F2.8'] };
  const frame = finder.querySelector('.finder-frame');
  const read = name => frame.querySelector('.fd-' + name);
  const focalText = read('focal').querySelector('b');
  const shown = {};
  const card = hero.querySelector('.photo-proof');
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const MIRROR_MS = 330;
  let halfPress = 0;
  const shutter = finder.querySelector('.release');
  const proof = hero.querySelector('.photo-dialog');
  const image = proof.querySelector('.photo-proof img');
  const keep = proof.querySelector('.keep-photo'), retake = proof.querySelector('.retake');
  const status = proof.querySelector('[role="status"]'), announce = hero.querySelector('.fog-announcement');
  let available = false, active = false, exposing = false, session = 0, picture;
  // The lens selector is a dial: one thumb slides between the stops and can be dragged.
  const thumb = lens.querySelector('.lens-thumb');
  const stops = [...lens.querySelectorAll('label')];
  let drag = null, leaving = 0, fired = 0;
  function placeThumb(instant = false) {
    if (!thumb || drag?.moved) return;
    const stop = stops[lenses.indexOf(focalLength)];
    if (!stop?.offsetWidth) return;
    if (instant) thumb.classList.add('is-placing');
    thumb.style.setProperty('--x', stop.offsetLeft + 'px');
    thumb.style.setProperty('--w', stop.offsetWidth + 'px');
    if (instant) { void thumb.offsetWidth; thumb.classList.remove('is-placing'); }
  }
  function dragThumb(clientX) {
    const box = lens.getBoundingClientRect();
    const centre = stop => stop.offsetLeft + stop.offsetWidth / 2;
    const first = centre(stops[0]), last = centre(stops[stops.length - 1]);
    const x = Math.max(first, Math.min(last, clientX - box.left));
    let nearest = 0;
    stops.forEach((stop, i) => { if (Math.abs(centre(stop) - x) < Math.abs(centre(stops[nearest]) - x)) nearest = i; });
    // Between two stops the thumb takes a width between theirs.
    const side = x < centre(stops[nearest]) ? Math.max(0, nearest - 1) : Math.min(stops.length - 1, nearest + 1);
    const span = Math.abs(centre(stops[side]) - centre(stops[nearest])) || 1;
    const mix = Math.abs(x - centre(stops[nearest])) / span;
    const width = stops[nearest].offsetWidth + (stops[side].offsetWidth - stops[nearest].offsetWidth) * mix;
    thumb.style.setProperty('--x', (x - width / 2) + 'px');
    thumb.style.setProperty('--w', width + 'px');
    if (lenses[nearest] !== focalLength) setLens(lenses[nearest]);
  }
  function endDrag(event) {
    if (!drag || event.pointerId !== drag.id) return;
    const moved = drag.moved;
    drag = null;
    lens.classList.remove('is-dragging'); thumb?.classList.remove('is-dragging');
    if (moved) placeThumb();
  }

  function discard() {
    if (picture) URL.revokeObjectURL(picture.url);
    picture = undefined;
    image.removeAttribute('src');
    status.textContent = '';
    card.classList.remove('is-saved');
  }
  function closeProof() {
    if (proof.open) proof.close();
    discard();
    if (active && available && !document.hidden) shutter.focus({ preventScroll: true });
  }
  function close() {
    if (!active && !proof.open) return;
    const lowering = active;
    active = false;
    session++;
    exposing = false;
    shutter.disabled = false;
    clearTimeout(halfPress);
    hero.classList.remove('is-exposing');
    closeProof();
    hero.classList.remove('finder-open');
    shutter.classList.remove('is-half', 'is-fired');
    clearTimeout(leaving);
    if (lowering && !finder.hidden) {
      // The tools sink back into the body before the finder leaves the page.
      finder.classList.add('is-leaving');
      leaving = setTimeout(() => { finder.classList.remove('is-leaving'); if (!active) finder.hidden = true; }, 240);
    } else { finder.classList.remove('is-leaving'); finder.hidden = true; }
    field.hidden = !available;
    enter.setAttribute('aria-expanded', 'false');
    if (lowering) { blink('finder-lowering'); cue('lower'); }
    suspend(false);
    requestRender();
    if (available && !document.hidden && hero.getBoundingClientRect().bottom > innerHeight*.5) {
      enter.focus({ preventScroll: true });
    }
  }
  function toggle() {
    if (active) { close(); return false; }
    if (!available || !canEnter() || document.hidden) return false;
    active = true; session++;
    suspend(true);
    hero.classList.add('finder-open');
    clearTimeout(leaving); finder.classList.remove('is-leaving');
    field.hidden = true; finder.hidden = false;
    placeThumb(true);
    enter.setAttribute('aria-expanded', 'true');
    blink('finder-raising');
    cue('raise');
    shutter.focus({ preventScroll: true });
    requestRender();
    return true;
  }
  async function shoot() {
    if (!available || !active || proof.open || exposing) return false;
    const token = session;
    exposing = true; shutter.disabled = true;
    shutter.classList.remove('is-half', 'is-fired'); void shutter.offsetWidth; shutter.classList.add('is-fired');
    clearTimeout(fired); fired = setTimeout(() => shutter.classList.remove('is-fired'), 620);
    try {
      // Mirror up: the finder goes dark at the instant the frame is taken, the curtains
      // run, and the view returns before the print arrives.
      let mirror;
      const taking = capture(() => {
        hero.classList.add('is-exposing');
        cue('shutter');
        mirror = wait(MIRROR_MS).then(() => { if (token === session) hero.classList.remove('is-exposing'); });
      });
      const blob = await taking;
      await mirror;
      if (token !== session || !active || document.hidden) return false;
      if (!(blob instanceof Blob) || blob.type !== 'image/png' || !blob.size) throw new Error('capture');
      discard();
      picture = { blob, url: URL.createObjectURL(blob), id: crypto.randomUUID(), saving: false, saved: false };
      image.src = picture.url;
      proof.style.setProperty('--exposure-ratio',String(hero.clientWidth/hero.clientHeight));
      keep.disabled = false;
      keep.textContent = localFile && !window.showSaveFilePicker ? '下载 PNG' : '保存照片';
      status.textContent = '';
      cue('paper');
      proof.showModal();
      retake.focus({ preventScroll: true });
      return true;
    } catch {
      hero.classList.remove('is-exposing');
      if (token === session) announce.textContent = '这张照片未能拍下，可以再次按快门。';
      return false;
    } finally {
      if (token === session) { exposing = false; shutter.disabled = false; }
    }
  }
  async function saveToFile(current) {
    try {
      const stored = Number(localStorage.getItem(sequenceKey));
      if (Number.isSafeInteger(stored)) lastLocalVersion = Math.max(lastLocalVersion, stored);
    } catch { /* Local file storage can be disabled. Keep counting within this page. */ }
    const version = lastLocalVersion + 1;
    const date = new Date();
    const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()]
      .map(part => String(part).padStart(2, '0')).join('-');
    const filename = day + '_雾里见字_漫游拍摄_v' + String(version).padStart(2, '0') + '.png';
    let receipt;
    if (window.showSaveFilePicker && !current.downloadOnly) {
      const handle = await window.showSaveFilePicker({
        id: 'fog-field-photo', suggestedName: filename,
        types: [{ description: 'PNG 图像', accept: { 'image/png': ['.png'] } }],
      });
      const writable = await handle.createWritable();
      try {
        await writable.write(current.blob);
        await writable.close();
      } catch (error) {
        await writable.abort().catch(() => {});
        throw error;
      }
      receipt = { label: '已保存', stamp: '已存', message: '已保存到所选位置：' + handle.name };
    } else {
      const link = document.createElement('a');
      link.href = current.url;
      link.download = filename;
      document.body.append(link);
      link.click();
      link.remove();
      receipt = { label: '已请求下载', stamp: '已出', message: '请在浏览器下载记录中查看 ' + filename };
    }
    lastLocalVersion = version;
    try { localStorage.setItem(sequenceKey, String(version)); } catch { /* In-memory fallback. */ }
    return receipt;
  }
  async function saveToPreview(current) {
    const response = await fetch('/__fog_photo__', {
      method: 'POST', credentials: 'same-origin', cache: 'no-store',
      headers: { 'Content-Type': 'image/png', 'X-Fog-Capture': current.id },
      body: current.blob,
    });
    if (!response.ok) throw new Error('save');
    const receipt = await response.json();
    return { label: '已保存', stamp: '已存', message: '已存入 实景照片 / ' + receipt.filename };
  }
  async function save() {
    const current = picture;
    if (!current || current.saving || current.saved) return;
    current.saving = true; keep.disabled = true; status.textContent = '正在保存…';
    try {
      const receipt = await (localFile ? saveToFile(current) : saveToPreview(current));
      current.saved = true;
      if (picture === current) {
        keep.textContent = receipt.label;
        status.textContent = receipt.message;
        card.dataset.stamp = receipt.stamp;
        card.classList.add('is-saved');
        cue('saved');
      }
    } catch (error) {
      if (picture === current) {
        keep.disabled = false;
        if (localFile && error.name === 'AbortError') {
          status.textContent = '已取消，可以重新选择保存位置。';
        } else if (localFile && ['SecurityError', 'NotAllowedError'].includes(error.name)) {
          current.downloadOnly = true;
          keep.textContent = '下载 PNG';
          status.textContent = '浏览器未允许直接写入。可以点“下载 PNG”。';
        } else {
          status.textContent = localFile ? '未能写入照片，请重新选择保存位置。'
            : '未能保存。请确认本地预览服务仍在运行，再点保存。';
        }
      }
    } finally {
      current.saving = false;
    }
  }
  /** Restart one of the hero's short eyepiece animations. */
  function blink(name) {
    hero.classList.remove('finder-raising', 'finder-lowering');
    void hero.offsetWidth;
    hero.classList.add(name);
  }
  function setLens(value) {
    if (!active || proof.open || !lenses.includes(value) || value === focalLength) return false;
    const from = focalLength;
    focalLength = value;
    const input = lens.querySelector('input[value="' + value + '"]');
    if (!input.checked) input.checked = true;
    placeThumb();
    cue('zoom', { from, to: value, span: .34 + .12 * Math.abs(Math.log2(value / from)) });
    requestRender();
    return true;
  }
  /** One lens wider (-1) or longer (+1). */
  function stepLens(direction) {
    return setLens(lenses[lenses.indexOf(focalLength) + Math.sign(direction)]);
  }
  /**
   * The director reports what the eyepiece shows on each frame: the focal length in
   * transit, whether focus has locked, the roll of the horizon, the distance in focus.
   */
  function view({ focal, zooming, locked, roll, distance, lift }) {
    const mm = Math.round(focal);
    if (mm !== shown.mm) { shown.mm = mm; focalText.textContent = mm; }
    const travel = (Math.log(focal / 24) / Math.log(135 / 24)).toFixed(3);
    if (travel !== shown.travel) { shown.travel = travel; frame.style.setProperty('--zoom', travel); }
    if (zooming !== shown.zooming) { shown.zooming = zooming; finder.classList.toggle('is-zooming', zooming); }
    if (locked !== shown.locked) { shown.locked = locked; frame.dataset.focus = locked ? 'lock' : 'seek'; }
    const tilt = (Math.round(roll * 180 / Math.PI * 10) / 10).toFixed(1);
    if (tilt !== shown.tilt) {
      shown.tilt = tilt;
      frame.style.setProperty('--roll', tilt + 'deg');
      frame.classList.toggle('is-level', Math.abs(tilt) < .35);
    }
    const metres = !locked || !distance ? '' : distance >= 60 ? '∞' : (distance < 10 ? distance.toFixed(1) : Math.round(distance)) + ' m';
    if (metres !== shown.metres) { shown.metres = metres; read('distance').textContent = metres; }
    const key = focalLength + (lift > .5 ? 'c' : 'f');
    if (key !== shown.exposure) {
      shown.exposure = key;
      read('shutter').textContent = exposure[focalLength][0];
      read('aperture').textContent = exposure[focalLength][1];
      read('iso').textContent = 'ISO ' + (lift > .5 ? 100 : 400);
    }
  }
  function setAvailable(value) {
    if (available === Boolean(value)) return;
    available = Boolean(value);
    if (!available) close();
    field.hidden = !available || active;
  }
  finder.id ||= 'fog-viewfinder';
  enter.setAttribute('aria-controls', finder.id);
  enter.setAttribute('aria-expanded', 'false');
  enter.addEventListener('click', toggle);
  finder.querySelector('.leave-finder').addEventListener('click', close);
  lens.addEventListener('change', event => {
    const value = Number(event.target.value);
    if (!setLens(value)) lens.querySelector('input[value="' + focalLength + '"]').checked = true;
  });
  // Holding the release is a half press: the camera confirms focus. A quick tap just fires.
  shutter.addEventListener('pointerdown', () => {
    clearTimeout(halfPress);
    halfPress = setTimeout(() => {
      if (!active || exposing) return;
      frame.dataset.focus = 'seek'; shown.locked = undefined;
      shutter.classList.add('is-half');
      cue('focus');
    }, 190);
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) shutter.addEventListener(type, () => {
    clearTimeout(halfPress); shutter.classList.remove('is-half');
  });
  lens.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !active || proof.open || !thumb) return;
    drag = { id: event.pointerId, x: event.clientX, moved: false };
  });
  lens.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.id) return;
    if (!drag.moved) {
      if (Math.abs(event.clientX - drag.x) < 5) return;
      drag.moved = true;
      lens.setPointerCapture(event.pointerId);
      lens.classList.add('is-dragging'); thumb.classList.add('is-dragging');
    }
    dragThumb(event.clientX);
  });
  // A press that leaves the dial before it becomes a drag still ends at the window.
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, endDrag);
  lens.addEventListener('lostpointercapture', endDrag);
  addEventListener('resize', () => { if (active) placeThumb(true); });
  shutter.addEventListener('click', shoot);
  retake.addEventListener('click', closeProof);
  keep.addEventListener('click', save);
  proof.addEventListener('cancel', event => { event.preventDefault(); close(); });
  proof.addEventListener('close', () => {
    if (!proof.open && picture) discard();
    requestRender();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) close(); });
  document.addEventListener('portfolio:motion', e => { if (e.detail?.enabled === false) close(); });
  const boundary = document.getElementById('about');
  function leaveViewport() {
    if (!active) return;
    const bounds = hero.getBoundingClientRect();
    if (bounds.bottom < innerHeight*.5 || bounds.top > innerHeight*.5 ||
        (boundary && boundary.getBoundingClientRect().top < innerHeight*.55)) close();
  }
  addEventListener('scroll', leaveViewport, { passive: true });
  return { toggle, close, shoot, setAvailable, setLens, stepLens, view, lenses,
    get active(){ return active; }, get modal(){ return proof.open; },
    get focalLength(){ return focalLength; },
  };
}
