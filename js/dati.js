async function leggi(percorso) {
  const risposta = await fetch(new URL(percorso, import.meta.url), { cache: "no-cache" });
  if (!risposta.ok) throw new Error(`${percorso}: ${risposta.status}`);
  return risposta.json();
}

export const caricaOrari = () => leggi("../data/orari.json");

// Gli avvisi sono un di più: se mancano, gli orari devono funzionare lo stesso.
export const caricaAvvisi = () => leggi("../data/avvisi.json").catch(() => []);
