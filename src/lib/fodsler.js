// Fødsler, fruktbarhet og barnetall (FODSEL_DATA fra fetch_fodsler.py).
// Felles komponent for landsdelssiden, fylkessidene, kommunesiden, «Ung i nord» og metodesiden.
//   fodselKort(reg)   — figurseksjoner for fruktbarhet, fødte og døde og barn og unge; reg = 'nn' | 'Nordland' | 'Troms' | 'Finnmark'
//   barnKort(nr, pop) — kort for barn og unge i én kommune (kommunesiden)
//   fodteDodeGraf(reg, fra) — bare figuren med fødte og døde (brukes på «Ung i nord»)
//   framskrTfrKort()  — SSBs framskrevne fruktbarhet, årgang for årgang (metodesiden)
import { placeholder } from '../charts/core.js';
import { tall, heltall } from './format.js';
import { L } from './legacy.js';

const KODE = { nn: 'nn', Nordland: '18', Troms: '55', Finnmark: '56' };
const NAVN = { nn: 'Nord-Norge', 18: 'Nordland', 55: 'Troms', 56: 'Finnmark', 0: 'hele landet' };
const d2 = v => tall(v, 2);
const pst = v => `${tall(Math.abs(v), 0)} %`;
const dato = iso => { const [y, m, d] = String(iso || '').split('-'); return y ? `${+d}.${+m}.${y}` : ''; };
const hentet = () => `hentet ${dato(L.FODSEL?.hentet)}`;

function seksjon(kicker, tittel, lede, innhold, note = '') {
  return `<section class="exhibit"><div class="kicker">${kicker}</div><h2 class="exhibit-h">${tittel}</h2>` +
    (lede ? `<p class="exhibit-lede">${lede}</p>` : '') + innhold + (note ? `<p class="nn-source" style="margin-top:8px;max-width:46em">${note}</p>` : '') + '</section>';
}

// ─── Samlet fruktbarhet ───
// Troms og Finnmark har ulike regionkoder over tid (19/20 → 54 → 55/56). Seriene skjøtes ikke:
// fylkeslinjene brytes 2020–2023, og det felles tallet for Troms og Finnmark vises stiplet.
function tfrSerier() {
  const T = L.FODSEL.tfr, S = T.serier;
  const sett = (a, b) => T.aar.map((t, i) => (S[a][i] != null ? S[a][i] : S[b][i]));
  return { aar: T.aar, land: S['0'], 18: S['18'], 55: sett('19', '55'), 56: sett('20', '56'), 54: S['54'] };
}

function tfrSeksjon(reg) {
  const kode = KODE[reg], R = tfrSerier(), a = R.aar, n = a.length - 1;
  // Referanseår: toppåret for landet i perioden
  const iTopp = R.land.indexOf(Math.max(...R.land)), t0 = a[iTopp];
  const fall = k => R[k][iTopp] - R[k][n];
  const erNN = kode === 'nn';
  const fylker = ['18', '55', '56'];
  const farge = { 18: 'cat-1', 55: 'cat-5', 56: 'cat-3' };  // blå, gull, cyan: lett å skille
  const serier = [{ navn: 'Hele landet', kort: 'Landet', data: R.land, farge: 'ink', uthev: erNN }];
  fylker.forEach(k => serier.push({ navn: NAVN[k], data: R[k], farge: erNN ? farge[k] : (k === kode ? 'accent' : 'muted'), uthev: k === kode, svak: !erNN && k !== kode }));
  serier.push({ navn: 'Troms og Finnmark (2020–2023)', kort: 'Troms og Finnmark', data: R[54], farge: 'muted', stil: 'stiplet', etikett: false });

  let tittel, lede;
  if (erNN) {
    const merFall = fylker.filter(k => fall(k) > fall('land'));
    tittel = merFall.length === 3
      ? `Fruktbarheten har falt mer i alle tre fylkene i nord enn i landet siden ${t0}`
      : `Fruktbarheten har falt i alle tre fylkene siden ${t0}`;
    lede = `I ${t0} fikk kvinner i Finnmark ${d2(R['56'][iTopp])} barn i snitt, i Nordland ${d2(R['18'][iTopp])} og i Troms ${d2(R['55'][iTopp])}, mot ${d2(R.land[iTopp])} i landet. ` +
      `I ${a[n]} var tallene ${d2(R['56'][n])}, ${d2(R['18'][n])} og ${d2(R['55'][n])}, mot ${d2(R.land[n])}. ` +
      `Alle tre fylkene lå ${fylker.every(k => R[k][iTopp] > R.land[iTopp] + 0.005) ? 'over' : 'på eller over'} landsnivået i ${t0}` +
      `${merFall.length === 3 ? ', og alle har falt mer enn landet' : ''}. ` +
      `${fylker.filter(k => R[k][n] < R.land[n] - 0.005).map(k => NAVN[k]).join(' og ') || 'Ingen av fylkene'} ligger nå under landsnivået.`;
  } else {
    tittel = `Fruktbarheten i ${reg} falt fra ${d2(R[kode][iTopp])} til ${d2(R[kode][n])} barn per kvinne fra ${t0} til ${a[n]}`;
    lede = `Landet falt fra ${d2(R.land[iTopp])} til ${d2(R.land[n])} i samme periode. ${reg} ligger ${R[kode][n] > R.land[n] + 0.005 ? 'over' : R[kode][n] < R.land[n] - 0.005 ? 'under' : 'på'} landsnivået i ${a[n]}.`;
  }
  const graf = placeholder('linjer', {
    x: a, serier, format: 'tall2', brudd: true, hoyde: 300, xTicks: a.filter(t => t % 5 === 0),
    kilde: `SSB 04232, ${hentet()}. Samlet fruktbarhetstall: antall barn en kvinne vil føde i gjennomsnitt dersom fruktbarheten etter alder er som i det aktuelle året.`,
  }, 320);
  const note = 'Troms og Finnmark var ett fylke 2020–2023, og SSB har bare ett felles tall for de årene (stiplet). Linjene for Troms og Finnmark er derfor brutt i stedet for skjøtt. ' +
    'SSBs hovedalternativ forutsetter at fruktbarheten i landet stiger igjen; se <a href="metode.html#fruktbarhet">metodesiden</a>.';
  return seksjon(`Fruktbarhet · ${a[0]}–${a[n]}`, tittel, lede, graf, note);
}

// ─── Fødte og døde ───
function fodteSerie(kode) {
  const F = L.FODSEL.fodte;
  return { aar: F.aar, fodte: F[kode].fodte, dode: F[kode].dode, landF: F['0'].fodte };
}

export function fodteDodeGraf(reg = 'nn', fra = null, opts = {}) {
  if (!L.FODSEL) return '';
  const S = fodteSerie(KODE[reg] || reg);
  const i0 = fra ? Math.max(0, S.aar.indexOf(fra)) : 0;
  return placeholder('linjer', {
    x: S.aar.slice(i0),
    serier: [
      { navn: 'Døde', kort: 'Døde', data: S.dode.slice(i0), farge: 'muted' },
      { navn: 'Levendefødte', kort: 'Fødte', data: S.fodte.slice(i0), farge: 'accent', uthev: true },
    ],
    format: 'tall', xTicks: S.aar.slice(i0).filter(t => t % 5 === 0), hoyde: 280,
    kilde: `SSB 06913, ${hentet()}. Fylkene etter dagens inndeling også bakover i tid (kodelisten «Fylker 2024, sammenslåtte tidsserier»).`,
    ...opts,
  }, 300);
}

function fodteSeksjon(reg) {
  const kode = KODE[reg], S = fodteSerie(kode), a = S.aar, n = a.length - 1;
  const navn = NAVN[kode];
  const over = S.fodte.map((f, i) => f - S.dode[i]);
  // Første år med underskudd i serien, og hvor mange av årene siden som har hatt underskudd.
  // Ikke «hvert år siden» med mindre det faktisk gjelder (Nord-Norge hadde overskudd i 2021).
  const iF = over.findIndex(v => v < 0);
  const nAar = iF >= 0 ? n - iF + 1 : 0, nUnder = iF >= 0 ? over.slice(iF).filter(v => v < 0).length : 0;
  const ORD = ['null', 'ett', 'to', 'tre', 'fire', 'fem', 'seks', 'sju', 'åtte', 'ni', 'ti'];
  const ord = x => ORD[x] || String(x);
  const i09 = a.indexOf(2009) >= 0 ? a.indexOf(2009) : 0;
  const endr = (S.fodte[n] / S.fodte[i09] - 1) * 100, endrL = (S.landF[n] / S.landF[i09] - 1) * 100;
  const tittel = iF < 0 || over[n] >= 0
    ? `${navn} har fortsatt flere fødte enn døde, men antall fødte har falt med ${pst(endr)} siden ${a[i09]}`
    : nUnder === nAar
      ? `Det har dødd flere enn det er født i ${navn} hvert år siden ${a[iF]}`
      : `Det har dødd flere enn det er født i ${navn} i ${ord(nUnder)} av ${ord(nAar)} år siden ${a[iF]}`;
  const lede = `I ${a[n]} ble det født ${heltall(S.fodte[n])} barn, og ${heltall(S.dode[n])} døde` +
    (over[n] < 0 ? ` — et fødselsunderskudd på ${heltall(-over[n])}. ` : ` — et fødselsoverskudd på ${heltall(over[n])}. `) +
    `Antall fødte ${endr < 0 ? 'falt' : 'økte'} med ${pst(endr)} fra ${a[i09]} til ${a[n]}, mot ${pst(endrL)} i hele landet.`;
  return seksjon(`Fødte og døde · ${a[0]}–${a[n]}`, tittel, lede, fodteDodeGraf(kode));
}

// ─── Barn og unge ───
const GR = [['b05', '0–5 år', 'cat-5'], ['b615', '6–15 år', 'accent'], ['b1619', '16–19 år', 'cat-3']];

function barnGraf(o, aar, til, opts = {}) {
  const fi = aar.indexOf(til);
  const serier = [];
  GR.forEach(([f, navn, farge]) => {
    // Faktisk heltrukket til siste 1. januar, framskrevet stiplet derfra (overlapper i basisåret)
    serier.push({ navn: `${navn}, faktisk`, data: o[f].map((v, i) => (i <= fi ? v : null)), farge, etikett: false, uthev: f === 'b615' });
    serier.push({ navn: `${navn}, SSB hovedalternativ`, kort: navn, data: o[f].map((v, i) => (i >= fi ? v : null)), farge, stil: 'stiplet', utenVerdi: true });
  });
  return placeholder('linjer', {
    x: aar, serier, format: 'tall', iDag: til, xTicks: [2000, 2010, 2020, 2030, 2040, 2050], hoyde: 300, null: true,
    kilde: `SSB 07459 (1. januar ${aar[0]}–${til}) og 14746, hovedalternativet MMMM (${til + 1}–${aar[aar.length - 1]}), ${hentet()}.`, ...opts,
  }, 320);
}

function spennTekst(o, aar) {
  const n = aar.length - 1, sum = (s, i) => s.b05[i] + s.b615[i];
  return `I lavt alternativ (LLML) blir det ${heltall(sum(o.lav, o.lav.b05.length - 1))} barn i alderen 0–15 år i ${aar[n]}, i høyt (HHMH) ${heltall(sum(o.hoy, o.hoy.b05.length - 1))}.`;
}

function barnTekst(o, aar, til, navn) {
  const fi = aar.indexOf(til), n = aar.length - 1, i0 = 0;
  const b = i => o.b05[i] + o.b615[i];
  const e50 = (b(n) / b(fi) - 1) * 100, eHist = (b(fi) / b(i0) - 1) * 100;
  return {
    tittel: `${navn} har ${pst(eHist)} ${eHist < 0 ? 'færre' : 'flere'} barn i alderen 0–15 år enn i ${aar[i0]}, og SSB venter ${Math.abs(e50) < 1 ? 'omtrent like mange' : `${pst(e50)} ${e50 < 0 ? 'færre' : 'flere'}`} i ${aar[n]}`,
    lede: `Antall barn 0–15 år ${eHist < 0 ? 'falt' : 'økte'} fra ${heltall(b(i0))} i ${aar[i0]} til ${heltall(b(fi))} i ${til}. I SSBs hovedalternativ blir det ${heltall(b(n))} i ${aar[n]}. ${spennTekst(o, aar)} ` +
      'Barnetallet styrer behovet for barnehage- og skoleplasser og påvirker rammetilskuddet.',
  };
}

function barnSeksjon(reg) {
  const B = L.FODSEL.barn, kode = KODE[reg], o = B.regioner[kode];
  const t = barnTekst(o, B.aar, B.faktiskTil, NAVN[kode]);
  return seksjon(`Barn og unge · ${B.aar[0]}–${B.aar[B.aar.length - 1]}`, t.tittel, t.lede, barnGraf(o, B.aar, B.faktiskTil),
    'Aldersgruppene følger SSBs funksjonelle inndeling: barnehage (0–5), grunnskole (6–15) og videregående (16–19). Framskrivingen er stiplet.');
}

export function fodselKort(reg = 'nn') {
  if (!L.FODSEL || !KODE[reg]) return '';
  return tfrSeksjon(reg) + fodteSeksjon(reg) + barnSeksjon(reg);
}

// Kommunesiden: nr > 0 er kommune, −1/−18/−55/−56 er landsdel og fylker
export function barnKort(nr, pop) {
  const B = L.FODSEL?.barn;
  if (!B) return '';
  const agg = { '-1': 'nn', '-18': '18', '-55': '55', '-56': '56' }[String(nr)];
  const o = agg ? B.regioner[agg] : B.kommuner[String(nr)];
  if (!o) return '';
  const navn = agg ? NAVN[agg] : (L.K.find(k => k.nr == nr)?.navn || 'Kommunen'); // eslint-disable-line eqeqeq
  const t = barnTekst(o, B.aar, B.faktiskTil, navn);
  const smaa = !agg && pop && pop < 1500 ? ' Kommunen er liten, og noen få barn gir store prosentvise utslag.' : '';
  return `<div class="card" style="margin-bottom:18px"><div class="ch"><h3>Barn og unge 2000–2050</h3></div>` +
    `<p class="hint" style="margin:0 0 10px;font-size:12px">${t.lede}${smaa}</p>` + barnGraf(o, B.aar, B.faktiskTil, { hoyde: 260 }) + '</div>';
}

// ─── SSBs framskrevne fruktbarhet, årgang for årgang (metodesiden) ───
export function framskrTfrKort() {
  const F = L.FODSEL;
  if (!F) return '';
  const T = tfrSerier(), A = F.framskrTfr;
  const aar = []; for (let t = T.aar[0]; t <= 2050; t++) aar.push(t);
  const reg = t => { const i = T.aar.indexOf(t); return i >= 0 ? T.land[i] : null; };
  const serier = A.map((g, j) => ({
    navn: `Framskriving ${g.argang} (SSB ${g.tabell})`, kort: String(g.argang),
    data: aar.map(t => { const i = g.aar.indexOf(t); return i >= 0 ? g.hoved[i] : null; }),
    farge: j === A.length - 1 ? 'accent' : 'muted', stil: 'stiplet', utenVerdi: true, uthev: j === A.length - 1,
  }));
  serier.push({ navn: 'Registrert (SSB 04232)', kort: 'Registrert', data: aar.map(reg), farge: 'ink', uthev: true });
  const sist = A[A.length - 1];
  const band = { x: sist.aar, lo: sist.lav, hi: sist.hoy };

  // Avvik mellom framskrevet og registrert for år etter hver årgangs første år
  const avvik = A.map(g => {
    const d = g.aar.map((t, i) => (t > g.aar[0] && reg(t) != null ? { t, v: g.hoved[i] - reg(t) } : null)).filter(Boolean);
    return { argang: g.argang, aar: d.map(x => x.t), snitt: d.length ? d.reduce((s, x) => s + x.v, 0) / d.length : null };
  });
  const over = avvik.filter(x => x.snitt != null && x.snitt > 0.005);
  const under = avvik.filter(x => x.snitt != null && x.snitt < -0.005);
  const iL = T.aar.length - 1;
  // «Stiger»: hovedalternativet i 2040 ligger minst 0,05 over nivået i årgangens første år
  const stiger = g => { const i40 = g.aar.indexOf(2040); const r0 = reg(g.aar[0]) ?? g.hoved[0]; return i40 >= 0 && g.hoved[i40] > r0 + 0.05; };
  const opp = A.filter(stiger).map(g => g.argang), flat = A.filter(g => !stiger(g)).map(g => g.argang);
  const liste = xs => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} og ${xs[xs.length - 1]}` : String(xs[0]));
  const tekst =
    `Hovedalternativet i årgangene ${liste(opp)} forutsetter at fruktbarheten i landet stiger fra nivået da framskrivingen ble laget. ` +
    (flat.length ? `${liste(flat)}-årgangen la inn et omtrent uendret nivå. ` : '') +
    (over.length ? `Framskrivingene fra ${liste(over.map(x => x.argang))} lå i gjennomsnitt over det registrerte tallet for årene etterpå. ` : '') +
    under.map(x => `${x.argang}-framskrivingen lå litt under det registrerte tallet for ${liste(x.aar)}. `).join('') +
    `I ${sist.argang}-årgangen stiger fruktbarheten fra ${d2(reg(T.aar[iL]))} i ${T.aar[iL]} til ${d2(sist.hoved[sist.aar.indexOf(2030)])} i 2030 og ${d2(sist.hoved[sist.aar.indexOf(2040)])} i 2040. ` +
    `Det skraverte feltet er spennet mellom lav (LMM) og høy (HMM) fruktbarhet i ${sist.argang}-årgangen.`;
  return `<p>${tekst}</p>` + placeholder('linjer', {
    x: aar, serier, band, format: 'tall2', xTicks: [2010, 2020, 2030, 2040, 2050], hoyde: 340,
    kilde: `SSB 04232 (registrert) og 09485, 11671, 12885, 13603, 14285 og 14743 (hovedalternativet i hver årgang, hele befolkningen), ${hentet()}. Hver årgang vises fra sitt første framskrivingsår.`,
  }, 360);
}

// ─── Kvinner 20–39 år per kommune (Kvinneflukten) ───
export function kvinnerKort() {
  const B = L.FODSEL?.barn;
  if (!B) return '';
  const i0 = B.aar.indexOf(B.faktiskTil), n = B.aar.length - 1, t1 = B.aar[n];
  const nn = B.regioner.nn, sl = nn.lav.k2039.length - 1;
  const endr = (s, a = i0, b = n) => (s[b] / s[a] - 1) * 100;
  const komm = Object.values(B.kommuner);
  const nNed = komm.filter(o => o.k2039[n] < o.k2039[i0]).length;
  const nRaskere = komm.filter(o => endr(o.k2039) < endr(o.m2039)).length;
  const fh = i => tall(nn.m2039[i] / nn.k2039[i] * 100, 1);
  const tekst = `Antall kvinner i alderen 20–39 år i Nord-Norge går ned fra ${heltall(nn.k2039[i0])} i ${B.faktiskTil} til ${heltall(nn.k2039[n])} i ${t1} i SSBs hovedalternativ (${pst(endr(nn.k2039))} ned). ` +
    `Spennet mellom lavt (LLML) og høyt (HHMH) alternativ er ${heltall(nn.lav.k2039[sl])}–${heltall(nn.hoy.k2039[sl])}. ` +
    `${nNed} av ${komm.length} kommuner får færre kvinner i denne alderen, og i ${nRaskere} går antallet kvinner ned mer enn antallet menn. ` +
    `For landsdelen går forholdet fra ${fh(i0)} til ${fh(n)} menn per 100 kvinner i alderen 20–39 år.`;
  return `<figure class="nn-fig"><h3>Kvinner i alderen 20–39 år per kommune, endring ${B.faktiskTil}–${t1}</h3>` +
    `<p class="nn-fig-enhet">${tekst}</p>` + placeholder('kart', { ind: 'kvinner2039', height: 520 }, 520) +
    `<p class="nn-kilde">Tallene er ${hentet()}. Klikk en kommune for kommunesiden; fanen Sammensetning viser barn og unge.</p></figure>`;
}

// Fyller [data-fodsel]-elementer i statisk HTML: data-fodsel="nn" | "Nordland" | … | "framskr" | "kvinner"
export function initFodsler() {
  const fyll = () => document.querySelectorAll('[data-fodsel]').forEach(el => {
    const r = el.dataset.fodsel;
    el.innerHTML = r === 'framskr' ? framskrTfrKort() : r === 'kvinner' ? kvinnerKort() : fodselKort(r);
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fyll, { once: true });
  else fyll();
}
