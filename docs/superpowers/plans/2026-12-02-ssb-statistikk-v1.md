# SSB-statistikk v1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** En installerbar PWA som lager presentasjonsklare linje-/søylediagrammer fra SSB-maler (valg, arbeid, innvandring, økonomi), med PNG/SVG-eksport og automatisk kildelinje.

**Architecture:** Statisk side på GitHub Pages uten byggesteg. `index.html` har UI; små ES5-moduler i `js/` (UMD, slik at Node kan teste dem) håndterer URL-bygging, JSON-stat2-parsing, cache, maler og ECharts-oppsett. Data hentes direkte fra SSB PxWebApi v2 (CORS åpen) og caches lokalt.

**Tech Stack:** HTML/CSS/ES5-JS, Apache ECharts (CDN), service worker, `node:test` (Node 24) for tester. Ingen npm-avhengigheter.

**Spec:** `docs/superpowers/specs/2026-12-01-ssb-statistikk-design.md`

## Global Constraints

- Appen er på norsk bokmål; eier er ikke utvikler – kommentarer og feilmeldinger enkelt og kort.
- Ingen byggesteg, ingen backend, ingen API-nøkler. ES5-stil (som søsterappene `D:\GitHub\Transport` osv.).
- Bruk kun `https://data.ssb.no/api/pxwebapi/v2/` (aldri `/api/v0/` eller «ferdige datasett»). Klassifikasjoner: `https://data.ssb.no/api/klass/v1/`.
- Rate limit 40 kall / 60 s: aldri mer enn 30 kall per 60 s fra appen (egen buffer).
- Hvert eksportert diagram har kildelinje: `Kilde: SSB, tabell NNNNN · hentet DD.MM.ÅÅÅÅ` (CC BY 4.0).
- Norsk tallformat: mellomrom (tynn/vanlig) som tusenskille, komma som desimal.
- Eksportformat: 16:9 og 1:1; PNG (pixelRatio 2), SVG, kopier-til-utklippstavle (fallback nedlasting).
- `sw.js`: `CACHE = "ssbstat-vNN"` bumpes ved hver utgivelse sammen med «Versjon N» i `index.html`; legg linje i «Logg» i `CLAUDE.md`.
- Repo: `madmoose56/SSB-statistikk`, gren `main`, rot; Pages: https://madmoose56.github.io/SSB-statistikk/. Commit og push selv etter hver oppgave som er verifisert.
- v1 har **ikke**: fritt søk, meningsmåling-import, kart, backend.

## Review Focus

Ting designdokumentet ikke sier noe om, men som lett kan ødelegge appen for en bruker:
1. **SSB-svar med manglende verdier** (`null`, «..» for ikke tilgjengelig, partier uten tall i et valgår): diagrammet viser hull/«ikke tilgjengelig», aldri 0 eller krasj. (Test i Task 1 og 4.)
2. **Nett nede / 429 / 400 / tabell fjernet**: enkel norsk feilmelding og fallback til cache hvis den finnes, med «Data fra DD.MM.ÅÅÅÅ (offline)». (Task 2.)
3. **Parti som finnes i ett valg men ikke et annet** (nye/nedlagte lister) ved sammenligning: vises uten krasj, uten feil rekkefølge. (Task 4, 7.)
4. **Region som er endret ved sammenslåing/deling** (fylker 2024, kommuner 2020/2024): advarsel i undertittel, ikke stille feil sammenligning. (Task 6.)
5. **Lang tittel/mange serier** (f.eks. 10 landbakgrunner, 15 partier): tekst klippes ikke i eksport; legender og etiketter leses i begge formater (16:9, 1:1). (Task 4, 5.)

---

## File Structure

```
index.html            UI, ECharts-script, laster js/*.js (versjonstekst nederst)
sw.js                 service worker
manifest.webmanifest  icon-180.png icon-512.png  personvern.html  support.html
CLAUDE.md             arbeidsregler + logg (kopier stil fra D:\GitHub\Transport\CLAUDE.md)
js/format.js          norsk tall/dato-formatering (UMD)
js/ssb.js             URL-bygging, JSON-stat2 -> serier, hent med feilhåndtering (UMD)
js/cache.js           cache + rate limiter, injiserbar storage/klokke (UMD)
js/templates.js       malregister (data, ingen logikk) (UMD)
js/charts.js          buildOption(series, opts) -> ECharts-option, partifarger (UMD)
js/regions.js         region-lister og grenseendringsadvarsel via KLASS (UMD)
js/export.js          PNG/SVG/utklippstavle (kun nettleser)
scripts/verify-templates.js   kontrolltest mot levende SSB-API (Node)
test/*.test.js        node:test
```

UMD-mønster for alle `js/*.js` (testbar i Node, global `SSBStat.<modul>` i nettleser):
`(function (root, f) { if (typeof module === 'object' && module.exports) { module.exports = f(); } else { (root.SSBStat = root.SSBStat || {}).<modul> = f(); } })(this, function () { ... return {...}; });`

Kjør alle tester: `node --test test/`

---

### Task 1: Format og JSON-stat2-lag

**Files:**
- Create: `js/format.js`, `js/ssb.js` (kun rene funksjoner i denne oppgaven), `test/format.test.js`, `test/ssb.test.js`, `test/fixtures/kpi-jsonstat2.json` (lagre ekte svar: `curl -g "https://data.ssb.no/api/pxwebapi/v2/tables/14710/data?lang=no&outputFormat=json-stat2&valueCodes[Tid]=top(6)&valueCodes[ContentsCode]=*"` etter å ha sjekket variabelnavn med `/metadata`)

**Interfaces:**
- Produces (`format`): `formatNumber(n: number|null, decimals: number): string` → `"1 234,5"`, `null` → `"–"`; `formatDate(d: Date): string` → `"02.12.2026"`.
- Produces (`ssb`): `buildDataUrl(tableId: string, selections: {[variable: string]: string[]|string}): string` (bruker `valueCodes[Var]=a,b`, `lang=no`, `outputFormat=json-stat2`, URL-koder verdier, ikke `[ ]`-nøklene); `buildMetadataUrl(tableId): string`; `parseJsonStat(json): {label: string, updated: string, tableId: string, dimensions: [{id, label, codes: string[], labels: string[]}], values: (number|null)[]}`; `toSeries(parsed, {xDim: string, seriesDim: string, fixed: {[dim]: string}}): {categories: string[], series: [{name: string, data: (number|null)[]}]}`.

- [ ] **Step 1: Write failing tests.** `format.test.js`: `formatNumber(1234.5,1) === "1 234,5"`, `formatNumber(null,1) === "–"`, `formatNumber(0.05,2) === "0,05"`, `formatDate(new Date(2026,11,2)) === "02.12.2026"`. `ssb.test.js`: `buildDataUrl("14710",{Tid:["2026M09","2026M10"]})` inneholder `valueCodes[Tid]=2026M09,2026M10` og `lang=no`; `toSeries` på fixturen gir riktig antall kategorier; en celle satt til `null` i fixturen gir `null` i `data` (ikke 0).
- [ ] **Step 2: Run** `node --test test/` → FAIL (moduler mangler).
- [ ] **Step 3: Implement** modulene (ES5, ingen `let/const/=>`). `parseJsonStat` leser `id`, `size`, `dimension[x].category.index/label`, flat `value`-array i radmajor rekkefølge; `status`-felt/`null`/strengen `".."` blir `null`.
- [ ] **Step 4: Run** `node --test test/` → PASS.
- [ ] **Step 5: Commit** `git add js test && git commit -m "feat: format og json-stat2-parsing"`.

### Task 2: Cache, rate limit og henting

**Files:**
- Create: `js/cache.js`, `test/cache.test.js`; Modify: `js/ssb.js` (legg til `fetchTable`)

**Interfaces:**
- Consumes: `buildDataUrl`, `parseJsonStat` (Task 1).
- Produces (`cache`): `createCache({storage: {getItem,setItem}, now: () => number}): {get(key): {value, savedAt}|null, set(key, value): void}`; `createLimiter({max: 30, windowMs: 60000, now}): {acquire(): Promise<void>}` (venter til det er plass i vinduet).
- Produces (`ssb`): `fetchTable(url: string, deps: {fetch, cache, limiter, ttlMs: number}): Promise<{parsed, savedAt: number, fromCache: boolean, stale: boolean}>`; kaster `Error` med `.userMessage` på norsk (`"Ingen nettforbindelse"`, `"SSB er opptatt, prøv igjen om litt"` ved 429, `"Fant ikke tabellen – den kan være avsluttet"` ved 400/404) – men returnerer cachet verdi med `stale: true` hvis noen finnes.

- [ ] **Step 1: Write failing tests** (fake `fetch`, fake `storage`, fake klokke): (a) andre kall innen `ttlMs` gir `fromCache: true` og kaller ikke `fetch`; (b) `fetch` kaster og cache finnes (utløpt) → `stale: true`, ingen exception; (c) `fetch` gir 429 uten cache → exception med `userMessage` om opptatt; (d) 400 → «avsluttet»-melding; (e) limiter: 31 kall på samme tidspunkt → de 30 første løser straks, nr. 31 først etter at klokken er flyttet 60 s.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** som beskrevet. Cache-nøkkel = full URL. Bruk `localStorage` i nettleser (JSON, `savedAt` tidsstempel); fang `QuotaExceededError` ved `set` og fortsett uten cache.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat: cache, rate limiter og fetchTable`.

### Task 3: Malregister og kontrolltest mot SSB

**Files:**
- Create: `js/templates.js`, `scripts/verify-templates.js`, `test/templates.test.js`

**Interfaces:**
- Produces: `TEMPLATES: Template[]` med
  `Template = {id, theme: 'valg'|'arbeid'|'innvandring'|'okonomi', title, tableId, selections: {[dim]: string|string[]|'*'}, xDim, seriesDim, chartType: 'line'|'bar'|'hbar', unit: string, decimals: number, userChoices: ('period'|'region'|'variant')[], variants?: [{id,label,selections}], notes?: string}`; `getTemplate(id): Template|undefined`; `byTheme(theme): Template[]`.
- `verify-templates.js`: for hver mal hent `/tables/{tableId}/metadata`, sjekk at alle dimensjoner/koder i `selections`, `xDim`, `seriesDim` finnes, at siste periode ikke er eldre enn 3 år (med mindre `notes` sier «historisk»), og at tabellen ikke har «avslutta serie» i label. Exit 1 ved avvik. Maks 1 kall per 2 s.

**Utgangspunkt for tabeller (funnet 2026-12-02 via `/tables?query=`; bygger-oppgave: bekreft koder via metadata og velg endelig tabell):**
Stortingsvalg parti per region: `08092` (godkjente stemmer, parti, kommune K, 1945–2025); kommunestyrevalg: `10804` (2007–2023, parti, K); fylkesting: `14377`; valgdeltakelse: `13151` (valgtype, 1829–2025); AKU sesongjustert: `13760` (månedlig, til 2026M10); innvandrere over tid: `05183`/`13880`; landbakgrunn: `05184`; kommune/fylke-andel innvandrere: `09817`; KPI: `14710` (månedlig, 2025=100; 12-månedersendring må sjekkes i ContentsCode, ellers `14708` for KPI-JAE/sesongjustert); BNP/makro: `12880` eller `11721` (Fastlands-Norge, volumendring – velg ved metadata); lønn: velg en «gjennomsnittlig årslønn»-tabell (`12521` er desilfordelt og passer ikke – finn riktig tabell via `/tables?query=lønn+gjennomsnitt`); sysselsatte etter næring: `13470` (5-siffer) eller en grovere tabell – velg den med 8–20 næringsgrupper.
Merk: `03013` (KPI) er avsluttet – bruk ikke.

- [ ] **Step 1: Write failing test** `templates.test.js`: 11 maler totalt (3 valg, 2 arbeid, 3 innvandring, 3 økonomi); unike `id`; alle har `tableId` på 5 sifre, `xDim`, `seriesDim`, `unit`; `byTheme('valg').length === 3`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Write** `templates.js` med de 11 malene (id, norske titler, standard diagramtype fra spesifikasjonen) og `verify-templates.js`.
- [ ] **Step 4: Run** `node --test test/` → PASS; kjør `node scripts/verify-templates.js` → alle OK (rett på maler som feiler; avvik mot tabellvalg ovenfor noteres i `notes`).
- [ ] **Step 5: Commit** `feat: malregister + verify-skript`.

### Task 4: Diagramoppsett (ECharts-option)

**Files:**
- Create: `js/charts.js`, `test/charts.test.js`

**Interfaces:**
- Consumes: `{categories, series}` fra `toSeries`, `formatNumber`.
- Produces: `buildOption(data, opts: {title, subtitle, chartType, unit, decimals, source: string, aspect: '16:9'|'1:1', parties: boolean}): EChartsOption`; `PARTY_COLORS: {[navn]: string}` (Ap, H, FrP, SV, Sp, V, KrF, MDG, R, Andre – offisielle partifarger; ukjent navn → nøytral grå fra fast palett); `fallbackPalette: string[]`; `exportSize(aspect): {width, height}` → `1920×1080` / `1080×1080`.
- Kildelinjen ligger i `graphic`-elementet nederst i option (slik at den følger med i PNG og SVG); `null` i data gir hull (`connectNulls: false`, søyler utelates) og tooltip `«ikke tilgjengelig»`.

- [ ] **Step 1: Write failing tests:** `buildOption` med to serier gir 2 `series`; `chartType:'hbar'` bytter akser; option inneholder kildeteksten i et `graphic`-element; `null` i data forblir `null` i `series[0].data`; `PARTY_COLORS` har nøkkel for 10 partier; `exportSize('1:1')` er `{width:1080,height:1080}`; 15 serier gir `legend` som bryter linjer (scroll av) uten å kaste.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** `buildOption` rent (ingen DOM). Akse- og tooltip-tall via `formatNumber`. Skriftstørrelser skalert etter `aspect`.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat: buildOption og partifarger`.

### Task 5: App-skall og UI

**Files:**
- Create: `index.html`, `manifest.webmanifest`, `icon-180.png`, `icon-512.png`, `personvern.html`, `support.html`, `CLAUDE.md`
- Modify: –

**Interfaces:**
- Consumes: alle `js/*`-moduler, ECharts global `echarts`.
- Produces: i `index.html`: `App.init()`, `App.selectTheme(theme)`, `App.selectTemplate(id)`, `App.render()` (henter via `fetchTable`, bygger option, tegner), `App.state = {theme, templateId, period:{from,to}, region, variant, chartType, aspect, title, subtitle}`.

UI-flyt: temafaner (Valg · Arbeid · Innvandring · Økonomi) → malliste → innstillingspanel (periode, region hvis `userChoices` har den, variant, diagramtype, format 16:9/1:1, redigerbar tittel og undertittel) → diagram → eksportknapper. Statuslinje: «Data fra DD.MM.ÅÅÅÅ · siste periode PPPP» og «(offline)» ved `stale`. Versjon nederst («Versjon 1»). Mal/ikoner/personvern/support: kopier struktur fra `D:\GitHub\Transport`, tilpass tekst.

- [ ] **Step 1: Write failing test:** `test/ui-smoke.test.js` leser `index.html` som tekst og sjekker at alle `js/*.js`-filer er referert, at ECharts-script er med, at `Versjon 1` finnes og at `manifest.webmanifest` er gyldig JSON med `name`, `start_url: "./"`, `display: "standalone"`, to ikoner.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** UI. Test manuelt i nettleser (`python -m http.server` eller tilsvarende; vis kun lokalt) ved 1280 px bredde og mobilbredde 390 px – ingenting overlapper, tittel kan redigeres, valg av mal tegner diagram i < 3 s på cachet data.
- [ ] **Step 4: Run** `node --test test/` → PASS.
- [ ] **Step 5: Commit** `feat: app-skall og UI`.

### Task 6: Regioner og grenseendringsadvarsel

**Files:**
- Create: `js/regions.js`, `test/regions.test.js`, `test/fixtures/klass-changes.json`; Modify: `index.html` (region-nedtrekk)

**Interfaces:**
- Produces: `regionOptions(parsedDim: {codes, labels}): [{code, label}]` (sortert alfabetisk, søkbar i UI); `boundaryWarning(regionCode: string, fromYear: number, toYear: number, changes: [{code, year, kind}]): string|null` → f.eks. `"Obs: Kommunen er slått sammen i 2024 – tall før og etter er ikke direkte sammenlignbare."`; `fetchChanges(classification: 'kommune'|'fylke', deps): Promise<changes[]>` via KLASS (`/classifications/131` kommuner, `/classifications/104` fylker – bekreft ID-ene i KLASS før bruk) med cache (30 dager).

- [ ] **Step 1: Write failing tests:** region berørt i perioden → advarselstekst; region uberørt → `null`; periode som slutter før endringen → `null`; Oslo/Viken/Akershus-fylkesdeling 2024 gir advarsel for fylkeskoder.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement**; vis advarselen i diagrammets undertittel (`subtitle`-feltet i `buildOption`), ikke bare på skjermen.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat: regionvalg og grenseadvarsel`.

### Task 7: Valgmaler (3)

**Files:** Modify: `js/templates.js`, `index.html` (parti-spesifikk visning); Test: `test/valg.test.js`

**Interfaces:** Consumes `TEMPLATES`, `toSeries`, `PARTY_COLORS`. Produces maler `valg-storting-parti`, `valg-kommune-parti` (sammenligning mot forrige valg som ekstra serie), `valg-deltakelse`.

- [ ] **Step 1: Write failing test:** med fixtures fra `08092` og `10804` (lagres under `test/fixtures/`) gir `toSeries` for valgår 2021 og 2025 prosentandeler som summerer til 100 ± 0,5 av godkjente stemmer (beregn andel = parti / sum av alle partier i samme valgår); parti som mangler i 2021 gir `null`, ikke 0.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** andelsberegning (`toShare(series)` i `js/ssb.js`) og de tre malene; partifarger påføres via navn → `PARTY_COLORS`.
- [ ] **Step 4: Run** → PASS; manuell sjekk: velg Oslo og en ny sammenslått kommune → advarsel vises.
- [ ] **Step 5: Commit** `feat: valgmaler`.

### Task 8: Arbeid, innvandring og økonomi (8 maler)

**Files:** Modify: `js/templates.js`; Test: `test/maler-data.test.js` (bruker fixtures)

**Interfaces:** Produces maler `arbeid-ledighet` (variant: sesongjustert/ujustert), `arbeid-sysselsatte-naring`, `innv-over-tid`, `innv-landbakgrunn-top10` (topp 10 etter siste periode: `topN(series, n)` i `js/ssb.js`), `innv-andel-kommune`, `okon-kpi` (variant: totalindeks/KPI-JAE), `okon-bnp` (variant: årlig/kvartal), `okon-lonn`.

- [ ] **Step 1: Write failing tests:** `topN` med 12 serier og n=10 gir 10, sortert synkende på siste ikke-null verdi, serier uten data sist; hver av de 8 malene har fixture som `toSeries` konverterer uten feil og med minst 2 kategorier.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** maler + `topN`; kjør `node scripts/verify-templates.js` til alle mal-ID-er er OK mot levende API (bytt tabell der SSB har erstattet den).
- [ ] **Step 4: Run** `node --test test/` → PASS; manuelt: åpne hver mal og kontroller at tallene stemmer med Statistikkbanken for ett punkt per mal.
- [ ] **Step 5: Commit** `feat: arbeid, innvandring og økonomi-maler`.

### Task 9: Eksport

**Files:** Create: `js/export.js`; Modify: `index.html`; Test: `test/export.test.js` (kun rene hjelpere)

**Interfaces:** Produces `fileName(template, aspect, ext, date): string` → `ssb-<mal-id>-16x9-2026-12-02.png`; `exportPng(chart, aspect): Promise<Blob>`, `exportSvg(option, aspect): string` (egen `echarts.init(null,null,{renderer:'svg',ssr:true,width,height})`), `copyPng(blob): Promise<boolean>` (`ClipboardItem`; `false` ved avslag/manglende støtte → UI laster ned i stedet).

- [ ] **Step 1: Write failing test:** `fileName` gir forventet streng, uten mellomrom/æøå.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** + knapper «Last ned PNG», «Last ned SVG», «Kopier bilde».
- [ ] **Step 4: Run** → PASS; manuelt: eksportert PNG er 1920×1080 / 1080×1080, kildelinjen er synlig og ikke klippet; SVG åpnes i nettleser og viser samme; lim inn i PowerPoint fungerer.
- [ ] **Step 5: Commit** `feat: eksport`.

### Task 10: PWA, offline og publisering

**Files:** Create: `sw.js`; Modify: `index.html` (registrering), `CLAUDE.md` (logg)

**Interfaces:** `sw.js`: `CACHE = "ssbstat-v1"`; precache `index.html`, `js/*.js`, `manifest.webmanifest`, ikoner, ECharts-filen (hostet i repoet som `lib/echarts.min.js` i stedet for CDN, slik at appen virker offline); nettverk-først for `data.ssb.no` med fallback til app-cache (Task 2-cachen dekker data).

- [ ] **Step 1: Write failing test:** `test/sw.test.js` sjekker at hver fil i precache-listen finnes på disk og at `CACHE`-versjonen i `sw.js` stemmer med «Versjon N» i `index.html`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** `sw.js`, last ned ECharts til `lib/`, registrer SW.
- [ ] **Step 4: Run** `node --test test/` → PASS; push til `main`; vent 1–2 min og verifiser på https://madmoose56.github.io/SSB-statistikk/: installerbar i Edge/Chrome, laster med nett av etter ett besøk (Chrome DevTools → Offline), minst én mal fra hvert tema tegner.
- [ ] **Step 5: Commit** `feat: PWA og offline` og push; oppdater «Logg» i `CLAUDE.md`.

---

## Self-review

- **Spesifikasjon dekket:** maler (T3, T7, T8), formater/eksport (T4, T9), kildelinje (T4), norsk format (T1), cache/rate limit (T2), grenseadvarsel (T6), variantvalg (T8), PWA/offline/GitHub (T5, T10), søsterapp-konvensjoner (T5, T10, Global Constraints). Meningsmålinger er utenfor v1, men `fetchTable`/`toSeries` er adskilt fra kilden slik at import kan legges til.
- **Avvik fra spesifikasjonen (min beslutning):** koden deles i små `js/*.js`-filer i stedet for én enkelt `index.html`, for at logikken kan testes automatisk. Fortsatt ingen byggesteg og samme publiseringsflyt. ECharts hostes i repoet for offline.
- **Åpne bygger-valg:** endelig tabell/koder for lønn, BNP og sysselsatte etter næring (kandidater i Task 3); KLASS-klassifikasjons-ID-er for kommuner/fylker (bekreftes i Task 6).
