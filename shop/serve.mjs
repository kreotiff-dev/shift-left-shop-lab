import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import http from 'node:http';

// Каталог Shop API 1.0.3. Категории нужны для фильтра базового контракта.
const products = [
  { id: '11111111-1111-4111-8111-111111111111', name: 'Чехол для телефона', price: 1990, status: 'active', category: 'cases' },
  { id: '22222222-2222-4222-8222-222222222222', name: 'Зарядка 20W', price: 2490, status: 'active', category: 'power' },
  { id: '33333333-3333-4333-8333-333333333333', name: 'Кабель USB-C', price: 790, status: 'hidden', category: 'power' },
];
const deliveryBackends = ['B1.1', 'K2', 'K3', 'B1.1-fee-string', 'B1.1-double-fee'];
const backends = ['B1.0', 'K4', 'K5', ...deliveryBackends];

function json(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}

function productView({ id, name, price, status }) {
  return { id, name, price, status };
}

async function createOrder(req, res, backend, orders) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return json(res, 400, { code: 'BAD_JSON', message: 'Некорректный JSON' });
  }
  const items = body?.items;
  if (!Array.isArray(items) || items.length === 0) {
    return json(res, 400, { code: 'BAD_ITEMS', message: 'Корзина пуста' });
  }
  let subtotal = 0;
  for (const item of items) {
    if (!item || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(item.productId) ||
        !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 50) {
      return json(res, 400, { code: 'BAD_ITEM', message: 'Проверьте позицию заказа' });
    }
    const product = products.find(p => p.id === item.productId);
    if (!product) return json(res, 422, { code: 'UNKNOWN_PRODUCT', message: 'Товар не найден' });
    subtotal += product.price * item.quantity;
  }
  if (backend === 'K2' && !Object.hasOwn(body, 'deliveryMethod')) {
    return json(res, 400, { code: 'DELIVERY_METHOD_REQUIRED', message: 'Укажите способ получения' });
  }
  const totalField = backend === 'K3' ? 'grandTotal' : 'total';
  const order = { id: randomUUID(), status: 'new', items, [totalField]: subtotal };
  if (deliveryBackends.includes(backend)) {
    const deliveryMethod = Object.hasOwn(body, 'deliveryMethod') ? body.deliveryMethod : 'pickup';
    if (!['pickup', 'courier'].includes(deliveryMethod)) {
      return json(res, 400, { code: 'BAD_DELIVERY_METHOD', message: 'Неизвестный способ получения' });
    }
    const deliveryFee = deliveryMethod === 'courier' ? 300 : 0;
    const total = subtotal + deliveryFee;
    Object.assign(order, {
      deliveryMethod, subtotal,
      deliveryFee: backend === 'B1.1-fee-string' ? String(deliveryFee) : deliveryFee,
      [totalField]: backend === 'B1.1-double-fee' ? total + deliveryFee : total,
    });
  }
  orders.set(order.id, order);
  json(res, 201, order);
}

export async function startShop(frontend, backend, port = 0, productDetail = productView) {
  if (!['F1.0', 'F1.1'].includes(frontend) || !backends.includes(backend) ||
      !Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error('Использование: node serve.mjs F1.0|F1.1 ' + backends.join('|') + ' [порт]');
  }
  const assets = new Map([
    ['/', [frontend === 'F1.0' ? 'index.html' : 'storefront.html', 'text/html']],
    ['/checkout.js', [frontend === 'F1.0' ? 'checkout.js' : 'storefront.js', 'text/javascript']],
    ['/client.js', [frontend + '.js', 'text/javascript']],
    ['/storefront.css', ['storefront.css', 'text/css']],
    ['/case.webp', ['case.webp', 'image/webp']],
    ['/charger.webp', ['charger.webp', 'image/webp']],
  ]);
  const orders = new Map();
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const path = url.pathname;
    try {
      if (req.method === 'GET' && assets.has(path)) {
        const [file, type] = assets.get(path);
        const bytes = await readFile(new URL(file, import.meta.url));
        res.writeHead(200, { 'Content-Type': type.startsWith('text/') ? type + '; charset=utf-8' : type, 'Cache-Control': 'no-store' });
        return res.end(bytes);
      }
      if (req.method === 'GET' && path === '/api/v1/products') {
        const limit = backend === 'K5' ? undefined : Number(url.searchParams.get('limit') ?? 20);
        if (limit !== undefined && (!Number.isInteger(limit) || limit < 1 || limit > 100)) {
          return json(res, 400, { code: 'BAD_LIMIT', message: 'limit должен быть от 1 до 100' });
        }
        const category = ['K4', 'K5'].includes(backend) ? null : url.searchParams.get('category');
        const matches = category === null ? products : products.filter(p => p.category === category);
        return json(res, 200, { items: matches.slice(0, limit).map(productView), total: matches.length });
      }
      if (req.method === 'GET' && path.startsWith('/api/v1/products/')) {
        const product = products.find(p => path === '/api/v1/products/' + p.id);
        if (product) return json(res, 200, productDetail(productView(product), product.category));
      }
      if (req.method === 'POST' && path === '/api/v1/orders') return await createOrder(req, res, backend, orders);
      if (req.method === 'GET' && path.startsWith('/api/v1/orders/')) {
        const order = orders.get(path.slice('/api/v1/orders/'.length));
        if (order) return json(res, 200, order);
      }
      return json(res, 404, { code: 'NOT_FOUND', message: 'Ресурс не найден' });
    } catch (error) {
      console.error(error);
      if (!res.headersSent) json(res, 500, { code: 'SERVER_ERROR', message: 'Ошибка сервера' });
      else res.destroy();
    }
  });
  server.listen(port, '127.0.0.1');
  await once(server, 'listening');
  return {
    origin: 'http://127.0.0.1:' + server.address().port,
    close: () => new Promise((resolve, reject) => server.close(err => err ? reject(err) : resolve())),
  };
}

if (import.meta.main) {
  const [frontend, backend, port = '4010'] = process.argv.slice(2);
  const shop = await startShop(frontend, backend, Number(port));
  console.log(frontend, '×', backend, shop.origin);
}
