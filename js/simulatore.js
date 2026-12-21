// Barra del simulatore, solo per il debug con ?debug=1.
import { inTesto } from "./componenti.js";

const INIZIO = 345, FINE = 1160;
const SCENE = [
  [423.5, "TU257", "andata", "FS"], [452, "TU255", "andata", "A+B"], [491, "TU256", "ritorno", "FS+B"],
  [860, "TU255", "ritorno", "A+B"], [1050, "TU257", "andata", "FS"],
];
const $ = (id) => document.getElementById(id);
const conSecondi = (min) => `${inTesto(min)}:${String(Math.floor((min * 60) % 60)).padStart(2, "0")}`;

export function creaSimulatore({ aggiorna, vaiA }) {
  const sim = { attivo: false, minuti: SCENE[0][0], tipo: "feriale", velocita: 5, timer: null, ultimo: 0 };

  function disegna() {
    $("sim-clock-readout").textContent = conSecondi(sim.minuti);
    $("sim-time-slider").value = sim.minuti;
    $("sim-play-label").textContent = sim.timer ? "Pausa" : "Avvia";
    const segna = (classe, attivo) => document.querySelectorAll(classe).forEach((b) => {
      const si = attivo(b);
      b.classList.toggle("bg-active", si);
      b.classList.toggle("text-white", si);
      b.classList.toggle("text-amber-950", !si);
    });
    segna(".sim-speed-btn", (b) => Number(b.dataset.speed) === sim.velocita);
    segna(".sim-day-btn", (b) => b.dataset.simday === sim.tipo);
  }
  function mostra() { sim.attivo = true; disegna(); aggiorna(); }
  function ferma() { clearInterval(sim.timer); sim.timer = null; }
  function avvia() {
    ferma();
    sim.ultimo = performance.now();
    sim.timer = setInterval(() => {
      const ora = performance.now();
      sim.minuti += ((ora - sim.ultimo) / 60000) * sim.velocita;
      sim.ultimo = ora;
      if (sim.minuti > FINE) sim.minuti = INIZIO;
      mostra();
    }, 250);
  }

  $("sim-toolbar").classList.remove("hidden");
  $("sim-inizio").textContent = inTesto(INIZIO);
  $("sim-fine").textContent = inTesto(FINE);
  $("sim-scene").innerHTML = SCENE.map(([min, , , nome], i) =>
    `<button type="button" data-azione="jumpSimScene" data-valore="${i}" class="shrink-0 px-2.5 py-1 rounded-md border border-amber-300 bg-white hover:bg-amber-100 text-[11px] font-semibold text-amber-950 tabular transition">${inTesto(min)} · ${nome}</button>`).join("");
  $("sim-time-slider").addEventListener("input", (e) => { sim.minuti = Number(e.target.value); mostra(); });
  disegna();

  sim.azioni = {
    toggleSimPlay() { if (sim.timer) ferma(); else avvia(); mostra(); },
    setSimSpeed(v) { sim.velocita = Number(v); disegna(); },
    setSimDayType(t) { sim.tipo = t; mostra(); },
    jumpSimScene(i) {
      const [min, linea, verso] = SCENE[i];
      Object.assign(sim, { minuti: min, tipo: "feriale", attivo: true });
      vaiA(linea, verso);
      mostra();
    },
    resetToRealTime() { ferma(); sim.attivo = false; disegna(); aggiorna(); },
    closeSimToolbar() { ferma(); sim.attivo = false; $("sim-toolbar").classList.add("hidden"); aggiorna(); },
  };
  return sim;
}
