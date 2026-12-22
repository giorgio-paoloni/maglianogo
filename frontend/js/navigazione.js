// Tasto Indietro: chiude la finestra, poi torna da una scheda ad "adesso", poi si esce.
// La cronologia ha quindi al massimo tre voci, qualunque sia il giro fatto nell'app.
const BASE = { scheda: "adesso", modale: null };
const livello = (s) => Number(s.scheda !== BASE.scheda) + Number(Boolean(s.modale));

export function creaNavigazione(applica, storia = history, finestra = globalThis) {
  let attesa = null; // destinazione, mentre il browser sta tornando indietro
  const attuale = () => ({ ...BASE, ...storia.state });
  storia.scrollRestoration = "manual";
  finestra.addEventListener("popstate", () => {
    if (attesa) storia.replaceState(attesa, "");
    attesa = null;
    applica(attuale());
  });
  // Dopo un ricaricamento si resta sulla scheda, senza riaprire la finestra.
  storia.replaceState({ ...attuale(), modale: null }, "");
  return {
    attuale,
    vai(destinazione = {}) {
      if (attesa) return; // evita che un doppio tocco faccia uscire dal sito
      const nuova = { ...BASE, ...destinazione };
      const salto = livello(nuova) - livello(attuale());
      if (salto < 0) {
        attesa = nuova;
        storia.go(salto);
        return;
      }
      if (salto === 2) storia.pushState({ ...nuova, modale: null }, "");
      storia[salto ? "pushState" : "replaceState"](nuova, "");
      applica(nuova);
    },
  };
}
