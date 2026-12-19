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
