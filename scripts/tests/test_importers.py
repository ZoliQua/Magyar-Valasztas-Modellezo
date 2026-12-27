"""Az importálók hálózat és adatbázis nélkül tesztelhető részei. Futtatás: python -m unittest discover scripts/tests"""

import sys
import unittest
from pathlib import Path

from bs4 import BeautifulSoup

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from common import normalize_party_name  # noqa: E402
from import_oevk_remap import contains, parse_polygon  # noqa: E402
from import_polls import expand_grid, identify_party_columns, parse_date, parse_party_values, prepare_after, NATIONAL_TABLE  # noqa: E402


class PartyNames(unittest.TestCase):
    def test_short_names_do_not_match_inside_longer_ones(self):
        for name in ("-", "", "NP", "NÉP", "SZP", "Normális Élet Pártja"):
            self.assertEqual(normalize_party_name(name), "other", name)

    def test_known_names(self):
        for name, expected in {
            "FIDESZ-KDNP": "fidesz_kdnp",
            "Kereszténydemokrata Néppárt": "fidesz_kdnp",
            "MSZP-EGYÜTT-DK-PM-MLP": "mszp",
            "MAGYAR SZOCIALISTA PÁRT-PÁRBESZÉD MAGYARORSZÁGÉRT PÁRT": "mszp",
            "DK-JOBBIK-MOMENTUM-MSZP-LMP-PÁRBESZÉD": "egyseges_ellenzek",
            "LMP – Zöldek": "lmp",
            "TISZA": "tisza",
        }.items():
            self.assertEqual(normalize_party_name(name), expected, name)


class PollTables(unittest.TestCase):
    HEADERS = ["Fieldwork date", "Polling firm", "Fidesz", "DK", "MSZP", "Dialogue", "LMP", "NP", "Others", "Lead"]

    def parse(self, html):
        rows = BeautifulSoup(f"<table>{html}</table>", "html.parser").find_all("tr")
        cols = identify_party_columns(self.HEADERS)
        return [parse_party_values(r, cols) for r in expand_grid(rows)]

    def test_merged_cell_does_not_shift_columns(self):
        [row] = self.parse("<tr><td>d</td><td>i</td><td>47</td><td colspan=3>8</td><td>1</td><td>2</td><td>3</td><td>9</td></tr>")
        self.assertEqual(row, {"fidesz_kdnp": 47, "dk_mszp_p": 8, "lmp": 1, "other": 5})

    def test_rowspan_is_carried_to_next_row(self):
        rows = self.parse(
            "<tr><td>d</td><td rowspan=2>i</td><td>50</td><td>8</td><td>1</td><td>1</td><td>1</td><td>2</td><td>3</td><td>9</td></tr>"
            "<tr><td>d</td><td>40</td><td>9</td><td>1</td><td>1</td><td>1</td><td>2</td><td>3</td><td>9</td></tr>")
        self.assertEqual(rows[1]["fidesz_kdnp"], 40)
        self.assertEqual(rows[1]["dk"], 9)

    def test_uninterpretable_merge_is_rejected(self):
        [row] = self.parse("<tr><td>d</td><td>i</td><td colspan=2>47</td><td>8</td><td>1</td><td>1</td><td>2</td><td>3</td><td>9</td></tr>")
        self.assertIsNone(row)


    def test_date_is_the_last_day_of_fieldwork(self):
        for text, expected in {
            "27–30 Mar 2026": "2026-03-30",
            "29 Nov-6 Dec 2024": "2024-12-06",
            "30 Dec 2025 – 6 Jan 2026[a]": "2026-01-06",
            "27 Mar 2026": "2026-03-27",
            "Sep 2023": "2023-09-15",
        }.items():
            self.assertEqual(parse_date(text), expected, text)

    def test_only_national_tables_are_used(self):
        for title in ("2026", "2022–2023", "2026 election period", "2024–2026"):
            self.assertTrue(NATIONAL_TABLE.match(title), title)
        for title in ("Budapest", "Seat projections", "Vas OEVK 2", "Coalition scenario polling"):
            self.assertFalse(NATIONAL_TABLE.match(title), title)

    def test_date_without_space_before_year(self):
        self.assertEqual(parse_date("27 Apr–2 May2026"), "2026-05-02")
        self.assertEqual(parse_date("18–20 Dec2026"), "2026-12-20")

    def test_after_election_basis(self):
        def poll(date, institute):
            return {"date": date, "institute": institute, "basis": "partvalaszto",
                    "sample_size": 1000, "affiliation": "kormanyparti", "parties": {}}
        result = prepare_after([
            poll("2026-04-11", "Medián"), poll("2026-04-20", "Medián"), poll("2026-05-02", "Medián"),
            poll("2026-10-16", "Nézőpont Intézet"), poll("2026-10-16", "Ismeretlen Intézet"),
        ])
        self.assertEqual([(p["date"], p["basis"]) for p in result], [
            ("2026-04-20", "partvalaszto"), ("2026-05-02", "biztos_partvalaszto"),
            ("2026-10-16", "partvalaszto"),
        ])
        self.assertTrue(all(p["affiliation"] is None for p in result))


class Geometry(unittest.TestCase):
    def test_point_in_polygon(self):
        square = parse_polygon("0 0,0 2,2 2,2 0")
        self.assertTrue(contains(square, 1, 1))
        self.assertFalse(contains(square, 3, 1))


if __name__ == "__main__":
    unittest.main()
