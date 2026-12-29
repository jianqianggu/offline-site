import { money } from './money.js';
import { onLanguageChange, setText, tr } from './language.js';

function setupOrders() {
  const el = id => document.getElementById(id);
  // Static option values let Back restore a dish independently of its translated label.
  const dish = el('dish');
  const menu = Array.from(dish.options, option => ({
    name: option.dataset.en ?? option.text, zh: option.dataset.zh,
    price: Number(option.dataset.price), stock: Number(option.dataset.stock)
  }));
  const serviceSlots = {
    takeaway: [['18:00', 0], ['18:15', 2], ['18:30', 4]],
    table: [['18:00', 0], ['19:00', 2], ['20:00', 4]]
  };
  const quantity = el('quantity');
  const add = el('add');
  const book = [];
  const slots = serviceSlots.takeaway.map((_, index) => {
    const label = document.createElement('label');
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'time';
    radio.value = index;
    const caption = document.createElement('span');
    label.append(radio, caption);
    el('slots').append(label);
    return radio;
  });

  function service() {
    return el('services').querySelector(':checked').value;
  }

  function update() {
    const kind = service();
    const takeaway = kind === 'takeaway';
    if (quantity.selectedIndex < 0) quantity.value = takeaway ? '1' : '2';
    const qty = Number(quantity.value);
    // Derive both stock and capacity from the same in-memory order book.
    const available = serviceSlots[kind].map(([, limit]) => limit);
    const stock = menu.map(item => item.stock);
    for (const entry of book) {
      if (entry.kind === kind) available[entry.slot] -= entry.qty;
      if (entry.kind === 'takeaway') stock[entry.dish] -= entry.qty;
    }
    el('menu-label').hidden = !takeaway;
    el('units').textContent = takeaway ? tr('Portions', '几份？') : tr('Guests', '几位？');
    el('slot-label').textContent = takeaway ? tr('Collection · portions left', '几点来拿？') : tr('Table · seats left', '几点来吃？');
    menu.forEach((item, index) => {
      const option = dish.options[index];
      option.disabled = stock[index] === 0;
      option.text = `${tr(item.name, item.zh)} · ${stock[index] ? money(item.price) : tr('sold out', '卖完了')}`;
    });
    if (dish.selectedIndex < 0 || dish.selectedOptions[0].disabled) {
      dish.selectedIndex = stock.findIndex(left => left > 0);
    }
    slots.forEach((radio, index) => {
      const left = available[index];
      const seats = left ? tr(`${left} left`, `还剩 ${left} ${takeaway ? '份' : '位'}`) : tr('Full', '满了');
      radio.nextElementSibling.textContent = `${serviceSlots[kind][index][0]}\n${seats}`;
      radio.disabled = left < qty;
      if (radio.disabled) radio.checked = false;
    });
    const first = slots.find(radio => !radio.disabled);
    if (first && !slots.some(radio => radio.checked)) first.checked = true;
    const remaining = stock[dish.selectedIndex] ?? 0;
    add.disabled = !first || (takeaway && remaining < qty);
    if (!first) add.textContent = tr(`No slot for ${qty}`, takeaway ? `没有时段能接 ${qty} 份` : `坐不下 ${qty} 位`);
    else if (!takeaway) add.textContent = tr('Add sample booking', '试着订个位');
    else if (remaining < qty) add.textContent = tr(`Only ${remaining} portions left`, `只剩 ${remaining} 份了`);
    else add.textContent = `${tr('Add sample order', '试着点一单')} · ${money(menu[dish.selectedIndex].price * qty)}`;
  }

  // Back can restore an older selection when a language change replaces the URL.
  function rememberSelection() {
    history.replaceState({
      kind: service(), dish: dish.value, qty: quantity.value, slot: slots.findIndex(radio => radio.checked)
    }, '');
  }

  function restoreSelection() {
    const saved = history.state;
    if (saved) {
      el('services').querySelector(`[value="${saved.kind}"]`).checked = true;
      dish.value = saved.dish;
      quantity.value = saved.qty;
      slots.forEach((radio, index) => { radio.checked = index === saved.slot; });
    }
    update();
  }

  el('ordering').addEventListener('change', rememberSelection);
  el('services').addEventListener('change', () => {
    quantity.value = service() === 'table' ? '2' : '1';
    update();
  });
  quantity.addEventListener('change', update);
  dish.addEventListener('change', update);
  add.addEventListener('click', () => {
    const kind = service();
    const slot = slots.findIndex(radio => radio.checked);
    const qty = Number(quantity.value);
    const dishIndex = dish.selectedIndex;
    // Revalidate before committing. Never book a replacement slot or dish silently.
    update();
    if (add.disabled || !qty || !slots[slot]?.checked ||
        (kind === 'takeaway' && dishIndex !== dish.selectedIndex)) return;
    book.push({ kind, slot, qty, dish: dishIndex });
    const line = document.createElement('li');
    const time = serviceSlots[kind][slot][0];
    const item = kind === 'table' ? `Table for ${qty}` : `${qty} × ${menu[dishIndex].name}`;
    const zh = kind === 'table' ? `订位，${qty} 人` : `${menu[dishIndex].zh} ${qty} 份`;
    setText(line, `${time} · ${item}`, `${time} · ${zh}`);
    el('orders').append(line);
    setText(el('order-status'), `Added #${book.length} to this demo only.`, `第 ${book.length} 单加好了，不会真的下单。`);
    update();
    rememberSelection();
  });
  function clearBook() {
    book.length = 0;
    el('orders').replaceChildren();
    setText(el('order-status'), 'No sample orders or bookings yet.', '还没点餐或订位。');
    update();
  }
  el('reset').addEventListener('click', () => {
    el('services').querySelector('[value="takeaway"]').checked = true;
    dish.selectedIndex = 0;
    quantity.value = '1';
    slots.forEach(radio => { radio.checked = false; });
    clearBook();
    rememberSelection();
  });
  clearBook();
  onLanguageChange(update);
  // Recheck stock and slots after the browser restores form controls on Back.
  window.addEventListener('pageshow', event => {
    if (!event.persisted && performance.getEntriesByType('navigation')[0]?.type === 'navigate') return;
    setTimeout(restoreSelection, 0);
  });
}

setupOrders();
