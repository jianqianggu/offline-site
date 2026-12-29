import { localPath, onLanguageChange, setText, tr } from '../language.js';

const el = id => document.getElementById(id);
const form = el('request');
const status = el('status');
const endpoint = '/api/request';
const day = 24 * 60 * 60 * 1000;
const options = { timeZone: 'Asia/Singapore', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' };
const date = new Intl.DateTimeFormat('en-SG', options);
const zhDate = new Intl.DateTimeFormat('zh-SG', options);

// Keep the private key out of server access logs and referrer URLs.
function headers() {
  return { Authorization: `Bearer ${location.hash.slice(1)}` };
}

function receipt({ received, reply, checkout }) {
  const submitted = Date.parse(received);
  const due = submitted + day;
  form.hidden = true;
  form.reset();
  setText(el('intro'), `Submitted ${date.format(submitted)} SGT.`, `你在新加坡时间 ${zhDate.format(submitted)} 发来查询。`);
  const expires = submitted + 30 * day;
  setText(el('expiry'), `Expires ${date.format(expires)} SGT.`, `链接到新加坡时间 ${zhDate.format(expires)} 就过期了。`);
  if (reply) {
    setText(el('title'), 'Your price check', '帮你查好了');
    setText(el('reply-title'), 'Our reply', '我们的回复');
    el('reply').textContent = reply;
  } else {
    setText(el('title'), 'Request received', '收到了！');
    setText(el('reply-title'), 'Save your private link', '记得把链接存好');
    if (Date.now() < due) {
      setText(el('reply'), `Check this link for our reply by ${date.format(due)} SGT.`,
        `我们会在新加坡时间 ${zhDate.format(due)} 前回你，到时打开这个链接看看。`);
    } else {
      setText(el('reply'), 'We missed the 24-hour deadline. Please check back later.', '抱歉，超过 24 小时还没回你。过一会儿再来看看。');
    }
  }
  if (checkout) {
    el('checkout').href = checkout;
    el('subscription').hidden = false;
  }
  el('link').value = location.href;
  el('follow').hidden = false;
  setText(status, '', '');
  el('title').focus();
}

function unavailable(message, zh) {
  el('follow').hidden = true;
  setText(el('title'), message, zh);
  setText(el('intro'), '', '');
  setText(status, '', '');
  const back = document.querySelector('.back');
  back.href = localPath('/request/');
  setText(back, 'Check another dish →', '再查一道菜 →');
}

async function followUp() {
  setText(el('title'), 'Your request', '你问的价钱');
  setText(el('intro'), 'Checking for a reply…', '看看有回复了没…');
  try {
    const response = await fetch(endpoint, { headers: headers() });
    if (response.status === 404) return unavailable('Link invalid or expired', '链接不对，或已经过期了');
    if (!response.ok) throw new Error('Lookup failed');
    receipt(await response.json());
  } catch {
    setText(el('intro'), 'Couldn’t load the reply. Refresh to try again.', '暂时看不到回复，刷新一下再试。');
  }
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  const send = el('send');
  send.disabled = true;
  setText(status, 'Sending…', '正在发给我们…');
  try {
    const response = await fetch(endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(new FormData(form)))
    });
    const data = await response.json();
    if (!response.ok) {
      setText(status, data.error, data.errorZh);
      if (data.field) form.elements.namedItem(data.field).focus();
      return;
    }
    history.replaceState(null, '', '#' + data.id);
    receipt(data);
  } catch {
    setText(status, 'Couldn’t confirm receipt. Check your connection.', '还不确定有没有发出去，看看网络有没有断。');
  } finally {
    send.disabled = false;
  }
});

el('copy-link').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(el('link').value);
    setText(status, 'Private link copied.', '链接复制好了。');
  } catch {
    el('link').select();
    setText(status, 'Copy the selected link.', '请复制选好的链接。');
  }
});

el('remove').addEventListener('click', async () => {
  if (!confirm(tr('Permanently delete this request and its reply?', '要删掉这次查询和回复吗？删了就找不回来了。'))) return;
  try {
    const response = await fetch(endpoint, { method: 'DELETE', headers: headers() });
    if (!response.ok) throw new Error('Deletion failed');
    history.replaceState(null, '', localPath(location.pathname));
    unavailable('Request deleted', '删好了');
  } catch {
    setText(status, 'Couldn’t delete the request. Please try again.', '没删掉，再试一次吧。');
  }
});

onLanguageChange(() => {
  if (!el('follow').hidden) el('link').value = location.href;
});
window.addEventListener('hashchange', () => location.reload());
form.classList.remove('pending');
if (location.hash) followUp();
else form.hidden = false;
