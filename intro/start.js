// Classic launcher. It owns the first screen until the scene has painted a frame:
// the loading sheet while motion is on, the original still opening when it is off.
(() => {
  const launcher = document.currentScript.src;
  const localFile = location.protocol === 'file:';
  const home = document.getElementById('home');
  const original = home.querySelector('.original-opening');
  const stage = home.querySelector('.fog-canvas');
  const sheet = home.querySelector('.fog-loader');
  const fill = sheet.querySelector('.loader-fill');
  const switcher = document.querySelector('.hero-motion');
  const navSlot = document.querySelector('.active-switch-slot');
  const originalSlot = original.querySelector('.original-switch-slot');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');

  // Shares are estimates of where the wait goes, not measurements: file:// spends it
  // reading one large script, HTTP spends it fetching modules. Nothing reports bytes.
  // The first frame compiles every shader, about two seconds, so it has a real share, and drifts
  // briskly enough to cover most of it by then: the line then closes the last stretch, not a third.
  // [share, seconds for a running step to drift halfway through its own share]
  const steps = localFile
    ? { script: [.34, 1.6], engine: [.10, 1], actor: [.20, 1.5], cat: [.06, 1], world: [.14, 1.5], frame: [.16, 1] }
    : { script: [.04, .5], engine: [.12, 1.2], actor: [.44, 4], cat: [.08, 1.2], world: [.16, 1.6], frame: [.16, 1] };
  const order = ['script', 'engine', ['actor', 'cat', 'world'], 'frame'];
  const began = {}, done = {};
  // Nothing here is drawn: the sheet shows no words. These are read out by a screen reader.
  const text = {
    zh: { script: '载入场景脚本', engine: '铺开山谷', load: '载入', actor: '人物', cat: '蒜苗', world: '山与云', join: '、',
      frame: '画下第一帧', ready: '雾起', aria: '正在载入雾林场景' },
    en: { script: 'Loading the scene', engine: 'Laying out the valley', load: 'Loading ', actor: 'the figure', cat: 'the cat', world: 'hills and clouds', join: ', ',
      frame: 'Painting the first frame', ready: 'Mist rising', aria: 'Loading the valley scene' },
  };
  let lang = window.PortfolioLanguage?.current === 'en' ? 'en' : 'zh';
  let finished = false, visible = false, ticker = 0;
  // The course ahead: [milliseconds from when it was charted, progress 0..1].
  let course = [[0, 0]], charted = 0, playing = [];

  function begin(now) {
    for (const group of order) {
      const names = [].concat(group);
      for (const name of names) began[name] ??= now;
      if (!names.every(name => done[name])) return;
    }
  }
  /** Monotonic: finished steps count in full. A running one drifts towards 92% of its share,
   *  ever more slowly, so a long wait keeps moving and never claims to be nearly done. */
  function estimate(now) {
    let value = 0;
    for (const name in steps) {
      const [share, drift] = steps[name];
      if (done[name]) value += share;
      else if (began[name] !== undefined) { const t = Math.max(0, now - began[name]) / 1000; value += share * .92 * t / (t + drift); }
    }
    return Math.min(1, value);
  }
  function describe() {
    const words = text[lang];
    if (finished) return words.ready;
    if (!done.script) return words.script;
    if (!done.engine) return words.engine;
    const waiting = ['actor', 'cat', 'world'].filter(name => !done[name]);
    return waiting.length ? words.load + waiting.map(name => words[name]).join(words.join) : words.frame;
  }

  /** Progress on screen right now, read off the course being played. By the clock, not by the
   *  animation's own time: this thread only learns that after the compositor has long started. */
  function reading() {
    const time = performance.now() - charted;
    let i = 1;
    while (i < course.length && course[i][0] < time) i++;
    if (i >= course.length) return course[course.length - 1][1];
    const [t0, p0] = course[i - 1], [t1, p1] = course[i];
    return p0 + (p1 - p0) * Math.min(1, Math.max(0, (time - t0) / (t1 - t0 || 1)));
  }
  // Where each moving part sits at a given progress. The window over the stroke opens to the right
  // while the ink inside it moves back by as much, so the stroke is uncovered in place, never slid;
  // the nib rides the front. Same course, same timing: the compositor keeps them in step.
  const wholeOf = value => Math.min(100, Math.floor(value * 100));
  /** Hand the course to the compositor as keyframes: it then plays without this thread,
   *  which is about to be held by a large script or by shader compilation. */
  function play() {
    const still = reduced.matches || !fill.animate;
    const total = course[course.length - 1][0] || 1;
    const before = playing; playing = [];
    const now = finished ? 1 : reading();
    const scale = value => 'scaleX(' + value + ')';
    if (still) fill.style.transform = scale(now);
    else playing.push(fill.animate(course.map(([time, value]) => ({offset:time/total, transform:scale(value)})), {duration:total, fill:'forwards', easing:'linear'}));
    for (const animation of before) animation.cancel();
  }
  /** Chart the course from what is on screen now: it follows the estimate for the steps as they
   *  stand, easing towards it. Charted again whenever a step ends, so it never runs ahead of the work. */
  function chart() {
    const now = performance.now(), from = reading();
    const points = [[0, from]];
    if (finished) {
      for (let i = 1; i <= 30; i++) { const u = i / 30; points.push([u * 480, from + (1 - from) * (1 - (1 - u) ** 3)]); }
    } else {
      let value = from, t = 0, kept = from, keptAt = 0;
      while (t < 150) {
        const dt = t < 20 ? 1 / 60 : 1 / 4; t += dt;
        value += Math.max(0, estimate(now + t * 1000) - value) * (1 - Math.exp(-3.4 * dt));
        if (value - kept >= .001 || t - keptAt >= .5) { points.push([t * 1000, value]); kept = value; keptAt = t; }
      }
    }
    course = points; charted = now;
    play(); announce();
  }
  function announce() {
    sheet.setAttribute('aria-valuenow', wholeOf(reading()));
    sheet.setAttribute('aria-valuetext', describe());
    if (playing.length === 0 && !finished) play();
  }
  function words() {
    sheet.setAttribute('aria-label', text[lang].aria);
    sheet.setAttribute('aria-valuetext', describe());
  }
  function mark(name) {
    if (!steps[name] || done[name]) return;
    const now = performance.now();
    began[name] ??= now; done[name] = true; begin(now);
    if (visible && !finished) chart();
  }
  function show() {
    if (finished) return;
    visible = true;
    sheet.classList.remove('is-done', 'is-leaving'); sheet.hidden = false;
    chart();
    clearInterval(ticker); ticker = setInterval(announce, 400);
  }
  function hide() {
    visible = false;
    clearInterval(ticker); ticker = 0;
    sheet.hidden = true;
  }
  /** The scene has painted: draw the stroke to the end, let it run out towards the horizon while
   *  its ink washes into the fog, then lift the sheet. */
  function finish() {
    if (finished) return;
    for (const name in steps) done[name] = true;
    finished = true;
    clearInterval(ticker); ticker = 0;
    // The still opening can now load quietly, so switching motion off shows it at once.
    for (const image of original.querySelectorAll('img[loading="lazy"]')) image.loading = 'eager';
    if (!visible) { sheet.hidden = true; return; }
    visible = false;
    chart();
    sheet.setAttribute('aria-valuenow', 100);
    setTimeout(() => {
      sheet.classList.add('is-done');
      setTimeout(() => {
        sheet.classList.add('is-leaving');
        setTimeout(() => { sheet.hidden = true; sheet.classList.remove('is-done', 'is-leaving'); }, 1150);
      }, 460);
    }, 860);
  }
  /** true: the valley. 'loading': the sheet. false: the original still opening. */
  function present(mode) {
    const animated = mode === true, loading = mode === 'loading';
    const destination = mode === false ? originalSlot : navSlot;
    const focused = switcher?.contains(document.activeElement);
    if (switcher && destination && switcher.previousElementSibling !== destination) destination.after(switcher);
    original.hidden = mode !== false;
    home.classList.toggle('fog-animated', animated);
    home.classList.toggle('fog-loading', loading);
    stage.hidden = !animated;
    if (loading) show(); else if (animated) finish(); else { hide(); discardAudioContext(); }
    if (focused) switcher.querySelector('button').focus({ preventScroll: true });
    document.dispatchEvent(new Event('portfolio:opening'));
  }
  const wanted = () => !reduced.matches && window.PortfolioMotion?.enabled !== false;
  const Context = window.AudioContext || window.webkitAudioContext;
  const activationEvents = ['pointerup', 'touchend', 'click', 'keydown'];
  let primedAudio = null;

  function discardAudioContext() {
    if (!primedAudio) return;
    const context = primedAudio;
    primedAudio = null;
    context.close().catch(() => {});
  }

  // Capture a real interaction while the loading sheet is still up,
  // so a browser that requires a gesture can start audio as the scene appears.
  function primeAudio(event) {
    if (!Context || !event.isTrusted || !visible || !wanted() || document.hidden || opening.state !== 'pending') return;
    if (event.type === 'keydown' && (event.key === 'Escape' || event.key === 'Tab' || event.ctrlKey || event.altKey || event.metaKey)) return;
    if (event.target.closest?.('a, button, input, select, textarea')) return;

    try {
      primedAudio ??= new Context({ latencyHint: 'interactive' });
      if (primedAudio.state !== 'running') primedAudio.resume().catch(() => {});
    } catch {
      discardAudioContext();
    }
  }

  function takeAudioContext() {
    for (const type of activationEvents) window.removeEventListener(type, primeAudio, true);
    const context = primedAudio;
    primedAudio = null;
    return context;
  }

  const opening = window.FogOpening = { state: 'pending', present, mark, takeAudioContext };
  for (const type of activationEvents) {
    window.addEventListener(type, primeAudio, { capture: true, passive: true });
  }

  document.addEventListener('portfolio:language', event => {
    lang = event.detail?.lang === 'en' ? 'en' : 'zh'; words();
  });
  // A click with the pointer should not leave the switch holding focus: the next walking
  // key would otherwise draw a focus mark on it. Keyboard activation keeps its focus.
  const toggle = document.getElementById('motion-toggle');
  toggle?.addEventListener('click', event => { if (event.detail > 0) toggle.blur(); });
  words();
  begin(performance.now());
  present(wanted() ? 'loading' : false);

  const script = document.createElement('script');
  if (!localFile) script.type = 'module';
  script.src = new URL(localFile ? 'offline-v23.js' : 'boot.js?v=opening-audio-v23', launcher);
  script.onerror = () => {
    opening.state = 'failed'; present(false);
    console.error('互动开场脚本未能载入。');
  };
  document.head.append(script);
})();
