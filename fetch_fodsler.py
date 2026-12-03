#!/usr/bin/env python3
"""Fødsler, fruktbarhet og barnetall → FODSEL_DATA i assets/data.js.

  1. Samlet fruktbarhet per fylke og landet, 2005–siste år: SSB 04232. Fylkeskodene følger reformene:
     19 Troms og 20 Finnmark til 2019, 54 Troms og Finnmark 2020–2023, 55 og 56 fra 2024. Seriene
     skjøtes ikke; bruddet vises i figuren.
  2. Levendefødte og døde per fylke, 1995–siste år: SSB 06913 med kodelisten agg_KommFylkerHist
     (sammenslåtte tidsserier på dagens fylkesinndeling, F_18, F_55, F_56). Landet hentes uten kodeliste.
  3. Barn og unge (0–5, 6–15, 16–19 år) og kvinner og menn 20–39 år per kommune, 2000–2050:
     faktisk fra SSB 07459 (2024-inndeling via agg_KommSummer), framskrevet fra SSB 14746 i hovedalternativet
     (MMMM) og i lav (LLML) og høy (HHMH) nasjonal vekst. Narvik og Hamarøy før 2020 rekonstrueres som i
     fetch_pyramide.py, men per aldersgruppe i dette skriptet.
  4. SSBs framskrevne fruktbarhet for hele landet i hovedalternativet, årgangene 2012–2026
     (09485, 11671, 12885, 13603, 14285, 14743), og lav og høy fruktbarhet i 2026-årgangen.

Kjør:  python fetch_fodsler.py
"""
import datetime
import json
import re
import sys
import urllib.parse
from pathlib import Path

import fetch_pyramide as FP

HER = Path(__file__).parent
DATA_JS = HER / "assets" / "data.js"
V2 = "https://data.ssb.no/api/pxwebapi/v2/tables/{}/data?"
V0 = "https://data.ssb.no/api/v0/no/table/{}"
START, SLUTT = 2000, 2050
TFR_FRA, FODTE_FRA = 2005, 1995

# Aldersgruppene følger kodelisten agg_Funksjonell2a i 14746 (0–5, 6–15, 16–19); 20–39 per kjønn i tillegg
GRUPPER = {"b05": (0, 5), "b615": (6, 15), "b1619": (16, 19), "a2039": (20, 39)}


def hent_v2(tab, filt, kodeliste=None):
    p = {"lang": "no", "outputFormat": "json-stat2", **{f"valueCodes[{k}]": v for k, v in filt.items()}}
    if kodeliste:
        p["codelist[Region]"] = kodeliste
    return FP.hent_json(V2.format(tab) + urllib.parse.urlencode(p, safe="[],*"))


def r2(v):
    return None if v is None else round(v, 2)


# ─── 1. Samlet fruktbarhet ───
def hent_tfr():
    d = hent_v2("04232", {"Region": "0,18,19,20,54,55,56", "ContentsCode": "SamlFruktbarhets", "Tid": f"from({TFR_FRA})"})
    rå = {}
    for co, v in FP.jsonstat(d):
        rå[(co["Region"], int(co["Tid"]))] = v
    # jsonstat gir 0 for manglende verdier; fruktbarhet er aldri 0, så 0 = ikke publisert for koden det året
    aar = sorted({t for (_r, t), v in rå.items() if v})
    serier = {r: [r2(rå.get((r, t))) if rå.get((r, t)) else None for t in aar] for r in ("0", "18", "19", "20", "54", "55", "56")}
    return {"aar": aar, "serier": serier}


# ─── 2. Fødte og døde ───
def hent_fodte():
    d = hent_v2("06913", {"Region": "F_18,F_55,F_56", "ContentsCode": "Levende,Dode", "Tid": f"from({FODTE_FRA})"}, "agg_KommFylkerHist")
    v = {}
    for co, x in FP.jsonstat(d):
        v[(co["Region"].replace("F_", ""), co["ContentsCode"], int(co["Tid"]))] = x
    d0 = hent_v2("06913", {"Region": "0", "ContentsCode": "Levende,Dode", "Tid": f"from({FODTE_FRA})"})
    for co, x in FP.jsonstat(d0):
        v[("0", co["ContentsCode"], int(co["Tid"]))] = x
    aar = sorted({t for (r, c, t), x in v.items() if r == "18" and c == "Levende" and x})
    ut = {"aar": aar}
    for r in ("0", "18", "55", "56"):
        ut[r] = {"fodte": [v.get((r, "Levende", t), 0) for t in aar], "dode": [v.get((r, "Dode", t), 0) for t in aar]}
    ut["nn"] = {k: [sum(ut[r][k][i] for r in ("18", "55", "56")) for i in range(len(aar))] for k in ("fodte", "dode")}
    return ut


# ─── 3. Barn, unge og 20–39-åringer per kommune ───
def gruppe(a):
    for g, (lo, hi) in GRUPPER.items():
        if lo <= a <= hi:
            return g
    return None


def tilfelle(rå, kjonn_felt=True):
    """(kommune, år, kjønn, alder) → {(kommune, år, kjønn, gruppe): sum}"""
    ut = {}
    for (k, t, kj, a), v in rå.items():
        g = gruppe(a)
        if g:
            ut[(k, t, kj, g)] = ut.get((k, t, kj, g), 0) + v
    return ut


def rekonstruer_2020(hist_g):
    """Narvik (1806) og Hamarøy (1875) før 2020, per kjønn og aldersgruppe (se fetch_pyramide.rekonstruer_2020)."""
    aar = [str(a) for a in range(START, 2020)]
    q = {"query": [
        {"code": "Region", "selection": {"filter": "item", "values": ["1805", "1854", "1849", "1850"]}},
        {"code": "Kjonn", "selection": {"filter": "item", "values": ["1", "2"]}},
        {"code": "Alder", "selection": {"filter": "all", "values": ["*"]}},
        {"code": "ContentsCode", "selection": {"filter": "item", "values": ["Personer1"]}},
        {"code": "Tid", "selection": {"filter": "item", "values": aar}},
    ], "response": {"format": "json-stat2"}}
    d = FP.hent_json(V0.format("07459"), json.dumps(q).encode("utf-8"))
    gml = {}
    for co, v in FP.jsonstat(d):
        g = gruppe(FP.alder_tall(co["Alder"]))
        if g:
            key = (co["Region"], int(co["Tid"]), co["Kjonn"], g)
            gml[key] = gml.get(key, 0) + v
    for kj in ("1", "2"):
        for g in GRUPPER:
            tys19 = gml.get(("1850", 2019, kj, g), 0)
            rest = hist_g.get(("1806", 2020, kj, g), 0) - gml.get(("1805", 2019, kj, g), 0) - gml.get(("1854", 2019, kj, g), 0)
            andel = min(1, max(0, rest / tys19)) if tys19 else 0.5
            for t in range(START, 2020):
                tys = gml.get(("1850", t, kj, g), 0)
                hist_g[("1806", t, kj, g)] = gml.get(("1805", t, kj, g), 0) + gml.get(("1854", t, kj, g), 0) + round(tys * andel)
                hist_g[("1875", t, kj, g)] = gml.get(("1849", t, kj, g), 0) + round(tys * (1 - andel))
    print("  Narvik og Hamarøy rekonstruert for årene før 2020", flush=True)


def hent_fram(koder, aar, innhold):
    ut = {}
    meta = FP.hent_json(V0.format("14746"))
    alder = next(v for v in meta["variables"] if v["code"] == "Alder")["values"]
    alder = [a for a in alder if FP.alder_tall(a) <= 39]
    for i in range(0, len(koder), 10):
        bit = koder[i:i + 10]
        q = {"query": [
            {"code": "Region", "selection": {"filter": "item", "values": bit}},
            {"code": "Kjonn", "selection": {"filter": "item", "values": ["1", "2"]}},
            {"code": "Alder", "selection": {"filter": "item", "values": alder}},
            {"code": "ContentsCode", "selection": {"filter": "item", "values": [innhold]}},
            {"code": "Tid", "selection": {"filter": "item", "values": aar}},
        ], "response": {"format": "json-stat2"}}
        d = FP.hent_json(V0.format("14746"), json.dumps(q).encode("utf-8"))
        for co, v in FP.jsonstat(d):
            ut[(co["Region"], int(co["Tid"]), co["Kjonn"], FP.alder_tall(co["Alder"]))] = v
        print(f"  14746 {innhold}: {i + len(bit)}/{len(koder)} kommuner", flush=True)
    return tilfelle(ut)


def serier(g, k, aar):
    """Fem serier for én kommune fra gruppetall."""
    s = lambda gr, kjs: [sum(g.get((k, t, kj, gr), 0) for kj in kjs) for t in aar]
    return {"b05": s("b05", "12"), "b615": s("b615", "12"), "b1619": s("b1619", "12"),
            "k2039": s("a2039", "2"), "m2039": s("a2039", "1")}


def summer(liste):
    return {f: [sum(x[f][i] for x in liste) for i in range(len(liste[0][f]))] for f in liste[0]}


def hent_kommuner():
    kommuner, _, _ = FP.les_kommuner()
    koder = list(kommuner)
    meta = FP.hent_json(V0.format("07459"))
    siste = int(next(v for v in meta["variables"] if v["code"] == "Tid")["values"][-1])
    hist = tilfelle(FP.hent_historikk(koder, [str(a) for a in range(START, siste + 1)]))
    rekonstruer_2020(hist)
    fram_aar = [str(a) for a in range(siste + 1, SLUTT + 1)]
    hoved = hent_fram(koder, fram_aar, "Personer")
    lav = hent_fram(koder, fram_aar, "Personer1")
    hoy = hent_fram(koder, fram_aar, "Personer2")
    aar = list(range(START, SLUTT + 1))
    faar = list(range(siste + 1, SLUTT + 1))
    ut_k, alle = {}, {}
    for k in koder:
        o = serier({**hist, **hoved}, k, aar)
        o["lav"] = serier(lav, k, faar)
        o["hoy"] = serier(hoy, k, faar)
        ut_k[k] = o
    fylke = lambda k: "18" if k.startswith("18") else k[:2]
    reg = {}
    for navn, ks in (("18", [k for k in koder if fylke(k) == "18"]), ("55", [k for k in koder if fylke(k) == "55"]),
                     ("56", [k for k in koder if fylke(k) == "56"]), ("nn", koder)):
        reg[navn] = summer([{f: ut_k[k][f] for f in ("b05", "b615", "b1619", "k2039", "m2039")} for k in ks])
        reg[navn]["lav"] = summer([ut_k[k]["lav"] for k in ks])
        reg[navn]["hoy"] = summer([ut_k[k]["hoy"] for k in ks])
    return {"aar": aar, "faktiskTil": siste, "kommuner": ut_k, "regioner": reg}


# ─── 4. SSBs framskrevne fruktbarhet, årgang for årgang ───
ARGANGER = [  # (årgang, tabell, kode for hovedalternativet)
    (2012, "09485", "01"), (2018, "11671", "MMMM"), (2020, "12885", "MMM"),
    (2022, "13603", "MMM"), (2024, "14285", "MMM"), (2026, "14743", "MMM"),
]


def hent_framskr_tfr():
    ut = []
    for argang, tab, kode in ARGANGER:
        koder = [kode] + (["LMM", "HMM"] if tab == "14743" else [])
        q = {"query": [
            {"code": "InnvandrLandbakgr", "selection": {"filter": "item", "values": ["00"]}},
            {"code": "Framskriv", "selection": {"filter": "item", "values": koder}},
            {"code": "ContentsCode", "selection": {"filter": "item", "values": ["SamlFruktbarhets"]}},
        ], "response": {"format": "json-stat2"}}
        d = FP.hent_json(V0.format(tab), json.dumps(q).encode("utf-8"))
        v = {}
        for co, x in FP.jsonstat(d):
            t = int(co["Tid"])
            if t <= SLUTT:
                v.setdefault(co["Framskriv"], {})[t] = x
        aar = sorted(v[kode])
        o = {"argang": argang, "tabell": tab, "aar": aar, "hoved": [r2(v[kode][t]) for t in aar]}
        if tab == "14743":
            o["lav"] = [r2(v["LMM"][t]) for t in aar]
            o["hoy"] = [r2(v["HMM"][t]) for t in aar]
        ut.append(o)
        print(f"  {tab} ({argang}): {aar[0]} {o['hoved'][0]} · 2030 {v[kode].get(2030)} · 2040 {v[kode].get(2040)}", flush=True)
    return ut


def main():
    print("04232 samlet fruktbarhet …", flush=True)
    tfr = hent_tfr()
    print("06913 fødte og døde …", flush=True)
    fodte = hent_fodte()
    print("Framskrevet fruktbarhet, seks årganger …", flush=True)
    framskr = hent_framskr_tfr()
    print("07459 og 14746 per kommune …", flush=True)
    kom = hent_kommuner()

    # Kontrolltall (overleveringen 3.12.2026)
    ta = tfr["aar"]
    for t in (2009, ta[-1]):
        i = ta.index(t)
        print(t, "TFR", {r: tfr["serier"][r][i] for r in tfr["serier"] if tfr["serier"][r][i] is not None})
    fa = fodte["aar"]
    for t in (2009, 2020, 2024, fa[-1]):
        i = fa.index(t)
        print(t, "NN fødte", fodte["nn"]["fodte"][i], "døde", fodte["nn"]["dode"][i],
              "overskudd", fodte["nn"]["fodte"][i] - fodte["nn"]["dode"][i], "| landet fødte", fodte["0"]["fodte"][i])
    nn, ka = kom["regioner"]["nn"], kom["aar"]
    for t in (2000, kom["faktiskTil"], 2035, 2050):
        i = ka.index(t)
        print(t, "NN 0–5", nn["b05"][i], "6–15", nn["b615"][i], "16–19", nn["b1619"][i], "kvinner 20–39", nn["k2039"][i], "menn", nn["m2039"][i])

    payload = {
        "hentet": datetime.date.today().isoformat(),
        "tfr": tfr, "fodte": fodte, "framskrTfr": framskr, "barn": kom,
        "kilde": "SSB 04232, 06913, 07459, 14746, 09485, 11671, 12885, 13603, 14285 og 14743",
    }
    html = DATA_JS.read_text(encoding="utf-8")
    js_lit = "const FODSEL_DATA = " + json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + ";"
    start, slutt = "/* FODSEL_DATA BEGIN */", "/* FODSEL_DATA END */"
    block = f"{start}\n{js_lit}\n{slutt}"
    if start in html:
        new = re.sub(r"/\* FODSEL_DATA BEGIN \*/.*?/\* FODSEL_DATA END \*/", lambda _m: block, html, flags=re.DOTALL)
    elif "/* UNG_DATA END */" in html:
        new = html.replace("/* UNG_DATA END */", "/* UNG_DATA END */\n" + block, 1)
    else:
        print("ERROR: fant ikke ankeret UNG_DATA END", file=sys.stderr)
        sys.exit(1)
    DATA_JS.write_text(new, encoding="utf-8")
    print(f"Injected FODSEL_DATA ({len(js_lit)} tegn)")


if __name__ == "__main__":
    main()
