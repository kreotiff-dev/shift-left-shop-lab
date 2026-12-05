import { startShop } from './shop/serve.mjs';

const [build, port = '4040'] = process.argv.slice(2);
const runtime = { R1: 'B1.1-double-fee', R2: 'B1.1', R3: 'B1.1-fee-string' };
const catalogBuilds = ['P1', 'P2', 'P3', 'P4', 'P5'];
const labOptions = [...Object.keys(runtime), ...catalogBuilds];
if (!labOptions.includes(build)) throw new Error('Вариант для запуска: ' + labOptions.join(', '));

function catalogDetail(product, category) {
  if (build === 'P1' && product.status === 'hidden') return { ...product, category: 'cases' };
  if (build === 'P4') {
    const { price, ...detail } = product;
    return { ...detail, category };
  }
  if (build === 'P5' && product.name === 'Зарядка 20W') return { ...product, category: 2 };
  return { ...product, category };
}

const detail = catalogBuilds.includes(build) ? catalogDetail : undefined;
const shop = await startShop('F1.1', runtime[build] ?? 'B1.1', Number(port), detail);
console.log(build, shop.origin);
