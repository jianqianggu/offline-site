import { money } from './money.js';
import { onLanguageChange, tr } from './language.js';

const el = id => document.getElementById(id);
const signed = cents => (cents > 0 ? '+' : '') + money(cents);

// Fictional single-dish orders in cents. The customer discounts and the
// merchant's actual promo charge are separate records, not interchangeable.
const walkIn = { price: 1200, cost: 400 };
const samples = {
  panda: {
    name: 'foodpanda', price: 1500,
    discounts: [['Restaurant offer', '店里的优惠', 200], ['pandapro', 'pandapro', 350]], customerFees: 100,
    promoCharge: 200, refund: 0, commission: 300, fees: 50, payout: 950, cost: 420,
    funding: ['The printed ticket shows only S$2 off. The S$2 charge on your statement doesn’t identify who funded pandapro.',
      '收据上只写了减 S$2，平台也只扣了你 S$2。光看这两行，还不知道 pandapro 的折扣是谁出的。']
  },
  grab: {
    name: 'GrabFood', price: 1450,
    discounts: [['Meal offer', '套餐优惠', 250]], customerFees: 180,
    promoCharge: 150, refund: 100, commission: 290, fees: 40, payout: 870, cost: 420,
    funding: ['You covered S$1.50 of the discount, GrabFood S$1. You later refunded S$1.',
      '这单便宜了 S$2.50，你出 S$1.50，GrabFood 出 S$1。后来你又退了 S$1 给顾客。']
  }
};

const slider = el('replaced');
const deliveries = Number(slider.max);
const counterMargin = walkIn.price - walkIn.cost;
let foodSales, contribution;

function checkoutTotal(order) {
  return order.discounts.reduce((total, [,, amount]) => total - amount, order.price + order.customerFees);
}

function gap(price) {
  const difference = price - walkIn.price;
  if (!difference) return tr('the same price', '一样贵');
  const amount = money(Math.abs(difference));
  return difference < 0 ? tr(`${amount} less`, `省了 ${amount}`) : tr(`${amount} more`, `多付 ${amount}`);
}

function showPrices() {
  let rows = `<tr><th scope="row">${tr('Walk-in', '店里')}</th><td>${money(walkIn.price)}</td><td>—</td></tr>`;
  for (const order of Object.values(samples)) {
    const price = checkoutTotal(order);
    rows += `<tr><th scope="row">${order.name}</th><td>${money(price)}</td>
      <td class="${price < walkIn.price ? 'cheaper' : ''}">${gap(price)}</td></tr>`;
  }
  el('prices').innerHTML = rows;
  const cost = counterMargin - (samples.panda.payout - samples.panda.cost);
  el('finding').innerHTML = tr(
    `If a regular switches to foodpanda, <strong>you keep ${money(cost)} less.</strong>`,
    `老顾客改在 foodpanda 买，这一单<strong>你就少赚 ${money(cost)}。</strong>`);
}

function displayChange(id, cents) {
  const node = el(id);
  node.textContent = tr(signed(cents), money(Math.abs(cents)));
  node.classList.toggle('loss', cents < 0);
  node.classList.toggle('flat', cents === 0);
}

function compare() {
  const replaced = slider.valueAsNumber;
  const count = tr(`${replaced} of ${deliveries}`, `${deliveries} 单里有 ${replaced} 单`);
  el('count').textContent = count;
  slider.setAttribute('aria-valuetext', tr(`${count} walk-ins replaced`, `${count}本来会来店里买`));
  const extraSales = deliveries * foodSales - replaced * walkIn.price;
  const extraMargin = deliveries * contribution - replaced * counterMargin;
  el('sales-label').textContent = tr('Change in sales', extraSales === 0 ? '卖得一样多' : extraSales < 0 ? '少卖了' : '多卖了');
  el('gain-label').textContent = tr('Change in margin', extraMargin === 0 ? '赚得一样多' : extraMargin < 0 ? '少赚了' : '多赚了');
  displayChange('sales', extraSales);
  displayChange('gain', extraMargin);
  el('sales-formula').textContent = `${tr('Sales', '卖了多少')}: ${deliveries} × ${money(foodSales)} − ${replaced} × ${money(walkIn.price)} = ${signed(extraSales)}`;
  el('margin-formula').textContent = `${tr('Margin', '赚了多少')}: ${deliveries} × ${money(contribution)} − ${replaced} × ${money(counterMargin)} = ${signed(extraMargin)}`;
}

function ledger(id, entries) {
  el(id).innerHTML = entries.map(([label, cents]) => `<dt>${label}</dt><dd>${money(cents)}</dd>`).join('');
}

function showOrder() {
  const order = samples[el('channels').querySelector(':checked').value];
  const checkout = checkoutTotal(order);
  foodSales = order.price - order.promoCharge - order.refund;
  contribution = order.payout - order.cost;
  el('channel-name').textContent = order.name;
  const loss = money(counterMargin - contribution);
  el('switch-cost').innerHTML = tr(
    `Your regular pays <strong>${gap(checkout)}</strong>. You keep <strong>${loss} less</strong>.`,
    `老顾客<strong>${gap(checkout)}</strong>，你<strong>少赚 ${loss}</strong>。`);
  const rows = [
    [tr('Customer pays', '顾客付多少'), walkIn.price, checkout],
    [tr('Your payout', '你收到多少'), walkIn.price, order.payout],
    [tr('Food & packaging', '食材和包装'), -walkIn.cost, -order.cost],
    [tr('You keep', '你还剩多少'), counterMargin, contribution]
  ];
  el('amounts').innerHTML = rows.map(([label, counter, delivery]) =>
    `<tr><th scope="row">${label}</th><td>${money(counter)}</td><td>${money(delivery)}</td></tr>`
  ).join('');
  ledger('receipt', [
    [tr('App menu', '外卖价'), order.price], ...order.discounts.map(([en, zh, amount]) => [tr(en, zh), -amount]),
    [tr('Delivery & service', '送餐费和服务费'), order.customerFees], [tr('Paid at checkout', '顾客付了'), checkout]
  ]);
  ledger('settlement', [
    [tr('App menu', '外卖价'), order.price], [tr('Your share of discounts', '你出的折扣'), -order.promoCharge],
    [tr('Refund', '退款'), -order.refund], [tr('Sales', '卖了多少钱'), foodSales],
    [tr('Commission', '平台抽成'), -order.commission], [tr('Other fees', '其他费用'), -order.fees],
    [tr('Recorded payout', '你收到的钱'), order.payout]
  ]);
  // Strictly positive uplift: matching walk-in contribution is only a tie.
  const newNeeded = deliveries - Math.ceil(deliveries * contribution / counterMargin) + 1;
  el('threshold').innerHTML = tr(
    `To come out ahead, at least <strong>${newNeeded} of ${deliveries} app orders</strong> must be new.`,
    `这 ${deliveries} 单里，至少要有 <strong>${newNeeded} 单是新生意</strong>，你才会赚得更多。`);
  el('funding').textContent = tr(...order.funding);
  compare();
}

el('channels').addEventListener('change', showOrder);
slider.addEventListener('input', compare);
function render() {
  showPrices();
  showOrder();
}
onLanguageChange(render);
render();

// History traversal can restore controls after pageshow without firing change.
window.addEventListener('pageshow', event => {
  if (!event.persisted && performance.getEntriesByType('navigation')[0]?.type === 'navigate') return;
  setTimeout(showOrder, 0);
});
