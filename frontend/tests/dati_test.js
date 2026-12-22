import assert from "node:assert/strict";
import { novita } from "../js/dati.js";

Deno.test("i dati nuovi si applicano solo se cambiano, e quello che manca resta com'era", () => {
  const letti = { orari: { a: 1 }, info: { b: 1 }, avvisi: [1], treni: { c: 1 }, salvati: false };
  const inUso = novita(null, letti);
  assert.deepEqual(inUso, { orari: { a: 1 }, info: { b: 1 }, avvisi: [1], treni: { c: 1 } });
  assert.equal(novita(inUso, { ...letti, salvati: true }), null);
  assert.equal(novita(inUso, { ...letti, info: null, avvisi: null, treni: null }), null);
  assert.deepEqual(novita(inUso, { ...letti, info: { b: 2 }, avvisi: null }), { ...inUso, info: { b: 2 } });
  assert.deepEqual(novita(null, { orari: {}, info: null, avvisi: null }), { orari: {}, info: null, avvisi: [], treni: null });
});
