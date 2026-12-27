"""
Közös segédfüggvények a választási adatimport scriptekhez.
- SQLite kapcsolat
- Pártnevek normalizálása
- Logging
"""

import sqlite3
import os
import re
import logging
from pathlib import Path

# Projekt gyökér és adatbázis elérési út
PROJECT_ROOT = Path(__file__).parent.parent
DB_PATH = PROJECT_ROOT / "backend" / "data" / "valasztas.db"
DOWNLOAD_DIR = PROJECT_ROOT / "scripts" / "downloads"

# Logging beállítás
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%H:%M:%S",
)
log = logging.getLogger("valasztas-import")


def get_db() -> sqlite3.Connection:
    """SQLite kapcsolat a projekt adatbázisához."""
    if not DB_PATH.exists():
        raise FileNotFoundError(
            f"Adatbázis nem található: {DB_PATH}\n"
            "Futtasd először: npx tsx backend/src/db/init.ts"
        )
    conn = sqlite3.connect(str(DB_PATH))
    # Rollback journal (nem WAL), hogy a commitolt DB Vercelen readonly megnyitható legyen
    conn.execute("PRAGMA journal_mode = DELETE")
    conn.execute("PRAGMA foreign_keys = ON")
    conn.row_factory = sqlite3.Row
    return conn


def ensure_schema(conn: sqlite3.Connection) -> None:
    """Az új táblák és törzsadatok létrehozása (idempotens: IF NOT EXISTS / OR IGNORE)."""
    db_dir = PROJECT_ROOT / "backend" / "src" / "db"
    for name in ("schema.sql", "seed.sql"):
        conn.executescript((db_dir / name).read_text(encoding="utf-8"))
    # Régebbi adatbázis: a CREATE TABLE IF NOT EXISTS nem ad hozzá új oszlopot
    if "reference_url" not in {row[1] for row in conn.execute("PRAGMA table_info(polls)")}:
        conn.execute("ALTER TABLE polls ADD COLUMN reference_url TEXT")


def ensure_download_dir() -> Path:
    """Letöltési mappa létrehozása ha nem létezik."""
    DOWNLOAD_DIR.mkdir(parents=True, exist_ok=True)
    return DOWNLOAD_DIR


# Pártnevek normalizálása — a valasztas.hu-n használt nevek → parties.id leképezés
PARTY_NAME_MAP: dict[str, str] = {
    # Fidesz-KDNP variációk
    "fidesz - magyar polgári szövetség-kereszténydemokrata néppárt": "fidesz_kdnp",
    "fidesz-kdnp": "fidesz_kdnp",
    "fidesz - magyar polgári szövetség": "fidesz_kdnp",
    "fidesz-magyar polgári szövetség-kdnp": "fidesz_kdnp",
    "fidesz": "fidesz_kdnp",
    "fidesz-mps": "fidesz_kdnp",
    "kereszténydemokrata néppárt": "fidesz_kdnp",
    "kdnp": "fidesz_kdnp",
    "fidesz-kdnp-összefogás": "fidesz_kdnp",
    # Tisza — hivatalos szervezetnév 2026: "Tisztelet és Szabadság Párt"
    "tisztelet és szabadság párt": "tisza",
    "tisztelet és szabadság": "tisza",
    "tisza párt": "tisza",
    "tisza": "tisza",
    # Mi Hazánk
    "mi hazánk mozgalom": "mi_hazank",
    "mi hazánk": "mi_hazank",
    # DK
    "demokratikus koalíció": "dk",
    "dk": "dk",
    # MKKP
    "magyar kétfarkú kutya párt": "mkkp",
    "mkkp": "mkkp",
    # MSZP
    "magyar szocialista párt": "mszp",
    "mszp": "mszp",
    "mszp-párbeszéd": "mszp",
    "mszp-szdsz": "mszp",
    # Jobbik
    "jobbik magyarországért mozgalom": "jobbik",
    "jobbik": "jobbik",
    # LMP
    "lehet más a politika": "lmp",
    "lmp": "lmp",
    "lmp - magyarország zöld pártja": "lmp",
    # Egységes ellenzék (2022) — a jelölőcsoport neve tartalmazza az összes pártot
    "egységben magyarországért": "egyseges_ellenzek",
    "egység": "egyseges_ellenzek",
    "dk-jobbik-momentum-mszp-lmp-párbeszéd": "egyseges_ellenzek",
    "dk-jobbik-momentum-mszp-lmp": "egyseges_ellenzek",
    "dk-mszp-párbeszéd-momentum-jobbik-lmp": "egyseges_ellenzek",
    "demokratikus koalíció-jobbik magyarországért mozgalom-momentum mozgalom-magyar szocialista párt-lmp - magyarország zöld pártja-párbeszéd magyarországért párt": "egyseges_ellenzek",
    # MSZP–Párbeszéd közös lista (2018), hivatalos hosszú név
    "magyar szocialista párt-párbeszéd magyarországért párt": "mszp",
    # Momentum
    "momentum mozgalom": "other",
    "momentum": "other",
    # Párbeszéd
    "párbeszéd magyarországért": "other",
    "párbeszéd": "other",
    # SZDSZ
    "szabad demokraták szövetsége": "other",
    "szdsz": "other",
    # MDF
    "magyar demokrata fórum": "other",
    "mdf": "other",
}


def normalize_party_name(name: str) -> str:
    """
    Párt nevet normalizál a parties.id-ra.
    Ha nem ismert: 'other'-t ad vissza.
    """
    normalized = name.strip().lower()
    # Direkt keresés
    if normalized in PARTY_NAME_MAP:
        return PARTY_NAME_MAP[normalized]
    # Részleges egyezés — a leghosszabb, TELJES SZÓKÉNT szereplő kulcs nyer. Fordított
    # irányban (a név egy kulcs része) nem keresünk: így került korábban a "-", az "NP"
    # és a "NÉP" (Normális Élet Pártja) a Fidesz-KDNP-hez.
    best_match = None
    best_len = 0
    for key, party_id in PARTY_NAME_MAP.items():
        if re.search(rf"(?<!\w){re.escape(key)}(?!\w)", normalized):
            if len(key) > best_len:
                best_match = party_id
                best_len = len(key)
    if best_match:
        return best_match
    return "other"


def ensure_party_exists(conn: sqlite3.Connection, party_id: str) -> None:
    """Ha a párt nem létezik a parties táblában, 'other'-ként kezeljük."""
    row = conn.execute("SELECT id FROM parties WHERE id = ?", (party_id,)).fetchone()
    if not row and party_id != "other":
        log.warning(f"Ismeretlen párt ID: {party_id}, 'other'-ként kezelve.")


def download_file(url: str, filename: str, force: bool = False) -> Path:
    """
    Fájl letöltése URL-ről a downloads mappába.
    Ha már létezik és force=False, nem tölti le újra.
    """
    import requests

    # A valasztas.hu tanúsítványát (e-Szigno) nem minden certifi verzió ismeri:
    # ha elérhető, az operációs rendszer tanúsítványtárát használjuk.
    try:
        import truststore
        truststore.inject_into_ssl()
    except ImportError:
        pass

    dest = ensure_download_dir() / filename
    if dest.exists() and not force:
        log.info(f"Már letöltve: {filename}")
        return dest

    log.info(f"Letöltés: {url} → {filename}")
    headers = {
        "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
                       "AppleWebKit/537.36 (KHTML, like Gecko) "
                       "Chrome/120.0.0.0 Safari/537.36"
    }
    resp = requests.get(url, headers=headers, timeout=60)
    resp.raise_for_status()
    dest.write_bytes(resp.content)
    log.info(f"Letöltve: {filename} ({len(resp.content) / 1024:.0f} KB)")
    return dest
