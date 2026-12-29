// No tabs, activeTab, scripting, native messaging or storage permission.
// Safari exposes the URL only where the user has granted host access.
(async () => {
  const [tab] = await browser.tabs.query({active: true, currentWindow: true});
  if (!tab?.url) return;
  const url = new URL(tab.url);
  if (url.origin !== 'https://imigresen-online.imi.gov.my' || url.pathname !== '/mdac/main' || url.search !== '?registerMain') return;
  document.getElementById('away').hidden = true;
  document.getElementById('guide').hidden = false;
})();
