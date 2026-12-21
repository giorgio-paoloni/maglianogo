import { aggiungiGiorni, inVigore, tipoGiorno } from "./calendario.js";

export function inMinuti(orario) {
  const [h, m] = orario.split(":").map(Number);
  return h * 60 + m;
}

export const partenza = (corsa) => inMinuti(corsa[0]);
export const arrivo = (corsa) => inMinuti(corsa.at(-1));

/** Corse di una direzione in una data: nessuna nei festivi o fuori dalla validità. */
export function corseDelGiorno(dati, direzione, data) {
  if (!inVigore(dati, data)) return [];
  return direzione.corse[tipoGiorno(data, dati.eccezioni)] ?? [];
}

export function corseInCorso(corse, minuti) {
  return corse.filter((c) => partenza(c) <= minuti && minuti < arrivo(c));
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

/**
 * Posizione stimata, in "fermate" dal capolinea: 1.5 è a metà fra la seconda e
 * la terza. Null se il bus non è in viaggio. Le fermate saltate non contano.
 */
export function posizione(corsa, minuti) {
  if (minuti < partenza(corsa) || minuti >= arrivo(corsa)) return null;
  const passaggi = corsa.flatMap((o, i) => (o ? [{ i, t: inMinuti(o) }] : []));
  const k = passaggi.findIndex((p) => p.t > minuti);
  const a = passaggi[k - 1], b = passaggi[k];
  return a.i + ((minuti - a.t) / (b.t - a.t)) * (b.i - a.i);
}
