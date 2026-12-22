import { adessoARoma, aggiungiGiorni, formattaData, inVigore, motivoFermo, scegliPeriodo, tipoGiorno } from "./calendario.js";
import { passaggi, prossimaCorsa, prossimoPassaggio, statoBus } from "./corse.js";
import {
  aspetto, attesa, barra, inEvidenza, inTesto, linkTreni, nomeBreve, nomeCapolinea, nomeEsteso, pulito, targa, tratta, treni, usaInfo,
} from "./componenti.js";
import { caricaDati, novita } from "./dati.js";
import { creaMappa } from "./mappa.js";
import { creaMobile } from "./mobile.js";
import { creaNavigazione } from "./navigazione.js";
import { creaSimulatore } from "./simulatore.js";

const $ = (id) => document.getElementById(id);
const GESTORE = "https://www.tmobility.biz/servizi/trasporto-pubblico-locale/";
const SCHEDE = ["adesso", "mappa", "linee", "biglietti", "info"];
const VERSI = ["andata", "ritorno"];
const CONTROLLO = 5 * 60000; // ogni quanto cercare dati nuovi, con l'app aperta
const TIPI = { feriale: "Feriale", sabato: "Sabato", festivo: "Festivo" };

// `inUso` sono i dati ricevuti; `orari` è il file intero; `dati`, `corse` e `fermate` sono del periodo in vigore,
// `successivo` di quello che lo sostituirà, se è già stato caricato.
let inUso, ultimoControllo = 0, orari, dati, avvisi, corse, fermate, successivo, sim, mobile, mappa, salvati = false;
const stato = {
  scheda: "adesso", linea: null, verso: "andata", evidenziata: null,
  lineaTab: null, versoTab: "andata", tipoTab: "feriale", modale: null, ultimaData: null, inAlto: false,
};

/* ==== Dati derivati da orari.json ==== */

function preparaPeriodo(periodo) {
  const corse = [];
  const linee = new Map();
  for (const l of periodo.linee) {
    for (const verso of VERSI) {
      const andata = aspetto(l.codice).andata ?? l.direzioni[0].id;
      const d = l.direzioni.find((x) => (x.id === andata) === (verso === "andata"));
      for (const [tipo, elenco] of Object.entries(d.corse)) {
        elenco.forEach((c, i) => {
          const p = passaggi(d, c);
          corse.push({
            id: `${periodo.valido_dal}-${l.codice}-${verso}-${tipo}-${i}`, linea: l.codice, verso, tipo, direzione: d, orari: c,
            nome: `${nomeCapolinea(d.da)} → ${nomeCapolinea(d.a)}`, passaggi: p, inizio: p[0].min, fine: p.at(-1).min,
          });
        });
      }
      for (const f of d.fermate) linee.set(f, (linee.get(f) ?? new Set()).add(l.codice));
    }
  }
  const posto = (f) => (inEvidenza().indexOf(f) + 1 || 99);
  const fermate = [...linee].map(([nome, l]) => ({ nome, linee: [...l] }))
    .sort((a, b) => posto(a.nome) - posto(b.nome) || a.nome.localeCompare(b.nome, "it"));
  return { dati: periodo, corse, fermate };
}

/** Passa agli orari validi oggi; dopo la prima volta serve allo scatto di mezzanotte. */
function usaPeriodo({ attivo, successivo: dopo }) {
  ({ dati, corse, fermate } = preparaPeriodo(attivo));
  successivo = dopo && preparaPeriodo(dopo);
  for (const k of ["linea", "lineaTab"]) if (!dati.linee.some((l) => l.codice === stato[k])) stato[k] = dati.linee[0].codice;
  mobile.usa({ dati, corse, fermate, successivo });
  mappa.usa({ dati, corse });
  disegnaFisse();
}

const trovaCorsa = (id) => corse.find((c) => c.id === id) ?? successivo?.corse.find((c) => c.id === id);

/** Momento mostrato, reale o simulato. `tipo` è "scaduto" fuori dal periodo di validità. */
function momento() {
  if (sim?.attivo) return { minuti: sim.minuti, tipo: sim.tipo, data: null, fermo: sim.tipo === "festivo" ? "è un giorno festivo" : null };
  const ora = adessoARoma();
  if (!inVigore(dati, ora.data)) return { ...ora, tipo: "scaduto", fermo: null };
  return { ...ora, tipo: tipoGiorno(ora.data, dati.eccezioni), fermo: motivoFermo(ora.data, dati.eccezioni) };
}

const corseDi = (linea, verso, tipo) => corse.filter((c) => c.linea === linea && c.verso === verso && c.tipo === tipo);
const corseOggi = (m) => corse.filter((c) => c.tipo === m.tipo);
const inViaggio = (elenco, m) => elenco.map((corsa) => ({ corsa, ...statoBus(corsa.passaggi, m.minuti) })).filter((s) => s.da);
const future = (elenco, m) => elenco.filter((c) => c.inizio >= Math.floor(m.minuti)).sort((a, b) => a.inizio - b.inizio);

/** Testo della prima partenza nei giorni successivi, es. "domani alle …". */
function ripresa(direzione, m) {
  if (!m.data) return "";
  let p = prossimaCorsa(dati, direzione, m);
  if (!p && successivo && m.tipo !== "scaduto") {
    const stessa = corse.find((c) => c.direzione === direzione);
    const nuova = successivo.corse.find((c) => c.linea === stessa.linea && c.verso === stessa.verso);
    if (nuova) p = prossimaCorsa(successivo.dati, nuova.direzione, { data: successivo.dati.valido_dal, minuti: 0 });
  }
  if (!p) return "";
  const giorno = p.data === m.data ? "oggi" : p.data === aggiungiGiorni(m.data, 1) ? "domani"
    : formattaData(p.data, { weekday: "long", day: "numeric", month: "long" });
  return `${giorno} alle ${p.corsa[0]}`;
}

/** Aggiorna solo se cambia, per non perdere clic e fuoco durante gli aggiornamenti periodici. */
function scrivi(id, html) {
  const el = $(id);
  if (el._html === html) return;
  el._html = html;
  el.innerHTML = html;
}

/* ==== Selettori comuni ad Adesso e Linee ==== */

function disegnaLinee(id, scelta, azione, m) {
  const vive = new Set(inViaggio(corseOggi(m), m).map((s) => s.corsa.linea));
  scrivi(id, dati.linee.map((l) => {
    const a = aspetto(l.codice);
    const c = corseDi(l.codice, "andata", "feriale")[0];
    const bordo = l.codice === scelta ? "border-2 border-active bg-surface shadow-sm" : "border border-hairline bg-surface/85 hover:border-zinc-400";
    return `<button type="button" data-azione="${azione}" data-valore="${pulito(l.codice)}" aria-pressed="${l.codice === scelta}" class="rounded-xl p-3 text-left transition flex flex-col justify-between gap-1.5 ${bordo}">
      <div class="flex items-center justify-between gap-1.5 w-full">
        <div class="flex items-center gap-1.5 min-w-0">${targa(l.codice)}<span class="text-xs font-bold text-ink truncate">${pulito(l.nome)}</span></div>
        <div class="flex items-center gap-1 shrink-0">${vive.has(l.codice)
          ? '<span class="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700"><span class="w-2 h-2 rounded-full bg-live live-dot"></span>Attiva</span>'
          : `<span class="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-canvas border border-hairline text-muted">${a.etichetta}</span>`}</div>
      </div>
      <div class="space-y-0.5">
        <p class="text-[11px] font-semibold text-ink leading-snug"><span class="text-muted font-medium">Capolinea:</span> ${pulito(c.nome.replace("→", "↔"))}</p>
        <p class="text-[11px] text-muted leading-snug">${pulito(a.zone)}</p>
      </div>
    </button>`;
  }).join(""));
}

function segna(bottone, attivo) {
  bottone.classList.toggle("bg-active", attivo);
  bottone.classList.toggle("text-white", attivo);
  bottone.classList.toggle("text-muted", !attivo);
  bottone.classList.toggle("hover:text-ink", !attivo);
  bottone.setAttribute("aria-pressed", attivo);
}

function disegnaVersi(prefisso, linea, scelto) {
  for (const verso of VERSI) {
    const b = $(`${prefisso}-dir-${verso}`);
    b.textContent = `${verso === "andata" ? "Andata" : "Ritorno"} · ${corseDi(linea, verso, "feriale")[0].nome}`;
    segna(b, verso === scelto);
  }
}

/* ==== Adesso ==== */

function disegnaTratta(m) {
  disegnaLinee("metro-line-selector", stato.linea, "selectMetroLine", m);
  disegnaVersi("metro", stato.linea, stato.verso);
  const { colore } = aspetto(stato.linea);
  const oggi = corseDi(stato.linea, stato.verso, m.tipo);
  const vivi = inViaggio(oggi, m);
  const vivo = vivi[0];
  const prossima = vivo ? null : future(oggi, m)[0];
  const riferimento = vivo?.corsa ?? prossima ?? oggi[0] ?? corseDi(stato.linea, stato.verso, "feriale")[0];

  scrivi("metro-route-summary", `<strong class="text-ink">Percorso:</strong> ${riferimento.passaggi.map((p) => pulito(nomeBreve(p.fermata))).join(" → ")}`);

  const successive = future(oggi, m).filter((c) => c !== prossima);
  const riparte = ripresa(riferimento.direzione, m);
  let punto = "bg-zinc-300", testo;
  if (m.tipo === "scaduto") {
    punto = "bg-red-500";
    testo = "Orario non più valido: verifica sul sito del gestore";
  } else if (m.tipo === "festivo") {
    punto = "bg-amber-500";
    testo = `Oggi non passano autobus: ${m.fermo}${riparte ? ` · Si riparte ${riparte}` : ""}`;
  } else if (vivo) {
    punto = "bg-live live-dot";
    testo = `Stima in transito: ${nomeBreve(vivo.da.fermata)} → ${nomeBreve(vivo.a.fermata)} (~${vivo.attesa} min)`
      + (vivi.length > 1 ? ` · ${vivi.length} bus in viaggio` : "")
      + (successive[0] ? ` · Prossima partenza alle ${successive[0].orari[0]}` : " · Ultima partenza di oggi");
  } else if (prossima) {
    punto = "bg-zinc-400";
    testo = `Nessun bus stimato ora · Prossima partenza indicativa alle ${prossima.orari[0]} (${attesa(prossima.inizio - m.minuti)})`;
  } else {
    testo = `Corse di oggi terminate${riparte ? ` · Prossima partenza ${riparte}` : ""}`;
  }
  $("metro-status-dot").className = `w-2.5 h-2.5 rounded-full shrink-0 ${punto}`;
  $("metro-status-summary").textContent = testo;
  $("metro-overall-progress-wrap").classList.toggle("hidden", !vivo);
  if (vivo) {
    $("metro-overall-progress-label").textContent = `${vivo.percTotale}%`;
    $("metro-overall-progress-bar").style.cssText = `width:${vivo.percTotale}%; background:${colore};`;
  }

  scrivi("metro-track-container", tratta({
    passaggi: riferimento.passaggi, vivi, colore,
    scheda(p, { prima, ultima, superata, successiva }) {
      const nota = superata ? "Superata (stima)"
        : vivo ? `Prevista ${attesa(p.min - m.minuti)}`
        : prossima && prima ? `Partenza indicativa ${attesa(p.min - m.minuti)}`
        : prima ? "Capolinea di partenza" : ultima ? "Capolinea di arrivo" : "Fermata intermedia";
      const cornice = stato.evidenziata === p.fermata ? "border-ink bg-zinc-50 ring-1 ring-ink"
        : successiva ? "border-zinc-300 bg-canvas" : "border-hairline bg-surface hover:border-zinc-300";
      return `<div data-azione="openStopModal" data-valore="${pulito(p.fermata)}" class="rounded-xl border px-3.5 py-2.5 cursor-pointer transition ${cornice}">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <p class="text-xs sm:text-sm ${prima || ultima || successiva ? "font-bold" : "font-semibold"} text-ink truncate">${pulito(nomeBreve(p.fermata))}</p>
            <p class="text-[11px] ${successiva ? "font-semibold text-emerald-700" : "text-muted"} mt-0.5">${nota}</p>
          </div>
          <span class="text-xs sm:text-sm font-bold tabular shrink-0 ${superata ? "text-muted" : "text-ink"}">${p.ora}</span>
        </div>
        ${treni(p.fermata) ? linkTreni(p.fermata) : ""}
      </div>`;
    },
  }));
}

function disegnaGiorno(m) {
  const el = $("day-context-banner");
  const eccezione = dati.eccezioni.find((e) => e.data === m.data);
  const base = "rounded-xl border p-3.5 text-xs leading-relaxed";
  if (m.tipo === "festivo") {
    el.className = `${base} border-amber-300 bg-amber-50 text-amber-950`;
    el.innerHTML = `<strong>Oggi non passano autobus: ${pulito(m.fermo)}.</strong> Le linee ${dati.linee.map((l) => pulito(l.codice)).join(", ")} non sono attive la domenica e nei festivi.`;
  } else if (eccezione) {
    el.className = `${base} border-amber-300 bg-amber-50 text-amber-950`;
    el.innerHTML = `<strong>Oggi vale l'orario del ${pulito(eccezione.tipo)}</strong> (${pulito(eccezione.motivo)}). Le corse mostrate ne tengono già conto.`;
  } else if (m.tipo === "sabato") {
    el.className = `${base} border-hairline bg-surface text-muted`;
    el.innerHTML = '<strong class="text-ink">Orario del sabato:</strong> alcune corse sono diverse da quelle feriali.';
  } else el.className = "hidden";
}

function disegnaBus(m) {
  const oggi = corseOggi(m);
  const vivi = inViaggio(oggi, m);
  $("active-bus-count").textContent = `${vivi.length} ${vivi.length === 1 ? "previsto" : "previsti"}`;
  const riquadro = (html) => `<div class="bg-surface border border-hairline rounded-xl p-4 text-xs text-muted">${html}</div>`;
  if (m.tipo === "scaduto") return scrivi("active-buses-container", riquadro("Gli orari salvati non sono validi per oggi."));
  if (m.tipo === "festivo") return scrivi("active-buses-container", riquadro('Oggi non passano autobus. Puoi vedere gli orari nella scheda <strong class="text-ink">Linee</strong>.'));
  if (vivi.length === 0) {
    const c = future(oggi, m)[0];
    if (!c) return scrivi("active-buses-container", riquadro("Corse programmate terminate per oggi."));
    return scrivi("active-buses-container", `<div class="bg-surface border border-hairline rounded-xl p-4 space-y-2.5">
      <p class="text-xs text-muted">Nessun bus previsto in corsa in questo momento.</p>
      <div class="flex items-center justify-between gap-2 pt-2.5 border-t border-hairline">
        <div class="flex items-center gap-2 min-w-0">${targa(c.linea)}
          <div class="min-w-0">
            <p class="text-xs font-bold text-ink truncate">Prossima: ${pulito(c.nome)}</p>
            <p class="text-[11px] text-muted tabular">Partenza indicativa ${c.orari[0]} da ${pulito(nomeBreve(c.passaggi[0].fermata))}</p>
          </div>
        </div>
        <span class="text-xs font-bold tabular text-ink bg-canvas border border-hairline px-2 py-1 rounded-md shrink-0">${attesa(c.inizio - m.minuti)}</span>
      </div>
    </div>`);
  }
  scrivi("active-buses-container", vivi.map((s) => `<div class="bg-surface border border-hairline rounded-xl p-3.5 space-y-2.5">
    <div class="flex items-start justify-between gap-2">
      <div class="flex items-center gap-2 min-w-0">${targa(s.corsa.linea)}
        <div class="min-w-0">
          <p class="text-xs font-bold text-ink truncate">${pulito(s.corsa.nome)}</p>
          <p class="text-[11px] text-muted truncate">Prossima (stima): <strong class="text-ink">${pulito(nomeBreve(s.a.fermata))}</strong> (${s.a.ora})</p>
        </div>
      </div>
      <span class="text-xs font-bold tabular text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded shrink-0">~${s.attesa} min</span>
    </div>
    <div class="w-full h-1.5 bg-canvas rounded-full overflow-hidden border border-hairline/60">${barra(s.percTotale, aspetto(s.corsa.linea).colore)}</div>
    <div class="flex items-center justify-between gap-2 pt-0.5">
      <button type="button" data-azione="openTripTrackerModal" data-valore="${s.corsa.id}" class="text-xs font-semibold text-ink hover:underline">Dettaglio corsa</button>
      <button type="button" data-azione="focusTripInMetro" data-valore="${s.corsa.id}" class="text-xs font-semibold text-ink bg-canvas hover:bg-zinc-200/70 border border-hairline px-2.5 py-1 rounded-md transition">Mostra sulla tratta</button>
    </div>
  </div>`).join(""));
}

function disegnaFermate(m) {
  $("stops-count-label").textContent = `${fermate.length} fermate`;
  const oggi = corseOggi(m);
  scrivi("stops-list-container", fermate.map((f) => {
    const partenze = oggi.map((c) => ({ c, p: prossimoPassaggio(c.passaggi, f.nome, m.minuti) }))
      .filter(({ p }) => p).sort((a, b) => a.p.min - b.p.min).slice(0, 3);
    const elenco = partenze.map(({ c, p }) => `<div class="py-1.5 flex items-center justify-between gap-2 text-xs">
        <div class="flex items-center gap-2 min-w-0">
          <span class="w-2 h-2 rounded-full shrink-0" style="background:${aspetto(c.linea).colore}"></span>
          <span class="font-bold tabular text-ink">${p.ora}</span>
          <span class="text-muted truncate">${pulito(c.nome)}</span>
        </div>
        <span class="font-semibold tabular shrink-0 ${p.min - m.minuti <= 15 ? "text-emerald-700" : "text-ink"}">${attesa(p.min - m.minuti)}</span>
      </div>`).join("");
    const vuoto = m.tipo === "festivo" ? `Oggi non passano autobus: ${pulito(m.fermo)}.`
      : m.tipo === "scaduto" ? "Orario non più valido." : "Nessun'altra partenza indicativa oggi.";
    return `<div data-azione="openStopModal" data-valore="${pulito(f.nome)}" class="bg-surface border border-hairline hover:border-zinc-400 rounded-xl p-3.5 cursor-pointer transition space-y-1.5">
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <h3 class="text-sm font-bold text-ink truncate">${pulito(nomeBreve(f.nome))}</h3>
          <p class="text-[11px] text-muted truncate">${pulito(nomeEsteso(f.nome))}</p>
        </div>
        <div class="flex items-center gap-1 shrink-0">${f.linee.map((l) => targa(l, true)).join("")}</div>
      </div>
      ${elenco ? `<div class="divide-y divide-hairline/70 pt-1">${elenco}</div>` : `<p class="text-[11px] text-muted pt-1">${vuoto}</p>`}
    </div>`;
  }).join(""));
}

/* ==== Finestre di dettaglio ==== */

let ritorno = null; // elemento da cui si è aperta la finestra

function apriModale(intestazione, corpo) {
  const chiusa = $("detail-modal").classList.contains("hidden");
  scrivi("modal-header", intestazione);
  scrivi("modal-body", corpo);
  if (!chiusa) return;
  ritorno = document.activeElement;
  $("detail-modal").classList.remove("hidden");
  document.body.classList.add("modale-aperta");
  $("modal-body").scrollTop = 0;
  $("detail-modal").querySelector("[data-azione=closeModal]").focus();
}

function nascondiModale() {
  if ($("detail-modal").classList.contains("hidden")) return;
  $("detail-modal").classList.add("hidden");
  document.body.classList.remove("modale-aperta");
  if (ritorno?.isConnected) ritorno.focus({ preventScroll: true });
}

function mostraFermata(nome) {
  const m = momento();
  // Nei festivi si consultano gli orari feriali, senza attenuare quelli "passati".
  const tipo = m.tipo in TIPI && m.tipo !== "festivo" ? m.tipo : "feriale";
  const passa = corse.filter((c) => c.tipo === tipo).flatMap((c) => c.passaggi
    .flatMap((p, i) => (p.fermata === nome ? [{ c, p, arrivo: i === c.passaggi.length - 1 }] : [])))
    .sort((a, b) => a.p.min - b.p.min);
  apriModale(`<h3 class="text-sm font-bold text-ink truncate">${pulito(nomeBreve(nome))}</h3>
    <p class="text-[11px] text-muted truncate">${pulito(nomeEsteso(nome))} · Orari indicativi</p>`,
  `<button type="button" data-azione="focusStopInMetro" data-valore="${pulito(nome)}" class="solo-desktop w-full py-2 px-3 rounded-lg bg-active text-white text-xs font-semibold hover:bg-zinc-800 transition">Vedi sulla tratta</button>
    ${treni(nome) ? `<div class="rounded-xl border border-hairline bg-canvas px-3 py-2">${linkTreni(nome, "")}</div>` : ""}
    ${m.fermo ? `<div class="rounded-xl border border-amber-300 bg-amber-50 text-amber-950 p-3 text-xs"><strong>Oggi non passano autobus: ${pulito(m.fermo)}.</strong> Qui sotto gli orari degli altri giorni.</div>` : ""}
    <div>
      <p class="text-[11px] font-bold uppercase tracking-wider text-muted mb-1">Tutti i passaggi, orario ${tipo} (${passa.length})</p>
      <div>${passa.map(({ c, p, arrivo }) => `<div class="flex items-center justify-between py-2 border-b border-hairline/70 last:border-0 text-xs ${m.fermo || (m.tipo === tipo && p.min < Math.floor(m.minuti)) ? "opacity-45" : ""}">
        <div class="flex items-center gap-2.5 min-w-0"><span class="font-bold tabular text-ink w-11 shrink-0">${p.ora}</span>${targa(c.linea, true)}<span class="text-muted truncate">${pulito(c.nome)}${arrivo ? " (Arrivo)" : ""}</span></div>
      </div>`).join("")}</div>
    </div>`);
}

/**
 * `sali` e `scendi` sono le righe della corsa scelte nel tragitto su telefono;
 * `data` è il giorno della corsa se non è oggi, e allora non c'è un bus da stimare.
 */
function mostraCorsa({ id, sali, scendi, data }) {
  const m = momento();
  const corsa = trovaCorsa(id);
  if (!corsa) return;
  const vivi = !data && corsa.tipo === m.tipo ? inViaggio([corsa], m) : [];
  const s = vivi[0];
  const { colore } = aspetto(corsa.linea);
  const fascia = s
    ? `<div class="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-950 space-y-1.5">
        <p class="font-bold flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-live live-dot shrink-0"></span>Stima: ${pulito(nomeBreve(s.da.fermata))} → ${pulito(nomeBreve(s.a.fermata))}</p>
        <p class="text-[11px] text-emerald-800 tabular">${Math.round(s.percTratto)}% del tratto · Arrivo previsto tra ~${s.attesa} min (${s.a.ora})</p>
        <div class="w-full h-1.5 bg-emerald-200/70 rounded-full overflow-hidden">${barra(s.percTotale, colore)}</div>
      </div>`
    : `<div class="rounded-xl bg-canvas border border-hairline p-3 text-xs text-muted">${data ? `Corsa di <strong class="text-ink">${formattaData(data, { weekday: "long", day: "numeric", month: "long" })}</strong>.`
      : corsa.tipo === m.tipo && corsa.inizio > m.minuti
      ? `Non ancora partito: parte alle <strong class="text-ink">${corsa.orari[0]}</strong> da ${pulito(nomeBreve(corsa.passaggi[0].fermata))}.`
      : corsa.tipo === m.tipo ? "Per oggi questa corsa è già terminata."
      : m.fermo ? `<strong class="text-ink">Oggi questa corsa non passa:</strong> ${pulito(m.fermo)}.`
      : m.tipo === "scaduto" ? "Questi orari non sono validi per oggi."
      : `<strong class="text-ink">Oggi questa corsa non è prevista:</strong> vale l'orario ${m.tipo === "sabato" ? "del sabato" : "dal lunedì al venerdì"}.`}</div>`;
  apriModale(`<div class="flex items-center gap-2">${targa(corsa.linea)}<h3 class="text-sm font-bold text-ink truncate">${pulito(corsa.nome)}</h3></div>
    <p class="text-[11px] text-muted mt-0.5">Avanzamento stimato su orario programmato (non GPS)</p>`,
  `${fascia}<div class="pt-1">${tratta({
    passaggi: corsa.passaggi, vivi, colore, modale: true,
    scheda: (p, { superata, successiva }) => `<div class="flex items-center justify-between gap-2 py-1 min-w-0">
      <span class="text-xs ${superata ? "text-muted" : successiva ? "font-bold text-ink" : "font-medium text-ink"} truncate">${p.riga === sali || p.riga === scendi ? `<strong class="text-ink">${pulito(nomeBreve(p.fermata))}</strong>` : pulito(nomeBreve(p.fermata))}</span>
      <div class="flex items-center gap-2 shrink-0 tabular text-xs">
        <span class="text-[11px] text-muted">${p.riga === sali ? "<strong class=\"text-ink\">Sali</strong> " : p.riga === scendi ? "<strong class=\"text-ink\">Scendi</strong> " : ""}${superata ? "Superata" : s ? attesa(p.min - m.minuti) : ""}</span>
        <span class="font-bold text-ink w-11 text-right">${p.ora}</span>
      </div>
    </div>`,
  })}</div>`);
}

/* ==== Linee ==== */

function disegnaTabella(m) {
  disegnaLinee("sched-line-selector", stato.lineaTab, "selectScheduleLine", m);
  disegnaVersi("sched", stato.lineaTab, stato.versoTab);
  for (const t of ["feriale", "sabato"]) segna($(`sched-tipo-${t}`), t === stato.tipoTab);

  const elenco = corseDi(stato.lineaTab, stato.versoTab, stato.tipoTab);
  const righe = elenco[0].direzione.fermate;
  const eOggi = m.tipo === stato.tipoTab;
  const vive = new Set(eOggi ? inViaggio(elenco, m).map((s) => s.corsa) : []);
  const prossima = eOggi ? future(elenco, m).find((c) => !vive.has(c)) : null;
  const numero = (c) => elenco.indexOf(c) + 1;

  scrivi("sched-route-summary", `<strong class="text-ink">Fermate in ordine:</strong> ${righe.map((f) => pulito(nomeBreve(f))).join(" → ")}`);
  $("sched-table-subtitle").textContent = `${stato.lineaTab} · ${elenco[0].nome} · ${TIPI[stato.tipoTab]} (${elenco.length} ${elenco.length === 1 ? "corsa" : "corse"})`;

  const [aspetto, testo] = m.tipo === "scaduto" ? ["border-red-200 bg-red-50 text-red-900", "Orario non più valido"]
    : m.tipo === "festivo" ? ["border-amber-300 bg-amber-50 text-amber-950", `Oggi non passano autobus: ${m.fermo}`]
    : !eOggi ? ["border-hairline bg-surface text-muted", `Oggi vale l'orario ${m.tipo === "sabato" ? "del sabato" : "feriale"}`]
    : vive.size ? ["border-emerald-200 bg-emerald-50 text-emerald-800", `${[...vive].map((c) => `Corsa ${numero(c)}`).join(" e ")} in transito ora (stima)`]
    : prossima ? ["border-hairline bg-surface text-ink", `Prossima: Corsa ${numero(prossima)} alle ${prossima.orari[0]} (${attesa(prossima.inizio - m.minuti)})`]
    : ["border-hairline bg-surface text-muted", "Corse di oggi terminate"];
  $("sched-next-pill").className = `text-[11px] font-semibold px-2.5 py-1 rounded-md border tabular ${aspetto}`;
  $("sched-next-pill").textContent = testo;
  mobile.disegnaOrari(stato, elenco, m);

  const passata = (c) => eOggi && !vive.has(c) && c.inizio < m.minuti;
  scrivi("sched-thead", `<tr class="bg-canvas text-muted border-b border-hairline"><th scope="col" class="sticky-col bg-canvas py-2.5 px-3 text-left font-bold text-ink border-r border-hairline min-w-[160px]">Fermata</th>${elenco.map((c) => {
    const [classe, nota] = vive.has(c) ? ["bg-emerald-600 text-white", "In corso"] : c === prossima ? ["bg-active text-white", "Prossima"] : [passata(c) ? "text-zinc-400" : "", ""];
    return `<th scope="col" class="py-2.5 px-3 text-center font-bold whitespace-nowrap ${classe}">${nota ? `<span class="block text-[9px] font-extrabold tracking-wider uppercase opacity-95">${nota}</span>` : ""}Corsa ${numero(c)}</th>`;
  }).join("")}</tr>`);
  scrivi("sched-tbody", righe.map((f, i) => {
    const dispari = i % 2 === 1;
    const capolinea = i === 0 || i === righe.length - 1;
    return `<tr class="${dispari ? "bg-canvas/40" : "bg-surface"}"><th scope="row" class="sticky-col ${dispari ? "bg-[#FAF9F7]" : "bg-surface"} py-2.5 px-3 border-r border-hairline text-left ${capolinea ? "font-bold text-ink" : "font-medium text-muted"}">${pulito(nomeBreve(f))}</th>${elenco.map((c) => {
      const classe = vive.has(c) ? "bg-emerald-50 font-bold text-emerald-950" : c === prossima ? "bg-zinc-100 font-bold text-ink" : passata(c) ? "text-zinc-400" : "";
      return `<td class="py-2.5 px-3 text-center whitespace-nowrap ${classe}">${c.orari[i] ?? "–"}</td>`;
    }).join("")}</tr>`;
  }).join(""));
}

/** Porta in vista la colonna in corso o la prossima. */
function scorriTabella() {
  const colonna = $("sched-thead").querySelector(".bg-emerald-600, .bg-active");
  const riquadro = $("sched-thead").closest(".overflow-x-auto");
  riquadro.scrollLeft = colonna ? colonna.offsetLeft - riquadro.querySelector("th").offsetWidth - 12 : 0;
}

/* ==== Info e parti fisse ==== */

const breve = (d) => formattaData(d, { day: "2-digit", month: "2-digit", year: "numeric" });

function disegnaFisse() {
  const periodo = `In vigore dal ${breve(dati.valido_dal)} al ${breve(dati.valido_al)}`;
  const verifica = `Orari verificati il ${breve(dati.verificato_il)}`;
  const nota = `<strong class="text-ink">${verifica}.</strong>${salvati ? " Copia salvata: non è stato possibile controllare gli aggiornamenti." : ""}`;
  for (const el of document.querySelectorAll("[data-verifica]")) el.innerHTML = nota;
  $("sched-period-subtitle").textContent = `${verifica} · ${periodo}.`;
  $("data-updated-badge").textContent = verifica;
  $("data-source-note").textContent = `${periodo}. Fonte: PDF di T-Mobility S.r.l., calendario del portale ASTRAL UdR 6.`;
  $("fonti-list").innerHTML = dati.linee.map((l) =>
    `<a href="${pulito(l.fonte.url)}" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg border border-hairline bg-canvas hover:bg-zinc-200/70 text-xs font-semibold text-ink transition">PDF ${pulito(l.codice)} ↗</a>`).join("");
}

function disegnaAvvisi() {
  const { data } = adessoARoma();
  const attivi = avvisi.filter((a) => a.dal <= data && data <= a.al);
  if (successivo) {
    const dal = breve(successivo.dati.valido_dal);
    attivi.unshift({
      categoria: "Orari", importante: true, data: `Dal ${dal}`, titolo: `Nuovi orari dal ${dal}`,
      testo: "Sono già caricati: l'app passerà ai nuovi orari da sola, il giorno in cui entrano in vigore.",
      link: GESTORE, etichetta_link: "Prospetti PDF T-Mobility",
    });
  }
  $("notices-count-label").textContent = `${attivi.length} ${attivi.length === 1 ? "avviso" : "avvisi"}`;
  $("desk-info-badge").textContent = attivi.length;
  $("desk-info-badge").classList.toggle("hidden", !attivi.length);
  $("mob-info-dot").classList.toggle("hidden", !attivi.length);
  scrivi("notices-board", attivi.map((a) => `<article class="rounded-xl border p-4 space-y-1.5 ${a.importante ? "border-amber-200 bg-amber-50/40" : "border-hairline bg-surface"}">
    <div class="flex items-center gap-2 min-w-0">
      <span class="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded ${a.importante ? "bg-amber-700 text-white" : "bg-zinc-200 text-ink"} shrink-0">${pulito(a.categoria)}</span>
      <span class="text-[11px] font-medium text-muted tabular truncate">${pulito(a.data)}</span>
    </div>
    <h4 class="text-sm font-bold text-ink">${pulito(a.titolo)}</h4>
    <p class="text-xs text-muted leading-relaxed">${pulito(a.testo)}</p>
    <a href="${pulito(a.link)}" target="_blank" rel="noopener noreferrer" class="inline-block text-xs font-semibold text-ink underline mt-1">${pulito(a.etichetta_link)} ↗</a>
  </article>`).join("") || '<div class="bg-surface border border-hairline rounded-xl p-4 text-xs text-muted">Nessun avviso attivo in bacheca.</div>');
}

function avvisoGenerale(titolo, testo) {
  $("avviso-generale").classList.toggle("hidden", !titolo);
  if (titolo) scrivi("avviso-generale", `<div role="alert" class="rounded-xl border border-red-300 bg-red-50 p-3.5 text-sm text-red-950 leading-relaxed"><strong>${titolo}</strong> ${testo} <a href="${GESTORE}" class="font-semibold underline">Sito del gestore ↗</a></div>`);
}

function disegnaTestata(m) {
  $("header-clock-text").textContent = `${sim?.attivo ? "Sim " : ""}${inTesto(m.minuti)}`;
  const eccezione = dati.eccezioni.some((e) => e.data === m.data);
  $("header-day-badge").textContent = m.tipo === "scaduto" ? "Orario scaduto" : eccezione ? `Orario ${m.tipo}` : TIPI[m.tipo];
  $("header-status-dot").className = `w-2 h-2 rounded-full ${sim?.attivo ? "bg-amber-500 live-dot" : m.tipo === "scaduto" ? "bg-red-500" : m.tipo === "festivo" ? "bg-amber-500" : "bg-live"}`;
}

function aggiorna() {
  const periodi = scegliPeriodo(orari, adessoARoma().data);
  if (periodi.attivo.valido_dal !== dati?.valido_dal) usaPeriodo(periodi);
  if (!document.hidden && Date.now() - ultimoControllo > CONTROLLO) ricarica();
  const m = momento();
  const giorno = m.data ?? `sim-${m.tipo}`;
  if (giorno !== stato.ultimaData) {
    // A ogni nuovo giorno la tabella torna sull'orario valido e si cercano aggiornamenti.
    if (stato.ultimaData && m.data) ricarica();
    stato.ultimaData = giorno;
    stato.tipoTab = m.tipo === "sabato" ? "sabato" : "feriale";
    disegnaAvvisi();
  }
  disegnaTestata(m);
  if (m.tipo === "scaduto") {
    avvisoGenerale("Orario non valido per oggi.", `Gli orari salvati valgono dal ${breve(dati.valido_dal)} al ${breve(dati.valido_al)}. Verifica quelli attuali sul`);
  } else avvisoGenerale();
  if (stato.scheda === "adesso") {
    mobile.disegnaPartenze(m);
    disegnaGiorno(m);
    disegnaTratta(m);
    disegnaBus(m);
    disegnaFermate(m);
  } else if (stato.scheda === "linee") disegnaTabella(m);
  else if (stato.scheda === "mappa") mappa.disegna(m);
  if (stato.modale) mostraCorsa(stato.modale);
}

/** Applica i dati ricevuti a tutta l'app. */
function applicaDati(nuovi) {
  ({ orari, avvisi } = nuovi);
  usaInfo(nuovi.info);
  usaPeriodo(scegliPeriodo(orari, adessoARoma().data));
  inUso = nuovi;
}

/** Cerca dati nuovi e li applica senza ricaricare la pagina; se la rete manca o sono guasti restano quelli in uso. */
async function ricarica() {
  ultimoControllo = Date.now();
  try {
    const letti = await caricaDati();
    const nuovi = novita(inUso, letti);
    if (nuovi) {
      try {
        applicaDati(nuovi);
      } catch (errore) {
        applicaDati(inUso);
        throw errore;
      }
      disegnaAvvisi();
    }
    salvati = letti.salvati;
    disegnaFisse();
    await mappa.ricarica(Boolean(nuovi));
    aggiorna();
  } catch (errore) {
    console.warn(errore);
  }
}

/* ==== Azioni ==== */

function apriScheda(nome) {
  stato.scheda = nome;
  for (const s of SCHEDE) $(`screen-${s}`).classList.toggle("hidden", s !== nome);
  for (const b of document.querySelectorAll("[data-tab]")) {
    const attiva = b.dataset.tab === nome;
    if (b.classList.contains("desk-nav-btn")) segna(b, attiva);
    else {
      b.classList.toggle("text-ink", attiva);
      b.classList.toggle("font-bold", attiva);
      b.classList.toggle("text-muted", !attiva);
    }
    b.removeAttribute("aria-pressed");
    if (attiva) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  }
  scrollTo({ top: 0, behavior: "instant" });
  if (!dati) return;
  aggiorna();
  if (nome === "linee") scorriTabella();
  if (nome === "mappa") mappa.apri();
}

/** Mostra la scheda e la finestra indicate dalla cronologia. */
function applica({ scheda, modale }) {
  stato.modale = null;
  nascondiModale();
  if (scheda !== stato.scheda || stato.inAlto) apriScheda(scheda);
  stato.inAlto = false;
  if (!dati || !modale) return;
  if (modale.tipo === "fermata") mostraFermata(modale.valore);
  else if (trovaCorsa(modale.valore)) {
    stato.modale = { id: modale.valore, sali: modale.sali, scendi: modale.scendi, data: modale.data };
    mostraCorsa(stato.modale);
  }
}

const apriFinestra = (modale) => navigazione.vai({ scheda: stato.scheda, modale });
const chiudiModale = () => navigazione.vai({ scheda: stato.scheda });

function vaiAllaTratta(linea, verso, fermata = null) {
  Object.assign(stato, { linea, verso, evidenziata: fermata, inAlto: true });
  navigazione.vai();
}

const azioni = {
  switchTab(v) { stato.inAlto = true; navigazione.vai({ scheda: v }); },
  closeModal: chiudiModale,
  selectMetroLine(v) { stato.linea = v; stato.evidenziata = null; aggiorna(); },
  selectMetroDir(v) { stato.verso = v; aggiorna(); },
  selectScheduleLine(v) { stato.lineaTab = v; aggiorna(); scorriTabella(); },
  selectScheduleDir(v) { stato.versoTab = v; aggiorna(); scorriTabella(); },
  selectScheduleType(v) { stato.tipoTab = v; aggiorna(); scorriTabella(); },
  showCurrentLineInMetro() { vaiAllaTratta(stato.lineaTab, stato.versoTab); },
  focusTripInMetro(id) { const c = corse.find((x) => x.id === id); vaiAllaTratta(c.linea, c.verso); },
  focusStopInMetro(nome) {
    // Se la tratta mostrata comprende già la fermata, resta su quella.
    const adatte = corse.filter((c) => c.passaggi.some((p) => p.fermata === nome));
    const c = adatte.find((x) => x.linea === stato.linea && x.verso === stato.verso) ?? adatte[0];
    vaiAllaTratta(c.linea, c.verso, nome);
  },
  openStopModal(nome) { apriFinestra({ tipo: "fermata", valore: nome }); },
  openTripTrackerModal(id) { apriFinestra({ tipo: "corsa", valore: id }); },
  apriViaggio(v) {
    const [valore, sali, scendi, data] = v.split("|");
    apriFinestra({ tipo: "corsa", valore, sali: Number(sali), scendi: Number(scendi), data });
  },
  orariLinea(linea) {
    // Cambiando linea si resta nella stessa direzione di viaggio.
    const verso = corseDi(stato.lineaTab, stato.versoTab, "feriale")[0].direzione.id;
    stato.lineaTab = linea;
    azioni.orariVerso(verso);
  },
  orariVerso(id) { stato.versoTab = corseDi(stato.lineaTab, "andata", "feriale")[0].direzione.id === id ? "andata" : "ritorno"; aggiorna(); },
};

document.addEventListener("click", (e) => {
  if (e.target.id === "detail-modal") return chiudiModale();
  const el = e.target.closest("a, [data-azione]");
  if (!el?.dataset.azione) return;
  const { azione, valore } = el.dataset;
  if (!dati && azione !== "switchTab") return;
  (azioni[azione] ?? mobile?.azioni[azione] ?? mappa?.azioni[azione] ?? sim?.azioni[azione])?.(valore);
});
addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("detail-modal").classList.contains("hidden")) chiudiModale(); });
document.addEventListener("visibilitychange", () => { if (dati && !document.hidden) aggiorna(); });
addEventListener("online", () => { if (dati) ricarica(); });

const navigazione = creaNavigazione(applica);
apriScheda(navigazione.attuale().scheda);
// Senza service worker l'app funziona comunque, ma solo con la rete.
navigator.serviceWorker?.register(new URL("../sw.js", import.meta.url), { updateViaCache: "none" }).catch(console.warn);
try {
  const caricati = await caricaDati();
  ultimoControllo = Date.now();
  salvati = caricati.salvati;
  usaInfo(caricati.info);
  mobile = creaMobile({ scrivi, aggiorna });
  mappa = creaMappa({ scrivi, ripresa, momento, apriCorsa: azioni.openTripTrackerModal, apriFermata: azioni.openStopModal });
  applicaDati(novita(null, caricati));
  if (new URLSearchParams(location.search).get("debug") === "1") {
    sim = creaSimulatore({ aggiorna, vaiA: vaiAllaTratta });
  }
  aggiorna();
  if (stato.scheda === "mappa") mappa.apri();
  setInterval(aggiorna, 3000);
  // Sulla mappa il movimento si vede: un passo al secondo, solo quando è aperta.
  setInterval(() => { if (stato.scheda === "mappa" && !document.hidden) mappa.disegna(momento()); }, 1000);
} catch (errore) {
  console.error(errore);
  dati = null;
  avvisoGenerale("Orari non disponibili.", "Non riesco a caricare gli orari. Controlla la connessione e ricarica la pagina, oppure consulta il");
  $("header-day-badge").textContent = "Non disponibile";
  $("header-status-dot").className = "w-2 h-2 rounded-full bg-red-500";
  $("screen-adesso").replaceChildren();
  $("screen-linee").replaceChildren();
  $("screen-mappa").replaceChildren();
}
