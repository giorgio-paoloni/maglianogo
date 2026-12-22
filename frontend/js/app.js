import { adessoARoma, aggiungiGiorni, formattaData, inVigore, motivoFermo, scegliPeriodo, tipoGiorno } from "./calendario.js";
import { passaggi, prossimaCorsa, statoBus } from "./corse.js";
import {
  aspetto, attesa, barra, inEvidenza, inTesto, linkTreni, nomeBreve, nomeCapolinea, nomeEsteso, pulito, targa, tratta, treni, usaInfo, usaLinee,
} from "./componenti.js";
import { caricaDati, novita } from "./dati.js";
import { creaMappa } from "./mappa.js";
import { creaMobile } from "./mobile.js";
import { creaNavigazione } from "./navigazione.js";
import { creaSimulatore } from "./simulatore.js";

const $ = (id) => document.getElementById(id);
const GESTORE = "https://www.tmobility.biz/servizi/trasporto-pubblico-locale/";
const SCHEDE = ["adesso", "mappa", "linee", "info"];
const VERSI = ["andata", "ritorno"];
const CONTROLLO = 5 * 60000; // ogni quanto cercare dati nuovi, con l'app aperta
const TIPI = { feriale: "Feriale", sabato: "Sabato", festivo: "Festivo" };

// `inUso` sono i dati ricevuti; `orari` è il file intero; `dati`, `corse` e `fermate` sono del periodo in vigore,
// `successivo` di quello che lo sostituirà, se è già stato caricato.
let inUso, ultimoControllo = 0, orari, dati, avvisi, corse, fermate, successivo, sim, mobile, mappa, salvati = false;
const stato = {
  scheda: "adesso", lineaTab: null, versoTab: "andata", tipoTab: "feriale", modale: null, ultimaData: null, inAlto: false,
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
  if (!dati.linee.some((l) => l.codice === stato.lineaTab)) stato.lineaTab = dati.linee[0].codice;
  usaLinee(dati.linee);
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
const inViaggio = (elenco, m) => elenco.map((corsa) => ({ corsa, ...statoBus(corsa.passaggi, m.minuti) })).filter((s) => s.da);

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

function segna(bottone, attivo) {
  bottone.classList.toggle("bg-active", attivo);
  bottone.classList.toggle("text-white", attivo);
  bottone.classList.toggle("text-muted", !attivo);
  bottone.classList.toggle("hover:text-ink", !attivo);
  bottone.setAttribute("aria-pressed", attivo);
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
  `<button type="button" class="m-primario" data-azione="partiDaFermata" data-valore="${pulito(nome)}">Prossimi bus da qui</button>
    ${treni(nome) ? `<div class="rounded-xl border border-hairline bg-canvas px-3 py-2">${linkTreni(nome, "")}</div>` : ""}
    ${m.fermo ? `<div class="rounded-xl border border-amber-300 bg-amber-50 text-amber-950 p-3 text-xs"><strong>Oggi non passano autobus: ${pulito(m.fermo)}.</strong> Qui sotto gli orari degli altri giorni.</div>` : ""}
    <div>
      <p class="text-[11px] font-bold uppercase tracking-wider text-muted mb-1">Tutti i passaggi, orario ${tipo} (${passa.length})</p>
      <div>${passa.map(({ c, p, arrivo }) => `<div class="flex items-center justify-between py-2 border-b border-hairline/70 last:border-0 text-xs ${m.fermo || (m.tipo === tipo && p.min < Math.floor(m.minuti)) ? "opacity-45" : ""}">
        <div class="flex items-center gap-2.5 min-w-0"><span class="font-bold tabular text-ink w-11 shrink-0">${p.ora}</span>${targa(c.linea)}<span class="text-muted truncate">${pulito(c.nome)}${arrivo ? " (Arrivo)" : ""}</span></div>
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
    passaggi: corsa.passaggi, bus: s, colore,
    scheda: (p, { superata, successiva }) => `<div class="flex items-center justify-between gap-2 py-1 min-w-0">
      <span class="text-xs ${superata ? "text-muted" : successiva ? "font-bold text-ink" : "font-medium text-ink"} truncate">${p.riga === sali || p.riga === scendi ? `<strong class="text-ink">${pulito(nomeBreve(p.fermata))}</strong>` : pulito(nomeBreve(p.fermata))}</span>
      <div class="flex items-center gap-2 shrink-0 tabular text-xs">
        <span class="text-[11px] text-muted">${p.riga === sali ? "<strong class=\"text-ink\">Sali</strong> " : p.riga === scendi ? "<strong class=\"text-ink\">Scendi</strong> " : ""}${superata ? "Superata" : s ? attesa(p.min - m.minuti) : ""}</span>
        <span class="font-bold text-ink w-11 text-right">${p.ora}</span>
      </div>
    </div>`,
  })}</div>`);
}

/* ==== Info e parti fisse ==== */

const breve = (d) => formattaData(d, { day: "2-digit", month: "2-digit", year: "numeric" });

function disegnaFisse() {
  const periodo = `In vigore dal ${breve(dati.valido_dal)} al ${breve(dati.valido_al)}`;
  const verifica = `Orari verificati il ${breve(dati.verificato_il)}`;
  const nota = `<strong class="text-ink">${verifica}.</strong>${salvati ? " Copia salvata: non è stato possibile controllare gli aggiornamenti." : ""}`;
  for (const el of document.querySelectorAll("[data-verifica]")) el.innerHTML = nota;
  $("data-source-note").textContent = `${periodo}. Fonte: portale ASTRAL UdR 6${dati.confronto_pdf ? ", confrontato con i PDF di T-Mobility S.r.l." : ""}`;
  $("fonti-list").innerHTML = `Orari usati: ${dati.linee.map((l) => `<a href="${pulito(l.fonte.url)}" target="_blank" rel="noopener noreferrer">PDF ${pulito(l.nome)} (${pulito(l.codice)}) ↗</a>`).join(" · ")}`;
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
  $("desk-info-badge").textContent = attivi.length;
  $("desk-info-badge").classList.toggle("hidden", !attivi.length);
  $("mob-info-dot").classList.toggle("hidden", !attivi.length);
  scrivi("notices-board", attivi.map((a) => `<article class="rounded-xl border p-4 space-y-1.5 ${a.importante ? "border-amber-200 bg-amber-50/40" : "border-hairline bg-surface"}">
    <h4 class="text-sm font-bold text-ink">${pulito(a.titolo)}</h4>
    <p class="text-xs text-muted leading-relaxed">${pulito(a.testo)}</p>
    <a href="${pulito(a.link)}" target="_blank" rel="noopener noreferrer" class="inline-block text-xs font-semibold text-ink underline mt-1">${pulito(a.etichetta_link)} ↗</a>
  </article>`).join("") || '<div class="bg-surface border border-hairline rounded-xl p-4 text-xs text-muted">Nessun avviso.</div>');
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
  if (stato.scheda === "adesso") mobile.disegnaPartenze(m);
  else if (stato.scheda === "linee") mobile.disegnaOrari(stato, corseDi(stato.lineaTab, stato.versoTab, stato.tipoTab), m);
  else if (stato.scheda === "mappa") mappa.disegna(m);
  if (stato.modale) mostraCorsa(stato.modale);
}

function disegnaFonteTreni(treni) {
  $("fonti-treni").innerHTML = treni ? `Treni: orario programmato RFI dal ${breve(treni.valido_dal)} al ${breve(treni.valido_al)}, <a href="${pulito(treni.fonte.partenze)}" target="_blank" rel="noopener noreferrer">partenze ↗</a> e <a href="${pulito(treni.fonte.arrivi)}" target="_blank" rel="noopener noreferrer">arrivi ↗</a>.` : "";
}

/** Applica i dati ricevuti a tutta l'app. */
function applicaDati(nuovi) {
  ({ orari, avvisi } = nuovi);
  usaInfo(nuovi.info);
  mobile.usaTreni(nuovi.treni);
  disegnaFonteTreni(nuovi.treni);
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

function apriScheda(richiesta) {
  const nome = SCHEDE.includes(richiesta) ? richiesta : "adesso"; // la cronologia può ricordare schede tolte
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
  if (nome === "mappa") mappa.proponi(mobile.lineaProssima(momento()));
  aggiorna();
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

const azioni = {
  switchTab(v) { stato.inAlto = true; navigazione.vai({ scheda: v }); },
  closeModal: chiudiModale,
  selectScheduleType(v) { stato.tipoTab = v; aggiorna(); },
  partiDaFermata(nome) { mobile.azioni.partiDa(nome); stato.inAlto = true; navigazione.vai(); },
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
document.addEventListener("visibilitychange", () => { if (dati && !document.hidden) { aggiorna(); mobile.riprendi(); } });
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
    sim = creaSimulatore({ aggiorna });
  }
  if (stato.scheda === "mappa") mappa.proponi(mobile.lineaProssima(momento()));
  aggiorna();
  if (stato.scheda === "mappa") mappa.apri();
  mobile.avvia();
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
