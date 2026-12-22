import assert from "node:assert/strict";
import { prossimiTreni, treniDelGiorno } from "../js/treni.js";

const dati = {
  valido_dal: "2026-12-24", valido_al: "2026-12-26",
  calendari: [{ giorni: "111" }, { giorni: "101" }],
  partenze: [{ ora: "09:00", treno: "2", calendario: 1 }, { ora: "08:00", treno: "1", calendario: 0 }], arrivi: [],
};
const numeri = (p) => p.elenco.map((t) => t.treno);

Deno.test("i treni del giorno sono solo quelli che circolano, in ordine d'orario", () => {
  assert.deepEqual(treniDelGiorno(dati, "partenze", "2026-12-24").map((t) => t.treno), ["1", "2"]);
  assert.deepEqual(treniDelGiorno(dati, "partenze", "2026-12-25").map((t) => t.treno), ["1"]);
});

Deno.test("fuori dal periodo coperto, o senza dati, non si mostrano treni", () => {
  assert.equal(treniDelGiorno(dati, "partenze", "2026-12-23"), null);
  assert.equal(treniDelGiorno(dati, "partenze", "2026-12-27"), null);
  assert.equal(prossimiTreni(null, "partenze", { data: "2026-12-24", minuti: 0 }), null);
});

Deno.test("un treno resta in elenco nel suo minuto; finiti quelli di oggi si passa a domani", () => {
  assert.deepEqual(numeri(prossimiTreni(dati, "partenze", { data: "2026-12-24", minuti: 480.9 })), ["1", "2"]);
  assert.deepEqual(numeri(prossimiTreni(dati, "partenze", { data: "2026-12-24", minuti: 481 })), ["2"]);
  const domani = prossimiTreni(dati, "partenze", { data: "2026-12-24", minuti: 600 });
  assert.equal(domani.oggi, false);
  assert.deepEqual(numeri(domani), ["1"]);
  assert.equal(prossimiTreni(dati, "partenze", { data: "2026-12-26", minuti: 600 }), null);
});
