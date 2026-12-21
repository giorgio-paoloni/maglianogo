// Solo per il debug, con ?debug=1: orologio finto a velocità variabile.
import { adessoARoma } from "./calendario.js";

export function attivaSimulatore(modulo, aggiorna) {
  let reale = Date.now(), finto = reale, velocita = 1;
  const adesso = () => new Date(finto + (Date.now() - reale) * velocita);
  modulo.hidden = false;
  modulo.innerHTML = `<strong>Simulatore</strong>
    <input type="datetime-local" aria-label="Data e ora simulate">
    ${[1, 5, 15, 60].map((v) => `<button type="button" value="${v}">${v}x</button>`).join("")}`;
  modulo.addEventListener("change", (e) => {
    if (!e.target.value) return;
    // Interpreta il valore come ora di Roma, correggendo lo scarto dal fuso UTC.
    const comeUTC = Date.parse(`${e.target.value}Z`);
    const roma = adessoARoma(new Date(comeUTC));
    const scarto = Date.parse(`${roma.data}T00:00Z`) + roma.minuti * 60000 - comeUTC;
    finto = comeUTC - scarto;
    reale = Date.now();
    aggiorna();
  });
  modulo.addEventListener("click", (e) => {
    if (!e.target.value || e.target.type !== "button") return;
    finto = adesso().getTime();
    reale = Date.now();
    velocita = Number(e.target.value);
  });
  modulo.addEventListener("submit", (e) => e.preventDefault());
  return adesso;
}
