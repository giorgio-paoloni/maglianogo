// Treni della stazione: da treni.json, dove ogni treno ha già scritto in quali giorni circola.
import { aggiungiGiorni } from "./calendario.js";

const GIORNO = 86400000;
const inMinuti = (ora) => Number(ora.slice(0, 2)) * 60 + Number(ora.slice(3));

/** Treni di un giorno in un verso ("partenze" o "arrivi"), in ordine d'orario; null fuori dal periodo coperto. */
export function treniDelGiorno(dati, verso, data) {
  if (!dati || data < dati.valido_dal || data > dati.valido_al) return null;
  const n = Math.round((Date.parse(data) - Date.parse(dati.valido_dal)) / GIORNO);
  return dati[verso].filter((t) => dati.calendari[t.calendario].giorni[n] === "1")
    .map((t) => ({ ...t, min: inMinuti(t.ora) })).sort((a, b) => a.min - b.min);
}

/** Treni ancora da passare oggi o, se sono finiti, quelli di domani; null se l'orario non copre la data. */
export function prossimiTreni(dati, verso, { data, minuti }) {
  const oggi = treniDelGiorno(dati, verso, data);
  if (!oggi) return null;
  const elenco = oggi.filter((t) => t.min >= Math.floor(minuti));
  if (elenco.length) return { oggi: true, elenco };
  const domani = treniDelGiorno(dati, verso, aggiungiGiorni(data, 1));
  return domani?.length ? { oggi: false, elenco: domani } : null;
}
