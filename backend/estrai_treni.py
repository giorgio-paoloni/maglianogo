"""Legge il quadro orario ufficiale RFI della stazione e aggiorna frontend/data/treni.json.

Uso, dalla cartella del progetto:  python backend/estrai_treni.py
I giorni in cui circola ogni treno sono scritti a parole: qui diventano un calendario
giorno per giorno. Se una riga o una frase non è riconosciuta si ferma e non cambia nulla.
"""
import datetime as dt
import html
import json
import os
import re
import sys
import urllib.request

from estrai_orari import RADICE, errore

TRENI = RADICE.parent / "frontend" / "data" / "treni.json"
QUADRO = "https://prm.rfi.it/qo_prm/QO_{}_SiPMR.aspx?Id=1039&dalle=00.00&alle=23.59"
TABELLONE = "https://iechub.rfi.it/ArriviPartenze/ArrivalsDepartures/Monitor?placeId=1120&arrivals={}"
STAZIONE = "CIVITA CASTELLANA-MAGLIANO"
TAPPA = "Roma Tiburtina"  # di ogni partenza si indica anche quando arriva qui
NOMI = {
    "FIUMICINO AEROP.": "Fiumicino Aeroporto", "ORTE": "Orte", "ROMA OSTIENSE": "Roma Ostiense",
    "FARA SABINA": "Fara Sabina", "ROMA TIBURTINA": "Roma Tiburtina",
}
MESI = ["GEN", "FEB", "MAR", "APR", "MAG", "GIU", "LUG", "AGO", "SET", "OTT", "NOV", "DIC"]
FESTE = {(1, 1), (1, 6), (4, 25), (5, 1), (6, 2), (8, 15), (10, 4), (11, 1), (12, 8), (12, 25), (12, 26)}
MINIMO = 10  # treni al giorno sotto i quali la lettura è di sicuro sbagliata


def pasquetta(anno):
    a, b, c = anno % 19, anno // 100, anno % 100
    e = (19 * a + b - b // 4 - (b - (b + 8) // 25 + 1) // 3 + 15) % 30
    f = (32 + 2 * (b % 4) + 2 * (c // 4) - e - c % 4) % 7
    m = (a + 11 * e + 22 * f) // 451
    n = e + f - 7 * m + 114
    return dt.date(anno, n // 31, n % 31 + 1) + dt.timedelta(1)


def festivo(g):
    return g.weekday() == 6 or (g.month, g.day) in FESTE or g == pasquetta(g.year)


def giorni(frasi, inizio, fine):
    """Un carattere per ogni giorno del periodo: "1" se il treno circola, cioè se tutte le frasi lo ammettono."""
    colonne = [frase(f, inizio, fine) for f in frasi]
    return "".join("0" if "0" in c else "1" for c in zip("1" * ((fine - inizio).days + 1), *colonne))


def frase(testo, inizio, fine):
    tutti = [inizio + dt.timedelta(i) for i in range((fine - inizio).days + 1)]
    m = re.fullmatch(r"(NON )?CIRCOLA (.+)", testo)
    if not m:
        errore(f"periodicità non riconosciuta: {testo}")

    def data(giorno, mese):
        trovate = [g for g in tutti if (g.day, MESI[g.month - 1]) == (int(giorno), mese)]
        if len(trovate) != 1:
            errore(f"data fuori dal periodo: {giorno} {mese} in {testo}")
        return trovate[0]

    scelti = set()
    for parte in re.split(r", | E (?=IL )", m[2]):
        parte = re.sub(r"^(NONCHE |OGNI GIORNO |GIORNALMENTE )+", "", parte)
        p = re.fullmatch(r"(NEI GIORNI FESTIVI|DOMENICA)?(?:(?:^| )DAL (\d+) ([A-Z]{3}) AL (\d+) ([A-Z]{3}))?", parte)
        if p and parte:
            da, a = (data(p[2], p[3]), data(p[4], p[5])) if p[2] else (inizio, fine)
            if da > a:
                errore(f"date al contrario: {testo}")
            adatto = {None: lambda g: True, "DOMENICA": lambda g: g.weekday() == 6}.get(p[1], festivo)
            scelti |= {g for g in tutti if da <= g <= a and adatto(g)}
        elif p := re.fullmatch(r"IL (\d+) ([A-Z]{3})", parte):
            scelti.add(data(p[1], p[2]))
        else:
            errore(f"periodicità non riconosciuta: {testo}")
    return "".join("1" if (g in scelti) != bool(m[1]) else "0" for g in tutti)


def pulisci(pezzo):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", pezzo))).strip()


def ora(testo):
    m = re.fullmatch(r"([01]\d|2[0-3])\.([0-5]\d)", testo)
    if not m:
        errore(f"orario non riconosciuto: {testo}")
    return f"{m[1]}:{m[2]}"


def leggi(pagina, partenze):
    """(inizio, fine, righe) di una pagina del quadro orario."""
    pagina = re.sub(r"(?s)<(script|style).*?</\1>|<!--.*?-->", "", pagina)
    if STAZIONE not in pagina:
        errore("non è la pagina della stazione giusta")
    m = re.search(r"ORARIO PROGRAMMATO (\d+) (\w+) (\d{4}) - (\d+) (\w+) (\d{4})", pulisci(pagina))
    if not m:
        errore("periodo di validità non trovato")
    inizio, fine = (dt.date(int(a), MESI.index(me[:3].upper()) + 1, int(g)) for g, me, a in (m.groups()[:3], m.groups()[3:]))
    righe = []
    for pezzo in re.split(r'<td class="cellauno', pagina)[1:]:
        celle = [pulisci(c) for c in re.findall(r"(?s)<td[^>]*>(.*?)</td>", '<td class="' + pezzo)]
        luogo = re.fullmatch(r"(.+?) \((\d\d\.\d\d)\)", celle[2])
        if not luogo or luogo[1] not in NOMI:
            errore(f"destinazione o provenienza non riconosciuta: {celle[:4]}")
        tipo = re.search(r'alt="(Treno Regionale|Bus Sostitutivo)[^"]*"', pezzo)
        if not tipo:
            errore(f"tipo di treno non riconosciuto: {celle[:4]}")
        bus = tipo[1] == "Bus Sostitutivo"
        binario = re.fullmatch(r"(\d+)(?: \.)?", celle[3])
        if not bus and not binario:
            errore(f"binario non riconosciuto: {celle[:4]}")
        # La nota sta tra il titolo "Periodicità" e la colonna delle avvertenze.
        nota = re.search(r'(?s)<h5>\s*Periodicit(?:à|&agrave;)\s*</h5>(.*?)<div class="Dx">', pezzo)
        frasi = tuple(f.strip() for f in pulisci(nota[1] if nota else "").replace("-->", "").split("*") if f.strip())
        if "CIRCOLA" in pulisci(pezzo) and not frasi:
            errore(f"periodicità non trovata per il treno {celle[1]}")
        riga = {"ora": ora(celle[0]), "treno": celle[1], "luogo": NOMI[luogo[1]], "binario": binario[1] if binario else None}
        if bus:
            riga["bus"] = True
        tappa = re.search(rf"{TAPPA} \((\d\d\.\d\d)\)", celle[7]) if partenze else None
        if tappa and riga["luogo"] != TAPPA:
            riga["tappa"] = {"nome": TAPPA, "ora": ora(tappa[1])}
        righe.append((riga, frasi))
    return inizio, fine, righe


def componi(pagine):
    letti = {verso: leggi(pagine[verso], verso == "partenze") for verso in ("partenze", "arrivi")}
    if letti["partenze"][:2] != letti["arrivi"][:2]:
        errore("arrivi e partenze hanno periodi diversi")
    inizio, fine, _ = letti["partenze"]
    testi = sorted({t for *_, righe in letti.values() for _, t in righe})
    calendari = [{"testo": "; ".join(t), "giorni": giorni(t, inizio, fine)} for t in testi]
    dati = {
        "valido_dal": inizio.isoformat(), "valido_al": fine.isoformat(),
        "fonte": {v: QUADRO.format(v.capitalize()) for v in letti},
        "tabellone": {"partenze": TABELLONE.format("False"), "arrivi": TABELLONE.format("True")},
        "calendari": calendari,
        **{v: [{**r, "calendario": testi.index(t)} for r, t in righe] for v, (*_, righe) in letti.items()},
    }
    for verso in letti:
        for i in range((fine - inizio).days + 1):
            numeri = [r["treno"] for r in dati[verso] if calendari[r["calendario"]]["giorni"][i] == "1"]
            giorno = inizio + dt.timedelta(i)
            # Le varianti di uno stesso treno si danno il cambio: due nello stesso giorno sono un errore di lettura.
            if len(numeri) != len(set(numeri)):
                errore(f"{verso} del {giorno}: stesso treno due volte")
            if len(numeri) < MINIMO:
                errore(f"{verso} del {giorno}: solo {len(numeri)} treni")
    return dati


def scarica(url):
    try:
        with urllib.request.urlopen(url, timeout=60) as r:
            return r.read(10_000_000).decode("utf-8")
    except (OSError, UnicodeDecodeError) as e:
        errore(f"{url} non leggibile: {e}")


def scrivi(dati):
    def riga(x):
        return json.dumps(x, ensure_ascii=False)
    voci = [f"  {riga(k)}: " + ("[\n" + ",\n".join(f"    {riga(x)}" for x in v) + "\n  ]" if isinstance(v, list) else riga(v))
            for k, v in dati.items()]
    TRENI.write_text("{\n" + ",\n".join(voci) + "\n}\n", encoding="utf-8", newline="\n")


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    prima = json.loads(TRENI.read_text(encoding="utf-8")) if TRENI.exists() else None
    dati = componi({v: scarica(QUADRO.format(v.capitalize())) for v in ("partenze", "arrivi")})
    oggi = dt.date.today().isoformat()
    cambiato = dati != prima
    if cambiato and prima and prima["valido_al"] >= oggi and dati["valido_dal"] > oggi:
        cambiato = False
        print(f"Il nuovo orario parte dal {dati['valido_dal']}: fino ad allora resta quello in vigore.")
    if cambiato:
        scrivi(dati)
    print(f"{'Aggiornati' if cambiato else 'Invariati'}: {len(dati['partenze'])} partenze e {len(dati['arrivi'])} arrivi.")
    if uscita := os.environ.get("GITHUB_OUTPUT"):
        with open(uscita, "a", encoding="utf-8", newline="\n") as f:
            f.write(f"cambiato={'true' if cambiato else 'false'}\n")


if __name__ == "__main__":
    main()
