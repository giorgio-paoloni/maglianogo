// Tasto Indietro: da una scheda o da una finestra si torna ad "adesso", poi si esce.
// La cronologia ha quindi al massimo due voci: la base e, sopra, dove si trova l'utente.
const BASE = { scheda: "adesso", modale: null };
const eBase = (s) => s.scheda === BASE.scheda && !s.modale;

export function creaNavigazione(applica, storia = history, finestra = globalThis) {
  let tornando = false;
  const attuale = () => ({ ...BASE, ...storia.state });
  storia.scrollRestoration = "manual";
  finestra.addEventListener("popstate", () => {
    tornando = false;
    applica(attuale());
  });
  // Dopo un ricaricamento si resta sulla scheda, senza riaprire la finestra.
  storia.replaceState({ ...attuale(), modale: null }, "");
  return {
    attuale,
    vai(destinazione = {}) {
      if (tornando) return;
      const nuova = { ...BASE, ...destinazione };
      if (eBase(nuova) && !eBase(attuale())) {
        tornando = true; // evita che un doppio tocco faccia uscire dal sito
        storia.back();
        return;
      }
      if (!eBase(nuova)) storia[eBase(attuale()) ? "pushState" : "replaceState"](nuova, "");
      applica(nuova);
    },
  };
}
