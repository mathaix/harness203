// Local section navigation only. Opening the policy must work offline.
const small = matchMedia('(max-width: 990px)');
const header = document.querySelector('.header');
const menu = document.createElement('button');
const nav = header.querySelector('nav');
nav.id = 'main-nav';
menu.className = 'menu-button';
menu.type = 'button';
menu.textContent = 'Menu';
menu.setAttribute('aria-controls', nav.id);
// Keep the disclosed links immediately after their trigger in the tab order.
nav.before(menu);
function setMenu(open) {
  menu.setAttribute('aria-expanded', open);
  header.classList.toggle('expanded', open);
}
setMenu(false);
menu.addEventListener('click', () => setMenu(!header.classList.contains('expanded')));
document.addEventListener('click', event => {
  if (event.target !== menu) setMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && header.classList.contains('expanded')) {
    setMenu(false);
    menu.focus();
  }
});
header.addEventListener('focusout', event => {
  if (event.relatedTarget !== menu && !nav.contains(event.relatedTarget)) setMenu(false);
});
small.addEventListener('change', () => setMenu(false));

const contents = document.querySelector('.contents');
if (contents) {
  const links = [...contents.querySelectorAll('a')];
  const headings = links.map(a => document.getElementById(a.hash.slice(1)));
  const expand = () => { contents.open = !small.matches; };
  expand();
  small.addEventListener('change', expand);
  contents.addEventListener('click', event => {
    if (small.matches && event.target.closest('a')) contents.open = false;
  });
  let current;
  function highlight() {
    // A short last section may run out of scroll room before it reaches the top.
    const end = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
    const index = headings.findLastIndex(h => h.getBoundingClientRect().top <= 110 ||
      (end && location.hash === '#' + h.id && h.getBoundingClientRect().top < window.innerHeight));
    const active = links[Math.max(0, index)];
    if (active === current) return;
    current?.removeAttribute('aria-current');
    active.setAttribute('aria-current', 'location');
    current = active;
    if (!small.matches && contents.open) {
      const delta = active.getBoundingClientRect().top - contents.getBoundingClientRect().top;
      if (delta < 0 || delta > contents.clientHeight - 35) contents.scrollTop += delta - contents.clientHeight / 2;
    }
  }
  window.addEventListener('scroll', highlight, {passive: true});
  window.addEventListener('resize', highlight);
  window.addEventListener('hashchange', highlight);
  highlight();
}
