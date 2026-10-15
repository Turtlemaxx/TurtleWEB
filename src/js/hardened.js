// HardenedLUAU section: a 7-layer meter that fills as the pinned section scrolls,
// while the glass shell in the WebGL stage snaps together one layer at a time.
export const LAYERS = 7;

export function initHardened(app) {
  const segsEl = document.getElementById('segs');
  const label = document.getElementById('layerLabel');
  const count = document.getElementById('layerCount');

  segsEl.innerHTML = '<i></i>'.repeat(LAYERS);
  const segs = [...segsEl.children];
  let cur = -1;

  function paint(i) {
    label.textContent = i === 0 ? 'Unprotected' : i === LAYERS ? 'Hardened' : `Layer ${i}`;
    count.textContent = `${i} / ${LAYERS}`;
    segs.forEach((s, k) => {
      s.classList.toggle('done', k < i - 1);
      s.classList.toggle('on', k === i - 1);
    });
  }
  paint(0);
  cur = 0;

  return {
    setStage(i) {
      if (i === cur) return;
      const up = i > cur;
      cur = i;
      paint(i);
      if (up) app.sound?.note(i * 2 + 2, false);
      app.sound?.tick(0.8);
    },
  };
}
