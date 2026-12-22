// Pezzi di HTML e formattazione condivisi dalle schede. Il markup è quello del prototipo.

export const pulito = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function inTesto(minuti) {
  const m = Math.floor(minuti);
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

export function attesa(minuti) {
  const m = Math.max(0, Math.ceil(minuti));
  if (m === 0) return "ora";
  if (m < 60) return `tra ~${m} min`;
  return m % 60 ? `tra ~${Math.floor(m / 60)}h ${m % 60}m` : `tra ~${m / 60}h`;
}

export function trasparente(hex, alfa) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `rgba(${r}, ${g}, ${b}, ${alfa})`;
}

// Nomi, colori e testi di linee e fermate arrivano da linee.json: qui si applicano soltanto.
let info = {};
export function usaInfo(nuove) { info = nuove ?? {}; }

const SENZA_ASPETTO = { colore: "#52525B" };
export const aspetto = (codice) => ({ ...SENZA_ASPETTO, ...info.linee?.[codice] });
/** Nomi delle linee ("Linea A"), dagli orari in vigore. */
let nomiLinee = {};
export function usaLinee(linee) { nomiLinee = Object.fromEntries(linee.map((l) => [l.codice, l.nome])); }
export const nomeLinea = (codice) => nomiLinee[codice] ?? codice;
export const nomeVerso = (id) => info.versi?.[id] ?? id;
export const inEvidenza = () => info.in_evidenza ?? [];
export const tragittoIniziale = () => info.tragitto_iniziale ?? {};

const fermata = (f) => info.fermate?.[f] ?? {};
export const nomeBreve = (f) => fermata(f).breve ?? f;
export const nomeCapolinea = (f) => fermata(f).capolinea ?? nomeBreve(f);
export const nomeEsteso = (f) => [fermata(f).comune ?? info.comune, f].filter(Boolean).join(" / ");
/** Tabellone dei treni della fermata, se è una stazione. */
export const treni = (f) => fermata(f).treni;

/** Nome della linea con il codice accanto: il codice serve per ritrovarla negli orari ufficiali. */
export const conCodice = (codice) => nomeLinea(codice) === codice ? pulito(codice)
  : `<span>${pulito(nomeLinea(codice))}</span> <small>${pulito(codice)}</small>`;
export const targa = (codice) =>
  `<span class="targa" style="background:${aspetto(codice).colore}">${conCodice(codice)}</span>`;

/**
 * Corsa intera in orizzontale: solo i capolinea e il bus stimato. `mia` è il passaggio alla fermata
 * di chi guarda: ha un segnaposto rosso e il nome. Riempimento e bus seguono la variabile --p, che si aggiorna con avanza().
 */
export function barraCorsa({ id, linea, passaggi }, minuti, mia) {
  const [prima, ultima] = [passaggi[0], passaggi.at(-1)];
  const posto = (p) => (((p.min - prima.min) / (ultima.min - prima.min)) * 100).toFixed(2);
  // Il nome scorre insieme al segnaposto ma resta sempre dentro la scheda.
  const qui = mia ? `<span class="mp-mia" style="--q:${posto(mia)}"><span class="mp-mia-nome"><small>La tua fermata</small><strong>${pulito(nomeBreve(mia.fermata))}</strong></span></span>` : "";
  return `${qui}<span class="mp-tratta" data-corsa="${pulito(id)}" style="--c:${aspetto(linea).colore}">
      <span class="mp-fatta"></span>
      ${[...new Set([prima, ultima, mia])].filter(Boolean).map((p) => `<span class="mp-fermata${p.min <= minuti ? " mp-superata" : ""}${p === mia ? " mp-scelta" : ""}" style="left:${posto(p)}%"></span>`).join("")}
      <span class="mp-mezzo" aria-hidden="true">🚌</span></span>
    <span class="mp-capolinea"><span><strong class="tabular">${prima.ora}</strong> ${pulito(nomeCapolinea(prima.fermata))}</span><span><strong class="tabular">${ultima.ora}</strong> ${pulito(nomeCapolinea(ultima.fermata))}</span></span>`;
}

/** Sposta il bus della barra senza ridisegnarla, così il movimento è continuo. */
export function avanza(contenitore, { id, passaggi }, minuti) {
  const parte = ((minuti - passaggi[0].min) / (passaggi.at(-1).min - passaggi[0].min)) * 100;
  contenitore.querySelector(`[data-corsa="${CSS.escape(id)}"]`)?.style.setProperty("--p", Math.min(100, Math.max(0, parte)).toFixed(3));
}

export const linkTreni = (f, classi = "mt-2 pt-2 border-t border-hairline/70") => `
  <div class="${classi} flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11px] text-muted">
    <span class="truncate">🚆 <strong class="text-ink">Treni FL1:</strong> partenze e ritardi</span>
    <a href="${pulito(treni(f))}" target="_blank" rel="noopener noreferrer" class="font-semibold text-ink underline shrink-0">Tabellone RFI ↗</a>
  </div>`;

export const barra = (perc, colore) =>
  `<div class="h-full rounded-full transition-all duration-300" style="width:${perc}%; background:${colore};"></div>`;

/** Tratta verticale di una corsa. `bus` è la posizione stimata (statoBus), se è in viaggio. */
export function tratta({ passaggi, bus, colore, scheda }) {
  return passaggi.map((p, i) => {
    const ultima = i === passaggi.length - 1;
    const superata = Boolean(bus && (i < bus.tratto || (i === bus.tratto && bus.percTratto > 0)));
    const successiva = Boolean(bus && i === bus.tratto + 1);
    let segmento = "";
    if (!ultima) {
      const pieno = !bus || i > bus.tratto ? 0 : i < bus.tratto ? 100 : bus.percTratto;
      const segnaposto = bus?.tratto === i
        ? `<div class="metro-bus-dot absolute left-1/2 -translate-x-1/2 -translate-y-1/2 z-20" style="top:${pieno.toFixed(2)}%; background:${colore};" title="Posizione stimata del bus">🚌</div>` : "";
      segmento = `<div class="absolute left-1/2 -translate-x-1/2 z-0" style="top:16px; bottom:-16px; width:6px; background:${trasparente(colore, 0.24)};">
        <div class="w-full transition-all duration-300" style="height:${pieno.toFixed(2)}%; background:${colore};"></div>${segnaposto}</div>`;
    }
    return `<div class="relative flex items-stretch gap-3">
      <div class="relative w-7 shrink-0 flex justify-center">${segmento}<span class="relative z-10 mt-[9px] w-[14px] h-[14px] rounded-full shrink-0" style="background:${superata ? colore : "#FFFFFF"}; border:${successiva ? 3.5 : 2.5}px solid ${colore};"></span></div>
      <div class="flex-1 min-w-0 ${ultima ? "" : "pb-4"}">${scheda(p, { superata, successiva })}</div>
    </div>`;
  }).join("");
}
