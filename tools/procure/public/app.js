import { initialPolicy, money, total, reference, searchBrief, addQuote, assess, requestText, approvalText } from './purchasing.js';

const byId = id => document.getElementById(id);
const intake = byId('intake');
const settings = byId('settings');
const quote = byId('quote');
const review = byId('review-form');
const cents = field => Math.round(field.valueAsNumber * 100);
const now = () => new Date().toISOString();
const date = new Intl.DateTimeFormat('en-SG', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Singapore' });
const when = iso => `${date.format(new Date(iso))} SGT`;
const storageKey = 'procure.workspace.v1';
let workspace = { policy: initialPolicy, requests: [] };
let current;

function element(tag, text, className) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

function notify(text) {
  byId('notice').textContent = text;
}

function storageWarning() {
  byId('storage-warning').hidden = false;
  byId('storage-warning').textContent = 'Can’t save here. Download your records before closing this tab.';
  byId('storage-status').textContent = 'Unsaved · SGD';
}

try {
  const saved = localStorage.getItem(storageKey);
  if (saved) workspace = JSON.parse(saved);
} catch (error) {
  if (!(error instanceof DOMException || error instanceof SyntaxError)) throw error;
  storageWarning();
}

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(workspace));
    byId('storage-warning').hidden = true;
    byId('storage-status').textContent = 'Local preview · SGD';
  } catch (error) {
    if (!(error instanceof DOMException)) throw error;
    storageWarning();
  }
}

window.addEventListener('storage', event => {
  if (event.key !== storageKey && event.key !== null) return;
  if (!byId('storage-warning').hidden) return;
  workspace = event.newValue ? JSON.parse(event.newValue) : { policy: initialPolicy, requests: [] };
  render();
  notify('Updated in another tab. Check the latest details.');
});

function budgetPreview() {
  const { cap, threshold, approver } = workspace.policy;
  const { quantity, limit } = intake.elements;
  const entered = limit.validity.valid && quantity.validity.valid;
  const spend = entered ? Math.min(cents(limit), cap) : cap;
  const each = entered ? Math.floor(spend / quantity.valueAsNumber) : cap;
  byId('budget-label').textContent = entered ? 'Budget per item' : 'Company spending limit';
  byId('budget').textContent = money(each);
  const terms = [`Approval over ${money(threshold)}: ${approver}`];
  if (entered) terms.unshift(`${money(spend)} total, including GST and delivery.`);
  if (entered && cents(limit) > cap) terms.unshift(`Company limit: ${money(cap)}.`);
  byId('breakdown-text').textContent = terms.join(' ');
}

function renderList(approvals, pending) {
  byId('list-heading').textContent = approvals ? 'Approvals' : 'Purchase requests';
  const rows = byId('rows');
  rows.replaceChildren();
  byId('export').hidden = approvals || !workspace.requests.length;
  byId('list-info').textContent = approvals
    ? 'Share the request yourself, then save the reply here.'
    : 'Saved in this browser only. Downloads show amounts in cents.';
  const records = approvals ? pending : workspace.requests;
  if (!records.length) {
    rows.append(element('p', approvals ? 'No requests need approval.' : 'No requests saved on this device.', 'row'));
  }
  for (const request of records) {
    const { stage, cost, needsApproval } = assess(request);
    const row = element('a', '', 'row');
    row.href = `#request/${request.id}`;
    const label = approvals ? `Review · ${request.policy.approver}` : stage;
    row.append(element('span', request.part, 't-link'),
      element('span', cost ? money(cost) : `${money(request.limit)} limit`),
      element('strong', label, needsApproval ? 'p-warn' : 'p-sub'),
      element('small', `${reference(request)} · ${request.requester} · ${when(request.created)}`));
    rows.append(row);
  }
}

function quoteRow(offer, index) {
  const row = element('div', '', 'quote');
  const line = element('div', '', 'quote-line');
  line.append(element('strong', `${index + 1}. ${offer.seller}`), element('span', money(total(offer, current.quantity)), 'p-ok'));
  row.append(line, element('p', `${current.quantity} × ${money(offer.unit)} + ${money(offer.shipping)} delivery`, 'p-dim'));
  const meta = element('div', '', 'quote-line fine');
  meta.append(element('span', when(offer.created)));
  if (offer.url) {
    const link = element('a', 'View item ↗', 't-link');
    link.href = offer.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    meta.append(link);
  }
  if (!current.decision) {
    const remove = element('button', 'Remove', 't-link');
    remove.type = 'button';
    remove.setAttribute('aria-label', `Remove price from ${offer.seller}`);
    remove.addEventListener('click', () => {
      current.quotes.splice(current.quotes.indexOf(offer), 1);
      save();
      render();
    });
    meta.append(remove);
  }
  row.append(meta);
  return row;
}

function renderRecord() {
  const { part, specs, quantity, requester, limit, policy, decision, quotes } = current;
  byId('record-id').textContent = reference(current);
  byId('part').textContent = part;
  byId('specs').hidden = !specs;
  byId('specs').textContent = specs;
  byId('saved-date').textContent = `Created ${when(current.created)}`;
  const summary = byId('summary');
  summary.replaceChildren();
  for (const [name, value] of [
    ['Requested by', requester], ['Quantity', quantity], ['Total budget', money(limit)],
    ['Company limit', money(policy.cap)], ['Approval', `${policy.approver} for totals over ${money(policy.threshold)}`]
  ]) summary.append(element('dt', name), element('dd', value));

  const { stage, best, cost, flags, needsApproval } = assess(current);
  byId('stage').textContent = stage;
  byId('stage').className = needsApproval ? 'p-warn' : 'p-sub';
  byId('estimate').hidden = !best;
  byId('quote-count').textContent = quotes.length ? `(${quotes.length})` : '';
  byId('quote-info').textContent = best
    ? 'Lowest total first, including GST and delivery.'
    : 'No prices yet. Each request starts fresh.';
  byId('shortlist').replaceChildren();
  byId('remaining').replaceChildren();
  byId('others').hidden = quotes.length <= 3;
  byId('others').open = false;
  byId('copy-review').hidden = !needsApproval;
  byId('exceptions').hidden = !flags.length;
  byId('exceptions').textContent = flags.join('\n');
  byId('decision').hidden = !decision;
  byId('quote-editor').hidden = Boolean(decision);
  byId('quote-editor').open = !best;
  byId('decision-editor').hidden = !best || Boolean(decision);
  byId('decision-editor').open = false;
  quote.reset();
  review.reset();
  if (!best) {
    byId('advice').textContent = 'Check a shopping app and enter the price below.';
    return;
  }
  quotes.forEach((offer, index) => byId(index < 3 ? 'shortlist' : 'remaining').append(quoteRow(offer, index)));
  byId('estimate').textContent = money(cost);
  const compare = quotes.length > 1 ? total(quotes[1], quantity) - cost : null;
  const comparison = compare === null ? 'Only price so far.' : compare === 0 ? 'Tied for lowest total.' : `${money(compare)} less than the next price.`;
  const route = needsApproval ? ` Approval by: ${policy.approver}` : '';
  byId('advice').textContent = `${best.seller} · ${comparison}${route}`;
  if (decision) byId('decision').textContent = `${decision.result} by ${decision.reviewer} · ${when(decision.created)}\n${decision.notes}`;
}

function render() {
  notify('');
  copyFeedback.remove();
  const route = location.hash.slice(1) || 'new';
  current = route.startsWith('request/') ? workspace.requests.find(item => item.id === route.slice(8)) : null;
  const page = current ? 'record' : route === 'policy' || route === 'new' ? route : 'list';
  const pending = workspace.requests.filter(item => assess(item).needsApproval);
  byId('request-count').textContent = workspace.requests.length;
  byId('approval-count').textContent = pending.length;
  for (const id of ['new', 'list', 'record', 'policy']) byId(id).hidden = id !== page;
  const tab = page === 'record' ? 'requests' : route;
  for (const link of document.querySelectorAll('nav a')) {
    if (link.hash === `#${tab}`) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (page === 'new') budgetPreview();
  if (page === 'list') renderList(route === 'approvals', pending);
  if (page === 'record') renderRecord();
  if (page === 'policy') {
    const { cap, threshold, approver } = workspace.policy;
    settings.elements.cap.value = (cap / 100).toFixed(2);
    settings.elements.threshold.value = (threshold / 100).toFixed(2);
    settings.elements.approver.value = approver;
  }
}

function invalid(field, message) {
  field.setCustomValidity(message);
  field.reportValidity();
}

for (const form of document.forms) {
  const clearErrors = () => {
    for (const field of form.elements) field.setCustomValidity('');
  };
  form.addEventListener('input', clearErrors);
  form.addEventListener('reset', clearErrors);
  form.addEventListener('submit', event => {
    event.preventDefault();
    for (const field of form.elements) {
      if (field.required && !field.value.trim()) {
        invalid(field, 'Enter a value, not just spaces.');
        event.stopImmediatePropagation();
        break;
      }
    }
  });
}

for (const example of intake.querySelectorAll('.examples button')) {
  example.addEventListener('click', () => {
    const field = intake.elements.part;
    field.value = example.textContent;
    field.setCustomValidity('');
    field.focus();
  });
}
intake.elements.limit.addEventListener('input', budgetPreview);
intake.elements.quantity.addEventListener('input', budgetPreview);
intake.addEventListener('reset', () => {
  byId('extra').open = false;
  queueMicrotask(budgetPreview);
});
intake.addEventListener('submit', () => {
  const { part, specs, requester, quantity, limit } = intake.elements;
  const request = {
    id: crypto.randomUUID(), created: now(), requester: requester.value.trim(), part: part.value.trim(),
    specs: specs.value.trim(), quantity: quantity.valueAsNumber, limit: cents(limit),
    policy: workspace.policy, quotes: []
  };
  workspace.requests.unshift(request);
  save();
  intake.reset();
  location.hash = `request/${request.id}`;
});

settings.addEventListener('submit', () => {
  const { cap, threshold, approver } = settings.elements;
  if (cents(threshold) > cents(cap)) return invalid(threshold, 'Enter the company limit or less.');
  workspace.policy = { cap: cents(cap), threshold: cents(threshold), approver: approver.value.trim() };
  save();
  if (byId('storage-warning').hidden) notify('Limits saved for new requests.');
});

quote.addEventListener('submit', () => {
  const { seller, unit, shipping, url } = quote.elements;
  if (url.value && new URL(url.value).protocol !== 'https:') return invalid(url, 'Use a link starting with https://');
  addQuote(current, { seller: seller.value.trim(), unit: cents(unit), shipping: cents(shipping), url: url.value.trim(), created: now() });
  save();
  render();
  byId('stage').scrollIntoView({ block: 'nearest' });
});

review.addEventListener('submit', event => {
  const { reviewer, notes } = review.elements;
  const { needsApproval } = assess(current);
  if (needsApproval && reviewer.value.trim().toLowerCase() === current.requester.toLowerCase()) {
    return invalid(reviewer, 'Someone else needs to review this request.');
  }
  current.decision = { result: event.submitter.value, reviewer: reviewer.value.trim(), notes: notes.value.trim(), created: now() };
  save();
  render();
  byId('stage').scrollIntoView({ block: 'nearest' });
});

byId('repeat').addEventListener('click', () => {
  intake.reset();
  for (const field of ['part', 'specs', 'quantity', 'requester']) intake.elements[field].value = current[field];
  byId('extra').open = Boolean(current.specs);
  intake.elements.limit.value = (current.limit / 100).toFixed(2);
  location.hash = 'new';
});
byId('delete').addEventListener('click', () => {
  if (!confirm(`Delete ${reference(current)}, including prices and decisions?`)) return;
  workspace.requests.splice(workspace.requests.indexOf(current), 1);
  save();
  location.hash = 'requests';
});

const copyFeedback = element('output', ' Copied', 'p-ok');
let copyTimer;
async function copy(button, text) {
  const request = current;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    prompt('Select and copy this text:', text);
    return;
  }
  if (current !== request) return;
  clearTimeout(copyTimer);
  button.after(copyFeedback);
  copyTimer = setTimeout(() => copyFeedback.remove(), 1800);
}
byId('copy-request').addEventListener('click', event => copy(event.currentTarget, requestText(current)));
byId('copy-brief').addEventListener('click', event => copy(event.currentTarget, JSON.stringify(searchBrief(current), null, 2)));
byId('copy-review').addEventListener('click', event => copy(event.currentTarget, approvalText(current)));
byId('export').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(workspace, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `procurement-${now().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
window.addEventListener('hashchange', () => {
  render();
  window.scrollTo(0, 0);
});
render();
