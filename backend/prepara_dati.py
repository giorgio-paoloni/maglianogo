"""Ricava i dati usati dall'app da backend/fonti/: linee.json, fermate.json e percorsi.json.

Uso, dalla cartella del progetto:  python backend/prepara_dati.py
Si modificano solo i file in backend/fonti/; il frontend applica quello che trova in
frontend/data/. Le coordinate si prendono dalla mappa ASTRAL, mai a occhio.
"""
import json
import re

from estrai_orari import ORARI, RADICE, errore


def leggi(nome):
    return json.loads((RADICE / "fonti" / nome).read_text(encoding="utf-8"))


def scrivi(nome, testo):
    ORARI.with_name(nome).write_text(testo + "\n", encoding="utf-8", newline="\n")


def controlla(info, orari):
    """Ferma gli errori di battitura prima che arrivino all'app."""
    linee = [l for p in (orari, orari.get("prossimo")) if p for l in p["linee"]]
    nomi = {f for l in linee for d in l["direzioni"] for f in d["fermate"]}
    for l in linee:
        aspetto = info["linee"].get(l["codice"]) or errore(f"{l['codice']}: manca in linee.json")
        if not re.fullmatch(r"#[0-9A-Fa-f]{6}", aspetto["colore"]):
            errore(f"{l['codice']}: colore non valido: {aspetto['colore']}")
        versi = {d["id"] for d in l["direzioni"]}
        if aspetto["andata"] not in versi or not versi <= info["versi"].keys():
            errore(f"{l['codice']}: direzione sconosciuta")
    for f in [*info["fermate"], *info["in_evidenza"], *info["tragitto_iniziale"].values()]:
        if f not in nomi:
            errore(f"linee.json: fermata sconosciuta: {f}")


def main():
    info = leggi("linee.json")
    controlla(info, json.loads(ORARI.read_text(encoding="utf-8")))
    scrivi("linee.json", json.dumps(info, ensure_ascii=False, indent=2))

    fermate = {}
    for p in leggi("fermate.json")["paline"]:
        fermate.setdefault(p["fermata"], []).append([p["lat"], p["lon"]])
    righe = (f"  {json.dumps(nome, ensure_ascii=False)}: {json.dumps(punti)}" for nome, punti in fermate.items())
    scrivi("fermate.json", "{\n" + ",\n".join(righe) + "\n}")

    campi = ("linea", "verso", "fermate", "paline", "posizioni", "tracciato")
    percorsi = [{c: p[c] for c in campi} for p in leggi("percorsi.json")["percorsi"]]
    scrivi("percorsi.json", "[\n" + ",\n".join("  " + json.dumps(p, ensure_ascii=False) for p in percorsi) + "\n]")
    print(f"{len(info['linee'])} linee, {len(fermate)} fermate, {len(percorsi)} percorsi")


if __name__ == "__main__":
    main()
