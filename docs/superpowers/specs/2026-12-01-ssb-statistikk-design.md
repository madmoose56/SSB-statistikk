# SSB-statistikk – design (v1)

Dato: 2026-12-01 · Eier: Stein Arne (ikke utvikler – forklar enkelt, korte steg)

## Formål og hvorfor
En PWA som lager **presentasjonsklare diagrammer** (linje og søyle) fra offentlig statistikk, til **deling og presentasjon** (lysbilder, sosiale medier, innlegg). Brukes primært på PC, installert som app via Edge/Chrome. Den skal gjøre det raskt å gå fra «jeg vil vise utviklingen i X» til et pent, korrekt kildemerket bilde – uten å slite med Statistikkbankens kompliserte tabeller.

## Mål
- Ferdige **maler per tema**: valgresultater, arbeid, innvandring, økonomi (+ meningsmålinger via egen import, se under).
- I hver mal: velg periode, region (der tabellen har det) og diagramtype (linje/søyle).
- Diagrammer som står alene: redigerbar tittel og undertittel, norsk tallformat (mellomrom som tusenskille, komma som desimal), partifarger der det gjelder.
- **Automatisk kildelinje** i selve bildet: «Kilde: SSB, tabell NNNNN · hentet DD.MM.ÅÅÅÅ» (CC BY 4.0 krever kildeangivelse).
- Eksport: **PNG** og **SVG**, pluss «Kopier til utklippstavle» (PNG) for innliming i PowerPoint.
- Formatvalg: **16:9** (lysbilde) og **1:1** (sosiale medier).
- Installerbar PWA, fungerer med tidligere hentede data uten nett (cache).

## Ikke-mål (v1)
- Fritt søk i hele Statistikkbanken (kan komme i v2 – API-et støtter det: `/tables?query=`).
- Automatisk henting av meningsmålinger fra pollofpolls.no eller byråer (ingen kjent åpent API; bruksvilkår uavklart).
- Kart, tabellvisning som hovedprodukt, brukerkontoer, server/backend.
- Andre språk enn norsk (i tråd med søsterappene: oversettelse til slutt, om noen gang).
- Egen PC-app (Electron e.l.) – PWA-en installert på PC dekker behovet.

## Anti-mål (feil selv om det «virker»)
- Diagram uten tydelig kilde, eller med feil/misvisende tall (f.eks. sammenligne kommuner på tvers av sammenslåinger uten å si fra).
- Diagram som ser «teknisk» ut (SSB-koder, lange tabelltitler) og må pyntes i annet verktøy før deling.
- Avhengighet av betalte tjenester eller API-nøkler.

## Begrensninger og fakta (verifisert 2026-12-01)
- **SSB PxWebApi v2**: `https://data.ssb.no/api/pxwebapi/v2/`. GET med hele spørringen i URL:
  `/tables/{id}/data?lang=no&outputFormat=json-stat2&valueCodes[Var]=kode&valueCodes[Tid]=top(N)` (bruk `-g`/korrekt URL-koding av `[ ]`).
  Metadata: `/tables/{id}/metadata?lang=no`. Søk: `/tables?query=…`. Testet OK.
- **CORS**: `Access-Control-Allow-Origin: *` – kan kalles direkte fra github.io. Ingen backend nødvendig.
- **Rate limit**: 40 kall / 60 s (header `X-Ratelimit-Policy: 40;w=60s`; SSBs veiledning sier 30). Appen må cache og ikke spamme API-et.
- **Ikke bruk** v0-API-et (`/api/v0/`) eller «ferdige datasett» (fases ut).
- **Tabeller avsluttes og erstattes**: f.eks. KPI-tabell 03013 er «avslutta serie» (siste periode 2025M12). Malene må peke på gjeldende tabeller, og appen må vise siste tilgjengelige periode slik at gamle data ikke ser ferske ut.
- **KLASS** (`https://data.ssb.no/api/klass/v1/`) for kommune-/fylkeslister og endringer over tid (sammenslåinger 2020/2024).
- **Lisens**: CC BY 4.0 – kildeangivelse påkrevd.

## Tilnærminger vurdert
- **A. Samme oppskrift som søsterappene (VALGT av eier)**: én `index.html` (HTML+CSS+JS, ingen byggesteg), `sw.js`, `manifest.webmanifest`, publisert på GitHub Pages. Kjent arbeidsflyt for eier; nok for ~15 maler.
- **B. Byggeverktøy (Vite/npm, flere filer)**: ryddigere når appen vokser, men krever Node og byggesteg – ny arbeidsmåte uten gevinst for v1. Forkastet nå; vurderes hvis fritt søk gjør koden stor.
- **Diagrambibliotek: Apache ECharts** (fra CDN) – innebygd PNG- og SVG-eksport, pene standarddiagrammer. Chart.js forkastet (kun PNG).

## Hva eier har bestemt
- PWA, brukt på PC (ingen egen PC-app).
- Formål: deling/presentasjon.
- Start med maler, ikke fritt søk.
- Malutvalget under («Utvalget ser bra ut»).
- Tilnærming A + ECharts, på GitHub.

## Maler (v1)
Hver mal = en oppføring i en liste i koden: tittel, tema, SSB-tabell-ID, faste valg (koder), hvilke valg brukeren får (periode/region/variabel), standard diagramtype, enhet.

**Valgresultater**
1. Stortingsvalg: oppslutning per parti – hele landet eller ett fylke (søyle; sammenligning med forrige valg som ekstra søyle)
2. Kommunestyrevalg: oppslutning i én kommune, sammenlignet med forrige valg (søyle)
3. Valgdeltakelse over tid (linje)

**Arbeid**
4. Arbeidsledighet over tid (AKU) (linje)
5. Sysselsatte etter næring (søyle)

**Innvandring**
6. Innvandrere og norskfødte med innvandrerforeldre over tid (linje)
7. Landbakgrunn – 10 største (liggende søyle)
8. Andel innvandrere per kommune (søyle, valgt kommune(r) eller topp-N)

**Økonomi**
9. Konsumprisindeksen – 12-månedersendring (linje)
10. BNP-vekst (søyle/linje)
11. Lønnsutvikling (linje)

**Meningsmålinger (egen import) – UTSATT TIL v2** (*min beslutning: eier svarte ikke; holdes utenfor v1 for å begrense omfanget. Datalaget skal likevel ikke anta at alle data er JSON-stat, så importen kan legges til uten omskriving.*)
12. (v2) Eier limer inn tall (f.eks. kopiert tabell: dato/periode + parti-kolonner) → samme diagramstil med partifarger. Kildelinjen fylles inn av eier (f.eks. «Kilde: Norstat for NRK/Aftenposten»), og er påkrevd før eksport.

## Arkitektur (overordnet)
- `index.html`: UI + logikk. Seksjoner: temavelger → malvelger → innstillinger (periode/region/type/tittel/format) → diagram → eksportknapper.
- **Datalag**: liten funksjon som bygger v2-URL fra mal + valg, henter JSON-stat2, konverterer til serier for ECharts.
- **Cache**: svar lagres (f.eks. IndexedDB/localStorage, nøkkel = URL) med tidsstempel; gjenbrukes i en periode (f.eks. 24 t) og ved offline. Metadata caches lenger.
- **Regioner**: kommune-/fylkeslister fra tabellens metadata (eller KLASS), med søkbar nedtrekk.
- `sw.js`: cache app-skall + ECharts; network-first for API-data med fallback til cache. `CACHE = "ssbstat-vNN"` bumpes ved hver utgivelse (som søsterappene).
- Eksport: ECharts `getDataURL({type:'png', pixelRatio:2})`; SVG via egen instans med `renderer:'svg'`. Utklipp via `navigator.clipboard.write` med `ClipboardItem` (fallback: last ned PNG).

## Grenseendringer (kommune/fylke) – *min beslutning*
Ingen omregning av gamle tall til nye grenser i v1 (for valg kan det ikke gjøres eksakt). Appen bruker tabellenes egne regionkoder og viser en tydelig **advarsel i diagrammet/undertittelen** når valgt region er berørt av sammenslåing/deling i perioden (f.eks. fylkesdelingen 2024, kommunesammenslåingene 2020). KLASS brukes til å finne slike endringer og til navnelister – ikke til omregning.

## Standardmål per økonomi-/arbeidsmal – *min beslutning*
Én hovedserie per mal (enkelt for eier), med en enkel «variant»-velger bare der det er naturlig:
- Arbeidsledighet: AKU, **sesongjustert**, prosent av arbeidsstyrken (variant: ujustert).
- BNP-vekst: **Fastlands-Norge, volumendring**, årlig (variant: kvartal, sesongjustert).
- Lønnsutvikling: **gjennomsnittlig årslønn, prosentvis endring** (variant: kroner).
- KPI: 12-månedersendring, totalindeks (variant: KPI-JAE).
Malstrukturen skal derfor støtte valgfrie varianter (liste med navn + koder).

## Søsterapper (mal for konvensjoner)
Kopier struktur, service worker-mønster, versjonsvisning, `CLAUDE.md`-oppsett og loggformat fra `D:\GitHub\Transport` (også `D:\GitHub\El-sparkesykkel`, `D:\GitHub\Ruteinfo`): én `index.html` (ES5-stil, ingen byggesteg), `sw.js` med `CACHE = "…-vNN"`, `manifest.webmanifest`, ikoner, `personvern.html`, `support.html`, «Versjon N» nederst, «Logg» i CLAUDE.md.

## Overlatt til byggeren
- Konkrete, **gjeldende** SSB-tabell-ID-er og koder for hver mal (verifiser mot `/tables?query=` og metadata; unngå avsluttede serier).
- Nøyaktig partifargepalett og partirekkefølge.
- Visuell stil (typografi, farger, layout) innenfor målene over.
- Feilmeldinger på enkel norsk (nett nede, tabell finnes ikke, for mange kall).

## Publisering / drift
- Eget repo på GitHub (eier oppretter repo og slår på Pages; Claude kan ikke opprette repo). Gren `main`, rot.
- Lokal mappe `D:\GitHub\<Navn>` som søsterappene. Egen `CLAUDE.md` med arbeidsregler (norsk, bump versjon + CACHE, logg).
- Navn: foreløpig «SSB-statistikk» – *min beslutning, kan endres*.
