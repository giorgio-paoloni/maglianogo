// Dove si trova un bus lungo la strada, in base ai soli orari.
import { distanza } from "./vicino.js";

/** Punti [lat, lon] di un tracciato "encoded polyline" a 5 decimali. */
export function decodifica(testo) {
  const punti = [], valori = [0, 0];
  for (let i = 0; i < testo.length;) {
    for (const asse of [0, 1]) {
      let n = 0, spostamento = 0, b;
      do {
        b = testo.charCodeAt(i++) - 63;
        n |= (b & 31) << spostamento;
        spostamento += 5;
      } while (b >= 32);
      valori[asse] += n & 1 ? ~(n >> 1) : n >> 1;
    }
    punti.push([valori[0] / 1e5, valori[1] / 1e5]);
  }
  return punti;
}

/** Prepara un percorso: i punti e, per ogni riga della tabella, i metri dalla partenza. */
export function preparaPercorso(percorso) {
  const punti = decodifica(percorso.tracciato);
  const metri = [0];
  for (let i = 1; i < punti.length; i++) metri.push(metri[i - 1] + distanza(punti[i - 1], punti[i]));
  const lungo = (posizione) => {
    const i = Math.min(Math.floor(posizione), punti.length - 2);
    return metri[i] + (posizione - i) * (metri[i + 1] - metri[i]);
  };
  return { ...percorso, punti, metri, righe: percorso.posizioni.map((p) => (p === null ? null : lungo(p))) };
}

/** Percorso di una corsa: stessa linea, stesso verso, stesse fermate servite; null se non c'è. */
export function percorsoDi(percorsi, { linea, direzione, orari }) {
  return percorsi.find((p) => p.linea === linea && p.verso === direzione.id
    && p.fermate.length === direzione.fermate.length && p.fermate.every((f, i) => f === direzione.fermate[i])
    && p.righe.every((r, i) => (r === null) === (orari[i] === null))) ?? null;
}

/** Fermate servite dai percorsi dati, una volta sola per palina. */
export function fermateDi(percorsi) {
  const viste = new Map();
  for (const p of percorsi) p.paline.forEach((punto, i) => { if (punto) viste.set(`${p.fermate[i]} ${punto}`, { nome: p.fermate[i], punto }); });
  return [...viste.values()];
}

/** Nomi delle fermate dove i percorsi dati cominciano o finiscono. */
export const capolineaDi = (percorsi) => new Set(percorsi.flatMap((p) => [p.fermate[0], p.fermate.at(-1)]));

/** Punto [lat, lon] a una certa distanza dalla partenza. */
export function puntoA({ punti, metri }, distanzaPercorsa) {
  const fine = metri.length - 1;
  if (distanzaPercorsa >= metri[fine]) return punti[fine];
  const i = Math.max(0, metri.findIndex((m) => m > distanzaPercorsa) - 1);
  const u = (distanzaPercorsa - metri[i]) / (metri[i + 1] - metri[i] || 1);
  return [0, 1].map((k) => punti[i][k] + u * (punti[i + 1][k] - punti[i][k]));
}

/** Posizione stimata: tra due fermate il bus avanza a velocità costante. `stato` viene da statoBus. */
export function posizioneBus(percorso, stato) {
  const da = percorso.righe[stato.da.riga], a = percorso.righe[stato.a.riga];
  return puntoA(percorso, da + (stato.percTratto / 100) * (a - da));
}
