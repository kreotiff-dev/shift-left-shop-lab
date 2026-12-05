export function setupMethod(container) {
  container.textContent = 'Получение — самовывоз';
}

export function requestBody(items) {
  return { items };
}

export function receipt(order, money) {
  if (!Number.isFinite(order.total)) throw new Error('API не вернул сумму заказа');
  return { rows: [['Итого', money(order.total)]] };
}
