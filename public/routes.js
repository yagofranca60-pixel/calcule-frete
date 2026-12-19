async function requestJSON(url, options = {}, timeout = 7500) {
  const response = await fetch(url, {...options, signal:AbortSignal.timeout(timeout)});
  if (!response.ok) throw Error('Consulta indisponível');
  return response.json();
}

async function lookupCep(code) {
  try {
    const data = await requestJSON('https://viacep.com.br/ws/' + code + '/json/');
    if (!data.erro && data.localidade) return [data.logradouro, data.bairro, data.localidade, data.uf];
  } catch { /* Tenta o segundo serviço. */ }
  const data = await requestJSON('https://brasilapi.com.br/api/cep/v2/' + code);
  if (!data.city) throw Error('CEP não encontrado');
  return [data.street, data.neighborhood, data.city, data.state];
}

const locations = new Map();
let nextRequest = 0;
async function locateAddress([street, number, district, city, state, cep]) {
  const key = JSON.stringify([street, number, district, city, state, cep]);
  if (locations.has(key)) return locations.get(key);
  const base = {format:'jsonv2', countrycodes:'br', limit:1, city, state, street:(number + ' ' + street).trim()};
  const searches = [];
  if (cep.length === 8) searches.push({...base, postalcode:cep});
  searches.push(base);
  if (number) searches.push({...base, street});
  // Uma grafia alternativa precisa coincidir também com o bairro.
  const alternate = street.replace(/in\b/gi, 'im');
  const variant = {...base, street:(number + ' ' + alternate).trim()};
  if (alternate !== street && district) searches.push(variant);
  let completed = false;
  for (const query of searches) {
    const start = Math.max(Date.now(), nextRequest);
    nextRequest = start + 1100;
    await new Promise(resolve => setTimeout(resolve, start - Date.now()));
    try {
      const [match] = await requestJSON('https://nominatim.openstreetmap.org/search?' + new URLSearchParams(query));
      completed = true;
      if (query === variant && !match?.display_name.toLowerCase().split(', ').includes(district.toLowerCase())) continue;
      if (match && Number.isFinite(+match.lon) && Number.isFinite(+match.lat)) {
        const point = {coords:match.lon + ',' + match.lat, label:match.display_name};
        locations.set(key, point);
        return point;
      }
    } catch { break; }
  }
  if (!completed) throw Error('O mapa não respondeu. Tente calcular novamente em instantes.');
  throw Error('Não localizei ' + street + ' em ' + city + '. Confira o endereço e a UF.');
}

function validRoute(data) {
  return Array.isArray(data?.km) && data.km.length === 2 &&
    data.km.every(n => Number.isFinite(n) && n > 0) && Number.isFinite(data.minutes) && data.minutes > 0;
}

async function getRoute(points, progress) {
  for (const [street,,, city, state] of points) {
    if (!street || !city || state.length !== 2) throw Error('Confira endereço, cidade e UF dos dois pontos.');
  }
  progress('Buscando ida e volta…');
  if (globalThis.location?.protocol !== 'file:') {
    try {
      const data = await requestJSON('/rota', {
        method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(points)
      }, 20000);
      if (validRoute(data)) return data;
    } catch { /* Continua pelo navegador se o servidor estiver inacessível. */ }
  }

  progress('Localizando partida…');
  const a = await locateAddress(points[0]);
  progress('Localizando destino…');
  const b = await locateAddress(points[1]);
  if (a.coords === b.coords) throw Error('Os pontos coincidem no mapa. Confira os números e endereços.');
  progress('Calculando ida e volta…');
  return drive(a, b);
}

async function drive(a, b) {
  const path = '/route/v1/driving/' + [a.coords,b.coords,a.coords].join(';') +
    '?overview=false&radiuses=500;500;500';
  for (const base of ['https://router.project-osrm.org','https://routing.openstreetmap.de/routed-car']) {
    try {
      const data = await requestJSON(base + path);
      const legs = data.routes[0].legs;
      const result = {km:legs.map(item => item.distance / 1000),
        minutes:legs.reduce((sum, item) => sum + item.duration, 0) / 60,
        addresses:[a.label,b.label]};
      if (validRoute(result)) return result;
    } catch { /* Tenta o próximo servidor de rotas. */ }
  }
  throw Error('Não encontrei uma rota de carro entre os pontos. Verifique os endereços e tente novamente.');
}
if (typeof module !== 'undefined') module.exports = {getRoute, validRoute};
