// Kommunekart (koroplet / proporsjonale sirkler) for de 80 kommunene.
// Spesifikasjon: { ind, highlight, fylke, controls, height, noclick }
import { Plot, register, spec, redraw } from './core.js';
import { feature, merge, mesh } from 'topojson-client';
import { interpolateLab } from 'd3';
import { L } from '../lib/legacy.js';
import { tall, heltall, endringPst, prosent, kortNavn } from '../lib/format.js';

let topo = null;
let topoP = null;
function loadTopo() {
  if (!topoP) topoP = fetch(new URL('/geo/nn-kommuner.json', location.origin)).then(r => r.json()).then(t => (topo = t));
  return topoP;
}
const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

function robekStatus(nr) {
  const R = L.DATA?.proj?.robek;
  if (!R) return 'ukjent';
  if (R.kommuner && R.kommuner[nr]) return 'i';
  if (R.pending && R.pending[nr]) return 'pend';
  return 'ikke';
}

// Endring i prosent fra siste faktiske 1. januar til 2050 for en serie i FODSEL_DATA.barn
function endrFodsel(nr, serie) {
  const B = L.FODSEL?.barn, o = B?.kommuner?.[String(nr)];
  if (!o) return null;
  const s = serie(o), i0 = B.aar.indexOf(B.faktiskTil), v0 = s[i0], v1 = s[s.length - 1];
  return v0 ? (v1 / v0 - 1) * 100 : null;
}

export const INDIKATORER = {
  endring: {
    navn: 'Folketall 2026–2050', kort: 'Endring mot 2050',
    enhet: 'Endring i folketall 2026–2050, SSB hovedalternativ (MMMM)',
    verdi: k => { const o = L.DATA.proj.kommuner[k.nr]; return o ? (o.main[o.main.length - 1] / o.main[0] - 1) * 100 : null; },
    fmt: v => endringPst(v, 1), type: 'diverging',
  },
  eldre: {
    navn: 'Andel 65+', kort: 'Andel 65 år og over',
    enhet: 'Andel av befolkningen 65 år og over, 1.1.2026',
    verdi: k => k.alder.slice(65).reduce((a, b) => a + b, 0) / k.pop * 100,
    fmt: v => prosent(v, 1), type: 'sequential',
  },
  forsorg: {
    navn: 'Forsørgerbrøk 2050', kort: 'Forsørgerbrøk 2050',
    enhet: 'Personer 65+ per 100 i alderen 20–64 i 2050, SSB MMMM',
    verdi: k => { const o = L.DATA.proj.kommuner[k.nr]; const n = o?.a65?.length; return n ? o.a65[n - 1] / o.a2064[n - 1] * 100 : null; },
    fmt: v => tall(v, 0), type: 'sequential',
  },
  innv: {
    navn: 'Innvandrerbakgrunn', kort: 'Innvandrerbakgrunn',
    enhet: 'Innvandrere og norskfødte med innvandrerforeldre, andel av folketallet',
    verdi: k => k.andel, fmt: v => prosent(v, 1), type: 'sequential',
  },
  sentralitet: {
    navn: 'Sentralitet', kort: 'Sentralitetsklasse',
    enhet: 'SSBs sentralitetsindeks 2024, fra klasse 1 (mest sentral) til 6 (minst sentral). Ingen kommuner i Nord-Norge er i klasse 1 eller 2',
    verdi: k => { const o = L.ELDRE?.kommuner?.[String(k.nr)]; return o && o[0] != null ? o[0] : null; },
    // Faste klasser: fargeprøver i forklaringen i stedet for en skala, så etikettene ikke kuttes i kanten på mobil
    fmt: v => `klasse ${v}`, type: 'sequential', klasser: [3, 4, 5, 6], utenStolpe: true,
    kilde: 'Kilde: SSB, sentralitetsindeks 2024 (KLASS 128), via fetch_eldre.py.',
  },
  barn015: {
    navn: 'Barn 0–15 år mot 2050', kort: 'Barn 0–15 år, endring',
    enhet: 'Endring i antall barn 0–15 år fra 1.1.2026 til 2050, SSB hovedalternativ (MMMM). Små kommuner gir store prosentvise utslag',
    verdi: k => endrFodsel(k.nr, o => o.b05.map((v, i) => v + o.b615[i])),
    fmt: v => endringPst(v, 1), type: 'diverging',
    kilde: 'Kilde: SSB 07459 og 14746 (MMMM), via fetch_fodsler.py.',
  },
  kvinner2039: {
    navn: 'Kvinner 20–39 år mot 2050', kort: 'Kvinner 20–39 år, endring',
    enhet: 'Endring i antall kvinner 20–39 år fra 1.1.2026 til 2050, SSB hovedalternativ (MMMM). Små kommuner gir store prosentvise utslag',
    verdi: k => endrFodsel(k.nr, o => o.k2039),
    fmt: v => endringPst(v, 1), type: 'diverging',
    kilde: 'Kilde: SSB 07459 og 14746 (MMMM), via fetch_fodsler.py.',
  },
  folketall: {
    navn: 'Folketall', kort: 'Folketall 1.1.2026',
    enhet: 'Folketall 1.1.2026 — sirkelflaten er proporsjonal med folketallet',
    verdi: k => k.pop, fmt: v => heltall(v), type: 'size',
  },
  kryss: {
    navn: 'Flere eldre enn unge', kort: 'År da 67+ passerer 18–34',
    enhet: 'Første år med flere innbyggere 67 år og over enn 18–34 år. SSB 07459 (faktisk fra 2020) og 14746 hovedalternativet (MMMM)',
    verdi: k => { const o = L.UNG?.kommuner?.[String(k.nr)]; if (!o) return null; return o.kryss === 'før 2020' ? 2019 : o.kryss == null ? 2051 : o.kryss; },
    fmt: v => (v <= 2019 ? 'før 2020' : v >= 2051 ? 'ikke innen 2050' : String(v)), type: 'sequential',
    skjult: true, rangTitler: ['Senest', 'Tidligst'], utenStolpe: true,
  },
  botid10: {
    navn: 'Botid 10 år eller mer', kort: 'Innvandrere med botid minst 10 år',
    enhet: 'Andel av innvandrerne med ti års botid i Norge eller mer, 1.1.2026. IMDi (kilde SSB)',
    verdi: k => { const o = L.BOFAST?.botid10?.kommuner?.[String(k.nr)]; return o ? o[3] : null; },
    fmt: v => prosent(v, 1), type: 'sequential',
    kilde: 'Kilde: IMDi «Innvandrernes botid» (kilde SSB), alle innvandrere.',
    skjult: true,
  },
  bos2027: {
    navn: 'Bosetting 2027', kort: 'Anmodet bosatt i 2027, per 1 000 innbyggere',
    enhet: 'IMDis anmodning om bosetting av flyktninger i 2027, per 1 000 innbyggere (1.1.2026). Lyseste farge: ikke anmodet',
    verdi: k => { const o = L.BOFAST?.anmodning?.kommuner?.[String(k.nr)]; return o ? o[0] / k.pop * 1000 : null; },
    fmt: v => (v === 0 ? '0' : tall(v, 1)), akse: v => tall(v, 0), type: 'sequential',
    kilde: 'Kilde: IMDi, anmodning om bosetting per kommune 2027 (23.10.2026). Anmodning, ikke vedtak.',
    skjult: true,
  },
  akuttmin: {
    navn: 'Reisetid til akuttsykehus', kort: 'Kjøretid til nærmeste akuttsykehus',
    enhet: 'Kjøretid med bil fra kommunesenteret til nærmeste akuttsykehus, minutter (OSRM; SSB 2019 for fire øykommuner)',
    verdi: k => { const o = L.HELSE?.kommuner?.[String(k.nr)]; return o ? o.min : null; },
    fmt: v => (v >= 60 ? `${Math.floor(v / 60)} t ${v % 60} min` : `${v} min`), akse: v => (v >= 60 ? `${tall(v / 60, 0)} t` : `${v} min`), type: 'sequential',
    kilde: 'Kilde: egen beregning med OSRM (OpenStreetMap) fra kommunesenteret; SSB 12764 (2019) der fergeberegningen er usikker. Sykehus med akuttfunksjon etter Helse Nords regionale utviklingsplan 2027–2042.',
    skjult: true,
  },
  okon: {
    navn: 'Ikke-sysselsatte per 100 sysselsatte', kort: 'Ikke-sysselsatte per 100 sysselsatte',
    enhet: 'Innbyggere som ikke er i arbeid (alle aldre) per 100 sysselsatte, 4. kvartal 2025',
    verdi: k => { const r = L.FORSORG?.regioner?.[String(k.nr)]; return r ? (r.bef.tot - r.s15[1]) / r.s15[1] * 100 : null; },
    fmt: v => tall(v, 1), type: 'sequential',
    kilde: 'Kilde: SSB 13563 (arbeidsstyrkestatus, bosted) og 07459 (fetch_forsorg.py).',
    skjult: true,
  },
  aapufo: {
    navn: 'AAP og uføretrygd', kort: 'AAP eller uføretrygd, 20–66 år',
    enhet: 'Andel av innbyggerne 20–66 år som mottar arbeidsavklaringspenger eller uføretrygd, 4. kvartal 2025',
    verdi: k => { const r = L.FORSORG?.regioner?.[String(k.nr)]; return r ? r.s2066[5] / r.s2066[0] * 100 : null; },
    fmt: v => prosent(v, 1), type: 'sequential',
    kilde: 'Kilde: SSB 13563 (fetch_forsorg.py).',
    skjult: true,
  },
  syssEndr: {
    navn: 'Sysselsatte 2026–2050', kort: 'Endring i sysselsatte 2026–2050',
    enhet: 'Endring i antall sysselsatte bosatte 2026–2050 med dagens sysselsetting per aldersgruppe og SSBs hovedalternativ',
    verdi: k => { const r = L.FORSORG?.regioner?.[String(k.nr)]; return r ? (r.syss[r.syss.length - 1] / r.syss[0] - 1) * 100 : null; },
    fmt: v => endringPst(v, 1), type: 'diverging',
    kilde: 'Kilde: egen beregning fra SSB 07984, 13563 og 14746 (fetch_forsorg.py).',
    skjult: true,
  },
  omsorg2050: {
    navn: 'Omsorgsårsverk 2050', kort: 'Omsorgsårsverk per 100 i alderen 20–64, 2050',
    enhet: 'Omsorgsårsverk som trengs i 2050 «alt annet likt», per 100 innbyggere i alderen 20–64 år',
    verdi: k => { const o = L.ELDRE?.kommuner?.[String(k.nr)]; return o && o[12] != null ? o[12] / o[8] * 100 : null; },
    fmt: v => tall(v, 1), type: 'sequential',
    kilde: 'Kilde: egen beregning fra SSB 14746, 14534, 12003 og 07459 (fetch_eldre.py).',
    skjult: true,
  },
  // NAV-statistikk (fetch_nav.py → NAV_KART). Vises i hovedkartets verktøylinje og i NAV-panelet på fylke og landsdel.
  navLedige: {
    navn: 'Helt ledige (NAV)', kort: 'Helt ledige',
    get enhet() { return `Helt ledige i prosent av arbeidsstyrken, årssnitt ${L.NAVK?.meta?.ledige ?? ''} (NAV). Kommuner der NAV har skjult tallet, er uten farge`; },
    verdi: k => L.NAVK?.kommuner?.[String(k.nr)]?.ledige ?? null,
    fmt: v => prosent(v, 1), type: 'sequential',
    kilde: 'Kilde: NAV, HL060. Måneder NAV har skjult (færre enn fire ledige) er regnet som 1,5.',
  },
  navAap: {
    navn: 'AAP (NAV)', kort: 'Mottakere av AAP',
    get enhet() { return `Mottakere av arbeidsavklaringspenger i prosent av befolkningen 18–66 år, årssnitt ${L.NAVK?.meta?.aap ?? ''} (NAV)`; },
    verdi: k => L.NAVK?.kommuner?.[String(k.nr)]?.aap ?? null,
    fmt: v => prosent(v, 1), type: 'sequential',
    kilde: 'Kilde: NAV, AAP155.',
  },
  navNedsatt: {
    navn: 'Nedsatt arbeidsevne (NAV)', kort: 'Nedsatt arbeidsevne',
    get enhet() { return `Personer med nedsatt arbeidsevne i prosent av befolkningen 18–66 år, årssnitt ${L.NAVK?.meta?.nedsatt ?? ''} (NAV)`; },
    verdi: k => L.NAVK?.kommuner?.[String(k.nr)]?.nedsatt ?? null,
    fmt: v => prosent(v, 1), type: 'sequential',
    kilde: 'Kilde: NAV, NED155.',
  },
  navUfore: {
    navn: 'Uføretrygd (NAV)', kort: 'Mottakere av uføretrygd',
    get enhet() { const d = L.NAVK?.meta?.ufore || ''; return `Mottakere av uføretrygd i prosent av befolkningen 18–67 år, ${d.slice(5) === '09' ? 'september' : d.slice(5) === '12' ? 'desember' : ''} ${d.slice(0, 4)} (NAV)`; },
    verdi: k => L.NAVK?.kommuner?.[String(k.nr)]?.ufore ?? null,
    fmt: v => prosent(v, 1), type: 'sequential',
    kilde: 'Kilde: NAV, Tabell 20/PST220. Samme mål brukes for uføretrygd i hele dashbordet.',
  },
  navMinstepensjon: {
    navn: 'Minstepensjon (NAV)', kort: 'Alderspensjonister med minstepensjon',
    get enhet() { return `Alderspensjonister med minstepensjon i prosent av alle alderspensjonister, september ${L.NAVK?.meta?.minstepensjon ?? ''} (NAV)`; },
    verdi: k => L.NAVK?.kommuner?.[String(k.nr)]?.minstepensjon ?? null,
    fmt: v => prosent(v, 1), type: 'sequential',
    kilde: 'Kilde: NAV, PST011 og PST062 (dagens kommuneinndeling).',
  },
  // Skatt og pendling (fetch_skatt.py → SKATT_DATA, fetch_pendling.py → PENDLING_DATA)
  skattAndel: {
    navn: 'Skatt per innbygger', kort: 'Skatt per innbygger i prosent av landet',
    get enhet() { const a = L.SKATT?.kostra_aar?.slice(-1)[0] ?? ''; return `Skatt på inntekt og formue per innbygger i prosent av landsgjennomsnittet, ${a} (KOSTRA)`; },
    verdi: k => { const S = L.SKATT; if (!S) return null; const a = String(S.kostra_aar.slice(-1)[0]); const v = S.kostra.kommuner[String(k.nr)]?.skatt?.[a], l = S.kostra.landet.skatt?.[a]; return v != null && l ? v / l * 100 : null; },
    fmt: v => prosent(v, 0), type: 'sequential',
    kilde: 'Kilde: SSB 12137 (KOSTRA, kommunekonsern).',
  },
  skatteVekst: {
    navn: 'Skatteinngang hittil i år', kort: 'Endring i skatteinngang hittil i år',
    get enhet() { const m = L.SKATT?.siste_mnd || ''; return `Endring i ordinær skatt til kommunen fra januar til ${['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'][+m.slice(5) - 1] || ''} ${m.slice(0, 4)}, mot samme periode året før`; },
    verdi: k => {
      const S = L.SKATT; if (!S) return null;
      const aar = +S.siste_mnd.slice(0, 4), s = S.inngang.kommuner[String(k.nr)];
      const i = s?.[aar], f = s?.[aar - 1]; if (!i || !f) return null;
      const m = i.reduce((x, v, j) => (v != null ? j : x), -1);
      return m >= 0 && f[m] ? (i[m] / f[m] - 1) * 100 : null;
    },
    fmt: v => endringPst(v, 1), type: 'diverging',
    kilde: 'Kilde: SSB 07022 (skatteregnskapet). Veksten påvirkes også av lønnsvekst og skattøren.',
  },
  pendNetto: {
    navn: 'Netto pendling', kort: 'Netto innpendling i prosent av sysselsatte bosatte',
    get enhet() { const a = L.PENDLING?.aar?.slice(-1)[0] ?? ''; return `Innpendlere minus utpendlere i prosent av sysselsatte som bor i kommunen, 4. kvartal ${a}. Positivt: flere pendler inn enn ut`; },
    verdi: k => { const d = L.PENDLING?.kommuner?.[String(k.nr)]; if (!d?.aar?.length) return null; const i = d.aar.length - 1; return d.bosatte[i] ? (d.inn[i] - d.ut[i]) / d.bosatte[i] * 100 : null; },
    fmt: v => endringPst(v, 1), type: 'diverging',
    kilde: 'Kilde: SSB 03321 (sysselsatte 15–74 år etter bosteds- og arbeidskommune).',
  },
  // Sysselsettingsrate 20–66 år, 4. kvartal 2025 (SSB 11607, k.syss; samme som sysselsettingskortet på kommunesiden)
  syssRate: {
    navn: 'Sysselsettingsrate', kort: 'Sysselsatte i prosent av befolkningen 20–66 år',
    enhet: 'Sysselsatte i prosent av befolkningen 20–66 år, 4. kvartal 2025',
    verdi: k => k.syss?.rate?.tot ?? null,
    fmt: v => prosent(v, 1), type: 'sequential',
    kilde: 'Kilde: SSB 11607.',
  },
  syssInnv: {
    navn: 'Innvandrere i arbeid', kort: 'Sysselsatte innvandrere i prosent av innvandrere 20–66 år',
    enhet: 'Sysselsatte innvandrere i prosent av innvandrere 20–66 år, 4. kvartal 2025',
    verdi: k => k.syss?.rate?.zzz ?? null,
    fmt: v => prosent(v, 1), type: 'sequential',
    kilde: 'Kilde: SSB 11607. Kommuner der SSB ikke oppgir tallet, er grå.',
  },
  // Arbeidsplasser etter næring (fetch_naering_kommune.py → NAERING_K, SSB 07984)
  arbVekst: {
    navn: 'Arbeidsplasser, endring', kort: 'Endring i antall arbeidsplasser',
    get enhet() { const a = L.NAERINGK?.aar || []; return `Endring i antall sysselsatte med arbeidssted i kommunen, 4. kvartal ${a[0] ?? ''}–${a[a.length - 1] ?? ''}`; },
    verdi: k => { const t = L.NAERINGK?.kommuner?.[String(k.nr)]?.arb?.['00-99']; if (!t) return null; const a = t[0], b = t[t.length - 1]; return a && b != null ? (b / a - 1) * 100 : null; },
    fmt: v => endringPst(v, 1), type: 'diverging',
    kilde: 'Kilde: SSB 07984 (sysselsatte 15–74 år etter arbeidssted).',
  },
  primaerAndel: {
    navn: 'Jordbruk, skogbruk og fiske', kort: 'Andel arbeidsplasser i jordbruk, skogbruk og fiske',
    get enhet() { const a = L.NAERINGK?.aar?.slice(-1)[0] ?? ''; return `Arbeidsplasser i jordbruk, skogbruk og fiske i prosent av alle arbeidsplasser i kommunen, 4. kvartal ${a}`; },
    verdi: k => { const d = L.NAERINGK?.kommuner?.[String(k.nr)]?.arb; if (!d) return null; const v = d['01-03']?.slice(-1)[0], t = d['00-99']?.slice(-1)[0]; return v != null && t ? v / t * 100 : null; },
    fmt: v => prosent(v, 1), type: 'sequential',
    kilde: 'Kilde: SSB 07984. Kommuner der SSB har skjult tallet, er grå.',
  },
  robek: {
    navn: 'ROBEK', kort: 'ROBEK-status',
    enhet: 'Kommuner registrert i ROBEK (kommuneloven § 28-1)',
    verdi: k => robekStatus(k.nr), fmt: v => ({ i: 'Registrert i ROBEK', pend: 'Innmelding under behandling', ikke: 'Ikke registrert', ukjent: '–' })[v], type: 'cat',
  },
};

// Gruppene i kartmenyen (hovedkartet på landsdels- og fylkessidene)
const GRUPPER = [
  ['Befolkning', ['endring', 'folketall', 'eldre', 'forsorg', 'innv', 'sentralitet', 'barn015', 'kvinner2039']],
  ['Arbeid', ['syssRate', 'syssInnv', 'pendNetto', 'arbVekst', 'primaerAndel']],
  ['NAV', ['navLedige', 'navAap', 'navNedsatt', 'navUfore', 'navMinstepensjon']],
  ['Økonomi', ['skattAndel', 'skatteVekst', 'robek']],
];

// Fargeskalaen i forklaringen: første etikett er midtstilt over venstre ende, så den trenger litt luft
// for ikke å havne helt i skjermkanten på mobil (f.eks. «−40 %»).
const RAMPE = { marginLeft: 14, width: 254 };

function colorScale(def, values) {
  const nums = values.filter(v => typeof v === 'number' && Number.isFinite(v));
  if (def.type === 'diverging') {
    const m = Math.max(...nums.map(Math.abs));
    const lim = Math.ceil(m / 5) * 5;
    return { type: 'diverging', domain: [-lim, lim], pivot: 0, range: [css('--neg'), css('--panel'), css('--pos')], interpolate: 'lab', legend: true, ...RAMPE, tickFormat: v => endringPst(v, 0), label: null };
  }
  if (def.type === 'sequential' && def.klasser) {
    const n = def.klasser.length, f = interpolateLab(css('--line'), css('--accent'));
    return { type: 'ordinal', domain: def.klasser, range: def.klasser.map((_, i) => f(n > 1 ? i / (n - 1) : 1)), legend: true, tickFormat: v => def.fmt(v), label: null };
  }
  if (def.type === 'sequential') {
    const lo = Math.min(...nums), hi = Math.max(...nums);
    return { type: 'linear', domain: [lo, hi], range: [css('--line'), css('--accent')], interpolate: 'lab', legend: true, ...RAMPE, tickFormat: def.akse || (v => def.fmt(v).replace(/,0 %$/, ' %')), label: null };
  }
  if (def.type === 'cat') {
    return { domain: ['i', 'pend', 'ikke'], range: [css('--neg'), css('--warn'), css('--line')], legend: true, tickFormat: v => def.fmt(v), label: null };
  }
  return null;
}

function render(el, width) {
  const s = spec(el);
  if (!topo) {
    loadTopo().then(() => redraw(el));
    const p = document.createElement('div'); p.className = 'nn-chart-note'; p.textContent = 'Laster kart …';
    return p;
  }
  const ind = s.ind && INDIKATORER[s.ind] ? s.ind : 'endring';
  const def = INDIKATORER[ind];
  const geoAll = feature(topo, topo.objects.nn);
  const byNr = new Map(L.K.map(k => [k.nr, k]));
  for (const f of geoAll.features) {
    const k = byNr.get(f.properties.nr);
    f.properties.k = k;
    f.properties.v = k ? def.verdi(k) : null;
    f.properties.region = L.KREGION[String(f.properties.nr)] || null;
  }
  const focus = s.fylke && s.fylke !== 'Alle' ? geoAll.features.filter(f => f.properties.k?.fylke === s.fylke) : geoAll.features;
  const focusFC = { type: 'FeatureCollection', features: focus };
  const side = s.side !== false && width >= 760;
  const mapW = side ? Math.round(width * 0.6) : width;
  const height = s.height || Math.round(Math.min(720, Math.max(380, mapW * (s.fylke && s.fylke !== 'Alle' ? 0.95 : 1.12))));

  // Regiongrenser som sammenslåtte flater
  const regionMesh = mesh(topo, topo.objects.nn, (a, b) => a !== b && (L.KREGION[String(a.properties.nr)] !== L.KREGION[String(b.properties.nr)]));
  const fylkeMesh = mesh(topo, topo.objects.nn, (a, b) => a !== b && (String(a.properties.nr).slice(0, 2) !== String(b.properties.nr).slice(0, 2)));
  const outline = merge(topo, topo.objects.nn.geometries);

  const scale = colorScale(def, geoAll.features.map(f => f.properties.v));
  const hl = s.highlight ? geoAll.features.find(f => f.properties.nr === s.highlight) : null;
  const centroids = geoAll.features.map(f => ({ ...f.properties, f }));
  const tipText = d => {
    const k = d.k; if (!k) return d.navn;
    const regNavn = (L.REGIONS.find(r => r.id === d.region) || {}).navn;
    return `${k.navn}\n${def.kort}: ${def.fmt(d.v)}\n${k.fylke}${regNavn ? ' · ' + regNavn : ''}\nFolketall ${L.BEFK ? L.BEFK.dato_norsk : '1.1.2026'}: ${heltall(L.BEFK?.kommuner?.[k.nr] ?? k.pop)}`;
  };

  const isSize = def.type === 'size';
  const smal = mapW < 480;
  const marks = [
    Plot.geo(geoAll, {
      fill: isSize ? css('--panel') : (f => f.properties.v == null ? css('--panel') : f.properties.v),
      stroke: css('--bg'), strokeWidth: 0.6,
      fillOpacity: f => (s.fylke && s.fylke !== 'Alle' && f.properties.k?.fylke !== s.fylke) ? 0.25 : 1,
    }),
    Plot.geo(regionMesh, { stroke: css('--ink-3'), strokeWidth: 0.9, strokeOpacity: 0.8 }),
    Plot.geo(fylkeMesh, { stroke: css('--ink-2'), strokeWidth: 1.4 }),
    Plot.geo(outline, { stroke: css('--ink-3'), strokeWidth: 0.6 }),
    isSize && Plot.dot(centroids, Plot.centroid({ geometry: d => d.f, r: d => d.v, fill: css('--accent'), fillOpacity: 0.55, stroke: css('--accent-text'), strokeWidth: 0.8 })),
    hl && Plot.geo([hl], { stroke: css('--accent-text'), strokeWidth: 2.8, fill: 'none' }),
    // Smale kart: tipset er bredere enn halve kartet og blir kuttet. Der markeres kommunen med en ring,
    // og teksten vises i en fast linje under kartet (se info nedenfor).
    smal
      ? Plot.dot(centroids, Plot.pointer(Plot.centroid({ geometry: d => d.f, r: 5, fill: 'none', stroke: css('--accent-text'), strokeWidth: 2 })))
      : Plot.tip(centroids, Plot.pointer(Plot.centroid({ geometry: d => d.f, title: tipText, fill: css('--raised'), stroke: css('--line'), textPadding: 9, fontSize: 12 }))),
  ].filter(Boolean);

  const fig = Plot.plot({
    width: mapW, height,
    projection: { type: 'transverse-mercator', rotate: [-17, -66], domain: focusFC, inset: 8 },
    color: scale || undefined,
    r: isSize ? { range: [1.5, Math.max(14, width / 26)] } : undefined,
    style: { background: 'transparent', fontFamily: 'var(--font-sans)', color: 'var(--ink-3)', fontSize: '12px', overflow: 'hidden' },
    marks,
  });
  const svg = fig.tagName === 'svg' ? fig : fig.querySelector('svg');
  if (svg) {
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', `Kart over kommunene i Nord-Norge: ${def.enhet}`);
  }
  // Berøring på smale kart: første trykk viser kommunen i infolinjen, nytt trykk på samme kommune åpner
  // kommunesiden. Mus åpner som før med ett klikk. Plot lar valget stå etter et berøringstrykk.
  let pekertype = 'mouse', bekreftet = null;
  const toTrykk = () => smal && !s.noclick && pekertype !== 'mouse';
  ['pointerover', 'pointerdown', 'pointermove'].forEach(t => fig.addEventListener(t, e => { pekertype = e.pointerType || 'mouse'; }, true));
  if (!s.noclick) {
    fig.style.cursor = 'pointer';
    fig.addEventListener('click', () => {
      const v = fig.value; if (!v || !v.nr) return;
      if (toTrykk() && bekreftet !== v.nr) { bekreftet = v.nr; return; }
      location.href = `kommune.html?k=${v.nr}`;
    });
  }

  // Fast linje under smale kart: kommunen i fet skrift og verdien, deretter fylke, region og folketall
  let info = null;
  if (smal) {
    info = document.createElement('div');
    info.className = 'nn-kart-info';
    info.setAttribute('aria-live', 'polite');
    const tom = () => { info.textContent = 'Velg en kommune i kartet for å se tallet.'; info.classList.add('tom'); };
    tom();
    fig.addEventListener('input', () => {
      const d = fig.value;
      if (!d || !d.k) return tom();
      const [navn, verdi, ...resten] = tipText(d).split('\n');
      const l1 = document.createElement('div'), b = document.createElement('b');
      b.textContent = navn; l1.append(b, ` · ${verdi}`);
      const l2 = document.createElement('div'); l2.className = 'nn-kart-info-sub'; l2.textContent = resten.join(' · ');
      const linjer = [l1, l2];
      if (toTrykk()) {
        const l3 = document.createElement('a'); l3.className = 'nn-kart-info-lenke';
        l3.href = `kommune.html?k=${d.nr}`; l3.textContent = 'Trykk igjen, eller her, for å åpne kommunesiden →';
        linjer.push(l3);
      }
      info.classList.remove('tom'); info.replaceChildren(...linjer);
    });
  }

  const out = [];
  if (s.controls) {
    // Menyen er delt i grupper (GRUPPER); kartlag som ikke står i en gruppe, havner under «Annet».
    const bar = document.createElement('div');
    bar.className = 'nn-kartmeny';
    const synlige = Object.entries(INDIKATORER).filter(([key, d]) => !d.skjult || key === ind).map(([key]) => key);
    const plassert = new Set(GRUPPER.flatMap(([, ks]) => ks));
    const grupper = GRUPPER.map(([navn, ks]) => [navn, ks.filter(k => synlige.includes(k))])
      .concat([['Annet', synlige.filter(k => !plassert.has(k))]]).filter(([, ks]) => ks.length);
    const knapp = key => `<button type="button" data-ind="${key}" aria-pressed="${key === ind}" aria-selected="${key === ind}">${INDIKATORER[key].navn.replace(/ \(NAV\)$/, '')}</button>`; // gruppen heter NAV
    bar.innerHTML = grupper.map(([navn, ks]) =>
      `<div class="nn-kartmeny-gr" role="group" aria-label="${navn}"><span class="nn-kartmeny-t">${navn}</span><div class="nn-seg">${ks.map(knapp).join('')}</div></div>`).join('');
    bar.addEventListener('click', e => {
      const b = e.target.closest('button[data-ind]'); if (!b) return;
      el.dataset.spec = JSON.stringify({ ...s, ind: b.dataset.ind });
      redraw(el);
    });
    out.push(bar);
  }
  const cap = document.createElement('div'); cap.className = 'nn-chart-note'; cap.textContent = def.enhet + '.';
  out.push(cap);
  if (side || s.rank) {
    const grid = document.createElement('div');
    grid.className = 'nn-kart-grid';
    const left = document.createElement('div'); left.append(...[fig, info].filter(Boolean));
    grid.append(left, rankPanel(def, ind, geoAll.features, s));
    out.push(grid);
  } else out.push(...[fig, info].filter(Boolean));
  const src = document.createElement('div'); src.className = 'nn-source';
  src.textContent = (def.kilde || 'Kilde: SSB (folketall, framskriving 14746, innvandring 09817), KDD (ROBEK).') + ' Kart: Kartverket, CC BY 4.0. Tykk linje = fylkesgrense, tynn = regiongrense (SØA 2026).';
  out.push(src);
  return out;
}

function rankPanel(def, ind, features, s) {
  const box = document.createElement('div');
  box.className = 'nn-rank';
  const rows = features.map(f => f.properties).filter(d => d.k && d.v != null && (!s.fylke || s.fylke === 'Alle' || d.k.fylke === s.fylke));
  if (def.type === 'cat') {
    const inR = rows.filter(d => d.v === 'i').sort((a, b) => b.k.pop - a.k.pop);
    const pend = rows.filter(d => d.v === 'pend');
    const R = L.DATA?.proj?.robek || {};
    box.innerHTML = `<div class="nn-rank-h">${inR.length} av ${rows.length} kommuner i ROBEK</div>
      <div class="nn-rank-sub">Per ${R.oppdatert || '–'}${pend.length ? ` · ${pend.length} under behandling` : ''}</div>
      <ol class="nn-rank-list">${inR.map(d => `<li><a href="kommune.html?k=${d.nr}">${kortNavn(d.k.navn)}</a><span>${(R.kommuner[d.nr] || '').toUpperCase()}</span></li>`).join('')}</ol>`;
    return box;
  }
  rows.sort((a, b) => b.v - a.v);
  const max = Math.max(...rows.map(d => Math.abs(d.v)));
  const li = d => {
    const w = Math.max(2, Math.abs(d.v) / max * 100);
    const col = def.type === 'diverging' ? (d.v < 0 ? 'var(--neg)' : 'var(--pos)') : 'var(--accent)';
    const bar = def.utenStolpe ? '<span class="nn-rank-bar"></span>' : `<span class="nn-rank-bar"><i style="width:${w}%;background:${col}"></i></span>`;
    return `<li><a href="kommune.html?k=${d.nr}">${kortNavn(d.k.navn)}</a>${bar}<span class="num">${def.fmt(d.v)}</span></li>`;
  };
  const [hoy, lav] = def.rangTitler || ['Høyest', 'Lavest'];
  box.innerHTML = `<div class="nn-rank-h">${hoy}</div><ol class="nn-rank-list">${rows.slice(0, 6).map(li).join('')}</ol>
    <div class="nn-rank-h">${lav}</div><ol class="nn-rank-list">${rows.slice(-6).reverse().map(li).join('')}</ol>
    <div class="nn-rank-sub">${rows.length} kommuner. Navn er klikkbare.</div>`;
  return box;
}

register('kart', render);
// Kartfarger er beregnet fra temaet; tegn på nytt ved temabytte.
window.addEventListener('nn:tema', () => document.querySelectorAll('[data-nnchart="kart"]').forEach(redraw));
