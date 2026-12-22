import assert from "node:assert/strict";
import { creaNavigazione } from "../js/navigazione.js";

const radice = new URL("../", import.meta.url);

Deno.test("il service worker salva tutti i file dell'app", () => {
  const sw = Deno.readTextFileSync(new URL("sw.js", radice));
  const elenco = [...sw.matchAll(/"\.\/([^"]*)"/g)].map((m) => m[1]).sort();
  const attesi = ["", ...["css", "js", "data"].flatMap((d) => [...Deno.readDirSync(new URL(d, radice))].map((f) => `${d}/${f.name}`))].sort();
  assert.deepEqual(elenco, attesi);
  assert.match(sw, /const VERSIONE = "sviluppo"/); // testo sostituito da pubblica.yml
});

/** Cronologia finta: back() avvisa in ritardo, come nel browser. */
function prova(iniziale = null) {
  const voci = [iniziale];
  let i = 0, avvisa;
  const visti = [];
  const storia = {
    get state() { return voci[i]; },
    pushState(s) { voci.splice(++i, Infinity, s); },
    replaceState(s) { voci[i] = s; },
    back() { i--; },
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

Deno.test("dopo un ricaricamento resta la scheda ma non la finestra", () => {
  assert.deepEqual(prova({ scheda: "linee", modale: null }).voci[0], { scheda: "linee", modale: null });
  assert.equal(prova({ scheda: "adesso", modale }).voci[0].modale, null);
});
