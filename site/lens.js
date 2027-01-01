'use strict';
// Mounted inside the product so route changes also remove the modal.
function mountLens(p) {
  const trigger = $('zoom');
  const frame = document.createElement('div');
  frame.className = 'lens-photo';
  trigger.before(frame);
  frame.append(trigger);
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.insertAdjacentHTML('beforeend', '<span aria-hidden="true">＋ &nbsp; Inspect photo</span>');
  frame.insertAdjacentHTML('beforeend', `
    <dialog id="lens-viewer" aria-labelledby="lens-name">
      <div class="lens-head"><h2 id="lens-name"></h2>
        <button type="button" id="lens-close" autofocus>Close ×</button></div>
      <div id="lens-stage" tabindex="0" role="region" aria-label="Photo. Swipe or use arrow keys to pan.">
        <img draggable="false" alt="">
      </div>
      <div class="lens-bar">
        <button type="button" id="lens-out" aria-label="Zoom out">−</button>
        <output id="lens-level">100%</output>
        <button type="button" id="lens-in" aria-label="Zoom in">＋</button>
        <button type="button" id="lens-fit">Fit</button>
      </div>
    </dialog>`);
  const viewer = $('lens-viewer'), stage = $('lens-stage');
  const photo = stage.querySelector('img');
  $('lens-name').textContent = p.name;
  photo.alt = p.name + ' · Sample image';
  photo.src = p.img;
  let scale = 1;
  function resize(next) {
    if (!viewer.isConnected || !viewer.open || !photo.naturalWidth || !stage.clientWidth) return;
    const x = (stage.scrollLeft + stage.clientWidth / 2) / stage.scrollWidth;
    const y = (stage.scrollTop + stage.clientHeight / 2) / stage.scrollHeight;
    scale = Math.max(1, Math.min(3, next));
    const fit = Math.min(stage.clientWidth / photo.naturalWidth, stage.clientHeight / photo.naturalHeight);
    photo.style.width = photo.naturalWidth * fit * scale + 'px';
    photo.style.height = photo.naturalHeight * fit * scale + 'px';
    stage.scrollLeft = stage.scrollWidth * x - stage.clientWidth / 2;
    stage.scrollTop = stage.scrollHeight * y - stage.clientHeight / 2;
    $('lens-level').textContent = (scale * 100) + '%';
    $('lens-in').disabled = scale === 3;
    $('lens-out').disabled = scale === 1;
    photo.style.cursor = scale === 1 ? 'zoom-in' : 'zoom-out';
  }
  const observer = new ResizeObserver(() => resize(scale));
  photo.onload = () => resize(scale);
  photo.onclick = () => resize(scale === 1 ? 2 : 1);
  trigger.onclick = () => {
    trigger.setAttribute('aria-pressed', 'true');
    viewer.showModal();
    scale = 1;
    resize(scale);
    observer.observe(stage);
  };
  $('lens-close').onclick = () => viewer.close();
  viewer.onclose = () => {
    observer.disconnect();
    trigger.setAttribute('aria-pressed', 'false');
    if (trigger.isConnected) trigger.focus({preventScroll:true});
  };
  $('lens-in').onclick = () => resize(scale + .5);
  $('lens-out').onclick = () => resize(scale - .5);
  $('lens-fit').onclick = () => resize(1);

  // Custom seller drafts only exist locally. Never copy a draft or URL parameters.
  if (p.id >= 7 + baseCount) return;
  frame.insertAdjacentHTML('beforeend', `
    <div class="lens-share"><span>Campaign image</span>
      <button type="button" id="lens-copy">Copy product link ↗</button></div>
    <div role="status" class="lens-status"></div>`);
  const status = frame.querySelector('.lens-status');
  const url = new URL('?page=' + productPath(p), location.href).href;
  $('lens-copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(url);
      status.textContent = 'Link copied';
    } catch {
      status.textContent = 'Copy this link manually';
      const field = document.createElement('input');
      field.readOnly = true;
      field.setAttribute('aria-label', 'Product link');
      field.value = url;
      status.append(field);
      field.select();
    }
  };
}
