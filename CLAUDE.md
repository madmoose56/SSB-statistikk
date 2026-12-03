# SSB-statistikk – prosjektnotater for Claude Code

Svar alltid på norsk (bokmål). Eieren, Stein Arne, skriver norsk og er ikke utvikler: forklar enkelt og gi korte steg.

## Hva appen er
PWA som lager delbare, ferdig formaterte diagram (PNG) av offisiell statistikk fra SSB: valg, arbeid, innvandring, økonomi. Velg mal, juster periode/region/tittel, eksporter (PNG, SVG eller kopier til utklippstavle). Kilde alltid oppgitt på diagrammet (SSB, CC BY 4.0). Spec: `docs/superpowers/specs/2026-12-01-ssb-statistikk-design.md`, plan: `docs/superpowers/plans/2026-12-02-ssb-statistikk-v1.md`.

## Filer (alt i repoets rot)
- `index.html` – appen (HTML+CSS+JS, ES5-stil, ingen byggesteg). Versjon vises nederst («Versjon N»).
- `js/format.js` – tall- og datoformat (norsk).
- `js/ssb.js` – URL-bygging, JSON-stat2-parsing, `toSeries`, `fetchTable` (cache, rate limiter, norske feilmeldinger).
- `js/cache.js` – localStorage-cache (alle nøkler prefikset `ssbstat:`, rydder egne oppføringer eldre enn 30 dager og ved full kvote) og rate limiter.
- `js/export.js` – eksport av diagrammet: PNG, SVG og kopier til utklippstavle.
- `js/templates.js` – malregisteret (11 maler, 4 temaer).
- `js/charts.js` – ECharts-option, partifarger, eksportstørrelse.
- `js/regions.js` – regionvalg (norsk sortering) og grenseadvarsel fra KLASS (131 kommuner, 104 fylker; cache 30 dager).
- `test/` – `node --test test/*.test.js` (ikke `node --test test/`). `scripts/verify-templates.js` kontrollerer maler mot SSB live (manuelt, sjelden).
- `scripts/make-icons.js` – lager ikonene.
- `sw.js` – service worker (`CACHE = "ssbstat-vN"`): appfiler lagres ved første besøk (cache først, navigasjon nettverk først). Fyller cachen på igjen selv om en søsterapp har slettet den. Rører ikke data.ssb.no.
- `lib/echarts.min.js` – ECharts lokalt (`lib/ECHARTS-VERSION.txt`).
- `manifest.webmanifest`, `icon-180.png`, `icon-512.png`, `personvern.html`, `support.html`.

## Teknikk
- SSB PxWebApi v2 `https://data.ssb.no/api/pxwebapi/v2` (json-stat2, CORS åpent, grense ca. 30 kall/min per IP; appen holder seg under det).
- ECharts 5.6.0 ligger lokalt i `lib/` (Apache-2.0), ingen CDN, slik at appen virker offline.
- Diagrammet tegnes i full eksportstørrelse (1920×1080 eller 1080×1080) og skaleres ned på skjermen.

## Arbeidsregler (fra eieren)
- Skriv norsk bokmål, kort og enkelt. Si tydelig hva som er testet lokalt og hva som ikke er det.
- **Bump «Versjon N» i index.html og `CACHE` i sw.js sammen ved utgivelse** (testen sjekker at tallene stemmer), og legg en linje i «Logg».
- Etter utgivelse trengs to innlastinger (reload) for å se ny versjon: første laster fra gammel cache mens ny hentes. Service workeren rører bare cacher som heter `ssbstat-*` (andre Pages-apper deler opphav).
- Nye filer som appen trenger offline (js, bilder, sider) må legges i `PRECACHE` i sw.js; testen `test/sw.test.js` varsler om noe mangler.
- Ikke hamre SSBs API under testing.
- Du kan ikke opprette GitHub-repo selv: eieren oppretter repoet og slår på Pages.

## Logg
- v1: første utgave (alle 11 maler, eksport, offline).
- v2: sluttgjennomgang. Kontekstlinje (region · periode · variant) i eksportert diagram; sw.js leger seg selv når søsterapper sletter cachen; localStorage-nøkler med prefiks `ssbstat:` og opprydding; eksport låst til grensesjekken er ferdig; topp 12 oppgis for valgmalene; metadata-race rettet; riktig tekst for nytt kommunenummer; «(lagret kopi)» i statuslinjen; .gitignore.
