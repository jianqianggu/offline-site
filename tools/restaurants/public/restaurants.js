import { setupOrders } from './orders.js';

const el = id => document.getElementById(id);
const money = cents => (cents < 0 ? '−' : '') + 'S$' + (Math.abs(cents) / 100).toFixed(2);
const signed = cents => (cents > 0 ? '+' : '') + money(cents);

// Fictional single-dish orders in cents. The customer discounts and the
// merchant's actual promo charge are separate records, not interchangeable.
const walkIn = { price: 1200, cost: 400 };
const samples = {
  panda: {
    name: 'foodpanda', campaign: 'Dinner · Stacked offers', price: 1500,
    discounts: [['Restaurant offer', 200], ['pandapro', 150]], customerFees: 250,
    promoCharge: 200, refund: 0, commission: 300, fees: 50, payout: 950, cost: 420,
    funding: 'The printed ticket shows only the S$2 offer. The statement confirms S$2 in total promo charges, but doesn’t name the pandapro sponsor. Check the campaign terms before assigning either discount.'
  },
  grab: {
    name: 'GrabFood', campaign: 'Lunch · Shared offer', price: 1450,
    discounts: [['Lunch offer', 250]], customerFees: 180,
    promoCharge: 150, refund: 100, commission: 290, fees: 40, payout: 870, cost: 420,
    funding: 'In this example the campaign statement splits the S$2.50 offer: S$1.50 from the outlet and S$1 from the platform. A S$1 merchant-funded refund came after checkout.'
  }
};

const slider = el('replaced');
const deliveries = Number(slider.max);
const counterMargin = walkIn.price - walkIn.cost;
let foodSales, contribution;

function displayChange(id, cents) {
  const node = el(id);
  node.textContent = signed(cents);
  node.classList.toggle('loss', cents < 0);
  node.classList.toggle('flat', cents === 0);
}

function compare() {
  const replaced = slider.valueAsNumber;
  const count = `${replaced} of ${deliveries}`;
  el('count').textContent = count;
  slider.setAttribute('aria-valuetext', `${count} walk-ins replaced`);
  const extraSales = deliveries * foodSales - replaced * walkIn.price;
  const extraMargin = deliveries * contribution - replaced * counterMargin;
  displayChange('sales', extraSales);
  displayChange('gain', extraMargin);
  el('sales-formula').textContent = `Sales: ${deliveries} × ${money(foodSales)} − ${replaced} × ${money(walkIn.price)} = ${signed(extraSales)}`;
  el('margin-formula').textContent = `Contribution: ${deliveries} × ${money(contribution)} − ${replaced} × ${money(counterMargin)} = ${signed(extraMargin)}`;
}

function ledger(id, entries) {
  el(id).innerHTML = entries.map(([label, cents]) => `<dt>${label}</dt><dd>${money(cents)}</dd>`).join('');
}

function showOrder() {
  const order = samples[el('channels').querySelector(':checked').value];
  const checkout = order.discounts.reduce((total, [, amount]) => total - amount, order.price + order.customerFees);
  foodSales = order.price - order.promoCharge - order.refund;
  contribution = order.payout - order.cost;
  el('channel-name').textContent = order.name;
  el('campaign').textContent = order.campaign;
  const rows = [
    ['Menu price', walkIn.price, order.price],
    ['At checkout', walkIn.price, checkout],
    ['Food sales', walkIn.price, foodSales],
    ['Outlet payout', walkIn.price, order.payout],
    ['Food & packaging', -walkIn.cost, -order.cost],
    ['Contribution', counterMargin, contribution]
  ];
  el('amounts').innerHTML = rows.map(([label, counter, delivery]) =>
    `<tr><th scope="row">${label}</th><td>${money(counter)}</td><td>${money(delivery)}</td></tr>`
  ).join('');
  ledger('receipt', [
    ['App menu', order.price], ...order.discounts.map(([name, amount]) => [name, -amount]),
    ['Delivery & service', order.customerFees], ['Paid at checkout', checkout]
  ]);
  ledger('settlement', [
    ['App menu', order.price], ['Outlet promo charge', -order.promoCharge], ['Refund', -order.refund],
    ['Food sales', foodSales], ['Commission', -order.commission], ['Other fees', -order.fees], ['Recorded payout', order.payout]
  ]);
  // Strictly positive uplift: matching walk-in contribution is only a tie.
  const newNeeded = deliveries - Math.ceil(deliveries * contribution / counterMargin) + 1;
  el('threshold').innerHTML = `At least <strong>${newNeeded} of ${deliveries}</strong> deliveries need to be new sales for this offer to earn you more.`;
  el('funding').textContent = order.funding;
  compare();
}

el('channels').addEventListener('change', showOrder);
slider.addEventListener('input', compare);
showOrder();
setupOrders(money);

const request = 'Hi, I’d like to discuss the 10-order review at restaurants.offline.sg. Can we compare delivery sales with walk-in margins at one outlet? I’m available at:';
const share = el('share');
share.href = 'https://wa.me/?text=' + encodeURIComponent(request);
share.hidden = false;
el('copy').addEventListener('click', async () => {
  const manual = el('manual');
  try {
    await navigator.clipboard.writeText(request);
    manual.hidden = true;
    el('feedback').textContent = 'Copied. Paste into your reply and add two times. Nothing has been sent.';
  } catch {
    manual.value = request;
    manual.hidden = false;
    manual.select();
    el('feedback').textContent = 'Copy this request into your reply and add two times.';
  }
});
