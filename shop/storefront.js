import { setupMethod, requestBody, receipt } from './client.js';

const form = document.querySelector('form');
const submit = document.querySelector('#submit');
const reload = document.querySelector('#reload');
const errorBox = document.querySelector('#error');
const receiptPanel = document.querySelector('#receipt');
const money = value => value.toLocaleString('ru-RU') + ' ₽';
const pictures = new Map([
  ['11111111-1111-4111-8111-111111111111', '/case.webp'],
  ['22222222-2222-4222-8222-222222222222', '/charger.webp'],
]);
const positions = [];
let busy = false;
let orderId;

function updateBasket() {
  let count = 0;
  let subtotal = 0;
  const list = document.querySelector('#items');
  list.replaceChildren();
  for (const { product, input, minus, plus } of positions) {
    const quantity = input.validity.valid ? input.valueAsNumber : 0;
    minus.disabled = quantity <= 0;
    plus.disabled = quantity >= Number(input.max);
    if (!quantity) continue;
    count += quantity;
    subtotal += quantity * product.price;
    const line = document.createElement('li');
    line.textContent = product.name + ' × ' + quantity;
    list.append(line);
  }
  const fee = count && form.elements.deliveryMethod.value === 'courier' ? 300 : 0;
  document.querySelector('#item-count').textContent = count;
  document.querySelector('#empty').hidden = count > 0;
  document.querySelector('#subtotal').textContent = money(subtotal);
  document.querySelector('#fee').textContent = money(fee);
  document.querySelector('#estimate').textContent = money(subtotal + fee);
  submit.disabled = busy || !count || !form.checkValidity();
  reload.disabled = busy;
}

function addCard(product) {
  const card = document.querySelector('#card').content.cloneNode(true);
  const img = card.querySelector('img');
  if (pictures.has(product.id)) img.src = pictures.get(product.id);
  else img.remove();
  card.querySelector('.product-name').textContent = product.name;
  card.querySelector('.price').textContent = money(product.price);
  const input = card.querySelector('input');
  const minus = card.querySelector('.minus');
  const plus = card.querySelector('.plus');
  input.setAttribute('aria-label', 'Количество: ' + product.name);
  for (const [button, step, label] of [[minus, -1, 'Убрать'], [plus, 1, 'Добавить']]) {
    button.setAttribute('aria-label', label + ' — ' + product.name);
    button.addEventListener('click', () => {
      input.stepUp(step);
      updateBasket();
    });
  }
  positions.push({ product, input, minus, plus });
  document.querySelector('#catalog').append(card);
}

async function api(path, options) {
  const response = await fetch('/api/v1/' + path, options);
  const body = await response.json();
  if (!response.ok) throw new Error(body.message);
  return body;
}

async function displayOrder(path, action, options) {
  busy = true;
  updateBasket();
  errorBox.textContent = '';
  try {
    const order = await api(path, options);
    const { rows, notice } = receipt(order, money);
    const details = document.querySelector('#details');
    details.replaceChildren();
    for (const [key, value] of rows) {
      const line = document.createElement('div');
      line.className = 'line';
      const label = document.createElement('span');
      const amount = document.createElement('strong');
      label.textContent = key;
      amount.textContent = value;
      line.append(label, amount);
      details.append(line);
    }
    orderId = order.id;
    document.querySelector('#action').textContent = action;
    document.querySelector('#order-id').textContent = orderId;
    document.querySelector('#notice').textContent = notice || '';
    receiptPanel.hidden = false;
    receiptPanel.scrollIntoView({ block: 'nearest' });
  } catch (error) {
    errorBox.textContent = error.message;
  } finally {
    busy = false;
    updateBasket();
  }
}

form.addEventListener('input', updateBasket);
form.addEventListener('submit', event => {
  event.preventDefault();
  if (submit.disabled) return;
  const items = positions.filter(({ input }) => input.valueAsNumber > 0)
    .map(({ product, input }) => ({ productId: product.id, quantity: input.valueAsNumber }));
  receiptPanel.hidden = true;
  displayOrder('orders', 'Создан заказ', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(requestBody(items, form)),
  });
});
reload.addEventListener('click', () => displayOrder('orders/' + encodeURIComponent(orderId), 'Получен заказ'));
setupMethod(document.querySelector('#method'));
try {
  const { items } = await api('products');
  items.filter(product => product.status === 'active').forEach(addCard);
  updateBasket();
} catch (error) {
  errorBox.textContent = error.message;
}
