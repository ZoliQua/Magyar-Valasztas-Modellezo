# 🇭🇺 Magyar Választási Modellező

> 🗳️ Interaktív webalkalmazás a 2026-os magyar országgyűlési választás modellezéséhez

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

---

## 📋 Tartalomjegyzék / Table of Contents

- [🇭🇺 Magyar](#-magyar)
- [🇬🇧 English](#-english)

---

# 🇭🇺 Magyar

## 🎯 Mi ez?

A **Magyar Választási Modellező** egy teljes körű, interaktív dashboard a 2026-os magyar országgyűlési választás eredményeinek szimulálásához. A program valódi történeti adatokra épül (2014–2022) és a **2026-os hivatalos, jogerős eredményre**, és lehetővé teszi a mandátumelosztás modellezését különböző forgatókönyvek alapján.

### ✨ Főbb funkciók

- 🏛️ **Parlamenti patkó** — 199 mandátum félkör diagramja D3.js-sel, animált átmenetekkel
- 🗺️ **Interaktív térkép** — 106 OEVK valódi GeoJSON poligonokkal, zoom/pan, Budapest nagyítás
- 📊 **Szimuláció motor** — D'Hondt módszer, töredékszavazat-számítás, uniform swing modell
- 🔄 **Egyedi swing mód** — OEVK szintű automatikus swing a listás arányok alapján
- ✅ **2026 végleges eredmény** — a hivatalos, jogerős eredmény (NVI / valasztas.hu) egy kapcsolóval a szimuláció mellé kapcsolható összehasonlításként; a mandátumokat ugyanaz a D'Hondt + töredékszavazat motor számolja a valós szavazatokból (TISZA 141 · FIDESZ-KDNP 52 · Mi Hazánk 6)
- 🔁 **Képviselői változások** — az aktuális 199 képviselő név szerint a tényleges patkón, és a választás óta történt személycserék idővonala NVB-határozatokkal (29 csere; a frakcióarány változatlan)
- 👤 **Valódi jelöltek** — 651 regisztrált 2026-os jelölt a vtr.valasztas.hu-ról
- 📋 **Listás mandátumok** — kattintható pártlisták, OEVK győztesek automatikus kiszűrése
- 📈 **Közvélemény-kutatások** — 252 kutatás trendje az angol Wikipediáról
- 🎯 **Modell kontra valóság** — a modell visszamérése a hivatalos 2026-os eredményen, tényleges listás aránnyal vagy a kutatások átlagával, körzetenkénti eltéréssel
- 🎲 **Bizonytalanság** — mandátumsávok és többségi esélyek 1000 reprodukálható véletlen futtatásból, állítható hibaszórással
- 📜 **Történeti adatok** — 2014, 2018, 2022 választási eredmények
- 🔍 **OEVK részletes panel** — jelölt nevek, történeti eredmények, 2026 projekció

## 🏗️ Technológia

| Réteg | Technológia |
|-------|-------------|
| 🖥️ Frontend | React 18 + TypeScript + Vite |
| 🎨 Stílus | Tailwind CSS (sötét téma) |
| 📊 Vizualizáció | D3.js (patkó), Recharts (trendek), SVG (térkép) |
| ⚙️ Backend | Express.js + TypeScript |
| 🗄️ Adatbázis | SQLite (better-sqlite3) |
| 📦 Monorepo | npm workspaces |
| 🐍 Adatimport | Python (requests, BeautifulSoup, openpyxl) |

## 📐 A magyar választási rendszer

A program a 2014 óta érvényes választási rendszert modellezi:

- **199 mandátum** összesen
  - **106 egyéni választókerület (OEVK)** — relatív többség, egyfordulós
  - **93 országos listás mandátum** — D'Hondt módszer, 5% küszöb
- **Töredékszavazatok**: vesztes jelöltek összes szavazata + győztes többlet → listás szavazatokhoz adódik
- **2026-os változás**: Budapest 18→16 OEVK, Pest 12→14 OEVK (összesen 39 OEVK érintett)

## 🚀 Telepítés

### Előfeltételek

- 📦 Node.js 22
- 🐍 Python 3.10+ (adatimporthoz)
- 📀 Git

### 1. Klónozás és függőségek

```bash
git clone https://github.com/ZoliQua/Magyar-Valasztas-Modellezo.git
cd Magyar-Valasztas-Modellezo
npm install
```

### 2. Adatbázis inicializálás

```bash
npx tsx backend/src/db/init.ts
```

### 3. Valódi adatok importálása 🐍

```bash
cd scripts
pip install -r requirements.txt

# 2026-os OEVK definíciók (106 OEVK + 3207 település)
python import_oevk_mapping.py

# Választási eredmények (2022 VTR JSON API + 2018 + 2014 XLSX +
# 2026 hivatalos jogerős eredmény, ha a config.json "szavossz" mezője már kitöltött)
python import_elections.py

# 2026-os jelöltek (651 regisztrált jelölt)
python import_candidates_2026.py

# Országos listajelöltek (452 jelölt, 6 lista)
python import_list_candidates.py

# 2026-os képviselők + azóta történt NVB-személycserék
# (forrás: VTR mandátumok + scripts/data/mp_changes_2026.json)
python import_mps_2026.py

# OEVK térkép GeoJSON (106 poligon)
python download_geojson.py

# 2018-as és 2022-es eredmények átszámolása a 2026-os határokra (import_elections.py után)
python import_oevk_remap.py

# Közvélemény-kutatások (252 kutatás az EN Wikipediáról)
python import_polls.py

cd ..
```

### 4. Indítás

```bash
npm run dev
```

- 🖥️ Frontend: http://localhost:5173
- ⚙️ Backend: http://localhost:3001

## 📁 Projekt struktúra

```
├── 📂 backend/                 # Express + TypeScript szerver
│   ├── src/
│   │   ├── db/                 # SQLite séma, seed, init
│   │   ├── routes/             # API endpointok
│   │   ├── services/           # D'Hondt, töredékszavazat, szimuláció
│   │   └── types/              # TypeScript típusok
│   └── data/                   # valasztas.db (generált)
├── 📂 frontend/                # React + Vite + Tailwind
│   └── src/
│       ├── components/
│       │   ├── simulation/     # Csúszkák, beállítások
│       │   ├── results/        # Patkó, összesítő, OEVK tábla, lista panel
│       │   ├── map/            # Interaktív Magyarország térkép
│       │   ├── historical/     # Történeti összehasonlítás
│       │   ├── polls/          # Közvélemény-kutatások
│       │   └── layout/         # Header, Sidebar
│       ├── hooks/              # useSimulation, usePolls
│       ├── services/           # API kliens
│       └── data/               # hungary-oevk.json (GeoJSON)
├── 📂 scripts/                 # Python adatimport scriptek
│   ├── common.py               # Közös: DB kapcsolat, párt normalizálás
│   ├── import_elections.py     # valasztas.hu VTR API + master ZIP
│   ├── import_oevk_remap.py    # 2018/2022 átszámolása a 2026-os határokra
│   ├── import_oevk_mapping.py  # 2026-os OEVK települési leképezés
│   ├── import_candidates_2026.py # 2026-os egyéni jelöltek
│   ├── import_list_candidates.py # Országos listajelöltek
│   ├── download_geojson.py     # OEVK határok GeoJSON konvertálás
│   └── import_polls.py         # Közvélemény-kutatások (EN Wikipedia)
├── 📄 CLAUDE.md                # AI fejlesztési útmutató
├── 📄 PLAN-ELECTON-MODEL.md    # Eredeti projektterv
└── 📄 LICENSE                  # MIT
```

## 🔌 API endpointok

| Módszer | Útvonal | Leírás |
|---------|---------|--------|
| GET | `/api/parties` | Pártok listája |
| GET | `/api/parties/:id/list-candidates` | Országos lista jelöltjei (OEVK győztesek szűrve) |
| GET | `/api/elections` | Választási évek |
| GET | `/api/elections/:year/national-shares` | Országos listás arányok |
| GET | `/api/elections/:year/actual-result` | Tényleges (hivatalos) eredmény mandátumokkal (pl. 2026) |
| GET | `/api/elections/:year/oevk` | OEVK eredmények |
| POST | `/api/simulate` | Szimuláció futtatása |
| POST | `/api/simulate/uncertainty` | Mandátumsávok és többségi esélyek (Monte Carlo) |
| GET | `/api/backtest/2026?input=tenyleges\|kutatas` | Modell kontra valóság |
| GET | `/api/oevk/definitions` | 106 OEVK definíció |
| GET | `/api/oevk/:id/history` | OEVK történeti + jelölt adatok |
| GET | `/api/polls` | Közvélemény-kutatások |
| POST | `/api/polls/import` | CSV import |
| GET | `/api/polls/trend` | Trend idősor |
| POST | `/api/simulations` | Szimuláció mentése |
| GET | `/api/simulations` | Mentett szimulációk |

## 📊 Adatforrások

| Forrás | Adat | Formátum |
|--------|------|----------|
| 🏛️ [vtr.valasztas.hu/ogy2022](https://vtr.valasztas.hu/ogy2022/) | 2022 OEVK + listás eredmények | JSON API |
| 🏛️ [vtr.valasztas.hu/ogy2026](https://vtr.valasztas.hu/ogy2026/) | 2026 jelöltek (651 fő) + hivatalos jogerős eredmény | JSON API |
| 🏛️ [vtr.valasztas.hu/stat](https://vtr.valasztas.hu/stat) | 2026 OEVK definíciók + települések | JSON API |
| 🏛️ [static.valasztas.hu](https://static.valasztas.hu/dyn/oevk_data/oevk.json) | OEVK határok (poligonok) | JSON |
| 📦 [static.valasztas.hu](https://static.valasztas.hu/dyn/letoltesek/valasztasi_eredmenyek_1990-2024.zip) | 2014 és 2018 listás, 2018 és 2022 szavazóköri eredmények | ZIP → XLSX |
| 📰 [EN Wikipedia](https://en.wikipedia.org/wiki/Opinion_polling_for_the_2026_Hungarian_parliamentary_election) | Közvélemény-kutatások (252) | HTML scraping |

## ⚠️ Figyelmeztetés

> Ez egy **modellező eszköz**, nem előrejelzés. A uniform swing modell feltételezi, hogy az országos változás minden körzetben egyformán érvényesül, ami a valóságban nem igaz. Az OEVK-szintű eredmények becslések, különösen a 2026-ra átrajzolt körzetekben. A közvélemény-kutatások mintavételi hibával terheltek.

## 🧪 Tesztek

```bash
npm run test                # Backend tesztek (motor, hivatalos eredmények, adatintegritás)
npm run build               # Teljes build (backend + frontend)
```

Az importálók tesztjei: `python -m unittest discover -s scripts/tests`. A GitHub Actions minden pull requesten lefuttatja a teszteket, a buildet és az `npm audit`-ot (`.github/workflows/ci.yml`).

## ☁️ Telepítés Vercelre

A projekt Vercelen szerver nélküli (serverless) módban fut:

- A **frontend** statikus buildként szolgálódik ki (`frontend/dist`).
- A **backend** Express app egyetlen serverless függvényként fut (`api/index.ts`), amely a teljes `/api/*` forgalmat kiszolgálja.
- Az **adatbázis írásvédett**: a deploy egy beépített, kész SQLite pillanatképet tartalmaz (`backend/data/valasztas.db`), amelyet a függvény `readonly` módban nyit. Ezért a szimulációk *mentése* (POST `/api/simulations`) Vercelen nem érhető el — a számítás és minden lekérdezés viszont igen.

A konfiguráció a `vercel.json`-ban van. Az adatok frissítéséhez futtasd újra a Python importot lokálisan, majd commiteld az új `backend/data/valasztas.db` pillanatképet.

---

# 🇬🇧 English

## 🎯 What is this?

The **Hungarian Election Modeler** is a comprehensive interactive dashboard for simulating the results of the 2026 Hungarian parliamentary election. Built on real historical data (2014–2022) and the **official, final 2026 result**, it enables seat allocation modeling under various scenarios.

### ✨ Key Features

- 🏛️ **Parliament hemicycle** — 199 seats in a semicircle chart with D3.js animations
- 🗺️ **Interactive map** — 106 constituencies with real GeoJSON polygons, zoom/pan, Budapest zoom
- 📊 **Simulation engine** — D'Hondt method, fragment vote calculation, uniform swing model
- 🔄 **Auto-swing mode** — automatic per-constituency swing derived from national list shares
- ✅ **2026 final result** — the official, certified result (NVI / valasztas.hu) can be toggled on alongside the simulation for comparison; seats are computed by the same D'Hondt + fragment-vote engine from the real votes (TISZA 141 · FIDESZ-KDNP 52 · Mi Hazánk 6)
- 🔁 **MP changes** — the current 199 MPs by name on the actual-result hemicycle, plus a timeline of seat changes since the election, each backed by a National Election Commission (NVB) decision (29 swaps; party strengths unchanged)
- 👤 **Real candidates** — 651 registered 2026 candidates from vtr.valasztas.hu
- 📋 **List mandates** — clickable party lists, OEVK winners automatically filtered out
- 🎯 **Model vs. reality** — backtest of the model against the official 2026 result, fed with actual list shares or the polling average, with per-constituency errors
- 🎲 **Uncertainty** — seat ranges and majority odds from 1000 reproducible random runs with adjustable error sizes
- 📈 **Opinion polls** — 252 polls trending from English Wikipedia
- 📜 **Historical data** — 2014, 2018, 2022 election results
- 🔍 **Constituency detail panel** — candidate names, historical results, 2026 projection

## 🏗️ Tech Stack

| Layer | Technology |
|-------|-----------|
| 🖥️ Frontend | React 18 + TypeScript + Vite |
| 🎨 Styling | Tailwind CSS (dark theme) |
| 📊 Visualization | D3.js (hemicycle), Recharts (trends), SVG (map) |
| ⚙️ Backend | Express.js + TypeScript |
| 🗄️ Database | SQLite (better-sqlite3) |
| 📦 Monorepo | npm workspaces |
| 🐍 Data import | Python (requests, BeautifulSoup, openpyxl) |

## 📐 The Hungarian Electoral System

The program models the electoral system in effect since 2014:

- **199 seats** total
  - **106 single-member constituencies (OEVK)** — simple plurality, single round
  - **93 national list seats** — D'Hondt method, 5% threshold
- **Fragment votes**: losing candidates' total votes + winner's surplus → added to party list votes
- **2026 changes**: Budapest 18→16 OEVKs, Pest County 12→14 OEVKs (39 OEVKs redrawn total)

## 🚀 Installation

### Prerequisites

- 📦 Node.js 22
- 🐍 Python 3.10+ (for data import)
- 📀 Git

### 1. Clone and install

```bash
git clone https://github.com/ZoliQua/Magyar-Valasztas-Modellezo.git
cd Magyar-Valasztas-Modellezo
npm install
```

### 2. Initialize database

```bash
npx tsx backend/src/db/init.ts
```

### 3. Import real data 🐍

```bash
cd scripts
pip install -r requirements.txt

python import_oevk_mapping.py       # 2026 OEVK definitions (106 + 3207 settlements)
python import_elections.py           # Election results (2022 VTR + 2018 + 2014)
python import_candidates_2026.py     # 2026 candidates (651 registered)
python import_list_candidates.py     # National list candidates (452 across 6 lists)
python import_mps_2026.py            # 2026 MPs + later NVB seat changes (scripts/data/mp_changes_2026.json)
python import_oevk_remap.py          # 2018/2022 results on 2026 boundaries (after import_elections.py)
python download_geojson.py           # OEVK boundary GeoJSON (106 polygons)
python import_polls.py               # Opinion polls (252 from EN Wikipedia)

cd ..
```

### 4. Run

```bash
npm run dev
```

- 🖥️ Frontend: http://localhost:5173
- ⚙️ Backend: http://localhost:3001

## 📊 Data Sources

| Source | Data | Format |
|--------|------|----------|
| 🏛️ [vtr.valasztas.hu/ogy2022](https://vtr.valasztas.hu/ogy2022/) | 2022 OEVK + list results | JSON API |
| 🏛️ [vtr.valasztas.hu/ogy2026](https://vtr.valasztas.hu/ogy2026/) | 2026 candidates (651) + official certified result | JSON API |
| 🏛️ [vtr.valasztas.hu/stat](https://vtr.valasztas.hu/stat) | 2026 OEVK definitions + settlements | JSON API |
| 🏛️ [static.valasztas.hu](https://static.valasztas.hu/dyn/oevk_data/oevk.json) | OEVK boundaries (polygons) | JSON |
| 📦 [static.valasztas.hu](https://static.valasztas.hu/dyn/letoltesek/valasztasi_eredmenyek_1990-2024.zip) | 2014 and 2018 list, 2018 and 2022 precinct results | ZIP → XLSX |
| 📰 [EN Wikipedia](https://en.wikipedia.org/wiki/Opinion_polling_for_the_2026_Hungarian_parliamentary_election) | Opinion polls (252) | HTML scraping |

## ⚠️ Disclaimer

> This is a **modeling tool**, not a forecast. The uniform swing model assumes national changes apply uniformly across all constituencies, which is not true in practice. Constituency-level results are estimates, especially in the 39 redrawn constituencies for 2026. Opinion polls are subject to sampling error.

## 🧪 Tests

```bash
npm run test                # Backend tests (engine, official results, data integrity)
npm run build               # Full build (backend + frontend)
```

Importer tests: `python -m unittest discover -s scripts/tests`. GitHub Actions runs tests, build and `npm audit` on every pull request (`.github/workflows/ci.yml`).

## ☁️ Deploying to Vercel

The project runs on Vercel in a serverless setup:

- The **frontend** is served as a static build (`frontend/dist`).
- The **backend** Express app runs as a single serverless function (`api/index.ts`) handling all `/api/*` traffic.
- The **database is read-only**: the deployment ships a prebuilt SQLite snapshot (`backend/data/valasztas.db`) opened in `readonly` mode. As a result, *saving* simulations (POST `/api/simulations`) is unavailable on Vercel — all computation and queries work normally.

Configuration lives in `vercel.json`. To refresh the data, re-run the Python import locally and commit the updated `backend/data/valasztas.db` snapshot.

## 📄 License

This project is licensed under the [MIT License](LICENSE).

---

<div align="center">

Created with ❤️ by **Zoltan Dul**

</div>
