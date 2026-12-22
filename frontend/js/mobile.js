// Schermate "Partenze" (la fermata e i suoi prossimi bus) e "Orari".
import { adessoARoma, aggiungiGiorni, formattaData, tipoGiorno } from "./calendario.js";
import { avanza, barraCorsa, conCodice, linkTreni, nomeBreve, nomeCapolinea, nomeLinea, nomeVerso, pulito, targa, tragittoIniziale, treni } from "./componenti.js";
import { prossimiTreni } from "./treni.js";
import { statoBus, tragitto, viaggio } from "./corse.js";
import { caricaCoordinate } from "./dati.js";
import { daProporre, inMetri, piuVicine, trovaPosizione, troppoLontano } from "./vicino.js";

const SUBITO = 4; // corse successive mostrate senza dover aprire l'elenco completo
const TRENI = 3; // treni mostrati subito
const VECCHIA = 60000; // dopo un minuto, tornando sull'app, la posizione si rilegge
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

/** Riga di una corsa: partenza, dove va o quando arriva, linea. Apre tutte le fermate. */
const riga = ({ corsa, sali, scendi }, { data, testo, nota = "", mostraLinea = true }) => `
  <button type="button" class="m-corsa" ${apre({ corsa, sali, scendi }, data)}
    aria-label="Partenza ${sali.ora}, arrivo a ${pulito(nomeBreve(scendi.fermata))} ${scendi.ora}, ${pulito(nomeLinea(corsa.linea))}. Vedi le fermate">
    <strong class="m-ora tabular">${sali.ora}</strong>
    <span class="m-verso"><span>${testo}</span>${nota ? `<small>${nota}</small>` : ""}</span>
    ${mostraLinea ? targa(corsa.linea) : ""}${freccia}
  </button>`;

function leggiScelta() {
  try {
    return JSON.parse(localStorage.getItem(MEMORIA));
  } catch {
    return null; // memoria assente o bloccata: si parte dalla scelta iniziale
  }
}

export function creaMobile({ scrivi, aggiorna }) {
  let dati, corse, successivo, nomi, orarioTreni = null, versoTreni = "partenze";
  // `a` vuota: tutti i bus della fermata. `vicino`: la fermata la sceglie la posizione, a `metri` da qui.
  const scelta = { ...tragittoIniziale(), ...leggiScelta(), metri: null };
  let manuale = scelta.da; // ultima fermata scelta a mano: è la sola che si salva
  let ricerca = 0, letta = 0; // numero dell'ultima ricerca della posizione e quando è riuscita

  function salva() {
    try { localStorage.setItem(MEMORIA, JSON.stringify({ da: manuale, a: scelta.a, vicino: scelta.vicino })); } catch { /* si perde solo la preferenza */ }
  }

  /** Orari da mostrare; una fermata che non esiste più torna a quella iniziale. */
  function usa(periodo) {
    ({ dati, corse, successivo } = periodo);
    nomi = periodo.fermate.map((f) => f.nome);
    if (!nomi.includes(scelta.da)) scelta.da = manuale = nomi.find((n) => n === tragittoIniziale().da) ?? corse[0].passaggi[0].fermata;
    if (!nomi.includes(scelta.a) || scelta.a === scelta.da) scelta.a = "";
    disegnaScelta();
  }

  const raggiungibili = (da) => nomi.filter((a) => a !== da && corse.some((c) => tragitto(c.passaggi, da, a)));

  function disegnaScelta() {
    const opzioni = (elenco, scelto) => elenco.map((n) =>
      `<option value="${pulito(n)}"${n === scelto ? " selected" : ""}>${pulito(nomeBreve(n))}</option>`).join("");
    $("m-da").innerHTML = opzioni(nomi, scelta.da);
    $("m-a").innerHTML = `<option value="">Tutte le destinazioni</option>${opzioni(raggiungibili(scelta.da), scelta.a)}`;
    $("m-inverti").classList.toggle("hidden", !scelta.a);
    $("m-da-titolo").textContent = scelta.vicino && scelta.metri !== null ? `Vicino a te, a circa ${inMetri(scelta.metri)}` : "Da dove parti";
    $("m-vicino-testo").textContent = scelta.vicino ? "Disattiva posizione" : "Usa la mia posizione";
    $("m-vicino").setAttribute("aria-pressed", Boolean(scelta.vicino));
  }

  const messaggio = (html) => {
    $("m-vicino-esito").innerHTML = html;
    $("m-vicino-esito").classList.toggle("hidden", !html);
  };

  /** Cambia la partenza. La destinazione resta se da lì ci si arriva, altrimenti si mostrano tutti i bus. */
  function parti(da, { metri = null } = {}) {
    const persa = scelta.a && scelta.a !== da && !raggiungibili(da).includes(scelta.a) ? scelta.a : "";
    const vicino = metri !== null;
    if (!vicino) { manuale = da; ricerca++; }
    Object.assign(scelta, { da, a: persa || scelta.a === da ? "" : scelta.a, vicino, metri });
    messaggio(persa ? `Da qui non ci sono bus diretti per ${pulito(nomeBreve(persa))}: ecco tutti quelli che passano.` : "");
    salva();
    disegnaScelta();
    aggiorna();
  }

  /** Sceglie la fermata con la posizione. `daSola`: all'apertura, senza disturbare se non riesce. */
  async function cercaVicino({ daSola = false } = {}) {
    const questa = ++ricerca;
    if (!daSola) $("m-vicino-testo").textContent = "Cerco…";
    try {
      const [{ punto, precisione }, coordinate] = await Promise.all([trovaPosizione(), caricaCoordinate()]);
      if (questa !== ricerca) return; // nel frattempo la fermata è stata scelta a mano
      const vicine = piuVicine(punto, coordinate, nomi.filter((n) => raggiungibili(n).length));
      if (!vicine.length) throw new Error("Non ho le coordinate delle fermate. Scegli la fermata dall'elenco.");
      const [prima] = vicine;
      if (troppoLontano(prima.metri)) {
        throw new Error(`Sei lontano da queste linee: la fermata più vicina è ${nomeBreve(prima.nome)}, a circa ${inMetri(prima.metri)}.`);
      }
      const proposta = daProporre(vicine, scelta.a, (n) => raggiungibili(n).includes(scelta.a));
      letta = Date.now();
      parti(proposta.nome, { metri: proposta.metri });
      // Con un segnale impreciso la fermata giusta può essere un'altra: si dice e si propongono le altre.
      const altre = vicine.filter((f) => f !== proposta && f.metri <= 1000).slice(0, precisione > 150 ? 2 : 1);
      const avviso = [$("m-vicino-esito").innerHTML, precisione > 150 ? `Posizione poco precisa (±${inMetri(precisione)}): controlla la fermata.` : ""].filter(Boolean).join("<br>");
      messaggio(avviso + (altre.length ? `<span class="m-altre">Oppure ${altre.map((f) =>
        `<button type="button" data-azione="partiDa" data-valore="${pulito(f.nome)}">${pulito(nomeBreve(f.nome))} · ${inMetri(f.metri)}</button>`).join("")}</span>` : ""));
    } catch (errore) {
      if (questa !== ricerca) return;
      Object.assign(scelta, { vicino: false, metri: null });
      if (errore.negata) salva(); // le altre volte si riprova alla prossima apertura
      disegnaScelta();
      messaggio(daSola ? "" : pulito(errore instanceof TypeError ? "Non riesco a caricare le fermate. Controlla la connessione o scegli dall'elenco." : errore.message));
    }
  }

  $("m-da").addEventListener("change", (e) => parti(e.target.value));
  $("m-a").addEventListener("change", (e) => {
    scelta.a = e.target.value;
    messaggio("");
    salva();
    disegnaScelta();
    aggiorna();
  });

  const viaggi = (tipo, minuti, elenco = corse) => elenco.filter((c) => c.tipo === tipo)
    .map((corsa) => ({ corsa, ...viaggio(corsa.passaggi, scelta.da, scelta.a, minuti) }))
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

  /** Dov'è il bus, se è già in viaggio: la partenza dal capolinea si legge nella barra. */
  function situazione({ corsa }, m) {
    const s = statoBus(corsa.passaggi, m.minuti);
    return s ? `<span class="w-2 h-2 rounded-full bg-live live-dot"></span>Il bus è tra <strong>${pulito(nomeBreve(s.da.fermata))}</strong> e <strong>${pulito(nomeBreve(s.a.fermata))}</strong> <small>(stima)</small>`
      : `Il bus è ancora al capolinea: parte alle <strong>${corsa.passaggi[0].ora}</strong>`;
  }

  const giornoEsteso = (data) => formattaData(data, { weekday: "long", day: "numeric", month: "long" });

  function disegnaPartenze(m) {
    const eccezione = dati.eccezioni.find((e) => e.data === m.data);
    scrivi("m-giorno", m.tipo === "festivo" ? `<strong>Oggi non passano autobus: ${pulito(m.fermo)}.</strong>`
      : eccezione ? `<strong>Oggi vale l'orario del ${pulito(eccezione.tipo)}</strong> (${pulito(eccezione.motivo)}).`
      : m.tipo === "sabato" ? "<strong>Oggi vale l'orario del sabato.</strong>" : "");
    $("m-giorno").classList.toggle("hidden", !$("m-giorno").innerHTML);

    const p = prossime(m);
    disegnaTreni(m);
    if (!p) {
      scrivi("m-prossimo", `<div class="m-vuoto"><strong>${m.tipo === "scaduto" ? "Orari non validi per oggi" : "Nessun'altra corsa"}</strong>
        <p>Non risultano altre partenze negli orari disponibili.</p></div>`);
      scrivi("m-elenco", "");
      scrivi("m-resto", "");
      return;
    }

    const [primo, ...altri] = p.elenco;
    const altroGiorno = p.oggi ? "" : p.data;
    const quando = p.oggi ? quanto(primo.sali.min - m.minuti) : p.domani ? "domani" : formattaData(p.data, { weekday: "short", day: "numeric", month: "short" });
    const minuti = p.oggi ? m.minuti : -1; // una corsa di un altro giorno non è partita
    const situa = p.oggi ? situazione(primo, m) : "";
    scrivi("m-prossimo", `<button type="button" class="m-prossimo" ${apre(primo, altroGiorno)}>
      <span class="m-testa"><span>Prossimo bus</span><span class="m-linea">${targa(primo.corsa.linea)}${freccia}</span></span>
      <span class="m-quando tabular">${maiuscola(quando)}</span>
      <span class="m-tappe">
        <span class="m-tappa"><strong class="tabular">${primo.sali.ora}</strong><span>${pulito(nomeBreve(scelta.da))}</span></span>
        <span class="m-tappa"><strong class="tabular">${primo.scendi.ora}</strong><span>${pulito(nomeBreve(primo.scendi.fermata))}</span></span>
      </span>
      <span class="m-barra">${barraCorsa(primo.corsa, minuti, primo.sali)}</span>
      ${situa ? `<span class="m-situazione">${situa}</span>` : ""}
    </button>`);
    avanza($("m-prossimo"), primo.corsa, minuti);

    const elenco = (viaggi, traQuanto = false) => `<div class="m-lista">${viaggi.map((v) => {
      const manca = v.sali.min - m.minuti;
      const arrivo = `arrivo ${v.scendi.ora}`;
      return riga(v, {
        data: altroGiorno,
        testo: scelta.a ? arrivo : `per ${pulito(nomeCapolinea(v.scendi.fermata))}`,
        nota: [traQuanto && p.oggi && manca < 60 ? quanto(manca) : "", scelta.a ? `${v.scendi.min - v.sali.min} min di viaggio` : arrivo].filter(Boolean).join(" · "),
      });
    }).join("")}</div>`;
    const tipo = p.tipo === "sabato" && !p.oggi ? " · orario del sabato" : "";
    scrivi("m-elenco", `<h2 class="m-titolo">${p.oggi ? "Bus successivi" : `${maiuscola(giornoEsteso(p.data))}${tipo}`}</h2>
      ${altri.length ? elenco(altri.slice(0, SUBITO), true) : `<p class="m-nota">${p.oggi ? "È l'ultima corsa di oggi." : "È l'unica corsa della giornata."}</p>`}`);

    // A parte, così non si richiude ogni minuto quando cambiano i tempi di attesa.
    const resto = altri.slice(SUBITO);
    const passate = p.oggi ? viaggi(m.tipo).filter((v) => !p.elenco.some((x) => x.corsa === v.corsa)) : [];
    const quante = resto.length + passate.length;
    scrivi("m-resto", quante ? `<details class="m-passate"><summary>Altre corse${p.oggi ? " di oggi" : ""} (${quante})</summary>
      ${resto.length ? elenco(resto) : ""}${passate.length ? `<p class="m-nota">Già partite</p>${elenco(passate)}` : ""}</details>` : "");
  }

  /** Prossimi treni in stazione. Senza l'orario dei treni resta il collegamento al tabellone. */
  function disegnaTreni(m) {
    const stazione = nomi.find(treni);
    // Il simulatore non ha una data: per i treni vale quella di oggi.
    const p = prossimiTreni(orarioTreni, versoTreni, { data: m.data ?? adessoARoma().data, minuti: m.minuti });
    if (!p) {
      scrivi("m-treni", stazione ? linkTreni(stazione, "m-tabellone") : "");
      scrivi("m-treni-resto", "");
      return;
    }
    const arrivi = versoTreni === "arrivi";
    const riga = (t, conAttesa) => {
      const note = [conAttesa && t.min - m.minuti < 60 ? quanto(t.min - m.minuti) : "", t.bus ? "bus sostitutivo" : "",
        t.tappa ? `a ${pulito(t.tappa.nome)} ${t.tappa.ora}` : ""].filter(Boolean).join(" · ");
      return `<li class="m-corsa"><strong class="m-ora tabular">${t.ora}</strong>
        <span class="m-verso"><span>${arrivi ? "da" : "per"} ${pulito(t.luogo)}</span>${note ? `<small>${note}</small>` : ""}</span>
        ${t.binario ? `<span class="m-binario">Bin. <strong>${pulito(t.binario)}</strong></span>` : ""}</li>`;
    };
    const lista = (elenco, conAttesa = false) => `<ul class="m-lista">${elenco.map((t) => riga(t, conAttesa)).join("")}</ul>`;
    const scelto = (v) => `data-azione="versoTreni" data-valore="${v}" aria-pressed="${v === versoTreni}" class="${v === versoTreni ? "attivo" : ""}"`;
    scrivi("m-treni", `<h2 class="m-titolo">Treni a ${pulito(nomeCapolinea(stazione))}</h2>
      <div class="m-scelta"><button type="button" ${scelto("partenze")}>Partenze</button><button type="button" ${scelto("arrivi")}>Arrivi</button></div>
      ${p.oggi ? "" : '<p class="m-nota">Per oggi i treni sono finiti. Domani:</p>'}
      ${lista(p.elenco.slice(0, TRENI), p.oggi)}
      <p class="m-nota">Orari e binari programmati. <a href="${pulito(orarioTreni.tabellone[versoTreni])}" target="_blank" rel="noopener noreferrer">Ritardi in tempo reale ↗</a></p>`);
    const altri = p.elenco.slice(TRENI);
    scrivi("m-treni-resto", altri.length ? `<details class="m-passate"><summary>Altri treni di ${p.oggi ? "oggi" : "domani"} (${altri.length})</summary>${lista(altri)}</details>` : "");
  }

  /** Tutte le corse di una linea in una direzione. */
  function disegnaOrari(stato, elenco, m) {
    const scelto = (si) => `class="${si ? "attivo" : ""}" aria-pressed="${si}"`;
    const verso = elenco[0].direzione.id;
    const oggi = m.tipo === stato.tipoTab, sabato = stato.tipoTab === "sabato";
    const intera = (corsa) => ({ corsa, sali: corsa.passaggi[0], scendi: corsa.passaggi.at(-1) });
    scrivi("m-orari", `
      <div class="m-scelta">${dati.linee.map((l) => `<button type="button" data-azione="orariLinea" data-valore="${pulito(l.codice)}" ${scelto(l.codice === stato.lineaTab)}>${conCodice(l.codice)}</button>`).join("")}</div>
      <div class="m-scelta">
        ${dati.linee.find((l) => l.codice === stato.lineaTab).direzioni.map(({ id }) => `<button type="button" data-azione="orariVerso" data-valore="${pulito(id)}" ${scelto(verso === id)}>${pulito(nomeVerso(id))}</button>`).join("")}
      </div>
      <p class="m-tipo"><strong>${sabato ? "Sabato" : "Lunedì–venerdì"}</strong><button type="button" data-azione="selectScheduleType" data-valore="${sabato ? "feriale" : "sabato"}">Vedi ${sabato ? "lunedì–venerdì" : "sabato"}</button></p>
      ${oggi ? "" : `<div class="m-giorno m-avviso">${
        m.fermo ? `<strong>Oggi non passano autobus: ${pulito(m.fermo)}.</strong> Qui sotto gli orari degli altri giorni.`
        : m.tipo === "scaduto" ? "<strong>Questi orari non sono validi per oggi.</strong>"
        : `<strong>Oggi non vale questo orario:</strong> vale quello ${m.tipo === "sabato" ? "del sabato" : "dal lunedì al venerdì"}.`}</div>`}
      <div class="m-lista${oggi ? "" : " m-spenta"}">${elenco.map((c) => riga(intera(c), { testo: `arrivo ${c.passaggi.at(-1).ora}`, mostraLinea: false })).join("")}</div>
      <p class="m-nota">Tocca una corsa per vedere le fermate. Domenica e festivi: nessuna corsa.</p>`);
  }

  return {
    usa, usaTreni(nuovi) { orarioTreni = nuovi; }, disegnaPartenze, disegnaOrari,
    lineaProssima: (m) => prossime(m)?.elenco[0].corsa.linea,
    /** All'apertura: se la posizione era rimasta attiva, si riparte dalla fermata più vicina. */
    avvia() { if (scelta.vicino) cercaVicino({ daSola: true }); },
    /** Tornando sull'app ci si può essere spostati. */
    riprendi() { if (scelta.vicino && Date.now() - letta > VECCHIA) cercaVicino({ daSola: true }); },
    azioni: {
      invertiTragitto() {
        const { da, a } = scelta;
        scelta.a = da;
        parti(a);
      },
      versoTreni(verso) { versoTreni = verso; aggiorna(); },
      partiDa: (nome) => parti(nome),
      vicinoAMe() { if (scelta.vicino) parti(scelta.da); else cercaVicino(); },
    },
  };
}
