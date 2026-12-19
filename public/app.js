function calculate({km, minutes}, {price, efficiency, wear, hour, extras, wait, markup}) {
  const distance = km[0] + km[1];
  const time = minutes + wait;
  const cost = distance / efficiency * price;
  const maintenance = distance * wear;
  const work = time / 60 * hour;
  const subtotal = cost + maintenance + work + extras;
  const plus = subtotal * markup / 100;
  return {distance, time, cost, maintenance, work, additional: extras, plus, total: subtotal + plus};
}

if (typeof module !== 'undefined') module.exports = calculate;
if (typeof document !== 'undefined') start();

function start() {
  const el = id => document.getElementById(id);
  const money = n => n.toLocaleString('pt-BR', {style:'currency', currency:'BRL'});
  const km = n => n.toLocaleString('pt-BR', {maximumFractionDigits: 2}) + ' km';
  const date = s => s.split('-').reverse().join('/');
  let version = 0;
  let prices;
  let edited = false;

  let lastQuote;
  let recalculate = false;
  function clearResult() {
    lastQuote = null;
    version++;
    el('submit').disabled = false;
    el('submit').textContent = 'Calcular frete →';
    document.querySelectorAll('dd').forEach(field => field.textContent = '—');
    el('total').textContent = 'R$ —';
    el('trip').textContent = 'Ida e volta';
    el('message').textContent = el('points').textContent = '';
  }

  const points = ['Destino', 'Partida'].map(name => {
    const group = document.querySelector('template').content.firstElementChild.cloneNode(true);
    group.querySelector('legend').textContent = name;
    el('addresses').append(group);
    const [cep, street, number, district, city, state] = group.querySelectorAll('input');
    const status = group.querySelector('small');
    const fields = [street, district, city, state];
    let request = 0;
    let filled = false;
    state.oninput = () => state.value = state.value.toUpperCase();
    cep.oninput = async () => {
      const id = ++request;
      const code = cep.value.replace(/\D/g, '').slice(0, 8);
      cep.value = code.replace(/^(\d{5})(\d+)/, '$1-$2');
      if (filled) {
        fields.forEach(field => field.value = '');
        number.value = '';
        filled = false;
      }
      status.textContent = '';
      if (code.length !== 8) return;
      status.textContent = 'Consultando CEP…';
      const snapshot = fields.map(field => field.value);
      try {
        const values = await lookupCep(code);
        if (id !== request) return;
        fields.forEach((field, i) => {
          if (snapshot[i] === field.value) field.value = values[i] || '';
        });
        filled = true;
        clearResult();
        status.textContent = fields.every(f => f.value) ? '' : 'Complete os dados que faltam.';
        if (recalculate && points.every(point => point.ready())) el('quote').requestSubmit();
      } catch {
        if (id === request) status.textContent = 'CEP indisponível. Preencha o endereço manualmente.';
      }
    };
    return {
      ready() {
        return filled && street.value.trim() && city.value.trim() && state.value.length === 2;
      },
      reset() { request++; filled = false; status.textContent = ''; },
      read() {
        if (status.textContent.startsWith('Consultando')) throw Error('Aguarde a consulta do CEP.');
        return [street, number, district, city, state].map(f => f.value.trim()).concat(cep.value.replace(/\D/g, ''));
      }
    };
  });

  function setPrice() {
    const value = prices?.prices[el('fuel').value];
    if (!edited) el('price').value = value ? value.toFixed(2).replace('.', ',') : '';
    if (value) {
      const old = Date.now() - Date.parse(prices.end) > 14 * 86400000;
      el('source').textContent = (edited ? 'Preço manual. ' : '') +
        (old || prices.stale ? 'Confira a última referência disponível. ' : '') +
        'ANP • Média Brasil de ' + date(prices.start) + ' a ' + date(prices.end) + ' • ' + money(value) + '/L';
    } else {
      el('source').textContent = 'Sem média disponível. Informe o preço do litro.';
    }
  }

  async function loadPrices() {
    try {
      const response = await fetch('/precos');
      if (response.ok) prices = await response.json();
    } catch { prices = null; }
    const previous = el('price').value;
    setPrice();
    if (previous !== el('price').value) clearResult();
  }
  loadPrices();
  setInterval(loadPrices, 86400000);
  el('price').oninput = () => { edited = true; setPrice(); };
  el('fuel').onchange = () => { edited = false; setPrice(); defaults(); };

  function defaults() {
    const vehicle = el('vehicle').selectedIndex;
    const rates = {gasolina:[11,32,9,7,5], diesel:[14,32,11,9,6], etanol:[8,22,6,5,4]};
    el('efficiency').value = (rates[el('fuel').value] || rates.diesel)[vehicle];
    el('wear').value = ['0,35','0,15','0,50','0,75','1,10'][vehicle];
  }
  el('vehicle').onchange = () => {
    const heavy = el('vehicle').selectedIndex >= 3;
    if (heavy || el('vehicle').selectedIndex === 1) {
      const fuel = heavy ? 's10' : 'gasolina';
      if (fuel !== el('fuel').value) {
        el('fuel').value = fuel;
        edited = false;
        setPrice();
      }
    }
    defaults();
  };
  el('quote').oninput = event => {
    if (event.target !== el('markup')) return clearResult();
    if (lastQuote) updatePrice();
  };
  el('quote').onreset = () => {
    recalculate = false;
    points.forEach(p => p.reset());
    edited = false;
    clearResult();
    setTimeout(setPrice, 0);
  };
  function read(id, positive = false) {
    const field = el(id);
    const raw = field.value.trim().replace(',', '.');
    if (!/^\d*\.?\d+$/.test(raw) || !Number.isFinite(+raw) || (positive && +raw <= 0)) {
      if (field.closest('details')) field.closest('details').open = true;
      field.focus();
      throw Error('Confira o campo ' + field.labels[0].textContent.trim() + '.');
    }
    return +raw;
  }

  function updatePrice() {
    const {route, options} = lastQuote;
    try {
      const result = calculate(route, {...options, markup:read('markup')});
      if (!Number.isFinite(result.total)) throw Error('Confira os valores informados.');
      el('plus').textContent = money(result.plus);
      el('total').textContent = money(result.total);
      el('message').textContent = '';
    } catch (error) {
      el('plus').textContent = '—';
      el('total').textContent = 'R$ —';
      el('message').textContent = error.message;
    }
  }

  el('quote').onsubmit = async event => {
    event.preventDefault();
    recalculate = true;
    clearResult();
    const id = version;
    const button = el('submit');
    button.disabled = true;
    button.textContent = 'Calculando…';
    try {
      const options = {price:read('price', true), efficiency:read('efficiency', true), wear:read('wear'),
        hour:read('hour'), extras:read('extras'), wait:read('wait'), markup:read('markup')};
      const addresses = [points[1].read(), points[0].read()];
      const route = await getRoute(addresses, text => {
        if (id === version) button.textContent = text;
      });
      if (id !== version) return;
      const result = calculate(route, options);
      if (!Number.isFinite(result.total)) throw Error('Confira os valores informados.');
      el('go').textContent = km(route.km[0]);
      el('return').textContent = km(route.km[1]);
      el('distance').textContent = km(result.distance);
      el('time').textContent = Math.ceil(result.time) + ' min';
      for (const key of ['cost','maintenance','work','additional']) el(key).textContent = money(result[key]);
      lastQuote = {route, options};
      updatePrice();
      el('trip').textContent = km(result.distance) + ' • Ida e volta';
      if (route.addresses) {
        const mismatch = route.addresses.some((label, i) => {
          const postal = label.match(/\b\d{5}-?\d{3}\b/)?.[0].replace('-', '');
          return postal && addresses[i][5] && postal !== addresses[i][5];
        });
        const note = mismatch
          ? 'O mapa indica um CEP diferente para o trecho. Confira os pontos e informe os números para melhorar a estimativa.'
          : 'Confira os pontos aproximados antes de cobrar.';
        el('points').textContent = note + '\nPartida: ' + route.addresses[0] + '\nDestino: ' + route.addresses[1];
      }
    } catch (error) {
      if (id === version) el('message').textContent = error.name === 'Error' ? error.message : 'A consulta da rota falhou. Tente calcular novamente.';
    } finally {
      if (id === version) {
        button.disabled = false;
        button.textContent = 'Calcular frete →';
      }
    }
  };
}



