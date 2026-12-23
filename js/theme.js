/* mode gelap/terang — dimuat di <head> agar tidak berkedip */
(() => {
  const root = document.documentElement; let saved = null;
  try { saved = localStorage.getItem('dsi-theme'); } catch (e) {}
  const set = t => {
    root.dataset.theme = t;
    const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = t === 'light' ? '#F3F6FB' : '#0B1428';
    const b = document.getElementById('theme'); if (b) b.textContent = t === 'light' ? '☾ Mode gelap' : '☀ Mode terang';
  };
  set(saved || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'));
  document.addEventListener('DOMContentLoaded', () => {
    set(root.dataset.theme);
    document.getElementById('theme').onclick = () => {
      const t = root.dataset.theme === 'light' ? 'dark' : 'light';
      if (document.startViewTransition && !matchMedia('(prefers-reduced-motion:reduce)').matches) {
        const r = document.getElementById('theme').getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        document.startViewTransition(() => set(t)).ready.then(() => root.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(150vmax at ${x}px ${y}px)`] }, { duration: 550, easing: 'ease-in-out', pseudoElement: '::view-transition-new(root)' }));
      } else set(t);
      try { localStorage.setItem('dsi-theme', t); } catch (e) {}
      document.dispatchEvent(new Event('dsi:theme'));
    };
  });
})();
