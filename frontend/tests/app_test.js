import assert from "node:assert/strict";
import { creaNavigazione } from "../js/navigazione.js";

const radice = new URL("../", import.meta.url);

Deno.test("il service worker salva tutti i file dell'app", () => {
  const sw = Deno.readTextFileSync(new URL("sw.js", radice));
  const elenco = [...sw.matchAll(/"\.\/([^"]*)"/g)].map((m) => m[1]).sort();
  const attesi = ["", "manifest.webmanifest", ...["css", "js", "data", "icone", "lib"].flatMap((d) => [...Deno.readDirSync(new URL(d, radice))].map((f) => `${d}/${f.name}`))].sort();
  assert.deepEqual(elenco, attesi);
  assert.match(sw, /const VERSIONE = "sviluppo"/); // testo sostituito da pubblica.yml
});

Deno.test("schermata Home: nome e icone esistono nelle misure dichiarate", () => {
  const { name, short_name, icons } = JSON.parse(Deno.readTextFileSync(new URL("manifest.webmanifest", radice)));
  assert.deepEqual([name, short_name], ["MaglianoGO", "MaglianoGO"]);
  for (const { src, sizes } of [...icons, { src: "./icone/apple-touch-icon.png", sizes: "180x180" }]) {
    const png = new DataView(Deno.readFileSync(new URL(src, radice)).buffer);
    assert.equal(`${png.getUint32(16)}x${png.getUint32(20)}`, sizes, src);
  }
});

/** Cronologia finta: go() avvisa in ritardo, come nel browser. */
function prova(iniziale = null) {
  const voci = [iniziale];
  let i = 0, avvisa;
  const visti = [];
  const storia = {
    get state() { return voci[i]; },
    pushState(s) { voci.splice(++i, Infinity, s); },
    replaceState(s) { voci[i] = s; },
    go(n) { i += n; assert.ok(i >= 0, "uscito dal sito"); },
  };
  const nav = creaNavigazione((s) => visti.push(s), storia, { addEventListener: (_, f) => { avvisa = f; } });
  return { nav, visti, avvisa: () => avvisa(), posizione: () => i, voci };
}
const modale = { tipo: "fermata", valore: "Ospedale" };

Deno.test("Indietro: finestra e schede tornano ad Adesso con un solo passo", () => {
  const p = prova();
  p.nav.vai({ modale });
  assert.deepEqual([p.posizione(), p.visti.at(-1).modale], [1, modale]);
  p.nav.vai(); p.nav.vai(); // doppio tocco sulla X
  assert.equal(p.posizione(), 0);
  p.avvisa();
  assert.deepEqual(p.visti.at(-1), { scheda: "adesso", modale: null });
  for (const scheda of ["linee", "info", "biglietti"]) p.nav.vai({ scheda });
  assert.deepEqual([p.posizione(), p.visti.at(-1).scheda], [1, "biglietti"]);
});

Deno.test("Indietro da una finestra aperta in una scheda chiude solo la finestra", () => {
  const p = prova();
  p.nav.vai({ scheda: "mappa" });
  p.nav.vai({ scheda: "mappa", modale });
  assert.equal(p.posizione(), 2);
  p.nav.vai({ scheda: "mappa" }); p.nav.vai({ scheda: "mappa" }); // doppio tocco sulla X
  p.avvisa();
  assert.deepEqual([p.posizione(), p.visti.at(-1)], [1, { scheda: "mappa", modale: null }]);
  p.nav.vai({ scheda: "mappa", modale });
  p.nav.vai(); // dalla finestra direttamente ad Adesso
  p.avvisa();
  assert.deepEqual([p.posizione(), p.visti.at(-1).scheda], [0, "adesso"]);
});

Deno.test("dopo un ricaricamento resta la scheda ma non la finestra", () => {
  assert.deepEqual(prova({ scheda: "linee", modale: null }).voci[0], { scheda: "linee", modale: null });
  assert.equal(prova({ scheda: "adesso", modale }).voci[0].modale, null);
});

Deno.test("nel codice non ci sono orari", () => {
  for (const f of ["index.html", ...[...Deno.readDirSync(new URL("js", radice))].map((f) => `js/${f.name}`)]) {
    assert.doesNotMatch(Deno.readTextFileSync(new URL(f, radice)), /\b\d{1,2}:[0-5]\d\b(?!Z)/, f);
  }
});
