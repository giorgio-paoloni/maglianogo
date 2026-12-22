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
python -m unittest discover -s tests -p "*_test.py"
```

## Uso offline

Dopo la prima visita l'app si apre anche senza rete, grazie a `sw.js`. Gli orari vengono sempre cercati prima in rete. Ogni nuovo file dell'app va aggiunto all'elenco in `sw.js`: un test lo controlla.

## Schermata Home

Nome e icona stanno in `manifest.webmanifest` (Android) e in `index.html` (iPhone). I PNG in `icone/` sono ricavati da `icona.svg`: se cambia il disegno vanno rifatti.

## Pubblicazione

Dopo aver creato il repository su GitHub, nelle sue impostazioni:

1. **Pages → Source**: scegli "GitHub Actions".
2. **Actions → General → Workflow permissions**: attiva "Allow GitHub Actions to create and approve pull requests".

Da lì ogni modifica a `main` viene pubblicata, solo se i test passano.

## Aggiornare gli orari

Ogni mattina [un controllo](.github/workflows/controllo-orari.yml) confronta i PDF con quelli del [gestore](https://www.tmobility.biz/servizi/trasporto-pubblico-locale/). Se gli orari cambiano prepara una pull request con le differenze e le cose da verificare; finché `valido_al` e `verificato_il` sono vuoti i test falliscono apposta.

Se i nuovi orari partono da un giorno futuro finiscono nel blocco `prossimo` di `data/orari.json`, accanto a quelli in vigore. Una volta verificati e uniti, l'app annuncia il cambio in bacheca e passa ai nuovi orari da sola il giorno giusto. I `prossimo` non verificati vengono ignorati.

Negli ultimi 14 giorni di validità, senza nuovi PDF, apre una segnalazione. Se la pagina o i PDF non sono riconosciuti il controllo fallisce e non cambia nulla.

Il controllo guarda solo i PDF: le variazioni sul [portale ASTRAL](https://udr6.astralspa.it) vanno seguite a mano. Nei repository pubblici GitHub sospende i controlli programmati dopo 60 giorni senza attività: si riattivano dalla scheda Actions.

A mano:

1. Esegui `python strumenti/controlla_fonti.py` (richiede `pdftotext`, incluso in Git per Windows). Scarica i PDF nuovi e aggiorna `data/orari.json`.
2. Confronta il risultato con i PDF, senza correggere gli orari a mano.
3. In `data/orari.json` (nel blocco `prossimo`, se gli orari sono futuri) compila `valido_al` e `verificato_il` e aggiorna `eccezioni` secondo il portale ASTRAL.
4. Aggiorna `data/avvisi.json` ed esegui i test.

I test sulle trascrizioni valgono solo per i PDF del 16/12/2026 e con PDF diversi vengono saltati.
