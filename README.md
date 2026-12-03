# SSB-statistikk

Gratis PWA som lager delbare, ferdig formaterte diagram (PNG, SVG) av offisiell statistikk fra Statistisk sentralbyrå (SSB): valg, arbeid, innvandring og økonomi. Velg mal, juster periode, region og tittel, og eksporter. Kilden er alltid oppgitt på diagrammet. Appen kan installeres og virker uten nett med data som er hentet tidligere.

Appen: https://madmoose56.github.io/SSB-statistikk/

## Kjøre lokalt

```
python -m http.server 8000
```

Åpne http://localhost:8000/ (service worker virker bare via http/https, ikke ved å åpne filen direkte).

## Teste

```
node --test test/*.test.js
```

(ikke `node --test test/`). Ingen byggesteg, ingen avhengigheter.

## Kilder og lisens

- Data: Statistisk sentralbyrå (SSB), lisens CC BY 4.0. Appen er ikke utgitt av eller knyttet til SSB.
- Diagrammer: Apache ECharts 5.6.0 (Apache-2.0), lagt i `lib/`.
