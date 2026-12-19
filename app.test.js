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

test('consulta a rua e tenta outro roteador quando o primeiro falha', async t => {
  const points = ['Rua A','Rua B'].map(street => [street,'','','Cidade','SP','']);
  t.mock.method(global, 'fetch', async url => {
    if (url === '/rota') throw Error('offline');
    if (url.includes('nominatim')) {
      const street = new URL(url).searchParams.get('street');
      return Response.json([{lon:street === 'Rua A' ? -46 : -47,lat:-23,display_name:street}]);
    }
    if (url.includes('router.project-osrm.org')) throw Error('offline');
    assert.match(url, /routed-car.*-46,-23;-47,-23;-46,-23/);
    return Response.json({routes:[{legs:[{distance:12000,duration:600},{distance:9000,duration:480}]}]});
  });
  const result = await getRoute(points, () => {});
  assert.deepEqual(result.km, [12,9]);
  assert.equal(result.minutes, 18);
});

test('destinos na mesma cidade usam as ruas próprias, mesmo com coordenadas postais iguais', async t => {
  const origin = ['Rua A','','','Cidade','SP','11111111'];
  t.mock.method(global, 'fetch', async (url, options) => {
    if (url.includes('brasilapi')) throw Error('Não usar coordenadas genéricas');
    assert.equal(url, '/rota');
    const [,destination] = JSON.parse(options.body);
    return Response.json({km:destination[0] === 'Rua B' ? [3,4] : [5,6], minutes:10});
  });
  const routes = [];
  for (const name of ['Rua B','Rua C']) {
    routes.push(await getRoute([origin,[name,'','','Cidade','SP','22222222']], () => {}));
  }
  assert.deepEqual(routes.map(r => r.km), [[3,4],[5,6]]);
});
