// Schermate per telefono: "Partenze" (da dove, verso dove, quando) e "Orari".
import { aggiungiGiorni, formattaData, tipoGiorno } from "./calendario.js";
import { aspetto, linkTreni, nomeBreve, nomeVerso, pulito, targa, tragittoIniziale, treni } from "./componenti.js";
import { statoBus, tragitto } from "./corse.js";
import { caricaCoordinate } from "./dati.js";
import { daProporre, inMetri, piuVicine, trovaPosizione, troppoLontano } from "./vicino.js";

const MEMORIA = "maglianogo-tragitto";
const $ = (id) => document.getElementById(id);
const maiuscola = (s) => s[0].toUpperCase() + s.slice(1);

function quanto(minuti) {
  const m = Math.max(0, Math.ceil(minuti));
  if (m === 0) return "ora";
  if (m < 60) return `tra ${m} min`;
  return m % 60 ? `tra ${Math.floor(m / 60)} h ${m % 60} min` : `tra ${m / 60} h`;
}

const freccia = '<svg class="m-freccia" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/></svg>';

// `data` è vuota per le corse di oggi: solo quelle possono avere un bus in viaggio.
const apre = ({ corsa, sali, scendi }, data = "") =>
  `data-azione="apriViaggio" data-valore="${[corsa.id, sali.riga, scendi.riga, data].join("|")}"`;

/** Riga di una corsa: partenza, arrivo, durata e linea. Apre tutte le fermate. */
const riga = ({ corsa, sali, scendi }, { data, mostraLinea = true } = {}) => `
  <button type="button" class="m-corsa" ${apre({ corsa, sali, scendi }, data)}
    aria-label="Partenza ${sali.ora}, arrivo ${scendi.ora}, linea ${pulito(corsa.linea)}. Vedi le fermate">
    <span class="m-orari tabular"><strong>${sali.ora}</strong><span aria-hidden="true">→</span><span>${scendi.ora}</span></span>
    <span class="m-dettagli"><span>${scendi.min - sali.min} min</span>${mostraLinea ? targa(corsa.linea) : ""}${freccia}</span>
  </button>`;

function leggiScelta() {
  try {
    return JSON.parse(localStorage.getItem(MEMORIA));
  } catch {
    return null; // memoria assente o bloccata: si parte dalla scelta iniziale
  }
}

export function creaMobile({ scrivi, aggiorna }) {
  let dati, corse, successivo, nomi;
  const scelta = { ...tragittoIniziale(), ...leggiScelta() };

  /** Orari da mostrare; se cambiano le fermate, una scelta che non esiste più torna a quella iniziale. */
  function usa(periodo) {
    ({ dati, corse, successivo } = periodo);
    nomi = periodo.fermate.map((f) => f.nome);
    if (!nomi.includes(scelta.da) || !nomi.includes(scelta.a) || scelta.da === scelta.a) {
      Object.assign(scelta, { da: corse[0].passaggi[0].fermata, a: corse[0].passaggi.at(-1).fermata }, tragittoIniziale());
    }
    disegnaScelta();
  }

  const raggiungibili = (da) => nomi.filter((a) => a !== da && corse.some((c) => tragitto(c.passaggi, da, a)));

  function disegnaScelta() {
    const opzioni = (elenco, scelto) => elenco.map((n) =>
      `<option value="${pulito(n)}"${n === scelto ? " selected" : ""}>${pulito(nomeBreve(n))}</option>`).join("");
    const arrivi = raggiungibili(scelta.da);
    $("m-da").innerHTML = opzioni(nomi, scelta.da);
    $("m-a").innerHTML = opzioni(nomi.filter((n) => arrivi.includes(n) || n === scelta.a), scelta.a);
  }

  function imposta(da, a) {
    Object.assign(scelta, { da, a });
    try { localStorage.setItem(MEMORIA, JSON.stringify(scelta)); } catch { /* si perde solo la preferenza */ }
    disegnaScelta();
    aggiorna();
  }

  /** Cambia la partenza e tiene la destinazione, se da lì ci si arriva. */
  function parti(da) {
    const arrivi = raggiungibili(da);
    const a = [scelta.a, tragittoIniziale().a, tragittoIniziale().da, arrivi[0]].find((n) => arrivi.includes(n));
    imposta(da, a);
  }

  const messaggio = (html) => {
    $("m-vicino-esito").innerHTML = html;
    $("m-vicino-esito").classList.toggle("hidden", !html);
  };

  async function vicinoAMe() {
    const bottone = $("m-vicino");
    if (bottone.disabled) return;
    bottone.disabled = true;
    messaggio("Cerco la tua posizione…");
    try {
      const [{ punto, precisione }, coordinate] = await Promise.all([trovaPosizione(), caricaCoordinate()]);
      const vicine = piuVicine(punto, coordinate, nomi.filter((n) => raggiungibili(n).length));
      if (!vicine.length) throw new Error("Non ho le coordinate delle fermate. Scegli la fermata dall'elenco.");
      const [prima] = vicine;
      if (troppoLontano(prima.metri)) {
        return messaggio(`Sei lontano da queste linee: la fermata più vicina è <strong>${pulito(nomeBreve(prima.nome))}</strong>, a circa ${inMetri(prima.metri)}.`);
      }
      const proposta = daProporre(vicine, scelta.a, (n) => raggiungibili(n).includes(scelta.a));
      const altre = vicine.filter((f) => f !== proposta && f.metri <= 1000).slice(0, 2);
      const perDove = proposta === prima ? "" : ` con bus per ${pulito(nomeBreve(scelta.a))}`;
      parti(proposta.nome);
      // Con un segnale impreciso la fermata giusta può essere un'altra: si dice e si propongono le altre.
      messaggio(`<strong>${pulito(nomeBreve(proposta.nome))}</strong> è la fermata più vicina${perDove}: circa ${inMetri(proposta.metri)} in linea d'aria.
        ${precisione > 150 ? `<br>Posizione poco precisa (±${inMetri(precisione)}): controlla che sia quella giusta.` : ""}
        ${altre.length ? `<span class="m-altre">Vicine anche: ${altre.map((f) =>
          `<button type="button" data-azione="partiDa" data-valore="${pulito(f.nome)}">${pulito(nomeBreve(f.nome))} · ${inMetri(f.metri)}</button>`).join("")}</span>` : ""}`);
    } catch (errore) {
      messaggio(pulito(errore instanceof TypeError ? "Non riesco a caricare le fermate. Controlla la connessione o scegli dall'elenco." : errore.message));
    } finally {
      bottone.disabled = false;
    }
  }

  $("m-da").addEventListener("change", (e) => { messaggio(""); parti(e.target.value); });
  $("m-a").addEventListener("change", (e) => imposta(scelta.da, e.target.value));

  const viaggi = (tipo, minuti, elenco = corse) => elenco.filter((c) => c.tipo === tipo)
    .map((corsa) => ({ corsa, ...tragitto(corsa.passaggi, scelta.da, scelta.a, minuti) }))
    .filter((v) => v.sali).sort((x, y) => x.sali.min - y.sali.min || x.scendi.min - y.scendi.min);

  /** Corse da mostrare: quelle rimaste oggi o, se finite, quelle del primo giorno utile. */
  function prossime(m) {
    const oggi = viaggi(m.tipo, m.minuti);
    if (oggi.length) return { data: m.data, oggi: true, tipo: m.tipo, elenco: oggi };
    if (!m.data || m.tipo === "scaduto") return null;
    const domani = aggiungiGiorni(m.data, 1);
    for (const periodo of [{ dati, corse }, successivo]) {
      if (!periodo) continue;
      const { valido_dal, valido_al, eccezioni } = periodo.dati;
      for (let data = domani > valido_dal ? domani : valido_dal; data <= valido_al; data = aggiungiGiorni(data, 1)) {
        const tipo = tipoGiorno(data, eccezioni);
        const elenco = viaggi(tipo, 0, periodo.corse);
        if (elenco.length) return { data, oggi: false, domani: data === domani, tipo, elenco };
      }
    }
    return null;
  }

  function situazione({ corsa, sali }, m) {
    const s = statoBus(corsa.passaggi, m.minuti);
    if (s) return `<span class="w-2 h-2 rounded-full bg-live live-dot"></span>In viaggio: stimato tra ${pulito(nomeBreve(s.da.fermata))} e ${pulito(nomeBreve(s.a.fermata))}`;
    const inizio = corsa.passaggi[0];
    return sali === inizio ? "Parte da questa fermata" : `Parte dal capolinea ${pulito(nomeBreve(inizio.fermata))} alle ${inizio.ora}`;
  }

  const giornoEsteso = (data) => formattaData(data, { weekday: "long", day: "numeric", month: "long" });

  function disegnaPartenze(m) {
    const eccezione = dati.eccezioni.find((e) => e.data === m.data);
    scrivi("m-giorno", m.tipo === "festivo" ? `<strong>Oggi non passano autobus: ${pulito(m.fermo)}.</strong>`
      : eccezione ? `<strong>Oggi vale l'orario del ${pulito(eccezione.tipo)}</strong> (${pulito(eccezione.motivo)}).`
      : m.tipo === "sabato" ? "<strong>Oggi vale l'orario del sabato.</strong>" : "");
    $("m-giorno").classList.toggle("hidden", !$("m-giorno").innerHTML);

    const p = prossime(m);
    const stazione = [scelta.da, scelta.a].find(treni);
    const tabellone = stazione ? linkTreni(stazione, "m-treni") : "";
    const tutti = `<button type="button" class="m-secondario" data-azione="openStopModal" data-valore="${pulito(scelta.da)}">Tutti i bus che passano da ${pulito(nomeBreve(scelta.da))}</button>`;
    if (!p) {
      const mai = !raggiungibili(scelta.da).includes(scelta.a);
      scrivi("m-prossimo", `<div class="m-vuoto"><strong>${mai ? "Nessun bus diretto" : m.tipo === "scaduto" ? "Orari non validi per oggi" : "Nessun'altra corsa"}</strong>
        <p>${mai ? `Non ci sono corse dirette da ${pulito(nomeBreve(scelta.da))} a ${pulito(nomeBreve(scelta.a))}. Scegli un'altra destinazione.`
          : "Non risultano altre partenze negli orari disponibili."}</p></div>`);
      scrivi("m-elenco", tabellone + tutti);
      return;
    }

    const [primo, ...altri] = p.elenco;
    const altroGiorno = p.oggi ? "" : p.data;
    const quando = p.oggi ? quanto(primo.sali.min - m.minuti) : p.domani ? "domani" : formattaData(p.data, { weekday: "short", day: "numeric", month: "short" });
    scrivi("m-prossimo", `<button type="button" class="m-prossimo" ${apre(primo, altroGiorno)}>
      <span class="m-testa"><span>Prossimo bus</span>${targa(primo.corsa.linea)}</span>
      <span class="m-quando tabular">${maiuscola(quando)}</span>
      <span class="m-tappe">
        <span class="m-tappa"><strong class="tabular">${primo.sali.ora}</strong><span>${pulito(nomeBreve(scelta.da))}</span></span>
        <span class="m-tappa"><strong class="tabular">${primo.scendi.ora}</strong><span>${pulito(nomeBreve(scelta.a))}</span></span>
      </span>
      ${p.oggi ? `<span class="m-situazione">${situazione(primo, m)}</span>` : ""}
      <span class="m-apri">Vedi tutte le fermate${freccia}</span>
    </button>`);

    const tipo = p.tipo === "sabato" && !p.oggi ? " · orario del sabato" : "";
    const titolo = p.oggi ? "Dopo questo, oggi" : `${maiuscola(giornoEsteso(p.data))}${tipo}`;
    const passate = p.oggi ? viaggi(m.tipo).filter((v) => !p.elenco.some((x) => x.corsa === v.corsa)) : [];
    scrivi("m-elenco", `${tabellone}
      <h2 class="m-titolo">${titolo}</h2>
      ${altri.length ? `<div class="m-lista">${altri.map((v) => riga(v, { data: altroGiorno })).join("")}</div>` : `<p class="m-nota">${p.oggi ? "È l'ultima corsa di oggi." : "È l'unica corsa della giornata."}</p>`}
      ${passate.length ? `<details class="m-passate"><summary>Già partiti oggi (${passate.length})</summary><div class="m-lista">${passate.map((v) => riga(v)).join("")}</div></details>` : ""}
      ${tutti}`);
  }

  /** Corse di una linea in elenco: su telefono la tabella con tante colonne non si legge. */
  function disegnaOrari(stato, elenco, m) {
    const scelto = (si) => `class="${si ? "attivo" : ""}" aria-pressed="${si}"`;
    const verso = elenco[0].direzione.id;
    const oggi = m.tipo === stato.tipoTab;
    const viaggio = (corsa) => ({ corsa, sali: corsa.passaggi[0], scendi: corsa.passaggi.at(-1) });
    scrivi("m-orari", `
      <div class="m-scelta">${dati.linee.map((l) => `<button type="button" data-azione="orariLinea" data-valore="${pulito(l.codice)}" ${scelto(l.codice === stato.lineaTab)}>${pulito(l.codice)}</button>`).join("")}</div>
      <p class="m-nota">Passa da ${pulito(aspetto(stato.lineaTab).zone.replaceAll(" · ", ", "))}.</p>
      <div class="m-scelta">
        ${dati.linee.find((l) => l.codice === stato.lineaTab).direzioni.map(({ id }) => `<button type="button" data-azione="orariVerso" data-valore="${pulito(id)}" ${scelto(verso === id)}>${pulito(nomeVerso(id))}</button>`).join("")}
      </div>
      <div class="m-scelta">
        <button type="button" data-azione="selectScheduleType" data-valore="feriale" ${scelto(stato.tipoTab === "feriale")}>Lun–Ven</button>
        <button type="button" data-azione="selectScheduleType" data-valore="sabato" ${scelto(stato.tipoTab === "sabato")}>Sabato</button>
      </div>
      ${oggi ? '<p class="m-nota">È l\'orario valido oggi.</p>' : `<div class="m-giorno m-avviso">${
        m.fermo ? `<strong>Oggi non passano autobus: ${pulito(m.fermo)}.</strong> Qui sotto gli orari degli altri giorni.`
        : m.tipo === "scaduto" ? "<strong>Questi orari non sono validi per oggi.</strong>"
        : `<strong>Oggi non vale questo orario:</strong> vale quello ${m.tipo === "sabato" ? "del sabato" : "dal lunedì al venerdì"}.`}</div>`}
      <h3 class="m-titolo">Da ${pulito(nomeBreve(elenco[0].direzione.da))} a ${pulito(nomeBreve(elenco[0].direzione.a))}</h3>
      <div class="m-lista${oggi ? "" : " m-spenta"}">${elenco.map((c) => riga(viaggio(c), { mostraLinea: false })).join("")}</div>
      <p class="m-nota">Tocca una corsa per vedere tutte le fermate. La domenica e nei festivi non ci sono corse; in alcuni giorni di vacanza vale l'orario del sabato.</p>`);
  }

  return {
    usa, disegnaPartenze, disegnaOrari,
    azioni: {
      invertiTragitto: () => { messaggio(""); imposta(scelta.a, scelta.da); },
      partiDa: (nome) => { messaggio(""); parti(nome); },
      vicinoAMe,
    },
  };
}
