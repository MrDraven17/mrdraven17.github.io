(() => {
  const player = document.querySelector('.knowledge-film video');
  const button = document.querySelector('.knowledge-play');
  if (!player || !button) return;

  button.hidden = false;
  player.addEventListener('playing', () => {
    const focused = document.activeElement === button;
    button.hidden = true;
    if (focused) player.focus({ preventScroll: true });
  }, { once: true });
  button.addEventListener('click', () => {
    player.play().catch(() => player.focus({ preventScroll: true }));
  });
})();
