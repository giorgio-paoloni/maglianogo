import assert from "node:assert/strict";
import { capolineaDi, decodifica, fermateDi, percorsoDi, posizioneBus, preparaPercorso, puntoA } from "../js/percorsi.js";

const vicino = (a, b) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-4, `${a} diverso da ${b}`));

Deno.test("il tracciato si decodifica come nell'esempio della documentazione del formato", () => {
  assert.deepEqual(decodifica("_p~iF~ps|U_ulLnnqC_mqNvxq`@"), [[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]]);
});

const percorso = preparaPercorso({
  linea: "X", verso: "andata", fermate: ["A", "B", "C"], paline: [[1, 1], null, [3, 3]], posizioni: [0, null, 2], tracciato: "_p~iF~ps|U_ulLnnqC_mqNvxq`@",
});

Deno.test("il bus avanza lungo la strada e non oltre i capolinea", () => {
  const fine = percorso.metri.at(-1);
  vicino(puntoA(percorso, 0), [38.5, -120.2]);
  vicino(puntoA(percorso, percorso.metri[1]), [40.7, -120.95]);
  vicino(puntoA(percorso, fine + 100), [43.252, -126.453]);
  const stato = (percTratto) => ({ da: { riga: 0 }, a: { riga: 2 }, percTratto });
  vicino(posizioneBus(percorso, stato(0)), [38.5, -120.2]);
  vicino(posizioneBus(percorso, stato(50)), puntoA(percorso, fine / 2));
});

Deno.test("una corsa trova solo il percorso con le sue stesse fermate", () => {
  const corsa = { linea: "X", direzione: { id: "andata", fermate: ["A", "B", "C"] }, orari: ["uno", null, "due"] };
  assert.equal(percorsoDi([percorso], corsa), percorso);
  assert.equal(percorsoDi([percorso], { ...corsa, orari: ["uno", "due", "tre"] }), null);
  assert.equal(percorsoDi([percorso], { ...corsa, linea: "Y" }), null);
});

Deno.test("le fermate sulla mappa sono quelle servite dai percorsi mostrati, senza doppioni", () => {
  const ritorno = { fermate: ["C", "B", "A"], paline: [[3, 3], [2, 2], [1, 2]] };
  assert.deepEqual(fermateDi([percorso]).map((f) => f.nome), ["A", "C"]);
  assert.deepEqual(fermateDi([percorso, ritorno]).map((f) => `${f.nome} ${f.punto}`), ["A 1,1", "C 3,3", "B 2,2", "A 1,2"]);
});

Deno.test("i capolinea sono la prima e l'ultima fermata dei percorsi mostrati", () => {
  const giro = { fermate: ["C", "B", "A", "B"] };
  assert.deepEqual([...capolineaDi([percorso])], ["A", "C"]);
  assert.deepEqual([...capolineaDi([percorso, giro])], ["A", "C", "B"]);
});
