"""Controlla se il gestore ha pubblicato nuovi PDF e, se sì, prepara gli orari.

Uso, dalla cartella del progetto:  python backend/controlla_fonti.py [riepilogo.md]
Non cambia nulla se i PDF sono gli stessi o se qualcosa non torna. Gli orari che
valgono da un giorno futuro vanno in "prossimo", accanto a quelli in vigore, e
l'app passa a quelli da sola. "valido_al" e "verificato_il" restano vuoti: finché
una persona non li compila i test falliscono e il sito non viene pubblicato.
"""
import datetime
import hashlib
import json
import os
import re
import sys
import tempfile
import urllib.request
from pathlib import Path
from urllib.parse import urljoin, urlsplit

from estrai_orari import ORARI, RADICE, componi, errore, estrai, scrivi

PAGINA = "https://www.tmobility.biz/servizi/trasporto-pubblico-locale/"
MASSIMO = 10_000_000
GIORNI_PREAVVISO = 14


def scarica(url):
    richiesta = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; controllo-orari)"})
    try:
        with urllib.request.urlopen(richiesta, timeout=60) as r:
            contenuto = r.read(MASSIMO + 1)
    except OSError as e:
        errore(f"{url} non raggiungibile: {e}")
    if len(contenuto) > MASSIMO:
        errore(f"{url}: file troppo grande")
    return contenuto


def trova_link(html, codice):
    """L'unico PDF della linea sulla pagina del gestore; con zero o più di uno si ferma."""
    link = {urljoin(PAGINA, h) for h in re.findall(r'href=["\']([^"\']+)["\']', html)}
    adatti = sorted(
        u for u in link
        if urlsplit(u).scheme == "https" and urlsplit(u).netloc == urlsplit(PAGINA).netloc
        and re.fullmatch(rf"{codice}(?!\d)[\w.-]*\.pdf", urlsplit(u).path.rsplit("/", 1)[-1], re.I))
    if len(adatti) != 1:
        errore(f"{codice}: atteso un solo PDF sulla pagina del gestore, trovati {len(adatti)} {adatti}")
    return adatti[0]


def differenze(prima, dopo):
    """Elenco leggibile delle differenze tra due serie di orari."""
    righe = []
    if prima["valido_dal"] != dopo["valido_dal"]:
        righe.append(f"- Validità: dal `{prima['valido_dal']}` al nuovo inizio `{dopo['valido_dal']}`")
    for lp, ld in zip(prima["linee"], dopo["linee"]):
        for dp, dd in zip(lp["direzioni"], ld["direzioni"]):
            dove = f"{ld['codice']} {dd['id'].replace('-', ' ')}"
            if dp["fermate"] != dd["fermate"]:
                righe.append(f"- **{dove}**: fermate ora `{' → '.join(dd['fermate'])}`")
            for giorno in ("feriale", "sabato"):
                cp, cd = dp["corse"][giorno], dd["corse"][giorno]
                if cp == cd:
                    continue
                via, nuove = ([c[0] for c in a if c not in b] for a, b in ((cp, cd), (cd, cp)))
                righe.append(f"- **{dove}, {giorno}** ({len(cp)} → {len(cd)} corse): "
                             f"tolte o modificate `{' '.join(via) or '–'}`, nuove o modificate `{' '.join(nuove) or '–'}`")
    return righe


def in_vigore(orari, oggi):
    """Toglie dal file un periodo ormai sostituito: "prossimo", se è già iniziato, prende il suo posto."""
    prossimo = orari.get("prossimo")
    if prossimo and prossimo["valido_dal"] <= oggi:
        return {**{k: v for k, v in orari.items() if k != "prossimo"}, **prossimo}
    return orari


def unisci(orari, nuovo, oggi):
    """File aggiornato: un periodo futuro si affianca a quello in vigore, altrimenti lo sostituisce."""
    base = {k: v for k, v in orari.items() if k != "prossimo"}
    if nuovo["valido_dal"] <= max(oggi, base["valido_dal"]):
        return {**base, **nuovo}
    return {**base, "prossimo": nuovo}


def scarica_nuovi(linee):
    """PDF pubblicati ora: {codice: (url, contenuto)}."""
    html = scarica(PAGINA).decode("utf-8", "replace")
    nuovi = {}
    for linea in linee:
        url = trova_link(html, linea["codice"])
        contenuto = scarica(url)
        if not contenuto.startswith(b"%PDF-"):
            errore(f"{url}: non è un PDF")
        nuovi[linea["codice"]] = (url, contenuto)
    return nuovi


def controlla(orari, cartella, oggi):
    """(orari aggiornati, periodo nuovo, differenze), oppure None se i PDF sono gli stessi."""
    ultimo = orari.get("prossimo") or orari
    nuovi = scarica_nuovi(ultimo["linee"])
    uguali = {l["codice"] for l in ultimo["linee"]
              if hashlib.sha256(nuovi[l["codice"]][1]).hexdigest() == l["fonte"]["sha256"]}
    if len(uguali) == len(ultimo["linee"]):
        return None

    estratte, contenuti = [], {}
    for linea in ultimo["linee"]:
        url, contenuto = nuovi[linea["codice"]]
        pdf = cartella / urlsplit(url).path.rsplit("/", 1)[-1]
        pdf.write_bytes(contenuto)
        estratte.append(estrai(linea["codice"], linea["nome"], pdf, url))
    inizio = max(d for d, _ in estratte)
    # Una linea può restare col vecchio PDF, ma due PDF nuovi con date diverse sono un dubbio da chiarire.
    diverse = [l["codice"] for d, l in estratte if d != inizio and l["codice"] not in uguali]
    if diverse:
        errore(f"PDF nuovi con date di inizio diverse: {diverse} non partono dal {inizio}")

    campi = ("valido_dal", "valido_al", "valido_al_fonte", "verificato_il", "eccezioni", "linee")
    nuovo = componi({k: ultimo[k] for k in campi}, estratte)
    righe = differenze(ultimo, nuovo)
    if righe:
        nuovo.update(valido_al=None, valido_al_fonte=None, verificato_il=None,
                     eccezioni=[e for e in ultimo["eccezioni"] if e["data"] >= inizio])
    for linea in nuovo["linee"]:
        # Una cartella per periodo: un PDF nuovo può avere lo stesso nome del precedente.
        linea["fonte"]["file"] = f"fonti/{inizio}/{linea['fonte']['file']}"
        contenuti[linea["fonte"]["file"]] = nuovi[linea["codice"]][1]
    dati = unisci(in_vigore(orari, oggi), nuovo, oggi)

    # Da qui in poi è tutto letto e coerente: si possono sostituire i file.
    for file, contenuto in contenuti.items():
        (RADICE / file).parent.mkdir(parents=True, exist_ok=True)
        (RADICE / file).write_bytes(contenuto)
    scrivi(dati)
    for file in file_usati(orari) - file_usati(dati):
        (RADICE / file).unlink()
    return dati, nuovo, righe


def file_usati(orari):
    return {l["fonte"]["file"] for p in (orari, orari.get("prossimo")) if p for l in p["linee"]}


def riepilogo(dati, nuovo, righe):
    futuro = dati.get("prossimo") is nuovo
    testo = ["Il gestore ha cambiato i PDF degli orari. Questa modifica è stata preparata in automatico: "
             "**va controllata prima di unirla**.", "", "## Cosa cambia", ""]
    testo += righe or ["Orari e fermate sono identici: è cambiato solo il file PDF."]
    testo += ["", "## PDF", ""] + [f"- {l['codice']}: {l['fonte']['url']}" for l in nuovo["linee"]]
    if righe:
        dove = 'nel blocco `"prossimo"` di `frontend/data/orari.json`' if futuro else "in `frontend/data/orari.json`"
        testo += ["", "## Da fare prima di unire", "",
                  "- [ ] Confrontare le corse qui sopra con i PDF",
                  "- [ ] Controllare il calendario su https://udr6.astralspa.it",
                  f"- [ ] Compilare `valido_al` e `verificato_il` e aggiornare `eccezioni` {dove}",
                  "- [ ] Aggiornare `frontend/data/avvisi.json`, se serve",
                  "",
                  f"Si può unire appena verificata: fino al giorno prima restano gli orari attuali, dal `{nuovo['valido_dal']}` "
                  "l'app passa da sola a questi." if futuro else
                  f"Questi orari valgono già dal `{nuovo['valido_dal']}`: vanno verificati e uniti al più presto.",
                  "", "Finché le due date sono vuote i test falliscono apposta e il sito resta com'è."]
    return "\n".join(testo) + "\n"


def in_scadenza(periodo, oggi):
    fine = datetime.date.fromisoformat(periodo["valido_al"])
    return (fine - datetime.date.fromisoformat(oggi)).days <= GIORNI_PREAVVISO


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    orari = json.loads(ORARI.read_text(encoding="utf-8"))
    ultimo = orari.get("prossimo") or orari
    if not ultimo["valido_al"]:
        errore("frontend/data/orari.json contiene un aggiornamento ancora da verificare")
    oggi = datetime.date.today().isoformat()
    with tempfile.TemporaryDirectory() as cartella:
        esito = controlla(orari, Path(cartella), oggi)
    uscite = {
        "cambiato": "true" if esito else "false",
        "scadenza": ultimo["valido_al"] if not esito and in_scadenza(ultimo, oggi) else "",
    }
    if esito:
        impronte = "".join(l["fonte"]["sha256"] for l in esito[1]["linee"])
        uscite["ramo"] = "orari/" + hashlib.sha256(impronte.encode()).hexdigest()[:10]
        testo = riepilogo(*esito)
        if len(sys.argv) > 1:
            Path(sys.argv[1]).write_text(testo, encoding="utf-8")
        print(testo)
    else:
        print("PDF invariati.")
    if uscita := os.environ.get("GITHUB_OUTPUT"):
        with open(uscita, "a", encoding="utf-8", newline="\n") as f:
            f.writelines(f"{k}={v}\n" for k, v in uscite.items())


if __name__ == "__main__":
    main()
