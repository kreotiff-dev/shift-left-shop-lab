import { setupMethod, requestBody, receipt } from './client.js';

const form = document.querySelector('form');
const submit = document.querySelector('#submit');
const reload = document.querySelector('#reload');
const errorBox = document.querySelector('#error');
const quantities = new Map();
const money = value => value.toLocaleString('ru-RU') + ' ₽';
let orderId;

async function api(path, options) {
  const response = await fetch('/api/v1/' + path, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.message);
  return data;
}

function showOrder(order, action) {
  const { rows, notice } = receipt(order, money);
  const details = document.querySelector('#details');
  details.replaceChildren();
  for (const [label, value] of rows) {
    const line = document.createElement('div');
    line.className = 'line';
    const key = document.createElement('span');
    const amount = document.createElement('strong');
    key.textContent = label;
    amount.textContent = value;
    line.append(key, amount);
    details.append(line);
  }
  orderId = order.id;
  document.querySelector('#action').textContent = action;
  document.querySelector('#order-id').textContent = orderId;
  document.querySelector('#notice').textContent = notice || '';
  document.querySelector('#receipt').hidden = false;
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  const items = [];
  for (const [productId, input] of quantities) {
    if (input.valueAsNumber > 0) items.push({ productId, quantity: input.valueAsNumber });
  }
  if (!items.length) {
    errorBox.textContent = 'Выберите хотя бы один товар';
    return;
  }
  errorBox.textContent = '';
  document.querySelector('#receipt').hidden = true;
  submit.disabled = true;
  try {
    const order = await api('orders', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(requestBody(items, form)),
    });
    showOrder(order, 'Создан заказ');
  } catch (error) {
    errorBox.textContent = error.message;
  } finally {
    submit.disabled = false;
  }
});

reload.addEventListener('click', async () => {
  errorBox.textContent = '';
  reload.disabled = submit.disabled = true;
  try {
    showOrder(await api('orders/' + encodeURIComponent(orderId)), 'Получен заказ');
  } catch (error) {
    errorBox.textContent = error.message;
  } finally {
    reload.disabled = submit.disabled = false;
  }
});

setupMethod(document.querySelector('#method'));
try {
  const { items } = await api('products');
  for (const product of items.filter(p => p.status === 'active')) {
    const label = document.createElement('label');
    label.className = 'product';
    label.textContent = product.name + ' · ' + money(product.price);
    const input = document.createElement('input');
    Object.assign(input, { type: 'number', min: '0', max: '50', value: '0' });
    input.setAttribute('aria-label', 'Количество: ' + product.name);
    quantities.set(product.id, input);
    label.append(input);
    document.querySelector('#catalog').append(label);
  }
  submit.disabled = false;
} catch (error) {
  errorBox.textContent = error.message;
}
