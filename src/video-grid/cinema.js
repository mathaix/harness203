import { $ } from '../panel/dom.js';

// Keep the players mounted. The handle takes up its own space so even
// when the toolbar is closed it never covers a provider's controls.
export function cinemaMode(initial, resize) {
  const header = document.querySelector('header');
  const board = document.querySelector('main');
  const toggle = $('cinema');
  const reveal = $('reveal');
  let playing = false;
  let pointerType;
  let timer;
  let footerTimer;
  const idle = 2500;

  function show() {
    header.hidden = false;
    reveal.hidden = true;
    clearTimeout(timer);
    if (!playing || !document.body.classList.contains('cinema')) return;
    timer = setTimeout(function hide() {
      // Chrome can leave :hover after a tap and :focus-visible on a
      // mouse-selected option even after its native menu has closed.
      const hovering = pointerType !== 'touch' && header.matches(':hover');
      const keyboard = !pointerType && header.matches(':has(:focus-visible)');
      if (hovering || keyboard || !$('mixer').hidden || !$('stage').hidden || header.matches(':has(:active, select:is(:open))')) {
        timer = setTimeout(hide, idle);
        return;
      }
      header.hidden = true;
      reveal.hidden = false;
    }, idle);
  }

  function setMode(enabled) {
    document.body.classList.toggle('cinema', enabled);
    toggle.setAttribute('aria-pressed', String(enabled));
    rest(board.querySelector('article:hover'));
    show();
  }
  toggle.onclick = () => {
    setMode(toggle.getAttribute('aria-pressed') !== 'true');
    // Apply the new insets and footer sizes in the same frame.
    resize();
  };
  reveal.onpointerenter = event => {
    if (event.pointerType === 'mouse') show();
  };
  reveal.onclick = event => {
    show();
    if (!event.detail) $('pause').focus();
  };
  header.addEventListener('pointerdown', event => { pointerType = event.pointerType; });
  document.addEventListener('keydown', () => { pointerType = undefined; });
  for (const event of ['pointermove', 'pointerleave', 'pointerup', 'focusout', 'change']) {
    header.addEventListener(event, () => {
      if (!header.hidden) show();
    });
  }
  // Pointer movement inside an embed stays in that frame. On entry,
  // briefly reveal its footer, then let a stationary pointer rest.
  function rest(tile) {
    clearTimeout(footerTimer);
    board.querySelector('.resting')?.classList.remove('resting');
    if (!tile || !playing || !document.body.classList.contains('cinema')) return;
    footerTimer = setTimeout(() => {
      if (tile.matches(':hover:not(:has(footer:hover))')) tile.classList.add('resting');
    }, idle);
  }
  board.addEventListener('pointerover', event => {
    const tile = event.target.closest('article');
    if (!tile || event.target.closest('footer')) return;
    if (!tile.contains(event.relatedTarget) || event.relatedTarget?.closest?.('footer')) rest(tile);
  });
  setMode(initial);
  return active => {
    if (active === playing) return;
    playing = active;
    rest(board.querySelector('article:hover'));
    show();
  };
}
