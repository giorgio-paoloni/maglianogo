async function leggi(percorso) {
  const risposta = await fetch(new URL(percorso, import.meta.url), { cache: "no-cache" });
  if (!risposta.ok) throw new Error(`${percorso}: ${risposta.status}`);
  // "salvati": risposta del service worker senza aver potuto controllare in rete.
  return { contenuto: await risposta.json(), salvati: risposta.headers.has("X-Copia-Salvata") };
}

// Il resto è un di più: se manca (null), gli orari devono funzionare lo stesso.
const facoltativo = (percorso) => leggi(percorso).then((r) => r.contenuto).catch(() => null);

/** Tutto quello che serve per disegnare l'app. */
export async function caricaDati() {
  const [orari, info, avvisi, treni] = await Promise.all([
    leggi("../data/orari.json"), facoltativo("../data/linee.json"), facoltativo("../data/avvisi.json"),
    facoltativo("../data/treni.json"),
  ]);
  return { orari: orari.contenuto, info, avvisi, treni, salvati: orari.salvati };
}

/** Unisce i dati appena letti a quelli in uso: quello che manca resta com'era. null se non cambia nulla. */
export function novita(inUso, letti) {
  const uniti = { orari: letti.orari, info: letti.info ?? inUso?.info ?? null, avvisi: letti.avvisi ?? inUso?.avvisi ?? [], treni: letti.treni ?? inUso?.treni ?? null };
  return inUso && JSON.stringify(uniti) === JSON.stringify(inUso) ? null : uniti;
}

// Servono solo per la mappa e la fermata più vicina: si leggono quando qualcuno le apre.
export const caricaCoordinate = () => leggi("../data/fermate.json").then((r) => r.contenuto);
export const caricaPercorsi = () => leggi("../data/percorsi.json").then((r) => r.contenuto);
