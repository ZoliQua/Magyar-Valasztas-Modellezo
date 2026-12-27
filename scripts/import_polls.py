#!/usr/bin/env python3
"""
Közvélemény-kutatások scraping-je az angol Wikipediáról és importálása.

Két forrásoldal, a 2026. április 12-i választás előtti és utáni kutatásokkal:
- https://en.wikipedia.org/wiki/Opinion_polling_for_the_2026_Hungarian_parliamentary_election
- https://en.wikipedia.org/wiki/Opinion_polling_for_the_2030_Hungarian_parliamentary_election

Futtatás:
    cd scripts && python import_polls.py            # mindkét időszak
    python import_polls.py --elott | --utan         # csak az egyik
    python import_polls.py --cached                 # letöltés nélkül, a gyorsítótárból
"""

import re
import sys
from bs4 import BeautifulSoup
from common import ensure_schema, get_db, log, download_file

WIKI_URL = "https://en.wikipedia.org/wiki/Opinion_polling_for_the_2026_Hungarian_parliamentary_election"

# A 2026-os választás utáni kutatások (a következő választás oldala)
WIKI_URL_AFTER = "https://en.wikipedia.org/wiki/Opinion_polling_for_the_2030_Hungarian_parliamentary_election"
ELECTION_DAY = "2026-04-12"

# A forrás szerint: "percentage of party voters ... undecided responses are removed",
# azaz a bizonytalanok nélküli, pártválasztó bázis.
BASIS = "partvalaszto"

# A választás utáni oldal minden sort egységesen "party voters"-ként közöl, de az intézetek
# saját közleményei szerint a legtöbb szám a szűkebb, biztos szavazó pártválasztó bázisra
# vonatkozik (ellenőrizve: 2026. december). Ismeretlen intézetnél nem találgatunk: a sor
# kimarad, amíg a bázisát az eredeti közleményből fel nem vesszük ide.
BASIS_AFTER: dict[str, str] = {
    "Medián": "biztos_partvalaszto",
    "Závecz Research": "biztos_partvalaszto",
    "Publicus": "biztos_partvalaszto",
    "Republikon Intézet": "biztos_partvalaszto",
    "21 Kutatóközpont": "biztos_partvalaszto",
    "Europion": "biztos_partvalaszto",
    "IDEA Intézet": "biztos_partvalaszto",
    # Az intézet a teljes népességet közli; a forrás ebből számolja a bizonytalanok nélküli arányt
    "Nézőpont Intézet": "partvalaszto",
}

# Kivételek: (utolsó felmérési nap, intézet) → eltérés a forrásoldaltól, az eredeti közlemény alapján
OVERRIDES_AFTER: dict[tuple[str, str], dict] = {
    # HVG, 2026.04.22.: a 66% a "pártot választani tudók" körében mért érték
    ("2026-04-20", "Medián"): {"basis": "partvalaszto"},
    # publicus.hu: "1001 fős telefonos felmérés" (a Wikipedián 1006)
    ("2026-10-16", "Publicus"): {"sample_size": 1001},
}

# Oszlopfejlécek → parties.id leképezés
HEADER_PARTY_MAP: dict[str, str] = {
    "fidesz": "fidesz_kdnp",
    "fidesz-kdnp": "fidesz_kdnp",
    "fidesz–kdnp": "fidesz_kdnp",
    "tisza": "tisza",
    "dk": "dk",
    "mi hazánk": "mi_hazank",
    "mi hazank": "mi_hazank",
    "mh": "mi_hazank",
    "mi hazánk mozgalom": "mi_hazank",
    "mkkp": "mkkp",
    "mszp": "mszp",
    "momentum": "other",
    "mm": "other",
    "jobbik": "jobbik",
    "lmp": "lmp",
    "dialogue": "other",
    "párbeszéd": "other",
    "mmm": "other",
    "others": "other",
    "other": "other",
    "lead": "_lead",
}

# Intézet név normalizálás
INSTITUTE_NORMALIZE: dict[str, str] = {
    "median": "Medián",
    "medián": "Medián",
    "závecz": "Závecz Research",
    "závecz research": "Závecz Research",
    "zavecz research": "Závecz Research",
    "zavecz": "Závecz Research",
    "nézőpont": "Nézőpont Intézet",
    "nezopont": "Nézőpont Intézet",
    "nézőpont intézet": "Nézőpont Intézet",
    "idea": "IDEA Intézet",
    "idea intézet": "IDEA Intézet",
    "publicus": "Publicus",
    "republikon": "Republikon Intézet",
    "republikon intézet": "Republikon Intézet",
    "századvég": "Századvég",
    "szazadveg": "Századvég",
    "iránytű": "Iránytű Intézet",
    "iránytu": "Iránytű Intézet",
    "iránytű intézet": "Iránytű Intézet",
    "iránytű institute": "Iránytű Intézet",
    "21 kutatóközpont": "21 Kutatóközpont",
    "21. század": "21. Század Intézet",
    "xxi. század": "21. Század Intézet",
    "xxi. szazad": "21. Század Intézet",
    "alapjogokért központ": "Alapjogokért Központ",
    "alapjogokert kozpont": "Alapjogokért Központ",
    "real-pr 93": "Real-PR 93",
    "policy solutions": "Policy Solutions",
    "tárki": "TÁRKI",
    "tarki": "TÁRKI",
}


def normalize_institute(name: str) -> str:
    lower = name.strip().lower()
    return INSTITUTE_NORMALIZE.get(lower, name.strip())


def parse_pct(text: str) -> float | None:
    """Szám kinyerése cellából (pl. '35', '35.5', '35%', '–')."""
    text = text.strip().replace("–", "").replace("—", "").replace("-", "").replace("%", "")
    text = re.sub(r"\[.*?\]", "", text)  # [citation] eltávolítása
    text = text.strip()
    if not text:
        return None
    try:
        return float(text)
    except ValueError:
        return None


def parse_date(text: str) -> str | None:
    """Dátum kinyerése (EN formátum: '27-30 Mar 2026', '7-13 Jan 2026')."""
    text = re.sub(r"\[.*?\]", "", text).strip()

    months = {
        "jan": "01", "feb": "02", "mar": "03", "apr": "04",
        "may": "05", "jun": "06", "jul": "07", "aug": "08",
        "sep": "09", "oct": "10", "nov": "11", "dec": "12",
        "january": "01", "february": "02", "march": "03", "april": "04",
        "june": "06", "july": "07", "august": "08",
        "september": "09", "october": "10", "november": "11", "december": "12",
    }

    # "27-30 Mar 2026", "27 Mar 2026", "30 Dec 2025 – 6 Jan 2026": a felmérés utolsó napja
    for day, month_name, year in reversed(re.findall(r"(\d{1,2})\s*([^\W\d]+)\s*(\d{4})", text)):
        month = months.get(month_name.lower())
        if month:
            return f"{year}-{month}-{day.zfill(2)}"

    # "Mar 2026" (csak hónap)
    match = re.search(r"(\w+)\s+(\d{4})", text)
    if match:
        month_name = match.group(1).lower()
        year = match.group(2)
        month = months.get(month_name)
        if month:
            return f"{year}-{month}-15"  # hónap közepe

    # "2026-03-20"
    match = re.search(r"(\d{4})-(\d{2})-(\d{2})", text)
    if match:
        return match.group(0)

    return None


def parse_sample_size(text: str) -> int | None:
    text = re.sub(r"\[.*?\]", "", text).strip().replace(",", "").replace(" ", "")
    match = re.search(r"(\d+)", text)
    if match:
        return int(match.group(1))
    return None


JOINT_DK_LIST = "dk_mszp_p"

# Az országos táblák címe: "2026", "2022–2023" stb. (2026 áprilisa előtt: "2026 election period")
NATIONAL_TABLE = re.compile(r"^(20\d\d|20\d\d[–-]20\d\d|2026 election period)$")


def expand_grid(rows: list) -> list[list[tuple[str, int]]]:
    """
    HTML sorok kiterítése teljes ráccsá a rowspan/colspan figyelembevételével.
    Minden cella (szöveg, cella-azonosító): az összevont cella minden általa lefedett
    oszlopban ugyanazzal az azonosítóval szerepel, így nem csúsznak el az oszlopok.
    """
    grid: list[list[tuple[str, int]]] = []
    pending: dict[int, tuple[int, tuple[str, int]]] = {}  # oszlop → (hátralévő sor, cella)
    cell_id = 0
    for row in rows:
        out: list[tuple[str, int]] = []
        cells = iter(row.find_all(["td", "th"]))
        while True:
            col = len(out)
            if col in pending:
                left, cell = pending.pop(col)
                if left > 1:
                    pending[col] = (left - 1, cell)
                out.append(cell)
                continue
            c = next(cells, None)
            if c is None:
                break
            cell_id += 1
            cell = (c.get_text(strip=True), cell_id)
            rowspan = int(c.get("rowspan") or 1)
            for i in range(int(c.get("colspan") or 1)):
                out.append(cell)
                if rowspan > 1:
                    pending[col + i] = (rowspan - 1, cell)
        grid.append(out)
    return grid


def identify_party_columns(headers: list[str]) -> dict[int, str]:
    """
    Fejléc szövegek alapján pártonkénti oszlop-leképezés. Az első pártoszlop és a
    "Lead" közötti, külön nem követett pártok (pl. NP, 2RK) az "other"-be tartoznak.
    """
    party_cols: dict[int, str] = {}
    for i, h in enumerate(headers):
        lower = h.strip().lower()
        party_id = next((pid for key, pid in HEADER_PARTY_MAP.items() if key in lower), None)
        if party_id == "_lead":
            break
        if party_id:
            party_cols[i] = party_id
        elif party_cols:
            party_cols[i] = "other"
    return party_cols


def parse_party_values(row: list[tuple[str, int]], party_cols: dict[int, str]) -> dict[str, float] | None:
    """
    Egy kutatás pártértékei. Az "other"-be sorolt oszlopok összeadódnak.
    Összevont cella csak a DK–MSZP–Párbeszéd közös listánál értelmezhető;
    más összevont értéknél None (a sort kihagyjuk, nem találgatunk).
    """
    by_cell: dict[int, list[int]] = {}
    for col in party_cols:
        by_cell.setdefault(row[col][1], []).append(col)
    parties: dict[str, float] = {}
    for cols in by_cell.values():
        pct = parse_pct(row[cols[0]][0])
        if pct is None:
            continue
        if len(cols) == 1:
            party_id = party_cols[cols[0]]
        elif sorted(party_cols[c] for c in cols) == ["dk", "mszp", "other"]:
            party_id = JOINT_DK_LIST
        else:
            return None
        parties[party_id] = round(parties.get(party_id, 0) + pct, 2)
    return parties


def normalize_affiliation(text: str) -> str | None:
    """Affiliation normalizálás: 'Government' → 'kormanyparti', 'Independent/opposition' → 'fuggetlen'"""
    lower = text.strip().lower()
    if not lower:
        return None
    if "government" in lower or "kormány" in lower:
        return "kormanyparti"
    if "independent" in lower or "opposition" in lower or "függet" in lower or "ellenzék" in lower:
        return "fuggetlen"
    return None


# Ismert intézetek → affiliation fallback (Wikipedia alapján)
KNOWN_AFFILIATIONS: dict[str, str] = {
    "Medián": "fuggetlen",
    "Závecz Research": "fuggetlen",
    "IDEA Intézet": "fuggetlen",
    "Publicus": "fuggetlen",
    "Republikon Intézet": "fuggetlen",
    "21 Kutatóközpont": "fuggetlen",
    "Iránytű Intézet": "fuggetlen",
    "Minerva": "fuggetlen",
    "Forrás Társadalomkutató": "fuggetlen",
    "Vox Populi": "fuggetlen",
    "Policy Solutions": "fuggetlen",
    "TÁRKI": "fuggetlen",
    "taktikaiszavazas.hu": "fuggetlen",
    "Választási földrajz": "fuggetlen",
    "Nézőpont Intézet": "kormanyparti",
    "Magyar Társadalomkutató": "kormanyparti",
    "Alapjogokért Központ": "kormanyparti",
    "21. Század Intézet": "kormanyparti",
    "Századvég": "kormanyparti",
    "Real-PR 93": "kormanyparti",
    "McLaughlin & Associates": "kormanyparti",
}


def scrape_en_wiki(url: str = WIKI_URL, filename: str = "wiki_polls_2026_en.html") -> list[dict]:
    """Angol Wikipedia közvélemény-kutatási táblázatok scraping-je."""
    log.info("Angol Wikipedia oldal letöltése...")
    # --cached: a korábban letöltött oldalból dolgozik (reprodukálható újraimport)
    path = download_file(url, filename, force="--cached" not in sys.argv)

    with open(path, "r", encoding="utf-8") as f:
        html = f.read()

    soup = BeautifulSoup(html, "lxml")
    tables = soup.find_all("table", class_="wikitable")
    log.info(f"  {len(tables)} wikitable találva")

    all_polls: list[dict] = []
    # Intézet → affiliation leképezés (Table 1-ből), később alkalmazzuk a többi táblára is
    institute_affiliation: dict[str, str] = {}

    for table_idx, table in enumerate(tables):
        # Csak az országos pártpreferencia-táblák: a koalíciós forgatókönyvek, a
        # mandátumbecslések és a helyi (budapesti) mérések nem országos százalékok.
        heading = table.find_previous(["h2", "h3", "h4"])
        title = heading.get_text(strip=True) if heading else ""
        if not NATIONAL_TABLE.match(re.sub(r"\[.*?\]", "", title).strip()):
            continue

        rows = table.find_all("tr")
        if len(rows) < 3:
            continue

        # Fejléc — keresünk th elemeket, beleértve a többsoros fejlécet
        header_texts: list[str] = []
        for row in rows[:3]:  # max 3 fejléc sor
            ths = row.find_all(["th"])
            if len(ths) > 3:
                for th in ths:
                    # Gyűjtsük össze az összes szöveget: visible text + link title + abbr title
                    texts = []
                    for a_tag in th.find_all("a"):
                        t = a_tag.get("title", "")
                        if t:
                            texts.append(t)
                    for abbr in th.find_all("abbr"):
                        t = abbr.get("title", "")
                        if t:
                            texts.append(t)
                    visible = th.get_text(strip=True)
                    if visible:
                        texts.append(visible)
                    text = " ".join(texts) if texts else visible
                    colspan = int(th.get("colspan", 1))
                    header_texts.extend([text] * colspan)
                break

        if len(header_texts) < 5:
            continue

        # Párt oszlopok azonosítása
        party_cols = identify_party_columns(header_texts)
        if len(party_cols) < 2:
            continue

        # Dátum, intézet, mintaméret, affiliation oszlopok keresése
        date_col = None
        institute_col = None
        sample_col = None
        affiliation_col = None
        for i, h in enumerate(header_texts):
            lower = h.lower()
            if date_col is None and ("date" in lower or "fieldwork" in lower or "felmér" in lower):
                date_col = i
            elif institute_col is None and ("firm" in lower or "polling" in lower or "institut" in lower or "kutat" in lower):
                institute_col = i
            elif sample_col is None and ("sample" in lower or "minta" in lower or "size" in lower):
                sample_col = i
            elif affiliation_col is None and ("affiliation" in lower or "client" in lower):
                affiliation_col = i

        if date_col is None:
            date_col = 0
        if institute_col is None:
            institute_col = 1

        log.info(f"  Tábla #{table_idx}: {len(party_cols)} párt: {list(party_cols.values())}, {len(rows)} sor")

        # Adatsorok
        for tr, row in list(zip(rows, expand_grid(rows)))[2:]:
            if len(row) != len(header_texts):
                continue
            cell_texts = [text for text, _ in row]

            # Dátum
            date_text = cell_texts[date_col] if date_col < len(cell_texts) else ""
            poll_date = parse_date(date_text)
            if not poll_date:
                continue

            # "2022 National Election" skip
            if "election" in date_text.lower() or "választás" in date_text.lower():
                continue

            # Intézet
            inst_text = cell_texts[institute_col] if institute_col < len(cell_texts) else ""
            institute = normalize_institute(inst_text)
            if not institute or len(institute) < 2:
                continue
            # Szűrés: ha az intézet név dátum-szerű (pl. "12 Sep 2025"), kihagyjuk
            if re.match(r"^\d+\s+\w+\s+\d{4}", institute):
                continue
            # "Election" sorok kihagyása
            if "election" in institute.lower():
                continue

            # Affiliation (csak a Table 1-ben szerepel direkt módon)
            affiliation = None
            if affiliation_col is not None and affiliation_col < len(cell_texts):
                affiliation = normalize_affiliation(cell_texts[affiliation_col])
                if affiliation:
                    institute_affiliation[institute] = affiliation

            # Ha nincs direkt affiliation, próbáljuk a korábban gyűjtött leképezésből
            if not affiliation:
                affiliation = institute_affiliation.get(institute)
            # Végső fallback: ismert intézetek listájából
            if not affiliation:
                affiliation = KNOWN_AFFILIATIONS.get(institute)

            # Mintaméret
            sample_size = None
            if sample_col and sample_col < len(cell_texts):
                sample_size = parse_sample_size(cell_texts[sample_col])

            # Pártadatok
            parties = parse_party_values(row, party_cols)
            if parties is None:
                log.warning(f"  Kihagyva (értelmezhetetlen összevont cella): {poll_date} {institute}")
                continue
            total = sum(parties.values())
            if parties and not 90 <= total <= 110:
                log.warning(f"  Kihagyva (összeg {total:.1f}%): {poll_date} {institute} {parties}")
                continue

            if len(parties) >= 2:
                all_polls.append({
                    "date": poll_date,
                    "institute": institute,
                    "basis": BASIS,
                    "sample_size": sample_size,
                    "affiliation": affiliation,
                    "parties": parties,
                    "reference_url": external_link(tr),
                })

    return all_polls


def external_link(tr) -> str | None:
    """A kutatás eredeti közleményének linkje (az intézet nevére tett külső hivatkozás)."""
    for a in tr.find_all("a", class_="external", href=True):
        if a["href"].startswith(("https://", "http://")):
            return a["href"]
    return None


def prepare_after(polls: list[dict]) -> list[dict]:
    """
    A választás utáni sorok bázisának és kivételeinek beállítása. A választás előtti
    "kormánypárti / független" besorolás a kormányváltás után félrevezető, ezért üres.
    """
    result = []
    for poll in polls:
        if poll["date"] <= ELECTION_DAY:
            continue
        basis = BASIS_AFTER.get(poll["institute"])
        if basis is None:
            log.warning(f"  Kihagyva (ismeretlen bázisú intézet, vedd fel a BASIS_AFTER-be): "
                        f"{poll['date']} {poll['institute']}")
            continue
        result.append({**poll, "basis": basis, "affiliation": None,
                       **OVERRIDES_AFTER.get((poll["date"], poll["institute"]), {})})
    return result


def import_polls_to_db(polls: list[dict], source_url: str = WIKI_URL):
    """Adatok importálása az adatbázisba; csak az adott forrásoldal korábbi sorait cseréli."""
    conn = get_db()
    ensure_schema(conn)

    conn.execute("DELETE FROM polls WHERE source_url = ?", (source_url,))

    inserted = 0
    skipped = 0

    seen: set[tuple[str, str]] = set()
    for poll in sorted(polls, key=lambda p: "tisza" not in p["parties"]):
        # Egy kutatás (dátum + intézet) egyszer szerepel, a változatokat nem keverjük.
        # Alternatív forgatókönyveknél az a változat marad, amelyikben a Tisza is szerepel.
        key = (poll["date"], poll["institute"])
        if key in seen:
            skipped += len(poll["parties"])
            continue
        seen.add(key)
        for party_id, pct in poll["parties"].items():
            exists = conn.execute(
                "SELECT id FROM polls WHERE poll_date = ? AND institute = ? AND party_id = ? AND basis = ?",
                (poll["date"], poll["institute"], party_id, poll["basis"])
            ).fetchone()

            if exists:
                skipped += 1
                continue

            conn.execute(
                """INSERT INTO polls
                   (poll_date, institute, basis, party_id, support_pct, affiliation, sample_size, margin_of_error, source_url, reference_url)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (poll["date"], poll["institute"], poll["basis"], party_id, pct,
                 poll.get("affiliation"), poll.get("sample_size"), None, source_url,
                 poll.get("reference_url"))
            )
            inserted += 1

    conn.commit()

    # Statisztika
    total = conn.execute("SELECT COUNT(*) FROM polls").fetchone()[0]
    parties = conn.execute(
        "SELECT party_id, COUNT(*), ROUND(AVG(support_pct),1) FROM polls GROUP BY party_id ORDER BY AVG(support_pct) DESC"
    ).fetchall()
    log.info(f"  Adatbázisban összesen: {total} kutatási adat")
    for p in parties:
        log.info(f"    {p[0]}: {p[1]} adat, átl. {p[2]}%")

    conn.close()
    return inserted, skipped


def run(label: str, polls: list[dict], source_url: str) -> None:
    log.info(f"  {label}: {len(polls)} kutatási rekord kinyerve")
    if not polls:
        log.warning("Nem sikerült kutatási adatokat kinyerni!")
        return
    for p in polls[:3]:
        log.info(f"  Példa: {p['date']} | {p['institute']} | {p['parties']}")
    inserted, skipped = import_polls_to_db(polls, source_url)
    log.info(f"  {inserted} új adat importálva, {skipped} duplikátum kihagyva")


def main():
    log.info("=== Közvélemény-kutatások importálása (EN Wikipedia) ===")

    only_before, only_after = "--elott" in sys.argv, "--utan" in sys.argv
    if not only_after:
        run("választás előtt", scrape_en_wiki(), WIKI_URL)
    if not only_before:
        after = prepare_after(scrape_en_wiki(WIKI_URL_AFTER, "wiki_polls_2030_en.html"))
        run("választás után", after, WIKI_URL_AFTER)

    log.info("Kész!")


if __name__ == "__main__":
    main()
