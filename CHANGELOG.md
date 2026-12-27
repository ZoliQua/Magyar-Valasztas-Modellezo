# Változásnapló

A projekt minden lényeges változása itt szerepel. A formátum a
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), a számozás a
[Semantic Versioning](https://semver.org/) szerinti. Minden frissítés emeli a
verziót: javításnál az utolsó, új funkciónál a középső számot.

Az 1.3.0 előtti verziószámokat utólag rendeltük a korábbi kiadásokhoz.

## [1.3.0] - 2026-12-27

### Hozzáadva

- **Kutatások a választás után:** 41 országos kutatás 2026. április 20. és december 20.
  között (8 intézet), a Kutatások oldalon külön nézetben a 2026-os választás előttiektől.
- Kutatásonkénti bázis (biztos szavazó pártválasztó vagy pártválasztó) az intézetek saját
  közlése alapján; a különböző bázisú számok nem keverednek.
- Táblázatos lista a kutatásokról mintanagysággal; a választás utániaknál az eredeti
  közlemény linkjével.
- Verziószám a bal alsó sarokban; a CI ellenőrzi a verzióemelést és a változásnaplót.
- Közösségi fájlok: közreműködési útmutató, közreműködők, magatartási kódex, biztonsági
  szabályzat, hivatkozási adatok, hibajegy- és PR-sablonok.

### Változott

- A README magyar és angol fele azonos felépítésű.
- A kutatások betöltési hibája látható hibaüzenetet ad.
- A `/api/health` nem közöl verziószámot (elavult érték volt).

## [1.2.0] - 2026-12-26

### Hozzáadva

- **Modell kontra valóság** oldal: a modell visszamérése a hivatalos 2026-os eredményen.
- **Bizonytalanság:** mandátumsávok és többségi esélyek reprodukálható véletlen futtatásokból.
- Automatikus tesztek a GitHubon.

### Javítva

- Az „Egyéb” gyűjtősor nem kap mandátumot; a 2018-as és 2022-es körzeti eredmények a
  2026-os határokra vannak átszámolva.
- Történeti adatok: a 2014-es lista postai és nemzetiségi szavazatai, tévesen a Fideszhez
  sorolt egyéni szavazatok (2018, 2026), részvételi adatok, hibás kutatási dátumok.
- Függőségek sérülékenységei, bemenet-ellenőrzés, biztonsági fejlécek.

## [1.1.1] - 2026-10-25

### Javítva

- A beépített adatbázis-pillanatkép írásvédett környezetben is megnyitható.

## [1.1.0] - 2026-10-25

### Hozzáadva

- Képviselői változások idővonala, dinamikus grafika, 2026-os előbeállítás.

## [1.0.0] - 2026-06-18

### Hozzáadva

- Az első nyilvános webes kiadás: mandátumszimuláció, körzeti térkép, történeti adatok,
  kutatások, PDF-export és a 2026-os hivatalos eredmény.
