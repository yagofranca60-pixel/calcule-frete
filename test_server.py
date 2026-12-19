import unittest
from datetime import datetime
from io import BytesIO
from unittest.mock import patch

from openpyxl import Workbook
from server import extract_prices, route, locate, PRODUCTS


class Tests(unittest.TestCase):
    @patch("server.map_request")
    def test_spelling_variant_requires_matching_district(self, request):
        match = dict(lon="-46.38", lat="-23.55", display_name="Rua Rolim, Parque, Cidade")
        request.side_effect = [[], [match], [], [match]]
        self.assertEqual(locate("Rua Rolin", "", "Parque", "Cidade", "SP", "")[1], match["display_name"])
        self.assertIn("Rua+Rolim", request.call_args.args[0])
        with self.assertRaises(ValueError):
            locate("Rua Rolin", "", "Centro", "Cidade", "SP", "")

    def test_latest_complete_week(self):
        workbook = Workbook()
        for day in (1, 8, 15):
            for product in PRODUCTS:
                if day == 15 and product == "OLEO DIESEL":
                    continue
                workbook.active.append([datetime(2026, 1, day), datetime(2026, 1, day + 6),
                                        product, 100, "R$/l", 5 + day / 100])
        data = BytesIO()
        workbook.save(data)
        result = extract_prices(data.getvalue())
        self.assertEqual(result["end"], "2026-01-14")
        self.assertEqual(result["prices"]["s10"], 5.08)

    @patch("server.map_request")
    def test_round_trip(self, request):
        request.return_value = {"routes": [{"legs": [{"distance": 1200, "duration": 120},
                                                     {"distance": 1500, "duration": 180}]}]}
        self.assertEqual(route("a", "b"), {"km": [1.2, 1.5], "minutes": 5})
        self.assertIn("/a;b;a?", request.call_args.args[0])
