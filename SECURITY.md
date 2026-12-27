# Biztonsági szabályzat · Security Policy

## 🇭🇺 Magyar

**Támogatott verzió:** csak a `main` ág legfrissebb kiadása kap javítást. A verziószám az
alkalmazás bal alsó sarkában látható.

**Sérülékenység bejelentése:** kérjük, **ne** nyiss nyilvános hibajegyet. Írj a
**zoltan.dul@gmail.com** címre: mi a hiba, hogyan idézhető elő, melyik verziót érinti.
7 napon belül válaszolunk.

**Hatókör:** az éles oldal adatbázisa írásvédett, nincs felhasználói fiók, és az alkalmazás
nem gyűjt személyes adatot. A helyi szerver csak a saját gépről érhető el, és nincs benne
hitelesítés: ne tedd közzé a hálózaton írható adatbázissal.

Adathiba (hibás szavazatszám, kutatás) nem biztonsági kérdés, arra használd az
[adathiba-sablont](https://github.com/ZoliQua/Magyar-Valasztas-Modellezo/issues/new/choose).

## 🇬🇧 English

**Supported version:** only the latest release on `main` receives fixes. The version is
shown at the bottom left of the app.

**Reporting a vulnerability:** please **do not** open a public issue. Email
**zoltan.dul@gmail.com** with a description, steps to reproduce and the affected version.
You will get an answer within 7 days.

**Scope:** the live site uses a read-only database, has no user accounts and collects no
personal data. The local server listens on the local machine only and has no
authentication: do not expose it to a network with a writable database.

Wrong data (vote counts, polls) is not a security matter; use the
[data error template](https://github.com/ZoliQua/Magyar-Valasztas-Modellezo/issues/new/choose).
