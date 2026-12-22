// Scheda "Mappa": i bus sulla mappa e le linee che si completano. Tutto è stimato dagli orari.
import { aspetto, avanza, barraCorsa, conCodice, nomeBreve, nomeCapolinea, nomeLinea, pulito, targa } from "./componenti.js";
import { statoBus } from "./corse.js";
import { caricaPercorsi } from "./dati.js";
import { capolineaDi, fermateDi, percorsoDi, posizioneBus, preparaPercorso } from "./percorsi.js";

const SFONDO = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const FONTE_SFONDO = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>';
const $ = (id) => document.getElementById(id);

/** Leaflet e il suo stile si caricano solo quando si apre la mappa. */
async function caricaLeaflet() {
  if (!globalThis.L) {
    const stile = document.createElement("link");
    stile.rel = "stylesheet";
    stile.href = new URL("../lib/leaflet.css", import.meta.url);
    const pronto = new Promise((ok, no) => { stile.onload = ok; stile.onerror = no; });
    document.head.append(stile);
    await Promise.all([pronto, import("../lib/leaflet.js")]);
  }
  return globalThis.L;
}

export function creaMappa({ scrivi, ripresa, apriCorsa, apriFermata, momento }) {
  let dati, corse, L, mappa, disegni, ricevuti, percorsi, preparazione;
  let filtro = null; // codice della linea, oppure null per tutte
  let scelto = false; // se la linea l'ha scelta chi usa l'app, non si cambia più da sola
  const mezzi = new Map(); // id della corsa → segnaposto

  const mostrata = (linea) => !filtro || filtro === linea;
  const inViaggio = (m) => corse.filter((c) => c.tipo === m.tipo && mostrata(c.linea))
    .map((corsa) => ({ corsa, ...statoBus(corsa.passaggi, m.minuti) })).filter((s) => s.da);

  async function prepara() {
    const [leaflet, elenco] = await Promise.all([caricaLeaflet(), caricaPercorsi()]);
    L = leaflet;
    ricevuti = elenco;
    $("mp-mappa").replaceChildren();
    mappa = L.map("mp-mappa", { zoomControl: false, minZoom: 10, maxZoom: 18, zoomSnap: 0 });
    L.control.zoom({ zoomInTitle: "Ingrandisci", zoomOutTitle: "Riduci" }).addTo(mappa);
    mappa.attributionControl.setPrefix(false);
    const sfondo = L.tileLayer(SFONDO, { maxZoom: 19, attribution: FONTE_SFONDO }).addTo(mappa);
    sfondo.on("tileerror", () => $("mp-senza-sfondo").classList.remove("hidden"));
    sfondo.on("tileload", () => $("mp-senza-sfondo").classList.add("hidden"));
    mappa.createPane("bus").style.zIndex = 660; // il bus sta sopra i nomi
    disegni = L.featureGroup().addTo(mappa);
    disegnaPercorsi();
    inquadra();
  }

  /** Percorsi e fermate delle sole linee mostrate, dai dati ricevuti. */
  function disegnaPercorsi() {
    percorsi = ricevuti.map(preparaPercorso);
    const visibili = percorsi.filter((p) => mostrata(p.linea));
    disegni.clearLayers();
    // La linea più corta va sopra, altrimenti le altre la coprono.
    const lungo = (codice) => Math.max(...visibili.filter((p) => p.linea === codice).map((p) => p.metri.at(-1)));
    for (const p of [...visibili].sort((a, b) => lungo(b.linea) - lungo(a.linea))) {
      L.polyline(p.punti, { color: aspetto(p.linea).colore, weight: 5, opacity: 0.8, interactive: false }).addTo(disegni);
    }
    const capolinea = capolineaDi(visibili);
    // I capolinea per ultimi, così restano sopra le altre fermate.
    for (const { nome, punto } of fermateDi(visibili).sort((a, b) => capolinea.has(a.nome) - capolinea.has(b.nome))) {
      const grande = capolinea.has(nome);
      L.circleMarker(punto, { radius: grande ? 11 : 4, color: "#18181B", weight: grande ? 5 : 2, fillColor: "#FFFFFF", fillOpacity: 1 })
        .bindTooltip(pulito(nomeCapolinea(nome)), grande
          ? { permanent: true, direction: "auto", offset: [14, 0], opacity: 1, className: "mp-nome" }
          : { direction: "top", offset: [0, -6] })
        .on("click", () => apriFermata(nome)).addTo(disegni);
    }
  }

  let inquadrata; // linea su cui è centrata la mappa: riaprendola si conserva lo spostamento fatto a mano
  function inquadra() {
    mappa.fitBounds(disegni.getBounds(), { padding: [22, 22], animate: false });
    inquadrata = filtro;
  }

  const togliMezzi = () => { for (const [id, mezzo] of mezzi) { mezzo.remove(); mezzi.delete(id); } };

  function disegnaMezzi(vivi) {
    if (!mappa) return;
    const visti = new Set();
    for (const s of vivi) {
      const percorso = percorsoDi(percorsi, s.corsa);
      if (!percorso) continue;
      visti.add(s.corsa.id);
      const punto = posizioneBus(percorso, s);
      let mezzo = mezzi.get(s.corsa.id);
      if (!mezzo) {
        const { linea, nome, id } = s.corsa;
        mezzo = L.marker(punto, {
          pane: "bus",
          title: `${nomeLinea(linea)} ${nome}, posizione stimata`, alt: `Bus ${nomeLinea(linea)} ${nome}`, zIndexOffset: 1000,
          icon: L.divIcon({ className: "mp-bus", iconSize: [48, 48], iconAnchor: [24, 24],
            html: `<span class="mp-bus-tondo" style="background:${aspetto(linea).colore}">🚌</span>` }),
        }).on("click", () => apriCorsa(id)).addTo(mappa);
        mezzi.set(id, mezzo);
      } else mezzo.setLatLng(punto);
    }
    for (const [id, mezzo] of mezzi) if (!visti.has(id)) { mezzo.remove(); mezzi.delete(id); }
    $("mp-senza-percorso").classList.toggle("hidden", visti.size === vivi.length);
  }

  function scheda({ codice }, vivi, m) {
    const oggi = corse.filter((c) => c.linea === codice && c.tipo === m.tipo);
    const prossima = oggi.filter((c) => c.inizio > m.minuti).sort((a, b) => a.inizio - b.inizio)[0];
    const daMostrare = prossima ?? corse.find((c) => c.linea === codice);
    const riparte = m.tipo === "scaduto" ? "" : ripresa(daMostrare.direzione, m);
    const attesa = m.tipo === "scaduto" ? "Orari non validi per oggi"
      : prossima ? `Prossimo alle ${prossima.orari[0]} da ${pulito(nomeBreve(prossima.passaggi[0].fermata))}`
      : riparte ? `Da ${pulito(nomeBreve(daMostrare.passaggi[0].fermata))} si riparte ${riparte}` : "Nessun'altra corsa oggi";
    return `<article class="mp-linea${vivi.length ? "" : " mp-riposo"}">
      <h3>${targa(codice)}${vivi.length ? "" : `<span>${attesa}</span>`}</h3>
      ${vivi.map((s) => `<button type="button" class="mp-corsa" data-azione="openTripTrackerModal" data-valore="${pulito(s.corsa.id)}">
        ${barraCorsa(s.corsa, m.minuti)}
        <span class="mp-prossima">Prossima: <strong>${pulito(nomeBreve(s.a.fermata))}</strong> tra circa ${s.attesa} min</span>
      </button>`).join("")}
    </article>`;
  }

  function disegna(m) {
    const vivi = inViaggio(m);
    scrivi("mp-filtri", [[null, "Tutte"], ...dati.linee.map((l) => [l.codice, conCodice(l.codice)])].map(([codice, nome]) =>
      `<button type="button" data-azione="filtraMappa" data-valore="${pulito(codice ?? "")}" class="${filtro === codice ? "attivo" : ""}" aria-pressed="${filtro === codice}">${nome}</button>`).join(""));
    scrivi("mp-stato", m.fermo ? `<strong>Oggi non passano autobus: ${pulito(m.fermo)}.</strong>`
      : m.tipo === "scaduto" ? "<strong>Questi orari non sono validi per oggi.</strong>"
      : vivi.length === 1 ? `<span class="w-2 h-2 rounded-full bg-live live-dot"></span><span>Il bus è tra <strong>${pulito(nomeBreve(vivi[0].da.fermata))}</strong> e <strong>${pulito(nomeBreve(vivi[0].a.fermata))}</strong> <small>(stima)</small></span>`
      : vivi.length ? `<span class="w-2 h-2 rounded-full bg-live live-dot"></span><strong>${vivi.length} bus in viaggio</strong> secondo gli orari`
      : "<strong>Adesso nessun bus è in viaggio.</strong>");
    scrivi("mp-linee", dati.linee.filter((l) => mostrata(l.codice))
      .map((l) => scheda(l, vivi.filter((s) => s.corsa.linea === l.codice), m)).join(""));
    // L'avanzamento si aggiorna a parte: così il movimento è continuo e i pulsanti non vengono ricreati.
    for (const s of vivi) avanza($("mp-linee"), s.corsa, m.minuti);
    disegnaMezzi(vivi);
  }

  function mostra(codice) {
    if (filtro === codice) return;
    filtro = codice;
    if (mappa) disegnaPercorsi();
  }

  return {
    /** Si apre sulla linea del prossimo bus: più vicina e senza le altre in mezzo. */
    proponi(codice) { if (!scelto) mostra(codice ?? null); },
    usa(periodo) {
      ({ dati, corse } = periodo);
      if (filtro && !dati.linee.some((l) => l.codice === filtro)) filtro = null;
      togliMezzi();
    },
    /** Rilegge i percorsi, se la mappa è già stata aperta, e ridisegna quello che è cambiato. */
    async ricarica(altroCambiato) {
      if (!mappa) return;
      const nuovi = await caricaPercorsi();
      if (!altroCambiato && JSON.stringify(nuovi) === JSON.stringify(ricevuti)) return;
      const prima = ricevuti;
      try {
        ricevuti = nuovi;
        disegnaPercorsi();
      } catch (errore) {
        ricevuti = prima;
        disegnaPercorsi();
        throw errore;
      }
      togliMezzi();
    },
    disegna,
    /** Da chiamare quando la scheda diventa visibile: la mappa ha bisogno delle sue misure. */
    async apri() {
      try {
        await (preparazione ??= prepara());
        mappa.invalidateSize();
        if (inquadrata !== filtro) inquadra();
        disegna(momento());
      } catch (errore) {
        console.warn(errore);
        preparazione = null; // si riprova alla prossima apertura
        if (!mappa) $("mp-mappa").textContent = "Non riesco a caricare la mappa. Le linee qui sotto funzionano lo stesso.";
      }
    },
    azioni: { filtraMappa(codice) { scelto = true; mostra(codice || null); if (mappa) inquadra(); disegna(momento()); } },
  };
}
