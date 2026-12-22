"""Ricava i file della mappa usati dall'app da backend/fonti/fermate.json e percorsi.json.

Uso, dalla cartella del progetto:  python backend/prepara_mappa.py
Le coordinate si prendono dalla mappa ASTRAL, mai a occhio.
"""
import json

from estrai_orari import ORARI, RADICE


def leggi(nome):
    return json.loads((RADICE / "fonti" / nome).read_text(encoding="utf-8"))


def scrivi(nome, testo):
    ORARI.with_name(nome).write_text(testo + "\n", encoding="utf-8", newline="\n")


def main():
    fermate = {}
    for p in leggi("fermate.json")["paline"]:
        fermate.setdefault(p["fermata"], []).append([p["lat"], p["lon"]])
    righe = (f"  {json.dumps(nome, ensure_ascii=False)}: {json.dumps(punti)}" for nome, punti in fermate.items())
    scrivi("fermate.json", "{\n" + ",\n".join(righe) + "\n}")

    campi = ("linea", "verso", "fermate", "posizioni", "tracciato")
    percorsi = [{c: p[c] for c in campi} for p in leggi("percorsi.json")["percorsi"]]
    scrivi("percorsi.json", "[\n" + ",\n".join("  " + json.dumps(p, ensure_ascii=False) for p in percorsi) + "\n]")
    print(f"{len(fermate)} fermate, {len(percorsi)} percorsi")


if __name__ == "__main__":
    main()
