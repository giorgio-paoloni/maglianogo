import { aggiungiGiorni, inVigore, tipoGiorno } from "./calendario.js";

export function inMinuti(orario) {
  const [h, m] = orario.split(":").map(Number);
  return h * 60 + m;
}

export const partenza = (corsa) => inMinuti(corsa[0]);

/** Corse di una direzione in una data: nessuna nei festivi o fuori dalla validità. */
export function corseDelGiorno(dati, direzione, data) {
  if (!inVigore(dati, data)) return [];
  return direzione.corse[tipoGiorno(data, dati.eccezioni)] ?? [];
}

/** Prima partenza da adesso in poi, anche nei giorni successivi; null se l'orario scade prima. */
export function prossimaCorsa(dati, direzione, { data, minuti }) {
  let giorno = data < dati.valido_dal ? dati.valido_dal : data;
  let da = giorno === data ? Math.floor(minuti) : 0;
  while (giorno <= dati.valido_al) {
    const corsa = corseDelGiorno(dati, direzione, giorno).find((c) => partenza(c) >= da);
    if (corsa) return { data: giorno, corsa };
    giorno = aggiungiGiorni(giorno, 1);
    da = 0;
  }
  return null;
}

/** Corsa come elenco di passaggi: le fermate saltate non compaiono, `riga` è la posizione in tabella. */
export function passaggi(direzione, corsa) {
  return corsa.flatMap((ora, riga) => (ora ? [{ riga, fermata: direzione.fermate[riga], ora, min: inMinuti(ora) }] : []));
}

/** Prossimo passaggio utile per partire: una corsa che ripassa dalla fermata conta una volta sola. */
export function prossimoPassaggio(passaggi, fermata, minuti) {
  return passaggi.slice(0, -1).find((p) => p.fermata === fermata && p.min >= Math.floor(minuti)) ?? null;
}

/** Dove salire e scendere per andare da una fermata all'altra con questa corsa; null se non è possibile. */
export function tragitto(passaggi, da, a, minuti = 0) {
  for (const [i, sali] of passaggi.entries()) {
    if (sali.fermata !== da || sali.min < Math.floor(minuti)) continue;
    const scendi = passaggi.slice(i + 1).find((p) => p.fermata === a);
    if (scendi) return { sali, scendi };
  }
  return null;
}

/**
 * Viaggio da una fermata. Con una destinazione vale tragitto(); senza, il prossimo passaggio
 * e la fermata più avanti a cui porta. Sono esclusi i bus che lì finiscono la corsa.
 */
export function viaggio(passaggi, da, a, minuti = 0) {
  if (a) return tragitto(passaggi, da, a, minuti);
  const sali = prossimoPassaggio(passaggi, da, minuti);
  const scendi = sali && passaggi.slice(passaggi.indexOf(sali) + 1).filter((p) => p.fermata !== da).at(-1);
  return scendi ? { sali, scendi } : null;
}

/** Stima di dove si trova il bus in base ai soli orari; null se la corsa non è in viaggio. */
export function statoBus(passaggi, minuti) {
  const inizio = passaggi[0].min, fine = passaggi.at(-1).min;
  if (minuti < inizio || minuti >= fine) return null;
  const tratto = passaggi.findIndex((p) => p.min > minuti) - 1;
  const da = passaggi[tratto], a = passaggi[tratto + 1];
  return {
    tratto, da, a,
    percTratto: ((minuti - da.min) / (a.min - da.min)) * 100,
    percTotale: Math.round(((minuti - inizio) / (fine - inizio)) * 100),
    attesa: Math.ceil(a.min - minuti),
  };
}
