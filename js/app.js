import { adessoARoma, aggiungiGiorni, formattaData, tipoGiorno } from "./calendario.js";
import { corseDelGiorno, corseInCorso, partenza, posizione, prossimaCorsa } from "./corse.js";
import { caricaAvvisi, caricaOrari } from "./dati.js";
import { attivaSimulatore } from "./simulatore.js";

const $ = (s) => document.querySelector(s);
const pulito = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const SCHEDE = ["adesso", "linee", "biglietti", "info"];
const GESTORE = "https://www.tmobility.biz/servizi/trasporto-pubblico-locale/";
const TRENI = "https://iechub.rfi.it/ArriviPartenze/ArrivalsDepartures/Monitor?placeId=1120&arrivals=False";
const NOMI_TIPO = { feriale: "Feriale", sabato: "Sabato", festivo: "Festivo" };

let dati, avvisi;
let istante = () => new Date();
const stato = { linea: 0, direzione: 0, tipo: null };
let ultimoMinuto = null;
let ultimaData = null;

const linea = () => dati.linee[stato.linea];
const direzione = () => linea().direzioni[stato.direzione];

function durata(minuti) {
  if (minuti < 60) return `${minuti} min`;
  const resto = minuti % 60;
  return `${Math.floor(minuti / 60)} h${resto ? ` ${resto} min` : ""}`;
}

function quando(data, oggi) {
  if (data === aggiungiGiorni(oggi, 1)) return "domani";
  return formattaData(data, { weekday: "long", day: "numeric", month: "long" });
}

/** Fermate intermedie della linea, senza ripetizioni e senza capolinea. */
function zone(l) {
  const capolinea = new Set([l.direzioni[0].da, l.direzioni[0].a]);
  return [...new Set(l.direzioni.flatMap((d) => d.fermate))].filter((f) => !capolinea.has(f));
}

/* ---- Pulsanti: si ridisegnano solo quando cambia una scelta ---- */

function pulsanti(nome, voci, scelto) {
  for (const gruppo of document.querySelectorAll(`[data-scelta="${nome}"]`)) {
    if (gruppo.children.length !== voci.length) {
      gruppo.innerHTML = voci.map(() => '<button type="button"></button>').join("");
    }
    voci.forEach((voce, i) => {
      const b = gruppo.children[i];
      b.innerHTML = voce.html;
      b.dataset.valore = voce.valore;
      if (nome === "linea") b.dataset.linea = voce.codice;
      b.setAttribute("aria-pressed", voce.valore === scelto);
    });
  }
}

function disegnaScelte() {
  document.body.dataset.linea = linea().codice;
  pulsanti("linea", dati.linee.map((l, i) => ({
    valore: i, codice: l.codice,
    html: `<strong>${pulito(l.codice)}</strong><span>${pulito(l.nome)}</span><span class="zone">${pulito(zone(l).slice(0, 4).join(", "))}</span>`,
  })), stato.linea);
  pulsanti("direzione", linea().direzioni.map((d, i) => ({
    valore: i, html: d.id === "verso-magliano" ? "Verso Magliano" : "Verso Borghetto FS",
  })), stato.direzione);
  pulsanti("tipo", ["feriale", "sabato"].map((t) => ({ valore: t, html: NOMI_TIPO[t] })), stato.tipo);
}

/* ---- Adesso ---- */

function disegnaProssima(ora) {
  const d = direzione();
  const p = prossimaCorsa(dati, d, ora);
  const zoneLinea = `<p class="dati-linea">${pulito(d.da)} → ${pulito(d.a)}</p>`;
  // Chi aspetta più avanti deve sapere che un bus partito prima può ancora passare.
  const inViaggio = corseInCorso(corseDelGiorno(dati, d, ora.data), ora.minuti).filter((c) => partenza(c) < Math.floor(ora.minuti))
    .map((c) => `<p class="in-viaggio">Già in viaggio: bus delle ${c[0]}, al capolinea alle ${c.at(-1)}</p>`).join("");
  if (!p) {
    $("#prossima").innerHTML = `<p class="messaggio">Nessuna partenza da mostrare</p>
      <p>L'orario salvato non copre i prossimi giorni. Controlla sul <a href="${GESTORE}">sito del gestore</a>.</p>${zoneLinea}`;
    return;
  }
  const oggi = p.data === ora.data;
  const attesa = partenza(p.corsa) - Math.floor(ora.minuti);
  const testo = !oggi ? quando(p.data, ora.data) : attesa === 0 ? "in partenza adesso" : `tra ${durata(attesa)}`;
  const altre = corseDelGiorno(dati, d, p.data).filter((c) => partenza(c) > partenza(p.corsa)).map((c) => c[0]);
  const senzaCorse = tipoGiorno(ora.data, dati.eccezioni) === "festivo";
  const premessa = oggi ? "Prossima partenza"
    : senzaCorse ? "Oggi nessuna corsa. Si riparte" : "Oggi nessun'altra partenza. Si riparte";
  $("#prossima").innerHTML = `${inViaggio}<p>${premessa}</p>
    <p class="orario">${p.corsa[0]}</p>
    <p class="attesa">${testo}</p>
    ${zoneLinea}
    <p class="poi">${altre.length ? `Poi: ${altre.join(", ")}` : oggi ? "È l'ultima corsa di oggi." : "È l'unica corsa del giorno."}</p>`;
}

function disegnaPercorso(ora) {
  const d = direzione();
  const ultima = d.fermate.length - 1;
  const viaggi = corseInCorso(corseDelGiorno(dati, d, ora.data), ora.minuti)
    .map((corsa) => ({ corsa, pos: posizione(corsa, ora.minuti) }));
  // Con più bus in viaggio gli orari mostrati sono quelli del primo della fila.
  const primo = viaggi[0];
  const prossima = primo ? null : prossimaCorsa(dati, d, ora);
  const corsa = primo?.corsa ?? prossima?.corsa;
  const titolo = primo
    ? `In viaggio: corsa delle ${viaggi.map((v) => v.corsa[0]).join(" e delle ")}`
    : corsa ? `Corsa delle ${corsa[0]}` : "Percorso";

  const fermate = d.fermate.map((nome, i) => {
    const orario = corsa?.[i];
    const passata = primo && i <= primo.pos;
    const treni = nome === "Borghetto Stazione FS" ? `<small><a href="${pulito(TRENI)}">Tabellone treni</a></small>` : "";
    const lato = !corsa ? "" : orario ? `<time>${orario}</time>` : '<span class="salta">non ferma</span>';
    return `<li class="${passata ? "passata" : ""}"><span>${pulito(nome)}${treni}</span>${lato}</li>`;
  }).join("");
  const bus = viaggi.map((v) =>
    `<span class="bus" role="img" aria-label="Posizione stimata del bus delle ${v.corsa[0]}" style="top:calc(var(--passo) * ${(v.pos + 0.5).toFixed(3)})">🚌</span>`).join("");
  const nuovo = `<h2>${titolo}</h2>
    <div class="binario">
      <div class="barra"><div class="riempimento" style="height:${primo ? ((primo.pos / ultima) * 100).toFixed(2) : 0}%"></div></div>
      ${bus}<ol class="fermate">${fermate}</ol>
    </div>
    <p class="nota">${primo ? "Posizione stimata sugli orari programmati, non rilevata dal bus." : "Il bus compare qui quando una corsa è in viaggio."}</p>`;
  if ($("#percorso").dataset.html !== nuovo) {
    // Non toglie il fuoco al link dei treni quando si aggiorna la posizione.
    const fuoco = $("#percorso").contains(document.activeElement);
    $("#percorso").innerHTML = nuovo;
    $("#percorso").dataset.html = nuovo;
    if (fuoco) $("#percorso a")?.focus({ preventScroll: true });
  }
}

/* ---- Linee ---- */

function disegnaTabella(ora, scorri) {
  const d = direzione();
  const corse = d.corse[stato.tipo];
  const oggi = corseDelGiorno(dati, d, ora.data);
  const eOggi = oggi === corse;
  const inCorso = new Set(eOggi ? corseInCorso(corse, ora.minuti) : []);
  const successiva = eOggi ? corse.find((c) => partenza(c) >= Math.floor(ora.minuti) && !inCorso.has(c)) : null;
  const classe = (c) => inCorso.has(c) ? "in-corso" : c === successiva ? "prossima-corsa"
    : eOggi && partenza(c) < ora.minuti ? "passata" : "";
  const etichetta = (c) => inCorso.has(c) ? '<span class="etichetta">In corso</span>'
    : c === successiva ? '<span class="etichetta">Prossima</span>' : `<span class="nascosto">Corsa delle ${c[0]}</span>`;

  $("#nota-tabella").textContent = `${linea().codice}, ${linea().nome}: ${d.da} → ${d.a}. ${corse.length} ${corse.length === 1 ? "corsa" : "corse"}, `
    + (stato.tipo === "sabato" ? "sabato e giorni con orario del sabato." : "dal lunedì al venerdì non festivi.");
  const contenitore = $("#tabella");
  const sinistra = contenitore.scrollLeft;
  contenitore.innerHTML = `<table>
    <thead><tr><th scope="col">Fermata</th>${corse.map((c) => `<th scope="col" class="${classe(c)}">${etichetta(c)}</th>`).join("")}</tr></thead>
    <tbody>${d.fermate.map((f, i) => `<tr><th scope="row">${pulito(f)}</th>${corse.map((c) => `<td class="${classe(c)}">${c[i] ?? "–"}</td>`).join("")}</tr>`).join("")}</tbody>
  </table>`;
  const meta = contenitore.querySelector("thead .in-corso, thead .prossima-corsa");
  contenitore.scrollLeft = !scorri ? sinistra
    : meta ? meta.offsetLeft - contenitore.querySelector("th").offsetWidth - 16 : 0;
}

/* ---- Parti comuni ---- */

function disegnaTestata(ora) {
  const tipo = tipoGiorno(ora.data, dati.eccezioni);
  const m = Math.floor(ora.minuti);
  $("#ora").textContent = `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  const speciale = dati.eccezioni.some((e) => e.data === ora.data);
  $("#giorno").textContent = `${formattaData(ora.data, { weekday: "short", day: "numeric", month: "short" })}, `
    + (speciale ? `orario del ${tipo}` : tipo);
}

function disegnaAvvisi(ora) {
  const pezzi = avvisi.filter((a) => a.dal <= ora.data && ora.data <= a.al)
    .map((a) => `<p class="avviso"><strong>${pulito(a.titolo)}</strong>${pulito(a.testo)}</p>`);
  if (ora.data > dati.valido_al) {
    pezzi.unshift(`<p class="avviso grave" role="alert"><strong>Orario scaduto</strong>Questi orari valevano fino al ${formattaData(dati.valido_al, { day: "numeric", month: "long", year: "numeric" })}. Controlla quelli nuovi sul <a href="${GESTORE}">sito del gestore</a>.</p>`);
  }
  $("#avvisi").innerHTML = pezzi.join("");
}

function disegnaInfo() {
  $("#fonti").innerHTML = dati.linee.map((l) =>
    `<li><a href="${pulito(l.fonte.url)}">${pulito(l.codice)}, orario ufficiale (PDF)</a></li>`).join("");
  const breve = (d) => formattaData(d, { day: "2-digit", month: "2-digit", year: "numeric" });
  $("#piede").innerHTML = `<p><strong>Orari verificati il ${breve(dati.verificato_il)}</strong>, in vigore dal ${breve(dati.valido_dal)} al ${breve(dati.valido_al)}.</p>
    <p>Progetto indipendente. Attese e posizioni sono stime sugli orari programmati.</p>`;
}

/** Aggiorna tutto ciò che dipende dall'ora; il resto solo quando cambia il minuto. */
function aggiorna({ tutto = false, scorri = false } = {}) {
  const ora = adessoARoma(istante());
  const minuto = `${ora.data} ${Math.floor(ora.minuti)}`;
  disegnaPercorso(ora);
  if (!tutto && minuto === ultimoMinuto) return;
  ultimoMinuto = minuto;
  if (ora.data !== ultimaData) {
    // A inizio giornata la tabella torna sull'orario valido oggi.
    ultimaData = ora.data;
    stato.tipo = tipoGiorno(ora.data, dati.eccezioni) === "sabato" ? "sabato" : "feriale";
    disegnaScelte();
  }
  disegnaTestata(ora);
  disegnaAvvisi(ora);
  disegnaProssima(ora);
  disegnaTabella(ora, scorri);
}

function mostraScheda() {
  const scelta = SCHEDE.find((s) => `#${s}` === location.hash) ?? "adesso";
  for (const s of SCHEDE) {
    $(`#${s}`).hidden = s !== scelta;
    const link = $(`.schede a[href="#${s}"]`);
    if (s === scelta) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  scrollTo(0, 0);
  if (dati) aggiorna({ tutto: true, scorri: true });
}

document.addEventListener("click", (evento) => {
  const b = evento.target.closest("[data-scelta] button");
  if (!b) return;
  const nome = b.parentElement.dataset.scelta;
  stato[nome] = nome === "tipo" ? b.dataset.valore : Number(b.dataset.valore);
  disegnaScelte();
  aggiorna({ tutto: true, scorri: true });
});
addEventListener("hashchange", mostraScheda);
document.addEventListener("visibilitychange", () => { if (dati && !document.hidden) aggiorna(); });
mostraScheda();

try {
  [dati, avvisi] = await Promise.all([caricaOrari(), caricaAvvisi()]);
  if (new URLSearchParams(location.search).get("debug") === "1") {
    istante = attivaSimulatore($("#debug"), () => aggiorna({ tutto: true, scorri: true }));
  }
  disegnaInfo();
  aggiorna({ tutto: true, scorri: true });
  setInterval(aggiorna, 1000);
} catch (errore) {
  console.error(errore);
  dati = null;
  $("#avvisi").innerHTML = `<p class="avviso grave" role="alert"><strong>Orari non disponibili</strong>Non riesco a caricare gli orari. Controlla la connessione e ricarica la pagina, oppure consulta il <a href="${GESTORE}">sito del gestore</a>.</p>`;
  for (const s of ["adesso", "linee"]) $(`#${s}`).replaceChildren();
}
