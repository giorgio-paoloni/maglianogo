import assert from "node:assert/strict";
import { adessoARoma, aggiungiGiorni, motivoFermo, pasqua, scegliPeriodo, tipoGiorno } from "../js/calendario.js";
import { corseDelGiorno, inMinuti, passaggi, prossimaCorsa, prossimoPassaggio, statoBus, tragitto, viaggio } from "../js/corse.js";
import { daProporre, distanza, inMetri, piuVicine, troppoLontano } from "../js/vicino.js";

// Copia fissa degli orari dal 16/12/2026: la logica si prova anche quando quelli veri cambiano.
const dati = JSON.parse(Deno.readTextFileSync(new URL("./orari_di_prova.json", import.meta.url)));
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

Deno.test("posizione stimata durante la corsa", () => {
  const p = passaggi(andata, andata.corse.sabato[0]); // 05:50 05:51 05:52 05:59 06:05
  const a = (ora, sec = 0) => statoBus(p, inMinuti(ora) + sec / 60);
  assert.equal(a("05:49"), null);
  assert.deepEqual([a("05:50").tratto, a("05:50").percTratto], [0, 0]);
  assert.deepEqual([a("05:51", 30).tratto, a("05:51", 30).percTratto, a("05:51", 30).attesa], [1, 50, 1]);
  assert.deepEqual([a("06:02").da.fermata, a("06:02").percTratto, a("06:02").percTotale], ["Frangelini", 50, 80]);
  assert.equal(a("06:05"), null);
});

Deno.test("due corse ravvicinate del sabato risultano entrambe in viaggio", () => {
  const vive = andata.corse.sabato.filter((c) => statoBus(passaggi(andata, c), inMinuti("08:27")));
  assert.deepEqual(vive.map((c) => c[0]), ["08:20", "08:25"]);
});

Deno.test("le fermate saltate non entrano nella stima", () => {
  const d = dati.linee[1].direzioni[1], corsa = d.corse.feriale[1]; // TU255, salta il Cimitero
  assert.equal(corsa[4], null);
  const s = statoBus(passaggi(d, corsa), inMinuti("15:12"));
  assert.deepEqual([s.da.ora, s.a.ora, s.a.riga, s.percTratto], ["15:09", "15:15", 5, 50]);
});

Deno.test("una corsa che ripassa dalla fermata compare una volta sola", () => {
  const p = passaggi(andata, andata.corse.feriale[0]); // Madonna Grande 05:50 e 05:52
  const a = (fermata, ora) => prossimoPassaggio(p, fermata, inMinuti(ora) + 0.5)?.ora ?? null;
  assert.equal(a("Madonna Grande", "05:50"), "05:50");
  assert.equal(a("Madonna Grande", "05:51"), "05:52");
  assert.equal(a("Madonna Grande", "05:53"), null);
  assert.equal(a("Borghetto Stazione FS", "05:40"), null); // è l'arrivo, non una partenza
});

Deno.test("tragitto: dove salire e scendere, solo nel verso della corsa", () => {
  const p = passaggi(andata, andata.corse.feriale[0]); // Madonna Grande, Ospedale, Madonna Grande, Frangelini, Stazione
  const t = (da, a, ora = "00:00") => { const x = tragitto(p, da, a, inMinuti(ora)); return x && [x.sali.ora, x.scendi.ora]; };
  const stazione = "Borghetto Stazione FS";
  assert.deepEqual(t("Madonna Grande", stazione), ["05:50", "06:05"]);
  assert.deepEqual(t("Madonna Grande", stazione, "05:51"), ["05:52", "06:05"]);
  assert.equal(t("Madonna Grande", stazione, "05:53"), null);
  assert.deepEqual(t("Ospedale", "Madonna Grande"), ["05:51", "05:52"]);
  assert.equal(t("Madonna Grande", "Ospedale", "05:51"), null); // dopo il secondo passaggio non torna all'Ospedale
  assert.equal(t(stazione, "Madonna Grande"), null);
});

Deno.test("i prossimi orari entrano in vigore da soli nel giorno giusto", () => {
  const prossimo = { ...dati, valido_dal: "2027-01-25", valido_al: "2027-06-08", verificato_il: "2027-01-20", eccezioni: [] };
  const orari = { ...dati, prossimo };
  const prima = scegliPeriodo(orari, "2027-01-24"), dopo = scegliPeriodo(orari, "2027-01-25");
  assert.deepEqual([prima.attivo.valido_dal, prima.attivo.valido_al], ["2026-12-16", "2027-01-24"]); // non si sovrappongono
  assert.equal(prima.successivo.valido_dal, "2027-01-25");
  assert.deepEqual([dopo.attivo.valido_dal, dopo.attivo.valido_al, dopo.successivo], ["2027-01-25", "2027-06-08", null]);
  // Se tra i due periodi c'è un vuoto, la vecchia scadenza resta quella.
  assert.equal(scegliPeriodo({ ...dati, prossimo: { ...prossimo, valido_dal: "2027-02-08" } }, "2027-02-03").attivo.valido_al, "2027-01-31");
});

Deno.test("orari non presenti o non verificati non vengono usati", () => {
  assert.equal(scegliPeriodo(dati, "2027-03-01").attivo.valido_dal, "2026-12-16");
  const prossimo = { ...dati, valido_dal: "2027-02-01", valido_al: null, verificato_il: null };
  const p = scegliPeriodo({ ...dati, prossimo }, "2027-02-01");
  assert.deepEqual([p.attivo.valido_dal, p.successivo], ["2026-12-16", null]);
});

Deno.test("nei giorni senza corse si dice il motivo", () => {
  const motivi = { "2026-12-25": "è Natale", "2026-12-26": "è Santo Stefano", "2026-12-27": "è domenica", "2027-01-01": "è Capodanno",
    "2027-01-06": "è l'Epifania", "2027-03-28": "è Pasqua", "2027-03-29": "è Pasquetta", "2026-12-22": null, "2026-12-24": null };
  for (const [data, motivo] of Object.entries(motivi)) {
    assert.equal(motivoFermo(data, dati.eccezioni), motivo, data);
    assert.equal(tipoGiorno(data, dati.eccezioni) === "festivo", motivo !== null, data);
  }
  assert.equal(motivoFermo("2027-01-12", [{ data: "2027-01-12", tipo: "festivo", motivo: "sciopero" }]), "sciopero");
});

Deno.test("a Natale nessuna corsa risulta in partenza, a nessuna ora", () => {
  for (let min = 0; min < 1440; min += 5) {
    for (const l of dati.linee) for (const d of l.direzioni) {
      const p = prossimaCorsa(dati, d, { data: "2026-12-25", minuti: min });
      assert.equal(p.data, "2026-12-28", `${l.codice} ${min}`);
    }
  }
});

Deno.test("fermata più vicina, anche con più paline", () => {
  // Un millesimo di grado di latitudine sono circa 111 metri; a questa latitudine in longitudine sono 82.
  assert.equal(Math.round(distanza([42.36, 12.49], [42.361, 12.49])), 111);
  assert.equal(Math.round(distanza([42.36, 12.49], [42.36, 12.491])), 82);
  const coordinate = { A: [[42.36, 12.49]], B: [[42.4, 12.49], [42.362, 12.49]], C: [[42.37, 12.49]] };
  assert.deepEqual(piuVicine([42.3625, 12.49], coordinate, ["A", "B", "C", "senza coordinate"]).map((f) => f.nome), ["B", "A", "C"]);
  assert.deepEqual([inMetri(3), inMetri(347), inMetri(1240), inMetri(56400)], ["10 m", "350 m", "1,2 km", "56 km"]);
  assert.deepEqual([troppoLontano(9000), troppoLontano(56400)], [false, true]);
});

Deno.test("si propone la fermata vicina da cui si arriva a destinazione", () => {
  const vicine = [{ nome: "Lotti", metri: 50 }, { nome: "Piazza", metri: 80 }, { nome: "Lontana", metri: 3000 }];
  const con = (...nomi) => (n) => nomi.includes(n);
  assert.equal(daProporre(vicine, "Stazione", con("Piazza", "Lontana")).nome, "Piazza");
  assert.equal(daProporre(vicine, "Stazione", con("Lotti", "Piazza")).nome, "Lotti");
  assert.equal(daProporre(vicine, "Stazione", con("Lontana")).nome, "Lotti"); // troppo fuori mano
  assert.equal(daProporre(vicine, "Lotti", con("Piazza")).nome, "Lotti"); // è già lì
});

Deno.test("senza destinazione si vede dove porta il prossimo bus della fermata", () => {
  const corsa = (...voci) => voci.map(([fermata, min], riga) => ({ riga, fermata, min }));
  const giro = corsa(["Stazione", 10], ["Piazza", 20], ["Cimitero", 30], ["Piazza", 36]);
  const esito = (p, da, a, min) => { const v = viaggio(p, da, a, min); return v && [v.sali.min, v.scendi.fermata]; };
  assert.deepEqual(esito(giro, "Stazione", "", 0), [10, "Piazza"]);
  assert.deepEqual(esito(giro, "Piazza", "", 0), [20, "Cimitero"]); // non "per Piazza" partendo da Piazza
  assert.equal(esito(giro, "Piazza", "", 21), null); // lì finisce la corsa
  assert.equal(esito(corsa(["Stazione", 10], ["Piazza", 20], ["Piazza", 26]), "Piazza", "", 0), null);
  assert.deepEqual(esito(giro, "Stazione", "Cimitero", 0), [10, "Cimitero"]);
  assert.equal(daProporre([{ nome: "Lotti", metri: 5 }, { nome: "Piazza", metri: 9 }], "", () => true).nome, "Lotti");
});
