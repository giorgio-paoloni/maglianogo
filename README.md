# MaglianoGO

Il prossimo bus di Magliano Sabina (RI): linee TU257, TU255 e TU256.

Progetto indipendente, **non affiliato** al Comune di Magliano Sabina, ad ASTRAL, a T-Mobility, a Trenitalia o a RFI. Posizioni e attese sono stime sugli orari programmati.

## Com'è fatto

| Cartella | Cosa contiene | Dove gira |
|---|---|---|
| `frontend/` | L'app: pagina, stile, logica, icone e `data/` con orari e avvisi | Nel browser; è l'unica parte pubblicata |
| `backend/` | Gli script che leggono i PDF del gestore, e i PDF in `fonti/` | Su GitHub ogni mattina, oppure a mano |

Il punto di contatto è `frontend/data/`: il backend prepara i file, il frontend applica quello che trova. Il frontend non usa nulla di `backend/` e non contiene orari, colori, nomi di linee o fermate.

| Per cambiare | Modifica | Poi esegui |
|---|---|---|
| Orari | PDF del gestore (vedi "Aggiornare gli orari") | `python backend/controlla_fonti.py` |
| Colori, descrizioni e nomi di linee e fermate | `backend/fonti/linee.json` | `python backend/prepara_dati.py` |
| Fermate e percorsi sulla mappa | `backend/fonti/fermate.json`, `percorsi.json` | `python backend/prepara_dati.py` |
| Treni della stazione | Quadro orario RFI (vedi "Treni") | `python backend/estrai_treni.py` |
| Avvisi | `frontend/data/avvisi.json` | – |

Chi ha l'app aperta riceve i dati nuovi da solo: li cerca ogni 5 minuti e quando torna la rete o si riapre l'app, senza ricaricare la pagina. Se sono guasti restano quelli in uso.

Non c'è un server attivo: gli orari sono file pubblicati insieme all'app.

## Avvio

Serve un piccolo server locale, perché il browser non carica i dati aprendo il file con un doppio clic:

```
python -m http.server 8000 --directory frontend
```

Poi apri http://localhost:8000. Con `?debug=1` compare il simulatore dell'ora.

## Test

```
deno test --allow-read frontend/ backend/
python -m unittest discover -s backend/tests -p "*_test.py"
```

## Uso offline

Dopo la prima visita l'app si apre anche senza rete, grazie a `frontend/sw.js`. Gli orari vengono sempre cercati prima in rete. Ogni nuovo file dell'app va aggiunto all'elenco in `sw.js`: un test lo controlla.

## Schermata Home

Nome e icona stanno in `frontend/manifest.webmanifest` (Android) e in `frontend/index.html` (iPhone). I PNG in `frontend/icone/` sono ricavati da `icona.svg`: se cambia il disegno vanno rifatti.

## Fermata più vicina

Le coordinate delle paline stanno in `backend/fonti/fermate.json`, prese dalla mappa ufficiale ASTRAL. `python backend/prepara_dati.py` ne ricava `frontend/data/fermate.json`, che è quello che usa l'app. Se un nuovo orario aggiunge una fermata senza coordinate i test lo segnalano. La posizione di chi usa l'app si legge solo se la si attiva, anche alle aperture successive finché non la si disattiva, e non lascia il dispositivo: si salva solo la scelta di usarla.

## Mappa

La scheda Mappa mostra i bus in viaggio lungo la strada e le linee che si completano. **Le posizioni sono stimate dagli orari, non GPS**: tra due fermate il bus avanza a velocità costante.

I percorsi stradali vengono dalla mappa ufficiale ASTRAL. Se un nuovo orario cambia le fermate servite i test lo segnalano; per aggiornarli salva https://udr6.astralspa.it/ dal browser come `pagina.html` e lancia:

```
python backend/importa_percorsi.py pagina.html
python backend/prepara_dati.py
```

La mappa usa [Leaflet](https://leafletjs.com) 1.9.4, incluso in `frontend/lib/` (licenza BSD-2), con lo sfondo di [OpenStreetMap](https://www.openstreetmap.org/copyright), che richiede la rete.

ASTRAL pubblica anche ritardi in tempo reale, ma quel servizio risponde solo al suo sito: per usarlo qui serve la sua autorizzazione.

## Treni

Partenze e arrivi della stazione vengono dal quadro orario ufficiale RFI. `python backend/estrai_treni.py` lo legge e scrive `frontend/data/treni.json`, con un calendario giorno per giorno di ogni treno. Se trova una riga, una destinazione o una periodicità che non conosce si ferma senza cambiare nulla. **Va lanciato a mano da un computer**, ogni tanto e a ogni cambio d'orario: RFI rifiuta le richieste che partono da GitHub. Il controllo automatico ricorda solo la scadenza, 14 giorni prima.

**Sono orari programmati, non in tempo reale**: RFI non consente ad altri siti di leggere i ritardi dal browser, quindi l'app rimanda al suo tabellone. Fuori dal periodo coperto l'app mostra solo quel collegamento.

## Pubblicazione

Dopo aver creato il repository su GitHub, nelle sue impostazioni:

1. **Pages → Source**: scegli "GitHub Actions".
2. **Actions → General → Workflow permissions**: attiva "Allow GitHub Actions to create and approve pull requests".

Da lì ogni modifica a `main` viene pubblicata, solo se i test passano. `backend/prepara_sito.sh` prepara i file e dà a ogni versione indirizzi propri, così il browser non mescola codice vecchio e nuovo.

## Aggiornare gli orari

Ogni mattina [un controllo](.github/workflows/controllo-orari.yml) confronta i PDF con quelli del [gestore](https://www.tmobility.biz/servizi/trasporto-pubblico-locale/). Se gli orari cambiano prepara una pull request con le differenze e le cose da verificare; finché `valido_al` e `verificato_il` sono vuoti i test falliscono apposta.

Se i nuovi orari partono da un giorno futuro finiscono nel blocco `prossimo` di `frontend/data/orari.json`, accanto a quelli in vigore. Una volta verificati e uniti, l'app annuncia il cambio in bacheca e passa ai nuovi orari da sola il giorno giusto. I `prossimo` non verificati vengono ignorati.

Negli ultimi 14 giorni di validità, senza nuovi PDF, apre una segnalazione. Se la pagina o i PDF non sono riconosciuti il controllo fallisce e non cambia nulla.

Il controllo guarda solo i PDF: le variazioni sul [portale ASTRAL](https://udr6.astralspa.it) vanno seguite a mano. Nei repository pubblici GitHub sospende i controlli programmati dopo 60 giorni senza attività: si riattivano dalla scheda Actions.

A mano:

1. Esegui `python backend/controlla_fonti.py` (richiede `pdftotext`, incluso in Git per Windows). Scarica i PDF nuovi e aggiorna `frontend/data/orari.json`.
2. Confronta il risultato con i PDF, senza correggere gli orari a mano.
3. In `frontend/data/orari.json` (nel blocco `prossimo`, se gli orari sono futuri) compila `valido_al` e `verificato_il` e aggiorna `eccezioni` secondo il portale ASTRAL.
4. Aggiorna `frontend/data/avvisi.json` ed esegui i test.

I test sulle trascrizioni valgono solo per i PDF del 16/12/2026 e con PDF diversi vengono saltati.
