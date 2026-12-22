// Scheda "Mappa": i bus sulla mappa e le linee che si completano. Tutto è stimato dagli orari.
import { aspetto, nomeBreve, pulito, targa } from "./componenti.js";
import { statoBus } from "./corse.js";
import { caricaPercorsi } from "./dati.js";
import { fermateDi, percorsoDi, posizioneBus, preparaPercorso } from "./percorsi.js";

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
  const mezzi = new Map(); // id della corsa → segnaposto

  const mostrata = (linea) => !filtro || filtro === linea;
  const inViaggio = (m) => corse.filter((c) => c.tipo === m.tipo && mostrata(c.linea))
    .map((corsa) => ({ corsa, ...statoBus(corsa.passaggi, m.minuti) })).filter((s) => s.da);

  async function prepara() {
    const [leaflet, elenco] = await Promise.all([caricaLeaflet(), caricaPercorsi()]);
    L = leaflet;
    ricevuti = elenco;
    $("mp-mappa").replaceChildren();
    mappa = L.map("mp-mappa", { zoomControl: false, minZoom: 10, maxZoom: 18 });
    L.control.zoom({ zoomInTitle: "Ingrandisci", zoomOutTitle: "Riduci" }).addTo(mappa);
    mappa.attributionControl.setPrefix(false);
    const sfondo = L.tileLayer(SFONDO, { maxZoom: 19, attribution: FONTE_SFONDO }).addTo(mappa);
    sfondo.on("tileerror", () => $("mp-senza-sfondo").classList.remove("hidden"));
    sfondo.on("tileload", () => $("mp-senza-sfondo").classList.add("hidden"));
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
    for (const { nome, punto } of fermateDi(visibili)) {
      L.circleMarker(punto, { radius: 6, color: "#18181B", weight: 2, fillColor: "#FFFFFF", fillOpacity: 1 })
        .bindTooltip(pulito(nomeBreve(nome)), { direction: "top", offset: [0, -6] })
        .on("click", () => apriFermata(nome)).addTo(disegni);
    }
  }

  const inquadra = () => mappa.fitBounds(disegni.getBounds(), { padding: [16, 16], animate: false });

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
          title: `${linea} ${nome}, posizione stimata`, alt: `Bus ${linea} ${nome}`, zIndexOffset: 1000,
          icon: L.divIcon({ className: "mp-bus", iconSize: [44, 44], iconAnchor: [22, 22],
            html: `<span class="mp-bus-tondo" style="background:${aspetto(linea).colore}">🚌</span><span class="mp-bus-nome" style="background:${aspetto(linea).colore}">${pulito(linea)}</span>` }),
        }).on("click", () => apriCorsa(id)).addTo(mappa);
        mezzi.set(id, mezzo);
      } else mezzo.setLatLng(punto);
    }
    for (const [id, mezzo] of mezzi) if (!visti.has(id)) { mezzo.remove(); mezzi.delete(id); }
    $("mp-senza-percorso").classList.toggle("hidden", visti.size === vivi.length);
  }

  /** Linea orizzontale con le fermate; il riempimento e il bus seguono la variabile --p. */
  const tratta = (corsa, stato) => {
    const inizio = corsa.passaggi[0].min, durata = corsa.passaggi.at(-1).min - inizio;
    return `<span class="mp-tratta${stato ? "" : " mp-ferma"}" style="--c:${aspetto(corsa.linea).colore}">
      <span class="mp-fatta"></span>
      ${corsa.passaggi.map((p) => `<span class="mp-fermata${stato && p.min <= stato.da.min ? " mp-superata" : ""}" style="left:${(((p.min - inizio) / durata) * 100).toFixed(2)}%"></span>`).join("")}
      ${stato ? '<span class="mp-mezzo" aria-hidden="true">🚌</span>' : ""}</span>`;
  };
  const capolinea = (corsa) => `<span class="mp-capolinea"><span>${pulito(nomeBreve(corsa.passaggi[0].fermata))} <strong class="tabular">${corsa.orari[0]}</strong></span><span><strong class="tabular">${corsa.passaggi.at(-1).ora}</strong> ${pulito(nomeBreve(corsa.passaggi.at(-1).fermata))}</span></span>`;

  function scheda({ codice, nome }, vivi, m) {
    const oggi = corse.filter((c) => c.linea === codice && c.tipo === m.tipo);
    const prossima = oggi.filter((c) => c.inizio > m.minuti).sort((a, b) => a.inizio - b.inizio)[0];
    const daMostrare = prossima ?? corse.find((c) => c.linea === codice);
    const riparte = m.tipo === "scaduto" ? "" : ripresa(daMostrare.direzione, m);
    const attesa = m.tipo === "scaduto" ? "Orari non validi per oggi"
      : prossima ? `Prossima partenza alle ${prossima.orari[0]} da ${pulito(nomeBreve(prossima.passaggi[0].fermata))}`
      : riparte ? `Da ${pulito(nomeBreve(daMostrare.passaggi[0].fermata))} si riparte ${riparte}` : "Nessun'altra corsa oggi";
    return `<article class="mp-linea">
      <h3>${targa(codice)}<span>${pulito(nome)}</span><small>${vivi.length ? `${vivi.length} in viaggio` : "Nessun bus in viaggio"}</small></h3>
      ${vivi.map((s) => `<button type="button" class="mp-corsa" data-azione="openTripTrackerModal" data-valore="${pulito(s.corsa.id)}" data-corsa="${pulito(s.corsa.id)}">
        ${tratta(s.corsa, s)}${capolinea(s.corsa)}
        <span class="mp-prossima">Prossima fermata: <strong>${pulito(nomeBreve(s.a.fermata))}</strong>, tra circa ${s.attesa} min</span>
      </button>`).join("")}
      ${vivi.length ? "" : `<div class="mp-corsa">${prossima ? tratta(prossima) + capolinea(prossima) : ""}<span class="mp-prossima">${attesa}</span></div>`}
    </article>`;
  }

  function disegna(m) {
    const vivi = inViaggio(m);
    scrivi("mp-filtri", [[null, "Tutte"], ...dati.linee.map((l) => [l.codice, l.codice])].map(([codice, nome]) =>
      `<button type="button" data-azione="filtraMappa" data-valore="${pulito(codice ?? "")}" class="${filtro === codice ? "attivo" : ""}" aria-pressed="${filtro === codice}">${pulito(nome)}</button>`).join(""));
    scrivi("mp-stato", m.fermo ? `<strong>Oggi non passano autobus: ${pulito(m.fermo)}.</strong>`
      : m.tipo === "scaduto" ? "<strong>Questi orari non sono validi per oggi.</strong>"
      : vivi.length ? `<span class="w-2 h-2 rounded-full bg-live live-dot"></span><strong>${vivi.length} bus in viaggio</strong> secondo gli orari`
      : "<strong>Adesso nessun bus è in viaggio.</strong>");
    scrivi("mp-linee", dati.linee.filter((l) => mostrata(l.codice))
      .map((l) => scheda(l, vivi.filter((s) => s.corsa.linea === l.codice), m)).join(""));
    // L'avanzamento si aggiorna a parte: così il movimento è continuo e i pulsanti non vengono ricreati.
    for (const s of vivi) {
      const { passaggi, id } = s.corsa;
      const parte = ((m.minuti - passaggi[0].min) / (passaggi.at(-1).min - passaggi[0].min)) * 100;
      document.querySelector(`[data-corsa="${CSS.escape(id)}"]`)?.style.setProperty("--p", parte.toFixed(3));
    }
    disegnaMezzi(vivi);
  }

  return {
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
        disegna(momento());
      } catch (errore) {
        console.warn(errore);
        preparazione = null; // si riprova alla prossima apertura
        if (!mappa) $("mp-mappa").textContent = "Non riesco a caricare la mappa. Le linee qui sotto funzionano lo stesso.";
      }
    },
    azioni: { filtraMappa(codice) { filtro = codice || null; if (mappa) { disegnaPercorsi(); inquadra(); } disegna(momento()); } },
  };
}
