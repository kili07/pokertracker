/* ─────────────────────────────────────────────────────────────
   wrapped.js — Jahresrückblick im Stil einer Story

   Im Dezember als Hinweis auf der Übersicht und oben in der Statistik.
   Danach jederzeit unter Einstellungen > Rückblicke, für jedes
   abgeschlossene Jahr mit Sessions. Die Folien laufen von selbst weiter wie eine Instagram-Story:
   rechts tippen = weiter, links tippen = zurück, halten = Pause.

   Wird VOR app.js geladen: app.js ruft beim Start schon render() auf, und
   das braucht renderWrappedEntry(). Die Helfer aus app.js (db, profit,
   hours, esc, signed …) werden erst beim Aufruf gebraucht, dann gibt es
   sie längst.
   ───────────────────────────────────────────────────────────── */
'use strict';

const WR_SLIDE_MS = 7000;            // Anzeigedauer einer Folie
const WR_HOLD_MS = 220;              // ab so langem Drücken ist es Pause statt Tippen
const WR_MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
const WR_WD_ORDER = [1, 2, 3, 4, 5, 6, 0];          // Montag zuerst
const WR_WD_SHORT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const WR_BIN_H = 3;                                  // Uhrzeit in 3-Stunden-Fenstern

const wrNow = () => new Date();
const wrYear = () => wrNow().getFullYear();
const wrSeason = () => wrNow().getMonth() === 11;
const wrDf = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', month: 'short' });
const wrDfMonth = new Intl.DateTimeFormat('de-DE', { month: 'long' });

function wrSessions(y) {
  return db.sessions
    .filter((s) => new Date(s.date).getFullYear() === y)
    .sort((a, b) => new Date(a.date) - new Date(b.date));
}
const wrAvailable = () => wrSeason() && wrSessions(wrYear()).length > 0;

/** Jahre mit Rückblick, neuestes zuerst: jedes abgeschlossene Jahr mit
    Sessions, das laufende erst ab Dezember. So bleibt Wrapped nach dem
    Dezember über die Einstellungen erreichbar, ohne dass ein halbes Jahr
    als Rückblick erscheint. */
function wrYears() {
  const now = wrYear(), ys = new Set();
  db.sessions.forEach((s) => {
    const y = new Date(s.date).getFullYear();
    if (y < now || (y === now && wrSeason())) ys.add(y);
  });
  return [...ys].sort((a, b) => b - a);
}

/* ── Auswertung ─────────────────────────────────────────────── */
/** Alles, was die Folien brauchen, in einem Durchgang. */
function wrData(y) {
  const list = wrSessions(y);
  const d = {
    y, list, n: list.length,
    p: 0, h: 0, wins: 0,
    days: new Map(),                                   // dayKey → {p,n,t}
    months: Array.from({ length: 12 }, () => ({ p: 0, n: 0 })),
    wd: Array.from({ length: 7 }, () => ({ p: 0, n: 0 })),
    bins: Array.from({ length: 24 / WR_BIN_H }, () => ({ p: 0, n: 0, h: 0 })),
    opp: new Map(),                                    // pid → {name,em,p,n}
    types: {},
    pts: [], peak: null, low: null,
    best: null, worst: null, longest: null,
    streak: 0,
  };
  let acc = 0, run = 0;
  for (const s of list) {
    const t = new Date(s.date), p = profit(s), h = hours(s);
    d.p += p; d.h += h;
    if (p > 0) { d.wins++; run++; d.streak = Math.max(d.streak, run); } else run = 0;

    const k = dayKey(t);
    if (!d.days.has(k)) d.days.set(k, { p: 0, n: 0, t });
    d.days.get(k).p += p; d.days.get(k).n++;

    d.months[t.getMonth()].p += p; d.months[t.getMonth()].n++;
    d.wd[t.getDay()].p += p; d.wd[t.getDay()].n++;
    const b = d.bins[Math.floor(t.getHours() / WR_BIN_H)];
    b.p += p; b.n++; b.h += h;

    for (const pid of s.playerIds || []) {
      const pl = playerById(pid); if (!pl) continue;
      if (!d.opp.has(pid)) d.opp.set(pid, { name: pl.name, em: styleOf(pl).em, p: 0, n: 0 });
      const o = d.opp.get(pid); o.p += p; o.n++;
    }

    if (!d.types[s.type]) d.types[s.type] = { p: 0, n: 0, h: 0 };
    d.types[s.type].p += p; d.types[s.type].n++; d.types[s.type].h += h;

    acc += p;
    const pt = { t, y: acc };
    d.pts.push(pt);
    if (!d.peak || acc > d.peak.y) d.peak = pt;
    if (!d.low || acc < d.low.y) d.low = pt;
    if (!d.best || p > profit(d.best)) d.best = s;
    if (!d.worst || p < profit(d.worst)) d.worst = s;
    if (h && (!d.longest || h > hours(d.longest))) d.longest = s;
  }
  d.startRoll = rollAt(new Date(y, 0, 1));
  d.nowRoll = bankroll('all');
  return d;
}

/** Bester Eintrag nach Ergebnis — bei Gleichstand der mit mehr Sessions. */
function wrTop(entries) {
  return entries.filter((e) => e.n).reduce((a, e) =>
    !a || e.p > a.p || (e.p === a.p && e.n > a.n) ? e : a, null);
}
function wrFlop(entries) {
  return entries.filter((e) => e.n).reduce((a, e) => !a || e.p < a.p ? e : a, null);
}
const wrBinLabel = (i) => `${i * WR_BIN_H}–${(i + 1) * WR_BIN_H} Uhr`;
/** Große Zahl: je länger der Text, desto kleiner, damit nichts umbricht. */
const wrBigCls = (txt) => (txt.length > 10 ? 'wr-big xs' : txt.length > 7 ? 'wr-big s' : 'wr-big');

/* ── Diagramme (SVG, Farben nur über currentColor und Tokens) ─ */
/** Balken um eine Nulllinie. vals: Zahlen, labels: Beschriftung je Balken,
    hi: Index des hervorgehobenen Balkens. */
function wrBars(vals, labels, hi) {
  const W = 320, H = 150, top = 8, base = 124;
  // Nulllinie so legen, dass Plus und Minus zusammen die Höhe füllen.
  const posMax = Math.max(0, ...vals), negMax = -Math.min(0, ...vals);
  const scale = (base - top) / ((posMax + negMax) || 1);
  const zero = top + posMax * scale;
  const bw = W / vals.length;
  const bars = vals.map((v, i) => {
    const hgt = Math.max(v ? 3 : 0, Math.abs(v) * scale);
    const y = v >= 0 ? zero - hgt : zero;
    return `<rect class="wr-bar${i === hi ? ' on' : ''}${v < 0 ? ' neg' : ''}" x="${(i * bw + bw * 0.18).toFixed(1)}" y="${y.toFixed(1)}"
      width="${(bw * 0.64).toFixed(1)}" height="${hgt.toFixed(1)}" rx="3" style="--d:${i}"/>
      <text class="wr-ax${i === hi ? ' on' : ''}" x="${(i * bw + bw / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle">${esc(labels[i])}</text>`;
  }).join('');
  return `<svg class="wr-chart" viewBox="0 0 ${W} ${H}" role="img" aria-hidden="true">
    <line class="wr-zero" x1="0" x2="${W}" y1="${zero.toFixed(1)}" y2="${zero.toFixed(1)}"/>${bars}</svg>`;
}

/** Kumulierte Jahreskurve mit Hoch und Tief. */
function wrCurve(d) {
  const W = 320, H = 170, padX = 8, padY = 18;
  const ys = [0, ...d.pts.map((p) => p.y)];
  const min = Math.min(...ys), max = Math.max(...ys), rng = (max - min) || 1;
  const t0 = new Date(d.y, 0, 1).getTime(), t1 = new Date(d.y + 1, 0, 1).getTime();
  const X = (t) => padX + (W - 2 * padX) * ((t - t0) / (t1 - t0));
  const Y = (v) => padY + (H - 2 * padY) * (1 - (v - min) / rng);
  // Treppenlinie: der Stand ändert sich erst mit der nächsten Session.
  let path = `M${X(t0).toFixed(1)},${Y(0).toFixed(1)}`;
  d.pts.forEach((p) => { path += `H${X(p.t.getTime()).toFixed(1)}V${Y(p.y).toFixed(1)}`; });
  const endX = Math.min(X(wrNow().getTime()), W - padX);
  path += `H${endX.toFixed(1)}`;
  const dot = (p, k) => `<circle class="wr-dot ${k}" cx="${X(p.t.getTime()).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="5"/>`;
  const ticks = [0, 3, 6, 9].map((m) => {
    const x = X(new Date(d.y, m, 1).getTime());
    return `<text class="wr-ax" x="${x.toFixed(1)}" y="${H - 2}">${esc(WR_MONTHS[m])}</text>`;
  }).join('');
  return `<svg class="wr-chart wr-curve" viewBox="0 0 ${W} ${H}" role="img" aria-hidden="true">
    <line class="wr-zero" x1="0" x2="${W}" y1="${Y(0).toFixed(1)}" y2="${Y(0).toFixed(1)}"/>
    <path class="wr-line" d="${path}" pathLength="1"/>
    ${d.peak.y > 0 ? dot(d.peak, 'hi') : ''}${d.low.y < 0 ? dot(d.low, 'lo') : ''}${ticks}</svg>`;
}

/* ── Folien ─────────────────────────────────────────────────── */
/* Jede Folie: {tone, html}. tone wählt das Farbpaar aus style.css
   (--wr-*). Elemente mit class="wr-a" blenden nacheinander ein, --d ist
   die Reihenfolge. Im HTML steht immer der Endwert. */
const wrA = (i, html, extra) => `<div class="wr-a${extra ? ' ' + extra : ''}" style="--d:${i}">${html}</div>`;
const wrSuit = (k, cls) => `<svg class="wr-suit ${cls}" viewBox="0 0 24 24" aria-hidden="true">${SUITS[k]}</svg>`;

function wrSlides(d) {
  const S = [];
  const winWord = (p, good, bad) => (p > 0 ? good : bad);

  // 1 · Auftakt
  S.push({ tone: 'violet', html: `
    ${wrSuit('cash', 'd1')}${wrSuit('mtt', 'd2')}${wrSuit('casino', 'd3')}
    ${wrA(0, 'Pokertracker Wrapped', 'wr-kicker')}
    ${wrA(1, `Dein<br>Pokerjahr<br><span class="wr-acc">${d.y}</span>`, 'wr-title')}
    ${wrA(2, `${plural(d.n, 'Session', 'Sessions')}, viele Entscheidungen. Zeit für die Bilanz.`, 'wr-lead')}
    ${wrA(3, 'Rechts tippen: weiter · Links: zurück · Halten: Pause', 'wr-hint')}` });

  // 2 · Zeit am Tisch
  const avg = d.h ? fmtDur(d.h * 60 / d.n) : '';
  const bigH = d.h ? `${nfa.format(Math.round(d.h * 10) / 10)} h` : String(d.n);
  S.push({ tone: 'felt', html: `
    ${wrA(0, 'Zeit am Tisch', 'wr-kicker')}
    ${wrA(1, esc(bigH), wrBigCls(bigH))}
    ${wrA(2, d.h ? 'Stunden hast Du dieses Jahr gespielt.' : (d.n === 1 ? 'Session dieses Jahr.' : 'Sessions dieses Jahr.'), 'wr-lead')}
    <div class="wr-facts">
      ${wrA(3, `<b>${d.n}</b><span>${d.n === 1 ? 'Session' : 'Sessions'}</span>`, 'wr-fact')}
      ${wrA(4, `<b>${d.days.size}</b><span>${d.days.size === 1 ? 'Spieltag' : 'Spieltage'}</span>`, 'wr-fact')}
      ${avg ? wrA(5, `<b>${esc(avg)}</b><span>Ø pro Session</span>`, 'wr-fact') : ''}
    </div>
    ${d.longest ? wrA(6, `Längste Session: <b>${esc(fmtDur(num(d.longest.durationMin)))}</b> am ${esc(wrDf.format(new Date(d.longest.date)))}${d.longest.location ? ' · ' + esc(d.longest.location) : ''}.`, 'wr-note') : ''}` });

  // 3 · Verlauf
  if (d.n >= 2) {
    S.push({ tone: 'ink', html: `
      ${wrA(0, 'Dein Jahresverlauf', 'wr-kicker')}
      ${wrA(1, `So lief ${d.y} für Dich: am Ende <b class="wr-acc">${signed(d.p)}</b>.`, 'wr-lead')}
      ${wrA(2, wrCurve(d), 'wr-fig')}
      <div class="wr-facts">
        ${d.peak.y > 0 ? wrA(3, `<b>${signed(d.peak.y)}</b><span>Höchststand · ${esc(wrDf.format(d.peak.t))}</span>`, 'wr-fact hi') : ''}
        ${d.low.y < 0 ? wrA(4, `<b>${signed(d.low.y)}</b><span>Tiefpunkt · ${esc(wrDf.format(d.low.t))}</span>`, 'wr-fact lo') : ''}
      </div>` });
  }

  // 4 · Monate
  const played = d.months.map((m, i) => Object.assign({ i }, m)).filter((m) => m.n);
  if (played.length >= 2) {
    const top = wrTop(played), flop = wrFlop(played);
    const name = wrDfMonth.format(new Date(d.y, top.i, 1));
    S.push({ tone: 'blue', html: `
      ${wrA(0, 'Monat für Monat', 'wr-kicker')}
      ${wrA(1, winWord(top.p, 'Dein stärkster Monat', 'Dein bester Monat'), 'wr-lead')}
      ${wrA(2, esc(name), 'wr-big s')}
      ${wrA(3, `<b class="wr-acc">${signed(top.p)}</b> aus ${plural(top.n, 'Session', 'Sessions')}`, 'wr-lead')}
      ${wrA(4, wrBars(d.months.map((m) => m.p), WR_MONTHS, top.i), 'wr-fig')}
      ${flop && flop.i !== top.i ? wrA(5, `Schwächster Monat: <b>${esc(wrDfMonth.format(new Date(d.y, flop.i, 1)))}</b> mit ${signed(flop.p)}.`, 'wr-note') : ''}` });
  }

  // 5 · Profitabelste Tage
  const wds = WR_WD_ORDER.map((i) => Object.assign({ i }, d.wd[i]));
  const topWd = wrTop(wds);
  const topDay = wrTop([...d.days.values()]);
  // Wochentag und Uhrzeit sagen erst ab ein paar Sessions etwas aus.
  if (d.n >= 3) S.push({ tone: 'gold', html: `
    ${wrA(0, 'Deine profitabelsten Tage', 'wr-kicker')}
    ${wrA(1, winWord(topWd.p, 'Am besten läuft es am', 'Am wenigsten verlierst Du am'), 'wr-lead')}
    ${wrA(2, esc(WOCHENTAGE[topWd.i]), 'wr-big s')}
    ${wrA(3, `<b>${signed(topWd.p)}</b> aus ${plural(topWd.n, 'Session', 'Sessions')}`, 'wr-lead')}
    ${wrA(4, wrBars(WR_WD_ORDER.map((i) => d.wd[i].p), WR_WD_ORDER.map((i) => WR_WD_SHORT[i]), WR_WD_ORDER.indexOf(topWd.i)), 'wr-fig')}
    ${topDay && topDay.p > 0 ? wrA(5, `Bester einzelner Tag: <b>${esc(wrDf.format(topDay.t))}</b> mit ${signed(topDay.p)}.`, 'wr-note') : ''}` });

  // 6 · Uhrzeit
  const bins = d.bins.map((b, i) => Object.assign({ i }, b));
  const topBin = wrTop(bins), flopBin = wrFlop(bins);
  if (d.n >= 3) S.push({ tone: 'coral', html: `
    ${wrA(0, 'Deine beste Uhrzeit', 'wr-kicker')}
    ${wrA(1, winWord(topBin.p, 'Starte zwischen', 'Am wenigsten Verlust beim Start zwischen'), 'wr-lead')}
    ${wrA(2, esc(wrBinLabel(topBin.i)), 'wr-big s')}
    ${wrA(3, `<b>${signed(topBin.p)}</b> aus ${plural(topBin.n, 'Session', 'Sessions')}${topBin.h ? ` · ${signed(topBin.p / topBin.h)}/h` : ''}`, 'wr-lead')}
    ${wrA(4, wrBars(d.bins.map((b) => b.p), d.bins.map((b, i) => String(i * WR_BIN_H)), topBin.i), 'wr-fig')}
    ${flopBin && flopBin.i !== topBin.i && flopBin.p < 0 ? wrA(5, `Lieber nicht: Start zwischen <b>${esc(wrBinLabel(flopBin.i))}</b>, ${signed(flopBin.p)}.`, 'wr-note') : ''}` });

  // 7 · Gegner
  const opp = [...d.opp.values()];
  if (opp.length) {
    const fav = opp.filter((o) => o.p > 0).sort((a, b) => b.p - a.p || b.n - a.n).slice(0, 3);
    const fear = opp.filter((o) => o.p < 0).sort((a, b) => a.p - b.p)[0];
    const row = (o, i, rank) => wrA(i, `<span class="wr-rank">${rank}</span>
      <span class="wr-who">${o.em} ${esc(o.name)}<small>${plural(o.n, 'Session', 'Sessions')} zusammen</small></span>
      <b>${signed(o.p)}</b>`, 'wr-row');
    S.push({ tone: 'paper', html: `
      ${wrA(0, 'Deine Gegner', 'wr-kicker')}
      ${fav.length ? wrA(1, fav.length === 1 ? 'Dein Lieblingsgegner' : 'Deine Lieblingsgegner', 'wr-lead strong') : ''}
      ${fav.map((o, i) => row(o, i + 2, i + 1)).join('')}
      ${fear ? wrA(6, 'Dein Angstgegner', 'wr-lead strong') + row(fear, 7, '!') : ''}
      ${wrA(8, `${plural(opp.length, 'Gegner', 'Gegner')} am Tisch erfasst. Sessions mit mehreren Gegnern zählen bei jedem mit.`, 'wr-note')}` });
  }

  // 8 · Highlights
  const bp = profit(d.best), wp = profit(d.worst);
  const where = (s) => esc(s.location || TYPES[s.type].label);
  S.push({ tone: 'violet', html: `
    ${wrA(0, 'Highlights', 'wr-kicker')}
    ${bp > 0 ? wrA(1, `<span>Größter Gewinn</span><b class="wr-acc">${signed(bp)}</b><small>${where(d.best)} · ${esc(wrDf.format(new Date(d.best.date)))}</small>`, 'wr-hl') : ''}
    ${wp < 0 ? wrA(2, `<span>Härteste Session</span><b>${signed(wp)}</b><small>${where(d.worst)} · ${esc(wrDf.format(new Date(d.worst.date)))}</small>`, 'wr-hl') : ''}
    ${d.streak ? wrA(3, `<span>Längste Gewinnserie</span><b>${d.streak}</b><small>${d.streak === 1 ? 'Session' : 'Sessions in Folge'} im Plus</small>`, 'wr-hl') : ''}
    ${wrA(4, `<span>Trefferquote</span><b>${nf0.format(d.wins / d.n * 100)} %</b><small>${d.wins} von ${d.n} Sessions im Plus</small>`, 'wr-hl')}` });

  // 9 · Ergebnis
  const types = TYPE_KEYS.filter((k) => d.types[k]);
  S.push({ tone: 'ink', last: true, html: `
    ${wrA(0, `Dein Ergebnis ${d.y}`, 'wr-kicker')}
    ${wrA(1, esc(signed(d.p)), wrBigCls(signed(d.p)) + ' wr-acc')}
    ${wrA(2, d.h ? `${signed(d.p / d.h)} pro Stunde · ${nfa.format(Math.round(d.h))} h gespielt` : plural(d.n, 'Session', 'Sessions'), 'wr-lead')}
    ${types.length > 1 ? `<div class="wr-split">${types.map((k, i) => wrA(3 + i,
      `<span>${esc(TYPES[k].label)}</span><small>${plural(d.types[k].n, 'Session', 'Sessions')}</small><b>${signed(d.types[k].p)}</b>`, 'wr-srow')).join('')}</div>` : ''}
    ${wrA(6, `Bankroll am 1. Januar <b>${money(d.startRoll)}</b>, heute <b>${money(d.nowRoll)}</b>.`, 'wr-note')}
    ${wrA(7, winWord(d.p, 'Starkes Jahr. Bis nächstes Jahr am Tisch.', 'Nicht Dein Jahr. Nächstes Jahr wird abgerechnet.'), 'wr-lead strong')}
    <div class="wr-end">
      <button class="wr-btn" data-wr="again">Nochmal ansehen</button>
      <button class="wr-btn solid" data-wr="close">Fertig</button>
    </div>` });
  return S;
}

/* ── Story-Steuerung ────────────────────────────────────────── */
const wr = { slides: [], i: 0, paused: false, holdT: 0, held: false, downAt: 0 };
const wrBox = () => $('#wrapped');
const wrIsOpen = () => { const b = wrBox(); return !!b && !b.classList.contains('hidden'); };

function openWrapped(y) {
  y = Number(y) || wrYear();
  if (!wrYears().includes(y)) { toast('Den Jahresrückblick gibt es ab Dezember.'); return; }
  wr.slides = wrSlides(wrData(y));
  const box = wrBox();
  $('#wrBars').innerHTML = wr.slides.map(() => '<span><i></i></span>').join('');
  box.classList.remove('hidden');
  document.body.classList.add('wr-on');
  armBack();                                  // Zurück schließt den Rückblick
  wrShow(0);
}

function closeWrapped() {
  const box = wrBox(); if (!box) return;
  box.classList.add('hidden');
  document.body.classList.remove('wr-on');
  $('#wrStage').innerHTML = '';
  wr.paused = false; box.classList.remove('paused');
  applyLook();                                // Systemleiste wieder in Theme-Farbe
}

function wrShow(i) {
  wr.i = Math.max(0, Math.min(i, wr.slides.length - 1));
  const sl = wr.slides[wr.i];
  const box = wrBox(), stage = $('#wrStage');
  // Tonart an den ganzen Rückblick hängen: Balken und Schließen-Knopf
  // liegen außerhalb der Folie und sollen trotzdem mitfärben.
  box.className = 'wr wr-t-' + sl.tone;
  box.style.setProperty('--wr-ms', WR_SLIDE_MS + 'ms');
  stage.innerHTML = `<div class="wr-slide" role="group" aria-roledescription="Folie"
    aria-label="${wr.i + 1} von ${wr.slides.length}">${sl.html}</div>`;
  // Fortschritt: fertige Balken voll, der aktuelle läuft per CSS-Animation.
  // Deren Ende schaltet weiter, so hängt die Zeit an einer einzigen Stelle.
  $$('#wrBars span').forEach((b, k) => {
    b.className = k < wr.i ? 'done' : k === wr.i ? 'run' : '';
  });
  const run = $('#wrBars .run i');
  if (run) {
    run.style.animation = 'none'; void run.offsetWidth; run.style.animation = '';
    run.onanimationend = () => { if (!sl.last) wrShow(wr.i + 1); };
  }
  const meta = $('meta[name="theme-color"]');
  const bg = getComputedStyle(box).getPropertyValue('--wr-bg').trim();
  if (meta && bg) meta.content = bg;
  wrPause(false);
}

function wrPause(on) {
  wr.paused = on;
  wrBox().classList.toggle('paused', on);
}

function wrStep(dir) {
  if (dir > 0 && wr.i === wr.slides.length - 1) return;   // letzte Folie bleibt stehen
  wrShow(wr.i + dir);
}

function wireWrapped() {
  const box = wrBox(); if (!box) return;
  const stage = $('#wrStage');

  stage.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    wr.held = false; wr.downAt = Date.now();
    clearTimeout(wr.holdT);
    wr.holdT = setTimeout(() => { wr.held = true; wrPause(true); }, WR_HOLD_MS);
  });
  const up = (e, cancel) => {
    clearTimeout(wr.holdT);
    if (!wr.downAt) return;
    wr.downAt = 0;
    if (wr.held || cancel) { wr.held = false; wrPause(false); return; }
    if (e.target.closest('button')) return;
    const r = stage.getBoundingClientRect();
    wrStep(e.clientX - r.left < r.width * 0.3 ? -1 : 1);
  };
  stage.addEventListener('pointerup', (e) => up(e, false));
  stage.addEventListener('pointercancel', (e) => up(e, true));
  stage.addEventListener('contextmenu', (e) => e.preventDefault());   // langes Drücken ohne Menü

  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-wr]'); if (!b) return;
    if (b.dataset.wr === 'close') closeWrapped();
    if (b.dataset.wr === 'again') wrShow(0);
  });
  document.addEventListener('keydown', (e) => {
    if (!wrIsOpen()) return;
    if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); wrStep(1); }
    if (e.key === 'ArrowLeft') wrStep(-1);
    if (e.key === 'Escape') closeWrapped();
  });
  document.addEventListener('visibilitychange', () => {
    if (wrIsOpen()) wrPause(document.hidden);
  });
  document.body.addEventListener('click', (e) => {
    const b = e.target.closest('[data-wr-open]');
    if (b) openWrapped(b.dataset.wrOpen);
  });
}

/* ── Einstieg auf Übersicht und Statistik ──────────────────── */
function renderWrappedEntry() {
  const on = wrAvailable();
  const y = wrYear();
  const html = `<button class="wr-entry" data-wr-open>
      <span class="wr-entry-k">Wrapped ${y}</span>
      <span class="wr-entry-t">Dein Pokerjahr ist da</span>
      <span class="wr-entry-go" aria-hidden="true">▶</span></button>`;
  // In der Titelzeile nur eine kleine Marke, damit die Übersicht das ganze
  // Jahr über gleich viele Sessions zeigt.
  const pill = `<button class="wr-pill" data-wr-open>Wrapped ${y} <span aria-hidden="true">▶</span></button>`;
  [['#wrBanner', pill], ['#wrStatEntry', html]].forEach(([id, markup]) => {
    const box = $(id); if (!box) return;
    box.classList.toggle('hidden', !on);
    box.innerHTML = on ? markup : '';
  });
}
