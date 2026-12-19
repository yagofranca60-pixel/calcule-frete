import json
import time
import threading
import re
from datetime import date
from functools import lru_cache
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parent
ANP = "https://www.gov.br/anp/pt-br/assuntos/precos-e-defesa-da-concorrencia/precos/precos-revenda-e-de-distribuicao-combustiveis/shlp/semanal/semanal-brasil-desde-2013.xlsx"
CACHE = ROOT / ".precos.json"
PRODUCTS = {"GASOLINA COMUM": "gasolina", "OLEO DIESEL": "diesel",
            "OLEO DIESEL S10": "s10", "ETANOL HIDRATADO": "etanol"}
price_lock = threading.Lock()
map_lock = threading.Lock()
last_call = 0
retry_after = 0


def download(url, timeout=10):
    req = Request(url, headers={"User-Agent": "CalculeFrete/1.0 (+https://github.com/yagofranca60-pixel/calcule-frete)"})
    with urlopen(req, timeout=timeout) as response:
        return response.read()


def extract_prices(data):
    workbook = load_workbook(BytesIO(data), read_only=True, data_only=True)
    weeks = {}
    for row in workbook.active.values:
        start, end, product, _, _, price = row[:6]
        if product in PRODUCTS and isinstance(end, date) and isinstance(price, (float, int)) and price > 0:
            key = (start.date().isoformat(), end.date().isoformat())
            weeks.setdefault(key, {})[PRODUCTS[product]] = price
    workbook.close()
    start, end = max(key for key, prices in weeks.items() if len(prices) == len(PRODUCTS))
    return dict(start=start, end=end, prices=weeks[start, end])


def fuel():
    global retry_after
    with price_lock:
        cached = None
        try:
            cached = json.loads(CACHE.read_text())
            if time.time() - CACHE.stat().st_mtime < 86400:
                return cached
        except (OSError, ValueError):
            pass
        if time.time() >= retry_after:
            try:
                current = extract_prices(download(ANP, 25))
                CACHE.write_text(json.dumps(current))
                return current
            except Exception:
                retry_after = time.time() + 900
        if cached:
            return dict(cached, stale=True)
        raise ValueError("ANP indisponível. Informe o preço do litro.")


def map_request(url):
    global last_call
    with map_lock:
        time.sleep(max(0, last_call + 1.1 - time.monotonic()))
        last_call = time.monotonic()
        return json.loads(download(url))


@lru_cache(maxsize=128)
def locate(street, number, district, city, state, cep):
    if not street or not city or len(state) != 2:
        raise ValueError("Preencha endereço, cidade e UF nos dois pontos.")
    base = dict(format="jsonv2", countrycodes="br", limit=1, city=city, state=state,
                street=f"{number} {street}".strip())
    queries = [dict(base, postalcode=cep)] if cep else []
    queries.append(base)
    alternate = re.sub(r"in\b", "im", street, flags=re.IGNORECASE)
    variant = dict(base, street=f"{number} {alternate}".strip())
    if alternate != street and district:
        queries.append(variant)
    for query in queries:
        matches = map_request("https://nominatim.openstreetmap.org/search?" + urlencode(query))
        if matches:
            point = matches[0]
            if query is variant and district.casefold() not in point["display_name"].casefold().split(", "):
                continue
            return f'{float(point["lon"])},{float(point["lat"])}', point["display_name"]
    raise ValueError(f"Endereço não localizado em {city}. Confira os dados.")


@lru_cache(maxsize=128)
def route(a, b):
    if a == b:
        raise ValueError("Os pontos coincidem. Verifique os números.")
    url = f"https://router.project-osrm.org/route/v1/driving/{a};{b};{a}?overview=false&radiuses=500;500;500"
    legs = map_request(url)["routes"][0]["legs"]
    if len(legs) != 2 or any(item["distance"] <= 0 for item in legs):
        raise ValueError("Não foi possível determinar os dois trajetos.")
    return dict(km=[item["distance"] / 1000 for item in legs],
                minutes=sum(item["duration"] for item in legs) / 60)


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT / "public"), **kwargs)

    def respond(self, data, status=200):
        payload = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self):
        if self.path != "/precos":
            return super().do_GET()
        try:
            self.respond(fuel())
        except ValueError as error:
            self.respond(dict(error=str(error)), 503)

    def do_POST(self):
        if self.path != "/rota" or self.headers.get("Content-Type") != "application/json":
            return self.send_error(400)
        try:
            size = int(self.headers.get("Content-Length", 0))
            if not 0 < size <= 4096:
                return self.send_error(400)
            points = json.loads(self.rfile.read(size))
            origin, destination = points
            a, start = locate(*origin)
            b, end = locate(*destination)
            self.respond(dict(**route(a, b), addresses=[start, end]))
        except ValueError as error:
            self.respond(dict(error=str(error)), 422)
        except Exception:
            self.respond(dict(error="Rota indisponível. Tente novamente."), 503)


if __name__ == "__main__":
    print("Abra http://127.0.0.1:8765")
    ThreadingHTTPServer(("127.0.0.1", 8765), Handler).serve_forever()
