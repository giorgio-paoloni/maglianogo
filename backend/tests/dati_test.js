import assert from "node:assert/strict";
import { aggiungiGiorni, tipoGiorno } from "../../frontend/js/calendario.js";
import { passaggi } from "../../frontend/js/corse.js";
import { fermateDi, percorsoDi, preparaPercorso, puntoA } from "../../frontend/js/percorsi.js";
import { distanza } from "../../frontend/js/vicino.js";

// Controlla gli orari prodotti dal backend prima che arrivino all'app.
const inMinuti = (ora) => Number(ora.slice(0, 2)) * 60 + Number(ora.slice(3));

const leggi = (p) => Deno.readTextFileSync(new URL(p, import.meta.url));
const dati = JSON.parse(leggi("../../frontend/data/orari.json"));
const trova = (codice) => dati.linee.find((l) => l.codice === codice);

// Le trascrizioni qui sotto valgono solo per i PDF da cui sono state fatte:
// con un PDF nuovo questi test vengono saltati finché non li si aggiorna.
const diProva = JSON.parse(leggi("../../frontend/tests/orari_di_prova.json"));
const ignore = (codice) => trova(codice).fonte.sha256 !== diProva.linee.find((l) => l.codice === codice).fonte.sha256;

// Corse giornaliere sul portale ASTRAL (22/12/2026)
const ATTESE = { TU257: [17, 19], TU255: [4, 6], TU256: [4, 5] };

for (const [codice, [feriale, sabato]] of Object.entries(ATTESE)) {
  Deno.test({ name: `${codice}: ${feriale} corse feriali e ${sabato} al sabato`, ignore: ignore(codice) }, () => {
    const conta = (g) => trova(codice).direzioni.reduce((n, d) => n + d.corse[g].length, 0);
    assert.deepEqual([conta("feriale"), conta("sabato")], [feriale, sabato]);
  });
}

// Gli stessi controlli valgono per gli orari in vigore e per quelli caricati in anticipo.
for (const [nome, p] of [["in vigore", dati], ["prossimi", dati.prossimo]]) {
  if (!p) continue;

  Deno.test(`${nome}: in ogni corsa gli orari sono crescenti e uno per fermata`, () => {
    for (const l of p.linee) for (const d of l.direzioni) for (const [g, corse] of Object.entries(d.corse)) {
      for (const c of corse) {
        const dove = `${l.codice} ${d.id} ${g} ${c[0]}`;
        assert.equal(c.length, d.fermate.length, dove);
        assert.ok(c[0] && c.at(-1), `${dove}: capolinea senza orario`);
        const orari = c.filter((o) => o !== null);
        orari.forEach((o) => assert.match(o, /^([01]\d|2[0-3]):[0-5]\d$/, dove));
        orari.slice(1).forEach((o, i) => assert.ok(inMinuti(o) > inMinuti(orari[i]), `${dove}: ${orari[i]} → ${o}`));
      }
    }
  });

  Deno.test(`${nome}: le corse sono ordinate per partenza`, () => {
    for (const l of p.linee) for (const d of l.direzioni) for (const corse of Object.values(d.corse)) {
      const partenze = corse.map((c) => c[0]);
      assert.deepEqual(partenze, [...partenze].sort());
    }
  });

  Deno.test(`${nome}: ci sono le tre linee, con corse feriali e del sabato nelle due direzioni`, () => {
    assert.deepEqual(p.linee.map((l) => l.codice), ["TU257", "TU255", "TU256"]);
    for (const l of p.linee) {
      assert.deepEqual(l.direzioni.map((d) => d.id), ["verso-borghetto", "verso-magliano"]);
      for (const d of l.direzioni) for (const g of ["feriale", "sabato"]) assert.ok(d.corse[g].length, `${l.codice} ${d.id} ${g}`);
    }
  });

  Deno.test(`${nome}: date e fonti sono presenti e i PDF non sono cambiati`, async () => {
    for (const c of ["valido_dal", "valido_al", "verificato_il"]) {
      assert.match(p[c] ?? "", /^\d{4}-\d\d-\d\d$/, `${c} in frontend/data/orari.json va compilato dopo la verifica`);
    }
    assert.ok(p.valido_dal < p.valido_al);
    for (const l of p.linee) {
      const pdf = Deno.readFileSync(new URL(`../${l.fonte.file}`, import.meta.url));
      const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", pdf));
      assert.equal([...hash].map((b) => b.toString(16).padStart(2, "0")).join(""), l.fonte.sha256);
    }
  });
}

Deno.test("i prossimi orari iniziano dopo quelli in vigore", () => {
  if (dati.prossimo) assert.ok(dati.prossimo.valido_dal > dati.valido_dal);
});

Deno.test({ name: "TU257 coincide con la trascrizione indipendente del brief", ignore: ignore("TU257") }, () => {
  const [andata, ritorno] = trova("TU257").direzioni;
  const brief = [
    [andata, [0, 1, 2, 9, 15], "05:50 06:25 07:00 08:20 13:15 15:25 17:25 18:25", "05:50 06:25 07:00 08:20 08:25 12:00 15:25 17:25 18:25"],
    [ritorno, [0, 5, 13, 14, 15], "06:10 06:40 13:00 13:55 14:56 15:55 16:55 17:56 18:56", "06:10 06:40 08:55 12:35 13:55 14:56 15:55 16:55 17:56 18:56"],
  ];
  for (const [d, scarti, feriale, sabato] of brief) {
    assert.equal(d.corse.feriale.map((c) => c[0]).join(" "), feriale);
    assert.equal(d.corse.sabato.map((c) => c[0]).join(" "), sabato);
    for (const c of [...d.corse.feriale, ...d.corse.sabato]) {
      assert.deepEqual(c.map((o) => inMinuti(o) - inMinuti(c[0])), scarti);
    }
  }
});

Deno.test({ name: "TU255 coincide con la trascrizione indipendente del brief", ignore: ignore("TU255") }, () => {
  const [andata, ritorno] = trova("TU255").direzioni;
  const righe = (d, g) => d.fermate.map((f, i) => [f, ...d.corse[g].map((c) => c[i] ?? "–")].join(" "));
  assert.deepEqual(righe(ritorno, "sabato"), [
    "Borghetto Stazione FS 07:15 13:30 14:40", "Chiorano 07:32 13:47 14:57", "Ospedale 07:43 13:58 15:08",
    "Madonna Grande 07:44 13:59 15:09", "Cimitero 07:54 – –", "Madonna Grande 08:00 14:05 15:15"]);
  assert.deepEqual(ritorno.corse.feriale, [ritorno.corse.sabato[0], ritorno.corse.sabato[2]]);
  assert.deepEqual(righe(andata, "sabato"), [
    "Madonna Grande 12:55 14:10 15:15", "Ospedale 12:56 14:11 15:16", "Berardelli 13:01 14:16 15:21",
    "Chiorano 13:08 14:23 15:28", "Casa Cantoniera 13:15 14:30 15:35", "Borghetto Stazione FS 13:25 14:40 15:45"]);
  assert.deepEqual(righe(andata, "feriale"), [
    "Madonna Grande 14:10 15:25", "Ospedale 14:11 15:26", "Berardelli 14:16 15:31",
    "Chiorano 14:23 15:38", "Casa Cantoniera 14:30 15:45", "Borghetto Stazione FS 14:40 15:55"]);
});

Deno.test("ogni fermata ha coordinate, uguali a quelle verificate nel backend", () => {
  const fermate = JSON.parse(leggi("../../frontend/data/fermate.json"));
  const attese = {};
  for (const p of JSON.parse(leggi("../fonti/fermate.json")).paline) (attese[p.fermata] ??= []).push([p.lat, p.lon]);
  assert.deepEqual(fermate, attese, "esegui python backend/prepara_dati.py");
  for (const p of [dati, dati.prossimo]) for (const l of p?.linee ?? []) for (const d of l.direzioni) for (const f of d.fermate) {
    assert.ok(fermate[f], `${f}: aggiungi le coordinate in backend/fonti/fermate.json`);
  }
  // Tutte attorno a Magliano: un errore di battitura finirebbe altrove.
  for (const [lat, lon] of Object.values(fermate).flat()) assert.ok(lat > 42.3 && lat < 42.42 && lon > 12.44 && lon < 12.53, `${lat}, ${lon}`);
});

Deno.test("ogni corsa ha il suo percorso sulla mappa, uguale a quello del backend", () => {
  const percorsi = JSON.parse(leggi("../../frontend/data/percorsi.json"));
  const fonte = JSON.parse(leggi("../fonti/percorsi.json")).percorsi.map(({ codice: _, ...p }) => p);
  assert.deepEqual(percorsi, fonte, "esegui python backend/prepara_dati.py");
  const pronti = percorsi.map(preparaPercorso);
  const fermate = JSON.parse(leggi("../../frontend/data/fermate.json"));
  // Sulla mappa di una linea compaiono tutte e sole le sue fermate, nelle paline che usa davvero.
  for (const l of dati.linee) {
    const sue = fermateDi(percorsi.filter((p) => p.linea === l.codice));
    assert.deepEqual(new Set(sue.map((f) => f.nome)), new Set(l.direzioni.flatMap((d) => d.fermate)), l.codice);
    for (const { nome, punto } of sue) assert.ok(fermate[nome].some((f) => distanza(f, punto) < 1), `${nome}: palina sconosciuta`);
  }
  for (const p of pronti) p.paline.forEach((palina, i) => {
    assert.equal(palina === null, p.righe[i] === null);
    if (palina) assert.ok(distanza(palina, puntoA(p, p.righe[i])) < 30, `${p.linea} ${p.fermate[i]}: palina lontana dal percorso`);
  });
  for (const p of pronti) p.righe.forEach((metri, i) => {
    if (metri === null) return;
    const lontana = Math.min(...fermate[p.fermate[i]].map((f) => distanza(f, puntoA(p, metri))));
    assert.ok(lontana < 30, `${p.linea} ${p.fermate[i]}: ${Math.round(lontana)} m dal percorso`);
  });
  for (const periodo of [dati, dati.prossimo]) for (const l of periodo?.linee ?? []) for (const direzione of l.direzioni) {
    for (const orari of Object.values(direzione.corse).flat()) {
      const nome = `${l.codice} ${direzione.id} ${orari[0]}`;
      const percorso = percorsoDi(pronti, { linea: l.codice, direzione, orari });
      assert.ok(percorso, `${nome}: manca il percorso, vedi backend/importa_percorsi.py`);
      // Velocità plausibili tra due fermate: un abbinamento sbagliato darebbe salti.
      const serviti = passaggi(direzione, orari);
      for (let i = 1; i < serviti.length; i++) {
        const kmh = (percorso.righe[serviti[i].riga] - percorso.righe[serviti[i - 1].riga]) / (serviti[i].min - serviti[i - 1].min) * 0.06;
        assert.ok(kmh > 0 && kmh < 80, `${nome}, ${serviti[i].fermata}: ${Math.round(kmh)} km/h`);
      }
    }
  }
});

Deno.test("nomi e colori delle linee sono quelli del backend e coprono tutte le linee", () => {
  const info = JSON.parse(leggi("../../frontend/data/linee.json"));
  assert.deepEqual(info, JSON.parse(leggi("../fonti/linee.json")), "esegui python backend/prepara_dati.py");
  for (const p of [dati, dati.prossimo]) for (const l of p?.linee ?? []) {
    assert.ok(info.linee[l.codice]?.colore, `${l.codice}: aggiungila in backend/fonti/linee.json`);
  }
});

Deno.test("treni: periodo, calendari e feste coincidono con quelli dell'app", () => {
  const treni = JSON.parse(leggi("../../frontend/data/treni.json"));
  const giorni = [];
  for (let g = treni.valido_dal; g <= treni.valido_al; g = aggiungiGiorni(g, 1)) giorni.push(g);
  for (const c of treni.calendari) assert.match(c.giorni, new RegExp(`^[01]{${giorni.length}}$`), c.testo);
  const feriali = treni.calendari.find((c) => c.testo === "NON CIRCOLA NEI GIORNI FESTIVI");
  if (feriali) assert.equal(feriali.giorni, giorni.map((g) => (tipoGiorno(g) === "festivo" ? "0" : "1")).join(""));
  for (const verso of ["partenze", "arrivi"]) for (const t of treni[verso]) {
    assert.match(t.ora, /^([01]\d|2[0-3]):[0-5]\d$/);
    assert.ok(treni.calendari[t.calendario] && t.luogo && (t.binario || t.bus), `${verso} ${t.treno}`);
    if (t.tappa) assert.ok(inMinuti(t.tappa.ora) > inMinuti(t.ora), `${t.treno}: ${t.tappa.nome} prima della partenza`);
  }
});
