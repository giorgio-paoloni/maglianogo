// Date come stringhe "AAAA-MM-GG", orari come minuti dalla mezzanotte.

const FUSO = "Europe/Rome";
const FESTE_FISSE = new Set([
  "01-01", "01-06", "04-25", "05-01", "06-02", "08-15",
  "10-04", // San Francesco, di nuovo festivo dal 2026
  "11-01", "12-08", "12-25", "12-26",
]);

const formato = new Intl.DateTimeFormat("en-GB", {
  timeZone: FUSO, hourCycle: "h23",
  year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit",
});

/** Data e minuti (con i secondi come frazione) a Magliano, qualunque sia il fuso del dispositivo. */
export function adessoARoma(istante = new Date()) {
  const p = Object.fromEntries(formato.formatToParts(istante).map((x) => [x.type, x.value]));
  return {
    data: `${p.year}-${p.month}-${p.day}`,
    minuti: Number(p.hour) * 60 + Number(p.minute) + Number(p.second) / 60,
  };
}

const inUTC = (data) => new Date(`${data}T00:00:00Z`);

export function aggiungiGiorni(data, n) {
  const d = inUTC(data);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function formattaData(data, opzioni) {
  return inUTC(data).toLocaleDateString("it-IT", { ...opzioni, timeZone: "UTC" });
}

export function pasqua(anno) {
  // Algoritmo gregoriano anonimo (Meeus/Jones/Butcher)
  const a = anno % 19, b = Math.floor(anno / 100), c = anno % 100;
  const e = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - e - (c % 4)) % 7;
  const m = Math.floor((a + 11 * e + 22 * l) / 451);
  const n = e + l - 7 * m + 114;
  return `${anno}-${String(Math.floor(n / 31)).padStart(2, "0")}-${String((n % 31) + 1).padStart(2, "0")}`;
}

/** "feriale", "sabato" o "festivo". Le eccezioni in orari.json prevalgono. */
export function tipoGiorno(data, eccezioni = []) {
  const eccezione = eccezioni.find((e) => e.data === data);
  if (eccezione) return eccezione.tipo;
  const settimana = inUTC(data).getUTCDay();
  const pasquetta = aggiungiGiorni(pasqua(Number(data.slice(0, 4))), 1);
  if (settimana === 0 || FESTE_FISSE.has(data.slice(5)) || data === pasquetta) return "festivo";
  return settimana === 6 ? "sabato" : "feriale";
}

export const inVigore = (dati, data) => data >= dati.valido_dal && data <= dati.valido_al;

/**
 * Orari validi in una data e, se già caricati, quelli che li sostituiranno.
 * "prossimo" vale dal suo primo giorno e conta solo se una persona l'ha verificato.
 */
export function scegliPeriodo(orari, data) {
  const { prossimo, ...primo } = orari;
  if (!prossimo?.valido_al || !prossimo.verificato_il) return { attivo: primo, successivo: null };
  const secondo = { ...primo, ...prossimo };
  if (data >= prossimo.valido_dal) return { attivo: secondo, successivo: null };
  const vigilia = aggiungiGiorni(prossimo.valido_dal, -1);
  return { attivo: { ...primo, valido_al: primo.valido_al < vigilia ? primo.valido_al : vigilia }, successivo: secondo };
}
