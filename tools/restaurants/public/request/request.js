const el = id => document.getElementById(id);
const form = el('request');
const status = el('status');
const endpoint = '/api/request';
const day = 24 * 60 * 60 * 1000;
const date = new Intl.DateTimeFormat('en-SG', {
  timeZone: 'Asia/Singapore', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit'
});

// Keep the private key out of server access logs and referrer URLs.
function headers() {
  return { Authorization: `Bearer ${location.hash.slice(1)}` };
}

function receipt({ received, reply, checkout }) {
  const submitted = Date.parse(received);
  const due = submitted + day;
  form.hidden = true;
  form.reset();
  el('title').textContent = reply ? 'Your reply' : 'Request received';
  el('intro').textContent = `Submitted ${date.format(submitted)} SGT.`;
  el('expiry').textContent = `Expires ${date.format(submitted + 30 * day)} SGT.`;
  el('reply-title').textContent = reply ? 'Offline Model Company' : 'Waiting for a reply';
  el('reply').textContent = reply || (Date.now() < due
    ? `Check this link for our reply by ${date.format(due)} SGT.`
    : 'We missed the 24-hour deadline. Please check back later.');
  if (checkout) {
    el('checkout').href = checkout;
    el('subscription').hidden = false;
  }
  el('link').value = location.href;
  el('follow').hidden = false;
  status.textContent = '';
  el('title').focus();
}

function unavailable(message) {
  el('follow').hidden = true;
  el('title').textContent = message;
  el('intro').textContent = '';
  status.textContent = '';
  const back = document.querySelector('.back');
  back.href = '/request/';
  back.textContent = 'New request →';
}

async function followUp() {
  el('title').textContent = 'Your request';
  el('intro').textContent = 'Checking for a reply…';
  try {
    const response = await fetch(endpoint, { headers: headers() });
    if (response.status === 404) return unavailable('Link invalid or expired');
    if (!response.ok) throw new Error('Lookup failed');
    receipt(await response.json());
  } catch {
    el('intro').textContent = 'Couldn’t load the reply. Refresh to try again.';
  }
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  const send = el('send');
  send.disabled = true;
  status.textContent = 'Sending…';
  try {
    const response = await fetch(endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(new FormData(form)))
    });
    const data = await response.json();
    if (!response.ok) {
      status.textContent = data.error;
      if (data.field) form.elements.namedItem(data.field).focus();
      return;
    }
    history.replaceState(null, '', '#' + data.id);
    receipt(data);
  } catch {
    status.textContent = 'Couldn’t confirm receipt. Check your connection.';
  } finally {
    send.disabled = false;
  }
});

el('copy-link').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(el('link').value);
    status.textContent = 'Private link copied.';
  } catch {
    el('link').select();
    status.textContent = 'Copy the selected link.';
  }
});

el('remove').addEventListener('click', async () => {
  if (!confirm('Permanently delete this request and its reply?')) return;
  try {
    const response = await fetch(endpoint, { method: 'DELETE', headers: headers() });
    if (!response.ok) throw new Error('Deletion failed');
    history.replaceState(null, '', location.pathname);
    unavailable('Request deleted');
  } catch {
    status.textContent = 'Couldn’t delete the request. Please try again.';
  }
});

window.addEventListener('hashchange', () => location.reload());
if (location.hash) followUp();
else form.hidden = false;
