# MaglianoGO

Il prossimo bus di Magliano Sabina (RI): linee TU257, TU255 e TU256.

Progetto indipendente, **non affiliato** al Comune di Magliano Sabina, ad ASTRAL o a T-Mobility. Posizioni e attese sono stime sugli orari programmati.

## Avvio

Serve un piccolo server locale, perché il browser non carica i dati aprendo il file con un doppio clic:

```
python -m http.server 8000
```

Poi apri http://localhost:8000. Con `?debug=1` compare il simulatore dell'ora.

## Test

```
deno test --allow-read tests/
```

## Aggiornare gli orari

1. Sostituisci i PDF in `fonti/` con quelli nuovi del [gestore](https://www.tmobility.biz/servizi/trasporto-pubblico-locale/).
2. In `strumenti/estrai_orari.py` aggiorna nomi e indirizzi dei PDF, `VERIFICATO_IL`, `VALIDO_AL` ed `ECCEZIONI`, controllando il calendario sul [portale ASTRAL](https://udr6.astralspa.it).
3. Esegui `python strumenti/estrai_orari.py` (richiede `pdftotext`). Se trova una riga imprevista si ferma: non correggere i dati a mano.
4. Confronta il risultato con i PDF, aggiorna i valori attesi nei test ed eseguili.
5. Aggiorna gli avvisi in `data/avvisi.json`.
