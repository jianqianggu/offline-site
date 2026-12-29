export function setupOrders(money) {
  const el = id => document.getElementById(id);
  const menu = [
    { name: 'Chicken rice set', price: 1200, stock: 4 },
    { name: 'Char siew noodles', price: 850, stock: 3 },
    { name: 'Fish soup', price: 750, stock: 0 }
  ];
  const serviceSlots = {
    takeaway: [['18:00', 0], ['18:15', 2], ['18:30', 4]],
    table: [['18:00', 0], ['19:00', 2], ['20:00', 4]]
  };
  const dish = el('dish');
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
  menu.forEach(item => dish.add(new Option(item.name)));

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
    el('units').textContent = takeaway ? 'Portions' : 'Guests';
    el('slot-label').textContent = takeaway ? 'Collection · portions left' : 'Table · seats left';
    menu.forEach((item, index) => {
      const option = dish.options[index];
      option.disabled = stock[index] === 0;
      option.text = `${item.name} · ${stock[index] ? money(item.price) : 'sold out'}`;
    });
    if (dish.selectedIndex < 0 || dish.selectedOptions[0].disabled) {
      dish.selectedIndex = stock.findIndex(left => left > 0);
    }
    slots.forEach((radio, index) => {
      const left = available[index];
      radio.nextElementSibling.textContent = `${serviceSlots[kind][index][0]}\n${left ? left + ' left' : 'Full'}`;
      radio.disabled = left < qty;
      if (radio.disabled) radio.checked = false;
    });
    const first = slots.find(radio => !radio.disabled);
    if (first && !slots.some(radio => radio.checked)) first.checked = true;
    const remaining = stock[dish.selectedIndex] ?? 0;
    add.disabled = !first || (takeaway && remaining < qty);
    if (!first) add.textContent = `No slot for ${qty}`;
    else if (!takeaway) add.textContent = 'Add sample booking';
    else if (remaining < qty) add.textContent = `Only ${remaining} portions left`;
    else add.textContent = `Add sample order · ${money(menu[dish.selectedIndex].price * qty)}`;
  }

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
    const item = kind === 'table' ? `Table for ${qty}` : `${qty} × ${menu[dishIndex].name}`;
    line.textContent = `${serviceSlots[kind][slot][0]} · ${item}`;
    el('orders').append(line);
    el('order-status').textContent = `Added #${book.length} to this demo only.`;
    update();
  });
  function clearBook() {
    book.length = 0;
    el('orders').replaceChildren();
    el('order-status').textContent = 'No sample orders or bookings yet.';
    update();
  }
  el('reset').addEventListener('click', () => {
    el('services').querySelector('[value="takeaway"]').checked = true;
    dish.selectedIndex = 0;
    quantity.value = '1';
    slots.forEach(radio => { radio.checked = false; });
    clearBook();
  });
  clearBook();
  return update;
}
