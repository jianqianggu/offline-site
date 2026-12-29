const toggle = document.getElementById('language');
const preference = 'restaurants.language';
const requested = new URLSearchParams(location.search).get('lang');
let locale;
try {
  if (requested === 'zh' || requested === 'en') localStorage.setItem(preference, requested);
  else locale = localStorage.getItem(preference);
} catch { /* Private browsing. */ }
let chinese = (requested || locale) === 'zh';

export const tr = (english, mandarin) => chinese ? mandarin : english;

// Only interface strings are translated. Never replace form values or customer text.
export function setText(node, english, mandarin) {
  node.dataset.en = english;
  node.dataset.zh = mandarin;
  node.textContent = tr(english, mandarin);
}

export function localPath(path) {
  const url = new URL(path, location.origin);
  if (chinese) url.searchParams.set('lang', 'zh');
  else url.searchParams.delete('lang');
  return url.pathname + url.search + url.hash;
}

function render() {
  document.documentElement.lang = tr('en-SG', 'zh-SG');
  toggle.textContent = tr('中文', 'English');
  toggle.lang = tr('zh-SG', 'en-SG');
  for (const node of document.querySelectorAll('[data-zh]')) {
    const attribute = node.hasAttribute('placeholder') ? 'placeholder' :
      node.hasAttribute('aria-label') ? 'aria-label' : node.tagName === 'META' ? 'content' : null;
    if (node.dataset.en === undefined) node.dataset.en = attribute ? node.getAttribute(attribute) : node.textContent;
    const value = tr(node.dataset.en, node.dataset.zh);
    if (attribute) node.setAttribute(attribute, value);
    else node.textContent = value;
  }
  for (const link of document.querySelectorAll('a[href^="/"]')) link.setAttribute('href', localPath(link.href));
}

toggle.addEventListener('click', () => {
  chinese = !chinese;
  try { localStorage.setItem(preference, tr('en', 'zh')); } catch { /* The URL still records the choice. */ }
  history.replaceState(history.state, '', localPath(location.href));
  render();
});

export function onLanguageChange(renderPage) {
  toggle.addEventListener('click', renderPage);
}

for (const input of document.querySelectorAll('form input, form textarea')) {
  const clearError = () => input.setCustomValidity('');
  input.addEventListener('invalid', () => {
    if (!chinese) return;
    if (input.validity.valueMissing) input.setCustomValidity('这里还没填。');
    if (input.validity.typeMismatch) input.setCustomValidity('请填完整的链接。');
  });
  input.addEventListener('input', clearError);
  onLanguageChange(clearError);
}

if (chinese) render();
