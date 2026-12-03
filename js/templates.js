(function (root, f) {
  if (typeof module === 'object' && module.exports) { module.exports = f(); }
  else { (root.SSBStat = root.SSBStat || {}).templates = f(); }
})(this, function () {
  'use strict';

  // Tabellvalg verifisert mot SSB-metadata 2026-12-03 (scripts/verify-templates.js).
  // Selections: dimensjon -> kode, kodeliste eller '*'. Uttrykk som top(1) betyr siste periode.
  var NACE_GRUPPER = ['01-03', '05-09', '10-33', '35-39', '41-43', '45-47', '49-53', '55-56',
    '58-63', '64-66', '68-75', '77-82', '84', '85', '86-88', '90-99'];

  var TEMPLATES = [
    {
      id: 'valg-storting-parti', theme: 'valg',
      title: 'Stortingsvalg: oppslutning per parti',
      tableId: '08092',
      selections: { Region: '0', PolitParti: '*', ContentsCode: 'GodkjenteProsent', Tid: ['2021', '2025'] },
      defaultSubtitle: 'De 12 største partiene',
      xDim: 'PolitParti', seriesDim: 'Tid', chartType: 'hbar', unit: 'prosent', decimals: 1,
      top: 12,
      userChoices: ['period', 'region'],
      notes: 'Region: 0 = hele landet, ellers fylke (kode fra tabellen). Tid: valgår, siste to som standard.'
    },
    {
      id: 'valg-kommune-parti', theme: 'valg',
      title: 'Kommunestyrevalg: oppslutning i kommunen',
      tableId: '10804',
      selections: { Region: '0301', StemmeTidspktNyn: '0', PartiValglistebm: '*', ContentsCode: 'Royster', Tid: ['2019', '2023'] },
      defaultSubtitle: 'De 12 største listene',
      xDim: 'PartiValglistebm', seriesDim: 'Tid', chartType: 'hbar', unit: 'prosent', decimals: 1,
      top: 12, share: true,
      userChoices: ['period', 'region'],
      notes: 'Siste valg er 2023 (tabellen oppdateres etter valget i 2027). RoysterP gir alltid 100 for «Stemmer i alt», så malen henter antall stemmer og appen regner andel (share).'
    },
    {
      id: 'valg-deltakelse', theme: 'valg',
      title: 'Valgdeltakelse over tid',
      tableId: '13151',
      selections: { Valgtype: ['1', '2'], Kjonn: '0', ContentsCode: 'Valgdeltakelse', Tid: '*' },
      xDim: 'Tid', seriesDim: 'Valgtype', chartType: 'line', unit: 'prosent', decimals: 1,
      connectGaps: true, dropEmpty: true,
      userChoices: ['period'],
      notes: 'Valgtype 1 = kommunestyre- og fylkestingsvalg, 2 = stortingsvalg.'
    },
    {
      id: 'arbeid-ledighet', theme: 'arbeid',
      title: 'Arbeidsledighet over tid (AKU)',
      tableId: '13760',
      selections: { Kjonn: '0', Alder: '15-74', Justering: 'S', ContentsCode: 'ArbledProsArbstyrk', Tid: '*' },
      xDim: 'Tid', seriesDim: 'ContentsCode', chartType: 'line', unit: 'prosent av arbeidsstyrken', decimals: 1,
      userChoices: ['period', 'variant'],
      variants: [
        { id: 'sesongjustert', label: 'Sesongjustert', selections: { Justering: 'S' } },
        { id: 'ujustert', label: 'Ujustert', selections: { Justering: 'IS' } }
      ]
    },
    {
      id: 'arbeid-sysselsatte-naring', theme: 'arbeid',
      title: 'Sysselsatte etter næring',
      tableId: '13470',
      selections: { Region: '0', NACE2007: NACE_GRUPPER, ContentsCode: 'Sysselsatte', Tid: 'top(1)' },
      xDim: 'NACE2007', seriesDim: 'ContentsCode', chartType: 'hbar', unit: 'personer', decimals: 0,
      userChoices: ['period', 'region'],
      notes: 'Tabellen har 5-siffernivå; malen velger 16 hovednæringsgrupper (SN2007).'
    },
    {
      id: 'innv-over-tid', theme: 'innvandring',
      title: 'Innvandrere og norskfødte med innvandrerforeldre over tid',
      tableId: '09817',
      selections: { Region: '0', InnvandrKat: ['B', 'C'], Landbakgrunn: '999', ContentsCode: 'Personer1', Tid: '*' },
      xDim: 'Tid', seriesDim: 'InnvandrKat', chartType: 'line', unit: 'personer', decimals: 0,
      userChoices: ['period', 'region'],
      notes: 'Serien starter i 2010 (tabell 05183/13880 har ikke samlet total).'
    },
    {
      id: 'innv-landbakgrunn-top10', theme: 'innvandring',
      title: 'Innvandrere: de 10 største landbakgrunnene',
      tableId: '13880',
      selections: { Kjonn: '0', Landbakgrunn: '*', ContentsCode: 'Innvandrere', Tid: 'top(1)' },
      xDim: 'Landbakgrunn', seriesDim: 'ContentsCode', chartType: 'hbar', unit: 'personer', decimals: 0,
      top: 10, excludeCodes: ['000', '980', '990'],
      userChoices: ['period'],
      notes: 'Topp 10 etter siste periode velges i appen etter henting. Utelatt: 000 Norge, 980 Statsløs og 990 Uoppgitt (tabellen har ingen verdensdel- eller totalkoder; ukjente land har verdien 0, ikke tom).'
    },
    {
      id: 'innv-andel-kommune', theme: 'innvandring',
      title: 'Andel innvandrere: kommuner med høyest andel',
      defaultSubtitle: 'Kommuner med høyest andel innvandrere (topp 15). Små kommuner kan ha høy andel.',
      tableId: '09817',
      selections: { Region: '*', InnvandrKat: 'B-C', Landbakgrunn: '999', ContentsCode: 'AndelBefolkning', Tid: 'top(1)' },
      xDim: 'Region', seriesDim: 'ContentsCode', chartType: 'bar', unit: 'prosent av befolkningen', decimals: 1,
      top: 15, codePattern: '^[0-9]{4}$',
      userChoices: ['period'],
      notes: 'Regionen er x-aksen, så det er ingen regionvelger: appen viser de 15 kommunene (4-sifrede koder; fylker, «Hele landet» og historiske regioner utelates) med høyest andel, sortert synkende. Gjelder innvandrere og norskfødte med innvandrerforeldre.'
    },
    {
      id: 'okon-kpi', theme: 'okonomi',
      title: 'Konsumprisindeksen: 12-månedersendring',
      tableId: '14704',
      selections: { KPIavledetSerie: 'KPI', VareTjenesteGrp: '00', ContentsCode: 'Tolvmanedersendring', Tid: '*' },
      xDim: 'Tid', seriesDim: 'KPIavledetSerie', chartType: 'line', unit: 'prosent', decimals: 1,
      userChoices: ['period', 'variant'],
      variants: [
        { id: 'kpi', label: 'KPI totalt', selections: { KPIavledetSerie: 'KPI' } },
        { id: 'kpi-jae', label: 'KPI-JAE', selections: { KPIavledetSerie: 'KPI-JAE' } }
      ]
    },
    {
      id: 'okon-bnp', theme: 'okonomi',
      title: 'BNP-vekst, Fastlands-Norge',
      tableId: '09189',
      selections: { Makrost: 'bnpb.nr23_9fn', ContentsCode: 'Volum', Tid: '*' },
      xDim: 'Tid', seriesDim: 'Makrost', chartType: 'bar', unit: 'prosent (volumendring)', decimals: 1,
      userChoices: ['period'],
      notes: 'Årlig volumendring. Kvartalsvariant (tabell 09190) er ikke med i v1 fordi variant ikke kan bytte tabell.'
    },
    {
      id: 'okon-lonn', theme: 'okonomi',
      title: 'Lønnsutvikling: gjennomsnittlig årslønn',
      tableId: '14858',
      selections: { ContentsCode: 'ArslonnEndring', Tid: '*' },
      xDim: 'Tid', seriesDim: 'ContentsCode', chartType: 'line', unit: 'prosent endring fra året før', decimals: 1,
      userChoices: ['period', 'variant'],
      variants: [
        { id: 'prosent', label: 'Prosentvis endring', selections: { ContentsCode: 'ArslonnEndring' } },
        { id: 'kroner', label: 'Kroner', selections: { ContentsCode: 'Arslonn' }, unit: 'kr', decimals: 0 }
      ],
      notes: 'Årslønn påløpt (nasjonalregnskapet), per lønnstaker.'
    }
  ];

  function getTemplate(id) {
    for (var i = 0; i < TEMPLATES.length; i++) {
      if (TEMPLATES[i].id === id) { return TEMPLATES[i]; }
    }
    return undefined;
  }

  function byTheme(theme) {
    var out = [];
    for (var i = 0; i < TEMPLATES.length; i++) {
      if (TEMPLATES[i].theme === theme) { out.push(TEMPLATES[i]); }
    }
    return out;
  }

  // Undertittel som står i feltet når malen velges (brukerens egne endringer overstyrer).
  function initialSubtitle(t) { return (t && t.defaultSubtitle) || ''; }

  // Enhet og desimaler for valgt variant (variant kan overstyre malens), ellers malens egne.
  function displayFor(t, variantId) {
    var out = { unit: t.unit, decimals: t.decimals };
    (t.variants || []).forEach(function (v) {
      if (v.id !== variantId) { return; }
      if (v.unit !== undefined) { out.unit = v.unit; }
      if (v.decimals !== undefined) { out.decimals = v.decimals; }
    });
    return out;
  }

  return { TEMPLATES: TEMPLATES, getTemplate: getTemplate, byTheme: byTheme, displayFor: displayFor, initialSubtitle: initialSubtitle };
});
