#!/usr/bin/env python3
"""
2018-as és 2022-es egyéni eredmények átszámolása a 2026-os OEVK-határokra.

Bemenet (mind NVI):
- szavazóköri egyéni jegyzőkönyvek: valasztasi_eredmenyek_1990-2024.zip
- 2026-os OEVK-k települései és poligonjai: oevk_adatok_{maz}.json
- 2022-es szavazóköri körzethatárok: vtr ogy2022 Szavkor-Topo-{maz}-{taz}.json

Módszer:
- 16 megyében a határok nem változtak: az összeg a hivatalos OEVK-eredmény.
- Budapest, Pest, Fejér, Csongrád-Csanád: szavazókörönkénti újraösszegzés.
  - Egy OEVK-ba tartozó település: közvetlenül.
  - Megosztott település: a 2022-es szavazókör poligonja melyik 2026-os OEVK-ba esik
    (területi többség). A szavazókörök sorszáma NEM használható, mert átszámozták őket.
  - 2018: a 2022-es besorolás azonos sorszámmal; ahol 2018 és 2022 között is átszámoztak
    (Bp. VII. és XI.), ott a régi OEVK-részen belüli 2022-es arányok szerint osztjuk szét.

Az eredmény SZÁRMAZTATOTT adat (oevk_base_results); az oevk_results szavazatai nem
változnak, csak a megváltozott határú körzetek hibás oevk_id_2026 párosítása törlődik.

Futtatás: cd scripts && python import_oevk_remap.py   (az import_elections.py után)
"""

import io
import json
import zipfile
from collections import defaultdict

from common import DOWNLOAD_DIR, download_file, ensure_schema, get_db, log

CHANGED_COUNTIES = {"01", "06", "07", "14"}
RENUMBERED_2018 = {("01", "007"), ("01", "011")}
ARCHIVE = "valasztasi_eredmenyek_1990-2024.zip"
TOPO_URL = "https://vtr.valasztas.hu/ogy2022/data/04022333/ver/{maz}/Szavkor-Topo-{maz}-{taz}.json"
GRID = 24  # mintavételi rács szavazókörönként


def parse_polygon(text: str) -> list[tuple[float, float]]:
    return [tuple(map(float, p.split())) for p in (text or "").split(",") if p.strip()]


def contains(poly: list[tuple[float, float]], y: float, x: float) -> bool:
    inside = False
    j = len(poly) - 1
    for i in range(len(poly)):
        yi, xi = poly[i]
        yj, xj = poly[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside


def read_precincts(year: int) -> list[dict]:
    """Szavazóköri egyéni eredmények a megváltozott megyékből."""
    import openpyxl

    with zipfile.ZipFile(DOWNLOAD_DIR / ARCHIVE) as outer:
        inner = zipfile.ZipFile(io.BytesIO(outer.read(f"valasztasi_eredmenyek_1990-2024/{year}_parlamenti.zip")))
    name = next(n for n in inner.namelist() if n.endswith("Egyéni_szavazás_szkjkv.xlsx"))
    sheet = openpyxl.load_workbook(io.BytesIO(inner.read(name)), read_only=True).worksheets[0]
    rows = sheet.iter_rows(values_only=True)
    col = {h: i for i, h in enumerate(next(rows)) if h}
    precincts: list[dict] = []
    for r in rows:
        if not r[0]:
            continue
        if str(r[0]).endswith("F"):
            precincts.append({
                "maz": r[col["MEGYEKÓD"]], "oevk": r[col["OEVK"]], "taz": r[col["TELEPÜLÉS_SORSZÁM"]],
                "szk": r[col["SZAVAZÓKÖR"]], "votes": {},
            })
        else:
            precincts[-1]["votes"][r[col["JELÖLT"]]] = int(r[col["SZAVAZAT"]] or 0)
    return [p for p in precincts if p["maz"] in CHANGED_COUNTIES]


def load_2026_districts():
    """(maz, taz) → OEVK a teljes településekre, és a megosztott települések OEVK-poligonjai."""
    whole: dict[tuple, str] = {}
    split: dict[tuple, dict[str, list]] = defaultdict(dict)
    for maz in sorted(CHANGED_COUNTIES):
        data = json.loads((DOWNLOAD_DIR / f"oevk_adatok_{maz}.json").read_text(encoding="utf-8"))
        for e in data["list"]:
            for t in e["telepulesek"]:
                if t["teljes_tel"] == "I":
                    whole[(maz, t["taz"])] = e["oevk"]
                else:
                    split[(maz, t["taz"])][e["oevk"]] = parse_polygon(e["oevk_poligon"])
    return whole, split


def assign_precincts_2022(split) -> dict[tuple, str]:
    """2022-es szavazókör → 2026-os OEVK, területi többség alapján."""
    result: dict[tuple, str] = {}
    uncertain = 0
    for (maz, taz), districts in split.items():
        path = download_file(TOPO_URL.format(maz=maz, taz=taz), f"Szavkor-Topo-{maz}-{taz}.json")
        topo = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(topo, dict):
            topo = topo.get("list") or next(v for v in topo.values() if isinstance(v, list))
        for s in topo:
            poly = parse_polygon(s.get("poligon", ""))
            if not poly:
                continue
            ys, xs = [p[0] for p in poly], [p[1] for p in poly]
            hits: dict[str, int] = defaultdict(int)
            total = 0
            for i in range(GRID):
                for j in range(GRID):
                    y = min(ys) + (i + 0.5) * (max(ys) - min(ys)) / GRID
                    x = min(xs) + (j + 0.5) * (max(xs) - min(xs)) / GRID
                    if contains(poly, y, x):
                        total += 1
                        for oevk, dpoly in districts.items():
                            if contains(dpoly, y, x):
                                hits[oevk] += 1
                                break
            if hits:
                best = max(sorted(hits), key=lambda k: hits[k])
                result[(maz, taz, s["szk"])] = best
                uncertain += hits[best] / total < 0.9
    log.info(f"  {len(result)} szavazókör besorolva, ebből {uncertain} határon átnyúló (területi többséggel)")
    return result


def candidate_parties(conn, year: int, precincts: list[dict]) -> dict[tuple, str]:
    """
    (maz, régi OEVK, jelölt) → párt. A jelöltet a szavazóköri összegének a hivatalos
    OEVK-eredménnyel való PONTOS egyezése azonosítja, így ez egyben adatellenőrzés is.
    """
    totals: dict[tuple, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    for p in precincts:
        for cand, v in p["votes"].items():
            totals[(p["maz"], p["oevk"])][cand] += v
    mapping: dict[tuple, str] = {}
    for (maz, oevk), cands in totals.items():
        official: dict[int, set[str]] = defaultdict(set)
        rows = conn.execute(
            "SELECT party_id, votes FROM oevk_results WHERE election_year = ? AND oevk_id = ?",
            (year, f"{maz}_{oevk}")).fetchall()
        for party, votes in rows:
            official[votes].add(party)
        if sum(cands.values()) != sum(r[1] for r in rows):
            raise ValueError(f"{year} {maz}_{oevk}: szavazóköri összeg {sum(cands.values())} "
                             f"≠ hivatalos {sum(r[1] for r in rows)}")
        for cand, v in cands.items():
            parties = official.get(v)
            if v == 0:
                continue  # visszalépett jelölt
            if not parties or len(parties) != 1:
                raise ValueError(f"{year} {maz}_{oevk} {cand}: nem azonosítható ({v} szavazat, {parties})")
            mapping[(maz, oevk, cand)] = next(iter(parties))
    return mapping


def remap(year: int, precincts, parties, whole, split, assign, weights):
    """2026-os OEVK → párt → szavazat."""
    out: dict[str, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    for p in precincts:
        key = (p["maz"], p["taz"])
        total = sum(p["votes"].values())
        if total == 0:
            continue
        if key in whole:
            shares = {whole[key]: 1.0}
        elif year == 2018 and key in RENUMBERED_2018:
            shares = weights[(*key, p["oevk"])]
        elif (*key, p["szk"]) in assign:
            shares = {assign[(*key, p["szk"])]: 1.0}
        elif p["oevk"] in split[key]:
            # Terület nélküli (pl. átjelentkezőket fogadó) szavazókör: marad a régi sorszámú OEVK-ban
            log.warning(f"  {year} {'_'.join(key)}/{p['szk']}: nincs poligon, {total} szavazat → {p['maz']}_{p['oevk']}")
            shares = {p["oevk"]: 1.0}
        else:
            raise ValueError(f"{year}: be nem sorolható szavazókör {key} {p['szk']}")
        for cand, v in p["votes"].items():
            if v:
                for oevk, w in shares.items():
                    out[f"{p['maz']}_{oevk}"][parties[(p["maz"], p["oevk"], cand)]] += v * w
    return out


def main():
    conn = get_db()
    ensure_schema(conn)
    whole, split = load_2026_districts()
    assign = assign_precincts_2022(split)
    precincts = {y: read_precincts(y) for y in (2022, 2018)}

    # A 2018–2022 között átszámozott kerületek súlyai: régi OEVK-rész → 2026-os OEVK
    weights: dict[tuple, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    for p in precincts[2022]:
        target = assign.get((p["maz"], p["taz"], p["szk"]))
        if (p["maz"], p["taz"]) in RENUMBERED_2018 and target:
            weights[(p["maz"], p["taz"], p["oevk"])][target] += sum(p["votes"].values())
    for w in weights.values():
        s = sum(w.values())
        for k in w:
            w[k] /= s

    definitions = {r[0] for r in conn.execute("SELECT oevk_id FROM oevk_definitions WHERE valid_from = 2026")}
    with conn:
        for year in (2018, 2022):
            parties = candidate_parties(conn, year, precincts[year])
            remapped = remap(year, precincts[year], parties, whole, split, assign, weights)
            conn.execute("DELETE FROM oevk_base_results WHERE election_year = ?", (year,))
            rows: dict[str, tuple[str, dict[str, int]]] = {
                o: ("ujraszamolt", {k: round(v) for k, v in ps.items()}) for o, ps in remapped.items()}
            for oevk, party, votes in conn.execute(
                    "SELECT oevk_id, party_id, SUM(votes) FROM oevk_results WHERE election_year = ? GROUP BY 1, 2",
                    (year,)).fetchall():
                if oevk[:2] not in CHANGED_COUNTIES:
                    rows.setdefault(oevk, ("hivatalos", {}))[1][party] = votes
            if set(rows) != definitions:
                raise ValueError(f"{year}: eltérő OEVK-készlet: {sorted(set(rows) ^ definitions)}")
            for oevk, (method, ps) in rows.items():
                total = sum(ps.values())
                conn.executemany(
                    "INSERT INTO oevk_base_results VALUES (?, ?, ?, ?, ?, ?)",
                    [(year, oevk, party, v, round(v / total * 100, 4), method) for party, v in ps.items() if v])
            base = conn.execute("SELECT SUM(votes) FROM oevk_base_results WHERE election_year = ?", (year,)).fetchone()[0]
            orig = conn.execute("SELECT SUM(votes) FROM oevk_results WHERE election_year = ?", (year,)).fetchone()[0]
            log.info(f"  {year}: 106 OEVK, {base} szavazat (hivatalos: {orig}, kerekítési eltérés: {base - orig})")
            if abs(base - orig) > 200:
                raise ValueError(f"{year}: szavazatvesztés az átszámoláskor")
            # A megváltozott határú körzetek sorszám szerinti párosítása téves volt
            marks = ",".join("?" * len(CHANGED_COUNTIES))
            conn.execute(
                f"UPDATE oevk_results SET oevk_id_2026 = NULL WHERE election_year = ? AND substr(oevk_id, 1, 2) IN ({marks})",
                (year, *sorted(CHANGED_COUNTIES)))
    conn.execute("VACUUM")
    conn.close()
    log.info("Kész!")


if __name__ == "__main__":
    main()
