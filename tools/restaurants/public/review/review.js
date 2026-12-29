const el = id => document.getElementById(id);
const form = el('review');
const status = el('status');
const authorization = 'Bearer ' + location.hash.slice(1);
const url = '/api/review';
const unavailable = 'Request deleted, expired or unavailable.';

async function load() {
  status.textContent = 'Opening request…';
  try {
    const response = await fetch(url, { headers: { authorization } });
    if (response.status === 404) {
      status.textContent = unavailable;
      return;
    }
    if (!response.ok) throw new Error('Lookup failed');
    const request = await response.json();
    for (const key of ['restaurant', 'tracking', 'contact']) el(key).textContent = request[key];
    const due = new Date(Date.parse(request.received) + 86400000);
    el('deadline').textContent = 'Reply by ' + due.toLocaleString('en-SG', {
      timeZone: 'Asia/Singapore', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit'
    }) + ' SGT';
    el('customer').href = '/request/#' + request.id;
    form.elements.reply.value = request.reply || '';
    form.elements.checkout.value = request.checkout || '';
    el('details').hidden = false;
    form.hidden = false;
    status.textContent = request.reply ? 'Reply published.' : '';
  } catch {
    status.textContent = 'Couldn’t load the request. Refresh to try again.';
  }
}

form.addEventListener('input', () => { status.textContent = ''; });
form.addEventListener('submit', async event => {
  event.preventDefault();
  const body = JSON.stringify(Object.fromEntries(new FormData(form)));
  const save = el('send');
  save.disabled = true;
  status.textContent = 'Publishing…';
  try {
    const response = await fetch(url, {
      method: 'PUT', headers: { authorization, 'Content-Type': 'application/json' }, body
    });
    if (response.status === 404) status.textContent = unavailable;
    else if (!response.ok) status.textContent = (await response.json()).error;
    else status.textContent = body === JSON.stringify(Object.fromEntries(new FormData(form)))
      ? 'Reply published.' : 'Earlier draft published. Save your latest changes.';
  } catch {
    status.textContent = 'Couldn’t confirm publication. Check the customer page.';
  } finally {
    save.disabled = false;
  }
});

window.addEventListener('hashchange', () => location.reload());
if (location.hash) load();
