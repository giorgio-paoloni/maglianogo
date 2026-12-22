async function leggi(percorso) {
  const risposta = await fetch(new URL(percorso, import.meta.url), { cache: "no-cache" });
  if (!risposta.ok) throw new Error(`${percorso}: ${risposta.status}`);
  // "salvati": risposta del service worker senza aver potuto controllare in rete.
  return { contenuto: await risposta.json(), salvati: risposta.headers.has("X-Copia-Salvata") };
}

export const caricaOrari = () => leggi("../data/orari.json");

// Gli avvisi sono un di più: se mancano, gli orari devono funzionare lo stesso.
export const caricaAvvisi = () => leggi("../data/avvisi.json").then((r) => r.contenuto).catch(() => []);

// Servono solo per la mappa e la fermata più vicina: si leggono quando qualcuno le apre.
export const caricaCoordinate = () => leggi("../data/fermate.json").then((r) => r.contenuto);
export const caricaPercorsi = () => leggi("../data/percorsi.json").then((r) => r.contenuto);
