import assert from "node:assert/strict";
import { decodifica, percorsoDi, posizioneBus, preparaPercorso, puntoA } from "../js/percorsi.js";

const vicino = (a, b) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-4, `${a} diverso da ${b}`));

Deno.test("il tracciato si decodifica come nell'esempio della documentazione del formato", () => {
  assert.deepEqual(decodifica("_p~iF~ps|U_ulLnnqC_mqNvxq`@"), [[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]]);
});

const percorso = preparaPercorso({
  linea: "X", verso: "andata", fermate: ["A", "B", "C"], posizioni: [0, null, 2], tracciato: "_p~iF~ps|U_ulLnnqC_mqNvxq`@",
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
