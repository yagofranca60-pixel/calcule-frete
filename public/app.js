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

  function clearResult() {
    version++;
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
        const response = await fetch('https://viacep.com.br/ws/' + code + '/json/', {signal: AbortSignal.timeout(8500)});
        const data = await response.json();
        if (id !== request) return;
        if (!response.ok || data.erro) throw Error();
        const values = [data.logradouro, data.bairro, data.localidade, data.uf];
        fields.forEach((field, i) => {
          if (snapshot[i] === field.value) field.value = values[i] || '';
        });
        filled = true;
        clearResult();
        status.textContent = fields.every(f => f.value) ? '' : 'Complete os dados que faltam.';
      } catch {
        if (id === request) status.textContent = 'CEP indisponível. Preencha o endereço manualmente.';
      }
    };
    return {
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
  function mode() {
    el('distances').hidden = !el('manual').checked;
    el('addresses').hidden = el('privacy').hidden = el('manual').checked;
  }
  el('manual').onchange = mode;
  el('quote').oninput = clearResult;
  el('quote').onreset = () => {
    points.forEach(p => p.reset());
    edited = false;
    clearResult();
    el('manual').checked = false;
    mode();
    setTimeout(setPrice, 0);
  };
  function read(id, positive = false) {
    const field = el(id);
    const raw = field.value.trim().replace(',', '.');
    if (!/^\d*\.?\d+$/.test(raw) || !Number.isFinite(+raw) || (positive && +raw <= 0)) {
      if (field.closest('details')) field.closest('details').open = true;
      field.focus();
      throw Error('Confira o campo ' + field.parentElement.textContent.trim() + '.');
    }
    return +raw;
  }

  async function getRoute() {
    if (el('manual').checked) return { km:[read('out', true),read('back', true)], minutes:read('duration', true) };
    const response = await fetch('/rota', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify([points[1].read(), points[0].read()]), signal:AbortSignal.timeout(45000)
    });
    const data = await response.json();
    if (!response.ok) throw Error(data.error);
    return data;
  }

  el('quote').onsubmit = async event => {
    event.preventDefault();
    clearResult();
    const id = version;
    const button = el('submit');
    button.disabled = true;
    button.textContent = 'Calculando…';
    try {
      const options = {price:read('price', true), efficiency:read('efficiency', true), wear:read('wear'),
        hour:read('hour'), extras:read('extras'), wait:read('wait'), markup:read('markup')};
      const route = await getRoute();
      if (id !== version) return;
      const result = calculate(route, options);
      if (!Number.isFinite(result.total)) throw Error('Confira os valores informados.');
      el('go').textContent = km(route.km[0]);
      el('return').textContent = km(route.km[1]);
      el('time').textContent = Math.ceil(result.time) + ' min';
      for (const key of ['cost','maintenance','work','additional','plus','total']) el(key).textContent = money(result[key]);
      el('trip').textContent = km(result.distance) + ' • Ida e volta';
      if (route.addresses) el('points').textContent = 'Confira os pontos aproximados antes de cobrar.\nPartida: ' +
        route.addresses[0] + '\nDestino: ' + route.addresses[1];
    } catch (error) {
      if (id === version) el('message').textContent = error.name === 'Error' ? error.message : 'Sem conexão com a rota. Informe os km manualmente.';
    } finally {
      button.disabled = false;
      button.textContent = 'Calcular frete →';
    }
  };
}


