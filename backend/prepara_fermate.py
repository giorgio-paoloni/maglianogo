"""Ricava frontend/data/fermate.json dalle coordinate in backend/fonti/fermate.json.

Uso, dalla cartella del progetto:  python backend/prepara_fermate.py
Le coordinate si aggiornano a mano dalla mappa ASTRAL, mai a occhio.
"""
import json

from estrai_orari import ORARI, RADICE

USCITA = ORARI.with_name("fermate.json")


def main():
    fonte = json.loads((RADICE / "fonti" / "fermate.json").read_text(encoding="utf-8"))
    fermate = {}
    for p in fonte["paline"]:
        fermate.setdefault(p["fermata"], []).append([p["lat"], p["lon"]])
    righe = ",\n".join(f"  {json.dumps(nome, ensure_ascii=False)}: {json.dumps(punti)}" for nome, punti in fermate.items())
    USCITA.write_text("{\n" + righe + "\n}\n", encoding="utf-8", newline="\n")
    print(f"{len(fermate)} fermate, {len(fonte['paline'])} paline")


if __name__ == "__main__":
    main()
