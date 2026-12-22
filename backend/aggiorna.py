"""Aggiorna da solo i dati dei bus in frontend/data/: orari, calendario, fermate e percorsi.

Uso, dalla cartella del progetto:  python backend/aggiorna.py [--pagina portale.html] [--riepilogo file.md]
La fonte è il portale ASTRAL; i PDF di T-Mobility fanno da controprova. Se le due fonti si
contraddicono, o qualcosa non torna, si ferma senza cambiare nulla e l'app tiene i dati che ha.
"""
import argparse
import datetime as dt
import http.client
import json
import os
import re
import socket
import ssl
import sys
import tempfile
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import urljoin, urlsplit

import portale
from estrai_orari import ORARI, errore, estrai, scrivi

PAGINA_PDF = "https://www.tmobility.biz/servizi/trasporto-pubblico-locale/"
MASSIMO = 20_000_000
GIORNI_PREAVVISO = 14


class Diretta(http.client.HTTPSConnection):
    """Il nome del portale nel DNS è scritto male e a volte non si risolve: ci si collega a chi lo ospita.

    Il certificato resta verificato per il nome del portale.
    """

    def connect(self):
        self.sock = self._context.wrap_socket(socket.create_connection((portale.OSPITE, 443), self.timeout), server_hostname=self.host)


class Apri(urllib.request.HTTPSHandler):
    def https_open(self, richiesta):
        try:
            return super().https_open(richiesta)
        except urllib.error.URLError as e:
            if richiesta.host != urlsplit(portale.PORTALE).netloc or not isinstance(e.reason, socket.gaierror):
                raise
            return self.do_open(Diretta, richiesta, context=ssl.create_default_context())


def scarica(url):
    # GitHub e il portale a volte non rispondono al primo colpo.
    for tentativo in range(3):
        try:
            richiesta = urllib.request.Request(url, headers={"User-Agent": "controllo-orari"})
            with urllib.request.build_opener(Apri).open(richiesta, timeout=60) as r:
                contenuto = r.read(MASSIMO + 1)
            break
        except OSError as e:
            if tentativo == 2:
                errore(f"{url} non raggiungibile: {e}")
    if len(contenuto) > MASSIMO:
        errore(f"{url}: file troppo grande")
    return contenuto


def trova_link(html, codice):
    """L'unico PDF della linea sulla pagina del gestore; con zero o più di uno si ferma."""
    link = {urljoin(PAGINA_PDF, h) for h in re.findall(r'href=["\']([^"\']+)["\']', html)}
    adatti = sorted(
        u for u in link
        if urlsplit(u).scheme == "https" and urlsplit(u).netloc == urlsplit(PAGINA_PDF).netloc
        and re.fullmatch(rf"{codice}(?!\d)[\w.-]*\.pdf", urlsplit(u).path.rsplit("/", 1)[-1], re.I))
    if len(adatti) != 1:
        errore(f"{codice}: atteso un solo PDF sulla pagina del gestore, trovati {len(adatti)}")
    return adatti[0]


def leggi_pdf(codici, cartella):
    """({codice: (inizio, linea)}, note): i PDF che non si riescono a leggere finiscono nelle note."""
    letti, note = {}, []
    try:
        html = scarica(PAGINA_PDF).decode("utf-8", "replace")
    except SystemExit as e:
        return {}, [str(e)]
    for codice in codici:
        try:
            url = trova_link(html, codice)
            file = cartella / f"{codice}.pdf"
            file.write_bytes(scarica(url))
            letti[codice] = estrai(codice, codice, file, url)
        except (SystemExit, OSError, IndexError, ValueError, KeyError) as e:
            note.append(f"PDF {codice} non letto: {e}")
        except Exception as e:  # un PDF imprevisto non deve fermare la fonte principale
            note.append(f"PDF {codice} non letto: {type(e).__name__}: {e}")
    return letti, note


def confronta(codice, inizio, linea, periodi, oggi):
    """Ogni corsa del PDF deve essere sul portale, e viceversa. Restituisce il periodo confrontato, o si ferma."""
    giorno = max(dt.date.fromisoformat(inizio), oggi)
    periodo = next((p for p in periodi if p["dal"] <= giorno <= p["al"]), None)
    if not periodo:
        return None
    for d in linea["direzioni"]:
        for tipo, del_pdf in d["corse"].items():
            sul_portale = [[(n, portale.ora(m)) for n, m, _ in c["completa"]]
                           for c in portale.corse(periodo, codice, d["id"], tipo)]
            for corsa in del_pdf:
                attesi = [(n, o) for n, o in zip(d["fermate"], corsa) if o]
                uguali = [c for c in sul_portale if contiene(c, attesi)]
                if len(uguali) != 1:
                    errore(f"PDF e portale non concordano: {codice} {d['id']} {tipo}, corsa delle {corsa[0]}")
                sul_portale.remove(uguali[0])
            if sul_portale:
                errore(f"PDF e portale non concordano: {codice} {d['id']} {tipo}, sul portale c'è anche la corsa delle {sul_portale[0][0][1]}")
    return periodo


def contiene(lunga, corta):
    resto = iter(lunga)
    return all(x in resto for x in corta)


def componi(periodo, vecchi, pdf, confrontati, oggi):
    """Un periodo nel formato dell'app. Nomi e ordine delle linee sono quelli già in uso."""
    nomi = {l["codice"]: l["nome"] for l in vecchi["linee"]}
    presenti = {codice for codice, _ in periodo["mostrate"]}
    if mancanti := nomi.keys() - presenti:
        errore(f"linee sparite dal portale: {sorted(mancanti)}")
    linee = []
    for codice in [*nomi, *sorted(presenti - nomi.keys())]:
        direzioni = []
        for verso in ("verso-borghetto", "verso-magliano"):
            fermate = [n for n, _ in periodo["mostrate"].get((codice, verso), [])]
            if not fermate:
                errore(f"{codice}: manca la direzione {verso}")
            direzioni.append({"id": verso, "da": fermate[0], "a": fermate[-1], "fermate": fermate, "corse": {
                t: [list(c["orari"]) for c in portale.corse(periodo, codice, verso, t)] for t in ("feriale", "sabato")}})
        fonte = {"url": pdf[codice][1]["fonte"]["url"], "sha256": pdf[codice][1]["fonte"]["sha256"]} if codice in pdf else {"url": PAGINA_PDF}
        linee.append({"codice": codice, "nome": nomi.get(codice, codice), "fonte": fonte, "direzioni": direzioni})
    return {
        "valido_dal": periodo["dal"].isoformat(), "valido_al": periodo["al"].isoformat(), "verificato_il": oggi.isoformat(),
        "gestore": "T-Mobility", "calendario_fonte": portale.PORTALE,
        "confronto_pdf": all(confrontati.get(l["codice"]) is periodo for l in linee), "eccezioni": periodo["eccezioni"], "linee": linee}


def quante(periodo):
    return {l["codice"]: sum(len(c) for d in l["direzioni"] for c in d["corse"].values()) for l in periodo["linee"]}


def orari_di(periodo):
    return [(l["codice"], l["direzioni"]) for l in periodo["linee"]]


def continua(nuovo, vecchio):
    """Il portale toglie i giorni passati: se gli orari sono gli stessi il periodo resta quello già iniziato."""
    if orari_di(nuovo) == orari_di(vecchio) and vecchio["valido_dal"] < nuovo["valido_dal"] <= vecchio["valido_al"]:
        passate = [e for e in vecchio["eccezioni"] if e["data"] < nuovo["valido_dal"]]
        return {**nuovo, "valido_dal": vecchio["valido_dal"], "eccezioni": passate + nuovo["eccezioni"]}
    return nuovo


def calcola(pagina, vecchi, oggi, leggi=leggi_pdf):
    """(orari, fermate, percorsi, note) da pubblicare."""
    periodi = [p for p in portale.periodi(portale.leggi_blocco(pagina)) if p["al"] >= oggi]
    if not periodi:
        errore("sul portale non ci sono orari validi da oggi in poi")
    codici = sorted({c for p in periodi for c, _ in p["mostrate"]})
    with tempfile.TemporaryDirectory() as cartella:
        pdf, note = leggi(codici, Path(cartella))
    confrontati = {c: confronta(c, inizio, linea, periodi, oggi) for c, (inizio, linea) in pdf.items()}
    note += [f"PDF {c}: vale dal {pdf[c][0]}, periodo non ancora sul portale" for c, p in confrontati.items() if not p]

    in_uso = {k: v for k, v in vecchi.items() if k != "prossimo"}
    if vecchi.get("prossimo") and vecchi["prossimo"]["valido_dal"] <= oggi.isoformat():
        in_uso = vecchi["prossimo"]
    usati = periodi[:2] if periodi[0]["dal"] <= oggi else periodi[:1]
    pronti = [componi(p, in_uso, pdf, confrontati, oggi) for p in usati]
    for p in pronti:
        for codice, prima in quante(in_uso).items():
            if quante(p)[codice] * 2 < prima:
                errore(f"{codice}: dal {p['valido_dal']} le corse scendono da {prima} a {quante(p)[codice]}, troppo per crederci")
    if usati[0]["dal"] <= oggi:
        dati = continua(pronti[0], in_uso)
        if len(pronti) == 2:
            dati["prossimo"] = pronti[1]
    else:
        dati = {**in_uso, "prossimo": pronti[0]}

    fermate = {}
    for p in usati:
        for elenco in p["mostrate"].values():
            for nome, punto in elenco:
                if punto not in fermate.setdefault(nome, []):
                    fermate[nome].append(punto)
    percorsi = []
    for p in usati:
        percorsi += [x for x in portale.percorsi(p) if x not in percorsi]
    return dati, fermate, percorsi, note


def senza_verifica(dati):
    """I dati senza ciò che cambia a ogni controllo: serve per capire se c'è davvero una novità."""
    puliti = {k: v for k, v in dati.items() if k not in ("verificato_il", "prossimo", "confronto_pdf")}
    puliti["linee"] = [{**l, "fonte": None} for l in puliti["linee"]]
    return puliti, senza_verifica(dati["prossimo"]) if dati.get("prossimo") else None


def differenze(vecchi, nuovi):
    righe = []
    for nome, p in (("In vigore", nuovi), ("Prossimi", nuovi.get("prossimo"))):
        if p:
            corse = ", ".join(f"{c} {n}" for c, n in quante(p).items())
            righe.append(f"- {nome}: dal {p['valido_dal']} al {p['valido_al']}, corse {corse}, {len(p['eccezioni'])} giorni speciali")
    if orari_di(vecchi) != orari_di(nuovi):
        righe.append("- Sono cambiati orari o fermate del periodo in vigore")
    return righe


def salva(nome, testo):
    ORARI.with_name(nome).write_text(testo + "\n", encoding="utf-8", newline="\n")


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    argomenti = argparse.ArgumentParser()
    argomenti.add_argument("--pagina")
    argomenti.add_argument("--riepilogo")
    a = argomenti.parse_args()
    vecchi = json.loads(ORARI.read_text(encoding="utf-8"))
    pagina = Path(a.pagina).read_bytes() if a.pagina else scarica(portale.PORTALE)
    oggi = dt.date.today()
    dati, fermate, percorsi, note = calcola(pagina.decode("utf-8", "replace"), vecchi, oggi)

    def testo_di(nome):
        return json.loads(ORARI.with_name(nome).read_text(encoding="utf-8"))
    cambiato = (senza_verifica(dati) != senza_verifica(vecchi) or fermate != testo_di("fermate.json") or percorsi != testo_di("percorsi.json"))
    if cambiato:
        scrivi(dati)
        salva("fermate.json", "{\n" + ",\n".join(f"  {json.dumps(n, ensure_ascii=False)}: {json.dumps(p)}" for n, p in fermate.items()) + "\n}")
        salva("percorsi.json", "[\n" + ",\n".join("  " + json.dumps(p, ensure_ascii=False) for p in percorsi) + "\n]")
    testo = "\n".join(["Dati aggiornati:" if cambiato else "Nessuna novità.", *(differenze(vecchi, dati) if cambiato else []), *(f"- Nota: {n}" for n in note)])
    print(testo)
    if a.riepilogo:
        Path(a.riepilogo).write_text(testo + "\n", encoding="utf-8")
    fine = (dati.get("prossimo") or dati)["valido_al"]
    scadenza = fine if (dt.date.fromisoformat(fine) - oggi).days <= GIORNI_PREAVVISO else ""
    if uscita := os.environ.get("GITHUB_OUTPUT"):
        with open(uscita, "a", encoding="utf-8", newline="\n") as f:
            f.write(f"cambiato={'true' if cambiato else 'false'}\nscadenza={scadenza}\n")


if __name__ == "__main__":
    main()
