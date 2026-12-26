# Galaksens skjebne – nettsideprototype

Dette er ein fleirspelars nettapp med vert, romkode, spelarnamn og synkronisering mellom mobil/nettlesarar.

## Kva som er med
- Opprett rom som vert og bli med med romkode.
- 5–20 spelarar.
- Hemmelege roller (Palpatine, Sith Lord, Jedi Knight).
- Sith-fraksjonen kjenner kvarandre frå starten.
- Hemmeleg avstemming og policykort.
- Jedi vinn ved 5 Jedi Holocron eller ved å eliminere Palpatine.
- Sith vinn ved 6 Sith Holocron eller når Palpatine blir vald til keisar etter minst 3 Sith Holocron.
- Sith-spesialhandlingar på spor 2, 3, 4 og 5.

## Viktig før publisering
Dette er ein tidleg MVP. Romma ligg i minnet på serveren. Dersom serveren startar på nytt, blir aktive spelrom borte. Ein spelar som mistar tilkoplinga kan ikkje automatisk hente tilbake same private økt enno. Det finst heller ikkje permanent lagring eller kontoar.

## Publiser gratis/enkelt med Render
1. Opprett ein konto på https://github.com og https://render.com.
2. Lag eit nytt GitHub-repository, til dømes `galaksens-skjebne`.
3. Last opp alle filene i denne mappa, inkludert `server.js`, `package.json`, `README.md` og mappa `public`.
4. På Render: vel **New + → Web Service** og kopla til GitHub-repoet.
5. Vel:
   - Runtime: **Node**
   - Build Command: `npm install`
   - Start Command: `npm start`
   - Instance: Free (dersom tilgjengeleg)
6. Trykk **Create Web Service**. Render byggjer og publiserer nettsida og gir deg ei `onrender.com`-adresse.
7. Opne adressa på mobilen og del lenkja med spelarane.

## Køyr lokalt
Krev Node.js 18 eller nyare:
```bash
npm install
npm start
```
Opne `http://localhost:3000`.

## Merknad om Star Wars
Dette er ein privat prototype med mellombelse tekstnamn. Offentleg publisering og eventuell kommersiell bruk av Star Wars-namn, karakterar, logoar eller bilete kan krevje løyve frå rettshavarane. For ein offentleg lansering bør temaet bytast til eit eige, originalt sci-fi-univers eller rettar klarerast.
