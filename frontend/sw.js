// Uso offline. I file dell'app sono salvati tutti insieme a ogni versione, così
// non si mescolano; gli orari si cercano prima in rete e poi nella copia salvata.
const VERSIONE = "sviluppo"; // sostituita con il commit alla pubblicazione
const PREFISSO = "maglianogo-";
const CACHE = PREFISSO + VERSIONE;
const ATTESA_RETE = 4000;
const FILE = [
  "./", "./css/style.css", "./css/mobile.css", "./css/mappa.css", "./js/app.js", "./js/calendario.js", "./js/componenti.js", "./js/corse.js",
  "./js/dati.js", "./js/mappa.js", "./js/mobile.js", "./js/navigazione.js", "./js/percorsi.js", "./js/simulatore.js", "./js/treni.js", "./js/vicino.js", "./data/orari.json", "./data/avvisi.json", "./data/linee.json", "./data/treni.json", "./data/fermate.json", "./data/percorsi.json",
  "./lib/leaflet.js", "./lib/leaflet.css", "./lib/leaflet-LICENSE.txt",
  "./manifest.webmanifest", "./icone/icona.svg", "./icone/icona-192.png", "./icone/icona-512.png",
  "./icone/icona-maskable-512.png", "./icone/apple-touch-icon.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(FILE.map((f) => new Request(f, { cache: "reload" })));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    // Lo spazio è condiviso con gli altri siti dello stesso indirizzo: si toccano solo le proprie copie.
    const vecchie = (await caches.keys()).filter((n) => n.startsWith(PREFISSO) && n !== CACHE);
    await Promise.all(vecchie.map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

/** Copia salvata, segnata perché l'app possa dire che non ha controllato gli aggiornamenti. */
async function copia(cache, chiave) {
  const r = await cache.match(chiave);
  if (!r) return null;
  const headers = new Headers(r.headers);
  headers.set("X-Copia-Salvata", "1");
  return new Response(r.body, { status: r.status, headers });
}

async function primaRete(evento, chiave) {
  const cache = await caches.open(CACHE);
  const rete = fetch(evento.request).then(async (r) => {
    if (!r.ok) throw new Error(`${chiave}: ${r.status}`);
    await cache.put(chiave, r.clone());
    return r;
  });
  // Con segnale debole si mostra la copia, ma lo scaricamento finisce lo stesso.
  evento.waitUntil(rete.catch(() => {}));
  const scadenza = new Promise((_, no) => setTimeout(() => no(new Error("rete lenta")), ATTESA_RETE));
  try {
    return await Promise.race([rete, scadenza]);
  } catch {
    return (await copia(cache, chiave)) ?? rete;
  }
}

async function primaCopia(evento, chiave) {
  const cache = await caches.open(CACHE);
  return (await cache.match(chiave)) ?? fetch(evento.request);
}

const SALVATI = new Set(FILE.map((f) => new URL(f, self.registration.scope).href));

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  url.search = "";
  if (!SALVATI.has(url.href)) return;
  const dati = url.pathname.endsWith(".json");
  e.respondWith(dati || VERSIONE === "sviluppo" ? primaRete(e, url.href) : primaCopia(e, url.href));
});
