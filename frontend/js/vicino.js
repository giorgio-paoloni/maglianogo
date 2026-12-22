// Fermata più vicina. La posizione resta sul dispositivo: si legge solo se la si attiva e non si salva.

const RAGGIO_TERRA = 6371000;
const LONTANO = 10000; // oltre 10 km nessuna fermata è "vicina"
const DEVIAZIONE = 500; // metri in più accettabili per avere un bus verso la destinazione scelta

/** Metri in linea d'aria tra due punti [lat, lon]. */
export function distanza([lat1, lon1], [lat2, lon2]) {
  const rad = Math.PI / 180;
  const x = (lon2 - lon1) * rad * Math.cos(((lat1 + lat2) / 2) * rad);
  const y = (lat2 - lat1) * rad;
  return Math.hypot(x, y) * RAGGIO_TERRA;
}

/** Fermate dalla più vicina; una fermata con più paline conta per la palina più vicina. */
export function piuVicine(punto, coordinate, nomi) {
  return nomi.filter((n) => coordinate[n])
    .map((nome) => ({ nome, metri: Math.min(...coordinate[nome].map((p) => distanza(punto, p))) }))
    .sort((a, b) => a.metri - b.metri);
}

/**
 * Fermata da proporre: la più vicina con bus per la destinazione, se è poco più lontana
 * della più vicina in assoluto. Chi è già alla destinazione parte da lì.
 */
export function daProporre(vicine, destinazione, ciArriva) {
  const [prima] = vicine;
  if (prima.nome === destinazione) return prima;
  if (!destinazione) return prima;
  const utile = vicine.find((f) => ciArriva(f.nome));
  return utile && utile.metri <= prima.metri + DEVIAZIONE ? utile : prima;
}

export const troppoLontano = (metri) => metri > LONTANO;

export function inMetri(metri) {
  if (metri < 1000) return `${Math.max(10, Math.round(metri / 10) * 10)} m`;
  return `${(metri / 1000).toLocaleString("it-IT", { maximumFractionDigits: metri < 10000 ? 1 : 0 })} km`;
}

/** Posizione attuale: { punto, precisione } oppure un errore con il testo da mostrare. */
export function trovaPosizione() {
  return new Promise((ok, no) => {
    if (!navigator.geolocation) return no(new Error("Questo browser non può leggere la posizione. Scegli la fermata dall'elenco."));
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => ok({ punto: [coords.latitude, coords.longitude], precisione: coords.accuracy }),
      (e) => no(Object.assign(new Error(e.code === 1
        ? "La posizione è disattivata per questo sito. Puoi attivarla nelle impostazioni del telefono o scegliere la fermata dall'elenco."
        : "Non riesco a trovare la tua posizione. Riprova o scegli la fermata dall'elenco."), { negata: e.code === 1 })),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    );
  });
}
