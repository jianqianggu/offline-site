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
    maxTotalCents: Math.min(limit ?? policy.cap, policy.cap),
    instructions: 'Check shopping apps live for this request. Use the items and quantities as written. The quantity field multiplies the entire list. Ask if anything is unclear. Check stock and return up to three options for the complete request, with seller, app, link, time checked, GST-inclusive subtotal and delivery fee. Flag missing costs. Do not add to a cart, order or pay.'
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
  if (!quotes.length) return { stage: 'Ready to compare', flags: [] };
  const best = quotes[0];
  const cost = total(best, quantity);
  const flags = [];
  if (limit !== null && cost > limit) flags.push(`${money(cost - limit)} over budget`);
  if (cost > policy.cap) flags.push(`${money(cost - policy.cap)} over the company limit`);
  if (!decision && cost > policy.threshold && !flags.length) flags.push(`Approval needed over ${money(policy.threshold)}`);
  const needsApproval = !decision && flags.length > 0;
  const stage = decision?.result ?? (needsApproval ? 'Needs approval' : 'Suggested choice');
  return { stage, best, cost, flags, needsApproval };
}

export function itemList({ part, specs, quantity }) {
  const items = quantity === 1 ? part : `${quantity} × ${part}`;
  return specs ? `${items}\n${specs}` : items;
}

export function requestText(request) {
  const items = itemList(request);
  return request.limit === null ? items : `${items}\nBudget: ${money(request.limit)} including GST and delivery.`;
}

export function approvalText(request) {
  const { best, cost, flags } = assess(request);
  return [
    [`For ${request.policy.approver}`, reference(request), request.requester].filter(Boolean).join(' · '),
    requestText(request),
    `Lowest total: ${money(cost)} from ${best.seller}.`,
    best.url,
    ...flags,
    'Please approve or decline. Nothing has been ordered.'
  ].filter(Boolean).join('\n');
}
