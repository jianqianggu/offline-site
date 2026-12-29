import { localPath, setText } from '../language.js';

const el = id => document.getElementById(id);
const form = el('review');
const status = el('status');
const authorization = 'Bearer ' + location.hash.slice(1);
const url = '/api/review';
const unavailable = () => setText(status, 'Request deleted, expired or unavailable.', '找不到这次查询，可能删掉了或过期了。');
const published = () => setText(status, 'Reply published.', '回复发好了。');

async function load() {
  setText(status, 'Opening request…', '正在打开…');
  try {
    const response = await fetch(url, { headers: { authorization } });
    if (response.status === 404) return unavailable();
    if (!response.ok) throw new Error('Lookup failed');
    const request = await response.json();
    for (const key of ['restaurant', 'tracking', 'contact']) el(key).textContent = request[key];
    const due = new Date(Date.parse(request.received) + 86400000);
    const options = { timeZone: 'Asia/Singapore', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' };
    setText(el('deadline'), `Reply by ${due.toLocaleString('en-SG', options)} SGT`,
      `记得在新加坡时间 ${due.toLocaleString('zh-SG', options)} 前回复。`);
    el('customer').href = localPath('/request/#' + request.id);
    form.elements.reply.value = request.reply || '';
    form.elements.checkout.value = request.checkout || '';
    el('details').hidden = false;
    form.hidden = false;
    if (request.reply) published();
    else setText(status, '', '');
  } catch {
    setText(status, 'Couldn’t load the request. Refresh to try again.', '暂时打不开，刷新一下再试。');
  }
}

form.addEventListener('input', () => setText(status, '', ''));
form.addEventListener('submit', async event => {
  event.preventDefault();
  const body = JSON.stringify(Object.fromEntries(new FormData(form)));
  const save = el('send');
  save.disabled = true;
  setText(status, 'Publishing…', '正在发回复…');
  try {
    const response = await fetch(url, {
      method: 'PUT', headers: { authorization, 'Content-Type': 'application/json' }, body
    });
    if (response.status === 404) return unavailable();
    if (!response.ok) {
      const data = await response.json();
      setText(status, data.error, data.errorZh);
    } else if (body === JSON.stringify(Object.fromEntries(new FormData(form)))) published();
    else setText(status, 'Earlier draft published. Save your latest changes.', '发出去的是上一版，改好的还要再发一次。');
  } catch {
    setText(status, 'Couldn’t confirm publication. Check the customer page.', '不确定有没有发出去，打开店主的链接看看。');
  } finally {
    save.disabled = false;
  }
});

window.addEventListener('hashchange', () => location.reload());
if (location.hash) load();
