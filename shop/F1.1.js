const methods = new Map([['pickup', 'Самовывоз'], ['courier', 'Курьер']]);

export function setupMethod(container) {
  const label = document.createElement('label');
  label.textContent = 'Способ получения ';
  const select = document.createElement('select');
  select.name = 'deliveryMethod';
  for (const [value, name] of methods) select.add(new Option(name, value));
  label.append(select);
  container.append(label);
}

export function requestBody(items, form) {
  return { items, deliveryMethod: form.elements.deliveryMethod.value };
}

export function receipt(order, money) {
  if (!Number.isFinite(order.total)) throw new Error('API не вернул сумму заказа');
  const total = ['Итого', money(order.total)];
  if (!methods.has(order.deliveryMethod) || !Number.isFinite(order.subtotal) || !Number.isFinite(order.deliveryFee)) {
    return { rows: [total], notice: 'API не подтвердил способ получения и стоимость доставки.' };
  }
  return { rows: [
    ['Получение', methods.get(order.deliveryMethod)],
    ['Товары', money(order.subtotal)],
    ['Доставка', money(order.deliveryFee)],
    total,
  ] };
}
