# MaglianoGO

Il prossimo bus di Magliano Sabina (RI): linee TU257, TU255 e TU256.

Progetto indipendente, **non affiliato** al Comune di Magliano Sabina, ad ASTRAL, a T-Mobility, a Trenitalia o a RFI. Posizioni e attese sono stime sugli orari programmati.

## Com'è fatto

| Cartella | Cosa contiene | Dove gira |
|---|---|---|
| `frontend/` | L'app: pagina, stile, logica, icone e `data/` con orari e avvisi | Nel browser; è l'unica parte pubblicata |
| `backend/` | Gli script che leggono le fonti ufficiali e preparano i dati | Su GitHub ogni mattina, oppure a mano |

Il punto di contatto è `frontend/data/`: il backend prepara i file, il frontend applica quello che trova. Il frontend non usa nulla di `backend/` e non contiene orari, colori, nomi di linee o fermate.

| Per cambiare | Modifica | Poi esegui |
|---|---|---|
| Orari, fermate e percorsi | Niente: si aggiornano da soli | `python backend/aggiorna.py`, per farlo subito |
| Colori, descrizioni e nomi di linee e fermate | `backend/fonti/linee.json` | `python backend/prepara_dati.py` |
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

Le coordinate delle paline vengono dalla mappa ufficiale ASTRAL. La posizione di chi usa l'app si legge solo se la si attiva, anche alle aperture successive finché non la si disattiva, e non lascia il dispositivo: si salva solo la scelta di usarla.

## Mappa

La scheda Mappa mostra i bus in viaggio lungo la strada e le linee che si completano. **Le posizioni sono stimate dagli orari, non GPS**: tra due fermate il bus avanza a velocità costante.

I percorsi stradali vengono dalla mappa ufficiale ASTRAL.

La mappa usa [Leaflet](https://leafletjs.com) 1.9.4, incluso in `frontend/lib/` (licenza BSD-2), con lo sfondo di [OpenStreetMap](https://www.openstreetmap.org/copyright), che richiede la rete.

ASTRAL pubblica anche ritardi in tempo reale, ma quel servizio risponde solo al suo sito: per usarlo qui serve la sua autorizzazione.

## Treni

Partenze e arrivi della stazione vengono dal quadro orario ufficiale RFI. `python backend/estrai_treni.py` lo legge e scrive `frontend/data/treni.json`, con un calendario giorno per giorno di ogni treno. Se trova una riga, una destinazione o una periodicità che non conosce si ferma senza cambiare nulla. **Va lanciato a mano da un computer**, ogni tanto e a ogni cambio d'orario: RFI rifiuta le richieste che partono da GitHub. Il controllo automatico ricorda solo la scadenza, 14 giorni prima.

**Sono orari programmati, non in tempo reale**: RFI non consente ad altri siti di leggere i ritardi dal browser, quindi l'app rimanda al suo tabellone. Fuori dal periodo coperto l'app mostra solo quel collegamento.

## Pubblicazione

Dopo aver creato il repository su GitHub, nelle sue impostazioni:

1. **Pages → Source**: scegli "GitHub Actions".

Da lì ogni modifica a `main` viene pubblicata, solo se i test passano. `backend/prepara_sito.sh` prepara i file e dà a ogni versione indirizzi propri, così il browser non mescola codice vecchio e nuovo.

## Aggiornamento automatico

Ogni mattina [un controllo](.github/workflows/controllo-orari.yml) lancia `python backend/aggiorna.py`, che:

1. legge dal [portale ASTRAL](https://udr6.astralspa.it) le linee del comune: corse, giorni in cui valgono, scadenza, fermate e percorsi;
2. confronta ogni corsa con i PDF di [T-Mobility](https://www.tmobility.biz/servizi/trasporto-pubblico-locale/);
3. se c'è una novità esegue i test, salva i dati e pubblica il sito.

Orari futuri, giorni con orario del sabato, proroghe, fermate nuove o tolte e linee nuove tra Magliano e la stazione entrano da soli. I nuovi orari futuri vanno nel blocco `prossimo` e l'app ci passa il giorno giusto.

**Si ferma senza cambiare nulla**, e apre una segnalazione su GitHub, se: portale e PDF non concordano, il portale cambia formato, sparisce una linea, le corse di una linea si dimezzano, mancano troppi giorni, un giorno ha un orario che non è né feriale né sabato, o un test fallisce. Se invece è solo un PDF a non essere leggibile si usa il portale e l'app lo dice, in Info.

`backend/fonti/modello.json` elenca le fermate del portale e quali l'app mostra: i PDF ne riportano solo una parte. Quelle non elencate si mostrano sempre.

Nei repository pubblici GitHub sospende i controlli programmati dopo 60 giorni senza attività: si riattivano dalla scheda Actions.
