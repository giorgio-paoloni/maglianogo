# MaglianoGO: brief di progetto

Questo documento riassume due conversazioni: quella con Gemini, in cui è nato il prototipo, e la revisione fatta con Claude il 22/12/2026. Contiene tutto il contesto necessario: non serve leggere le chat.

## 1. Obiettivo

Web app per i cittadini di Magliano Sabina (RI) che risponde in pochi secondi a: "quando passa il prossimo bus e dove va?".

- Riguarda solo le tre linee locali: TU257, TU255, TU256.
- È un progetto indipendente, non affiliato a Comune, ASTRAL o T-Mobility. Va scritto nell'app e nel README.
- La mappa ufficiale https://udr6.astralspa.it offre già percorsi, "Vicino a me" e posizioni dei bus, alcune in tempo reale. MaglianoGO non la replica: è la versione semplice e solo per Magliano, e la collega.

## 2. Regola più importante

**Un orario sbagliato è peggio di un orario mancante.**

- Non inventare, dedurre o completare orari, fermate, tariffe o coincidenze.
- Se un dato è ambiguo o illeggibile, fermati e chiedi.
- Il prototipo Gemini contiene gli orari del 30/11/2026, superati: **non riusarli**.

## 3. Fonti

| Dato | Fonte |
|---|---|
| Orari TU255 | https://www.tmobility.biz/wp-content/uploads/2026/11/TU255-3.pdf |
| Orari TU256 | https://www.tmobility.biz/wp-content/uploads/2026/11/TU256-3.pdf |
| Orari TU257 | https://www.tmobility.biz/wp-content/uploads/2026/11/TU257-3.pdf |
| Numero di corse, calendario | https://udr6.astralspa.it |
| Tariffe | https://udr.astralspa.it/abbonamenti/ |
| Pagina del gestore | https://www.tmobility.biz/servizi/trasporto-pubblico-locale/ |

Salva i PDF in `fonti/`. Se il download non riesce, chiedi all'utente di metterli lì.

## 4. Orari di riferimento (in vigore dal 16/12/2026)

Trascrizione fatta durante la revisione con uno strumento automatico. **Serve per il confronto: estrai gli orari dai PDF e segnala ogni differenza.**

### TU257, linea FS

Andata, minuti dalla partenza: Madonna Grande 0, Ospedale +1, Madonna Grande +2, Frangelini +9, Borghetto Stazione FS +15.

- Feriale: 05:50, 06:25, 07:00, 08:20, 13:15, 15:25, 17:25, 18:25
- Sabato: 05:50, 06:25, 07:00, 08:20, 08:25, 12:00, 15:25, 17:25, 18:25

Ritorno, minuti dalla partenza: Borghetto Stazione FS 0, Frangelini +5, Madonna Grande +13, Ospedale +14, Madonna Grande +15.

- Feriale: 06:10, 06:40, 13:00, 13:55, 14:56, 15:55, 16:55, 17:56, 18:56
- Sabato: 06:10, 06:40, 08:55, 12:35, 13:55, 14:56, 15:55, 16:55, 17:56, 18:56

### TU255, linea A

Borghetto → Magliano:

| Fermata | Feriale 1 | Feriale 2 | Sabato 1 | Sabato 2 | Sabato 3 |
|---|---|---|---|---|---|
| Borghetto Stazione FS | 07:15 | 14:40 | 07:15 | 13:30 | 14:40 |
| Chiorano | 07:32 | 14:57 | 07:32 | 13:47 | 14:57 |
| Ospedale | 07:43 | 15:08 | 07:43 | 13:58 | 15:08 |
| Madonna Grande | 07:44 | 15:09 | 07:44 | 13:59 | 15:09 |
| Cimitero | 07:54 | – | 07:54 | – | – |
| Madonna Grande | 08:00 | 15:15 | 08:00 | 14:05 | 15:15 |

Magliano → Borghetto:

| Fermata | Feriale 1 | Feriale 2 | Sabato 1 | Sabato 2 | Sabato 3 |
|---|---|---|---|---|---|
| Madonna Grande | 14:10 | 15:25 | 12:55 | 14:10 | 15:15 |
| Ospedale | 14:11 | 15:26 | 12:56 | 14:11 | 15:16 |
| Berardelli | 14:16 | 15:31 | 13:01 | 14:16 | 15:21 |
| Chiorano | 14:23 | 15:38 | 13:08 | 14:23 | 15:28 |
| Casa Cantoniera | 14:30 | 15:45 | 13:15 | 14:30 | 15:35 |
| Borghetto Stazione FS | 14:40 | 15:55 | 13:25 | 14:40 | 15:45 |

La fermata Foglia, presente nel vecchio orario, non risulta più in questa linea: verificalo sul PDF.

### TU256, linea B: solo capolinea, trascrizione incompleta

Le fermate intermedie vanno estratte dal PDF.

- Borghetto → Madonna Grande, feriale: 07:20 → 08:20
- Borghetto → Madonna Grande, sabato: 07:20 → 08:20 e 07:25 → 08:25
- Madonna Grande → Borghetto, feriale e sabato: 08:10 → 08:53, 14:10 → 14:53, 16:10 → 16:53

Nel PDF alcune tabelle del ritorno sono intitolate "Andata" per errore: fa fede l'ordine delle fermate.

### Corse giornaliere sul portale ASTRAL (22/12/2026)

| Linea | Feriale scolastico | Sabato scolastico | Festivo | 24 e 31 dicembre |
|---|---|---|---|---|
| TU257 (F.S.) | 17 | 19 | nessuna | 19 |
| TU255 (A) | 4 | 6 | nessuna | 6 |
| TU256 (B) | 4 | 5 | nessuna | 5 |

### Da chiarire prima di pubblicare

- **24 e 31 dicembre:** le corse sono tante quante il sabato, ma non è confermato che gli orari siano gli stessi.
- **Vacanze scolastiche:** il portale parla di "feriale scolastico". Verifica se nei giorni senza scuola l'orario cambia.
- **Scadenza:** il portale indica un orario valido fino al 31/01/2027, mentre Gemini riportava l'8/06/2027. Usa la data più vicina, finché non è chiarito.

## 5. Tariffe

Verificate sulla pagina ASTRAL il 22/12/2026.

| Titolo | Prezzo | Con Metrebus Lazio | Validità |
|---|---|---|---|
| Biglietto 100 minuti | 1,10 € | – | un operatore UdR, oppure una corsa Cotral fino a 10 km |
| Biglietto a bordo | 2,00 € | – | 100 minuti, un operatore UdR |
| Integrato UdR + Cotral | 2,10 € | – | 100 minuti UdR + una corsa Cotral fino a 10 km |
| Mensile | 30,00 € | 26,00 € | un mese solare |
| Annuale | 210,00 € | 180,00 € | 365 giorni dall'acquisto |
| Annuale studenti | 175,00 € | 150,00 € | 10 mesi, da settembre a giugno |

- La Regione Lazio conferma la gratuità per i residenti over 70 e per gli under 26 con Metrebus Lazio Studenti.
- Sconto ISEE, scadenze e altri dettagli vengono solo da Gemini: verificali prima di inserirli, altrimenti lasciali fuori.

## 6. Schermate

Quattro schede, con barra in basso su mobile e in alto su desktop.

1. **Adesso:** scelta della linea, direzione, prossima partenza e schema lineare "tipo metro" con le fermate. Il bus 🚌 appare solo se una corsa è prevista in quel momento, e la barra si riempie fino alla posizione stimata.
2. **Linee:** tabella completa, con etichette "In corso" e "Prossima" sulle colonne e corse passate attenuate. Si può passare da feriale a sabato.
3. **Biglietti:** solo quali sono, come si comprano, agevolazioni. Nessun calcolatore di convenienza.
4. **Info:** avvisi, data dell'ultima verifica, contatti, link ufficiali, disclaimer.

Contatti: T-Mobility, Strada Tuscanese 71/B, Viterbo, 0761 342048. Il numero del Comune dato da Gemini (0744 910336) è da verificare.

### Decisioni già prese dall'utente

- Design neutro e moderno, né Google né iOS. Responsive, con tutti i pulsanti funzionanti anche su desktop.
- Niente GPS, niente mappa geografica, niente Google Maps.
- L'indicatore in alto a destra mostra ora e tipo di giorno (feriale, sabato, festivo) e **non** è cliccabile.
- Ogni linea mostra codice, nome, capolinea e zone servite.
- La barra del percorso è continua, spessa e ben visibile, senza interruzioni tra le fermate.
- Posizioni e attese sono dichiarate come stime sugli orari programmati.
- Funziona anche offline, con gli ultimi dati salvati.
- Simulatore orario (1x, 5x, 15x, 60x) solo per il debug, attivabile con `?debug=1` e invisibile ai cittadini.

### Treni

L'utente vuole solo una consultazione veloce, non un'integrazione con Trenitalia. Nella prima versione metti sotto "Borghetto Stazione FS" un link al tabellone ufficiale. Gli orari FL1 del prototipo erano una "cadenza tipica": non riusarli. I treni live sono una possibile fase successiva.

## 7. Architettura

Sito statico, senza backend, database o framework, salvo motivi concreti da discutere prima.

```text
index.html
css/style.css
js/            moduli separati: dati, calendario, calcolo corse, interfaccia
data/orari.json
data/avvisi.json
fonti/         PDF originali
tests/
sw.js, manifest.json, icone
README.md
```

- Gli orari stanno **solo** in `data/orari.json`, mai nel codice.
- `orari.json` contiene: `valido_dal`, `valido_al`, `verificato_il`, fonti, linee, fermate, corse per tipo di giorno, eccezioni per data.
- La logica di calendario e calcolo delle corse è separata dall'interfaccia e testabile. Usa sempre il fuso `Europe/Rome`.
- Percorsi relativi (`./`), per funzionare in una sottocartella di GitHub Pages.
- Il service worker cerca prima i dati aggiornati in rete e usa la cache solo come riserva.
- Se l'orario è scaduto, l'app mostra un avviso evidente.
- Il backend Python con SQLite, GTFS e rollback proposto da Gemini è scartato: troppo complesso per tre linee, e non è stato trovato un GTFS pubblico.

## 8. Test obbligatori

- Il numero di corse per linea e tipo di giorno coincide con la tabella ASTRAL.
- In ogni corsa gli orari sono crescenti. Una fermata può comparire due volte: Madonna Grande è un caso reale.
- Il calendario riconosce feriale, sabato, domenica, festività italiane, Pasquetta ed eccezioni.
- La prossima corsa è giusta prima della prima partenza, durante una corsa, dopo l'ultima e la sera prima di un festivo.
- L'app si carica senza errori in console, a 375 px e a 1280 px, e tutte le schede si aprono.

## 9. Fasi

Un commit per ogni passo completato, con i test che passano. Fermati alla fine di ogni fase.

1. **Dati:** scarica i PDF, crea `orari.json`, confronta con la sezione 4 ed elenca le differenze. L'utente controlla i dati.
2. **Logica:** calendario, prossime corse, posizione stimata, test.
3. **Interfaccia:** le quattro schede. Se esiste `prototipo/index.html`, usalo solo come riferimento visivo.
4. **Offline e installazione:** service worker, manifest, icone.
5. **Pubblicazione:** GitHub Pages, nome repository `maglianogo`. Chiedi conferma prima di creare il repository o pubblicare.
6. **Controllo delle fonti:** una GitHub Action periodica confronta i PDF e apre una issue se cambiano. Non aggiorna mai gli orari da sola.
