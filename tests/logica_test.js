import assert from "node:assert/strict";
import { adessoARoma, aggiungiGiorni, pasqua, tipoGiorno } from "../js/calendario.js";
import { corseDelGiorno, corseInCorso, inMinuti, posizione, prossimaCorsa } from "../js/corse.js";

const dati = JSON.parse(Deno.readTextFileSync(new URL("../data/orari.json", import.meta.url)));
const [andata, ritorno] = dati.linee[0].direzioni; // TU257
const alle = (data, ora) => ({ data, minuti: inMinuti(ora) });
const prossima = (d, data, ora) => {
  const p = prossimaCorsa(dati, d, alle(data, ora));
  return p && `${p.data} ${p.corsa[0]}`;
};

Deno.test("calendario: giorni normali, feste e Pasquetta", () => {
  const attesi = {
    "2027-01-08": "feriale", "2027-01-09": "sabato", "2027-01-10": "festivo", "2027-01-06": "festivo",
    "2026-12-26": "festivo", "2027-03-29": "festivo", "2027-03-30": "feriale", "2027-04-25": "festivo",
    "2027-06-02": "festivo", "2027-10-04": "festivo",
  };
  for (const [d, t] of Object.entries(attesi)) assert.equal(tipoGiorno(d), t, d);
  assert.deepEqual([2024, 2025, 2026, 2027].map(pasqua), ["2024-03-31", "2025-04-20", "2026-04-05", "2027-03-28"]);
});

Deno.test("calendario: ogni giorno coincide con il portale ASTRAL", () => {
  // Date dei servizi pubblicate su udr6.astralspa.it, lette il 22/12/2026
  const feriali = "1216 1217 1218 1221 1222 1223 0107 0108 0111 0112 0113 0114 0115 0118 0119 0120 0121 0122 0125 0126 0127 0128 0129".split(" ");
  const sabati = "1219 1224 1228 1229 1230 1231 0102 0104 0105 0109 0116 0123 0130".split(" ");
  for (let d = dati.valido_dal; d <= dati.valido_al; d = aggiungiGiorni(d, 1)) {
    const k = d.slice(5).replace("-", "");
    const atteso = feriali.includes(k) ? "feriale" : sabati.includes(k) ? "sabato" : "festivo";
    assert.equal(tipoGiorno(d, dati.eccezioni), atteso, d);
  }
});

Deno.test("fuso di Roma, con ora solare e legale", () => {
  assert.deepEqual(adessoARoma(new Date("2026-12-22T23:30:00Z")), { data: "2026-12-23", minuti: 30 });
  assert.deepEqual(adessoARoma(new Date("2027-07-01T10:00:30Z")), { data: "2027-07-01", minuti: 720.5 });
});

Deno.test("prossima corsa nei vari momenti", () => {
  assert.equal(prossima(andata, "2026-12-22", "04:00"), "2026-12-22 05:50");
  assert.equal(prossima(andata, "2026-12-22", "05:50"), "2026-12-22 05:50");
  assert.equal(prossima(andata, "2026-12-22", "05:55"), "2026-12-22 06:25");
  assert.equal(prossima(andata, "2026-12-22", "22:00"), "2026-12-23 05:50");
  assert.equal(prossima(andata, "2026-12-24", "20:00"), "2026-12-28 05:50"); // salta 25, 26 e domenica 27
  assert.equal(prossima(andata, "2026-12-24", "11:00"), "2026-12-24 12:00"); // corsa che c'è solo al sabato
  assert.equal(prossima(ritorno, "2027-01-05", "23:00"), "2027-01-07 06:10");
});

Deno.test("fuori dalla validità non propone corse", () => {
  assert.equal(prossima(andata, "2027-01-30", "23:00"), null);
  assert.equal(prossima(andata, "2027-02-01", "05:00"), null);
  assert.deepEqual(corseDelGiorno(dati, andata, "2027-02-01"), []);
});

Deno.test("corse in viaggio e posizione stimata", () => {
  const sabato = andata.corse.sabato;
  assert.deepEqual(corseInCorso(sabato, inMinuti("08:27")).map((c) => c[0]), ["08:20", "08:25"]);
  assert.deepEqual(corseInCorso(sabato, inMinuti("08:40")), []);
  const c = sabato[0]; // 05:50 05:51 05:52 05:59 06:05
  assert.equal(posizione(c, inMinuti("05:49")), null);
  assert.equal(posizione(c, inMinuti("05:50")), 0);
  assert.equal(posizione(c, inMinuti("05:51") + 0.5), 1.5);
  assert.equal(posizione(c, inMinuti("06:02")), 3.5);
  assert.equal(posizione(c, inMinuti("06:05")), null);
});

Deno.test("la posizione attraversa le fermate saltate", () => {
  const corsa = dati.linee[1].direzioni[1].corse.feriale[1]; // salta il Cimitero, indice 4
  assert.equal(corsa[4], null);
  assert.equal(posizione(corsa, inMinuti("15:12")), 4);
});
