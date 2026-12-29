// All monetary values, including the policy snapshot, are integer Singapore cents.
export const initialPolicy = { cap: 50000, threshold: 25000, approver: 'Manager' };
const currency = new Intl.NumberFormat('en-SG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const money = cents => `S$${currency.format(cents / 100)}`;
export const total = (quote, quantity) => quote.unit * quantity + quote.shipping;
export const reference = request => `PR-${request.id.slice(0, 8).toUpperCase()}`;

// The handoff deliberately excludes internal names, policy and all previous prices.
export function searchBrief({ id, part, specs, quantity, limit, policy }) {
  return {
    requestId: id,
    task: 'compare_retailer_apps',
    part, specs, quantity,
    destination: 'SG',
    currency: 'SGD',
    maxTotalCents: Math.min(limit, policy.cap),
    instructions: 'Check retailer shopping apps live for this request. Verify specifications and stock for the full quantity. Return up to three matches with seller, app, listing link, time checked, GST-inclusive unit price and delivery fee. Flag any missing costs. Do not add to a cart, order or pay.'
  };
}

// Keep each request ranked at capture time. Ties stay in entry order.
export function addQuote({ quotes, quantity }, offer) {
  const cost = total(offer, quantity);
  const next = quotes.findIndex(other => total(other, quantity) > cost);
  if (next < 0) quotes.push(offer);
  else quotes.splice(next, 0, offer);
}

export function assess(request) {
  const { quotes, quantity, policy, limit, decision } = request;
  if (!quotes.length) return { stage: 'Brief ready', flags: [] };
  const best = quotes[0];
  const cost = total(best, quantity);
  const flags = [];
  if (cost > limit) flags.push(`${money(cost - limit)} over the request budget`);
  if (cost > policy.cap) flags.push(`${money(cost - policy.cap)} over the company limit`);
  if (cost > policy.threshold && !flags.length) flags.push(`Above the ${money(policy.threshold)} review threshold`);
  const needsApproval = !decision && flags.length > 0;
  const stage = decision?.result ?? (needsApproval ? 'Needs approval' : 'Draft recommendation');
  return { stage, best, cost, flags, needsApproval };
}

export function approvalText(request) {
  const { best, cost, flags } = assess(request);
  return [
    `For ${request.policy.approver} · ${reference(request)} · ${request.requester}`,
    `${request.quantity} × ${request.part} — ${request.specs}`,
    `Lowest delivered quote: ${best.seller}, ${money(cost)} incl. GST and delivery.`,
    `Recorded ${best.created}.`,
    best.url,
    ...flags,
    'Please approve or decline this quote. No order has been placed.'
  ].filter(Boolean).join('\n');
}
