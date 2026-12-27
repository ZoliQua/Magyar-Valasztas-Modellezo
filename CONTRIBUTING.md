# Közreműködés · Contributing

[🇭🇺 Magyar](#-magyar) · [🇬🇧 English](#-english)

## 🇭🇺 Magyar

Köszönjük az érdeklődést! Kérjük, először olvasd el a
[magatartási kódexet](./CODE_OF_CONDUCT.hu.md).

### Indulás

Node.js 22 (lásd `.nvmrc`), az importálókhoz Python 3.10+. A telepítés lépései a
[README](./README.md#-telepítés)-ben vannak; az adatbázis kész pillanatképe a repó része.

### Pull request előtt

```bash
npm test                                       # motor, hivatalos eredmények, adatintegritás
npm run build                                  # típusellenőrzés és build
python -m unittest discover -s scripts/tests   # importálók
npm run verzio                                 # verzióemelés (javítás: utolsó szám)
npm run check:version                          # verzió, CITATION.cff és CHANGELOG egyezése
```

- **Minden frissítés emeli a verziót**, és kap egy bejegyzést a [CHANGELOG.md](./CHANGELOG.md)-ben.
  Új oldalnál vagy funkciónál a középső szám nő. A `CITATION.cff` `version` mezőjét is írd át.
- Kicsi, egy célra szóló pull requestet küldj.
- A felület minden szövege magyar.

### Adatok

- Választási eredmény kizárólag hivatalos forrásból (valasztas.hu) kerülhet be.
- Kutatáshoz add meg az eredeti közlemény linkjét, a felmérés idejét, a mintát és a
  **bázist**. Különböző bázisú számokat nem keverünk.
- Hiányzó adatot nem becslünk és nem pótlunk kitalált értékkel.

## 🇬🇧 English

Thanks for your interest! Please read the [Code of Conduct](./CODE_OF_CONDUCT.md) first.

### Getting started

Node.js 22 (see `.nvmrc`), plus Python 3.10+ for the importers. Installation steps are in
the [README](./README.md#-installation); a ready database snapshot is part of the repository.

### Before you open a pull request

```bash
npm test                                       # engine, official results, data integrity
npm run build                                  # type check and build
python -m unittest discover -s scripts/tests   # importers
npm run verzio                                 # version bump (patch)
npm run check:version                          # version, CITATION.cff and CHANGELOG agree
```

- **Every update raises the version** and gets an entry in [CHANGELOG.md](./CHANGELOG.md).
  A new page or feature raises the middle number. Update `version` in `CITATION.cff` too.
- Keep pull requests small and focused.
- All user interface text is in Hungarian.

### Data

- Election results may come only from the official source (valasztas.hu).
- For a poll, give the link to the original report, the fieldwork dates, the sample and
  the **base**. Numbers on different bases are never mixed.
- Missing data is never estimated or filled in with invented values.

By contributing you agree that your contributions are licensed under the [MIT License](./LICENSE).
