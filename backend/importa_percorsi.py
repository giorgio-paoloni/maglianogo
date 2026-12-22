"""Prende i percorsi stradali di TU257, TU255 e TU256 dalla mappa ufficiale ASTRAL.

Uso, dalla cartella del progetto:  python backend/importa_percorsi.py pagina.html
"pagina.html" è https://udr6.astralspa.it/ salvata dal browser. Ogni corsa dell'app viene
abbinata a quella del portale per linea, direzione, giorno e orario di ogni fermata; se
anche una sola non torna, lo script si ferma. Poi esegui prepara_dati.py.
"""
import json
import math
import sys
from pathlib import Path

from estrai_orari import ORARI, RADICE, errore

SERVIZI = {"feriale": "udr6_10", "sabato": "udr6_20"}
VICINO = 0.08  # km: una fermata è sul percorso se dista meno di così


def decodifica(testo):
    """Tracciato nel formato "encoded polyline" (5 decimali)."""
    punti, i, valori = [], 0, [0, 0]
    while i < len(testo):
        for asse in (0, 1):
            n = spostamento = 0
            while True:
                b = ord(testo[i]) - 63
                i += 1
                n |= (b & 31) << spostamento
                spostamento += 5
                if b < 32:
                    break
            valori[asse] += ~(n >> 1) if n & 1 else n >> 1
        punti.append((valori[0] / 1e5, valori[1] / 1e5))
    return punti


def colloca(punti, fermate):
    """Posizione di ogni fermata lungo il percorso, in ordine: "12.5" è a metà tra i punti 12 e 13."""
    kx, ky = 111.32 * math.cos(math.radians(punti[0][0])), 110.57
    xy = [(lon * kx, lat * ky) for lat, lon in punti]
    esito, minimo = [], 0.0
    for lat, lon in fermate:
        x, y = lon * kx, lat * ky
        migliore, primo = None, None
        for j in range(int(minimo), len(xy) - 1):
            (ax, ay), (bx, by) = xy[j], xy[j + 1]
            dx, dy = bx - ax, by - ay
            lungo = dx * dx + dy * dy
            u = max(0.0, min(1.0, ((x - ax) * dx + (y - ay) * dy) / lungo)) if lungo else 0.0
            if j + u < minimo - 1e-9:
                continue
            d = math.hypot(ax + u * dx - x, ay + u * dy - y)
            if migliore is None or d < migliore[0]:
                migliore = (d, j + u)
            if primo is None and d < VICINO:
                primo = j
            if primo is not None and j > primo + 6:
                break  # ci si ferma al primo passaggio: alcune linee ripassano dalla stessa fermata
        if migliore is None or migliore[0] > VICINO:
            errore(f"fermata {lat}, {lon} lontana dal percorso: {migliore}")
        minimo = migliore[1]
        esito.append(round(minimo, 3))
    return esito


def main():
    testo = Path(sys.argv[1]).read_text(encoding="utf-8")
    inizio = testo.index("const ORARI = ") + len("const ORARI = ")
    portale = json.JSONDecoder().raw_decode(testo[inizio:])[0][-1]
    linee = {l["id"]: l for l in portale["linee"]}
    fermate = portale["fermate"]
    orari = json.loads(ORARI.read_text(encoding="utf-8"))
    percorsi = {}
    for linea in orari["linee"]:
        for direzione in linea["direzioni"]:
            for giorno, servizio in SERVIZI.items():
                for corsa in direzione["corse"][giorno]:
                    minuti = [o and int(o[:2]) * 60 + int(o[3:]) for o in corsa]
                    trovate = []
                    for tabella in linee[linea["codice"]]["tab"]:
                        if tabella["svc"] != servizio:
                            continue
                        for c in tabella["corse"]:
                            serviti = [(v, i) for v, i in zip(c["o"], tabella["fermate"]) if v is not None]
                            righe, da = [], 0
                            for nome, m in zip(direzione["fermate"], minuti):
                                if m is None:
                                    righe.append(None)
                                    continue
                                k = next((k for k in range(da, len(serviti)) if serviti[k][0] == m
                                          and fermate[serviti[k][1]][1] == nome), None)
                                if k is None:
                                    break
                                righe.append(k)
                                da = k + 1
                            if len(righe) == len(minuti):
                                trovate.append((c["shape"], serviti, righe))
                    dove = f"{linea['codice']} {direzione['id']} {giorno} {corsa[0]}"
                    if len(trovate) != 1:
                        errore(f"{dove}: {len(trovate)} corse uguali sul portale")
                    forma, serviti, righe = trovate[0]
                    tracciato = portale["shapes"][forma]
                    tutte = colloca(decodifica(tracciato), [fermate[i][3:5] for _, i in serviti])
                    percorso = {"linea": linea["codice"], "verso": direzione["id"], "codice": forma,
                                "fermate": direzione["fermate"],
                                "paline": [None if k is None else fermate[serviti[k][1]][3:5] for k in righe],
                                "posizioni": [None if k is None else tutte[k] for k in righe], "tracciato": tracciato}
                    chiave = (linea["codice"], direzione["id"], tuple(k is None for k in righe))
                    if percorsi.setdefault(chiave, percorso) != percorso:
                        errore(f"{dove}: due percorsi diversi per le stesse fermate")
    uscita = RADICE / "fonti" / "percorsi.json"
    testa = json.dumps({"fonte": "https://udr6.astralspa.it/", "orario_dal": portale["periodo"]["dal"]}, ensure_ascii=False)[1:-1]
    righe = ",\n".join("  " + json.dumps(p, ensure_ascii=False) for p in percorsi.values())
    uscita.write_text("{\n" + testa + ',\n"percorsi": [\n' + righe + "\n]\n}\n", encoding="utf-8", newline="\n")
    print(f"{len(percorsi)} percorsi")


if __name__ == "__main__":
    main()
