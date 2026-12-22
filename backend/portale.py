"""Legge orari, calendario, fermate e percorsi dal portale ASTRAL dell'UdR 6.

Il portale contiene un blocco dati ("const ORARI = […]") con uno o più periodi. Qui si
prendono le linee del comune e si ricavano i periodi da mostrare nell'app.
"""
import datetime as dt
import difflib
import json
from collections import Counter

from estrai_orari import RADICE, errore
from estrai_treni import festivo, pasquetta
from percorsi import colloca, decodifica

PORTALE = "https://udr6.astralspa.it/"
OSPITE = "astral-spa.github.io"  # GitHub Pages, dove sta il portale
COMUNE = "Magliano Sabina"
STAZIONE = "Borghetto Stazione FS"
MODELLO = RADICE / "fonti" / "modello.json"
FERMI = 5  # giorni feriali senza corse in un periodo oltre i quali i dati sono di sicuro incompleti


def leggi_blocco(pagina):
    segno = "const ORARI = "
    if segno not in pagina:
        errore("il portale ASTRAL ha cambiato formato: blocco dati non trovato")
    try:
        periodi = json.JSONDecoder().raw_decode(pagina[pagina.index(segno) + len(segno):])[0]
        for p in periodi:
            p["linee"], p["servizi"], p["fermate"], p["shapes"], p["periodo"]["dal"]
        return periodi
    except (ValueError, KeyError, TypeError) as e:
        errore(f"il portale ASTRAL ha cambiato formato: {e!r}")


def data(testo):
    return dt.datetime.strptime(testo, "%Y%m%d").date()


def ora(minuti):
    if not 0 <= minuti < 24 * 60:
        errore(f"orario impossibile sul portale: {minuti}")
    return f"{minuti // 60:02d}:{minuti % 60:02d}"


def da_mostrare(codici, modello):
    """Posizioni delle fermate da mostrare: quelle scelte nel modello più quelle nuove, sconosciute al modello."""
    if not modello:
        return list(range(len(codici))), set(range(len(codici)))
    scelte, nuove = [], set()
    for azione, a1, a2, b1, b2 in difflib.SequenceMatcher(None, modello["tutte"], codici, autojunk=False).get_opcodes():
        if azione == "equal":
            scelte += [b1 + i for i in range(a2 - a1) if a1 + i in modello["mostrate"]]
        else:
            scelte += range(b1, b2)
            nuove |= set(range(b1, b2))
    return scelte, nuove


def unisci(liste):
    """Sequenza unica che contiene, nell'ordine, le fermate di tutte le tabelle."""
    unica = list(liste[0])
    for altra in liste[1:]:
        uscita = []
        for azione, a1, a2, b1, b2 in difflib.SequenceMatcher(None, unica, altra, autojunk=False).get_opcodes():
            uscita += unica[a1:a2] + (altra[b1:b2] if azione != "equal" else [])
        unica = uscita
    return unica


def posizioni(corta, lunga):
    """Dove si trova ogni elemento di `corta` dentro `lunga`, che la contiene in ordine."""
    esito, i = [], 0
    for x in corta:
        i = lunga.index(x, i)
        esito.append(i)
        i += 1
    return esito


def orari_giorno(periodo, codici, modello):
    """{servizio: {(linea, verso): [corse]}} e le fermate mostrate; le corse portano con sé il percorso."""
    fermate = periodo["fermate"]
    servizi = {s: {} for s in periodo["servizi"]}
    mostrate = {}
    for linea in periodo["linee"]:
        if linea["id"] not in codici:
            continue
        gruppi = {}
        for tab in linea["tab"]:
            if not tab["corse"]:
                continue
            nomi = [fermate[i][1] for i in tab["fermate"]]
            verso = "verso-borghetto" if nomi[-1] == STAZIONE else "verso-magliano" if nomi[0] == STAZIONE else None
            if not verso:
                errore(f"{linea['id']}: direzione non riconosciuta, da {nomi[0]} a {nomi[-1]}")
            gruppi.setdefault(verso, []).append(tab)
        for verso, tabelle in gruppi.items():
            tutte = unisci([[fermate[i][0] for i in t["fermate"]] for t in tabelle])
            righe = []
            for t in tabelle:
                dove = posizioni([fermate[i][0] for i in t["fermate"]], tutte)
                for c in t["corse"]:
                    minuti = [None] * len(tutte)
                    for k, m in zip(dove, c["o"], strict=True):
                        minuti[k] = m
                    righe.append((t["svc"], minuti, c["shape"]))
            scelte, nuove = da_mostrare(tutte, modello.get(linea["id"], {}).get(verso))
            # Una fermata nuova nello stesso minuto di un'altra non aggiunge nulla e confonderebbe la stima del bus.
            for k in sorted(nuove - {0, len(tutte) - 1}):
                altre = [j for j in scelte if j != k]
                if k in scelte and any(m[k] is not None and m[k] in [m[j] for j in altre] for _, m, _ in righe):
                    scelte = altre
            per_codice = {f[0]: f for f in fermate}
            mostrate[linea["id"], verso] = [(per_codice[tutte[k]][1], per_codice[tutte[k]][3:5]) for k in scelte]
            for servizio, minuti, forma in righe:
                completa = [(per_codice[c][1], m, per_codice[c][3:5]) for c, m in zip(tutte, minuti) if m is not None]
                serviti = [k for k, m in enumerate(minuti) if m is not None]
                servizi[servizio].setdefault((linea["id"], verso), []).append({
                    "orari": tuple(None if minuti[k] is None else ora(minuti[k]) for k in scelte),
                    "forma": forma, "completa": completa,
                    "righe": [None if minuti[k] is None else serviti.index(k) for k in scelte],
                })
    return servizi, mostrate


def firma(tabelle):
    return tuple(sorted((k, tuple(sorted(str(c["orari"]) for c in v))) for k, v in tabelle.items() if v))


def motivo(giorno, tipo):
    if (giorno.month, giorno.day) >= (12, 23) or (giorno.month, giorno.day) <= (1, 6):
        return "Vacanze di Natale"
    if abs((giorno - pasquetta(giorno.year)).days) <= 5:
        return "Vacanze di Pasqua"
    return "giorno senza servizio" if tipo == "festivo" else "calendario ASTRAL"


def leggi_periodo(periodo, codici, modello):
    servizi, mostrate = orari_giorno(periodo, codici, modello)
    dal, al = data(periodo["periodo"]["dal"]), data(periodo["periodo"]["al"])
    giorni = {}
    for i in range((al - dal).days + 1):
        g = dal + dt.timedelta(i)
        attivi = {}
        for s, servizio in periodo["servizi"].items():
            if g.strftime("%Y%m%d") in servizio["date"]:
                for k, corse in servizi[s].items():
                    attivi.setdefault(k, []).extend(corse)
        giorni[g] = attivi
    conta = {"feriale": Counter(), "sabato": Counter()}
    tabelle = {}
    for g, attivi in giorni.items():
        f = firma(attivi)
        tabelle.setdefault(f, attivi)
        if f and not festivo(g):
            conta["sabato" if g.weekday() == 5 else "feriale"][f] += 1
    tipi = {t: c.most_common(1)[0][0] if c else None for t, c in conta.items()}
    eccezioni, fermi = [], 0
    for g, attivi in giorni.items():
        f = firma(attivi)
        solito = "festivo" if festivo(g) else "sabato" if g.weekday() == 5 else "feriale"
        tipo = "festivo" if not f else solito if tipi.get(solito) == f else next((t for t, x in tipi.items() if x == f), None)
        if not tipo:
            errore(f"il {g} vale un orario diverso sia dal feriale sia dal sabato: l'app non sa mostrarlo")
        if tipo != solito:
            eccezioni.append({"data": g.isoformat(), "tipo": tipo, "motivo": motivo(g, tipo)})
            fermi += tipo == "festivo"
    if fermi > FERMI:
        errore(f"dal {dal} al {al} ci sono {fermi} giorni feriali senza corse")
    return {"dal": dal, "al": al, "tipi": tipi, "tabelle": tabelle, "eccezioni": eccezioni,
            "mostrate": mostrate, "shapes": periodo["shapes"]}


def periodi(blocchi):
    """Periodi in ordine di data; quelli vicini con gli stessi orari diventano uno solo."""
    modello = json.loads(MODELLO.read_text(encoding="utf-8"))
    uniti = []
    for blocco in sorted(blocchi, key=lambda b: b["periodo"]["dal"]):
        codici = {l["id"] for l in blocco["linee"] if COMUNE in l["comuni"]}
        if not codici:
            errore(f"nessuna linea per {COMUNE} sul portale")
        nuovo = leggi_periodo(blocco, codici, modello)
        prima = uniti[-1] if uniti else None
        if prima and nuovo["dal"] <= prima["al"]:
            errore("periodi sovrapposti sul portale")
        if (prima and nuovo["dal"] == prima["al"] + dt.timedelta(1) and nuovo["mostrate"] == prima["mostrate"]
                and all(None in (a := (prima["tipi"][t], nuovo["tipi"][t])) or a[0] == a[1] for t in prima["tipi"])):
            prima.update(al=nuovo["al"], eccezioni=prima["eccezioni"] + nuovo["eccezioni"],
                         tipi={t: prima["tipi"][t] or nuovo["tipi"][t] for t in prima["tipi"]},
                         tabelle={**nuovo["tabelle"], **prima["tabelle"]}, shapes={**nuovo["shapes"], **prima["shapes"]})
        else:
            uniti.append(nuovo)
    return uniti


def corse(periodo, linea, verso, tipo):
    tabelle = periodo["tabelle"].get(periodo["tipi"][tipo], {})
    return sorted(tabelle.get((linea, verso), []), key=lambda c: c["orari"][0] or "")


def percorsi(periodo):
    """Percorso stradale di ogni variante di corsa, con la posizione delle fermate mostrate."""
    esito = {}
    for (linea, verso), fermate in sorted(periodo["mostrate"].items()):
        for tipo in ("feriale", "sabato"):
            for c in corse(periodo, linea, verso, tipo):
                chiave = (linea, verso, tuple(r is None for r in c["righe"]))
                if chiave in esito:
                    continue
                tracciato = periodo["shapes"][c["forma"]]
                posti = colloca(decodifica(tracciato), [p for *_, p in c["completa"]])
                esito[chiave] = {
                    "linea": linea, "verso": verso, "fermate": [n for n, _ in fermate],
                    "paline": [None if r is None else p for r, (_, p) in zip(c["righe"], fermate)],
                    "posizioni": [None if r is None else posti[r] for r in c["righe"]], "tracciato": tracciato}
    return list(esito.values())
