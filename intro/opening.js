// The first screen is owned by the classic launcher (start.js), which is on the page
// before this module arrives. These are the scene's handles on it.
const opening = window.FogOpening;
opening.mark('script');

/** true: the valley. 'loading': the loading sheet. false: the original still opening. */
export function presentOpening(mode) { opening.present(mode); }
/** A step of the wait has finished: 'engine', 'actor', 'cat', 'world' or 'frame'. */
export function loaded(step) { opening.mark(step); }
/** 'pending' until the scene can paint, then 'ready'; 'failed' when it never will. */
export function sceneState() { return opening.state; }
export function setSceneState(state) { opening.state = state; }
