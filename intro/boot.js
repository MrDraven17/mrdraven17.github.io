import { presentOpening, sceneState } from './opening.js';
const preference = matchMedia('(prefers-reduced-motion: reduce)');
let director;

function sync() {
  const enabled = !preference.matches && window.PortfolioMotion?.enabled !== false;
  // Once the scene is ready the director presents it. Until then the loading sheet
  // stands in; the original still opening is only for motion off or a failed scene.
  if (!enabled || sceneState() === 'failed') presentOpening(false);
  else if (sceneState() !== 'ready') presentOpening('loading');
  if (enabled && !director) {
    director = import('./director.js?v=opening-audio-v23').catch(error => {
      presentOpening(false);
      director = undefined;
      console.error('互动开场未能载入。', error);
    });
  }
}

preference.addEventListener('change', sync);
document.addEventListener('portfolio:motion', sync);
sync();
