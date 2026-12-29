// Restore the terminal palette before the first paint, even on a direct visit.
(() => {
  const key = 'offline.sg.theme';
  const root = document.documentElement;
  const share = location.protocol === 'https:' && /(^|\.)offline\.sg$/.test(location.hostname);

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
    // Only the palette crosses origins. Private app storage remains origin-specific.
    if (share) {
      try {
        const match = document.cookie.match(/(?:^|;\s*)offline\.sg\.theme=(black|blue|ubuntu)(?:;|$)/);
        if (match) return apply(match[1]);
      } catch { /* Cookies may be disabled. */ }
    }
    try { apply(localStorage.getItem(key)); }
    catch { apply(root.dataset.theme); }
  }

  restore();
  document.addEventListener('DOMContentLoaded', () => {
    apply(root.dataset.theme);
    document.querySelectorAll('[data-set-theme]').forEach(button => {
      button.addEventListener('click', () => {
        apply(button.dataset.setTheme);
        if (share) {
          try {
            document.cookie = `${key}=${root.dataset.theme}; Domain=offline.sg; Path=/; Max-Age=31536000; SameSite=Lax; Secure`;
          } catch { /* Fall back to this origin. */ }
        }
        try { localStorage.setItem(key, root.dataset.theme); }
        catch { /* The picker still works when storage is disabled. */ }
      });
    });
  });
  if (share) window.addEventListener('focus', restore);
  window.addEventListener('pageshow', event => {
    if (event.persisted) restore();
  });
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) restore();
  });
})();
