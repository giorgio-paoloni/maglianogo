"""Geometria dei percorsi: decodifica un tracciato e ci colloca sopra le fermate."""
import math

from estrai_orari import errore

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
