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

const SENZA_ASPETTO = { colore: "#52525B", etichetta: "", zone: "" };
export const aspetto = (codice) => ({ ...SENZA_ASPETTO, ...info.linee?.[codice] });
export const nomeVerso = (id) => info.versi?.[id] ?? id;
export const inEvidenza = () => info.in_evidenza ?? [];
export const tragittoIniziale = () => info.tragitto_iniziale ?? {};

const fermata = (f) => info.fermate?.[f] ?? {};
export const nomeBreve = (f) => fermata(f).breve ?? f;
export const nomeCapolinea = (f) => fermata(f).capolinea ?? nomeBreve(f);
export const nomeEsteso = (f) => [fermata(f).comune ?? info.comune, f].filter(Boolean).join(" / ");
/** Tabellone dei treni della fermata, se è una stazione. */
export const treni = (f) => fermata(f).treni;

export const targa = (codice, piccola = false) =>
  `<span class="${piccola ? "text-[10px]" : "text-[11px]"} font-bold px-1.5 py-0.5 rounded text-white shrink-0" style="background:${aspetto(codice).colore}">${pulito(codice)}</span>`;

export const linkTreni = (f, classi = "mt-2 pt-2 border-t border-hairline/70") => `
  <div class="${classi} flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11px] text-muted">
    <span class="truncate">🚆 <strong class="text-ink">Treni FL1:</strong> partenze e ritardi</span>
    <a href="${pulito(treni(f))}" target="_blank" rel="noopener noreferrer" class="font-semibold text-ink underline shrink-0">Tabellone RFI ↗</a>
  </div>`;

export const barra = (perc, colore) =>
  `<div class="h-full rounded-full transition-all duration-300" style="width:${perc}%; background:${colore};"></div>`;

/**
 * Tratta verticale continua. `vivi` sono i bus in viaggio nella direzione: il
 * primo determina riempimento e fermate superate, gli altri hanno solo il segnaposto.
 */
export function tratta({ passaggi, vivi, colore, modale = false, scheda }) {
  const primo = vivi[0];
  const [centro, spessore] = modale ? [16, 6] : [22, 8];
  return passaggi.map((p, i) => {
    const ultima = i === passaggi.length - 1;
    const superata = Boolean(primo && (i < primo.tratto || (i === primo.tratto && primo.percTratto > 0)));
    const successiva = Boolean(primo && i === primo.tratto + 1);
    let segmento = "";
    if (!ultima) {
      const pieno = !primo || i > primo.tratto ? 0 : i < primo.tratto ? 100 : primo.percTratto;
      const arrotonda = pieno > 0 && pieno < 100 ? "border-radius:0 0 9999px 9999px;" : "";
      const bus = vivi.filter((v) => v.tratto === i).map((v) =>
        `<div class="metro-bus-dot absolute left-1/2 -translate-x-1/2 -translate-y-1/2 z-20" style="top:${v.percTratto.toFixed(2)}%; background:${colore};${modale ? " width:24px; height:24px; font-size:12px;" : ""}" title="Posizione stimata del bus">🚌</div>`).join("");
      segmento = `<div class="absolute left-1/2 -translate-x-1/2 z-0" style="top:${centro}px; bottom:-${centro}px; width:${spessore}px; background:${trasparente(colore, 0.24)};">
        <div class="w-full transition-all duration-300" style="height:${pieno.toFixed(2)}%; background:${colore}; ${arrotonda}"></div>${bus}</div>`;
    }
    const bordo = modale ? (successiva ? 3.5 : 2.5) : successiva ? 4 : 3;
    const stile = `background:${superata ? colore : "#FFFFFF"}; border:${bordo}px solid ${colore};`
      + (successiva && !modale ? ` box-shadow:0 0 0 4px ${trasparente(colore, 0.22)};` : "");
    const pallino = modale
      ? `<span class="relative z-10 mt-[9px] w-[14px] h-[14px] rounded-full shrink-0" style="${stile}"></span>`
      : `<button type="button" data-azione="openStopModal" data-valore="${pulito(p.fermata)}" class="relative z-10 mt-[13px] w-[18px] h-[18px] rounded-full shrink-0 cursor-pointer transition-transform hover:scale-110" style="${stile}" aria-label="Dettagli fermata ${pulito(nomeBreve(p.fermata))}"></button>`;
    return `<div class="relative flex items-stretch gap-3">
      <div class="relative ${modale ? "w-7" : "w-10"} shrink-0 flex justify-center">${segmento}${pallino}</div>
      <div class="flex-1 min-w-0 ${ultima ? "" : "pb-4"}">${scheda(p, { prima: i === 0, ultima, superata, successiva })}</div>
    </div>`;
  }).join("");
}
