const test = require('node:test');
const assert = require('node:assert/strict');
const calculate = require('./public/app.js');

const trip = {km:[20,30], minutes:60};
const options = {price:6, efficiency:10, wear:0.2, hour:30, extras:0, wait:0, markup:15};

test('soma trechos diferentes e aplica o acréscimo uma vez', () => {
  const quote = calculate(trip, options);
  assert.equal(quote.distance, 50);
  assert.equal(quote.cost, 30);
  assert.equal(quote.maintenance, 10);
  assert.equal(quote.total, 80.5);
});

test('inclui espera e despesas sem acréscimo', () => {
  const quote = calculate(trip, {...options, wait:30, extras:12, markup:0});
  assert.equal(quote.work, 45);
  assert.equal(quote.total, 97);
});

test('dobrar a eficiência reduz à metade o gasto com combustível', () => {
  assert.equal(calculate(trip, {...options, efficiency:20}).cost, 15);
});

const {getRoute, validRoute} = require('./public/routes.js');

test('rejeita resposta incompleta do serviço de rotas', () => {
  assert.equal(validRoute({km:[10], minutes:12}), false);
  assert.equal(validRoute({km:[10,0], minutes:12}), false);
});

test('usa coordenadas do CEP e tenta outro roteador quando o primeiro falha', async t => {
  const points = ['11111111','22222222'].map(cep => ['Rua A','','','Cidade','SP',cep]);
  t.mock.method(global, 'fetch', async url => {
    if (url.includes('brasilapi')) {
      const cep = url.split('/').pop();
      return Response.json({cep, street:'Rua A', city:'Cidade', state:'SP',
        location:{coordinates:{longitude:cep.startsWith('1') ? -46 : -47, latitude:-23}}});
    }
    if (url.includes('router.project-osrm.org')) throw Error('offline');
    assert.match(url, /routed-car.*-46,-23;-47,-23;-46,-23/);
    return Response.json({routes:[{legs:[{distance:12000,duration:600},{distance:9000,duration:480}]}]});
  });
  const result = await getRoute(points, () => {});
  assert.deepEqual(result.km, [12,9]);
  assert.equal(result.minutes, 18);
});
