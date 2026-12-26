// Restore the terminal palette before the first paint, even on a direct visit.
(() => {
  const key = 'offline.sg.theme';
  const root = document.documentElement;

  function apply(value) {
    const theme = value === 'blue' || value === 'ubuntu' ? value : 'black';
    root.dataset.theme = theme;
    document.querySelectorAll('[data-set-theme]').forEach(button => {
      const selected = button.dataset.setTheme === theme;
      button.classList.toggle('active', selected);
      button.setAttribute('aria-pressed', String(selected));
    });
  }

  function restore() {
    try { apply(localStorage.getItem(key)); }
    catch { apply(root.dataset.theme); }
  }

  restore();
  document.addEventListener('DOMContentLoaded', () => {
    apply(root.dataset.theme);
    document.querySelectorAll('[data-set-theme]').forEach(button => {
      button.addEventListener('click', () => {
        apply(button.dataset.setTheme);
        try { localStorage.setItem(key, root.dataset.theme); }
        catch { /* The picker still works when storage is disabled. */ }
      });
    });
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) restore();
  });
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) restore();
  });
})();
