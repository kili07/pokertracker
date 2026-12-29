/* ─────────────────────────────────────────────────────────────
   app.js — Pokertracker
   ───────────────────────────────────────────────────────────── */
'use strict';

/* Bewusst derselbe Schlüssel wie in 1.x: 2.0 kommt als normales Update auf
   schon installierte Apps, die vorhandenen Daten sollen einfach da sein.
   normalize() ergänzt, was in älteren Datensätzen noch fehlt. */
const KEY = 'pokertracker.v1';
/* Bei jeder Änderung hochzählen — wird in den Einstellungen angezeigt,
   damit sich auf dem Handy prüfen lässt, welche Fassung wirklich läuft. */
const APP_VERSION = '3.0.5';

// iOS Safari ignoriert user-scalable=no, deshalb die Zoom-Geste abfangen.
document.addEventListener('gesturestart', (e) => e.preventDefault());

/* Darstellung. `bar` ist die Hintergrundfarbe des Themes und landet im
   <meta name="theme-color">, damit die Systemleiste des Handys mitzieht —
   sie muss mit --bg in style.css übereinstimmen. */
const THEME_KEY = 'pokertracker.theme';
const THEMES = {
  midnight: { label: 'Midnight', note: 'Tiefblau, ruhig',    bar: '#0b0e14' },
  daylight: { label: 'Daylight', note: 'Hell, für den Tag',  bar: '#f3f5f9' },
  felt:     { label: 'Felt',     note: 'Pokertisch & Gold',  bar: '#0b1511' },
  neon:     { label: 'Neon',     note: 'Schwarz mit Cyan',   bar: '#06070c' },
  sunset:   { label: 'Sunset',   note: 'Warmes Dunkel, Bernstein', bar: '#1c1210' },
  blossom:  { label: 'Blossom',  note: 'Sanftes Hell, Rosé', bar: '#faf3f2' },
};
const THEME_KEYS = Object.keys(THEMES);

/* Designs. „Klassisch" ist die bisherige Oberfläche mit den Farbschemata oben.
   Die anderen vier (Entwürfe A bis D aus „PWA Startseiten") bringen eigene
   Farben, Schriften und eine eigene Übersicht mit — das Farbschema ruht dann.
   Wer nichts umstellt, bleibt klassisch. `bar` muss --bg in style.css
   entsprechen, wie bei THEMES. */
const UI_KEY = 'pokertracker.ui';
const UIS = {
  classic: { label: 'Klassisch',   note: 'Bisheriges Design, mit Farbschema', bar: null },
  chips:   { label: 'Filz und Chips', note: 'Tischgrün, Bankroll als Chipstapel', bar: '#0e4d36' },
  playcard:{ label: 'Spielkarte',  note: 'Hell, Bankroll als Kartenindex',    bar: '#e4e2dc' },
  curve:   { label: 'Kurve',       note: 'Dunkel, Verlauf im Mittelpunkt',    bar: '#111315' },
  month:   { label: 'Monatsblatt', note: 'Hell, Kalender mit Spieltagen',     bar: '#f7f6f2' },
};
const UI_KEYS = Object.keys(UIS);

const TYPES = {
  cash:   { label: 'Cash Game', short: 'CASH', em: '♠️' },
  mtt:    { label: 'Turnier',   short: 'MTT',  em: '🏆' },
  casino: { label: 'Casino',    short: 'CAS',  em: '🎰' },
};
const TYPE_KEYS = ['cash', 'mtt', 'casino'];

/* Spielertypen für die Gegner-Einschätzung. Die Namen hier sind nur die
   Voreinstellung — wer lieber eigene Begriffe benutzt, überschreibt sie in den
   Einstellungen, der Wert landet dann in db.styleNames. Die Schlüssel
   ('fish', 'nit', …) bleiben davon unberührt, sonst würden die Gegner-Profile
   ihre Zuordnung verlieren. */
const P_STYLES = {
  unknown: { label: 'Unbekannt', em: '❔' },
  fish:    { label: 'Fisch',     em: '🐟' },
  nit:     { label: 'Nit',       em: '🪨' },
  tag:     { label: 'TAG',       em: '🎯' },
  lag:     { label: 'LAG',       em: '⚡' },
  maniac:  { label: 'Maniac',    em: '🔥' },
};
const P_STYLE_KEYS = Object.keys(P_STYLES);

/* Gängige Cash-Stakes als Vorschlagsliste. Eigene Werte sind über „＋ Andere
   Stakes" trotzdem möglich und wandern danach mit in die Auswahl. */
const STAKES_PRESETS = ['0,05/0,10', '0,10/0,25', '0,25/0,50', '0,50/1',
  '1/2', '1/3', '2/5', '5/10', '10/25', '25/50'];

/* ── Persistenz ─────────────────────────────────────────────── */
/** Frische Grundstruktur. Wird beim Laden und beim Backup-Import als Basis
    benutzt, damit später ergänzte Felder in alten Daten nicht fehlen. */
const blank = () => ({
  v: 3,
  sessions: [],   // {id,type,date,location,durationMin,…,notes,tags,playerIds}
  txns: [],       // {id,type,date,amount,note,kind?}   Ein-/Auszahlungen
  live: null,     // laufende Session
  tags: ['Gut gespielt', 'Tilt', 'Müde', 'Guter Tisch', 'Schwerer Tisch'],
  players: [],    // {id,name,style,loose,aggro,traits,looks,notes:[{id,date,text,sessionId}]}
  playerTags: ['Callt zu viel', 'Foldet zu viel', '3-Bettet light', 'Bluffed oft',
    'Limpt', 'Tiltet schnell', 'Spielt Position', 'Overbets', 'Nur Premium'],
  theme: 'midnight',   // Darstellung, siehe THEMES
  ui: 'classic',       // Design, siehe UIS; Farbschema gilt nur bei 'classic'
  setup: false,        // Start-Bankroll schon abgefragt?
  lastBackup: null,    // ISO-Datum des letzten Backups
  lastBackupCount: 0,  // Anzahl Einträge zu dem Zeitpunkt
  snoozeBackup: 0,     // Hinweis bis zu diesem Zeitstempel ausgeblendet

  styleNames: {},      // eigene Namen der Spielertypen, z.B. {fish:'Spender'}
  /* Orte getrennt je Bereich: im Casino spielst Du woanders als im Turnier,
     eine gemeinsame Liste wäre in der Auswahl nur im Weg. Gefüllt wird sie
     aus den gespeicherten Sessions plus dem, was hier von Hand dazukommt. */
  locations: { cash: [], mtt: [], casino: [] },
  stakesList: [],      // eigene Stakes zusätzlich zu STAKES_PRESETS
  /* Vorlagen: fertig ausgefüllte Sessions ohne Ergebnis, ein Tipp startet.
     {id, name, type, data:{stakes,location,buyin,…}, stackEvery, used} */
  templates: [],
  defaults: {          // Vorbelegung neuer Sessions
    type: 'cash',
    stakes: '',
    location: { cash: '', mtt: '', casino: '' },
    buyin: 20,         // Cash-Buy-in, vorausgewählt im Betragswähler
    stackEvery: 30,    // Stack-Abfrage alle … Minuten, 0 = aus
  },
});

let db = blank();

/** Einen fremden Datensatz (aus localStorage oder aus einem Backup) auf die
    aktuelle Struktur bringen. Object.assign allein reicht nicht: es ersetzt
    verschachtelte Objekte im Ganzen, ein älteres `defaults` ohne das Feld
    `location` würde die Vorgabe also nicht ergänzen, sondern löschen.
    Alles, was die App erwartet, wird hier nachgezogen — Daten aus dem
    Datensatz haben dabei immer Vorrang vor der Vorgabe. */
function normalize(src) {
  // Zwei getrennte Aufrufe: das eine Objekt wird befüllt, das andere bleibt
  // als unveränderte Vorgabe zum Nachschlagen stehen.
  const base = blank();
  const d = Object.assign(blank(), src || {});
  delete d.meta;                                   // Kopfdaten des Backups gehören nicht in die Daten

  d.sessions = Array.isArray(d.sessions) ? d.sessions : [];
  d.txns = Array.isArray(d.txns) ? d.txns : [];
  d.players = Array.isArray(d.players) ? d.players : [];
  d.tags = Array.isArray(d.tags) && d.tags.length ? d.tags : base.tags;
  d.playerTags = Array.isArray(d.playerTags) && d.playerTags.length ? d.playerTags : base.playerTags;
  d.stakesList = Array.isArray(d.stakesList) ? d.stakesList : [];
  d.styleNames = d.styleNames && typeof d.styleNames === 'object' ? d.styleNames : {};

  // Ältere Sessions haben weder Tag- noch Gegnerliste — ohne die Arrays
  // stolpern Filter und Auswertungen über undefined.
  d.sessions.forEach((s) => {
    if (!s.id) s.id = uid();
    if (!Array.isArray(s.tags)) s.tags = [];
    if (!Array.isArray(s.playerIds)) s.playerIds = [];
  });
  d.players.forEach((p) => {
    if (!p.id) p.id = uid();
    if (!Array.isArray(p.notes)) p.notes = [];
    if (!Array.isArray(p.traits)) p.traits = [];
    if (!Array.isArray(p.looks)) p.looks = [];      // Aussehen (Cap, Brille …) für Gegner ohne Namen
  });

  const loc = d.locations && typeof d.locations === 'object' ? d.locations : {};
  d.locations = {};
  TYPE_KEYS.forEach((k) => { d.locations[k] = Array.isArray(loc[k]) ? loc[k] : []; });

  const def = d.defaults && typeof d.defaults === 'object' ? d.defaults : {};
  const defLoc = def.location && typeof def.location === 'object' ? def.location : {};
  d.defaults = {
    type: TYPE_KEYS.includes(def.type) ? def.type : 'cash',
    stakes: def.stakes || '',
    location: {},
    buyin: num(def.buyin) > 0 ? num(def.buyin) : base.defaults.buyin,
    stackEvery: [0, 15, 30, 60].includes(Number(def.stackEvery)) ? Number(def.stackEvery) : base.defaults.stackEvery,
  };
  d.templates = (Array.isArray(d.templates) ? d.templates : [])
    .filter((t) => t && TYPE_KEYS.includes(t.type) && t.data && typeof t.data === 'object')
    .map((t) => Object.assign({}, t, { id: t.id || uid(), name: String(t.name || ''), stackEvery: Number(t.stackEvery) || 0 }));
  TYPE_KEYS.forEach((k) => { d.defaults.location[k] = defLoc[k] || ''; });

  if (!THEMES[d.theme]) d.theme = 'midnight';
  if (!UIS[d.ui]) d.ui = 'classic';
  d.v = base.v;
  return d;
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    db = normalize(parsed);
    // Daten aus einer Fassung vor den Themes: das zuletzt gesetzte Theme
    // steht dann nur im Spiegel, nicht im Datensatz.
    if (!parsed.theme) db.theme = localStorage.getItem(THEME_KEY) || db.theme;
  } catch (e) { console.warn('Laden fehlgeschlagen', e); }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); }
  catch (e) { toast('Speichern fehlgeschlagen!'); console.error(e); }
}

/** Theme aufs Dokument legen. Der Spiegel in THEME_KEY ist das, was das
    Startskript in index.html liest — ohne ihn flackert der Start. */
function applyTheme(t) {
  if (!THEMES[t]) t = 'midnight';
  db.theme = t;
  try { localStorage.setItem(THEME_KEY, t); } catch (e) { /* nicht schlimm */ }
  applyLook();
}

/** Design und Farbschema aufs Dokument legen. Kurve und Monatsblatt laufen
    in style.css als eigene data-theme-Werte: so greift keine der
    Theme-Sonderregeln (Tabbar-Silhouetten) aus Versehen mit. Das gewählte
    Farbschema bleibt in db.theme stehen und kommt beim Zurückschalten wieder. */
function applyLook() {
  const u = UIS[db.ui] ? db.ui : 'classic';
  const root = document.documentElement;
  if (u === 'classic') { root.dataset.theme = db.theme; delete root.dataset.ui; }
  else { root.dataset.theme = u; root.dataset.ui = u; }
  const meta = $('meta[name="theme-color"]');
  if (meta) meta.content = UIS[u].bar || THEMES[db.theme].bar;
  try { localStorage.setItem(UI_KEY, u); } catch (e) { /* nicht schlimm */ }
}

function applyUi(u) {
  db.ui = UIS[u] ? u : 'classic';
  applyLook();
}

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/* ── Formatierung ───────────────────────────────────────────── */
const nf0 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
const nf2 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nfa = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });

// Typografisches Minus (−) wie in den Platzhaltern zählt mit, sonst wird −20 zu 0.
const num = (v) => { const n = parseFloat(String(v).replace('\u2212', '-').replace(',', '.')); return isFinite(n) ? n : 0; };
/* Zahl für ein Textfeld vorbelegen: deutsches Komma, ohne Tausenderpunkt
   (den würde num() beim Zurücklesen als Dezimaltrenner missverstehen). */
const commaNum = (v) => String(v).replace('.', ',');
const money = (v) => (v < 0 ? '−' : '') + nfa.format(Math.abs(v)) + ' €';
const signed = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + nfa.format(Math.abs(v)) + ' €';
const cls = (v) => (v > 0 ? 'up' : v < 0 ? 'down' : '');
const pct = (v) => nfa.format(v * 100) + ' %';
const plural = (n, ein, viele) => `${n} ${n === 1 ? ein : viele}`;

function fmtDur(min) {
  min = Math.round(min);
  if (min < 60) return min + ' min';
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h}:${String(m).padStart(2, '0')} h` : `${h} h`;
}
function fmtClock(ms) {
  const t = Math.max(0, Math.floor(ms / 1000));
  return [Math.floor(t / 3600), Math.floor(t / 60) % 60, t % 60]
    .map((n) => String(n).padStart(2, '0')).join(':');
}
const dfShort = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: 'short' });
const dfLong = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
const fmtDate = (iso) => dfShort.format(new Date(iso));

function localISO(d) {   // datetime-local braucht lokale Zeit ohne Zone
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/* ── DOM-Helfer ─────────────────────────────────────────────── */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g,
  (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), 2200);
}

/* ── Session-Mathematik ─────────────────────────────────────── */
function invested(s) {
  if (s.type === 'cash') return num(s.buyin);
  if (s.type === 'mtt') return (num(s.buyin) + num(s.fee)) * Math.max(1, num(s.entries) || 1) + num(s.addon);
  return 0;
}
function returned(s) {
  if (s.type === 'cash') return num(s.cashout);
  if (s.type === 'mtt') return num(s.prize);
  return 0;
}
function profit(s) {
  return s.type === 'casino' ? num(s.result) : returned(s) - invested(s);
}
const hours = (s) => num(s.durationMin) / 60;

const sessionsOf = (k) => k === 'all' ? db.sessions : db.sessions.filter((s) => s.type === k);
const txnsOf = (k) => k === 'all' ? db.txns : db.txns.filter((t) => t.type === k);

function bankroll(k) {
  return sessionsOf(k).reduce((a, s) => a + profit(s), 0)
       + txnsOf(k).reduce((a, t) => a + num(t.amount), 0);
}
const totalProfit = (k) => sessionsOf(k).reduce((a, s) => a + profit(s), 0);

/** Chronologische Bankroll-Kurve: kumulierte Summe aller Ereignisse. */
function curve(k) {
  const ev = [
    ...sessionsOf(k).map((s) => ({ d: s.date, v: profit(s), s })),
    ...txnsOf(k).map((t) => ({ d: t.date, v: num(t.amount), t })),
  ].sort((a, b) => new Date(a.d) - new Date(b.d));
  let acc = 0;
  return ev.map((e) => ({ ...e, y: (acc += e.v) }));
}

/* ── Gegner ─────────────────────────────────────────────────── */
const playerById = (id) => db.players.find((p) => p.id === id);
const sessionsWith = (pid) => db.sessions.filter((s) => (s.playerIds || []).includes(pid));

/** Angezeigter Name eines Spielertyps — eigener Name aus den Einstellungen,
    sonst der vorgegebene. */
const styleLabel = (k) => (db.styleNames && db.styleNames[k]) || (P_STYLES[k] || P_STYLES.unknown).label;
/** {label, em} eines Gegners, mit dem angezeigten Namen. */
function styleOf(p) {
  const k = P_STYLES[p && p.style] ? p.style : 'unknown';
  return { label: styleLabel(k), em: P_STYLES[k].em, key: k };
}

/** Legt an oder liefert den vorhandenen Spieler — Namensvergleich ohne
    Groß-/Kleinschreibung, damit "Max" und "max" nicht zweimal auftauchen. */
function findOrCreatePlayer(name) {
  const n = String(name || '').trim();
  if (!n) return null;
  const hit = db.players.find((p) => p.name.toLowerCase() === n.toLowerCase());
  if (hit) return hit;
  const p = {
    id: uid(), name: n, style: 'unknown', loose: 3, aggro: 3,
    traits: [], notes: [], createdAt: new Date().toISOString(),
  };
  db.players.push(p);
  return p;
}

function addPlayerNote(pid, text, sessionId) {
  const p = playerById(pid); if (!p || !String(text).trim()) return;
  p.notes.push({ id: uid(), date: new Date().toISOString(), text: String(text).trim(), sessionId: sessionId || null });
  save();
}

/* ── Gegner ohne Namen ──────────────────────────────────────────
   Am Tisch kennt man den Namen meist nicht, wohl aber Typ und Aussehen.
   Daraus entsteht ein vorläufiger Name („Sitz 3 (Cap, Maniac)“), der
   Gegner ist trotzdem ein normaler Spieler: beim nächsten Mal steht er
   unter den bekannten, und der echte Name lässt sich im Profil nachtragen. */
const PLAYER_LOOKS = ['Cap', 'Brille', 'Bart', 'Hoodie', 'Kopfhörer', 'Tattoo'];
const dfHM = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });

function anonName(seat, style, looks) {
  const typ = style && style !== 'unknown' ? styleLabel(style) : '';
  const bits = [...(looks || []), typ].filter(Boolean).join(', ');
  if (seat) return bits ? `Sitz ${seat} (${bits})` : `Sitz ${seat}`;
  return bits;
}

/** Zwei Fremde mit Cap am selben Sitz sind nicht dieselbe Person, deshalb
    bekommt ein schon vergebener Name eine Zahl statt den alten Spieler. */
function createAnonPlayer(seat, style, looks, typed) {
  const base = String(typed || '').trim() || anonName(seat, style, looks) || 'Gegner';
  if (typed) {
    // Getippter Name: wer schon existiert, ist gemeint (wie bisher).
    const hit = db.players.find((p) => p.name.toLowerCase() === base.toLowerCase());
    if (hit) return hit;
  }
  let name = base, i = 2;
  while (db.players.some((p) => p.name.toLowerCase() === name.toLowerCase())) name = `${base} ${i++}`;
  const p = findOrCreatePlayer(name);
  p.style = P_STYLES[style] ? style : 'unknown';
  p.looks = [...(looks || [])];
  save();
  return p;
}

/** Kurzer Text für den runden Platz am Tisch: der Typ statt eines Emojis. */
const styleShort = (k) => (P_STYLES[k] && k !== 'unknown' ? styleLabel(k) : '?');
/** Am Sitz reicht „Cap, Brille“: die Sitznummer zeigt der Platz selbst. */
const seatName = (p) => (p.looks && p.looks.length && /^Sitz \d+/.test(p.name) ? p.looks.join(', ') : p.name);

/* Beobachtungs-Bausteine: die Liste aus den Einstellungen, grob nach
   Preflop und Postflop sortiert. Eigene Bausteine, die in kein Muster
   passen, landen unter „Allgemein“; bleibt nur eine Gruppe, entfällt
   die Einteilung ganz. */
function obsGroups() {
  const pre = /limp|3-?bet|4-?bet|open|rais|premium|preflop|steal|squeez|straddle/i;
  const post = /flop|turn|river|bluff|overbet|c-?bet|check|donk|float|call|fold|showdown|slowplay/i;
  const g = { Preflop: [], Postflop: [], Allgemein: [] };
  db.playerTags.forEach((t) => g[pre.test(t) ? 'Preflop' : post.test(t) ? 'Postflop' : 'Allgemein'].push(t));
  const used = Object.keys(g).filter((k) => g[k].length);
  return used.length > 1 ? used.map((k) => [k, g[k]]) : [['Beobachtung', db.playerTags]];
}
function obsChipsHTML(id) {
  return `<div id="${id}">${obsGroups().map(([lbl, tags]) => `<div class="r4-lbl">${esc(lbl)}</div>
    <div class="chippick flow">${tags.map((t) =>
      `<button type="button" data-obs="${esc(t)}">${esc(t)}</button>`).join('')}</div>`).join('')}</div>`;
}
const obsPicked = (id) => $$('#' + id + ' button.on').map((b) => b.dataset.obs);

/** Typ (einer) und Aussehen (mehrere) für einen neuen Gegner. */
function newOppFieldsHTML(id, style, looks) {
  return `<div class="r4-lbl">Typ</div>
    <div class="chippick flow" id="${id}_style">${P_STYLE_KEYS.filter((k) => k !== 'unknown').map((k) =>
      `<button type="button" data-st="${k}"${k === style ? ' class="on"' : ''}>${esc(styleLabel(k))}</button>`).join('')}</div>
    <div class="r4-lbl">Erkennbar an</div>
    <div class="chippick flow" id="${id}_looks">${PLAYER_LOOKS.map((l) =>
      `<button type="button" data-look="${esc(l)}"${(looks || []).includes(l) ? ' class="on"' : ''}>${esc(l)}</button>`).join('')}</div>`;
}
/** Tipp in Typ oder Aussehen verarbeiten; true, wenn er dorthin gehörte.
    Typ: ein zweiter Tipp nimmt ihn wieder weg, sonst gäbe es kein „unbekannt“.
    Als Funktion für Delegation, weil der Tisch sein HTML ständig neu baut. */
function toggleNewOpp(e, id) {
  const st = e.target.closest('#' + id + '_style [data-st]');
  if (st) {
    const was = st.classList.contains('on');
    $$('#' + id + '_style button').forEach((x) => x.classList.remove('on'));
    if (!was) st.classList.add('on');
    return true;
  }
  const lk = e.target.closest('#' + id + '_looks [data-look]');
  if (lk) { lk.classList.toggle('on'); return true; }
  return false;
}
function wireNewOppFields(id, onChange) {
  [$('#' + id + '_style'), $('#' + id + '_looks')].forEach((box) => {
    if (box) box.onclick = (e) => { if (toggleNewOpp(e, id) && onChange) onChange(); };
  });
}
function readNewOpp(id) {
  const st = $('#' + id + '_style button.on');
  return { style: st ? st.dataset.st : 'unknown', looks: $$('#' + id + '_looks button.on').map((b) => b.dataset.look) };
}

/** Kennzahlen eines Gegners: wie oft zusammen gespielt, wie Du dabei abgeschnitten hast. */
function playerStats(pid) {
  const list = sessionsWith(pid);
  const p = list.reduce((a, s) => a + profit(s), 0);
  const h = list.reduce((a, s) => a + hours(s), 0);
  const last = list.reduce((a, s) => (!a || new Date(s.date) > new Date(a) ? s.date : a), null);
  return { n: list.length, profit: p, hours: h, last, list };
}

/* ── Navigation ─────────────────────────────────────────────── */
const TITLES = { home: 'Übersicht', sessions: 'Sessions', players: 'Gegner', stats: 'Statistik', ev: 'EV-Rechner' };
let view = 'home';

function nav(v) {
  if (v !== 'home') armBack();            // Zurück führt dann erst auf die Übersicht
  view = v;
  document.body.dataset.view = v;          // für Regeln, die nur auf der Übersicht gelten
  $$('.view').forEach((s) => s.classList.toggle('hidden', s.id !== 'view-' + v));
  $$('.tabbar button[data-nav]').forEach((b) => b.classList.toggle('on', b.dataset.nav === v));
  // Kurve und Monatsblatt haben auf der Übersicht einen eigenen Kopf.
  $('#viewTitle').textContent = v === 'home' && db.ui !== 'classic' ? '' : TITLES[v];
  window.scrollTo(0, 0);
  render();
}

function render() {
  if (view === 'home') { renderHome(); }
  else if (view === 'sessions') { renderSessions(); }
  else if (view === 'players') { renderPlayers(); }
  else if (view === 'stats') { renderStats(); }
  renderWrappedEntry();                    // Jahresrückblick, nur im Dezember (wrapped.js)
  renderLiveBar();
  fitHome();                               // erst jetzt steht die Höhe der Live-Leiste fest
  fitCard();
}

/* ── Backup-Erinnerung ──────────────────────────────────────── */
/** Liefert den Hinweistext — oder null, wenn gerade nichts ansteht.
    Absichtlich zurückhaltend: erst ab ein paar Einträgen, nach dem Wegklicken
    zwei Wochen Ruhe. Die Daten liegen nur auf dem Gerät, und wer die App
    weitergibt, kann sich nicht darauf verlassen, dass die README gelesen wird. */
function backupHint() {
  if (!db.sessions.length) return null;
  if (db.snoozeBackup && Date.now() < db.snoozeBackup) return null;

  const n = db.sessions.length + db.txns.length;
  if (!db.lastBackup) {
    return n >= 3
      ? 'Deine Daten liegen nur auf diesem Gerät. Sichere sie einmal — sonst sind sie beim Handywechsel weg.'
      : null;
  }
  const neu = n - (db.lastBackupCount || 0);
  const tage = Math.floor((Date.now() - new Date(db.lastBackup)) / 864e5);
  if (neu >= 5 || (neu > 0 && tage >= 21)) {
    return `Letztes Backup vor ${tage} Tag${tage === 1 ? '' : 'en'}, seitdem ${neu} neue${neu === 1 ? 'r Eintrag' : ' Einträge'}.`;
  }
  return null;
}

function renderBackupHint(box = $('#backupNote')) {
  if (!box) return;
  const msg = backupHint();
  box.classList.toggle('hidden', !msg);
  if (!msg) return;
  box.innerHTML = `<div class="notice-t">${esc(msg)}</div>
    <button class="btn btn-sm note-save">Sichern</button>
    <button class="link note-hide" aria-label="Ausblenden">✕</button>`;
  // Im Kasten suchen, nicht global: die klassische Übersicht und die der
  // anderen Designs haben je einen eigenen Hinweiskasten.
  box.querySelector('.note-save').onclick = exportBackup;
  box.querySelector('.note-hide').onclick = () => {
    db.snoozeBackup = Date.now() + 14 * 864e5;
    save(); renderBackupHint(box);
    fitHome(); fitCard();
  };
}

/* ── Übersicht ──────────────────────────────────────────────── */
let chartKey = 'all';

/* Die Übersicht scrollt nicht: Es werden so viele Sessions gerendert und
   fitHome() blendet von unten aus, was nicht mehr auf den Schirm passt. */
const HOME_MAX = 30;

function renderHome() {
  drawHome();
  fitHome();
}

/** Passt die Übersicht auf eine Bildschirmhöhe ein. Erst die Sessionliste
    kürzen (ohne eine einzige Zeile verschwindet sie samt Überschrift),
    reicht das nicht, Abstände und Diagramm stufenweise verdichten. Nur wenn
    selbst das nicht reicht (Handy quer), bleibt Scrollen möglich, sonst
    wäre der untere Teil unerreichbar. */
function fitHome() {
  if (view !== 'home' || db.ui === 'playcard') return;
  const home = $('#view-home');
  // offsetHeight statt scrollHeight: die Einblend-Animation zählt so nicht mit.
  const over = () => document.body.offsetHeight > window.innerHeight;
  const classic = db.ui === 'classic';
  const rows = $$(classic ? '#recentList .row' : '.fz-recent .alt-row, .cv-recent .cv-row', home);
  const list = classic ? $('#recentList').closest('.card') : home.querySelector('.fz-recent, .cv-recent');
  const extra = $$('button.mb-detail', home).slice(1);   // Monatsblatt: weitere Sessions des Tages

  for (let level = 0; level <= 3; level++) {
    home.dataset.tight = level;
    [...rows, ...extra].forEach((r) => r.classList.remove('hidden'));
    if (list) list.classList.remove('hidden');
    if (db.ui === 'curve') drawCurveChart($('#cvChart'), [150, 120, 90, 70][level]);
    for (let i = rows.length - 1; i >= 0 && over(); i--) {
      rows[i].classList.add('hidden');
      if (i === 0) list.classList.add('hidden');
    }
    for (let i = extra.length - 1; i >= 0 && over(); i--) extra[i].classList.add('hidden');
    if (!rows.length && list && over()) list.classList.add('hidden');
    // Mindestens eine Session soll sichtbar bleiben, dafür lieber verdichten.
    if (!over() && (!rows.length || !rows[0].classList.contains('hidden'))) break;
  }
}

function drawHome() {
  const alt = db.ui !== 'classic';
  $('#homeClassic').classList.toggle('hidden', alt);
  $('#homeAlt').classList.toggle('hidden', !alt);
  if (db.ui === 'chips') return renderHomeChips();
  if (db.ui === 'playcard') return renderHomeCard();
  if (db.ui === 'curve') return renderHomeCurve();
  if (db.ui === 'month') return renderHomeMonth();
  renderBackupHint();
  const total = bankroll('all');
  $('#totalBankroll').textContent = money(total);
  $('#totalBankroll').className = 'hero-value ' + cls(total);

  const p = totalProfit('all');
  const h = db.sessions.reduce((a, s) => a + hours(s), 0);
  $('#totalSub').innerHTML = db.sessions.length
    ? `${db.sessions.length} Sessions · ${nfa.format(h)} h · <span class="${cls(p)}">${signed(p)}</span> Gewinn`
    : 'Noch keine Sessions erfasst';

  $('#rollGrid').innerHTML = TYPE_KEYS.map((k) => {
    const b = bankroll(k), pr = totalProfit(k), n = sessionsOf(k).length;
    // Nur Anzeige: Ein-/Auszahlungen laufen ausschließlich über die Einstellungen.
    // Ohne Start-Bankroll und Buchungen ist der Gewinn gleich der Bankroll:
    // dann nur eine Zahl zeigen, sonst steht derselbe Betrag doppelt da.
    const same = Math.round(pr * 100) === Math.round(b * 100);
    return `<div class="roll">
      <div class="roll-name">${TYPES[k].label}</div>
      <div class="roll-val">${money(b)}</div>
      ${same ? '' : `<div class="roll-delta ${cls(pr)}">${n ? signed(pr) : '—'}</div>`}
    </div>`;
  }).join('');

  drawChart();

  const recent = [...db.sessions].sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, HOME_MAX);
  $('#recentList').innerHTML = recent.length
    ? recent.map(rowHTML).join('')
    : '<div class="empty">Tippe auf ＋ für Deine erste Session.</div>';
}

function rowHTML(s) {
  const p = profit(s);
  return `<button class="row" data-sid="${s.id}">
    <span class="pill ${s.type}">${TYPES[s.type].short}</span>
    ${s.photo ? `<img class="row-thumb" src="${s.photo}" alt="">` : ''}
    <span class="row-main">
      <span class="row-t">${esc(s.location || TYPES[s.type].label)}</span>
      <span class="row-s">${fmtDate(s.date)} · ${subLine(s)}</span>
    </span>
    <span class="row-v ${cls(p)}">${signed(p)}</span>
  </button>`;
}
function subLine(s) {
  const bits = [];
  if (s.type === 'cash' && s.stakes) bits.push(esc(s.stakes));
  if (s.type === 'mtt') {
    bits.push(money(num(s.buyin) + num(s.fee)));
    if (num(s.place)) bits.push(`Platz ${num(s.place)}${num(s.fieldSize) ? '/' + num(s.fieldSize) : ''}`);
  }
  if (num(s.durationMin)) bits.push(fmtDur(num(s.durationMin)));
  return bits.join(' · ') || '—';
}

/* ── Übersicht der Designs Kurve und Monatsblatt ────────────── */
/* Beide zeigen den laufenden Kalendermonat als Bezugsrahmen — „seit dem
   1." ist die Frage, die man sich am Tisch stellt, nicht „seit Beginn". */
const dfMonthName = new Intl.DateTimeFormat('de-DE', { month: 'long' });
const dfDayLong = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
const pad2 = (n) => String(n).padStart(2, '0');
const dayKey = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

/** Sessions eines Kalendermonats (m: 0 bis 11), neueste zuerst. */
function monthSessions(y, m) {
  const a = new Date(y, m, 1), b = new Date(y, m + 1, 1);
  return db.sessions.filter((s) => { const d = new Date(s.date); return d >= a && d < b; })
    .sort((p, q) => new Date(q.date) - new Date(p.date));
}

/** Kurzbeschreibung einer Session in einer Zeile, ohne Ort. */
function altLine(s) {
  const bits = [];
  if (s.type === 'cash') bits.push('Cash' + (s.stakes ? ' ' + esc(s.stakes) : ''));
  else if (s.type === 'mtt') {
    bits.push(num(s.place)
      ? `Turnier, Platz ${num(s.place)}${num(s.fieldSize) ? ' von ' + num(s.fieldSize) : ''}`
      : 'Turnier');
  } else bits.push(esc(s.location) || 'Casino');
  if (num(s.durationMin)) bits.push(fmtDur(num(s.durationMin)));
  return bits.join(', ');
}

/** Stundenlohn nur über Sessions mit erfasster Dauer, sonst verfälschen
    Casino-Abende ohne Zeitangabe den Wert. */
function hourly(list) {
  const timed = list.filter((s) => num(s.durationMin) > 0);
  const h = timed.reduce((a, s) => a + hours(s), 0);
  if (!h) return '—';
  const v = timed.reduce((a, s) => a + profit(s), 0) / h;
  return (v < -0.5 ? '−' : '') + nf0.format(Math.abs(v)) + ' €/h';
}

/** Bankroll je Bereich, nur Anzeige (Ein-/Auszahlungen über die Einstellungen). */
function altRolls(klass) {
  return TYPE_KEYS.map((k) => `<div class="${klass}">
      <span class="alt-k">${TYPES[k].label}</span>
      <span class="alt-v ${bankroll(k) < 0 ? 'down' : ''}">${money(bankroll(k))}</span>
    </div>`).join('');
}

/** Großer Knopf: neue Session, bei laufender Session deren Ansicht. */
function altStartBtn(klass, label) {
  return `<button class="${klass}" data-act="new">${db.live ? 'Laufende Session öffnen' : label}</button>`;
}

/** Datum als „Sa 7.11." für die Sessionlisten von Filz und Spielkarte. */
const WD_SHORT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const dateShort = (iso) => { const d = new Date(iso); return `${WD_SHORT[d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}.`; };

/** Letzte Sessions als schlichte Zeilen (Datum, Beschreibung, Ergebnis). */
function altRecent(prefix, emptyText) {
  const recent = [...db.sessions].sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, HOME_MAX);
  return `<div class="${prefix}-recent">
      <div class="alt-recent-head"><h2>Letzte Sessions</h2><button class="link" data-nav="sessions">Alle</button></div>
      ${recent.length ? recent.map((s) => `<button class="alt-row" data-sid="${s.id}">
          <span class="alt-date">${dateShort(s.date)}</span>
          <span class="alt-desc">${altLine(s)}</span>
          <span class="alt-val ${profit(s) < 0 ? 'down' : ''}">${signed(profit(s))}</span>
        </button>`).join('') : `<div class="empty">${emptyText}</div>`}
    </div>`;
}

/* ── Filz und Chips ────────────────────────────────────────── */
/** Wert eines Chips: 100 € wie im Entwurf, bei großen Bankrolls die nächste
    runde Stufe, damit der höchste Stapel höchstens 15 Chips hat. */
function chipUnit(max) {
  const steps = [100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 20000, 25000, 50000, 100000];
  return steps.find((u) => max / u <= 15) || Math.ceil(max / 15 / 100000) * 100000;
}

function renderHomeChips() {
  const now = new Date();
  const list = monthSessions(now.getFullYear(), now.getMonth());
  const mp = list.reduce((a, s) => a + profit(s), 0);
  const total = bankroll('all');
  const unit = chipUnit(Math.max(0, ...TYPE_KEYS.map((k) => bankroll(k))));

  const stacks = TYPE_KEYS.map((k) => {
    const b = bankroll(k);
    // Angebrochene Chips aufrunden: auch 30 € sollen sichtbar etwas sein.
    const n = b > 0 ? Math.max(1, Math.round(b / unit)) : 0;
    return `<div class="fz-roll">
        <span class="fz-stack fz-${k}${n ? '' : ' fz-zero'}" role="img"
          aria-label="${n ? `Stapel aus ${n} ${n === 1 ? 'Chip' : 'Chips'}` : 'Kein Chip'}" style="height:${n ? n * 11 : 4}px"></span>
        <span class="fz-k">${TYPES[k].label}</span>
        <span class="fz-v ${b < 0 ? 'down' : ''}">${money(b)}</span>
      </div>`;
  }).join('');

  $('#homeAlt').innerHTML = `
    <div class="fz-head">
      <span class="alt-k">Bankroll gesamt</span>
      <span class="fz-big ${total < 0 ? 'down' : ''}">${money(total)}</span>
      <span class="fz-sub">${dfMonthName.format(now)} <b class="${mp < 0 ? 'down' : ''}">${signed(mp)}</b> in ${plural(list.length, 'Session', 'Sessions')}</span>
    </div>
    <div class="notice hidden" id="backupNoteAlt"></div>
    <div class="fz-rolls">${stacks}</div>
    <div class="fz-hint">Ein Chip steht für ${money(unit)}. Stapel antippen, um ein- oder auszuzahlen.</div>
    ${altStartBtn('fz-start', 'Session erfassen')}
    ${altRecent('fz', 'Tippe auf „Session erfassen“ für Deine erste Session.')}`;
  renderBackupHint($('#backupNoteAlt'));
}

/* ── Spielkarte ────────────────────────────────────────────── */
/* Farbsymbole: Pik für Cash, Kreuz für Turnier, Karo (rot) für Casino. */
const SUITS = {
  cash: '<path d="M12 2C8 7 3 10 3 14.5A4.5 4.5 0 0 0 11 17c-.3 2-1 3.5-2.5 5h7c-1.5-1.5-2.2-3-2.5-5a4.5 4.5 0 0 0 8-2.5C21 10 16 7 12 2z"/>',
  mtt: '<circle cx="12" cy="7" r="4.6"/><circle cx="6.6" cy="14" r="4.6"/><circle cx="17.4" cy="14" r="4.6"/><path d="M12 11c-.2 5.5-1 8.5-3 11h6c-2-2.5-2.8-5.5-3-11z"/>',
  casino: '<path d="M12 2 20 12 12 22 4 12z"/>',
};

/* Eigene Dame (keine Kopie einer Vorlage): Brustbild im Stil alter
   Hofkarten mit Krone, offenem Haar, Perlenkette, Gewand und einem Zepter,
   dessen Spitze das Farbsymbol der Karte trägt. Als <symbol> einmal
   definiert und per <use> eingesetzt. Gewand, Ärmel, Haar und Zepterspitze
   kommen über CSS-Variablen der jeweiligen Karte (.pc-q-cash usw.), die
   in den <use>-Inhalt vererbt werden. */
const QUEEN_SVG = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
  <pattern id="pqDots" width="6" height="6" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="1" class="pa-paper"/></pattern>
  <pattern id="pqScroll" width="10" height="8" patternUnits="userSpaceOnUse"><path d="M0 6 q2.5 -5 5 0 q2.5 5 5 0" fill="none" class="pa-sline"/></pattern>
  <pattern id="pqZig" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M0 6 L3 1 L6 6Z" class="pa-ink"/></pattern>
  <symbol id="pcQueen" viewBox="0 0 120 170">
    <path d="M37 60 C30 86 32 112 40 128 L56 120 L55 66 Z" class="pa-hair pa-line"/>
    <path d="M83 60 C90 86 88 112 80 128 L64 120 L65 66 Z" class="pa-hair pa-line"/>
    <path d="M41 76 C38 92 40 108 45 120 M45 70 C43 88 45 104 49 116 M79 76 C82 92 80 108 75 120 M75 70 C77 88 75 104 71 116" fill="none" class="pa-sline"/>
    <path d="M6 170 C8 142 28 125 60 122 C92 125 112 142 114 170 Z" class="pa-gown pa-line"/>
    <path d="M6 170 C8 142 28 125 60 122 C92 125 112 142 114 170 Z" fill="url(#pqScroll)" opacity=".55"/>
    <path d="M6 170 C8 152 16 139 28 131 L40 170 Z" class="pa-sleeve pa-line"/>
    <path d="M6 170 C8 152 16 139 28 131 L40 170 Z" fill="url(#pqDots)"/>
    <path d="M114 170 C112 152 104 139 92 131 L80 170 Z" class="pa-sleeve pa-line"/>
    <path d="M114 170 C112 152 104 139 92 131 L80 170 Z" fill="url(#pqDots)"/>
    <path d="M30 129 C44 142 76 142 90 129 L86 123 C72 135 48 135 34 123 Z" class="pa-gold pa-line"/>
    <path d="M50 170 L60 137 L70 170 Z" class="pa-gold pa-line"/>
    <path d="M50 170 L60 137 L70 170 Z" fill="url(#pqZig)" opacity=".85"/>
    <rect x="54" y="98" width="12" height="28" class="pa-skin pa-line"/>
    <ellipse cx="60" cy="79" rx="15.5" ry="19.5" class="pa-skin pa-line"/>
    <path d="M44.5 72 C47 60 73 60 75.5 72 C70 66 50 66 44.5 72 Z" class="pa-hair pa-line"/>
    <path d="M50 73.5 q4 -3 8 -.5 M62 73 q4 -2.5 8 .5" fill="none" class="pa-sline"/>
    <path d="M50.5 78 q3.8 2.2 7.6 0 M61.9 78 q3.8 2.2 7.6 0" fill="none" class="pa-sline"/>
    <circle cx="54.3" cy="78.6" r="1.1" class="pa-ink"/><circle cx="65.7" cy="78.6" r="1.1" class="pa-ink"/>
    <path d="M60 79 L58.3 87.5 L61.2 88.3" fill="none" class="pa-sline"/>
    <path d="M56 92.5 q4 2.6 8 0 q-4 -1.2 -8 0Z" class="pa-red"/>
    <circle cx="51.5" cy="86" r="3" class="pa-red" opacity=".22"/><circle cx="68.5" cy="86" r="3" class="pa-red" opacity=".22"/>
    <path d="M42 60 L40 41 L49 51 L55 36 L60 49 L65 36 L71 51 L80 41 L78 60 Z" class="pa-gold pa-line"/>
    <path d="M42 58 H78 L78.6 64 H41.4 Z" class="pa-gold pa-line"/>
    <circle cx="40" cy="40" r="2.4" class="pa-paper pa-line"/><circle cx="55" cy="35" r="2.4" class="pa-paper pa-line"/>
    <circle cx="65" cy="35" r="2.4" class="pa-paper pa-line"/><circle cx="80" cy="40" r="2.4" class="pa-paper pa-line"/>
    <circle cx="50" cy="61" r="1.7" class="pa-red"/><circle cx="60" cy="61" r="1.9" class="pa-blue"/><circle cx="70" cy="61" r="1.7" class="pa-red"/>
    <path d="M60 46 l3 4 -3 4 -3 -4Z" class="pa-red pa-line"/>
    <path d="M45 125 C52 131 68 131 75 125" fill="none" class="pa-dash"/>
    <path d="M100 168 L104.5 62" class="pa-rod"/><path d="M100 168 L104.5 62" class="pa-rodin"/>
    <path d="M104.5 44 C101 49 96 52 96 56.5 A4.2 4.2 0 0 0 103.6 58.8 C103.4 60.6 102.8 62 101.6 63.4 H107.4 C106.2 62 105.6 60.6 105.4 58.8 A4.2 4.2 0 0 0 113 56.5 C113 52 108 49 104.5 44Z" class="pa-ink pa-fin-sp"/>
    <g class="pa-fin-cl"><circle cx="104.5" cy="48.5" r="4" class="pa-ink"/><circle cx="100" cy="55" r="4" class="pa-ink"/><circle cx="109" cy="55" r="4" class="pa-ink"/><path d="M104.5 52 C104.3 57 103.6 60.5 101.8 63.4 H107.2 C105.4 60.5 104.7 57 104.5 52Z" class="pa-ink"/></g>
    <path d="M104.5 43 L110.5 53.5 L104.5 64 L98.5 53.5Z" class="pa-red pa-line pa-fin-di"/>
    <circle cx="104.3" cy="66" r="2.4" class="pa-gold pa-line"/>
    <ellipse cx="100.5" cy="142" rx="6.5" ry="5" class="pa-skin pa-line"/>
    <path d="M95 141 q5.5 -2 11 0" fill="none" class="pa-sline"/>
  </symbol></defs></svg>`;

/* Je Bereich eine Dame: Pik für Cash Game, Kreuz für Turnier, Karo für
   Casino. Nur die oberste Karte des Stapels ist bedienbar. */
let cardIdx = 0;

function renderHomeCard() {
  const pip = (k, cls) => `<svg aria-hidden="true" class="${cls} pc-pip-${k}" viewBox="0 0 24 24">${SUITS[k]}</svg>`;
  /* Eckindex wie auf einer echten Karte: Buchstabe über dem Farbsymbol. */
  const corner = (k, rot) => `<div class="pc-corner${rot ? ' pc-corner-rot' : ''}" aria-hidden="true">
      <span class="pc-q">Q</span>${pip(k, 'pc-cpip')}</div>`;
  /* Kartenhälfte: großes Farbsymbol und die Dame. Unten dieselbe Hälfte
     um 180° gedreht, wie bei Hofkarten (punktsymmetrisch). */
  const half = (k, rot) => `<div class="pc-half${rot ? ' pc-half-rot' : ''}" aria-hidden="true">
      <div class="pc-head">${pip(k, 'pc-bigpip')}</div>
      <svg class="pc-queen" viewBox="0 0 120 170" preserveAspectRatio="xMaxYMax meet"><use href="#pcQueen"/></svg>
    </div>`;
  const face = (k, i) => {
    const b = bankroll(k), pr = totalProfit(k), n = sessionsOf(k).length;
    return `<div class="pc-face pc-q-${k}" data-i="${i}" role="group" aria-roledescription="Karte"
        aria-label="${TYPES[k].label}, ${i + 1} von ${TYPE_KEYS.length}">
      ${corner(k, false)}
      <div class="pc-court">
        ${half(k, false)}
        <div class="pc-plaque">
          <div class="pc-main">
            <span class="pc-kind">${pip(k, 'pc-suit')}${TYPES[k].label}</span>
            <span class="pc-big ${b < 0 ? 'down' : ''}">${money(b)}</span>
            <span class="pc-sub">${n ? `${signed(pr)} aus ${plural(n, 'Session', 'Sessions')}` : 'Noch keine Session'}</span>
          </div>
        </div>
        ${half(k, true)}
      </div>
      ${corner(k, true)}
    </div>`;
  };

  /* Die Karte ist die ganze Startseite: keine Sessionliste, kein eigener
     Knopf (neue Session über ＋ in der Leiste). Der Hinweis zur Sicherung
     steht über der Karte, damit fitCard() ihn bei der Höhe mitrechnet.
     Hinten liegt ein Stapel verdeckter Karten, offen ist nur die Dame des
     gewählten Bereichs. Wischen wirft sie weg, dann wird die nächste
     ausgeteilt. */
  $('#homeAlt').innerHTML = `${QUEEN_SVG}
    <div class="notice hidden" id="backupNoteAlt"></div>
    <div class="pc-card" id="pcCard" aria-roledescription="Kartenstapel" aria-label="Bankroll je Bereich, wischen zum Blättern">
      <div class="pc-stack" id="pcStack">
        <div class="pc-deck pc-deck-2" aria-hidden="true"></div>
        <div class="pc-deck pc-deck-1" aria-hidden="true"></div>
        ${TYPE_KEYS.map(face).join('')}
      </div>
      <div class="pc-dots" id="pcDots" role="tablist" aria-label="Bereich wählen">${TYPE_KEYS.map((k, i) =>
        `<button class="pc-dot" role="tab" data-card="${i}" aria-label="${TYPES[k].label}"></button>`).join('')}
        <span class="pc-dot-pill" aria-hidden="true"></span></div>
    </div>`;
  renderBackupHint($('#backupNoteAlt'));
  showCard();
  wireCardSwipe();
}

/** Nur die Karte cardIdx offen zeigen, Punkte nachziehen. */
function showCard() {
  $$('#pcStack .pc-face').forEach((f) => {
    const on = Number(f.dataset.i) === cardIdx;
    f.classList.toggle('is-top', on);
    f.inert = !on;                       // nur die offene Karte ist bedienbar
    f.style.transform = ''; f.style.opacity = '';
  });
  setDots(cardIdx, false);
}

/** Balken der Punktleiste an Position pos (darf zwischen zwei Punkten
    liegen). live = folgt dem Finger ohne Übergang. */
function setDots(pos, live) {
  const box = $('#pcDots'); if (!box) return;
  box.classList.toggle('pc-dots-live', !!live);
  box.style.setProperty('--dp', pos.toFixed(3));
  const at = Math.round(pos);
  $$('.pc-dot', box).forEach((d) => d.setAttribute('aria-selected', Number(d.dataset.card) === at));
}

let cardBusy = false;
let cardNext = null;     // während einer Animation angetippter Punkt, kommt danach dran
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* Lage einer Karte, die unter der offenen bereitliegt: etwas kleiner,
   tiefer und transparent. p = 0 (verdeckt) bis 1 (fertig aufgedeckt). */
const underPose = (p) => `translateY(${(14 * (1 - p)).toFixed(1)}px) scale(${(0.94 + 0.06 * p).toFixed(4)})`;

/** Karte unter der offenen anzeigen (beim Ziehen), Fortschritt p. */
function revealUnder(f, p) {
  $$('#pcStack .pc-face.is-under').forEach((x) => { if (x !== f) hideUnder(x); });
  if (!f) return;
  f.classList.add('is-under');
  f.style.transform = underPose(p);
  f.style.opacity = Math.min(1, p * 1.4).toFixed(3);
}
function hideUnder(f) {
  f.classList.remove('is-under');
  f.style.transform = ''; f.style.opacity = '';
}

/** Zur Karte i blättern: die offene Karte fliegt in Richtung dir
    (-1 links, 1 rechts) aus dem Bild, und gleichzeitig legt sich die neue
    Karte, die schon darunter aufgedeckt wird, fertig hin. Beim Wischen
    beginnt beides dort, wo der Finger die Karten gelassen hat. */
async function goCard(i, dir, from, speed) {
  const n = TYPE_KEYS.length;
  i = (i + n) % n;
  const stack = $('#pcStack');
  if (!stack) return;
  if (cardBusy) { if (!from) cardNext = [i, dir]; return; }
  const old = stack.querySelector('.pc-face.is-top');
  const nu = stack.querySelector(`.pc-face[data-i="${i}"]`);
  if (!old || !nu || i === cardIdx) { showCard(); return; }
  if (calm() || !old.animate) { cardIdx = i; showCard(); return; }
  cardBusy = true;
  setDots(i, false);                    // Punkte springen sofort ans Ziel
  const w = stack.clientWidth;
  // Restweg bis aus dem Bild; mit Schwung geworfen geht es schneller.
  const left = Math.max(0, w * 1.25 - Math.abs(parseFloat((from || '').replace('translate(', '')) || 0));
  const dur = Math.round(Math.min(300, Math.max(170, left / Math.max(1.6, speed || 0))));
  if (!nu.classList.contains('is-under')) revealUnder(nu, 0);
  const nuFrom = { transform: nu.style.transform, opacity: nu.style.opacity || '0' };
  try {
    const out = old.animate([
      { transform: from || 'none', opacity: 1 },
      { transform: `translate(${dir * w * 1.25}px, ${-w * 0.08}px) rotate(${dir * 14}deg)`, opacity: 0 },
    ], { duration: dur, easing: from ? 'cubic-bezier(.25,.5,.5,1)' : 'cubic-bezier(.45,0,.85,.4)', fill: 'forwards' });
    // Ohne Wischen (Punkt angetippt) startet die neue Karte, sobald die alte
    // ein Stück unterwegs ist; nach dem Wischen sofort.
    const into = nu.animate([
      nuFrom,
      { transform: 'none', opacity: 1 },
    ], { duration: dur + 40, delay: from ? 0 : 70, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'forwards' });
    await Promise.all([out.finished, into.finished]);
    old.getAnimations().forEach((a) => a.cancel());
    nu.getAnimations().forEach((a) => a.cancel());
  } catch (e) { /* abgebrochen: unten sauber einordnen */ }
  hideUnder(nu);
  cardIdx = i; showCard();
  cardBusy = false;
  if (cardNext) { const [ni, nd] = cardNext; cardNext = null; goCard(ni, nd); }
}

/** Wischgeste: die offene Karte folgt dem Finger und kippt leicht; die
    Karte, zu der geblättert würde, deckt sich darunter schon mit auf.
    Ab einem Viertel der Breite (höchstens 110 px) oder einem schnellen
    Wisch wird geblättert, sonst federt alles zurück. Senkrechtes Wischen
    bleibt der Seite. */
function wireCardSwipe() {
  const card = $('#pcCard'); if (!card) return;
  const n = TYPE_KEYS.length;
  let x0 = 0, y0 = 0, dx = 0, drag = false, axis = null, swallow = false, top = null, under = null;
  let raf = 0, lastX = 0, lastT = 0, vel = 0;
  const target = (d) => (cardIdx + (d < 0 ? 1 : -1) + n) % n;
  card.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('.pc-dot')) return;
    if (cardBusy) return;
    top = card.querySelector('.pc-face.is-top'); if (!top) return;
    x0 = lastX = e.clientX; y0 = e.clientY; lastT = performance.now(); dx = 0; vel = 0;
    drag = true; axis = null; under = null;
  });
  card.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const mx = e.clientX - x0, my = e.clientY - y0;
    if (!axis) {
      if (Math.abs(mx) < 8 && Math.abs(my) < 8) return;
      axis = Math.abs(mx) > Math.abs(my) ? 'x' : 'y';
      if (axis === 'x') { top.classList.add('pc-drag'); card.setPointerCapture(e.pointerId); }
    }
    if (axis !== 'x') return;
    dx = mx;
    // Geschwindigkeit der letzten Bewegung (px/ms), geglättet, für den Wurf.
    const now = performance.now();
    if (now > lastT) vel = vel * 0.6 + ((e.clientX - lastX) / (now - lastT)) * 0.4;
    lastX = e.clientX; lastT = now;
    // Zeichnen höchstens einmal je Bildwechsel.
    if (!raf) raf = requestAnimationFrame(paint);
  });
  const paint = () => {
    raf = 0;
    if (!drag || axis !== 'x') return;
    top.style.transform = `translate(${dx}px, ${Math.abs(dx) * -0.04}px) rotate(${dx * 0.045}deg)`;
    if (!dx) return;
    const t = target(dx), p = Math.min(1, Math.abs(dx) / (card.clientWidth * 0.6));
    under = card.querySelector(`.pc-face[data-i="${t}"]`);
    revealUnder(under, p);
    // Der Balken der Punktleiste wandert mit dem Finger Richtung Ziel.
    setDots(cardIdx + (t - cardIdx) * Math.min(1, Math.abs(dx) / (card.clientWidth * 0.45)), true);
  };
  const end = () => {
    if (!drag) return;
    drag = false;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (axis !== 'x') return;
    top.classList.remove('pc-drag');
    swallow = true; setTimeout(() => { swallow = false; }, 50);   // kein Antippen nach dem Wischen
    // Schwung zählt nur, wenn er in Wischrichtung zeigt.
    const flick = Math.sign(vel) === Math.sign(dx) && Math.abs(vel) > 0.45 && Math.abs(dx) > 24;
    if (Math.abs(dx) > Math.min(card.clientWidth * 0.25, 110) || flick) {
      // Links wischen: nächste Karte, rechts: vorige. Letzte Lage zuerst
      // zeichnen, damit der Wurf genau dort ansetzt.
      top.style.transform = `translate(${dx}px, ${Math.abs(dx) * -0.04}px) rotate(${dx * 0.045}deg)`;
      goCard(target(dx), dx < 0 ? -1 : 1, top.style.transform, Math.abs(vel));
    } else if (top.animate && !calm()) {
      // Zurückfedern, die darunter aufgedeckte Karte verschwindet wieder.
      const from = top.style.transform;
      top.style.transform = '';
      top.animate([{ transform: from }, { transform: 'none' }],
        { duration: 280, easing: 'cubic-bezier(.2,1.25,.4,1)' });
      setDots(cardIdx, false);
      if (under) {
        const u = under, uf = { transform: u.style.transform, opacity: u.style.opacity };
        u.animate([uf, { transform: underPose(0), opacity: 0 }], { duration: 220, easing: 'ease-out' })
          .finished.then(() => { if (!u.classList.contains('is-top')) hideUnder(u); }).catch(() => {});
      }
    } else { if (under) hideUnder(under); showCard(); }
  };
  card.addEventListener('pointerup', end);
  card.addEventListener('pointercancel', end);
  card.addEventListener('click', (e) => {
    if (swallow) { e.stopPropagation(); e.preventDefault(); return; }
    const d = e.target.closest('.pc-dot');
    if (d) { const i = Number(d.dataset.card); goCard(i, i > cardIdx ? -1 : 1); }
  }, true);
}

/** Höhe der Spielkarte so setzen, dass sie genau den Platz zwischen ihrer
    Oberkante und der unteren Leiste füllt. CSS allein kennt die Höhe von
    Kopfzeile, Live-Leiste und Sicherungshinweis nicht; die Vorgabe in
    style.css gilt nur bis zum ersten Messen. */
function fitCard() {
  const card = $('#pcCard');
  if (!card || view !== 'home' || db.ui !== 'playcard') return;
  const top = card.getBoundingClientRect().top + window.scrollY;
  const padBottom = parseFloat(getComputedStyle(document.body).paddingBottom) || 0;
  const h = Math.max(200, Math.floor(window.innerHeight - top - padBottom));
  card.style.setProperty('--pc-h', h + 'px');
}

/* ── Kurve ─────────────────────────────────────────────────── */
function renderHomeCurve() {
  const now = new Date();
  const list = monthSessions(now.getFullYear(), now.getMonth());
  const mp = list.reduce((a, s) => a + profit(s), 0);
  const wins = list.filter((s) => profit(s) > 0).length;
  const total = bankroll('all');

  // Aufteilung als Balken: Bereiche im Minus haben keine Breite.
  const parts = TYPE_KEYS.map((k) => Math.max(0, bankroll(k)));
  const sum = parts.reduce((a, v) => a + v, 0);
  const bar = sum > 0
    ? TYPE_KEYS.map((k, i) => parts[i] > 0 ? `<span class="cv-seg cv-${k}" style="flex:${parts[i]}"></span>` : '').join('')
    : '<span class="cv-seg cv-none" style="flex:1"></span>';
  const barLabel = 'Aufteilung: ' + TYPE_KEYS.map((k) => `${TYPES[k].label} ${money(bankroll(k))}`).join(', ');

  const recent = [...db.sessions].sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, HOME_MAX);

  $('#homeAlt').innerHTML = `
    <div class="cv-head">
      <div class="cv-total">
        <span class="alt-k">Bankroll</span>
        <span class="cv-big ${total < 0 ? 'down' : ''}">${money(total)}</span>
      </div>
      <div class="cv-month">
        <span class="cv-delta ${mp < 0 ? 'down' : mp > 0 ? 'acc' : ''}">${signed(mp)}</span>
        <span class="alt-k">seit 1. ${dfMonthName.format(now)}</span>
      </div>
    </div>
    <div class="notice hidden" id="backupNoteAlt"></div>
    <div class="cv-chart" id="cvChart"></div>
    <div class="cv-stats">
      <div><span class="alt-k">Stundenlohn</span><span class="alt-v">${hourly(list)}</span></div>
      <div><span class="alt-k">Sessions</span><span class="alt-v">${list.length}</span></div>
      <div><span class="alt-k">Im Plus</span><span class="alt-v">${list.length ? `${wins} von ${list.length}` : '—'}</span></div>
    </div>
    <div class="cv-bar" role="img" aria-label="${esc(barLabel)}">${bar}</div>
    <div class="cv-rolls">${altRolls('cv-roll')}</div>
    ${altStartBtn('cv-start', `<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M10 2h4"/></svg>Session starten`)}
    <div class="cv-recent">
      <div class="cv-recent-head"><h2>Letzte Sessions</h2><button class="link" data-nav="sessions">Alle</button></div>
      ${recent.length ? recent.map((s) => `<button class="cv-row" data-sid="${s.id}">
          <span class="cv-date">${pad2(new Date(s.date).getDate())}.${pad2(new Date(s.date).getMonth() + 1)}</span>
          <span class="cv-desc">${altLine(s)}</span>
          <span class="cv-val ${profit(s) < 0 ? 'down' : ''}">${signed(profit(s))}</span>
        </button>`).join('')
        : '<div class="empty">Tippe auf „Session starten“ für Deine erste Session.</div>'}
    </div>`;
  renderBackupHint($('#backupNoteAlt'));
  drawCurveChart($('#cvChart'));
}

/** Verlauf der Gesamtbankroll über die letzten Einträge, mit Monatsgrenzen.
    In echten Pixeln gezeichnet statt mit preserveAspectRatio="none", damit
    der Endpunkt rund bleibt und die Striche nicht verzerren. */
function drawCurveChart(box, H = 150) {
  const pts = curve('all').slice(-30);
  if (pts.length < 2) {
    box.innerHTML = '<div class="chart-empty">Mindestens 2 Einträge für den Verlauf</div>';
    return;
  }
  const W = Math.max(200, Math.round(box.clientWidth || 335)), P = 6, B = H - 5;
  const ys = pts.map((p) => p.y);
  const lo = Math.min(...ys), hi = Math.max(...ys);
  const span = (hi - lo) || Math.abs(hi) || 1;
  const x = (i) => P + (i / (pts.length - 1)) * (W - 2 * P);
  const y = (v) => B - 2 - ((v - lo) / span) * (B - 14);

  const mk = (p) => { const d = new Date(p.d); return d.getFullYear() * 12 + d.getMonth(); };
  const starts = [0];
  for (let i = 1; i < pts.length; i++) if (mk(pts[i]) !== mk(pts[i - 1])) starts.push(i);
  const grid = starts.slice(1).map((i) => {
    const gx = ((x(i - 1) + x(i)) / 2).toFixed(1);
    return `<line x1="${gx}" y1="0" x2="${gx}" y2="${B}" class="cv-mline"/>`;
  }).join('');
  // Monatsnamen nur, wenn der Abschnitt breit genug für das Wort ist.
  const labels = starts.map((i, n) => {
    const end = n + 1 < starts.length ? starts[n + 1] : pts.length - 1;
    const left = n ? (x(i - 1) + x(i)) / 2 : 0;
    const right = n + 1 < starts.length ? (x(end - 1) + x(end)) / 2 : W;
    if (right - left < 64 && starts.length > 1) return '';
    return `<span style="left:${(left / W * 100).toFixed(1)}%">${dfMonthName.format(new Date(pts[i].d))}</span>`;
  }).join('');

  const line = pts.map((p, i) => `${x(i).toFixed(1)},${y(p.y).toFixed(1)}`).join(' ');
  const last = pts.length - 1;
  box.innerHTML = `<svg role="img" aria-label="Verlauf der Bankroll über die letzten ${pts.length} Einträge, von ${esc(money(pts[0].y))} auf ${esc(money(pts[last].y))}"
      width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
      <line x1="0" y1="${y(hi).toFixed(1)}" x2="${W}" y2="${y(hi).toFixed(1)}" class="cv-grid" stroke-dasharray="3 4"/>
      <line x1="0" y1="${y((hi + lo) / 2).toFixed(1)}" x2="${W}" y2="${y((hi + lo) / 2).toFixed(1)}" class="cv-grid" stroke-dasharray="3 4"/>
      <line x1="0" y1="${B}" x2="${W}" y2="${B}" class="cv-grid"/>
      ${grid}
      <polyline points="${line}" class="cv-line"/>
      <circle cx="${x(last).toFixed(1)}" cy="${y(pts[last].y).toFixed(1)}" r="4.5" class="cv-dot"/>
    </svg>
    <div class="cv-months">${labels}</div>`;
}

/* ── Monatsblatt ───────────────────────────────────────────── */
let monthView = null;   // {y, m} des angezeigten Monats, null = aktueller
let monthPick = null;   // gewählter Tag als 'JJJJ-MM-TT'

function shiftMonth(step) {
  const now = new Date();
  const cur = monthView || { y: now.getFullYear(), m: now.getMonth() };
  const d = new Date(cur.y, cur.m + step, 1);
  // Nicht in die Zukunft blättern, dort steht nichts.
  if (d > new Date(now.getFullYear(), now.getMonth(), 1)) return;
  monthView = { y: d.getFullYear(), m: d.getMonth() };
  monthPick = null;
  renderHome();
}

/** Gesamtbankroll unmittelbar vor dem Zeitpunkt `until`. */
function rollAt(until) {
  const pts = curve('all').filter((p) => new Date(p.d) < until);
  return pts.length ? pts[pts.length - 1].y : 0;
}

/** Kurzer Betrag für die Kalenderkachel: ohne €, ab 10.000 in Tausend. */
function tileAmount(v) {
  const a = Math.abs(v);
  const t = a >= 10000 ? nf0.format(a / 1000) + 'k' : nf0.format(a);
  return (v > 0 ? '+' : v < 0 ? '−' : '±') + t;
}

function renderHomeMonth() {
  const now = new Date();
  const { y, m } = monthView || { y: now.getFullYear(), m: now.getMonth() };
  const isNow = y === now.getFullYear() && m === now.getMonth();
  const list = monthSessions(y, m);
  const mp = list.reduce((a, s) => a + profit(s), 0);

  const byDay = {};
  list.forEach((s) => { (byDay[dayKey(new Date(s.date))] = byDay[dayKey(new Date(s.date))] || []).push(s); });
  if (!monthPick || !byDay[monthPick]) monthPick = list.length ? dayKey(new Date(list[0].date)) : null;

  const first = new Date(y, m, 1);
  const lead = (first.getDay() + 6) % 7;            // Montag zuerst
  const days = new Date(y, m + 1, 0).getDate();
  const today = dayKey(now);
  let cells = '<span></span>'.repeat(lead);
  for (let d = 1; d <= days; d++) {
    const k = `${y}-${pad2(m + 1)}-${pad2(d)}`;
    const ss = byDay[k];
    if (ss) {
      const v = ss.reduce((a, s) => a + profit(s), 0);
      const word = ss.length > 1 ? `${ss.length} Sessions` : TYPES[ss[0].type].label;
      cells += `<button class="mb-day ${v > 0 ? 'plus' : v < 0 ? 'minus' : 'even'}${k === monthPick ? ' sel' : ''}${k === today ? ' today' : ''}"
          data-day="${k}" aria-label="${d}. ${dfMonthName.format(first)}, ${esc(word)}, ${esc(signed(v))}${k === monthPick ? ', ausgewählt' : ''}">
          <span class="mb-n">${d}</span><span class="mb-v">${tileAmount(v)}</span></button>`;
    } else {
      const when = k === today ? 'today' : k < today ? 'past' : 'future';
      cells += `<span class="mb-day ${when}"><span class="mb-n">${d}</span></span>`;
    }
  }

  const pick = monthPick ? byDay[monthPick] : null;
  const detail = pick
    ? pick.map((s) => `<button class="mb-detail" data-sid="${s.id}">
        <span class="mb-detail-main">
          <span class="alt-k">${dfDayLong.format(new Date(s.date))}</span>
          <span class="mb-detail-t">${altLine(s)}</span>
          ${s.location && s.type !== 'casino' ? `<span class="alt-k">${esc(s.location)}</span>` : ''}
        </span>
        <span class="mb-detail-v ${profit(s) < 0 ? 'minus' : 'plus'}">${signed(profit(s))}</span>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 5 7 7-7 7"/></svg>
      </button>`).join('')
    : `<div class="mb-detail mb-detail-empty">Keine Session ${isNow ? 'in diesem Monat' : 'im ' + dfMonthName.format(first)}.</div>`;

  $('#homeAlt').innerHTML = `
    <div class="mb-head">
      <div class="mb-title">
        <div class="mb-nav">
          <button class="mb-arrow" data-mnav="-1" aria-label="Vormonat"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 5-7 7 7 7"/></svg></button>
          <h2 class="mb-month">${dfMonthName.format(first)}${y !== now.getFullYear() ? ' ' + y : ''}</h2>
          ${isNow ? '' : `<button class="mb-arrow" data-mnav="1" aria-label="Nächster Monat"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 5 7 7-7 7"/></svg></button>`}
        </div>
        <span class="alt-k">${isNow ? 'Bankroll ' + money(bankroll('all')) : 'Bankroll am Monatsende ' + money(rollAt(new Date(y, m + 1, 1)))}</span>
      </div>
      <div class="mb-sum">
        <span class="mb-big ${mp < 0 ? 'minus' : mp > 0 ? 'plus' : ''}">${signed(mp)}</span>
        <span class="alt-k">${plural(list.length, 'Session', 'Sessions')}</span>
      </div>
    </div>
    <div class="notice hidden" id="backupNoteAlt"></div>
    <div class="mb-week" aria-hidden="true"><span>Mo</span><span>Di</span><span>Mi</span><span>Do</span><span>Fr</span><span>Sa</span><span>So</span></div>
    <div class="mb-grid">${cells}</div>
    <div class="mb-details">${detail}</div>
    <div class="mb-rolls">${altRolls('mb-roll')}</div>
    ${altStartBtn('mb-start', 'Session erfassen')}`;
  renderBackupHint($('#backupNoteAlt'));
}

/* ── Chart (SVG, ohne Bibliothek) ───────────────────────────── */
function drawChart() {
  const box = $('#chart'), pts = curve(chartKey);
  if (pts.length < 2) {
    box.innerHTML = '<div class="chart-empty">Mindestens 2 Einträge für den Verlauf</div>';
    $('#chartLegend').innerHTML = '';
    return;
  }
  const ys = pts.map((p) => p.y);
  const lo = Math.min(...ys), hi = Math.max(...ys);
  const W = 320, H = 160, PAD = 6;
  // Etwas Luft nach oben/unten, damit die Kurve nicht am Rand klebt
  const margin = (hi - lo) * 0.08 || Math.abs(hi) * 0.1 || 1;
  const yLo = lo - margin, yHi = hi + margin;
  const span = (yHi - yLo) || 1;
  const x = (i) => PAD + (i / (pts.length - 1)) * (W - 2 * PAD);
  const y = (v) => H - PAD - ((v - yLo) / span) * (H - 2 * PAD);

  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.y).toFixed(1)}`).join('');
  const area = `${line}L${x(pts.length - 1).toFixed(1)},${H}L${x(0).toFixed(1)},${H}Z`;
  const last = pts[pts.length - 1].y;
  const col = last >= 0 ? 'var(--up)' : 'var(--down)';
  const zero = yLo <= 0 && yHi >= 0
    ? `<line x1="${PAD}" x2="${W - PAD}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}"
         stroke="var(--line)" stroke-width="1" stroke-dasharray="3 3"/>` : '';

  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
    <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${col}" stop-opacity=".28"/>
      <stop offset="100%" stop-color="${col}" stop-opacity="0"/>
    </linearGradient></defs>
    ${zero}
    <path d="${area}" fill="url(#g)"/>
    <path d="${line}" fill="none" stroke="${col}" stroke-width="2"
          stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
    <circle cx="${x(pts.length - 1).toFixed(1)}" cy="${y(last).toFixed(1)}" r="3.5" fill="${col}"/>
  </svg>`;

  $('#chartLegend').innerHTML =
    `<span>Hoch ${money(hi)}</span><span>Tief ${money(lo)}</span>
     <span>${pts.length} Einträge</span>`;
}

/* ── Sessions-Liste ─────────────────────────────────────────── */
let filterKey = 'all';

function renderSessions() {
  const list = [...sessionsOf(filterKey)].sort((a, b) => new Date(b.date) - new Date(a.date));
  if (!list.length) {
    $('#sessionList').innerHTML = '<div class="empty">Keine Sessions in dieser Kategorie.</div>';
    return;
  }
  /* Seit 3.0 nach Monaten: eine Karte je Monat mit der Summe im Kopf.
     Vorher hatte jede Session eine eigene Datumszeile und eine eigene
     Karte, das Datum stand doppelt da. */
  const groups = [];
  for (const s of list) {
    const d = new Date(s.date), k = d.getFullYear() * 12 + d.getMonth();
    if (!groups.length || groups[groups.length - 1].k !== k) groups.push({ k, d, rows: [] });
    groups[groups.length - 1].rows.push(s);
  }
  $('#sessionList').innerHTML = groups.map((g) => {
    const sum = g.rows.reduce((a, s) => a + profit(s), 0);
    return `<div class="mon-head"><span>${esc(dfMonthYear.format(g.d))}</span>
        <span class="mon-sum"><span class="muted">${plural(g.rows.length, 'Session', 'Sessions')}</span>
        <b class="${cls(sum)}">${signed(sum)}</b></span></div>
      <div class="card list mon-card">${g.rows.map(rowHTML).join('')}</div>`;
  }).join('');
}
const dfMonthYear = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' });

/* ── Gegner-Liste ───────────────────────────────────────────── */
let playerSort = 'last';

function renderPlayers() {
  const box = $('#playerList');
  if (!db.players.length) {
    box.innerHTML = `<div class="empty">Noch keine Gegner erfasst.<br>
      Trage sie beim Anlegen einer Session ein — oder oben auf „＋ Gegner“ tippen.</div>`;
    return;
  }
  const rows = db.players.map((p) => ({ p, st: playerStats(p.id) }));
  rows.sort((a, b) =>
    playerSort === 'name'   ? a.p.name.localeCompare(b.p.name, 'de') :
    playerSort === 'profit' ? b.st.profit - a.st.profit :
                              new Date(b.st.last || 0) - new Date(a.st.last || 0));

  box.innerHTML = rows.map(({ p, st }) => {
    const bits = [styleOf(p).label];
    bits.push(st.n ? `${st.n}× zusammen` : 'noch keine Session');
    if (st.last) bits.push(fmtDate(st.last));
    if (p.notes.length) bits.push(`${p.notes.length} Notiz${p.notes.length === 1 ? '' : 'en'}`);
    return `<button class="row" data-player="${p.id}">
      <span class="row-main">
        <span class="row-t">${esc(p.name)}</span>
        <span class="row-s">${bits.join(', ')}</span>
      </span>
      <span class="row-v ${st.n ? cls(st.profit) : ''}">${st.n ? signed(st.profit) : '—'}</span>
    </button>`;
  }).join('');
}

/* ── Gegner-Profil ──────────────────────────────────────────── */
/** Liest die Formularfelder des Profils zurück in den Spieler. */
function readPlayerForm(p) {
  const name = $('#pl_name');
  if (!name) return;
  p.name = name.value.trim() || p.name;
  const st = $('#pl_style button.on');
  p.style = st ? st.dataset.st : 'unknown';
  p.loose = num($('#pl_loose').value);
  p.aggro = num($('#pl_aggro').value);
  p.traits = $$('#pl_traits button.on').map((b) => b.dataset.tag);
  p.looks = $$('#pl_looks button.on').map((b) => b.dataset.look);
}

function openPlayer(id) {
  const p = playerById(id); if (!p) return;
  const st = playerStats(id);
  const notes = [...p.notes].sort((a, b) => new Date(b.date) - new Date(a.date));

  // Neue Notizen kommen aus Bausteinen wie am Tisch; der Name bleibt als
  // Textfeld stehen, weil er der Notausgang für den echten Namen ist.
  openSheet(p.name, `
    <label>Name<input id="pl_name" value="${esc(p.name)}" autocomplete="off"></label>

    <div class="r4-lbl">Spielertyp</div>
    <div class="chippick flow" id="pl_style">${P_STYLE_KEYS.map((k) =>
      `<button type="button" data-st="${k}"${k === (p.style || 'unknown') ? ' class="on"' : ''}>${esc(styleLabel(k))}</button>`).join('')}</div>

    <div class="r4-lbl">Erkennbar an</div>
    <div class="chippick flow" id="pl_looks">${[...new Set([...PLAYER_LOOKS, ...(p.looks || [])])].map((l) =>
      `<button type="button" data-look="${esc(l)}"${(p.looks || []).includes(l) ? ' class="on"' : ''}>${esc(l)}</button>`).join('')}</div>

    <div class="r4-lbl">Einschätzung</div>
    <div class="scale"><span>Tight</span>
      <input type="range" id="pl_loose" min="1" max="5" step="1" value="${num(p.loose) || 3}"><span>Loose</span></div>
    <div class="scale"><span>Passiv</span>
      <input type="range" id="pl_aggro" min="1" max="5" step="1" value="${num(p.aggro) || 3}"><span>Aggro</span></div>

    <div class="r4-lbl">Spielweise <span class="muted">(dauerhaft)</span></div>
    <div class="chippick flow" id="pl_traits">${db.playerTags.map((t) =>
      `<button type="button" data-tag="${esc(t)}"${(p.traits || []).includes(t) ? ' class="on"' : ''}>${esc(t)}</button>`).join('')}</div>

    <div class="r4-lbl">Zusammen</div>
    <div class="bd r4-rows" style="margin-bottom:6px">
      <div class="bd-row"><span>Zusammen gespielt</span>
        <span class="c">${st.hours ? nfa.format(st.hours) + ' h' : ''}</span>
        <span class="v">${st.n}×</span></div>
      <div class="bd-row"><span>Dein Ergebnis dabei</span>
        <span class="c">${st.hours ? signed(st.profit / st.hours) + '/h' : ''}</span>
        <span class="v ${cls(st.profit)}">${st.n ? signed(st.profit) : '—'}</span></div>
      <div class="bd-row"><span>Zuletzt gesehen</span><span class="c"></span>
        <span class="v">${st.last ? fmtDate(st.last) : '—'}</span></div>
    </div>

    <div class="r4-h">Neue Beobachtung</div>
    ${obsChipsHTML('pl_obs')}
    <div id="pl_freeBox" class="hidden"><div class="r4-lbl">Freitext</div>
      <textarea id="pl_newNote" placeholder="Was ist Dir aufgefallen?"></textarea></div>
    <button type="button" class="btn btn-block" id="plAddNote" style="margin-top:12px">Beobachtung speichern</button>
    <button type="button" class="r4-sub" id="plFree">Freitext tippen</button>

    <div class="r4-lbl">Verlauf (${p.notes.length})</div>
    ${notes.length ? `<div class="r4-rows">${notes.map((n) => `<div class="r4-row">
        <span class="k num">${fmtDate(n.date)}<small>${dfHM.format(new Date(n.date))}</small></span>
        <span class="v">${esc(n.text)}</span>
        <button type="button" class="link r4-del" data-ndel="${n.id}" aria-label="Notiz löschen">✕</button></div>`).join('')}</div>`
      : '<div class="empty" style="padding:14px">Noch keine Notizen</div>'}

    <button class="btn btn-danger btn-block" id="plDelete" style="margin-top:20px">Gegner löschen</button>
  `, () => {
    readPlayerForm(p); save(); closeSheet(); render(); toast('Profil gespeichert');
  });
  sheetKind = 'player:' + p.id;

  // Spielertyp ist einfach-, Aussehen, Spielweise und Bausteine sind
  // Mehrfachauswahl. Ein Klick-Handler für alles, wie überall in der App.
  const obsCount = () => obsPicked('pl_obs').length + ($('#pl_newNote').value.trim() ? 1 : 0);
  const obsLabel = () => {
    const n = obsCount();
    $('#plAddNote').textContent = n > 1 ? `${n} Beobachtungen speichern` : 'Beobachtung speichern';
  };
  $('#pl_newNote').oninput = obsLabel;
  $('#sheetBody').onclick = (e) => {
    const st = e.target.closest('#pl_style [data-st]');
    if (st) { $$('#pl_style button').forEach((x) => x.classList.toggle('on', x === st)); return; }
    const multi = e.target.closest('#pl_looks [data-look], #pl_traits [data-tag], #pl_obs [data-obs]');
    if (multi) { multi.classList.toggle('on'); obsLabel(); return; }
    if (e.target.closest('#plFree')) {
      $('#pl_freeBox').classList.remove('hidden');
      $('#plFree').classList.add('hidden');
      $('#pl_newNote').focus();
      return;
    }
    const del = e.target.closest('[data-ndel]');
    if (del) {
      readPlayerForm(p);
      p.notes = p.notes.filter((n) => n.id !== del.dataset.ndel);
      save(); openPlayer(p.id);
    }
  };

  $('#plAddNote').onclick = () => {
    const picked = obsPicked('pl_obs'), t = $('#pl_newNote').value.trim();
    if (!picked.length && !t) { toast('Erst eine Beobachtung antippen'); return; }
    readPlayerForm(p);              // offene Änderungen nicht verlieren
    // Jede Beobachtung eine eigene Notiz: so lässt sich später zählen,
    // wie oft „Callt zu viel“ vorkam, und einzeln löschen.
    picked.forEach((x) => addPlayerNote(p.id, x));
    if (t) addPlayerNote(p.id, t);
    openPlayer(p.id);               // Liste neu aufbauen
    toast(picked.length + (t ? 1 : 0) > 1 ? 'Beobachtungen gespeichert' : 'Beobachtung gespeichert');
  };

  $('#plDelete').onclick = () => {
    readPlayerForm(p);
    askSheet('Gegner löschen',
      `„${p.name}“ wird mit ${plural(p.notes.length, 'Notiz', 'Notizen')} entfernt. Deine Sessions bleiben erhalten.`,
      'Löschen', () => {
        db.players = db.players.filter((x) => x.id !== p.id);
        db.sessions.forEach((s) => {
          if (s.playerIds) s.playerIds = s.playerIds.filter((x) => x !== p.id);
        });
        save(); closeSheet(); render(); toast('Gegner gelöscht');
      }, () => openPlayer(p.id), true);
  };
}

/** Gegner anlegen ohne Umweg über eine Session. Ohne Tastatur: Typ und
    Aussehen ergeben den Namen, getippt wird nur über den Notausgang. */
function newPlayerSheet() {
  openSheet('Neuer Gegner', `
    ${newOppFieldsHTML('np', '', [])}
    <div id="np_nameBox" class="hidden"><div class="r4-lbl">Name</div>
      <input id="np_name" placeholder="z.B. Andi vom Donnerstag" autocomplete="off"></div>
    <p class="r4-note" id="np_prev"></p>
  `, () => {
    const name = $('#np_name').value.trim();
    const o = readNewOpp('np');
    if (!name && o.style === 'unknown' && !o.looks.length) { toast('Typ oder Merkmal antippen'); return; }
    const bekannt = name && db.players.find((p) => p.name.toLowerCase() === name.toLowerCase());
    const p = bekannt || createAnonPlayer(0, o.style, o.looks, name);
    save(); render();
    toast(bekannt ? `„${p.name}“ gibt es schon` : 'Gegner angelegt');
    openPlayer(p.id);          // direkt ins Profil, Notiz ist meist der nächste Schritt
  }, 'Anlegen');
  footExtra('<button type="button" class="r4-sub" id="np_type">Namen tippen</button>');

  // Die Vorschau zeigt, unter welchem Namen er in der Liste steht.
  const prev = () => {
    const o = readNewOpp('np'), typed = $('#np_name').value.trim();
    const n = typed || anonName(0, o.style, o.looks);
    $('#np_prev').textContent = n ? `Heißt in der Liste „${n}“. Den Namen kannst Du im Profil jederzeit nachtragen.`
      : 'Typ oder Merkmal antippen. Einschätzung und Notizen ergänzt Du danach im Profil.';
  };
  wireNewOppFields('np', prev);
  $('#np_name').oninput = prev;
  $('#np_name').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); sheetSaveFn && sheetSaveFn(); } };
  $('#np_type').onclick = () => {
    $('#np_nameBox').classList.remove('hidden');
    $('#np_type').classList.add('hidden');
    $('#np_name').focus();
  };
  prev();
}

/* ── Statistik ──────────────────────────────────────────────── */
let statKey = 'all';

/* Zusätzliche Filter über der Bereichsauswahl. Sie greifen alle gleichzeitig,
   lassen sich also frei kombinieren. Bewusst nicht im Datensatz: eine
   vergessene Einstellung, die nach Tagen noch die Zahlen beschneidet, wäre
   irreführender als der kleine Aufwand, sie neu zu setzen. Ein Neuladen
   übersteht sie trotzdem (siehe saveResume) — nur ein frischer Start nicht. */
/* Zeiträume als Chips. Die alten Schlüssel (d30, d90, d365, ytd, free mit
   Datumsfeldern) rechnet rangeStart weiter, falls ein gespeicherter
   Zustand sie noch enthält; im Filter stehen nur noch die vier neuen. */
const RANGES = {
  month: { label: 'Dieser Monat' },
  m3:    { label: 'Letzte 3 Monate' },
  year:  { label: String(new Date().getFullYear()) },
  all:   { label: 'Alles' },
  d30:   { label: '30 Tage',     days: 30 },
  d90:   { label: '90 Tage',     days: 90 },
  d365:  { label: '12 Monate',   days: 365 },
  ytd:   { label: 'Dieses Jahr' },
  free:  { label: 'Zeitraum' },
};
const RANGE_CHIPS = ['month', 'm3', 'year', 'all'];
/* Buy-in in Stufen statt Von/Bis-Feldern. Obergrenze zählt mit („bis 20 €“
   schließt 20 € ein), Casino hat keinen Buy-in und fällt bei aktiver
   Stufe heraus. */
const BUYIN_TIERS = {
  b20:  { label: 'bis 20 €',      lo: -Infinity, hi: 20 },
  b50:  { label: '20 bis 50 €',   lo: 20, hi: 50 },
  b100: { label: '50 bis 100 €',  lo: 50, hi: 100 },
  bmax: { label: 'über 100 €',    lo: 100, hi: Infinity },
};
const MINDUR = { 0: 'egal', 60: 'ab 1 h', 120: 'ab 2 h', 180: 'ab 3 h', 300: 'ab 5 h' };
const RESULTS = { all: 'Alle', win: 'Nur Gewinn', loss: 'Nur Verlust' };
/* Montag zuerst, aber gespeichert wird der Wert von Date#getDay() (0=So),
   damit der Vergleich gegen s.date ohne Umrechnung auskommt. */
const WEEKDAYS = [
  { d: 1, label: 'Mo' }, { d: 2, label: 'Di' }, { d: 3, label: 'Mi' }, { d: 4, label: 'Do' },
  { d: 5, label: 'Fr' }, { d: 6, label: 'Sa' }, { d: 0, label: 'So' },
];

const statFilterBlank = () => ({
  range: 'all', from: '', to: '',
  loc: [], stakes: [], tags: [], player: '', minMin: 0,
  result: 'all', weekdays: [], buyinMin: 0, buyinMax: 0,
  buyin: [],      // Stufen aus BUYIN_TIERS; buyinMin/-Max bleiben nur für alte Zustände
});
let statF = statFilterBlank();

/** Untere Grenze des gewählten Zeitraums als Zeitstempel — oder null. */
function rangeStart(f) {
  f = f || statF;
  const r = RANGES[f.range] || RANGES.all, now = new Date();
  if (f.range === 'month') return new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  // Drei Kalendermonate rückwärts, nicht 90 Tage: „seit dem 2. September“.
  if (f.range === 'm3') return new Date(now.getFullYear(), now.getMonth() - 3, now.getDate()).getTime();
  if (f.range === 'year' || f.range === 'ytd') return new Date(now.getFullYear(), 0, 1).getTime();
  if (r.days > 0) return Date.now() - r.days * 864e5;
  if (f.range === 'free' && f.from) return new Date(f.from + 'T00:00').getTime();
  return null;
}
function rangeEnd(f) {
  f = f || statF;
  // Der Endtag zählt voll mit, deshalb bis 23:59:59.
  if (f.range === 'free' && f.to) return new Date(f.to + 'T23:59:59').getTime();
  return null;
}

/** Bereichsauswahl plus alle gesetzten Filter. `f` ist der Entwurf im
    offenen Filter, damit der Knopf die Trefferzahl vorher nennen kann. */
function statSessions(f) {
  f = f || statF;
  const von = rangeStart(f), bis = rangeEnd(f);
  const tiers = (f.buyin || []).map((k) => BUYIN_TIERS[k]).filter(Boolean);
  return sessionsOf(statKey).filter((s) => {
    const t = new Date(s.date).getTime();
    if (von != null && t < von) return false;
    if (bis != null && t > bis) return false;
    // Ort/Stakes/Tags sind je ein Oder: „Wien oder Graz" statt „Wien und Graz".
    if (f.loc.length && !f.loc.includes(s.location || '')) return false;
    if (f.stakes.length && !f.stakes.includes(s.stakes || '')) return false;
    if (f.player && !(s.playerIds || []).includes(f.player)) return false;
    if (f.minMin && num(s.durationMin) < f.minMin) return false;
    if (f.tags.length && !f.tags.some((x) => (s.tags || []).includes(x))) return false;
    if (f.result === 'win' && !(profit(s) > 0)) return false;
    if (f.result === 'loss' && !(profit(s) < 0)) return false;
    if (f.weekdays.length && !f.weekdays.includes(new Date(s.date).getDay())) return false;
    if (tiers.length) {
      const b = invested(s);
      if (s.type === 'casino' || !tiers.some((x) => b > x.lo && b <= x.hi)) return false;
    }
    if (f.buyinMin && invested(s) < f.buyinMin) return false;
    if (f.buyinMax && invested(s) > f.buyinMax) return false;
    return true;
  });
}

const statFilterOn = () => JSON.stringify(Object.assign(statFilterBlank(), statF)) !== JSON.stringify(statFilterBlank());

/** Kurzfassung der aktiven Filter für die Leiste über den Zahlen. */
function statFilterText(n, gesamt) {
  if (!statFilterOn()) return `alle ${plural(gesamt, 'Session', 'Sessions')}`;
  const bits = [];
  if (statF.range === 'free') {
    const d = (v) => (v ? dfShort.format(new Date(v + 'T12:00')) : '…');
    if (statF.from || statF.to) bits.push(`${d(statF.from)} – ${d(statF.to)}`);
  } else if (statF.range !== 'all' && RANGES[statF.range]) bits.push(RANGES[statF.range].label);
  if ((statF.buyin || []).length) {
    bits.push('Buy-in ' + statF.buyin.map((k) => BUYIN_TIERS[k] && BUYIN_TIERS[k].label).filter(Boolean).join(' / '));
  }
  if (statF.loc.length) bits.push(statF.loc.join(' / '));
  if (statF.stakes.length) bits.push(statF.stakes.join(' / '));
  if (statF.tags.length) bits.push(statF.tags.join(' / '));
  if (statF.player) { const p = playerById(statF.player); if (p) bits.push('mit ' + p.name); }
  if (statF.minMin) bits.push(MINDUR[statF.minMin]);
  if (statF.result !== 'all') bits.push(RESULTS[statF.result]);
  if (statF.weekdays.length) {
    bits.push(WEEKDAYS.filter((w) => statF.weekdays.includes(w.d)).map((w) => w.label).join('/'));
  }
  if (statF.buyinMin || statF.buyinMax) {
    bits.push(`Buy-in ${statF.buyinMin || 0} bis ${statF.buyinMax || '∞'}`);
  }
  // „Zeitraum" ohne Von und Bis schränkt nichts ein — dann bleibt die Liste leer.
  if (!bits.length) return `alle ${plural(gesamt, 'Session', 'Sessions')}`;
  return `${n} von ${gesamt} Sessions: ${bits.join(', ')}`;
}

function openStatFilter() {
  const alleTags = [...new Set(db.sessions.flatMap((s) => s.tags || []))].sort((a, b) => a.localeCompare(b, 'de'));
  const orte = [...new Set(sessionsOf(statKey).map((s) => s.location).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'de'));
  const stk = [...new Set(db.sessions.filter((s) => s.type === 'cash').map((s) => s.stakes).filter(Boolean))]
    .sort((a, b) => bbFromStakes(a) - bbFromStakes(b));
  const gegner = [...db.players].sort((a, b) => a.name.localeCompare(b.name, 'de'));
  // Entwurf: Chips ändern nur ihn, erst der Hauptknopf übernimmt. So kann
  // der Knopf vorher sagen, wie viele Sessions übrig bleiben.
  const f = JSON.parse(JSON.stringify(Object.assign(statFilterBlank(), statF)));
  f.buyinMin = 0; f.buyinMax = 0;        // alte Von/Bis-Felder gibt es im Filter nicht mehr
  const nLoc = {};
  sessionsOf(statKey).forEach((s) => { if (s.location) nLoc[s.location] = (nLoc[s.location] || 0) + 1; });
  // Chip-Gruppen: data-one heißt genau einer an, sonst Mehrfachauswahl.
  const chip = (attr, v, l, on, small) =>
    `<button type="button" data-${attr}="${esc(String(v))}"${on ? ' class="on"' : ''}>${esc(l)}${small ? ` <small>${esc(small)}</small>` : ''}</button>`;
  const ranges = RANGE_CHIPS.includes(f.range) ? RANGE_CHIPS : [f.range, ...RANGE_CHIPS];
  const more = !!(f.stakes.length || f.result !== 'all' || f.weekdays.length || f.player || f.minMin);

  openSheet('Filter', `
    <div class="r4-lbl">Zeitraum</div>
    <div class="chippick flow" id="sfRange" data-one>${ranges.map((k) => chip('r', k, RANGES[k].label, f.range === k)).join('')}</div>

    ${statKey !== 'casino' ? `<div class="r4-lbl">Buy-in</div>
    <div class="chippick flow" id="sfBuyin">${Object.keys(BUYIN_TIERS).map((k) =>
      chip('b', k, BUYIN_TIERS[k].label, f.buyin.includes(k))).join('')}</div>` : ''}

    ${orte.length ? `<div class="r4-lbl">Ort</div>
    <div class="chippick flow" id="sfLoc">${orte.map((o) => chip('v', o, o, f.loc.includes(o), String(nLoc[o] || ''))).join('')}</div>` : ''}

    ${alleTags.length ? `<div class="r4-lbl">Tags</div>
    <div class="chippick flow" id="sfTags">${alleTags.map((t) => chip('tag', t, t, f.tags.includes(t))).join('')}</div>` : ''}

    <button type="button" class="r4-add${more ? ' hidden' : ''}" id="sfMoreBtn">Weitere Filter</button>
    <div id="sfMore"${more ? '' : ' class="hidden"'}>
      ${stk.length ? `<div class="r4-lbl">Stakes</div>
      <div class="chippick flow" id="sfStakes">${stk.map((o) => chip('v', o, o, f.stakes.includes(o))).join('')}</div>` : ''}

      <div class="r4-lbl">Ergebnis</div>
      <div class="chippick flow" id="sfResult" data-one>${Object.keys(RESULTS).map((k) => chip('res', k, RESULTS[k], f.result === k)).join('')}</div>

      <div class="r4-lbl">Wochentag</div>
      <div class="chippick flow r4-grid7" id="sfWeekday">${WEEKDAYS.map((w) => chip('d', w.d, w.label, f.weekdays.includes(w.d))).join('')}</div>

      ${gegner.length ? `<div class="r4-lbl">Gegner am Tisch</div>
      <div class="chippick flow" id="sfPlayer" data-one>${chip('v', '', 'Egal', !f.player)}${gegner.map((p) =>
        chip('v', p.id, p.name, f.player === p.id)).join('')}</div>` : ''}

      <div class="r4-lbl">Mindestdauer</div>
      <div class="chippick flow" id="sfMin" data-one>${Object.keys(MINDUR).map((m) =>
        chip('v', m, MINDUR[m] === 'egal' ? 'Egal' : MINDUR[m], String(f.minMin) === m)).join('')}</div>
    </div>
  `, () => {
    statF = f;
    closeSheet(); renderStats();
  }, 'Sessions zeigen');
  footExtra('<button type="button" class="r4-sub" id="sfReset">Zurücksetzen</button>');

  // Entwurf aus den Chips lesen; fehlt eine Gruppe (kein Ort bekannt),
  // bleibt ihr Wert leer.
  const on = (sel, key) => $$(sel + ' button.on').map((b) => b.dataset[key]);
  const read = () => {
    f.range = on('#sfRange', 'r')[0] || 'all';
    f.buyin = on('#sfBuyin', 'b');
    f.loc = on('#sfLoc', 'v');
    f.tags = on('#sfTags', 'tag');
    f.stakes = on('#sfStakes', 'v');
    f.result = on('#sfResult', 'res')[0] || 'all';
    f.weekdays = on('#sfWeekday', 'd').map(num);
    f.player = on('#sfPlayer', 'v')[0] || '';
    f.minMin = num(on('#sfMin', 'v')[0] || 0);
  };
  const count = () => {
    const n = statSessions(f).length;
    $('#sheetSave').textContent = n ? `${plural(n, 'Session', 'Sessions')} zeigen` : 'Keine Session passt';
  };
  $('#sheetBody').onclick = (e) => {
    if (e.target.closest('#sfMoreBtn')) {
      $('#sfMore').classList.remove('hidden'); $('#sfMoreBtn').classList.add('hidden'); return;
    }
    const b = e.target.closest('.chippick button'); if (!b) return;
    const box = b.parentElement;
    if (box.hasAttribute('data-one')) $$('button', box).forEach((x) => x.classList.toggle('on', x === b));
    else b.classList.toggle('on');
    read(); count();
  };
  $('#sfReset').onclick = () => { statF = statFilterBlank(); closeSheet(); renderStats(); toast('Filter zurückgesetzt'); };
  count();
}

function statCard(k, v, n, klass) {
  return `<div class="stat"><div class="stat-k">${k}</div>
    <div class="stat-v ${klass || ''}">${v}</div>${n ? `<div class="stat-n">${n}</div>` : ''}</div>`;
}

function renderStats() {
  const alle = sessionsOf(statKey);
  const list = statSessions();
  const body = $('#statBody');

  $('#statFilterInfo').textContent = statFilterText(list.length, alle.length);
  $('#statFilterClear').classList.toggle('hidden', !statFilterOn());
  // Zeile mit Filtertext nur bei aktivem Filter, sonst rutscht alles hoch.
  $('#statFilterBar').classList.toggle('hidden', !statFilterOn());
  $('#statFilterBtn').classList.toggle('on', statFilterOn());

  if (!list.length) {
    body.innerHTML = statFilterOn()
      ? '<div class="empty">Keine Session passt zu diesen Filtern.</div>'
      : '<div class="empty">Noch keine Daten für diese Auswahl.</div>';
    return;
  }

  const p = list.reduce((a, s) => a + profit(s), 0);
  const h = list.reduce((a, s) => a + hours(s), 0);
  const wins = list.filter((s) => profit(s) > 0).length;
  const best = list.reduce((a, s) => profit(s) > profit(a) ? s : a);
  const worst = list.reduce((a, s) => profit(s) < profit(a) ? s : a);

  let cards = statCard('Gewinn', signed(p), `${list.length} Sessions`, cls(p))
    + statCard('Pro Stunde', h ? signed(p / h) : '—', `${nfa.format(h)} h gespielt`, cls(p))
    + statCard('Trefferquote', pct(wins / list.length), `${wins} von ${list.length} im Plus`)
    + statCard('Ø Session', signed(p / list.length), h ? `Ø ${fmtDur(h * 60 / list.length)}` : '', cls(p / list.length));

  if (statKey === 'cash') {
    const bbTotal = list.reduce((a, s) => a + (num(s.bb) ? hours(s) : 0), 0);
    const bbWin = list.reduce((a, s) => a + (num(s.bb) ? profit(s) / num(s.bb) : 0), 0);
    cards += statCard('BB / Stunde', bbTotal ? nfa.format(bbWin / bbTotal) : '—',
      'Big Blinds pro Stunde', cls(bbWin));
    const bi = list.reduce((a, s) => a + invested(s), 0);
    cards += statCard('Ø Buy-in', money(bi / list.length), `${money(bi)} investiert`);
  }
  if (statKey === 'mtt') {
    const inv = list.reduce((a, s) => a + invested(s), 0);
    const pr = list.reduce((a, s) => a + returned(s), 0);
    const itm = list.filter((s) => returned(s) > 0).length;
    cards += statCard('ROI', inv ? pct(p / inv) : '—', `${money(inv)} Buy-ins`, cls(p));
    cards += statCard('ITM-Quote', pct(itm / list.length), `${itm}× im Geld · ${money(pr)}`);
  }

  cards += statCard('Beste Session', signed(profit(best)), `${esc(best.location || '—')} · ${fmtDate(best.date)}`, 'up');
  cards += statCard('Schlechteste', signed(profit(worst)), `${esc(worst.location || '—')} · ${fmtDate(worst.date)}`, 'down');

  body.innerHTML = `<div class="stat-grid">${cards}</div>`
    + breakdown('Nach Ort', list, (s) => s.location || 'Ohne Ort')
    + (statKey === 'cash' ? breakdown('Nach Stakes', list, (s) => s.stakes || 'Ohne Angabe') : '')
    + (statKey === 'all' ? breakdown('Nach Bereich', list, (s) => TYPES[s.type].label) : '')
    + breakdown('Nach Tag', list, null, true)
    + breakdown('Nach Wochentag', list, (s) => WOCHENTAGE[new Date(s.date).getDay()], false, 'fest')
    + breakdown('Nach Monat', list, (s) => dfMonth.format(new Date(s.date)), false, 'zeit')
    + breakdown('Nach Tageszeit', list, (s) => tageszeit(new Date(s.date).getHours()), false, 'fest')
    + breakdownPlayers(list);
}

const WOCHENTAGE = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const dfMonth = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' });

function tageszeit(h) {
  if (h < 6) return 'Nachts (0–6 Uhr)';
  if (h < 12) return 'Vormittags (6–12 Uhr)';
  if (h < 18) return 'Nachmittags (12–18 Uhr)';
  return 'Abends (18–24 Uhr)';
}

/** `sort`: 'gewinn' (Vorgabe) sortiert nach Ergebnis, 'fest' hält die
    natürliche Reihenfolge der Schlüssel, 'zeit' sortiert chronologisch. */
function breakdown(title, list, keyFn, byTag, sort) {
  const map = new Map();
  const add = (k, s) => {
    if (!map.has(k)) map.set(k, { n: 0, p: 0, h: 0, t: new Date(s.date).getTime() });
    const e = map.get(k); e.n++; e.p += profit(s); e.h += hours(s);
    e.t = Math.min(e.t, new Date(s.date).getTime());
  };
  for (const s of list) {
    if (byTag) (s.tags || []).forEach((t) => add(t, s));
    else add(keyFn(s), s);
  }
  if (!map.size) return '';
  const entries = [...map.entries()];
  if (sort === 'zeit') entries.sort((a, b) => b[1].t - a[1].t);
  else if (sort !== 'fest') entries.sort((a, b) => b[1].p - a[1].p);
  const rows = entries.map(([k, e]) =>
    `<div class="bd-row"><span>${esc(k)}</span>
      <span class="c">${e.n}× · ${nfa.format(e.h)} h</span>
      <span class="v ${cls(e.p)}">${signed(e.p)}</span></div>`).join('');
  return `<div class="card" style="margin-top:14px">
    <div class="card-head"><h2>${title}</h2></div><div class="bd">${rows}</div></div>`;
}

/** Wie Du abschneidest, wenn ein bestimmter Gegner am Tisch sitzt. Eine
    Session zählt bei jedem ihrer Gegner mit — die Summen sind deshalb
    absichtlich nicht additiv. */
function breakdownPlayers(list) {
  const map = new Map();
  for (const s of list) {
    for (const pid of s.playerIds || []) {
      const p = playerById(pid); if (!p) continue;
      if (!map.has(pid)) map.set(pid, { name: p.name, n: 0, p: 0, h: 0 });
      const e = map.get(pid); e.n++; e.p += profit(s); e.h += hours(s);
    }
  }
  if (!map.size) return '';
  const rows = [...map.values()].sort((a, b) => b.p - a.p).map((e) =>
    `<div class="bd-row"><span>${esc(e.name)}</span>
      <span class="c">${e.n}×, ${nfa.format(e.h)} h</span>
      <span class="v ${cls(e.p)}">${signed(e.p)}</span></div>`).join('');
  return `<div class="card" style="margin-top:14px">
    <div class="card-head"><h2>Mit welchem Gegner</h2></div><div class="bd">${rows}</div>
    <div class="hint" style="margin:10px 2px 0">Dein Ergebnis in den Sessions, in denen
      er am Tisch saß. Sessions mit mehreren Gegnern zählen bei jedem mit.</div></div>`;
}

/* ── Sheet-System ───────────────────────────────────────────── */
let sheetSaveFn = null;
/* Was gerade offen ist, damit ein Neuladen es wieder aufmachen kann —
   'wiz', 'live', 'settings', 'player:<id>', 'bankroll:<art>' oder null
   (siehe restoreSheet). Die Öffner setzen es direkt nach openSheet. */
let sheetKind = null;

/** Jeder Dialog füllt den ganzen Bildschirm: ein Tipp daneben oder ein
    verrutschter Wisch soll nichts schließen. Oben links steht ein
    Zurück-Pfeil, wenn es einen vorigen Schritt gibt (setSheetBack), oben
    rechts das rote X; es schließt oder führt bei Rückfragen zum Formular
    zurück. Die Hauptaktion sitzt als großer Knopf unten.
    `compact` heißt nur noch: Rückfrage über einem Formular, `sheetKind`
    bleibt dann stehen. `opts.danger` färbt den Hauptknopf rot. */
function openSheet(title, html, saveFn, saveLabel, compact, opts) {
  armBack();                              // Zurück soll das Sheet schließen, nicht die App
  if (!compact) sheetKind = null;
  $('#sheet').classList.add('full');
  $('#sheet').dataset.look = '';           // Assistent und Tisch setzen ihr Aussehen danach selbst
  footExtra('');
  $('#sheetTitle').textContent = title;
  $('#sheetBody').innerHTML = html;
  $('#sheetBody').onclick = null;         // Handler des vorherigen Sheets verwerfen
  $('#sheetCancel').onclick = closeSheet; // ggf. überschriebenes X zurücksetzen
  setSheetBack(null);
  sheetSaveFn = saveFn || null;
  $('#sheetFoot').classList.toggle('hidden', !saveFn);
  const btn = $('#sheetSave');
  btn.textContent = saveLabel || 'Sichern';
  btn.className = 'cta' + (opts && opts.danger ? ' danger' : '');
  $('#sheet').classList.remove('hidden');
  $('#scrim').classList.remove('hidden');
  $('#sheetBody').scrollTop = 0;
}

/** Aussehen des Sheets: 'wz' Kopf ohne Linie (Assistent), 'start' Titel
    links, 'bare' ganz ohne Kopf (Viel Glück, Tisch). */
function sheetLook(look) { $('#sheet').dataset.look = look || ''; }

/** Zeile unter dem Hauptknopf, z.B. „Unverändert" oder der Tastatur-Notausgang. */
function footExtra(html) {
  const f = $('#sheetFootX'); if (!f) return;
  f.innerHTML = html || '';
  f.classList.toggle('hidden', !html);
}

/** Titel mit Farbzeichen davor (♠ Cash Game), Text sicher maskiert. */
function sheetTitleHTML(mark, text) {
  $('#sheetTitle').innerHTML = (mark ? `<span class="sh-mark" aria-hidden="true">${esc(mark)}</span> ` : '') + esc(text);
}

/** Der Tastatur-Notausgang eines Betragswählers wandert unter den
    Hauptknopf, wie im Entwurf. Das Feld selbst bleibt im Inhalt. */
function kbdToFoot(pre) {
  const kb = $$('#sheetBody .amt-kbd');
  if (kb.length !== 1) { if (pre) footExtra(pre); return; }
  const box = kb[0].closest('.amt'), id = box.id.replace(/_amt$/, '');
  kb[0].remove();
  footExtra((pre || '') + `<button type="button" class="amt-kbd" id="footKbd" data-kbd>${PAD_ICON}Krummer Betrag? Ziffernblock</button>`);
  $('#footKbd').onclick = () => amtShowPad(id);
}

/** Zurück-Pfeil oben links: mit Funktion sichtbar, mit null weg. */
function setSheetBack(fn) {
  const b = $('#sheetBack');
  b.classList.toggle('hidden', !fn);
  b.onclick = fn || null;
}

function closeSheet() {
  sheetKind = null;
  $('#sheet').classList.add('hidden');
  $('#scrim').classList.add('hidden');
  resetSheetDrag();                       // Reste einer Wischgeste abräumen
  sheetSaveFn = null;
  clearTimeout(vgTimer);                  // „Viel Glück" wartet nicht mehr
}

/* ── Runterwischen schließt das Sheet ───────────────────────────
   Bis jetzt ging das Sheet nur über „Abbrechen“ oder einen Tipp auf den
   abgedunkelten Rand zu — auf dem Handy erwartet man stattdessen, es nach
   unten wegzuschieben. Das Sheet folgt dabei dem Finger; weit genug unten
   losgelassen rutscht es vollends raus, sonst federt es zurück.

   Der Griff und die Kopfzeile ziehen immer, der Inhalt nur, solange er
   ganz oben steht — sonst ließe sich die Liste darin nicht mehr scrollen.
   Eingabefelder bleiben außen vor, damit das Markieren von Text im
   Textfeld nicht als Wischen durchgeht. */
function resetSheetDrag() {
  const sheet = $('#sheet');
  sheet.style.transition = '';
  sheet.style.transform = '';
  $('#scrim').style.opacity = '';
}

function wireSheetSwipe() {
  const sheet = $('#sheet'), body = $('#sheetBody'), scrim = $('#scrim');
  const CLOSE_PX = 105;        // so weit unten losgelassen: zu
  const FLICK_PX = 45;         // darunter zählt kein Schnipp — sonst schließt
  const FLICK_VEL = 0.55;      // schon ein hastiges Antippen das Sheet
  let y0 = 0, dy = 0, lastY = 0, lastT = 0, vel = 0, armed = false, active = false, swallow = false;

  sheet.addEventListener('touchstart', (e) => {
    armed = active = false;
    if (e.touches.length !== 1 || sheet.classList.contains('hidden')) return;
    if (sheet.classList.contains('full')) return;   // Vollbild: nur über Abbrechen/Zurück
    if (e.target.closest('input,select,textarea')) return;
    if (body.contains(e.target) && body.scrollTop > 0) return;
    y0 = lastY = e.touches[0].clientY;
    lastT = Date.now(); dy = 0; vel = 0; armed = true;
  }, { passive: true });

  sheet.addEventListener('touchmove', (e) => {
    if (!armed) return;
    const y = e.touches[0].clientY;
    dy = y - y0;
    // Tempo aus dem letzten Stück, nicht über die ganze Geste: wer erst
    // zögert und dann schnipst, soll trotzdem ein Schnipsen machen — und
    // wer weit zieht und kurz vorm Loslassen zurückrudert, keines.
    const dt = Date.now() - lastT;
    if (dt > 0) { vel = (y - lastY) / dt; lastY = y; lastT = Date.now(); }
    if (!active) {
      if (dy < 8) { if (dy < -8) armed = false; return; }   // nach oben: normal scrollen
      active = true;
      sheet.style.transition = 'none';
    }
    if (e.cancelable) e.preventDefault();
    sheet.style.transform = `translateY(${Math.max(0, dy)}px)`;
    scrim.style.opacity = String(Math.max(0, 1 - Math.max(0, dy) / 420));
  }, { passive: false });

  const release = () => {
    if (!armed) return;
    const weg = active && (dy > CLOSE_PX || (dy > FLICK_PX && vel > FLICK_VEL));
    // Nach einer Wischgeste unterdrücken wir den Klick, den das Loslassen
    // sonst noch auf dem Element unter dem Finger auslöst.
    if (active) { swallow = true; setTimeout(() => { swallow = false; }, 400); }
    armed = active = false;
    if (weg) {
      sheet.style.transition = 'transform .2s ease-in';
      scrim.style.transition = 'opacity .2s ease-in';
      sheet.style.transform = 'translateY(110%)';
      scrim.style.opacity = '0';
      setTimeout(() => { scrim.style.transition = ''; closeSheet(); }, 190);
      return;
    }
    sheet.style.transition = `transform var(--mid) var(--ease)`;
    scrim.style.transition = 'opacity var(--mid)';
    sheet.style.transform = '';
    scrim.style.opacity = '';
    setTimeout(() => { scrim.style.transition = ''; resetSheetDrag(); }, 230);
  };
  sheet.addEventListener('touchend', release);
  sheet.addEventListener('touchcancel', release);

  document.addEventListener('click', (e) => {
    if (!swallow) return;
    swallow = false;
    e.stopPropagation(); e.preventDefault();
  }, true);
}

/* ── Dialoge ────────────────────────────────────────────────────
   Ersatz für confirm() / prompt() / alert(): installierte Web-Apps
   unterdrücken die nativen Dialoge je nach Gerät kommentarlos — der
   Knopf tut dann scheinbar nichts. Diese hier sind normale Sheets und
   funktionieren überall gleich.
   `back` führt zurück zum vorherigen Sheet statt alles zuzuklappen. */

function askSheet(title, text, okLabel, onOk, back, danger) {
  openSheet(title, `<div class="ask"><p class="ask-t">${esc(text)}</p></div>`,
    onOk, okLabel, true, { danger });
  if (back) $('#sheetCancel').onclick = back;
}

function infoSheet(title, text, back) {
  const zurueck = () => (back ? back() : closeSheet());
  openSheet(title, `<div class="ask"><p class="ask-t">${esc(text)}</p></div>`,
    zurueck, 'Verstanden', true);
  $('#sheetCancel').onclick = zurueck;
}

/** Einzeiliger Texteingabe-Dialog. `opts`: {value, placeholder, numeric, okLabel} */
function askText(title, label, opts, onOk, back) {
  opts = opts || {};
  openSheet(title, `
    <label>${esc(label)}<input id="dlg_in" ${opts.numeric ? 'type="text" inputmode="decimal"' : ''} autocomplete="off"
      placeholder="${esc(opts.placeholder || '')}" value="${esc(opts.value == null ? '' : opts.value)}"></label>
  `, () => onOk($('#dlg_in').value), opts.okLabel || 'Übernehmen', true);
  if (back) $('#sheetCancel').onclick = back;
  const inp = $('#dlg_in');
  inp.focus(); inp.select && inp.select();
  inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); sheetSaveFn && sheetSaveFn(); } };
}

/** Mehrzeiliger Notiz-Dialog für einen Gegner. */
/** Gegner beobachten, meist mitten in der Hand: Bausteine antippen statt
    tippen. Jede Beobachtung wird eine eigene Notiz mit Uhrzeit, der Typ
    lässt sich gleich mit korrigieren. Freitext nur als Notausgang. */
function askPlayerNote(pid, back) {
  const p = playerById(pid); if (!p) return;
  const startStyle = P_STYLES[p.style] ? p.style : 'unknown';
  const today = new Date().toDateString();
  const heute = p.notes.filter((n) => new Date(n.date).toDateString() === today)
    .sort((a, b) => new Date(a.date) - new Date(b.date));
  const leave = () => (back ? back() : closeSheet());
  openSheet(p.name, `
    ${segPick('ob_style', P_STYLE_KEYS.map((k) => [k, styleLabel(k)]), startStyle, 'r4-seg3')}
    ${obsChipsHTML('ob_tags')}
    <div id="ob_freeBox" class="hidden"><div class="r4-lbl">Freitext</div>
      <textarea id="ob_free" placeholder="Was ist Dir aufgefallen?"></textarea></div>
    ${heute.length ? `<div class="r4-lbl">Bisher heute</div>
      <div class="r4-rows">${heute.map((n) => `<div class="r4-row">
        <span class="k num">${dfHM.format(new Date(n.date))}</span><span class="v">${esc(n.text)}</span></div>`).join('')}</div>` : ''}
  `, () => {
    const picked = obsPicked('ob_tags'), t = $('#ob_free').value.trim();
    const style = segVal('ob_style') || startStyle;
    if (style !== startStyle) { p.style = style; save(); }
    // Notizen an die laufende Session hängen, damit das Profil später
    // zeigt, an welchem Abend das war.
    const sid = (db.live && db.live.data && db.live.data.id) || null;
    picked.forEach((x) => addPlayerNote(p.id, x, sid));
    if (t) addPlayerNote(p.id, t, sid);
    const n = picked.length + (t ? 1 : 0);
    if (!back) render();
    leave();
    toast(n ? `${plural(n, 'Beobachtung', 'Beobachtungen')} zu ${p.name} gespeichert`
      : style !== startStyle ? 'Typ geändert' : 'Nichts gewählt');
  }, 'Speichern');
  footExtra('<button type="button" class="r4-sub" id="ob_freeBtn">Freitext tippen</button>');
  if (back) { $('#sheetCancel').onclick = back; setSheetBack(back); }

  // Der Hauptknopf sagt vorher, wie viele Notizen entstehen.
  const label = () => {
    const n = obsPicked('ob_tags').length + ($('#ob_free').value.trim() ? 1 : 0);
    $('#sheetSave').textContent = n ? `${plural(n, 'Beobachtung', 'Beobachtungen')} speichern` : 'Speichern';
  };
  wireSeg('ob_style');
  $('#ob_tags').onclick = (e) => {
    const b = e.target.closest('[data-obs]'); if (!b) return;
    b.classList.toggle('on'); label();
  };
  $('#ob_free').oninput = label;
  $('#ob_freeBtn').onclick = () => {
    $('#ob_freeBox').classList.remove('hidden');
    $('#ob_freeBtn').classList.add('hidden');
    $('#ob_free').focus();
  };
}

/* ── Auswahlfelder mit freier Eingabe ───────────────────────────
   Keine Klapplisten: alle bekannten Werte stehen als Chips da, ein Tipp
   wählt. Der Chip „+ …" klappt ein Textfeld darunter auf, damit etwas
   Neues trotzdem möglich bleibt. Gelesen wird beides über readPick(id). */

/** Bisher benutzte Orte eines Bereichs: aus den Sessions und aus der von Hand
    gepflegten Liste. Getrennt je Bereich — siehe db.locations. */
function knownLocations(type) {
  const fromSessions = db.sessions.filter((s) => s.type === type).map((s) => s.location);
  return [...new Set([...(db.locations[type] || []), ...fromSessions].filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'de'));
}

/** Bekannte Stakes: die gängigen Vorgaben, die selbst ergänzten und alles,
    was schon in einer Cash-Session steht. Sortiert nach Big Blind. */
function knownStakes() {
  const fromSessions = db.sessions.filter((s) => s.type === 'cash').map((s) => s.stakes);
  return [...new Set([...STAKES_PRESETS, ...db.stakesList, ...fromSessions].filter(Boolean))]
    .sort((a, b) => bbFromStakes(a) - bbFromStakes(b));
}

/** `id` ist die Basis: die Chip-Leiste heißt `<id>_box`, das Textfeld `<id>`.
    Ein Wert, der nicht in der Liste steht (alter Freitext), wird vorne
    ergänzt, damit er beim Bearbeiten nicht stillschweigend verschwindet.
    Der erste Chip steht für „keine Angabe" (leerer Wert). */
function pickField(id, label, options, value, newLabel, emptyLabel) {
  const known = [...options];
  if (value && !known.includes(value)) known.unshift(value);
  const chip = (v, l, extra) =>
    `<button type="button" data-val="${esc(v)}" class="${extra || ''}${v === (value || '') ? ' on' : ''}">${esc(l)}</button>`;
  return `<div class="pickfield">
      <div class="lbl">${label}</div>
      <div class="chippick" id="${id}_box">
        ${chip('', emptyLabel || 'Keine Angabe', 'chip-none')}
        ${known.map((o) => chip(o, o)).join('')}
        ${chip('__new', '+ ' + newLabel, 'chip-add')}
      </div>
      <input id="${id}" class="pick-new hidden" placeholder="${esc(newLabel)}" autocomplete="off" value="">
    </div>`;
}

/** Genau ein Chip ist an; „+ …" klappt das Textfeld auf. */
function wirePick(id) {
  const box = $('#' + id + '_box'), inp = $('#' + id);
  if (!box || !inp) return;
  box.onclick = (e) => {
    const b = e.target.closest('[data-val]'); if (!b) return;
    const neu = b.dataset.val === '__new';
    $$('button', box).forEach((x) => x.classList.toggle('on', x === b));
    inp.classList.toggle('hidden', !neu);
    if (neu) inp.focus();
  };
}

function readPick(id) {
  const box = $('#' + id + '_box'), inp = $('#' + id);
  const on = box && $('button.on', box);
  if (!on) return '';
  return on.dataset.val === '__new' ? (inp ? inp.value.trim() : '') : on.dataset.val;
}

/** Feste Auswahl ohne freie Eingabe (z. B. Bereich, Erinnerung) als
    Segment-Leiste. `items` = [[wert, text], …]; gelesen über readPick(id). */
function segField(id, label, items, value) {
  return `<div class="pickfield">
      <div class="lbl">${label}</div>
      <div class="seg wide" id="${id}_box">${items.map(([v, l]) =>
        `<button type="button" data-val="${esc(String(v))}"${String(v) === String(value) ? ' class="on"' : ''}>${esc(l)}</button>`).join('')}</div>
    </div>`;
}
function wireSegField(id) {
  const box = $('#' + id + '_box'); if (!box) return;
  box.onclick = (e) => {
    const b = e.target.closest('[data-val]'); if (!b) return;
    $$('button', box).forEach((x) => x.classList.toggle('on', x === b));
  };
}

/* ── Chip-Auswahl ───────────────────────────────────────────────
   Dieselbe Sache wie pickField, aber als Knopfleiste statt Klappliste:
   im Assistenten steht pro Seite nur eine Frage, und ein Tipp auf den
   richtigen Chip soll direkt weiterblättern — eine Klappliste bräuchte
   dafür zwei Tipps plus einen dritten auf „Weiter". Gelesen wird über
   readChip(id); der letzte Chip klappt ein Textfeld für einen eigenen
   Wert auf. */
function chipPick(id, options, value, newLabel, counts) {
  const known = [...options];
  if (value && !known.includes(value)) known.unshift(value);
  // Chips im Fluss, wie im Entwurf: Namen bleiben ganz lesbar, die
  // Häufigkeit („12×") steht klein dahinter.
  const n = (o) => (counts && counts[o] > 1 ? ` <small>${counts[o]}×</small>` : '');
  return `<div class="chippick flow" id="${id}_box">
      ${known.map((o) => `<button type="button" data-val="${esc(o)}"${o === value ? ' class="on"' : ''}>${esc(o)}${n(o)}</button>`).join('')}
      <button type="button" class="chip-add" data-val="__new">+ ${esc(newLabel)}</button>
    </div>
    <input id="${id}" class="pick-new hidden" placeholder="${esc(newLabel)}" autocomplete="off" value="">`;
}

/** `onPick` wird aufgerufen, sobald ein fertiger Chip gewählt ist — im
    Assistenten blättert das eine Seite weiter. Beim eigenen Wert erst,
    wenn er mit Enter bestätigt wird. */
function wireChip(id, onPick) {
  const box = $('#' + id + '_box'), inp = $('#' + id);
  if (!box || !inp) return;
  box.onclick = (e) => {
    const b = e.target.closest('[data-val]'); if (!b) return;
    const neu = b.dataset.val === '__new';
    $$('button', box).forEach((x) => x.classList.toggle('on', x === b));
    inp.classList.toggle('hidden', !neu);
    if (neu) { inp.focus(); return; }
    inp.value = '';
    if (onPick) onPick();
  };
  inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); onPick && onPick(); } };
}

function readChip(id) {
  const box = $('#' + id + '_box'); if (!box) return '';
  const on = $('button.on', box); if (!on) return '';
  if (on.dataset.val !== '__new') return on.dataset.val;
  const inp = $('#' + id);
  return inp ? inp.value.trim() : '';
}

/** Einen frisch eingetippten Ort in die Liste des Bereichs übernehmen, damit
    er beim nächsten Mal in der Auswahl steht — auch wenn die Session selbst
    später wieder gelöscht wird. */
function rememberLocation(type, loc) {
  if (!loc || !TYPE_KEYS.includes(type)) return;
  if (!db.locations[type].includes(loc)) db.locations[type].push(loc);
}
function rememberStakes(st) {
  if (!st) return;
  if (!STAKES_PRESETS.includes(st) && !db.stakesList.includes(st)) db.stakesList.push(st);
}


function tagsHTML(sel) {
  sel = sel || [];
  return `<div class="sec-title">Tags</div><div class="tagbox" id="f_tags">` +
    db.tags.map((t) => `<button type="button" class="tag ${sel.includes(t) ? 'on' : ''}" data-tag="${esc(t)}">${esc(t)}</button>`).join('') +
    `</div>`;
}

/** Nur die Chips — wird nach dem Anlegen eines neuen Gegners neu gezeichnet. */
function playerChips(sel) {
  sel = sel || [];
  if (!db.players.length) return '<span class="hint">Noch keine Gegner angelegt.</span>';
  return [...db.players]
    .sort((a, b) => a.name.localeCompare(b.name, 'de'))
    .map((p) => `<button type="button" class="tag ${sel.includes(p.id) ? 'on' : ''}" data-pid="${p.id}">${esc(p.name)}${
      p.style && p.style !== 'unknown' && !p.name.includes(styleLabel(p.style)) ? ` <small>${esc(styleLabel(p.style))}</small>` : ''}</button>`)
    .join('');
}

/* Die Chips behalten die Klasse „tag“: die Assistenten-Seiten lesen die
   Auswahl über #f_opp .tag.on. Neuer Gegner ohne Tastatur über Typ und
   Aussehen; das Namensfeld f_newOpp klappt nur über „Namen tippen“ auf. */
function playersHTML(sel) {
  const none = !db.players.length;
  return `<div class="r4-lbl">Gegner am Tisch</div>
    <div class="chippick flow" id="f_opp">${playerChips(sel)}</div>
    <button type="button" class="r4-add${none ? ' hidden' : ''}" id="f_oppOpen">+ Neuer Gegner</button>
    <div class="r4-newopp${none ? '' : ' hidden'}" id="f_oppNew">
      <div class="r4-h">Neuer Gegner</div>
      ${newOppFieldsHTML('f_no', '', [])}
      <input id="f_newOpp" class="hidden" placeholder="Name" autocomplete="off" style="margin-top:12px">
      <button type="button" class="btn btn-block" id="btnAddOpp" style="margin-top:14px">Gegner hinzufügen</button>
      <button type="button" class="r4-sub" id="f_oppType">Namen tippen</button>
    </div>`;
}


/* ── Foto-Anhang ────────────────────────────────────────────────
   Data-URL direkt am Session-Objekt, deshalb vor dem Speichern zwingend
   komprimiert (siehe compressPhoto) — sonst landet ein Handyfoto mit
   mehreren MB direkt in db, das komplett synchron in localStorage
   geschrieben wird (save(), s.o.), und in jedem Backup. */
let wizPhoto = null;

function photoField(dataUrl) {
  return `
    <div class="sec-title">Foto <span class="muted">(optional)</span></div>
    <div class="photofield" id="f_photo">
      <div class="photofield-prev${dataUrl ? '' : ' hidden'}" id="f_photoPrev">
        ${dataUrl ? `<img src="${dataUrl}" alt="">` : ''}
        <button type="button" class="link" id="f_photoRemove">Entfernen</button>
      </div>
      <div class="photofield-pick${dataUrl ? ' hidden' : ''}" id="f_photoPick">
        <button type="button" class="btn" id="f_photoCam">Kamera</button>
        <button type="button" class="btn" id="f_photoGal">Galerie</button>
      </div>
      <!-- capture erzwingt die Kamera, ohne capture öffnet sich die Galerie -->
      <input type="file" id="f_photoCamInput" accept="image/*" capture="environment" class="hidden">
      <input type="file" id="f_photoGalInput" accept="image/*" class="hidden">
    </div>`;
}

/** Bild auf max. 1000px lange Kante skalieren und als JPEG (Qualität 0.7)
    in eine Data-URL packen — bringt ein Handyfoto von mehreren MB auf
    üblicherweise 50–150 KB. */
function compressPhoto(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const max = 1000;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const w = Math.round(img.width * scale), h = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.7));
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/** Setzt `wizPhoto` auf den Startwert und verdrahtet Auswahl/Entfernen.
    `wizPhoto` ist der Stand, den `readDetailFields()` beim Speichern
    zurückliest — unabhängig davon, ob der Nutzer das Foto überhaupt
    angefasst hat. */
function wirePhotoField(existingUrl) {
  wizPhoto = existingUrl || null;
  const wrap = $('#f_photo'); if (!wrap) return;
  const prev = $('#f_photoPrev'), pick = $('#f_photoPick');
  const showPhoto = () => {
    prev.innerHTML = `<img src="${wizPhoto}" alt=""><button type="button" class="link" id="f_photoRemove">Entfernen</button>`;
    prev.classList.remove('hidden');
    pick.classList.add('hidden');
    $('#f_photoRemove').onclick = clearPhoto;
  };
  const clearPhoto = () => {
    wizPhoto = null;
    prev.classList.add('hidden');
    prev.innerHTML = '';
    pick.classList.remove('hidden');
  };
  [['#f_photoCam', '#f_photoCamInput'], ['#f_photoGal', '#f_photoGalInput']].forEach(([btn, sel]) => {
    const input = $(sel);
    $(btn).onclick = () => input.click();
    input.onchange = async () => {
      const file = input.files[0]; if (!file) return;
      try { wizPhoto = await compressPhoto(file); showPhoto(); }
      catch (e) { toast('Foto konnte nicht gelesen werden'); }
      input.value = '';
    };
  });
  const rm = $('#f_photoRemove');
  if (rm) rm.onclick = clearPhoto;
}


/** Liest Gegner, Tags, Notizen und Foto — der Teil, der im Wizard auf dem
    Details-Schritt steht. Felder, die nicht im DOM stehen, bleiben
    unangetastet (wichtig, damit ein Zwischenaufruf nichts aus `base` löscht). */
function readDetailFields(base) {
  const g = (id) => { const el = $('#' + id); return el ? el.value : ''; };
  const s = Object.assign({}, base || {});
  if ($('#f_notes')) s.notes = g('f_notes').trim();
  if ($('#f_tags')) s.tags = $$('#f_tags .tag.on').map((b) => b.dataset.tag);
  if ($('#f_opp')) s.playerIds = $$('#f_opp .tag.on').map((b) => b.dataset.pid);
  if ($('#f_photo')) s.photo = wizPhoto;
  return s;
}

/** "1/2" oder "0,5/1" → Big Blind als Zahl. */
function bbFromStakes(str) {
  if (!str) return 0;
  const parts = String(str).replace(/[€$\s]/g, '').split(/[\/\-]/).map(num).filter((n) => n > 0);
  return parts.length ? Math.max(...parts) : 0;
}

/* ── Session-Wizard ─────────────────────────────────────────────
   Alle Abläufe teilen sich die Seiten in WIZ_PAGES und `wiz`:
     'new'     neue Session, live oder nachgetragen
     'finish'  laufende Session beenden (Cash-out bzw. Ergebnis, Notiz, Prüfen)
     'edit'    gespeicherte Session: öffnet „Prüfen", jede Zeile führt zu ihrer Seite
     'live'    Details der laufenden Session ändern, die Uhr läuft weiter
   `wiz.data` sammelt die Antworten; jede Seite liest nur ihre eigenen
   Felder (read()), der Rest bleibt beim Blättern unangetastet. */
let wiz = { mode: 'new', type: 'cash', data: {}, live: false, idx: 0, ret: false };


function newSession() {
  wiz = { mode: 'new', type: db.defaults.type, data: {}, live: true, idx: 0, ret: false,
    picked: false,              // Art und Erfassung auf „Start" gewählt?
    tpl: null,                  // aus Vorlage gestartet: deren Name
    saveTpl: true,              // auf „Bereit?" als Vorlage speichern
    startAgo: 0,                // Start zurückdatieren, Minuten
    skip: null,                 // Seiten, die eine übernommene Session schon beantwortet
    stackEvery: db.defaults.stackEvery };  // Stack-Abfrage alle … Minuten
  wizPhoto = null;
  openWizPage();
}

/** Bearbeiten öffnet gleich „Prüfen": jede Zeile führt zu ihrer Seite.
    Es gibt kein zweites Formular mehr. */
function editSession(id) {
  const s = db.sessions.find((x) => x.id === id); if (!s) return;
  const data = JSON.parse(JSON.stringify(s));
  // Gespeicherte Sessions kennen keine Sitzordnung mehr: Gegner der Reihe
  // nach auf die Plätze setzen, damit der Tisch sie wieder zeigt.
  if (s.type === 'cash' && !data.seatMap && (data.playerIds || []).length) {
    data.seatMap = {};
    data.playerIds.forEach((pid, i) => { data.seatMap[i + 1] = { pid }; });
    data.players = Math.max(intNum(data.players) || 6, data.playerIds.length + 1);
  }
  wiz = { mode: 'edit', type: s.type, data, live: false, picked: true, idx: 0, ret: false };
  wizPhoto = data.photo || null;
  wiz.idx = wizSteps().indexOf('summary');
  openWizPage();
}

/** Nach einem Neuladen geht es auf derselben Seite weiter. */
function openWizardStep() { openWizPage(); }

/* ── Assistent für neue Sessions ────────────────────────────────
   Alles per Antippen, die Tastatur nur noch als Notausgang („Tastatur“
   unter einem Betrag, „+ Neuer Ort“). Der Ablauf hängt an Art und
   Erfassung:

     Cash live     Start → Eckdaten → Buy-in → Tisch → Bereit
     Turnier live  Start → Eckdaten → Bereit
     nachträglich  Start → Eckdaten → Beträge → Wann → Gegner → Notizen → Beleg
     Abschluss     Cash-out bzw. Ergebnis → Notizen → Beleg

   Auf „Start" stehen oben die Vorlagen: ein Tipp, und die Uhr läuft.

   Jede Seite in WIZ_PAGES ist ein kleines Bündel aus:
     q()       die Frage (Überschrift im Beleg-Stil)
     html()    Inhalt
     wire()    Verdrahtung nach dem Einfügen  (optional)
     read()    schreibt die Antwort nach wiz.data  (optional)
     sum()     Zeilen für den Beleg: [[Bezeichnung, Wert], …]
     choice    true = ohne Hauptknopf, ein Tipp blättert selbst weiter
     next()    Beschriftung des Hauptknopfs
     onNext()  abweichende Aktion des Hauptknopfs
     big       großer Hauptknopf (Start) */

/** Die Schrittfolge hängt an Art und Erfassung und wird deshalb bei jedem
    Blättern neu bestimmt, nie zwischengespeichert. */
function wizSteps() {
  const t = wiz.type;
  if (wiz.mode === 'finish') return [t === 'mtt' ? 'result' : 'cashout', 'extras', 'summary'];
  if (wiz.mode === 'live') return t === 'cash' ? ['setup', 'buyin', 'table', 'summary'] : ['setup', 'summary'];
  const out = ['start'];
  if (!wiz.picked) return out;
  const live = wiz.live && t !== 'casino';
  if (t === 'cash') {
    out.push('setup', 'buyin');
    if (live) return out.concat('table', 'ready');
    return out.concat('cashout', 'when', 'table', 'extras', 'summary');
  }
  if (t === 'mtt') {
    out.push('setup');
    if (live) return out.concat('ready');
    return out.concat('result', 'when', 'opponents', 'extras', 'summary');
  }
  return out.concat('setup', 'result', 'extras', 'summary');
}

/** Seite überspringen? Nur beim Vorwärts- und Zurückblättern; über
    „Prüfen" bleibt jede Seite erreichbar. */
const wizSkips = (k) => !!(wiz.skip && wiz.skip[k]);

/** Eine frühere Session als Grundlage: Spiel, Ort, Buy-in und Tisch sind
    damit beantwortet, es fehlen Ergebnis, Wann und Notiz. */
function copyPast(id) {
  const s = db.sessions.find((x) => x.id === id); if (!s) return;
  const data = {};
  TPL_FIELDS.concat(['playerIds']).forEach((k) => { if (s[k] != null && s[k] !== '') data[k] = JSON.parse(JSON.stringify(s[k])); });
  delete data.seatMap;
  if (s.type === 'mtt') data.entries = 1;
  wiz.type = s.type; wiz.data = data; wiz.picked = true; wiz.live = false;
  wiz.skip = { setup: s.type !== 'casino', buyin: true, table: true, opponents: true };
  wizPhoto = null;
  const steps = wizSteps();
  wiz.idx = 1;
  while (wiz.idx < steps.length - 1 && wizSkips(steps[wiz.idx])) wiz.idx += 1;
  openWizPage();
}

/** Die letzten verschiedenen Sessions zum Übernehmen, neueste zuerst. */
function pastChoices() {
  const seen = new Set(), out = [];
  [...db.sessions].sort((a, b) => new Date(b.date) - new Date(a.date)).forEach((s) => {
    const k = [s.type, s.location, s.stakes, num(s.buyin), num(s.fee), s.game].join('|');
    if (seen.has(k) || out.length >= 3) return;
    seen.add(k); out.push(s);
  });
  return out;
}

/* ── Bausteine im Beleg-Stil ────────────────────────────────────
   Gestaltet wie ein Kassenbeleg: der Betrag, um den es geht, steht groß
   auf einer Linie; Nebenwerte sind Belegzeilen; am Ende steht der ganze
   Beleg mit dem Saldo. Zahlen kommen aus Knöpfen, nicht aus der Tastatur. */

/** Gespeicherte Zahl zum Vorbelegen eines Feldes, mit deutschem Komma. */
function wzIn(v) {
  if (v == null || v === '' || Number(v) === 0) return '';
  return esc(String(v).replace('.', ','));
}

const wzNote = (t) => `<p class="wz-note">${t}</p>`;
const wzSec = (t) => `<div class="wz-sec">${t}</div>`;

/** Auswahl als Liste großer Zeilen: Titel und eine Zeile, was dazugehört. */
function wzOptions(opts, cur, id) {
  return `<div class="wz-opts" id="${id || 'wizPick'}">${opts.map(([v, t, n]) =>
    `<button type="button" class="wz-opt${v === cur ? ' on' : ''}" data-val="${v}">
       <span class="wz-opt-t">${t}</span><span class="wz-opt-n">${n}</span></button>`).join('')}</div>`;
}

/** Knopfreihe mit genau einer Auswahl, z.B. Startzeit oder Stack-Abfrage.
    `opts`: [[Wert, Beschriftung], …]; gelesen wird über segVal(id). */
function segPick(id, opts, cur, cls) {
  return `<div class="wz-seg${cls ? ' ' + cls : ''}" id="${id}">${opts.map(([v, l]) =>
    `<button type="button" data-val="${esc(v)}"${String(v) === String(cur) ? ' class="on"' : ''}>${esc(l)}</button>`).join('')}</div>`;
}
function wireSeg(id, onPick) {
  const box = $('#' + id); if (!box) return;
  box.onclick = (e) => {
    const b = e.target.closest('[data-val]'); if (!b) return;
    $$('button', box).forEach((x) => x.classList.toggle('on', x === b));
    if (onPick) onPick(b.dataset.val);
  };
}
function segVal(id) {
  const on = $('#' + id + ' button.on');
  return on ? on.dataset.val : null;
}

/** Ganze Zahl aus „20.000" oder „20000" — num() hielte den Punkt für ein Komma. */
const intNum = (v) => parseInt(String(v == null ? '' : v).replace(/[^\d]/g, ''), 10) || 0;

/* ── Betragswähler ──────────────────────────────────────────────
   Großer Betrag oben, darunter Vorgaben, ±-Stufen und (für Geld) Chips
   zum Draufpacken. Der Wert steht in einem versteckten Textfeld mit der
   Kennung `id`: so lesen wizNum() und das Wiederherstellen nach einem
   Neuladen ihn wie jedes andere Feld. „Tastatur" klappt genau dieses
   Feld auf, für krumme Beträge.

   o: { unit:'€'|'chips', presets:[[Wert, Unterzeile]], steps:[…],
        chips:[…], sub:(v)=>Text, min }                                 */
function amtFmt(v, unit) {
  return unit === 'chips' ? nf0.format(v) : nfa.format(v) + ' €';
}

function amtPick(id, value, o) {
  o = o || {};
  const v = num(value);
  const preset = (o.presets || []).map(([pv, sub]) =>
    `<button type="button" data-set="${pv}"${pv === v ? ' class="on"' : ''}>
       <b>${esc(amtFmt(pv, o.unit))}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</button>`).join('');
  const step = (o.steps || []).map((d) =>
    `<button type="button" data-add="${d}" class="${d < 0 ? 'm' : 'p'}">${d < 0 ? '−' : '+'}${esc(o.unit === 'chips' ? nf0.format(Math.abs(d)) : nfa.format(Math.abs(d)))}</button>`).join('');
  const chips = (o.chips || []).map((d, i) =>
    `<button type="button" class="pchip pchip-${i}" data-add="${d}"><span>${esc(nfa.format(d))}</span></button>`).join('');
  // Abschnittsnamen wie im Entwurf; o.labels === false lässt sie weg,
  // wenn die Seite den Betrag schon selbst überschreibt (Preisgeld).
  const lb = (t) => (o.labels === false || !t ? '' : wzSec(t));
  // o.pad: Ziffernblock gleich offen (Cash-out, Ergebnis, Stack). Sonst
  // stehen Stufen und Chips da und der Ziffernblock klappt auf Wunsch auf.
  const more = (step || o.steps2 || chips) && !o.pad;
  return `<div class="amt${o.pad ? ' padded' : ''}" id="${id}_amt" data-unit="${o.unit || 'eur'}" data-min="${o.min == null ? 0 : o.min}">
      ${o.label ? `<div class="amt-l">${esc(o.label)}</div>` : ''}
      <div class="amt-v num" id="${id}_show">${esc(amtFmt(v, o.unit))}</div>
      <div class="amt-subw"><span class="amt-sub" id="${id}_sub"></span></div>
      ${preset ? `<div class="amt-pre">${preset}</div>` : ''}
      ${more ? `<div class="amt-more" id="${id}_more">
        ${step ? `${lb(o.stepLabel || 'Feinjustieren')}<div class="amt-step">${step}</div>` : ''}
        ${o.steps2 ? `<div class="amt-step">${o.steps2.map((d) =>
          `<button type="button" data-add="${d}" class="${d < 0 ? 'm' : 'p'}">${d < 0 ? '−' : '+'}${esc(nfa.format(Math.abs(d)))}</button>`).join('')}</div>` : ''}
        ${chips ? `${lb('Oder Chips antippen')}<div class="amt-chips">${chips}</div>` : ''}
      </div>` : ''}
      ${padHTML(id, o)}
      <input id="${id}" class="amt-in hidden" type="text" value="${esc(commaNum(v))}" aria-hidden="true" tabindex="-1">
      ${o.pad ? '' : `<button type="button" class="amt-kbd" data-kbd>${PAD_ICON}Krummer Betrag? Ziffernblock</button>`}
    </div>`;
}

/* ── Ziffernblock ───────────────────────────────────────────────
   Gehört zur App statt zur Systemtastatur: verdeckt nichts, hat immer
   ein Komma und braucht kein Minus (das Vorzeichen kommt aus einem
   eigenen Schalter). Der erste Tipp nach einer Vorgabe ersetzt den
   Betrag, danach wird angehängt. */
const PAD_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8M8 11h.01M12 11h.01M16 11h.01M8 15h.01M12 15h.01M16 15h.01"/></svg>';
const padFresh = {};
function padHTML(id, o) {
  const k = (c, cls, lbl) => `<button type="button" data-key="${c}"${cls ? ` class="${cls}"` : ''}${lbl ? ` aria-label="${lbl}"` : ''}>${
    c === 'del' ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 5H9l-7 7 7 7h12z"/><path d="M17 9l-6 6M11 9l6 6"/></svg>' : c}</button>`;
  const comma = o.unit === 'chips' ? '<span></span>' : k(',', 'fn', 'Komma');
  return `<div class="amt-pad num${o.pad ? '' : ' hidden'}" id="${id}_pad">
      ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => k(n)).join('')}${comma}${k(0)}${k('del', 'fn', 'Löschen')}
    </div>`;
}
/** Klappt den Ziffernblock auf; Stufen und Chips weichen ihm. */
function amtShowPad(id) {
  const pad = $('#' + id + '_pad'); if (!pad) return;
  pad.classList.remove('hidden');
  const more = $('#' + id + '_more'); if (more) more.classList.add('hidden');
  const box = $('#' + id + '_amt'); if (box) box.classList.add('padded');
  $$('[data-kbd]').forEach((b) => b.classList.add('hidden'));
  padFresh[id] = true;
}
function padKey(id, key) {
  const inp = $('#' + id); if (!inp) return;
  const chips = ($('#' + id + '_amt') || {}).dataset?.unit === 'chips';
  let t = padFresh[id] !== false ? '' : String(inp.value || '');
  padFresh[id] = false;
  if (key === 'del') t = t.slice(0, -1);
  else if (key === ',') { if (!chips && !t.includes(',')) t = (t || '0') + ','; }
  else {
    const [a, b] = t.split(',');
    if (b != null ? b.length < 2 : (a || '').length < (chips ? 9 : 7)) t = (t === '0' ? '' : t) + key;
  }
  inp.value = t;
  amtRefresh(id);
}

/** Hängt die Knöpfe an. `sub(v)` liefert die Zeile unter dem Betrag,
    `onChange(v)` läuft nach jeder Änderung. */
const amtHooks = {};
function wireAmt(id, sub, onChange) {
  const box = $('#' + id + '_amt'), inp = $('#' + id);
  if (!box || !inp) return;
  amtHooks[id] = { sub, onChange };
  box.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-kbd')) { amtShowPad(id); return; }
    if (b.dataset.key != null) { padKey(id, b.dataset.key); return; }
    let v = amtValue(id);
    if (b.dataset.set != null) v = num(b.dataset.set);
    else if (b.dataset.add != null) v = v + num(b.dataset.add);
    else return;
    padFresh[id] = true;
    amtSet(id, v);
  };
  padFresh[id] = true;
  amtRefresh(id);
}
function amtValue(id) {
  const inp = $('#' + id); if (!inp) return 0;
  const box = $('#' + id + '_amt');
  return box && box.dataset.unit === 'chips' ? intNum(inp.value) : num(inp.value);
}
function amtSet(id, v) {
  const box = $('#' + id + '_amt'), inp = $('#' + id); if (!inp) return;
  const min = box ? num(box.dataset.min) : 0;
  v = Math.max(min, Math.round(v * 100) / 100);
  inp.value = box && box.dataset.unit === 'chips' ? String(Math.round(v)) : commaNum(v);
  amtRefresh(id);
}
/** Anzeige, Unterzeile und markierte Vorgabe zum aktuellen Wert. */
function amtRefresh(id) {
  const box = $('#' + id + '_amt'); if (!box) return;
  const v = amtValue(id);
  const unit = box.dataset.unit === 'chips' ? 'chips' : 'eur';
  // Beim Tippen steht da, was getippt wurde („73," statt „73 €"), sonst
  // sähe man das Komma erst nach der nächsten Ziffer.
  const raw = padFresh[id] === false && unit === 'eur' ? String($('#' + id).value || '0') : '';
  $('#' + id + '_show').textContent = (box.dataset.neg === '1' && v ? '−' : '') + (raw ? raw + ' €' : amtFmt(v, unit));
  $$('[data-set]', box).forEach((b) => b.classList.toggle('on', num(b.dataset.set) === v));
  const h = amtHooks[id] || {};
  const sub = $('#' + id + '_sub');
  if (sub) { const t = h.sub ? h.sub(v) : ''; sub.textContent = t || ''; sub.classList.toggle('hidden', !t); }
  if (h.onChange) h.onChange(v);
}
/** Nach dem Wiederherstellen stehen nur die Rohwerte in den Feldern. */
function amtRefreshAll() { $$('.amt').forEach((b) => amtRefresh(b.id.replace(/_amt$/, ''))); }

/** Stufen passend zur Größenordnung: bei 20 € in Euro, bei 1.000 € in Fünfzigern. */
function amtSteps(scale) {
  if (scale <= 60) return [-5, -1, 1, 5];
  if (scale <= 600) return [-50, -10, 10, 50];
  return [-500, -100, 100, 500];
}
function amtChips(scale) {
  if (scale <= 60) return [1, 5, 10, 25];
  if (scale <= 600) return [5, 25, 100, 500];
  return [25, 100, 500, 1000];
}

/** Zähler für ganze Zahlen (Platz, Feldgröße, Spieler): − Wert + und Vorgaben. */
function countPick(id, value, o) {
  o = o || {};
  const v = intNum(value);
  if (o.seg && o.chips) {
    // Entwurf: eine Reihe gängiger Werte, „+" klappt den Zähler für alles
    // andere auf. Steht schon ein anderer Wert drin, ist er offen.
    const free = !!v && !o.chips.includes(v);
    const lab = (c) => esc(o.labels && o.labels[c] ? o.labels[c] : String(c));
    return `<div class="cnt-seg${o.flow ? ' flow' : ''}" id="${id}_chips">${o.chips.map((c) =>
        `<button type="button" data-set="${c}"${c === v ? ' class="on"' : ''}>${lab(c)}</button>`).join('')}
        <button type="button" data-more aria-label="Anderer Wert"${free ? ' class="on"' : ''}>${o.flow ? '+ Andere' : '+'}</button></div>
      <div class="cnt${free ? '' : ' hidden'}" id="${id}_cnt" data-min="${o.min || 0}" data-max="${o.max || 9999}" data-step="${o.step || 1}">
        <button type="button" data-add="-1" aria-label="weniger">−</button>
        <div class="cnt-v"><span id="${id}_show">${v ? esc(o.fmt ? o.fmt(v) : v) : '–'}</span>
          ${o.unit ? `<small>${esc(o.unit)}</small>` : ''}</div>
        <button type="button" data-add="1" aria-label="mehr">+</button>
        <input id="${id}" class="hidden" type="text" value="${v || ''}">
      </div>`;
  }
  return `<div class="cnt" id="${id}_cnt" data-min="${o.min || 0}" data-max="${o.max || 9999}" data-step="${o.step || 1}">
      <button type="button" data-add="-1" aria-label="weniger">−</button>
      <div class="cnt-v"><span id="${id}_show">${v ? esc(o.fmt ? o.fmt(v) : v) : '–'}</span>
        ${o.unit ? `<small>${esc(o.unit)}</small>` : ''}</div>
      <button type="button" data-add="1" aria-label="mehr">+</button>
      <input id="${id}" class="hidden" type="text" value="${v || ''}">
    </div>
    ${o.chips ? `<div class="cnt-chips" id="${id}_chips">${o.chips.map((c) =>
      `<button type="button" data-set="${c}"${c === v ? ' class="on"' : ''}>${c}</button>`).join('')}</div>` : ''}`;
}
function wireCount(id, fmt, onChange) {
  const box = $('#' + id + '_cnt'), inp = $('#' + id), chips = $('#' + id + '_chips');
  if (!box || !inp) return;
  const set = (v) => {
    v = Math.min(num(box.dataset.max), Math.max(num(box.dataset.min), v));
    inp.value = v ? String(v) : '';
    $('#' + id + '_show').textContent = v ? (fmt ? fmt(v) : String(v)) : '–';
    if (chips) {
      let hit = false;
      $$('[data-set]', chips).forEach((b) => { const on = intNum(b.dataset.set) === v; b.classList.toggle('on', on); hit = hit || on; });
      const more = $('[data-more]', chips);
      if (more) more.classList.toggle('on', !hit && !box.classList.contains('hidden'));
    }
    if (onChange) onChange(v);
  };
  box.onclick = (e) => {
    const b = e.target.closest('[data-add]'); if (!b) return;
    set(intNum(inp.value) + Number(b.dataset.add) * (intNum(box.dataset.step) || 1));
  };
  if (chips) chips.onclick = (e) => {
    if (e.target.closest('[data-more]')) { box.classList.remove('hidden'); set(intNum(inp.value) || num(box.dataset.min)); return; }
    const b = e.target.closest('[data-set]'); if (!b) return;
    set(intNum(b.dataset.set));
  };
  return set;
}

/** Was je Art abgefragt wird, damit die Wahl nicht blind geschieht. */
const WIZ_TYPE_NOTE = {
  cash: 'Blinds, Buy-in und Cash-out',
  mtt: 'Buy-in, Platzierung und Preisgeld',
  casino: 'Spiel und Ergebnis',
};

/* ── Vorlagen ───────────────────────────────────────────────────
   Eine Vorlage ist eine fertig ausgefüllte Session ohne Ergebnis: Ort,
   Blinds, Buy-in, Tisch, Takt der Stack-Abfrage. Sie entsteht auf
   „Bereit?" mit einem Schalter und startet später mit einem Tipp. */
const TPL_FIELDS = ['stakes', 'bb', 'location', 'players', 'buyin', 'fee', 'startStack',
  'game', 'playerIds', 'seatMap', 'fieldSize'];

function tplName(type, d) {
  if (type === 'cash') return [d.location, d.stakes].filter(Boolean).join(' ') || 'Cash Game';
  if (type === 'mtt') return [d.location || 'Turnier', money(num(d.buyin) + num(d.fee))].join(', ');
  return [d.location, d.game].filter(Boolean).join(', ') || 'Casino';
}

/** Kurzbeschreibung unter dem Namen der Vorlage. */
function tplMeta(t) {
  const d = t.data, out = [];
  if (t.type === 'cash') { if (d.buyin) out.push(money(num(d.buyin))); if (d.players) out.push(d.players + ' Spieler'); }
  if (t.type === 'mtt') { out.push(money(num(d.buyin)) + ' + ' + money(num(d.fee))); if (d.startStack) out.push(nf0.format(d.startStack) + ' Chips'); }
  if (t.type === 'casino') out.push('Ergebnis eintragen');
  if (t.type !== 'casino' && t.stackEvery) out.push('Stack alle ' + t.stackEvery + ' Min');
  return out;
}

/** Legt eine Vorlage an oder frischt die gleiche auf (gleiche Art, Ort,
    Blinds und Buy-in): so wächst die Liste nicht bei jeder Session. */
function saveTemplate(type, d, stackEvery) {
  const data = {};
  TPL_FIELDS.forEach((k) => { if (d[k] != null && d[k] !== '') data[k] = d[k]; });
  const same = db.templates.find((t) => t.type === type && (t.data.location || '') === (data.location || '')
    && (t.data.stakes || '') === (data.stakes || '') && num(t.data.buyin) === num(data.buyin)
    && num(t.data.fee) === num(data.fee) && (t.data.game || '') === (data.game || ''));
  if (same) {
    Object.assign(same.data, data);
    same.stackEvery = stackEvery;
    same.used = Date.now();
    return same;
  }
  const t = { id: uid(), name: tplName(type, data), type, data, stackEvery, used: Date.now() };
  db.templates.push(t);
  return t;
}

const tplsSorted = () => [...db.templates].sort((a, b) => (b.used || 0) - (a.used || 0));

/** Ein Tipp auf eine Vorlage: Cash und Turnier starten sofort live,
    Casino springt direkt zum Ergebnis. */
function startTemplate(id) {
  const t = db.templates.find((x) => x.id === id); if (!t) return;
  t.used = Date.now();
  const data = JSON.parse(JSON.stringify(t.data));
  if (t.type === 'casino') {
    wiz = { mode: 'new', type: 'casino', data, live: false, picked: true, idx: 0, ret: false,
      tpl: t.id, startAgo: 0, stackEvery: 0, saveTpl: false };
    wiz.data.date = new Date().toISOString();
    wiz.idx = wizSteps().indexOf('result');
    save(); openWizPage();
    return;
  }
  startLive(t.type, Object.assign({ id: uid() }, data), { ago: 0, every: t.stackEvery || 0, tpl: t.name });
}

function openTemplates(back) {
  back = back || openWizPage;          // aus dem Assistenten oder den Einstellungen
  const list = tplsSorted();
  openSheet('Vorlagen', `<div class="wz">
      <div class="wz-q" role="heading" aria-level="2">Vorlagen verwalten</div>
      ${list.length ? `<div class="tpl-list">${list.map((t) => `
        <div class="tpl-row tpl-edit">
          <div class="tpl-tx"><b>${esc(t.name)}</b><small>${esc(TYPES[t.type].label)} · ${esc(tplMeta(t).join(' · '))}</small></div>
          <button type="button" class="btn btn-sm" data-ren="${t.id}">Umbenennen</button>
          <button type="button" class="btn btn-sm btn-danger" data-del="${t.id}">Löschen</button>
        </div>`).join('')}</div>`
        : wzNote('Noch keine Vorlagen. Auf „Bereit?“ legst Du mit dem Schalter „Als Vorlage speichern“ eine an.')}
    </div>`, null);
  setSheetBack(() => back());
  $('#sheetCancel').onclick = () => back();
  $('#sheetBody').onclick = (e) => {
    const r = e.target.closest('[data-ren]'), d = e.target.closest('[data-del]');
    if (r) {
      const t = db.templates.find((x) => x.id === r.dataset.ren); if (!t) return;
      askText('Vorlage umbenennen', 'Name', { value: t.name, okLabel: 'Übernehmen' }, (v) => {
        if (v.trim()) t.name = v.trim();
        save(); openTemplates(back);
      }, () => openTemplates(back));
    }
    if (d) {
      const t = db.templates.find((x) => x.id === d.dataset.del); if (!t) return;
      askSheet('Vorlage löschen', `„${t.name}“ wird entfernt. Deine Sessions bleiben.`, 'Löschen', () => {
        db.templates = db.templates.filter((x) => x.id !== t.id);
        save(); openTemplates(back); toast('Vorlage gelöscht');
      }, () => openTemplates(back), true);
    }
  };
}

/* ── Tisch ──────────────────────────────────────────────────────
   Die Plätze stehen rund um einen ovalen Tisch, Du sitzt unten. Ein
   Platz bekommt einen bekannten Gegner oder nur einen Typ („Fisch“), ohne
   dass dafür ein Gegner angelegt wird. seatMap: {Platznummer: {pid} |
   {style}}; playerIds entsteht daraus. */
let tableSel = null;
/* Auswahl für einen neuen Gegner am gewählten Sitz. Lebt außerhalb des
   HTML, weil der Tisch bei jedem Tipp auf einen Sitz neu gezeichnet wird. */
let tableNew = { style: '', looks: [] };

function seatPos(i, n) {
  // Platz 0 (Du) unten in der Mitte, die anderen im Uhrzeigersinn.
  const a = Math.PI / 2 + (i / n) * Math.PI * 2;
  return { x: 50 + Math.cos(a) * 41, y: 50 + Math.sin(a) * 44 };
}

/** Gegner nach „zuletzt gesehen", die nicht schon am Tisch sitzen. */
function recentPlayers(exclude) {
  const last = {};
  db.sessions.forEach((s) => (s.playerIds || []).forEach((pid) => {
    if (!last[pid] || s.date > last[pid]) last[pid] = s.date;
  }));
  return db.players.filter((p) => !exclude.includes(p.id))
    .sort((a, b) => (last[b.id] || b.createdAt || '').localeCompare(last[a.id] || a.createdAt || ''));
}

function tableHTML() {
  const n = Math.min(10, Math.max(2, intNum(wiz.data.players) || 6));
  const map = wiz.data.seatMap || {};
  const seats = [];
  for (let i = 0; i < n; i++) {
    const p = seatPos(i, n), s = map[i];
    let inner, name, cl = 'seat';
    // Im Kreis steht der Typ als Wort statt eines Emojis; ohne Typ die
    // Anfangsbuchstaben. Darunter der Name, bei Fremden ihr Aussehen.
    if (i === 0) { inner = 'Du'; name = ''; cl += ' me'; }
    else if (s && s.pid && playerById(s.pid)) { const pl = playerById(s.pid); inner = seatAv(pl); name = seatName(pl); }
    else if (s && s.style && P_STYLES[s.style]) { inner = styleShort(s.style); name = 'Sitz ' + (i + 1); cl += ' typ'; }
    else { inner = '+'; name = 'Sitz ' + (i + 1); cl += ' empty'; }
    if (tableSel === i) cl += ' sel';
    seats.push(`<button type="button" class="${cl}" data-seat="${i}" style="left:${p.x}%;top:${p.y}%">
      <span class="seat-av${inner.length > 2 ? ' tx' : ''}">${esc(inner)}</span>${name ? `<span class="seat-nm">${esc(name)}</span>` : ''}</button>`);
  }
  const taken = Object.values(map).map((s) => s && s.pid).filter(Boolean);
  let picker = '';
  if (tableSel != null && tableSel > 0) {
    const cur = map[tableSel], nr = tableSel + 1;
    const known = recentPlayers(taken).slice(0, 12);
    picker = `<div class="tpick r4-tpick">
      <div class="tpick-h">Sitz ${nr}${cur ? ' ändern' : ' besetzen'}</div>
      ${known.length ? `<div class="r4-lbl">Bekannt</div>
      <div class="chippick flow">${known.map((p) => `<button type="button" data-pid="${p.id}">${esc(seatName(p))}${
        p.style && p.style !== 'unknown' && !seatName(p).includes(styleLabel(p.style)) ? ` <small>${esc(styleLabel(p.style))}</small>` : ''}</button>`).join('')}</div>` : ''}
      ${newOppFieldsHTML('tb', tableNew.style, tableNew.looks)}
      <button type="button" class="btn btn-block btn-primary r4-set" data-newset>Sitz ${nr} setzen</button>
      <button type="button" class="r4-sub" data-newp>Namen tippen</button>
      ${cur ? `<button type="button" class="btn btn-block btn-danger" data-clear>Sitz ${nr} leeren</button>` : ''}
    </div>`;
  }
  return `<div class="ptable"><div class="felt"><span><b>${esc(wiz.data.stakes || TYPES[wiz.type].label)}</b>${esc(wiz.data.location || '')}<br>${n} Plätze</span></div>${seats.join('')}</div>
    ${picker || wzNote('Sitz antippen, dann einen Gegner wählen. Fremde bekommen Typ und Aussehen statt eines Namens. Der Schritt ist freiwillig.')}`;
}

/** Text im runden Platz: Typ, sonst Anfangsbuchstaben. */
function seatAv(p) {
  if (p.style && p.style !== 'unknown' && P_STYLES[p.style]) return styleShort(p.style);
  return seatName(p).split(/[\s,]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
}

function wireTable() {
  const body = $('#wzTable'); if (!body) return;
  const redraw = () => { body.innerHTML = tableHTML(); };
  const put = (val) => {
    wiz.data.seatMap = Object.assign({}, wiz.data.seatMap || {});
    if (val) wiz.data.seatMap[tableSel] = val; else delete wiz.data.seatMap[tableSel];
    wiz.data.playerIds = Object.values(wiz.data.seatMap).map((s) => s.pid).filter(Boolean);
    // Nach dem Besetzen gleich zum nächsten freien Platz
    const n = Math.min(10, Math.max(2, intNum(wiz.data.players) || 6));
    let next = null;
    for (let k = 1; k < n; k++) { const j = ((tableSel - 1 + k) % (n - 1)) + 1; if (!wiz.data.seatMap[j]) { next = j; break; } }
    tableSel = val ? next : tableSel;
    tableNew = { style: '', looks: [] };
    redraw();
  };
  // Typ und Aussehen nur merken, nicht neu zeichnen: sonst springt die
  // Ansicht bei jedem Tipp.
  const sync = () => { tableNew = readNewOpp('tb'); if (tableNew.style === 'unknown') tableNew.style = ''; };
  body.onclick = (e) => {
    const st = e.target.closest('[data-seat]');
    if (st) {
      const i = Number(st.dataset.seat);
      tableSel = i === 0 || tableSel === i ? null : i;
      tableNew = { style: '', looks: [] };
      redraw(); return;
    }
    const p = e.target.closest('[data-pid]'); if (p) { put({ pid: p.dataset.pid }); return; }
    if (toggleNewOpp(e, 'tb')) { sync(); return; }
    if (e.target.closest('[data-clear]')) { put(null); return; }
    if (e.target.closest('[data-newset]')) {
      // Mit Aussehen wird ein echter Gegner angelegt, der beim nächsten Mal
      // unter „Bekannt“ steht. Nur ein Typ ohne Aussehen bleibt wie bisher
      // ein namenloser Platz: „Sitz 4 (Fisch)“ wäre nächste Woche niemand.
      sync();
      if (tableNew.looks.length) {
        const pl = createAnonPlayer(tableSel + 1, tableNew.style, tableNew.looks);
        put({ pid: pl.id });
      } else if (tableNew.style) put({ style: tableNew.style });
      else toast('Typ oder Merkmal antippen');
      return;
    }
    if (e.target.closest('[data-newp]')) {
      sync();
      const seat = tableSel, o = Object.assign({}, tableNew);
      const back = () => openWizPage();
      askText('Neuer Gegner', 'Name', { placeholder: 'Name', okLabel: 'Hinzufügen' }, (v) => {
        if (String(v || '').trim()) {
          const pl = createAnonPlayer(seat + 1, o.style, o.looks, v);
          tableSel = seat; put({ pid: pl.id });
        }
        back();
      }, back);
    }
  };
}

/* ── Wann ────────────────────────────────────────────────────────
   Ein Kalender der letzten drei Wochen statt des Datumsfelds von Android,
   Beginn und Dauer als Chips. Punkte markieren Tage mit Sessions. */
const hm =(d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/** Ohne Angabe: abends ab 20 Uhr, vor 22 Uhr eher gestern als heute. */
function defaultPastStart() {
  const d = new Date();
  if (d.getHours() < 22) d.setDate(d.getDate() - 1);
  d.setHours(20, 0, 0, 0);
  return d;
}

function calGrid(off, sel) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const first = new Date(today);
  first.setDate(first.getDate() - ((first.getDay() + 6) % 7) - 14 - off * 21);
  const played = new Set(db.sessions.map((s) => dayKey(new Date(s.date))));
  const cells = [];
  for (let i = 0; i < 21; i++) {
    const d = new Date(first); d.setDate(first.getDate() + i);
    const k = dayKey(d);
    const cl = [played.has(k) ? 'has' : '', k === sel ? 'on' : '', d.getTime() === today.getTime() ? 'today' : ''].filter(Boolean).join(' ');
    cells.push(d > today
      ? `<button type="button" class="fut" disabled>${d.getDate()}</button>`
      : `<button type="button" data-val="${k}"${cl ? ` class="${cl}"` : ''} aria-label="${esc(fmtDate(d.toISOString()))}">${d.getDate()}</button>`);
  }
  const last = new Date(first); last.setDate(first.getDate() + 20);
  const mo = (d, m) => d.toLocaleDateString('de-DE', { month: m });
  const label = mo(first, 'long') === mo(last, 'long') ? `${mo(last, 'long')} ${last.getFullYear()}`
    : `${mo(first, 'short')} bis ${mo(last, 'short')} ${last.getFullYear()}`;
  return { cells: cells.join(''), label };
}

function whenHTML() {
  const d = wiz.data.date ? new Date(wiz.data.date) : defaultPastStart();
  const sel = dayKey(d);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  // Liegt der Tag weiter zurück, gleich die passenden drei Wochen zeigen.
  const back = Math.floor((today - new Date(sel + 'T00:00')) / 864e5);
  wiz.calOff = back > 20 ? Math.floor((back + ((today.getDay() + 6) % 7) - 14) / 21) : 0;
  const g = calGrid(wiz.calOff, sel);
  const t = hm(d);
  const times = [];
  for (let h = 12; h < 24; h++) times.push(`${String(h).padStart(2, '0')}:00`, `${String(h).padStart(2, '0')}:30`);
  if (!times.includes(t)) times.push(t);
  times.sort();
  const dm = intNum(wiz.data.durationMin) || 240;
  // Dauer in Minuten. Vorgaben ab 15 Min, „+ Andere" öffnet Zähler (15er-Schritte)
  // und zwei Felder für die exakte Dauer, z.B. 0 Std 20 Min an der Roulette.
  const DUR_CHIPS = [15, 30, 60, 120, 180, 240];
  const durs = { 15: '15 Min', 30: '30 Min', 60: '1 Std', 120: '2 Std', 180: '3 Std', 240: '4 Std' };
  const durFree = !DUR_CHIPS.includes(dm);
  return `<div class="cal-nav"><span class="lbl" id="f_calLbl">${esc(g.label)}</span>
      <button type="button" class="foot-link" data-cal="1">Früher</button>
      <button type="button" class="foot-link" data-cal="-1"${wiz.calOff ? '' : ' disabled'}>Später</button></div>
    <div class="cal num"><span>Mo</span><span>Di</span><span>Mi</span><span>Do</span><span>Fr</span><span>Sa</span><span>So</span></div>
    <div class="cal cal-d num" id="f_day">${g.cells}</div>
    ${wzSec('Beginn')}
    ${segPick('f_start', times.map((x) => [x, x]), t, 'scroll num')}
    ${wzSec('Dauer')}
    ${countPick('f_dur', dm, { min: 1, max: 1440, step: 15, fmt: fmtDur,
      seg: true, flow: true, chips: DUR_CHIPS, labels: durs })}
    <div class="dur-exact${durFree ? '' : ' hidden'}" id="f_durExact">
      <span class="lbl">Exakt</span>
      <input id="f_durH" type="text" inputmode="numeric" autocomplete="off" aria-label="Stunden" value="${Math.floor(dm / 60)}"><span>Std</span>
      <input id="f_durM" type="text" inputmode="numeric" autocomplete="off" aria-label="Minuten" value="${dm % 60}"><span>Min</span>
    </div>
    <div class="when-sum"><b class="num" id="f_whenSum"></b></div>`;
}
function whenText() {
  const day = segVal('f_day'), t = segVal('f_start') || '20:00';
  const dur = intNum($('#f_dur') && $('#f_dur').value) || 240;
  if (!day) return 'Tag wählen';
  const a = new Date(day + 'T' + t), b = new Date(a.getTime() + dur * 60000);
  return `${WD_SHORT[a.getDay()]} ${a.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })}, ${hm(a)} bis ${hm(b)}`;
}
function wireWhen() {
  const upd = () => { const el = $('#f_whenSum'); if (el) el.textContent = whenText(); };
  wireSeg('f_day', upd);
  wireSeg('f_start', upd);
  // Zähler und Exakt-Felder halten sich gegenseitig aktuell. Beim Tippen in
  // ein Feld wird dieses nicht überschrieben, sonst springt der Cursor.
  let typing = false;
  const hIn = $('#f_durH'), mIn = $('#f_durM'), exact = $('#f_durExact');
  const setDur = wireCount('f_dur', fmtDur, (v) => {
    if (!typing && hIn) { hIn.value = Math.floor(v / 60); mIn.value = v % 60; }
    upd();
  });
  const chipsBox = $('#f_dur_chips');
  if (chipsBox && exact) chipsBox.addEventListener('click', (e) => {
    if (e.target.closest('[data-more]')) exact.classList.remove('hidden');
  });
  const fromExact = () => {
    const m = intNum(hIn.value) * 60 + intNum(mIn.value);
    if (!m) return;
    typing = true; setDur(m); typing = false;
  };
  if (hIn) { hIn.oninput = fromExact; mIn.oninput = fromExact; }
  const nav = $('.cal-nav');
  nav.onclick = (e) => {
    const b = e.target.closest('[data-cal]'); if (!b || b.disabled) return;
    wiz.calOff = Math.max(0, (wiz.calOff || 0) + Number(b.dataset.cal));
    const g = calGrid(wiz.calOff, segVal('f_day'));
    $('#f_day').innerHTML = g.cells;
    $('#f_calLbl').textContent = g.label;
    $('[data-cal="-1"]', nav).disabled = !wiz.calOff;
  };
  // Gewählte Uhrzeit in die Mitte der Leiste holen
  const box = $('#f_start'), on = box && $('button.on', box);
  if (on) box.scrollLeft = on.offsetLeft - box.clientWidth / 2 + on.offsetWidth / 2;
  upd();
}
function readWhen() {
  const day = segVal('f_day'), t = segVal('f_start') || '20:00';
  wiz.data.durationMin = intNum($('#f_dur').value) || 240;
  const d = day ? new Date(day + 'T' + t) : defaultPastStart();
  wiz.data.date = d.toISOString();
}

/** Buy-in-Paare fürs Turnier: die gängigen plus die schon gespielten. */
function mttPairs() {
  const seen = db.sessions.filter((s) => s.type === 'mtt' && num(s.buyin))
    .map((s) => [num(s.buyin), num(s.fee)]);
  const all = [[10, 2], [20, 5], [30, 5], [50, 5], ...seen];
  const key = (p) => p[0] + '+' + p[1];
  return [...new Map(all.map((p) => [key(p), p])).values()].sort((a, b) => a[0] + a[1] - b[0] - b[1]).slice(0, 8);
}

/** Häufigster Wert eines Felds in den letzten Sessions einer Art, damit
    vorausgewählt ist, was Du meistens spielst. */
function topValue(type, key) {
  const cnt = new Map();
  db.sessions.filter((s) => s.type === type && s[key]).slice(-30)
    .forEach((s) => cnt.set(s[key], (cnt.get(s[key]) || 0) + 1));
  let best = '', n = 0;
  cnt.forEach((v, k) => { if (v > n) { best = k; n = v; } });
  return best;
}

/** Blinds zur Auswahl: was Du schon gespielt hast, aufgefüllt mit den
    gängigen in der Nähe. Die ganze Liste wäre eine Seite voller Kacheln. */
function stakeChoices(cur) {
  const used = [...new Set([...db.sessions.filter((s) => s.type === 'cash').map((s) => s.stakes),
    ...db.stakesList, db.defaults.stakes, cur].filter(Boolean))];
  const ref = bbFromStakes(cur || used[0] || '0,10/0,25') || 0.25;
  const near = [...STAKES_PRESETS].filter((x) => !used.includes(x))
    .sort((a, b) => Math.abs(Math.log(bbFromStakes(a) / ref)) - Math.abs(Math.log(bbFromStakes(b) / ref)));
  return [...used, ...near].slice(0, Math.max(5, used.length)).sort((a, b) => bbFromStakes(a) - bbFromStakes(b));
}

/** Vorgaben fürs Cash-Buy-in: Standard aus den Einstellungen und Big Blinds. */
function buyinPresets(bb) {
  const def = num(db.defaults.buyin) || 20;
  const list = bb ? [50 * bb, 100 * bb, 150 * bb, 200 * bb] : [def / 2, def, def * 2, def * 5];
  return [...new Set(list.map((v) => Math.round(v * 100) / 100))].filter((v) => v > 0)
    .sort((a, b) => a - b).slice(0, 4)
    .map((v) => [v, bb ? nf0.format(v / bb) + ' BB' : '']);
}

/** Farbzeichen je Art, wie im Entwurf vor Titel und Vorlagen. */
const TYPE_MARK = { cash: '♠', mtt: '♣', casino: '♦' };

/** Eine Vorlage als Karte: Zeichen, Name, Ort, Eckdaten, runder Start-Knopf. */
function tplCard(t, i) {
  const d = t.data;
  const sub = t.type === 'cash' ? [d.location, d.stakes]
    : t.type === 'mtt' ? [d.location, 'Turnier'] : [d.game, 'nachtragen'];
  return `<button type="button" class="tpl-row${i === 0 ? ' first' : ''}" data-tpl="${t.id}">
      <span class="tpl-ic t-${t.type}" aria-hidden="true">${TYPE_MARK[t.type]}</span>
      <span class="tpl-tx"><b>${esc(t.name)}</b><small>${esc(sub.filter(Boolean).join(' · ') || TYPES[t.type].label)}</small>
        <span class="tpl-meta">${tplMeta(t).map((m) => `<i>${esc(m)}</i>`).join('')}</span></span>
      <span class="tpl-go" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg></span></button>`;
}

/** Frühere Session zum Übernehmen: Tag groß, darunter Wochentag. */
function pastRow(s) {
  const d = new Date(s.date);
  const sub = s.type === 'cash' ? [s.location, s.stakes, s.buyin ? money(num(s.buyin)) : '']
    : s.type === 'mtt' ? [s.location, money(num(s.buyin)) + ' + ' + money(num(s.fee))] : [s.location, s.game];
  return `<button type="button" class="past-row" data-copy="${s.id}">
      <span class="past-d num"><b>${d.getDate()}</b><small>${WD_SHORT[d.getDay()]}</small></span>
      <span class="past-tx"><b>${esc(TYPES[s.type].label)}</b><small>${esc(sub.filter(Boolean).join(', '))}</small></span>
      <span class="past-go">Übernehmen</span></button>`;
}

/** Wie oft ein Wert in den Sessions einer Art vorkommt (für „12×"). */
function useCounts(type, key) {
  const c = {};
  db.sessions.forEach((s) => { if (s.type === type && s[key]) c[s[key]] = (c[s[key]] || 0) + 1; });
  return c;
}

const WIZ_PAGES = {
  start: {
    head: () => (wiz.pastPick ? 'Nachtragen' : 'Neue Session'),
    choice: true,
    html: () => {
      const tpls = tplsSorted();
      const past = !!wiz.pastPick;
      // Live: Cash und Turnier mit Uhr, Casino wird immer nachgetragen.
      const tiles = past ? TYPE_KEYS.map((k) => [k + ':past', k])
        : [['cash:live', 'cash'], ['mtt:live', 'mtt'], ['casino:past', 'casino']];
      const prev = past ? pastChoices() : [];
      return `${tpls.length && !past ? `${wzSec('Vorlagen, ein Tipp startet die Uhr')}
        <div class="tpl-list" id="wzTpl">${tpls.slice(0, 6).map(tplCard).join('')}</div>
        <button type="button" class="wz-dash" id="wzTplManage">Vorlagen verwalten</button>` : ''}
        ${prev.length ? `${wzSec('Wie eine frühere Session')}
          <div class="past-list" id="wzPast">${prev.map(pastRow).join('')}</div>` : ''}
        ${wzSec(past ? (prev.length ? 'Oder neu' : 'Was hast Du gespielt?') : tpls.length ? 'Ohne Vorlage' : 'Was spielst Du?')}
        <div class="typepick" id="wzType">${tiles.map(([v, k]) =>
          `<button type="button" data-val="${v}"><span class="tp-em t-${k}" aria-hidden="true">${TYPE_MARK[k]}</span>${esc(TYPES[k].label)}</button>`).join('')}</div>
        <button type="button" class="wz-ghost" id="wzPastToggle">${past ? 'Doch live starten' : 'Vergangene Session nachtragen'}</button>`;
    },
    wire: () => {
      const tp = $('#wzTpl');
      if (tp) tp.onclick = (e) => { const b = e.target.closest('[data-tpl]'); if (b) startTemplate(b.dataset.tpl); };
      const mg = $('#wzTplManage'); if (mg) mg.onclick = () => openTemplates();
      $('#wzPastToggle').onclick = () => { wiz.pastPick = !wiz.pastPick; openWizPage(); };
      const pl = $('#wzPast');
      if (pl) pl.onclick = (e) => { const b = e.target.closest('[data-copy]'); if (b) copyPast(b.dataset.copy); };
      $('#wzType').onclick = (e) => {
        const b = e.target.closest('[data-val]'); if (!b) return;
        const [t, m] = b.dataset.val.split(':');
        // Die Felder unterscheiden sich je Art: beim Umschalten von vorn.
        if (t !== wiz.type || wiz.skip) { wiz.data = {}; wizPhoto = null; }
        wiz.skip = null;
        wiz.type = t; wiz.live = m === 'live'; wiz.picked = true;
        // Vorlagen entstehen vor allem aus Live-Sessions; beim Nachtragen
        // bleibt der Schalter aus, bis Du ihn selbst umlegst.
        wiz.saveTpl = wiz.live;
        wiz.ret = false; wiz.idx = 1;
        openWizPage();
      };
    },
    sum: () => [['Art', TYPES[wiz.type].label + (wiz.live && wiz.type !== 'casino' ? ', live' : '')]],
  },

  setup: {
    head: () => [TYPE_MARK[wiz.type], TYPES[wiz.type].label],
    html: () => {
      const d = wiz.data, t = wiz.type;
      const loc = chipPick('f_location', knownLocations(t),
        d.location != null ? d.location : (db.defaults.location[t] || topValue(t, 'location')), 'Neuer Ort',
        useCounts(t, 'location'));
      if (t === 'cash') {
        const st = d.stakes != null ? d.stakes : (db.defaults.stakes || topValue('cash', 'stakes'));
        return `${wzSec('Blinds')}${chipPick('f_stakes', stakeChoices(st), st, 'Andere Blinds')}
          ${wzSec('Ort')}${loc}
          ${wzSec('Spieler am Tisch')}
          ${segPick('f_players', ['2', '3', '4', '5', '6', '7', '8', '9', '10'].map((v) => [v, v]), String(d.players || 6))}`;
      }
      if (t === 'mtt') {
        const pairs = mttPairs();
        const cur = (num(d.buyin) || 30) + '+' + (d.fee != null ? num(d.fee) : 5);
        return `${wzSec('Ort')}${loc}
          ${wzSec('Buy-in + Gebühr')}
          <div class="wz-seg amt-pre" id="f_pair">${pairs.map(([b, f]) =>
            `<button type="button" data-val="${b}+${f}"${b + '+' + f === cur ? ' class="on"' : ''}>
               <b>${nfa.format(b)} + ${nfa.format(f)}</b><small>${esc(money(b + f))}</small></button>`).join('')}</div>
          <div class="wz-lines" id="f_bump">
            <div class="wz-line"><span class="wz-line-l">Buy-in</span>
              <button type="button" class="ln-btn" data-bump="buyin:-5">−5</button>
              <button type="button" class="ln-btn" data-bump="buyin:-1">−1</button>
              <b class="ln-v" id="f_buyin_show"></b>
              <button type="button" class="ln-btn" data-bump="buyin:1">+1</button>
              <button type="button" class="ln-btn" data-bump="buyin:5">+5</button></div>
            <div class="wz-line"><span class="wz-line-l">Gebühr</span>
              <button type="button" class="ln-btn" data-bump="fee:-1">−1</button>
              <b class="ln-v" id="f_fee_show"></b>
              <button type="button" class="ln-btn" data-bump="fee:1">+1</button></div>
          </div>
          <input id="f_buyin" class="hidden" value="${esc(commaNum(num(d.buyin) || 30))}">
          <input id="f_fee" class="hidden" value="${esc(commaNum(d.fee != null ? num(d.fee) : 5))}">
          ${wiz.live ? `${wzSec('Startstack')}${chipPick('f_startStack', ['5.000', '10.000', '20.000', '30.000', '50.000'],
            d.startStack ? nf0.format(d.startStack) : '20.000', 'Anderer')}` : ''}
          ${wzSec(wiz.live ? 'Spieler' : 'Feldgröße')}
          ${countPick('f_field', d.fieldSize || d.players || 12, { min: 2, max: 9999, chips: [6, 8, 9, 10, 12, 16, 18, 20], seg: true })}`;
      }
      return `${wzSec('Spiel')}${chipPick('f_game', knownGames().length ? knownGames() : ['Roulette', 'Blackjack', 'Automaten'],
          d.game || '', 'Anderes', useCounts('casino', 'game'))}
        ${wzSec('Ort')}${loc}
        ${whenHTML()}`;
    },
    wire: () => {
      wireChip('f_location', null); wireChip('f_stakes', null); wireChip('f_game', null); wireChip('f_startStack', null);
      wireSeg('f_players');
      if (wiz.type === 'mtt') {
        const show = () => {
          $('#f_buyin_show').textContent = money(num($('#f_buyin').value));
          $('#f_fee_show').textContent = money(num($('#f_fee').value));
        };
        wireSeg('f_pair', (v) => {
          const [b, f] = v.split('+');
          $('#f_buyin').value = commaNum(num(b)); $('#f_fee').value = commaNum(num(f)); show();
        });
        $('#f_bump').onclick = (e) => {
          const b = e.target.closest('[data-bump]'); if (!b) return;
          const [k, d] = b.dataset.bump.split(':');
          const inp = $('#f_' + k);
          inp.value = commaNum(Math.max(0, num(inp.value) + num(d)));
          $$('#f_pair button').forEach((x) => x.classList.remove('on'));
          show();
        };
        show();
        wireCount('f_field');
      }
      if (wiz.type === 'casino') wireWhen();
    },
    read: () => {
      const d = wiz.data;
      if ($('#f_location_box')) { d.location = readChip('f_location'); rememberLocation(wiz.type, d.location); }
      if (wiz.type === 'cash') {
        d.stakes = readChip('f_stakes'); rememberStakes(d.stakes); d.bb = bbFromStakes(d.stakes);
        d.players = intNum(segVal('f_players')) || d.players || 6;
      } else if (wiz.type === 'mtt') {
        d.buyin = num($('#f_buyin').value); d.fee = num($('#f_fee').value);
        if ($('#f_startStack_box')) d.startStack = intNum(readChip('f_startStack'));
        const f = intNum($('#f_field').value);
        d.players = f; d.fieldSize = f;
        if (!d.entries) d.entries = 1;
      } else {
        d.game = readChip('f_game');
        readWhen();
      }
    },
    sum: () => {
      const d = wiz.data;
      if (wiz.type === 'cash') return [['Blinds', d.stakes], ['Ort', d.location], ['Spieler am Tisch', d.players || '']];
      if (wiz.type === 'mtt') return [['Ort', d.location], ['Buy-in + Gebühr', money(num(d.buyin)) + ' + ' + money(num(d.fee))],
        ...(wiz.live ? [['Startstack', d.startStack ? nf0.format(d.startStack) : '']] : []),
        [wiz.live ? 'Spieler' : 'Feldgröße', d.fieldSize || '']];
      return [['Spiel', d.game], ['Ort', d.location], ['Wann', d.date ? fmtDate(d.date) : ''],
        ['Dauer', d.durationMin ? fmtDur(d.durationMin) : '']];
    },
  },

  buyin: {
    head: () => (wiz.mode === 'live' ? 'Buy-in gesamt' : 'Buy-in'),
    html: () => {
      const bb = num(wiz.data.bb);
      const v = wiz.data.buyin != null && wiz.data.buyin !== '' ? num(wiz.data.buyin) : (num(db.defaults.buyin) || 20);
      return amtPick('f_buyin', v, { presets: buyinPresets(bb), steps: amtSteps(v), chips: amtChips(v) }) +
        (wiz.live ? '' : wzNote('Alles, was Du auf den Tisch gelegt hast, Nachkäufe eingeschlossen.'));
    },
    wire: () => {
      const bb = num(wiz.data.bb), def = num(db.defaults.buyin) || 20;
      wireAmt('f_buyin', (v) => [bb && v ? nf0.format(v / bb) + ' BB bei ' + wiz.data.stakes : '',
        v === def ? 'Standard' : ''].filter(Boolean).join(' · '));
    },
    read: () => { wiz.data.buyin = amtValue('f_buyin'); },
    next: () => 'Weiter mit ' + money(amtValue('f_buyin') || num(wiz.data.buyin) || num(db.defaults.buyin) || 20),
    sum: () => [[wiz.mode === 'live' ? 'Buy-in gesamt' : 'Buy-in', money(num(wiz.data.buyin)) +
      (num(wiz.data.bb) && num(wiz.data.buyin) ? ' · ' + nf0.format(num(wiz.data.buyin) / num(wiz.data.bb)) + ' BB' : '')]],
  },

  cashout: {
    head: () => (wiz.mode === 'finish' ? 'Session beenden' : 'Cash-out'),
    html: () => {
      const d = wiz.data, bi = num(d.buyin);
      const st = d.stack != null && d.stack !== '' ? num(d.stack) : null;
      const def = d.cashout != null && d.cashout !== '' ? num(d.cashout) : (st != null ? st : bi);
      const pre = st != null && st !== bi && st > 0
        ? [[st, 'letzter Stack'], [bi, 'Einsatz zurück'], [0, 'alles weg']]
        : [[0, 'alles weg'], [bi, 'Einsatz zurück'], [bi * 2, 'verdoppelt']];
      return amtPick('f_cashout', def, { presets: pre, pad: true });
    },
    wire: () => wireAmt('f_cashout', (v) => {
      const p = v - num(wiz.data.buyin);
      return 'Ergebnis ' + signed(p) + (wiz.mode === 'finish' && wiz.data.durationMin ? ', ' + fmtDur(wiz.data.durationMin) : '');
    }),
    read: () => { wiz.data.cashout = amtValue('f_cashout'); },
    sum: () => [['Cash-out', money(num(wiz.data.cashout))]],
  },

  result: {
    head: () => (wiz.type === 'mtt' && wiz.mode === 'finish' ? 'Turnier beendet' : wiz.type === 'casino' ? 'Ergebnis' : 'Ergebnis'),
    html: () => {
      const d = wiz.data;
      if (wiz.type === 'mtt') {
        const inv = invested(Object.assign({ type: 'mtt' }, d));
        const place = intNum(d.place || d.playersLeft) || 1;
        const itm = num(d.prize) > 0;
        return `<div class="amt plc">
            <div class="amt-v num"><span id="f_place_show">${place}</span>.${d.fieldSize ? `<small> von ${esc(String(d.fieldSize))}</small>` : ''}</div>
            <div class="amt-subw"><span class="amt-sub">Platz${wiz.mode === 'finish' && d.playersLeft ? ', vorbelegt aus „Spieler übrig“' : ''}</span></div>
          </div>
          <div class="amt-step plc-step num" id="f_plcStep">
            <button type="button" class="m" data-add="-10">−10</button><button type="button" class="m" data-add="-1">−1</button>
            <button type="button" class="p" data-add="1">+1</button><button type="button" class="p" data-add="10">+10</button></div>
          <div class="wz-seg flow" id="f_plcPick"><button type="button" data-val="1">Sieg</button>
            <button type="button" data-val="2">2.</button><button type="button" data-val="3">3.</button></div>
          <input id="f_place" class="hidden" value="${place}">
          ${wzSec('Preisgeld')}
          ${segPick('f_itm', [['0', 'Kein Geld'], ['1', 'Im Geld']], itm ? '1' : '0')}
          <div id="f_prizeBox"${itm ? '' : ' class="hidden"'}>${amtPick('f_prize', num(d.prize), {
            presets: [[inv * 2, '2×'], [inv * 4, '4×'], [inv * 8, '8×']], pad: true })}</div>
          ${wiz.mode === 'finish' ? '' : `${wzSec('Entries')}${countPick('f_entries', d.entries || 1, { min: 1, max: 20, chips: [1, 2, 3] })}`}
          <div class="when-sum"><span class="lbl">Ergebnis</span> <b class="num" id="f_mttRes"></b></div>`;
      }
      const r = d.result;
      const neg = r != null && r !== '' && num(r) < 0;
      return `<div class="wz-gv" id="f_sign">
          <button type="button" class="won${neg ? '' : ' on'}" data-val="1">Gewonnen</button>
          <button type="button" class="lost${neg ? ' on' : ''}" data-val="-1">Verloren</button>
        </div>
        ${amtPick('f_result', Math.abs(num(r)), { presets: [[20, ''], [50, ''], [100, '']], pad: true })}`;
    },
    wire: () => {
      if (wiz.type === 'mtt') {
        const inp = $('#f_place'), field = intNum(wiz.data.fieldSize) || 9999;
        const res = () => {
          const e = $('#f_entries') ? { entries: intNum($('#f_entries').value) || 1 } : {};
          const prize = segVal('f_itm') === '1' ? amtValue('f_prize') : 0;
          const p = prize - invested(Object.assign({ type: 'mtt' }, wiz.data, e));
          const el = $('#f_mttRes'); el.textContent = signed(p); el.className = 'num ' + cls(p);
        };
        const setPlace = (v) => {
          v = Math.min(field, Math.max(1, v));
          inp.value = String(v); $('#f_place_show').textContent = v;
          $$('#f_plcPick button').forEach((b) => b.classList.toggle('on', intNum(b.dataset.val) === v));
        };
        $('#f_plcStep').onclick = (e) => { const b = e.target.closest('[data-add]'); if (b) setPlace(intNum(inp.value) + Number(b.dataset.add)); };
        $('#f_plcPick').onclick = (e) => { const b = e.target.closest('[data-val]'); if (b) setPlace(intNum(b.dataset.val)); };
        setPlace(intNum(inp.value));
        wireSeg('f_itm', (v) => { $('#f_prizeBox').classList.toggle('hidden', v !== '1'); res(); });
        wireAmt('f_prize', null, res);
        wireCount('f_entries', null, res);
        res();
        return;
      }
      const showSign = () => {
        const neg = segVal('f_sign') === '-1';
        $('#f_result_amt').dataset.neg = neg ? '1' : '0';
        $('#f_result_show').classList.toggle('down', neg);
        $('#f_result_show').classList.toggle('up', !neg);
        amtRefresh('f_result');
      };
      wireSeg('f_sign', showSign);
      wireAmt('f_result', (v) => (segVal('f_sign') === '-1' ? 'Verlust ' : 'Gewinn ') + money(v));
      showSign();
    },
    read: () => {
      if (wiz.type === 'mtt') {
        wiz.data.place = intNum($('#f_place').value);
        wiz.data.prize = segVal('f_itm') === '1' ? amtValue('f_prize') : 0;
        if ($('#f_entries')) wiz.data.entries = intNum($('#f_entries').value) || 1;
      } else {
        wiz.data.result = Number(segVal('f_sign') || 1) * amtValue('f_result');
      }
    },
    sum: () => (wiz.type === 'mtt'
      ? [['Platzierung', wiz.data.place ? wiz.data.place + '.' + (wiz.data.fieldSize ? ' von ' + wiz.data.fieldSize : '') : ''],
         ['Preisgeld', money(num(wiz.data.prize))],
         ...(wiz.mode === 'finish' ? [] : [['Entries', wiz.data.entries || 1]])]
      : [['Ergebnis', signed(num(wiz.data.result))]]),
  },

  when: {
    head: () => 'Wann',
    html: () => whenHTML(),
    wire: () => wireWhen(),
    read: () => readWhen(),
    sum: () => [['Wann', wiz.data.date ? fmtDate(wiz.data.date) : ''],
                ['Dauer', wiz.data.durationMin ? fmtDur(wiz.data.durationMin) : '']],
  },

  table: {
    head: () => 'Tisch',
    html: () => `<div id="wzTable">${tableHTML()}</div>`,
    wire: () => wireTable(),
    next: () => (Object.keys(wiz.data.seatMap || {}).length ? 'Weiter' : 'Überspringen'),
    sum: () => {
      const m = Object.values(wiz.data.seatMap || {});
      let names = m.map((s) => (s.pid && playerById(s.pid) ? playerById(s.pid).name : s.style ? styleLabel(s.style) : ''))
        .filter(Boolean);
      if (!m.length) names = (wiz.data.playerIds || []).map(playerById).filter(Boolean).map((p) => p.name);
      return [['Tisch', names.join(', ')]];
    },
  },

  opponents: {
    head: () => 'Gegner',
    html: () => `<div class="wz-opp">${playersHTML(wiz.data.playerIds)}</div>` +
      wzNote('Antippen zum Auswählen. Du kannst später jederzeit ergänzen.'),
    wire: () => wireOpponentPicker(),
    read: () => { wiz.data.playerIds = $$('#f_opp .tag.on').map((b) => b.dataset.pid); },
    next: () => 'Weiter',
    sum: () => [['Gegner', (wiz.data.playerIds || []).map(playerById).filter(Boolean)
      .map((p) => p.name).join(', ')]],
  },

  extras: {
    head: () => 'Wie lief es?',
    html: () => {
      const sel = wiz.data.tags || [];
      return `<div id="f_tags">${noteGroups().map(([g, list], i) => `${wzSec(g)}
          <div class="tagbox" id="f_tg${i}">${list.map((t) =>
            `<button type="button" class="tag${sel.includes(t) ? ' on' : ''}" data-tag="${esc(t)}">${esc(t)}</button>`).join('')}</div>`).join('')}</div>
        <div class="np"><span class="lbl">Notiz</span><span id="f_np"></span></div>
        <textarea id="f_notes" class="wz-free${wiz.data.notes ? '' : ' hidden'}" placeholder="Eigener Text">${esc(wiz.data.notes || '')}</textarea>
        ${photoField(wiz.data.photo)}`;
    },
    wire: () => {
      wirePhotoField(wiz.data.photo);
      const upd = () => {
        const tags = $$('#f_tags .tag.on').map((b) => b.dataset.tag);
        $('#f_np').textContent = noteText(tags, $('#f_notes').value) || 'Noch nichts gewählt.';
      };
      $('#f_tags').onclick = (e) => {
        const b = e.target.closest('[data-tag]'); if (!b) return;
        b.classList.toggle('on'); upd();
      };
      $('#f_notes').oninput = upd;
      if ($('#f_notes').classList.contains('hidden')) {
        footExtra('<button type="button" class="foot-link" id="f_freeBtn">Freitext tippen</button>');
        $('#f_freeBtn').onclick = () => {
          footExtra('');
          const t = $('#f_notes'); t.classList.remove('hidden'); t.focus();
        };
      }
      upd();
    },
    read: () => { wiz.data = readDetailFields(wiz.data); },
    sum: () => [['Notiz', noteText(wiz.data.tags, wiz.data.notes)],
                ['Foto', wiz.data.photo ? 'angehängt' : '']],
  },

  ready: {
    head: () => 'Bereit?',
    big: true,
    html: () => `<div class="wz-bill sum" id="wizSum">${billRows(wizSummaryRows().filter((r) => r.step !== 'start'))}</div>
      ${wzSec('Start')}
      ${segPick('f_ago', [['0', 'Jetzt'], ['15', 'vor 15 Min'], ['30', 'vor 30 Min'], ['60', 'vor 1 Std']], wiz.startAgo || 0)}
      <div class="wz-box">
        <div class="wz-box-h">${BELL}Stack abfragen${wiz.type === 'mtt' ? '<small>in Chips</small>' : ''}</div>
        ${segPick('f_every', [['0', 'Aus'], ['15', '15 Min'], ['30', '30 Min'], ['60', '60 Min']], wiz.stackEvery)}
      </div>
      ${wiz.tpl ? '' : `<button type="button" class="wz-switch${wiz.saveTpl ? ' on' : ''}" id="f_saveTpl" role="switch" aria-checked="${!!wiz.saveTpl}">
        <span><b>Als Vorlage speichern</b><small>„${esc(tplName(wiz.type, wiz.data))}“</small></span><i aria-hidden="true"></i></button>`}`,
    wire: () => {
      $('#wizSum').onclick = (e) => {
        const b = e.target.closest('[data-step]'); if (!b) return;
        const i = wizSteps().indexOf(b.dataset.step);
        if (i < 1) return;
        wiz.ret = true; wiz.idx = i; openWizPage();
      };
      wireSeg('f_ago', (v) => { wiz.startAgo = intNum(v); });
      wireSeg('f_every', (v) => { wiz.stackEvery = intNum(v); });
      const sw = $('#f_saveTpl');
      if (sw) sw.onclick = () => {
        wiz.saveTpl = !wiz.saveTpl;
        sw.classList.toggle('on', wiz.saveTpl);
        sw.setAttribute('aria-checked', String(wiz.saveTpl));
      };
    },
    next: () => (wiz.type === 'mtt' ? 'Turnier starten' : 'Session starten'),
    onNext: () => wizFinish(),
  },

  summary: {
    head: () => ({ edit: 'Bearbeiten', live: 'Details' }[wiz.mode] || 'Prüfen'),
    html: () => `<div class="wz-bill sum" id="wizSum">${billRows(wizSummaryRows())}
        ${wizBillTotal()}
      </div>
      ${wzNote(wiz.mode === 'live' ? 'Zeile antippen, um sie zu ändern. Die Uhr läuft weiter.' : 'Zeile antippen, um sie zu ändern.')}
      ${wiz.mode === 'new' && !wiz.tpl ? `<button type="button" class="wz-switch${wiz.saveTpl ? ' on' : ''}" id="f_saveTpl" role="switch" aria-checked="${!!wiz.saveTpl}">
        <span><b>Als Vorlage speichern</b><small>„${esc(tplName(wiz.type, wiz.data))}“</small></span><i aria-hidden="true"></i></button>` : ''}`,
    wire: () => {
      $('#wizSum').onclick = (e) => {
        const b = e.target.closest('[data-step]'); if (!b) return;
        const i = wizSteps().indexOf(b.dataset.step);
        if (i < 0 || (i === 0 && wiz.mode === 'new')) return;
        wiz.ret = true; wiz.idx = i; openWizPage();
      };
      const sw = $('#f_saveTpl');
      if (sw) sw.onclick = () => {
        wiz.saveTpl = !wiz.saveTpl;
        sw.classList.toggle('on', wiz.saveTpl);
        sw.setAttribute('aria-checked', String(wiz.saveTpl));
      };
      if (wiz.mode === 'edit') wizDeleteLink();
      if (wiz.mode === 'live') {
        footExtra('<button type="button" class="foot-link danger" id="lvCancel">Session verwerfen</button>');
        $('#lvCancel').onclick = discardLive;
      }
    },
    next: () => ({ edit: 'Änderungen speichern', live: 'Übernehmen' }[wiz.mode] || 'Session speichern'),
    onNext: () => wizFinish(),
  },
};

/** „Session löschen" unter dem Hauptknopf beim Bearbeiten, mit Rückfrage. */
function wizDeleteLink() {
  footExtra('<button type="button" class="foot-link danger" id="btnDelete">Session löschen</button>');
  $('#btnDelete').onclick = () => {
    const ex = wiz.data;
    askSheet('Session löschen',
      `${TYPES[ex.type || wiz.type].label} vom ${fmtDate(ex.date)} über ${signed(profit(Object.assign({ type: wiz.type }, ex)))} wird entfernt.`,
      'Löschen', () => {
        db.sessions = db.sessions.filter((x) => x.id !== ex.id);
        save(); closeSheet(); render(); toast('Session gelöscht');
      }, () => openWizPage(), true);
  };
}

/** Laufende Session verwerfen, mit Rückfrage. */
function discardLive() {
  askSheet('Session verwerfen', 'Die laufende Session wird nicht gespeichert. Die Uhr und alle Eingaben sind dann weg.',
    'Verwerfen', () => { db.live = null; save(); closeSheet(); render(); wakeSync(); toast('Session verworfen'); },
    openLive, true);
}

/** Neue Bausteine wandern in die Tag-Liste, damit der Statistik-Filter sie kennt. */
function learnTags(tags) {
  (tags || []).forEach((t) => { if (t && !db.tags.includes(t)) db.tags.push(t); });
}

/* ── Notiz-Bausteine ────────────────────────────────────────────
   Jeder Baustein ist zugleich ein Tag (für den Statistik-Filter). Eigene
   Tags aus den Einstellungen stehen unter „Eigene". */
const NOTE_GROUPS = [
  ['Ich', ['Gut gespielt', 'Müde', 'Tilt', 'Zu loose', 'Zu passiv']],
  ['Tisch', ['Guter Tisch', 'Schwerer Tisch', 'Viel Action', 'Kurz besetzt']],
  ['Momente', ['Big Pot', 'Bad Beat', 'Hero-Call', 'Bluff durch']],
];
function noteGroups() {
  const known = new Set(NOTE_GROUPS.flatMap((g) => g[1]));
  const own = db.tags.filter((t) => !known.has(t));
  return own.length ? NOTE_GROUPS.concat([['Eigene', own]]) : NOTE_GROUPS;
}
/** Bausteine als Sätze, danach der eigene Text. */
function noteText(tags, notes) {
  const parts = (tags || []).map((t) => t + '.');
  if (notes && notes.trim()) parts.push(notes.trim());
  return parts.join(' ');
}

const BELL = '<svg viewBox="0 0 24 24" class="bell" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>';

function billRows(rows) {
  return rows.map((r) => {
    let v = `<span class="v${r.val ? '' : ' unset'}">${esc(r.val || 'leer')}</span>`;
    if (r.step === 'table' && wiz.live) {
      const seats = Object.values(wiz.data.seatMap || {});
      // Kein Gesichter-Stapel mehr: Plätze und wie viele besetzt sind.
      v = `<span class="v">${esc((intNum(wiz.data.players) || 6) + ' Plätze' + (seats.length ? ', ' + seats.length + ' besetzt' : ''))}</span>`;
    }
    return `<button type="button" class="wz-bill-row" data-step="${r.step}">
        <span class="k">${esc(r.label)}</span>${v}<span class="chev" aria-hidden="true">›</span></button>`;
  }).join('');
}

/** Summe unter dem Beleg: nachträglich der Saldo, live der Einsatz zum Start. */
function wizBillTotal() {
  const s = Object.assign({}, wiz.data, { type: wiz.type });
  if ((wiz.mode === 'new' || wiz.mode === 'live') && wiz.live && wiz.type !== 'casino') {
    return `<div class="wz-bill-total"><span class="k">Einsatz zum Start</span>
      <span class="v">${money(invested(s))}</span></div>`;
  }
  const p = profit(s);
  return `<div class="wz-bill-total"><span class="k">Saldo</span>
    <span class="v ${cls(p)}">${signed(p)}</span></div>`;
}

/** Kurzform für „Zahl aus dem Feld, falls es auf dieser Seite steht". */
function wizNum(id) {
  const el = $('#' + id);
  return el ? num(el.value) : 0;
}

/** Bisher bespielte Casino-Spiele als Vorschlag. */
function knownGames() {
  return [...new Set(db.sessions.filter((s) => s.type === 'casino').map((s) => s.game).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'de'));
}

/** Gegner-Chips samt „Gegner hinzufügen" — identisch im Assistenten und im
    Details-Schritt des kompakten Formulars. */
function wireOpponentPicker() {
  const opp = $('#f_opp');
  if (opp) opp.onclick = (e) => {
    const b = e.target.closest('[data-pid]'); if (!b) return;
    b.classList.toggle('on');
  };
  const addOpp = $('#btnAddOpp'), oppInp = $('#f_newOpp');
  if (!addOpp || !oppInp) return;
  const panel = $('#f_oppNew'), openBtn = $('#f_oppOpen'), typeBtn = $('#f_oppType');
  wireNewOppFields('f_no');
  if (openBtn) openBtn.onclick = () => { panel.classList.remove('hidden'); openBtn.classList.add('hidden'); };
  if (typeBtn) typeBtn.onclick = () => {
    oppInp.classList.remove('hidden'); typeBtn.classList.add('hidden'); oppInp.focus();
  };
  // Neuer Gegner wird sofort gespeichert — die Gegner-Liste hängt nicht
  // daran, ob diese Session am Ende gesichert wird.
  const doAdd = () => {
    const o = readNewOpp('f_no'), typed = oppInp.value.trim();
    if (!typed && o.style === 'unknown' && !o.looks.length) { toast('Typ oder Merkmal antippen'); return; }
    const p = createAnonPlayer(0, o.style, o.looks, typed);
    const sel = $$('#f_opp .tag.on').map((b) => b.dataset.pid);
    if (!sel.includes(p.id)) sel.push(p.id);
    opp.innerHTML = playerChips(sel);
    // Für den nächsten Gegner wieder leer, das Feld bleibt offen.
    oppInp.value = '';
    $$('#f_no_style button.on, #f_no_looks button.on').forEach((b) => b.classList.remove('on'));
    toast(`„${p.name}“ hinzugefügt`);
  };
  addOpp.onclick = doAdd;
  oppInp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); doAdd(); } };
}

function wizSummaryRows() {
  const rows = [];
  wizSteps().forEach((k) => {
    const S = WIZ_PAGES[k];
    if (!S.sum) return;
    let own = S.sum().map(([label, val]) => ({ step: k, label, val: val == null ? '' : String(val) }));
    // Tags, Notizen und Foto sind Beiwerk: leer stehen sie als eine Zeile da.
    if (k === 'extras') {
      const filled = own.filter((r) => r.val);
      own = filled.length ? filled : [{ step: k, label: 'Notiz, Foto', val: '' }];
    }
    rows.push(...own);
  });
  return rows;
}

/** Fortschritt als Segmente unter dem Kopf, wie im Entwurf. Die Startseite
    zählt nicht mit; die Zahl hängt an Art und Erfassung. */
function wizProgress() {
  const all = wizSteps(), key = all[wiz.idx];
  const steps = all.filter((k) => k !== 'start' && (k === key || !wizSkips(k)));
  const i = steps.indexOf(key);
  if (steps.length < 2 || i < 0) return '';
  return `<div class="wz-steps" role="img" aria-label="Schritt ${i + 1} von ${steps.length}">${steps.map((_, k) =>
    `<span class="${k < i ? 'd' : k === i ? 'o' : ''}"></span>`).join('')}</div>`;
}

/** Hauptknopf mit Zeichen: Pfeil für Weiter, Haken fürs Speichern, Play zum Start. */
const CTA_ICON = {
  next: '<svg viewBox="0 0 24 24" class="st" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
  ok: '<svg viewBox="0 0 24 24" class="st" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>',
};
function ctaSet(label, icon) {
  // Nur noch Play vor „Session starten"; Pfeil und Haken hinter dem Text
  // fallen weg, der Text allein sagt, was passiert.
  $('#sheetSave').innerHTML = icon === 'play' ? CTA_ICON.play + esc(label) : esc(label);
}

function openWizPage() {
  const steps = wizSteps();
  wiz.idx = Math.min(Math.max(0, wiz.idx), steps.length - 1);
  const key = steps[wiz.idx];
  const S = WIZ_PAGES[key];

  openSheet('', `<div class="wz">
      ${wizProgress()}
      ${S.html()}
    </div>`, S.choice ? null : (S.onNext || wizNext), S.next ? S.next() : 'Weiter');
  sheetKind = 'wiz';
  sheetLook(key === 'start' ? 'start' : 'wz');
  const h = S.head ? S.head() : TYPES[wiz.type].label;
  if (Array.isArray(h)) sheetTitleHTML(h[0], h[1]); else sheetTitleHTML('', h);
  $('#sheetSave').classList.toggle('xl', !!S.big);
  if (!S.choice) ctaSet(S.next ? S.next() : 'Weiter', S.big ? 'play' : undefined);

  // Zurück-Pfeil, sobald es einen vorigen Schritt gibt. Das rote X bricht
  // ab; beim Abschließen führt es zurück an den Tisch, die Uhr läuft weiter.
  const overview = key === 'summary' && (wiz.mode === 'edit' || wiz.mode === 'live');
  if ((wiz.idx > 0 || wiz.ret) && !overview) setSheetBack(wizBack);
  if (wiz.mode === 'finish' || wiz.mode === 'live') $('#sheetCancel').onclick = () => openLive();
  if (S.wire) S.wire();
  kbdToFoot();

  // Der Knopf nennt den Betrag mit, sobald er sich ändert (Buy-in).
  if (S.next && !S.big && key === 'buyin') {
    const h2 = amtHooks.f_buyin || {};
    const prev = h2.onChange;
    h2.onChange = (v) => { ctaSet('Weiter mit ' + money(v), 'next'); if (prev) prev(v); };
    amtRefresh('f_buyin');
  }
  if (key === 'table') {
    // „Überspringen" wird zu „Weiter", sobald jemand sitzt.
    $('#wzTable').addEventListener('click', () => {
      ctaSet(Object.keys(wiz.data.seatMap || {}).length ? 'Weiter' : 'Überspringen', 'next');
    });
  }
}

function wizNext() {
  const S = WIZ_PAGES[wizSteps()[wiz.idx]];
  if (S.read) S.read();
  const steps = wizSteps();
  const end = steps.indexOf(wiz.live && wiz.mode === 'new' && wiz.type !== 'casino' ? 'ready' : 'summary');
  if (wiz.ret && end >= 0) { wiz.ret = false; wiz.idx = end; }
  else {
    wiz.idx += 1;
    while (wiz.idx < steps.length - 1 && wizSkips(steps[wiz.idx])) wiz.idx += 1;
  }
  tableSel = null;
  openWizPage();
}

/** „Zurück" — aus einer über den Beleg angesprungenen Seite zurück zum
    Beleg, sonst eine Seite nach hinten. Antworten werden dabei übernommen. */
function wizBack() {
  const S = WIZ_PAGES[wizSteps()[wiz.idx]];
  if (S.read) S.read();
  const steps = wizSteps();
  const end = steps.indexOf(wiz.live && wiz.mode === 'new' && wiz.type !== 'casino' ? 'ready' : 'summary');
  if (wiz.ret && end >= 0) { wiz.ret = false; wiz.idx = end; }
  else if (wiz.idx === 0) { closeSheet(); return; }
  else {
    wiz.idx -= 1;
    while (wiz.idx > 0 && wizSkips(steps[wiz.idx])) wiz.idx -= 1;
  }
  if (wiz.idx === 0 && wiz.mode === 'new') { wiz.picked = false; wiz.skip = null; }
  tableSel = null;
  openWizPage();
}

/** Ende des Assistenten: Uhr an, Session gespeichert oder abgeschlossen. */
function wizFinish() {
  const s = Object.assign({ id: uid() }, wiz.data, { type: wiz.type });
  learnTags(s.tags);
  if (wiz.mode === 'edit') {
    const ex = db.sessions.find((x) => x.id === s.id); if (!ex) return;
    delete s.seatMap;
    Object.assign(ex, s); save(); closeSheet(); render();
    toast('Gespeichert');
    return;
  }
  if (wiz.mode === 'live') {
    const L = db.live; if (!L) return;
    delete s.id; delete s.type; delete s.date;
    Object.assign(L.data, s);
    save(); renderLiveBar(); openLive();
    toast('Details übernommen');
    return;
  }
  if (wiz.mode === 'finish') {
    const L = db.live;
    if (L) {
      s.stackLog = L.stackLog || [];
      s.marks = L.marks || [];
    }
    delete s.stack; delete s.playersLeft;
    db.sessions.push(s); db.live = null; save(); closeSheet(); render(); wakeSync();
    toast('Session gespeichert');
    return;
  }
  if (wiz.saveTpl && !wiz.tpl) saveTemplate(wiz.type, s, wiz.live ? wiz.stackEvery : 0);
  if (wiz.live && wiz.type !== 'casino') {
    startLive(wiz.type, s, { ago: wiz.startAgo || 0, every: wiz.stackEvery || 0 });
    return;
  }
  if (!s.date) s.date = new Date().toISOString();
  delete s.seatMap;
  delete s.stack;
  db.sessions.push(s); save(); closeSheet(); render();
  toast(wiz.saveTpl && !wiz.tpl ? 'Session und Vorlage gespeichert' : 'Session gespeichert');
}

/* ── Live-Session ───────────────────────────────────────────── */
function elapsed() {
  if (!db.live) return 0;
  return db.live.elapsedMs + (db.live.running ? Date.now() - db.live.lastStart : 0);
}

/** Uhr an. `o.ago` datiert den Start zurück (erst am Tisch an die App
    gedacht), `o.every` ist der Takt der Stack-Abfrage in Minuten. */
function startLive(type, data, o) {
  o = o || {};
  const ago = Math.max(0, intNum(o.ago)) * 60000;
  const now = Date.now();
  const stack = type === 'mtt' ? intNum(data.startStack) : num(data.buyin);
  db.live = {
    type, data: Object.assign({}, data),
    elapsedMs: ago, running: true, lastStart: now,
    startedAt: new Date(now - ago).toISOString(),
    stack,                                     // aktueller Stack (Euro bzw. Chips)
    stackLog: stack ? [{ t: now - ago, v: stack }] : [],
    marks: [],                                 // [{t, k}] Ereignisse mit Uhrzeit
    every: intNum(o.every),                    // Stack-Abfrage alle … Minuten, 0 = aus
    nextAsk: intNum(o.every) ? now + intNum(o.every) * 60000 : 0,
    lastBuy: num(data.buyin),                  // Betrag für „+ Nachkauf" mit einem Tipp
    playersLeft: type === 'mtt' ? intNum(data.fieldSize || data.players) : 0,
    name: o.tpl || tplName(type, data),       // steht oben am Tisch: „Live · Freitagsrunde"
  };
  if (type === 'mtt' && !db.live.data.entries) db.live.data.entries = 1;
  save(); render();
  openGoodLuck(o.tpl || tplName(type, data));
}

/* ── Viel Glück ─────────────────────────────────────────────────
   Ruhig und ohne Bewegung: Schriftzug, worum es geht, seit wann die Uhr
   läuft. Nach zwei Sekunden geht es von selbst an den Tisch. */
let vgTimer = null;
function openGoodLuck(name) {
  const L = db.live; if (!L) return;
  const d = L.data;
  const sub = L.type === 'cash'
    ? 'Buy-in ' + money(num(d.buyin)) + (d.players ? ', ' + d.players + ' Spieler' : '')
    : 'Buy-in ' + money(num(d.buyin)) + ' + ' + money(num(d.fee)) + (d.startStack ? ', ' + nf0.format(d.startStack) + ' Chips' : '');
  const since = new Date(L.startedAt).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  openSheet('', `<div class="vg" id="vgPage">
      <div class="vg-suit" aria-hidden="true">${TYPE_MARK[L.type] || '♠'}</div>
      <h2 class="vg-h">Viel Glück.</h2>
      <div class="vg-rule"></div>
      <p class="vg-p"><b>${esc(name)}</b><br>${esc(sub)}</p>
      <p class="vg-t">Uhr läuft seit ${since}</p>
    </div>`, () => openLive(), 'Zum Tisch');
  sheetKind = 'live';
  sheetLook('bare');
  ctaSet('Zum Tisch', 'next');
  footExtra('<p class="foot-hint">Wechselt nach 2 Sekunden von selbst.</p>');
  $('#sheetCancel').onclick = () => { clearTimeout(vgTimer); closeSheet(); };
  clearTimeout(vgTimer);
  vgTimer = setTimeout(() => { if ($('#vgPage')) openLive(); }, 2000);
}

function renderLiveBar() {
  const bar = $('#liveBar');
  if (!db.live) { bar.classList.add('hidden'); return; }
  bar.classList.remove('hidden');
  const d = db.live.data;
  $('#liveTitle').textContent = TYPES[db.live.type].label + (db.live.running ? '' : ', pausiert');
  $('#liveSub').textContent = [d.stakes, d.location].filter(Boolean).join(', ') || 'läuft';
  $('#liveTimer').textContent = fmtClock(elapsed());
  bar.querySelector('.livebar-dot').style.animationPlayState = db.live.running ? 'running' : 'paused';
}

/** Spieler am Tisch (mit Dir), 2 bis 10, wie im Assistenten. */
const seatCount = (d) => Math.min(10, Math.max(2, intNum(d.players) || 6));
/** Besetzte Plätze außer Deinem. */
const seatsTaken = (d) => Object.keys(d.seatMap || {}).filter((k) => Number(k) > 0 && d.seatMap[k]).length;
/** Nach dem Verkleinern rücken Gegner von weggefallenen Plätzen auf freie
    Plätze nach vorn, damit der Tisch sie weiter zeigt. */
function fitSeats(d) {
  const map = d.seatMap; if (!map) return;
  const n = seatCount(d);
  Object.keys(map).map(Number).filter((k) => k >= n && map[k]).forEach((k) => {
    let j = 1; while (j < n && map[j]) j++;
    if (j < n) map[j] = map[k];
    delete map[k];
  });
  d.playerIds = Object.values(map).map((x) => x && x.pid).filter(Boolean);
}

/** Stack-Stufen am Tisch: Cash in Euro (feiner bei kleinen Blinds),
    Turnier in Chips passend zum Startstack. */
function liveSteps(L) {
  if (L.type === 'mtt') {
    const s = intNum(L.data.startStack) || 20000;
    return s >= 10000 ? [-5000, -1000, 1000, 5000] : [-500, -100, 100, 500];
  }
  return amtSteps(Math.max(num(L.data.buyin), 1));
}
const liveFmt = (L, v) => (L.type === 'mtt' ? nf0.format(v) : money(v));

/** Stackstand merken. Mehrere Tipps hintereinander ergeben einen Eintrag. */
function logStack(L, v) {
  L.stack = Math.max(0, Math.round(v * 100) / 100);
  const now = Date.now(), last = L.stackLog[L.stackLog.length - 1];
  if (last && now - last.t < 90000) { last.v = L.stack; last.t = now; }
  else L.stackLog.push({ t: now, v: L.stack });
}

const MARKS = [['bigpot', 'Big Pot'], ['badbeat', 'Bad Beat'], ['tilt', 'Tilt'], ['table', 'Tischwechsel']];
const EVERY_LABEL = { 0: 'aus', 15: 'alle 15 Min', 30: 'alle 30 Min', 60: 'stündlich' };
const hhmm = (t) => new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });

/** Laufende Sessions aus einer älteren Fassung kennen Stack, Marker und
    Abfrage noch nicht: ergänzen, statt über undefined zu stolpern. */
function liveFill(L) {
  if (!L) return;
  if (!Array.isArray(L.stackLog)) L.stackLog = [];
  if (!Array.isArray(L.marks)) L.marks = [];
  if (L.stack == null) L.stack = L.type === 'mtt' ? intNum(L.data && L.data.startStack) : num(L.data && L.data.buyin);
  L.every = intNum(L.every);
  if (!L.nextAsk) L.nextAsk = L.every ? Date.now() + L.every * 60000 : 0;
  if (L.lastBuy == null) L.lastBuy = num(L.data && L.data.buyin);
  if (L.playersLeft == null) L.playersLeft = 0;
  if (!L.name) L.name = tplName(L.type, L.data || {});
}

/* ── Bildschirm wach halten ─────────────────────────────────────
   Am Tisch liegt das Handy oft minutenlang still. Die Wake-Lock-Schnittstelle
   hält den Bildschirm an, solange eine Session läuft und „Display an" steht.
   Der Browser gibt die Sperre beim Wegwechseln selbst frei; beim Zurückkommen
   holt wakeSync() sie neu. Ohne Unterstützung bleibt der Knopf weg. */
let wakeLock = null;
const wakeOk = () => 'wakeLock' in navigator;
async function wakeSync() {
  const want = !!(db.live && db.live.running && db.live.wake !== false && !document.hidden);
  try {
    if (want && !wakeLock && wakeOk()) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!want && wakeLock) {
      const w = wakeLock; wakeLock = null; await w.release();
    }
  } catch (e) { wakeLock = null; /* z.B. Akkusparmodus: dann eben ohne */ }
}

/** Stackverlauf als Treppenlinie: der Stack ändert sich sprunghaft, nicht
    gleitend. Gestrichelt der Einsatz (Cash) bzw. Startstack (Turnier). */
function liveSpark(L, base) {
  const now = Date.now(), t0 = new Date(L.startedAt).getTime();
  const pts = (L.stackLog || []).map((e) => [e.t, num(e.v)]);
  if (!pts.length || pts[0][0] > t0) pts.unshift([t0, pts.length ? pts[0][1] : num(L.stack)]);
  pts.push([now, num(L.stack)]);
  const W = 343, H = 64, P = 8;
  const vals = pts.map((p) => p[1]).concat(base);
  const lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1;
  const x = (t) => ((t - t0) / Math.max(1, now - t0)) * (W - 6) + 2;
  const y = (v) => H - P - 12 - ((v - lo) / span) * (H - 2 * P - 12) + 6;
  let d = `M${x(pts[0][0]).toFixed(1)},${y(pts[0][1]).toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) d += ` H${x(pts[i][0]).toFixed(1)} V${y(pts[i][1]).toFixed(1)}`;
  const last = pts[pts.length - 1];
  return `<svg class="lv-spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
      <line class="base" x1="0" x2="${W}" y1="${y(base).toFixed(1)}" y2="${y(base).toFixed(1)}"/>
      <path class="ln" d="${d}"/><circle class="dot" cx="${x(last[0]).toFixed(1)}" cy="${y(last[1]).toFixed(1)}" r="4"/></svg>
    <div class="lv-spark-x num"><span>${hhmm(t0)}</span><span>jetzt</span></div>`;
}

/* ── Live-Bildschirm ───────────────────────────────────────────
   Oben Uhr, Stack und Verlauf zum Ablesen, unten im Daumenbereich alles
   zum Antippen. Jede Aktion ist ein Tipp; Details, Tisch und Verwerfen
   liegen eine Ebene tiefer. */
function openLive() {
  const L = db.live; if (!L) return;
  liveFill(L);
  clearTimeout(vgTimer);
  const d = L.data, mtt = L.type === 'mtt';
  const inv = invested(Object.assign({ type: L.type }, d));
  const diff = num(L.stack) - inv;
  const opp = (d.playerIds || []).map(playerById).filter(Boolean);
  const undo = L.undo && Date.now() - L.undo.t < 10000 ? L.undo : null;
  const markCount = (k) => (L.marks || []).filter((m) => m.k === k).length;
  const today = dayKey(new Date());
  const obs = opp.reduce((n, p) => n + (p.notes || []).filter((x) => x.date && dayKey(new Date(x.date)) === today).length, 0);
  const sub = mtt ? [d.location, money(num(d.buyin)) + ' + ' + money(num(d.fee))] : [d.location, d.stakes];
  const base = mtt ? intNum(d.startStack) || num(L.stack) : inv;
  openSheet('', `<div class="lv" id="lvPage">
      <div class="lv-head">
        <button type="button" class="sh-back" id="lvHome" aria-label="Zur Übersicht"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>
        <span class="t"><i class="dot${L.running ? '' : ' off'}" aria-hidden="true"></i>${esc(L.name)}</span>
        ${wakeOk() ? `<button type="button" class="lv-wake${L.wake !== false ? ' on' : ''}" id="lvWake" aria-pressed="${L.wake !== false}">${L.wake !== false ? 'Display an' : 'Display aus'}</button>` : '<span></span>'}
      </div>
      <div class="lv-clock num${L.running ? '' : ' paused'}" id="lvClock">${fmtClock(elapsed())}</div>
      <div class="lv-sub num">${L.running ? '' : 'Pause, '}seit ${hhmm(L.startedAt)}${sub.filter(Boolean).length ? ', ' + esc(sub.filter(Boolean).join(', ')) : ''}</div>
      <div class="lv-stk">
        <button type="button" class="lv-stk-in" id="lvStkIn" aria-label="Stack eintragen"><span class="lbl">${mtt ? 'Chips' : 'Stack'}, antippen</span><b class="num">${liveFmt(L, num(L.stack))}</b></button>
        ${mtt ? `<div class="r"><span class="lbl">Startstack</span><b class="num">${d.startStack ? nf0.format(intNum(d.startStack)) : '–'}</b></div>`
          : `<button type="button" class="r lv-bi" id="lvBuyin" aria-label="Buy-in gesamt ändern"><span class="lbl">Buy-in ${money(num(d.buyin))}, antippen</span><b class="num ${cls(diff)}">${signed(diff)}</b></button>`}
      </div>
      ${liveSpark(L, base)}
      <div class="lv-grow"></div>
      <div class="lv-steps num" id="lvStack">${liveSteps(L).map((v) =>
        `<button type="button" data-add="${v}" class="${v < 0 ? 'm' : 'p'}">${v < 0 ? '−' : '+'}${mtt
          ? (Math.abs(v) >= 1000 ? Math.abs(v) / 1000 + 'k' : Math.abs(v)) : nfa.format(Math.abs(v))}</button>`).join('')}
        <button type="button" class="n" id="lvExact">Genau</button></div>
      ${mtt && d.fieldSize ? `<div class="lv-left" id="lvLeft"><div><span class="lbl">Spieler übrig</span>
          <b class="num">${L.playersLeft || '–'} <small>von ${esc(String(d.fieldSize))}</small></b></div>
        <button type="button" class="m" data-left="-1">−1</button><button type="button" data-left="1">+1</button></div>` : ''}
      <div class="lv-two">
        ${mtt
          ? `<button type="button" class="acc" id="lvAdd">Re-entry<small>${money(num(d.buyin) + num(d.fee))}</small></button>
             <button type="button" id="lvAddon">Add-on<small>${d.addon ? money(num(d.addon)) + ' bisher' : 'Betrag wählen'}</small></button>`
          : `<button type="button" class="acc" id="lvAdd">Nachkauf<small>${money(num(L.lastBuy) || num(d.buyin))}, lang: anderer</small></button>
             <button type="button" id="lvToggle">${L.running ? 'Pause<small>Uhr anhalten</small>' : 'Weiter<small>Uhr läuft wieder</small>'}</button>`}
      </div>
      ${undo ? `<button type="button" class="lv-undo" id="lvUndo">${esc(undo.label)} rückgängig</button>` : ''}
      <div class="lv-marks" id="lvMarks" aria-label="Markieren, mit Uhrzeit">${MARKS.map(([k, l]) =>
        `<button type="button" data-mark="${k}">${esc(l)}${markCount(k) ? ` <small>${markCount(k)}</small>` : ''}</button>`).join('')}</div>
      <div class="lv-rows">
        <div class="lv-row"><span class="k">Stack-Abfrage<small>alle … Minuten</small></span>
          ${segPick('lvEvery', [['0', 'Aus'], ['15', '15'], ['30', '30'], ['60', '60']], String(L.every || 0), 'mini')}</div>
        ${mtt ? '' : `<div class="lv-row"><span class="k">Spieler am Tisch<small>mit Dir</small></span>
          <div class="lv-cnt num" id="lvPlayers"><button type="button" class="m" data-pl="-1" aria-label="Ein Spieler weniger">−</button>
            <b>${seatCount(d)}</b><button type="button" data-pl="1" aria-label="Ein Spieler mehr">+</button></div></div>`}
        <button type="button" class="lv-row" id="lvTable"><span class="k">Tisch</span>
          <span class="v">${opp.length ? opp.length + (opp.length === 1 ? ' Gegner' : ' Gegner') : 'noch leer'}<small>${obs ? obs + (obs === 1 ? ' Beobachtung' : ' Beobachtungen') + ' heute' : 'Beobachtung antippen'}</small></span><i class="chev" aria-hidden="true"></i></button>
        ${mtt ? `<button type="button" class="lv-row" id="lvToggle"><span class="k">Uhr</span><span class="v">${L.running ? 'anhalten' : 'weiterlaufen lassen'}</span><i class="chev" aria-hidden="true"></i></button>` : ''}
        <button type="button" class="lv-row" id="lvEdit"><span class="k">Details</span><span class="v">${esc((mtt ? [d.location] : [d.stakes, d.location]).filter(Boolean).join(', ') || 'ändern')}<small>auch Verwerfen</small></span><i class="chev" aria-hidden="true"></i></button>
      </div>
    </div>`, () => endLive(), mtt ? 'Ausgeschieden' : 'Session beenden');
  sheetKind = 'live';
  sheetLook('bare');
  ctaSet(mtt ? 'Ausgeschieden' : 'Session beenden');
  const again = () => { save(); openLive(); renderLiveBar(); };
  $('#lvEdit').onclick = () => editLiveDetails();
  // Stack jederzeit eintragen, ohne auf die Abfrage zu warten.
  $('#lvStkIn').onclick = () => openStackAsk(false);
  $('#lvHome').onclick = () => closeSheet();
  $('#lvTable').onclick = () => openLiveTable();
  const lb = $('#lvBuyin');
  if (lb) lb.onclick = () => openLiveAmount('total');
  const wk = $('#lvWake');
  if (wk) wk.onclick = () => { L.wake = L.wake === false; save(); wakeSync(); openLive(); };
  wireSeg('lvEvery', (v) => {
    L.every = intNum(v);
    L.nextAsk = L.every ? Date.now() + L.every * 60000 : 0;
    toast(L.every ? 'Stack-Abfrage ' + EVERY_LABEL[L.every] : 'Stack-Abfrage aus');
    save();
  });
  $('#lvStack').onclick = (e) => {
    if (e.target.closest('#lvExact')) { openStackAsk(false); return; }
    const b = e.target.closest('[data-add]'); if (!b) return;
    logStack(L, num(L.stack) + num(b.dataset.add));
    again();
  };
  // Spieler am Tisch: Leute gehen und kommen, die Zahl geht am Tisch zu ändern.
  // Nicht unter die besetzten Plätze, sonst fiele ein Gegner vom Tisch.
  const pl = $('#lvPlayers');
  if (pl) pl.onclick = (e) => {
    const b = e.target.closest('[data-pl]'); if (!b) return;
    const cur = seatCount(d), min = Math.max(2, seatsTaken(d) + 1);
    const n = Math.min(10, Math.max(min, cur + Number(b.dataset.pl)));
    if (n === cur) {
      toast(n >= 10 ? 'Höchstens 10 Spieler' : n === min && min > 2 ? 'Erst einen Gegner unter „Tisch“ vom Platz nehmen' : 'Mindestens 2 Spieler');
      return;
    }
    d.players = n;
    fitSeats(d);
    again();
  };
  const left = $('#lvLeft');
  if (left) left.onclick = (e) => {
    const b = e.target.closest('[data-left]'); if (!b) return;
    L.playersLeft = Math.min(intNum(d.fieldSize) || 9999, Math.max(1, intNum(L.playersLeft) + Number(b.dataset.left)));
    again();
  };
  $('#lvToggle').onclick = () => {
    if (L.running) { L.elapsedMs = elapsed(); L.running = false; }
    else {
      L.lastStart = Date.now(); L.running = true;
      if (L.every) L.nextAsk = Date.now() + L.every * 60000;
    }
    again(); wakeSync();
  };
  // Nachkauf: kurz tippen = wie zuletzt, lange drücken = anderer Betrag.
  const add = $('#lvAdd');
  let lpTimer = null, lpFired = false;
  if (!mtt) {
    add.addEventListener('pointerdown', () => {
      lpFired = false; clearTimeout(lpTimer);
      lpTimer = setTimeout(() => {
        lpFired = true;
        if (navigator.vibrate) { try { navigator.vibrate(30); } catch (e) { /* egal */ } }
        openLiveAmount('rebuy');
      }, 550);
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => add.addEventListener(ev, () => clearTimeout(lpTimer)));
    add.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  add.onclick = () => {
    if (lpFired) { lpFired = false; return; }
    if (mtt) {
      d.entries = Math.max(1, intNum(d.entries) || 1) + 1;
      if (d.startStack) logStack(L, intNum(d.startStack));
      L.undo = { k: 'reentry', t: Date.now(), label: 'Re-entry' };
      toast('Re-entry erfasst');
    } else {
      const v = num(L.lastBuy) || num(d.buyin);
      d.buyin = num(d.buyin) + v;
      logStack(L, num(L.stack) + v);
      L.undo = { k: 'rebuy', v, t: Date.now(), label: 'Nachkauf ' + money(v) };
      toast('Nachkauf ' + money(v) + ' erfasst');
    }
    again();
  };
  const addon = $('#lvAddon');
  if (addon) addon.onclick = () => openLiveAmount('addon');
  const un = $('#lvUndo');
  if (un) un.onclick = () => {
    const u = L.undo; L.undo = null;
    if (u.k === 'rebuy') { d.buyin = Math.max(0, num(d.buyin) - u.v); logStack(L, num(L.stack) - u.v); }
    if (u.k === 'reentry') d.entries = Math.max(1, intNum(d.entries) - 1);
    if (u.k === 'addon') { d.addon = Math.max(0, num(d.addon) - u.v); }
    if (u.k === 'total') d.buyin = u.v;
    toast('Rückgängig gemacht');
    again();
  };
  $('#lvMarks').onclick = (e) => {
    const b = e.target.closest('[data-mark]'); if (!b) return;
    L.marks.push({ t: Date.now(), k: b.dataset.mark });
    toast(MARKS.find((m) => m[0] === b.dataset.mark)[1] + ' markiert, ' + hhmm(Date.now()));
    again();
  };
  wakeSync();
}

/** Gegner am Tisch: antippen öffnet die Beobachtungen. Neue Gegner kommen
    über „Details", dort sitzt der Tisch. */
function openLiveTable() {
  const L = db.live; if (!L) return;
  const opp = (L.data.playerIds || []).map(playerById).filter(Boolean);
  const today = dayKey(new Date());
  openSheet('Tisch', `<div class="wz">
      ${opp.length ? `<div class="lv-rows">${opp.map((p) => {
        const n = (p.notes || []).filter((x) => x.date && dayKey(new Date(x.date)) === today).length;
        return `<button type="button" class="lv-row" data-pid="${p.id}"><span class="k nm">${esc(p.name)}</span>
          <span class="v">${esc(styleLabel(p.style || 'unknown'))}<small>${n ? n + ' heute' : 'Beobachtung antippen'}</small></span><i class="chev" aria-hidden="true"></i></button>`;
      }).join('')}</div>` : wzNote('Noch niemand am Tisch.')}
    </div>`, () => { wiz = { mode: 'live', type: L.type, data: JSON.parse(JSON.stringify(L.data)), live: true, picked: true, idx: 0, ret: false };
      wiz.idx = Math.max(0, wizSteps().indexOf(L.type === 'cash' ? 'table' : 'summary')); wiz.ret = true; openWizPage(); },
    L.type === 'cash' ? 'Plätze ändern' : 'Details');
  sheetKind = 'live';
  sheetLook('wz');
  setSheetBack(openLive);
  $('#sheetCancel').onclick = openLive;
  $('#sheetBody').onclick = (e) => {
    const b = e.target.closest('[data-pid]'); if (b) askPlayerNote(b.dataset.pid, openLiveTable);
  };
}

/** Nachkauf mit eigenem Betrag oder Add-on: Betragswähler statt Tastatur.
    'total' korrigiert das gesamte Buy-in (Nachkauf vergessen oder doppelt);
    der Stack bleibt dabei, wie er ist. */
function openLiveAmount(kind) {
  const L = db.live; if (!L) return;
  const d = L.data;
  if (kind === 'total') {
    const old = num(d.buyin), step = num(L.lastBuy) || old || 20;
    openSheet('Buy-in gesamt', `<div class="wz">
        ${amtPick('f_live', old, { presets: [[old - step, '−1 Nachkauf'], [old, 'jetzt'], [old + step, '+1 Nachkauf']].filter((p) => p[0] > 0),
          steps: amtSteps(step), chips: amtChips(step), min: 1 })}
      </div>`, () => {
      const v = amtValue('f_live');
      if (!v) { toast('Betrag fehlt'); return; }
      if (v !== old) {
        d.buyin = v;
        L.undo = { k: 'total', v: old, t: Date.now(), label: 'Buy-in ' + money(v) };
        toast('Buy-in gesamt ' + money(v));
      }
      save(); openLive(); renderLiveBar();
    }, 'Übernehmen');
    sheetKind = 'live';
    sheetLook('wz');
    ctaSet('Übernehmen', 'ok');
    setSheetBack(openLive);
    $('#sheetCancel').onclick = openLive;
    wireAmt('f_live', (v) => 'Stand danach ' + signed(num(L.stack) - v));
    kbdToFoot();
    return;
  }
  const base = kind === 'addon' ? (num(L.lastAddon) || num(d.buyin) || 10) : (num(L.lastBuy) || num(d.buyin) || 20);
  openSheet(kind === 'addon' ? 'Add-on' : 'Nachkauf', `<div class="wz">
      ${amtPick('f_live', base, { presets: [[base / 2, ''], [base, 'wie zuletzt'], [base * 2, '']].filter((p) => p[0] > 0),
        steps: amtSteps(base), chips: amtChips(base) })}
    </div>`, () => {
    const v = amtValue('f_live');
    if (!v) { toast('Betrag fehlt'); return; }
    if (kind === 'addon') {
      d.addon = num(d.addon) + v; L.lastAddon = v;
      L.undo = { k: 'addon', v, t: Date.now(), label: 'Add-on ' + money(v) };
      toast('Add-on ' + money(v) + ' erfasst');
    } else {
      d.buyin = num(d.buyin) + v; L.lastBuy = v;
      logStack(L, num(L.stack) + v);
      L.undo = { k: 'rebuy', v, t: Date.now(), label: 'Nachkauf ' + money(v) };
      toast('Nachkauf ' + money(v) + ' erfasst');
    }
    save(); openLive(); renderLiveBar();
  }, 'Hinzufügen');
  sheetKind = 'live';
  sheetLook('wz');
  ctaSet('Hinzufügen', 'ok');
  setSheetBack(openLive);
  $('#sheetCancel').onclick = openLive;
  wireAmt('f_live');
  kbdToFoot();
}

/* ── Stack-Abfrage ──────────────────────────────────────────────
   Im gewählten Takt fragt die App nach dem Stack, im Vollbild und mit
   kurzem Vibrieren. Das geht nur, solange sie offen ist: eine Web-App
   ohne Server kann im Hintergrund keine Benachrichtigung planen. Beim
   Zurückkommen kommt die fällige Frage deshalb sofort. Das rote X lässt
   die Frage diesmal aus. */
function openStackAsk(timed) {
  const L = db.live; if (!L) return;
  const mtt = L.type === 'mtt';
  const cur = num(L.stack);
  // Ein gespeicherter Stack startet den Takt neu, auch ohne Abfrage:
  // wer gerade eingetragen hat, soll nicht Minuten später wieder gefragt werden.
  const done = (saved) => {
    if ((timed || saved) && L.every) L.nextAsk = Date.now() + L.every * 60000;
    save(); openLive(); renderLiveBar();
  };
  const last = L.stackLog && L.stackLog.length ? L.stackLog[L.stackLog.length - 1] : null;
  const now = Date.now();
  const since = last ? Math.max(1, Math.round((now - last.t) / 60000)) : 0;
  openSheet('Stack-Abfrage', `<div class="wz sq">
      <div class="sq-meta num">${timed ? hhmm(now) + (since ? ', seit ' + since + ' Min' : '') + (L.every ? ', nächste um ' + hhmm(now + L.every * 60000) : '')
        : last ? 'Letzter Wert ' + esc(liveFmt(L, last.v)) + ' um ' + hhmm(last.t) : ''}</div>
      ${amtPick('f_stackq', cur, { unit: mtt ? 'chips' : 'eur', pad: true })}
    </div>`, () => { logStack(L, amtValue('f_stackq')); done(true); }, 'Stack speichern');
  sheetKind = 'live';
  sheetLook('wz');
  ctaSet('Stack speichern');
  $('#sheetCancel').onclick = done;
  if (!timed) setSheetBack(openLive);
  const bb = num(L.data.bb);
  wireAmt('f_stackq', (v) => {
    if (mtt) return '';
    const inv = invested(Object.assign({ type: L.type }, L.data));
    return [bb && v ? nf0.format(v / bb) + ' BB' : '', 'Stand ' + signed(v - inv)].filter(Boolean).join(', ');
  });
  if (timed) {
    footExtra('<button type="button" class="foot-link" id="lvSame">Unverändert</button>');
    $('#lvSame').onclick = () => { logStack(L, cur); done(true); };
  }
  if (timed && navigator.vibrate) { try { navigator.vibrate([120, 80, 120]); } catch (e) { /* egal */ } }
}
/** Fällig? Nur fragen, wenn nichts anderes offen ist als der Tisch. */
function checkStackAsk() {
  const L = db.live;
  if (!L || !L.running || !L.every || !L.nextAsk || document.hidden) return;
  if (Date.now() < L.nextAsk) return;
  const open = !$('#sheet').classList.contains('hidden');
  if (open && !$('#lvPage')) return;
  openStackAsk(true);
}

/** Ort, Stakes, Buy-in, Gegner & Notizen ändern, während die Uhr läuft.
    Die Dauer bleibt außen vor — die kommt aus dem Timer. */
function editLiveDetails() {
  const L = db.live; if (!L) return;
  wiz = { mode: 'live', type: L.type, data: JSON.parse(JSON.stringify(L.data)), live: true, picked: true, idx: 0, ret: false };
  wiz.idx = wizSteps().indexOf('summary');
  openWizPage();
}

/** Beenden: Cash-out bzw. Ergebnis per Betragswähler, vorbelegt mit dem
    letzten Stack bzw. dem Platz aus „Spieler übrig". */
function endLive() {
  const L = db.live; if (!L) return;
  const d = Object.assign({}, L.data, {
    date: L.startedAt,
    durationMin: Math.round(elapsed() / 60000),
    stack: L.stack,
    playersLeft: L.type === 'mtt' ? L.playersLeft : undefined,
  });
  if (L.type === 'mtt' && !d.place && L.playersLeft) d.place = L.playersLeft;
  delete d.seatMap;
  // Was am Tisch markiert wurde, steht in der Notiz schon ausgewählt.
  const MARK_TAG = { bigpot: 'Big Pot', badbeat: 'Bad Beat', tilt: 'Tilt' };
  d.tags = [...new Set((d.tags || []).concat((L.marks || []).map((m) => MARK_TAG[m.k]).filter(Boolean)))];
  wiz = { mode: 'finish', type: L.type, data: d, live: true, picked: true, idx: 0, ret: false };
  openWizPage();
}

setInterval(() => {
  if (!db.live || !db.live.running) return;
  renderLiveBar();
  const c = $('#lvClock'); if (c) c.textContent = fmtClock(elapsed());
  checkStackAsk();
}, 1000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkStackAsk(); wakeSync(); });
// Android meldet die Rückkehr aus dem Hintergrund nicht immer über
// visibilitychange (eingefrorene oder neu geladene Seite): hier auch fragen.
window.addEventListener('pageshow', () => checkStackAsk());
window.addEventListener('focus', () => checkStackAsk());
document.addEventListener('resume', () => checkStackAsk());

/* ── Bankroll-Detail & Ein-/Auszahlungen ────────────────────── */
/* Ein- und Auszahlung ohne Tastatur: Richtung als Segment, Betrag über
   Vorgaben (Ziffernblock nur bei Bedarf), Grund als Chip. Der Grund landet
   wie bisher in t.note, alte Buchungen mit Freitext bleiben lesbar. */
const TX_REASONS = ['Aufgefüllt', 'Gewinn abgehoben', 'Rakeback', 'Bonus'];
const TX_DEFAULT = { in: 'Aufgefüllt', out: 'Gewinn abgehoben' };

function openBankroll(k) {
  const list = [...txnsOf(k)].sort((a, b) => new Date(b.date) - new Date(a.date));
  const now = bankroll(k);
  openSheet(TYPES[k].label + ' Bankroll', `
    ${segPick('tx_dir', [['in', 'Einzahlung'], ['out', 'Auszahlung']], 'in')}
    ${amtPick('tx_amt', 100, { presets: [[50, ''], [100, ''], [200, ''], [500, '']] })}
    <div class="r4-lbl">Grund</div>
    <div class="chippick flow" id="tx_why">${TX_REASONS.map((r) =>
      `<button type="button" data-why="${esc(r)}"${r === TX_DEFAULT.in ? ' class="on"' : ''}>${esc(r)}</button>`).join('')}</div>

    <div class="r4-lbl">Buchungen</div>
    <p class="r4-note" style="margin-top:0">Jetzt ${money(now)}: ${signed(totalProfit(k))} aus ${plural(sessionsOf(k).length, 'Session', 'Sessions')},
      ${signed(txnsOf(k).reduce((a, t) => a + num(t.amount), 0))} aus Ein- und Auszahlungen.</p>
    <div class="bd r4-rows">${list.length ? list.map((t) => `<div class="bd-row">
        <span>${esc(t.note || 'Buchung')}</span>
        <span class="c">${fmtDate(t.date)}</span>
        <span class="v ${cls(num(t.amount))}">${signed(num(t.amount))}
          <button class="link" data-txdel="${t.id}" style="padding:6px 4px 6px 12px" aria-label="Buchung löschen">✕</button></span>
      </div>`).join('') : '<div class="empty" style="padding:14px">Keine Buchungen</div>'}</div>
  `, () => {
    const a = amtValue('tx_amt'), out = segVal('tx_dir') === 'out';
    if (!a) { toast('Betrag fehlt'); return; }
    const why = $('#tx_why button.on');
    db.txns.push({ id: uid(), type: k, date: new Date().toISOString(), amount: (out ? -1 : 1) * Math.abs(a),
      note: why ? why.dataset.why : (out ? 'Auszahlung' : 'Einzahlung') });
    save(); openBankroll(k); render(); toast(out ? 'Auszahlung gebucht' : 'Einzahlung gebucht');
  }, '100 € einzahlen');
  sheetKind = 'bankroll:' + k;

  // Hauptknopf und Zeile unter dem Betrag nennen vorher, was passiert.
  const refresh = () => {
    const v = amtValue('tx_amt'), out = segVal('tx_dir') === 'out';
    $('#sheetSave').textContent = v ? `${money(v)} ${out ? 'auszahlen' : 'einzahlen'}` : (out ? 'Auszahlen' : 'Einzahlen');
  };
  wireAmt('tx_amt', (v) => `Bankroll danach ${money(now + (segVal('tx_dir') === 'out' ? -v : v))}`, refresh);
  wireSeg('tx_dir', (dir) => {
    // Der vorgewählte Grund passt nur zu einer Richtung, also mitwechseln.
    const on = $('#tx_why button.on'), other = dir === 'out' ? TX_DEFAULT.in : TX_DEFAULT.out;
    if (!on || on.dataset.why === other) {
      $$('#tx_why button').forEach((b) => b.classList.toggle('on', b.dataset.why === TX_DEFAULT[dir]));
    }
    // Zeile „Bankroll danach“ hängt an der Richtung; amtRefresh gehört zum
    // Betragswähler, der gerade umgebaut wird, deshalb nur falls vorhanden.
    if (typeof amtRefresh === 'function') amtRefresh('tx_amt'); else refresh();
  });
  $('#tx_why').onclick = (e) => {
    const b = e.target.closest('[data-why]'); if (!b) return;
    const was = b.classList.contains('on');
    $$('#tx_why button').forEach((x) => x.classList.remove('on'));
    if (!was) b.classList.add('on');
  };
  refresh();
  $('#sheetBody').onclick = (e) => {
    const b = e.target.closest('[data-txdel]'); if (!b) return;
    // Ein Tipp auf das kleine ✕ passiert leicht aus Versehen — und weg wäre
    // die Buchung ohne Rückweg. Deshalb wie bei Sessions erst nachfragen.
    const t = db.txns.find((x) => x.id === b.dataset.txdel); if (!t) return;
    askSheet('Buchung löschen', `${signed(num(t.amount))}, ${t.note || 'Buchung'}, ${fmtDate(t.date)}`, 'Löschen', () => {
      db.txns = db.txns.filter((x) => x.id !== t.id);
      save(); openBankroll(k); render(); toast('Buchung gelöscht');
    }, () => openBankroll(k), true);
  };
}

/* ── Start-Bankroll ─────────────────────────────────────────── */
const startTxn = (k) => db.txns.find((t) => t.kind === 'start' && t.type === k);

/** Anfangsstand je Bereich. Wird als normale Buchung abgelegt, damit die
    Bankroll-Rechnung unverändert bleibt — nur mit `kind:'start'` markiert,
    um sie später wieder ersetzen zu können. */
function openStartBankroll(first) {
  const others = [...db.sessions, ...db.txns.filter((t) => t.kind !== 'start')];
  const earliest = others.map((x) => +new Date(x.date)).sort((a, b) => a - b)[0];
  const ex = TYPE_KEYS.map(startTxn).find(Boolean);
  // Der Stichtag muss vor dem ersten Eintrag liegen, sonst springt die Kurve.
  const d0 = ex ? new Date(ex.date) : earliest ? new Date(earliest - 60000) : new Date();

  openSheet('Start-Bankroll', `
    <p class="hint" style="margin-bottom:14px">Womit fängst Du an? Der Betrag wird als
      erste Buchung abgelegt, Deine Sessions rechnen ab da weiter. Lässt sich jederzeit
      in den Einstellungen ändern.</p>
    <label>Stichtag<input id="sb_date" type="datetime-local" value="${localISO(d0)}"></label>
    <div class="form-grid" style="margin-top:12px">
      ${TYPE_KEYS.map((k) => `<label>${TYPES[k].label} (€)
        <input id="sb_${k}" type="text" inputmode="decimal" autocomplete="off" placeholder="0"
          value="${startTxn(k) ? commaNum(num(startTxn(k).amount)) : ''}"></label>`).join('')}
    </div>
    <div class="hint" style="margin-top:10px">Leer lassen heißt: bei null anfangen.<br>
      Alles bleibt auf diesem Gerät — kein Konto, keine Cloud, niemand sieht Deine Zahlen.</div>
    ${first ? '<button class="btn btn-block" id="sbSkip" style="margin-top:20px">Später</button>' : ''}
  `, () => {
    const date = new Date($('#sb_date').value || Date.now()).toISOString();
    db.txns = db.txns.filter((t) => t.kind !== 'start');
    TYPE_KEYS.forEach((k) => {
      const a = num($('#sb_' + k).value);
      if (a) db.txns.push({ id: uid(), type: k, kind: 'start', date, amount: a, note: 'Start-Bankroll' });
    });
    db.setup = true;
    save(); closeSheet(); render(); toast('Start-Bankroll gesetzt');
  }, 'Übernehmen');

  const skip = $('#sbSkip');
  if (skip) skip.onclick = () => { db.setup = true; save(); closeSheet(); };
}

/* ── Einstellungen ──────────────────────────────────────────────
   Seit 3.0 eine Übersicht mit Gruppen statt eines langen Blatts. Jede
   Zeile nennt rechts den aktuellen Wert und öffnet eine Unterseite; der
   Zurück-Pfeil führt von dort wieder zur Übersicht. Was sich antippen
   lässt (Design, Farbschema, Stack-Abfrage, Tags), gilt sofort. Nur
   Unterseiten mit Eingaben haben einen Sichern-Knopf.
   sheetKind 'settings' bzw. 'settings:<seite>' → restoreSheet() öffnet
   nach einem Neuladen dieselbe Seite wieder. */

/* Lucide-Symbole (ISC), nur die Pfade. */
const SET_IC = {
  design: '<circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/>',
  theme: '<circle cx="12" cy="12" r="10"/><path d="M12 18a6 6 0 0 0 0-12v12z"/>',
  defaults: '<line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/><line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/>',
  stack: '<line x1="10" x2="14" y1="2" y2="2"/><line x1="12" x2="15" y1="14" y2="11"/><circle cx="12" cy="14" r="8"/>',
  templates: '<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>',
  tags: '<path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/>',
  styles: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  traits: '<path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>',
  bankroll: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
  recap: '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
  play: '<polygon points="6 3 20 12 6 21 6 3"/>',
  backup: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>',
  csv: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/>',
  wipe: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>',
  update: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  about: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" x2="4" y1="22" y2="15"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  chev: '<path d="m9 18 6-6-6-6"/>',
};
const setIcon = (k, c) => `<svg class="${c || 'set-ic'}" viewBox="0 0 24 24" fill="none" stroke="currentColor"
  stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SET_IC[k]}</svg>`;

/* Titel der Unterseiten. Die Reihenfolge der Übersicht steht in settingsMenu(). */
const SET_TITLES = {
  design: 'Design', theme: 'Farbschema', defaults: 'Standardwerte', stack: 'Stack-Abfrage',
  tags: 'Session-Tags', styles: 'Spielertypen', traits: 'Gegner-Merkmale',
  bankroll: 'Bankroll', recap: 'Rückblicke', backup: 'Backup', csv: 'Aus anderem Tracker',
  about: 'Über die App',
};
const STACK_OPTS = [[0, 'Aus'], [15, 'Alle 15 Minuten'], [30, 'Alle 30 Minuten'], [60, 'Jede Stunde']];

/** Eine Zeile der Übersicht: Symbol, Name, Wert rechts, Pfeil. */
function setRow(k, label, value, o) {
  o = o || {};
  const attr = o.attr || `data-set-page="${k}"`;
  return `<button type="button" class="set-row${o.danger ? ' danger' : ''}" ${attr}>
      ${setIcon(o.icon || k)}
      <span class="set-l">${esc(label)}</span>
      ${value != null && value !== '' ? `<span class="set-v">${esc(value)}</span>` : ''}
      ${o.noChev ? '' : setIcon('chev', 'set-chev')}
    </button>`;
}
const setGroup = (title, rows) =>
  `${title ? `<div class="set-gt">${esc(title)}</div>` : ''}<div class="set-group">${rows.join('')}</div>`;

/** Wie lange das letzte Backup her ist, für die Übersicht. */
function backupAgo() {
  if (!db.lastBackup) return 'noch nie';
  const d = Math.floor((Date.now() - new Date(db.lastBackup)) / 864e5);
  return d <= 0 ? 'heute' : d === 1 ? 'gestern' : `vor ${d} Tagen`;
}

/** Einstieg: ohne Argument die Übersicht, sonst direkt eine Unterseite. */
function openSettings(page) {
  if (page && SET_PAGES[page]) { SET_PAGES[page](); sheetKind = 'settings:' + page; return; }
  settingsMenu();
}

function settingsMenu() {
  const def = db.defaults;
  const years = wrYears();
  const classic = db.ui === 'classic';
  openSheet('Einstellungen', `<div class="set">
    ${setGroup('Darstellung', [
      setRow('design', 'Design', UIS[db.ui].label),
      setRow('theme', 'Farbschema', classic ? THEMES[db.theme].label : 'vom Design'),
    ])}
    ${setGroup('Neue Sessions', [
      setRow('defaults', 'Standardwerte', `${TYPES[def.type].label}, ${money(def.buyin)}`),
      setRow('stack', 'Stack-Abfrage', def.stackEvery ? `${def.stackEvery} Min` : 'Aus'),
      setRow('templates', 'Vorlagen', String(db.templates.length), { attr: 'data-set-act="templates"' }),
      setRow('tags', 'Session-Tags', String(db.tags.length)),
    ])}
    ${setGroup('Gegner', [
      setRow('styles', 'Spielertypen', String(P_STYLE_KEYS.length)),
      setRow('traits', 'Merkmale', String(db.playerTags.length)),
    ])}
    ${setGroup('Geld und Rückblick', [
      setRow('bankroll', 'Bankroll', money(bankroll('all'))),
      setRow('recap', 'Rückblicke', years.length ? 'Wrapped ' + years[0] : 'noch keiner'),
    ])}
    ${setGroup('Daten', [
      setRow('backup', 'Backup', backupAgo()),
      setRow('csv', 'Aus anderem Tracker', ''),
    ])}
    ${setGroup('App', [
      setRow('update', 'Nach Update suchen', APP_VERSION, { attr: 'data-set-act="update"', noChev: true }),
      setRow('about', 'Über die App', ''),
    ])}
    ${setGroup('', [
      setRow('wipe', 'Alle Daten löschen', '', { attr: 'data-set-act="wipe"', danger: true, noChev: true }),
    ])}
    <p class="credit">Gebaut von Kilian</p>
  </div>`, null);
  sheetKind = 'settings';
  $('#sheetBody').onclick = (e) => {
    const p = e.target.closest('[data-set-page]');
    if (p) { openSettings(p.dataset.setPage); return; }
    const a = e.target.closest('[data-set-act]'); if (!a) return;
    const act = a.dataset.setAct;
    if (act === 'templates') openTemplates(() => openSettings());
    if (act === 'update') checkForUpdate();
    if (act === 'wipe') askWipe();
  };
}

/** Unterseite öffnen: Zurück-Pfeil zur Übersicht, X schließt alles. */
function setPage(page, html, saveFn, saveLabel) {
  openSheet(SET_TITLES[page], `<div class="set">${html}</div>`, saveFn, saveLabel);
  setSheetBack(() => openSettings());
}
const setNote = (t) => `<p class="set-note">${t}</p>`;

/** Auswahlliste mit Haken, greift sofort. */
const setOpts = (id, opts, cur) => `<div class="set-group" id="${id}">${opts.map(([v, l, sub]) =>
  `<button type="button" class="set-row set-opt${String(v) === String(cur) ? ' on' : ''}" data-val="${esc(v)}">
     <span class="set-l">${esc(l)}${sub ? `<small>${esc(sub)}</small>` : ''}</span>${setIcon('check', 'set-check')}
   </button>`).join('')}</div>`;

/** Karten mit Vorschau, wie bisher; `kind` 'ui' oder 'th'. */
function lookCards(kind) {
  const keys = kind === 'ui' ? UI_KEYS : THEME_KEYS, src = kind === 'ui' ? UIS : THEMES;
  const cur = kind === 'ui' ? db.ui : db.theme;
  return `<div class="themes" id="${kind}Pick">${keys.map((k) => `
    <button class="theme-card${cur === k ? ' on' : ''}" data-look="${k}">
      <span class="tprev ${kind === 'ui' ? 'u' : 't'}-${k}">
        <span class="tp-t"></span><span class="tp-s"></span><span class="tp-a"></span>
        <span class="tp-c"></span><span class="tp-b"></span>
      </span>
      <span class="theme-name"><span class="n">${esc(src[k].label)}</span><span class="d">${esc(src[k].note)}</span></span>
    </button>`).join('')}</div>`;
}

const SET_PAGES = {
  design() {
    setPage('design', `${setNote('Klassisch ist das bisherige Design mit wählbarem Farbschema. Die anderen bringen eigene Farben, Schrift und Übersicht mit. Deine Daten bleiben gleich.')}
      ${lookCards('ui')}`);
    $('#uiPick').onclick = (e) => {
      const b = e.target.closest('[data-look]'); if (!b) return;
      applyUi(b.dataset.look); save();
      $$('.theme-card', $('#uiPick')).forEach((c) => c.classList.toggle('on', c === b));
      if (view === 'home') $('#viewTitle').textContent = db.ui === 'classic' ? TITLES.home : '';
      render();
    };
  },

  theme() {
    if (db.ui !== 'classic') {
      setPage('theme', `${setNote(`Das Design „${esc(UIS[db.ui].label)}“ bringt eigene Farben mit. Farbschemata gibt es nur im Design Klassisch.`)}
        <button class="btn btn-block" id="setToClassic">Zu Klassisch wechseln</button>`);
      $('#setToClassic').onclick = () => { applyUi('classic'); save(); render(); openSettings('theme'); };
      return;
    }
    setPage('theme', `${setNote('Tippe ein Farbschema an. Es greift sofort, auch für die untere Leiste.')}${lookCards('th')}`);
    $('#thPick').onclick = (e) => {
      const b = e.target.closest('[data-look]'); if (!b) return;
      applyTheme(b.dataset.look); save();
      $$('.theme-card', $('#thPick')).forEach((c) => c.classList.toggle('on', c === b));
    };
  },

  defaults() {
    const d = db.defaults;
    setPage('defaults', `${setNote('Damit ist „Neue Session“ vorbelegt. Bei jeder Session lässt es sich weiter ändern.')}
      <div class="form-grid">
        ${segField('setDefType', 'Bereich', TYPE_KEYS.map((k) => [k, TYPES[k].label]), d.type)}
        ${pickField('setDefStakes', 'Stakes (Cash Game)', knownStakes(), d.stakes, 'Andere Stakes')}
      </div>
      <div class="set-gt">Buy-in Cash Game</div>
      ${amtPick('setDefBuyin', d.buyin, { presets: [[10, ''], [20, ''], [30, ''], [50, '']], steps: [-5, 5], min: 1, labels: false })}
      <div class="form-grid" style="margin-top:14px">
        ${TYPE_KEYS.map((k) => pickField('setDefLoc_' + k, 'Ort ' + TYPES[k].label,
          knownLocations(k), d.location[k], 'Neuer Ort')).join('')}
      </div>`, () => {
      d.type = readPick('setDefType') || d.type;
      d.stakes = readPick('setDefStakes');
      rememberStakes(d.stakes);
      if (amtValue('setDefBuyin') > 0) d.buyin = amtValue('setDefBuyin');
      TYPE_KEYS.forEach((k) => {
        const loc = readPick('setDefLoc_' + k);
        d.location[k] = loc;
        rememberLocation(k, loc);
      });
      save(); render(); openSettings(); toast('Standardwerte gespeichert');
    });
    wireSegField('setDefType');
    wirePick('setDefStakes');
    TYPE_KEYS.forEach((k) => wirePick('setDefLoc_' + k));
    wireAmt('setDefBuyin', null, null);
  },

  stack() {
    setPage('stack', `${setNote('Wie oft eine laufende Session nach Deinem Stack fragt. Gilt für neue Sessions, im Live-Bildschirm und in Vorlagen lässt es sich einzeln ändern.')}
      ${setOpts('setStack', STACK_OPTS, db.defaults.stackEvery)}`);
    $('#setStack').onclick = (e) => {
      const b = e.target.closest('[data-val]'); if (!b) return;
      db.defaults.stackEvery = Number(b.dataset.val) || 0; save();
      $$('.set-opt', $('#setStack')).forEach((x) => x.classList.toggle('on', x === b));
    };
  },

  tags() { tagEditor('tags', 'tags', 'Bausteine für die Notiz einer Session. Sie dienen zugleich als Filter in der Statistik.', 'Tag'); },
  traits() { tagEditor('traits', 'playerTags', 'Bausteine für Gegner-Notizen, z. B. „Callt zu viel“. Sie erscheinen beim Beobachten am Tisch.', 'Merkmal'); },

  styles() {
    setPage('styles', `${setNote('Benenne die Typen so, wie Du sie im Kopf hast. Vergebene Einschätzungen bleiben erhalten.')}
      <div class="set-group">
        ${P_STYLE_KEYS.map((k) => `<label class="set-field"><span>${esc(P_STYLES[k].label)}</span>
          <input id="setStyle_${k}" value="${esc(styleLabel(k))}" placeholder="${esc(P_STYLES[k].label)}" autocomplete="off" enterkeyhint="next"></label>`).join('')}
      </div>
      <button class="btn btn-block" id="btnStyleReset" style="margin-top:14px">Namen zurücksetzen</button>
      ${setNote('Links steht der vorgegebene Name. Ein leeres Feld nimmt wieder ihn.')}`, () => {
      // Leeres Feld heißt „wieder den vorgegebenen Namen benutzen".
      db.styleNames = {};
      P_STYLE_KEYS.forEach((k) => {
        const v = $('#setStyle_' + k).value.trim();
        if (v && v !== P_STYLES[k].label) db.styleNames[k] = v;
      });
      save(); render(); openSettings(); toast('Spielertypen gespeichert');
    });
    $('#btnStyleReset').onclick = () => {
      P_STYLE_KEYS.forEach((k) => { $('#setStyle_' + k).value = P_STYLES[k].label; });
      toast('Zurückgesetzt, noch sichern');
    };
  },

  bankroll() {
    const st = TYPE_KEYS.reduce((a, k) => a + (startTxn(k) ? num(startTxn(k).amount) : 0), 0);
    setPage('bankroll', `${setNote('Ein- und Auszahlungen außerhalb einer Session, z. B. Nachschuss oder Entnahme. Tippe einen Bereich an.')}
      <div class="set-group">${TYPE_KEYS.map((k) =>
        setRow('bankroll', TYPES[k].label, money(bankroll(k)), { attr: `data-roll="${k}"` })).join('')}</div>
      <div class="set-gt">Anfang</div>
      <div class="set-group">${setRow('flag', 'Start-Bankroll', st ? money(st) : 'nicht gesetzt', { attr: 'data-start' })}</div>
      ${setNote('Der Betrag, den Du hattest, bevor Du mit dem Tracken angefangen hast.')}`);
    $('#sheetBody').onclick = (e) => {
      const r = e.target.closest('[data-roll]');
      if (r) { openBankroll(r.dataset.roll); setSheetBack(() => openSettings('bankroll')); return; }
      if (e.target.closest('[data-start]')) { openStartBankroll(false); setSheetBack(() => openSettings('bankroll')); }
    };
  },

  recap() {
    const years = wrYears();
    const nowY = wrYear();
    // Im Dezember fehlt nur noch eine Session in diesem Jahr, sonst das Datum.
    const soon = wrSeason() ? `Wrapped ${nowY} erscheint, sobald Du in diesem Jahr eine Session erfasst hast.`
      : `Wrapped ${nowY} erscheint am 1. Dezember.`;
    setPage('recap', `${setNote('Dein Pokerjahr als Story. Jedes abgeschlossene Jahr bleibt hier abrufbar, das laufende kommt ab dem 1. Dezember dazu.')}
      ${years.length ? `<div class="set-group">${years.map((y) => {
        const n = wrSessions(y).length, p = wrSessions(y).reduce((a, s) => a + profit(s), 0);
        return `<button type="button" class="set-row set-wr" data-wr-open="${y}">
          <span class="set-wr-y num">${y}</span>
          <span class="set-l">Wrapped ${y}<small>${plural(n, 'Session', 'Sessions')}, <span class="${cls(p)}">${signed(p)}</span></small></span>
          <span class="set-wr-go">${setIcon('play', 'set-ic')}</span>
        </button>`;
      }).join('')}</div>`
      : `<div class="set-group"><div class="set-empty">Noch kein Rückblick. ${soon}</div></div>`}
      ${years.length && !years.includes(nowY) ? setNote(soon) : ''}`);
  },

  backup() {
    setPage('backup', `
      <div class="set-group"><div class="set-kv"><span>Letztes Backup</span><b>${db.lastBackup ? esc(dfLong.format(new Date(db.lastBackup))) : 'noch nie'}</b></div></div>
      ${setNote('Deine Daten liegen nur in diesem Browser. Speichere regelmäßig ein Backup, z. B. in Google Drive. Die Datei enthält alles: Sessions, Buchungen, Gegner mit Notizen, Vorlagen, Tags, Orte, Standardwerte, Design und eine laufende Session.')}
      <div class="btn-row">
        <button class="btn btn-primary" id="btnExport">Backup speichern</button>
        <button class="btn" id="btnImport">Backup laden</button>
      </div>
      <input type="file" id="fileImport" accept="application/json,.json" class="hidden">
      ${setNote('Laden ersetzt die jetzigen Daten. Vorher zeigt die App, was in der Datei steckt.')}`);
    $('#btnExport').onclick = () => { exportBackup(); openSettings('backup'); };
    $('#btnImport').onclick = () => $('#fileImport').click();
    $('#fileImport').onchange = (e) => importBackup(e.target.files[0]);
  },

  csv() {
    setPage('csv', `${setNote('CSV mit den Spalten <b>start;end;breakMinutes;location;currency;expenses;profit</b>. Die Sessions werden ergänzt, nichts wird überschrieben. Vor dem Import zeigt die App eine Vorschau.')}
      <button class="btn btn-primary btn-block" id="btnCsv">CSV-Datei wählen</button>
      <input type="file" id="fileCsv" accept="text/csv,.csv" class="hidden">`);
    $('#btnCsv').onclick = () => $('#fileCsv').click();
    $('#fileCsv').onchange = (e) => readCsv(e.target.files[0]);
  },

  about() {
    setPage('about', `<div class="set-group">
        <div class="set-kv"><span>Sessions</span><b class="num">${db.sessions.length}</b></div>
        <div class="set-kv"><span>Buchungen</span><b class="num">${db.txns.length}</b></div>
        <div class="set-kv"><span>Gegner</span><b class="num">${db.players.length} <small>${plural(db.players.reduce((a, p) => a + p.notes.length, 0), 'Notiz', 'Notizen')}</small></b></div>
        <div class="set-kv"><span>Speicher</span><b class="num">${nf0.format(new Blob([JSON.stringify(db)]).size / 1024)} KB</b></div>
      </div>
      <div class="set-gt">Version</div>
      <div class="set-group">
        <div class="set-kv" id="verRow"><span>Version</span><b class="num">${APP_VERSION}</b></div>
        <div class="set-kv"><span>Offline-Cache</span><b id="swState">…</b></div>
      </div>
      <button class="btn btn-block" id="btnUpdate" style="margin-top:14px">Nach Update suchen</button>
      <p class="credit">Gebaut von Kilian</p>`);
    showSwState();
    $('#btnUpdate').onclick = checkForUpdate;
  },
};

/** Liste aus Bausteinen (Session-Tags, Gegner-Merkmale): Antippen entfernt
    nach Rückfrage, Hinzufügen fragt den Namen ab. Greift sofort. */
function tagEditor(page, field, note, word) {
  const list = db[field];
  setPage(page, `${setNote(note)}
    <div class="set-tags" id="setTagList">${list.map((t, i) =>
      `<button type="button" class="set-tag" data-i="${i}" aria-label="${esc(t)} entfernen">${esc(t)}<span aria-hidden="true">×</span></button>`).join('')}
      <button type="button" class="set-tag add" id="setTagAdd">+ ${esc(word)}</button>
    </div>
    ${setNote('Antippen entfernt einen Baustein. Bereits erfasste Sessions und Notizen behalten ihn.')}`);
  sheetKind = 'settings:' + page;
  $('#setTagList').onclick = (e) => {
    if (e.target.closest('#setTagAdd')) {
      askText(word + ' hinzufügen', 'Name', { okLabel: 'Hinzufügen' }, (v) => {
        v = v.trim();
        if (v && !list.includes(v)) { list.push(v); save(); }
        openSettings(page);
      }, () => openSettings(page));
      return;
    }
    const b = e.target.closest('[data-i]'); if (!b) return;
    const t = list[+b.dataset.i];
    askSheet(word + ' entfernen', `„${t}“ verschwindet aus der Auswahl.`, 'Entfernen', () => {
      db[field] = db[field].filter((x) => x !== t);
      save(); openSettings(page); toast(word + ' entfernt');
    }, () => openSettings(page), true);
  };
}

function askWipe() {
  askSheet('Alle Daten löschen',
    `${plural(db.sessions.length, 'Session', 'Sessions')}, ${plural(db.txns.length, 'Buchung', 'Buchungen')} `
    + `und ${plural(db.players.length, 'Gegner-Profil', 'Gegner-Profile')} werden gelöscht. `
    + 'Das lässt sich nicht rückgängig machen. Speichere vorher ein Backup.',
    'Alles löschen', () => {
      db.sessions = []; db.txns = []; db.live = null; db.players = []; db.setup = false;
      // Orte und Stakes stammen aus genau diesen Sessions, die Vorbelegung
      // zeigte sonst auf etwas, das es nicht mehr gibt.
      db.locations = { cash: [], mtt: [], casino: [] };
      db.stakesList = [];
      db.defaults.stakes = '';
      db.defaults.location = { cash: '', mtt: '', casino: '' };
      save(); closeSheet(); render(); toast('Alle Daten gelöscht');
    }, () => openSettings(), true);
}

/** Was alles in einem Datensatz steckt — für die Bestätigung beim Import und
    die Rückmeldung beim Export. */
function contentSummary(d) {
  const notes = (d.players || []).reduce((a, p) => a + (p.notes || []).length, 0);
  const bits = [
    plural((d.sessions || []).length, 'Session', 'Sessions'),
    plural((d.txns || []).length, 'Buchung', 'Buchungen'),
    plural((d.players || []).length, 'Gegner', 'Gegner'),
  ];
  if (notes) bits.push(plural(notes, 'Notiz', 'Notizen'));
  if (d.live) bits.push('eine laufende Session');
  return bits.join(', ');
}

function exportBackup() {
  // Vor dem Serialisieren setzen, damit der Stand auch im Backup selbst steht.
  db.lastBackup = new Date().toISOString();
  db.lastBackupCount = db.sessions.length + db.txns.length;
  db.snoozeBackup = 0;
  save();
  /* Der gesamte Datensatz wandert unverändert in die Datei — Sessions,
     Buchungen, Gegner mit Notizen, Tags, Merkmale, Orte, Stakes,
     Spielertyp-Namen, Standardwerte, Theme und eine laufende Session.
     `meta` steht nur als Kopfzeile davor und wird beim Import wieder
     entfernt (siehe normalize), damit es nicht in die Daten wandert. */
  const payload = Object.assign({
    meta: {
      app: 'Pokertracker',
      appVersion: APP_VERSION,
      format: db.v,
      exported: db.lastBackup,
      contains: contentSummary(db),
    },
  }, db);
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `pokertracker-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  renderBackupHint();
  toast('Backup mit ' + contentSummary(db));
}

function importBackup(file) {
  if (!file) return;
  const r = new FileReader();
  r.onload = () => {
    try {
      const d = JSON.parse(r.result);
      if (!d || !Array.isArray(d.sessions)) throw new Error('Die Datei ist kein Pokertracker-Backup.');
      const stand = d.meta && d.meta.exported ? ` vom ${dfLong.format(new Date(d.meta.exported))}` : '';
      askSheet('Backup laden',
        `Das Backup${stand} enthält ${contentSummary(d)} — dazu Tags, Merkmale, Orte, `
        + 'Stakes, Spielertyp-Namen, Standardwerte, Design und Theme. Alles davon wird '
        + `wiederhergestellt. Deine jetzigen Daten (${contentSummary(db)}) werden dabei ersetzt.`,
        'Laden', () => {
          // normalize() ergänzt, was in einem älteren Backup noch fehlt, und
          // wirft die Kopfzeile `meta` weg.
          db = normalize(d);
          applyTheme(db.theme);
          monthView = null; monthPick = null;
          $('#viewTitle').textContent = view === 'home' && db.ui !== 'classic' ? '' : TITLES[view];
          save(); closeSheet(); render(); toast('Backup geladen');
        }, () => openSettings('backup'));
    } catch (e) { infoSheet('Import fehlgeschlagen', e.message, () => openSettings('backup')); }
  };
  r.readAsText(file);
}

/* ── Update-Verwaltung ──────────────────────────────────────── */
/** Welche APP_VERSION liegt im Offline-Cache? Das ist die Fassung,
    die beim nächsten Laden ausgeliefert wird — nicht zwingend die laufende. */
async function cachedVersion() {
  if (!('caches' in window)) return null;
  for (const k of await caches.keys()) {
    if (!k.startsWith('pokertracker')) continue;
    const c = await caches.open(k);
    const res = (await c.match('./app.js')) || (await c.match('app.js'));
    if (!res) continue;
    const m = (await res.text()).match(/APP_VERSION\s*=\s*'([^']+)'/);
    if (m) return m[1];
  }
  return null;
}

async function cacheName() {
  if (!('caches' in window)) return 'nicht unterstützt';
  return (await caches.keys()).find((k) => k.startsWith('pokertracker')) || 'leer';
}

async function showSwState() {
  const el = $('#swState'); if (!el) return;
  if (!('serviceWorker' in navigator)) { el.textContent = 'nicht unterstützt'; return; }
  const cv = await cachedVersion();
  el.textContent = await cacheName();
  const vr = $('#verRow');
  if (vr && cv && cv !== APP_VERSION) {
    vr.innerHTML = `<span>Version</span><span class="c">${esc(cv)} bereit</span>
      <span class="v down">${APP_VERSION} veraltet</span>`;
  }
}

/** Lädt neu, wenn im Cache eine andere Fassung liegt als die laufende.
    Die Sperre in sessionStorage verhindert eine Endlosschleife, falls das
    Neuladen die Version wider Erwarten nicht ändert. */
let reloading = false;
async function applyIfNewer(announce) {
  if (reloading) return false;
  const cv = await cachedVersion();
  if (!cv || cv === APP_VERSION) return false;
  if (sessionStorage.getItem('pt-reload') === cv) return false;   // schon versucht
  if (!$('#sheet').classList.contains('hidden')) {                // Formular offen
    toast(`Version ${cv} bereit — App neu starten`);
    return true;
  }
  reloading = true;
  sessionStorage.setItem('pt-reload', cv);
  if (announce) toast(`Version ${cv} wird geladen …`);
  setTimeout(() => location.reload(), announce ? 700 : 0);
  return true;
}

async function checkForUpdate() {
  if (!('serviceWorker' in navigator)) { toast('Kein Offline-Cache aktiv'); return; }
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) { toast('Kein Offline-Cache aktiv'); return; }
  toast('Suche nach Update …');
  sessionStorage.removeItem('pt-reload');          // manuelle Prüfung: Sperre lösen
  try { await reg.update(); } catch (e) { toast('Keine Verbindung'); return; }
  // Dem neuen Worker Zeit geben, seinen Cache zu füllen
  for (let i = 0; i < 20; i++) {
    if (await applyIfNewer(true)) return;
    await new Promise((r) => setTimeout(r, 250));
  }
  toast(`Bereits aktuell (${APP_VERSION})`);
  showSwState();
}

function wireUpdates() {
  if (!('serviceWorker' in navigator)) return;

  /* Auf 'controllerchange' ist kein Verlass: aktualisiert sich dieselbe
     Registrierung, gilt die Seite nicht als "neu kontrolliert" und das
     Ereignis bleibt aus. Verlässlich ist der Zustandswechsel des neuen
     Workers auf 'activated' — dann liegt der frische Cache bereit. */
  const watch = (w) => {
    if (!w) return;
    if (w.state === 'activated') { applyIfNewer(false); return; }
    w.addEventListener('statechange', () => {
      if (w.state === 'activated') applyIfNewer(false);
    });
  };

  navigator.serviceWorker.addEventListener('controllerchange', () => applyIfNewer(false));

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').then((reg) => {
      watch(reg.installing); watch(reg.waiting);
      reg.addEventListener('updatefound', () => watch(reg.installing));
      // Beim Start prüfen: liegt aus einem früheren Besuch schon Neueres bereit?
      navigator.serviceWorker.ready.then(() => applyIfNewer(false));
      setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
    }).catch(() => {});
  });
}

/* ── CSV-Import aus anderen Trackern ────────────────────────── */
/** Zerlegt eine CSV mit Semikolon (oder Komma) in Objekte je Zeile. */
function parseCsv(text) {
  const lines = text.replace(/\r/g, '').split('\n').filter((l) => l.trim());
  if (!lines.length) return [];
  const sep = (lines[0].match(/;/g) || []).length >= (lines[0].match(/,/g) || []).length ? ';' : ',';
  const head = lines[0].split(sep).map((h) => h.trim().toLowerCase());
  return lines.slice(1).map((l) => {
    const cells = l.split(sep);
    const o = {};
    head.forEach((h, i) => (o[h] = (cells[i] || '').trim()));
    return o;
  });
}

/* Spalten, in denen eine Spielart stehen könnte, und wie ihre Werte zu deuten sind. */
const TYPE_COLS = ['type', 'typ', 'gametype', 'gamemode', 'spielart', 'spieltyp',
                   'modus', 'mode', 'kategorie', 'category', 'format', 'variante', 'art'];
const TYPE_WORDS = [
  [/^(mtt|sng|sit.?n?.?go|turnier|tournament|tourney|t)$/i, 'mtt'],
  [/^(cash|cashgame|cash.?game|ring|ringgame|cg|c)$/i, 'cash'],
  [/^(casino|cas|slots?|roulette|blackjack|bj|automat)$/i, 'casino'],
  [/turnier|tournament|mtt|sng/i, 'mtt'],
  [/cash|ring/i, 'cash'],
  [/casino|roulette|blackjack|slot/i, 'casino'],
];

/** Findet die Spalte, die die Spielart enthält — oder null. */
function findTypeColumn(rows) {
  if (!rows.length) return null;
  const cols = Object.keys(rows[0]);
  const named = cols.find((c) => TYPE_COLS.includes(c));
  if (named && rows.some((r) => mapType(r[named]))) return named;
  // Kein passender Name: Spalte suchen, deren Werte durchweg Spielarten sind
  return cols.find((c) => rows.every((r) => !r[c] || mapType(r[c]))
                       && rows.some((r) => mapType(r[c]))) || null;
}

/** Freitext → 'cash' | 'mtt' | 'casino' | null */
function mapType(v) {
  const s = String(v == null ? '' : v).trim();
  if (!s) return null;
  for (const [re, t] of TYPE_WORDS) if (re.test(s)) return t;
  return null;
}

/** CSV-Zeile → Session. Dauer = Ende − Start − Pausen. */
function csvToSession(r, type) {
  const start = new Date(r.start);
  if (isNaN(start)) return null;
  const end = new Date(r.end);
  const gross = isNaN(end) ? 0 : (end - start) / 60000;
  const dur = Math.max(0, Math.round(gross - num(r.breakminutes)));
  const p = num(r.profit) - num(r.expenses);

  const s = {
    id: uid(), type, date: start.toISOString(),
    location: r.location || '', durationMin: dur,
    notes: '', tags: ['Import'], playerIds: [],
  };
  rememberLocation(type, s.location);   // taucht danach in der Ort-Auswahl auf
  if (type === 'casino') { s.result = p; s.game = ''; }
  else if (type === 'mtt') { s.buyin = 0; s.fee = 0; s.entries = 1; s.prize = p; }
  else { s.stakes = ''; s.bb = 0; s.players = 0; s.buyin = 0; s.cashout = p; }
  return s;
}

function readCsv(file) {
  if (!file) return;
  const r = new FileReader();
  r.onload = () => {
    let rows;
    try { rows = parseCsv(r.result); }
    catch (e) { infoSheet('CSV nicht lesbar', e.message, () => openSettings('csv')); return; }
    const valid = rows.filter((x) => x.start && !isNaN(new Date(x.start)));
    if (!valid.length) {
      infoSheet('Keine Sessions gefunden',
        'In der Datei steht keine Zeile mit einer brauchbaren Spalte „start“. Erwartet werden die Spalten start;end;breakMinutes;location;currency;expenses;profit.',
        () => openSettings('csv'));
      return;
    }

    const sum = valid.reduce((a, x) => a + num(x.profit) - num(x.expenses), 0);

    // Spielart automatisch aus der CSV lesen, sonst alles auf Cash vorbelegen
    const typeCol = findTypeColumn(valid);
    const types = valid.map((x) => (typeCol && mapType(x[typeCol])) || 'cash');
    const auto = valid.filter((x, i) => typeCol && mapType(x[typeCol])).length;

    const rowHtml = (x, i) => {
      const p = num(x.profit) - num(x.expenses);
      const st = new Date(x.start), en = new Date(x.end);
      const dur = Math.max(0, Math.round((isNaN(en) ? 0 : (en - st) / 60000) - num(x.breakminutes)));
      return `<div class="imp-row">
        <div class="imp-info">
          <div class="imp-d">${dfShort.format(st)}${dur ? ' · ' + fmtDur(dur) : ''}${x.location ? ' · ' + esc(x.location) : ''}</div>
          <div class="imp-p ${cls(p)}">${signed(p)}</div>
        </div>
        <div class="seg imp-seg" data-i="${i}">
          ${TYPE_KEYS.map((k) => `<button type="button" data-t="${k}"
             class="${types[i] === k ? 'on' : ''}">${k === 'cash' ? 'Cash' : k === 'mtt' ? 'MTT' : 'Cas'}</button>`).join('')}
        </div>
      </div>`;
    };

    openSheet('CSV importieren', `
      <div class="bd" style="margin-bottom:14px">
        <div class="bd-row"><span>Gefundene Sessions</span><span class="c"></span><span class="v">${valid.length}</span></div>
        <div class="bd-row"><span>Summe Gewinn/Verlust</span><span class="c"></span>
          <span class="v ${cls(sum)}">${signed(sum)}</span></div>
        <div class="bd-row"><span>Zeitraum</span><span class="c"></span><span class="v">
          ${dfShort.format(new Date(Math.min(...valid.map((x) => +new Date(x.start)))))} –
          ${dfShort.format(new Date(Math.max(...valid.map((x) => +new Date(x.start)))))}</span></div>
      </div>

      <div class="hint" style="margin-bottom:12px">${typeCol
        ? `Spielart automatisch aus der Spalte <b>${esc(typeCol)}</b> erkannt — ${auto} von ${valid.length} Zeilen zugeordnet.`
        : `Die CSV enthält <b>keine Spalte mit der Spielart</b>. Ordne die Sessions unten zu
           — oder ergänze in der Tabelle eine Spalte <b>type</b> mit <code>cash</code> bzw.
           <code>turnier</code>, dann geht es automatisch.`}</div>

      <div class="sec-title">Alle setzen auf</div>
      <div class="btn-row" id="csvAll" style="margin:8px 0 14px">
        ${TYPE_KEYS.map((k) => `<button type="button" class="btn btn-sm" data-all="${k}">${TYPES[k].label}</button>`).join('')}
      </div>

      <div class="sec-title">Zuordnung je Session</div>
      <div class="imp-list" id="csvRows">${valid.map(rowHtml).join('')}</div>

      <p class="hint" style="margin-top:14px">Die CSV enthält nur das Netto-Ergebnis, keine
        Buy-ins. Buy-in wird deshalb auf 0 gesetzt und das Ergebnis als Cash-out geführt —
        Gewinn und Stundenrate stimmen dadurch, „Ø Buy-in" und ROI bleiben leer.
        Alle Einträge bekommen den Tag <b>Import</b>.</p>
      <button class="btn btn-primary btn-block" id="csvGo" style="margin-top:8px"></button>
    `, null);

    const refresh = () => {
      const n = (k) => types.filter((t) => t === k).length;
      $('#csvGo').textContent = `${valid.length} Sessions importieren  ·  `
        + TYPE_KEYS.filter((k) => n(k)).map((k) => `${n(k)} ${TYPES[k].label}`).join(', ');
    };
    refresh();

    $('#csvRows').onclick = (e) => {
      const b = e.target.closest('[data-t]'); if (!b) return;
      const seg = b.closest('.imp-seg');
      types[+seg.dataset.i] = b.dataset.t;
      $$('button', seg).forEach((x) => x.classList.toggle('on', x === b));
      refresh();
    };
    $('#csvAll').onclick = (e) => {
      const b = e.target.closest('[data-all]'); if (!b) return;
      types.fill(b.dataset.all);
      $$('.imp-seg', $('#csvRows')).forEach((seg) => $$('button', seg)
        .forEach((x) => x.classList.toggle('on', x.dataset.t === b.dataset.all)));
      refresh();
    };
    $('#csvGo').onclick = () => {
      const added = valid.map((x, i) => csvToSession(x, types[i])).filter(Boolean);
      db.sessions.push(...added);
      if (!db.tags.includes('Import')) db.tags.push('Import');
      save(); closeSheet(); nav('sessions');
      toast(`${added.length} Sessions importiert`);
    };
  };
  r.readAsText(file);
}

/* ── EV / Equity ────────────────────────────────────────────── */
const SLOTS = ['h0', 'h1', 'v0', 'v1', 'b0', 'b1', 'b2', 'b3', 'b4'];
/* Der Wähler springt nur innerhalb einer Gruppe weiter: erst die vier
   Hole Cards, dann der Flop am Stück, danach Turn und River einzeln. */
const SLOT_GROUPS = [['h0', 'h1', 'v0', 'v1'], ['b0', 'b1', 'b2'], ['b3'], ['b4']];
const ev = { cards: {}, slot: 'h0', job: null };

function renderSlots() {
  $$('.slot').forEach((el) => {
    const c = ev.cards[el.dataset.slot];
    el.className = 'slot' + (c != null ? ` filled s${Equity.suitOf(c)}` : '')
      + (el.dataset.slot === ev.slot ? ' sel' : '');
    el.innerHTML = c != null
      ? `<span class="r">${Equity.RANKS[Equity.rankOf(c)]}</span><span>${Equity.SUITS[Equity.suitOf(c)]}</span>`
      : '';
  });
  const hole = ['h0', 'h1', 'v0', 'v1'].every((k) => ev.cards[k] != null);
  const nb = boardCards().length;
  const okBoard = [0, 3, 4, 5].includes(nb) && contiguousBoard();
  $('#evCalc').disabled = !(hole && okBoard);
  if (!hole) $('#eqMeta').textContent = 'Wähle vier Karten aus.';
  else if (!okBoard) $('#eqMeta').textContent = 'Das Board braucht 0, 3, 4 oder 5 Karten (lückenlos).';
  else if (!ev.job) $('#eqMeta').textContent = 'Bereit — tippe auf Berechnen.';
}
const boardCards = () => ['b0', 'b1', 'b2', 'b3', 'b4'].map((k) => ev.cards[k]).filter((c) => c != null);
function contiguousBoard() {
  const ks = ['b0', 'b1', 'b2', 'b3', 'b4'].map((k) => ev.cards[k] != null);
  return ks.indexOf(false) === -1 || !ks.slice(ks.indexOf(false)).includes(true);
}

function openCardPicker(slot) {
  armBack();                              // Zurück schließt den Wähler
  ev.slot = slot;
  $('#cpTitle').textContent = 'Karte wählen';
  const used = new Set(Object.entries(ev.cards).filter(([k]) => k !== slot).map(([, c]) => c));
  let html = '';
  for (let s = 0; s < 4; s++) {
    for (let r = 12; r >= 0; r--) {
      const c = r * 4 + s;
      html += `<button class="cp s${s}${used.has(c) ? ' used' : ''}" data-c="${c}" ${used.has(c) ? 'disabled' : ''}>
        ${Equity.RANKS[r]}<small>${Equity.SUITS[s]}</small></button>`;
    }
  }
  $('#cpGrid').innerHTML = html;
  $('#cardPicker').classList.remove('hidden');
  $('#cardScrim').classList.remove('hidden');
  renderSlots();
}
function closeCardPicker() {
  $('#cardPicker').classList.add('hidden');
  $('#cardScrim').classList.add('hidden');
  ev.slot = null; renderSlots();
}

function pickCard(c) {
  ev.cards[ev.slot] = c;
  resetEqDisplay();
  const group = SLOT_GROUPS.find((g) => g.includes(ev.slot)) || [];
  const next = group.slice(group.indexOf(ev.slot) + 1).find((k) => ev.cards[k] == null);
  if (next) openCardPicker(next);
  else closeCardPicker();
}

function resetEqDisplay() {
  $('#eqHero').textContent = '–'; $('#eqHero').className = 'ev-eq';
  $('#eqVill').textContent = '–'; $('#eqVill').className = 'ev-eq';
  $('#eqBar').children[0].style.width = '0%';
  $('#eqBar').children[1].style.width = '0%';
  $('#evDetail').innerHTML = '';
}

function calcEquity() {
  if (ev.job) { ev.job.cancel(); ev.job = null; }
  const hero = [ev.cards.h0, ev.cards.h1];
  const vill = [ev.cards.v0, ev.cards.v1];
  const board = boardCards();

  const bar = $('#evProgress');
  bar.classList.remove('hidden'); bar.firstElementChild.style.width = '0%';
  $('#evCalc').disabled = true;
  $('#eqMeta').textContent = 'Berechne …';

  ev.job = Equity.run({
    hero, villain: vill, board,
    onProgress: (f) => { bar.firstElementChild.style.width = (f * 100).toFixed(0) + '%'; },
    onDone: (res) => {
      ev.job = null;
      bar.classList.add('hidden');
      $('#evCalc').disabled = false;
      $('#eqHero').textContent = nfa.format(res.heroEq * 100) + ' %';
      $('#eqVill').textContent = nfa.format(res.villEq * 100) + ' %';
      $('#eqHero').className = 'ev-eq ' + (res.heroEq > res.villEq ? 'up' : 'down');
      $('#eqVill').className = 'ev-eq ' + (res.villEq > res.heroEq ? 'up' : 'down');
      const w = res.win / res.total, t = res.tie / res.total;
      $('#eqBar').children[0].style.width = (w * 100) + '%';
      $('#eqBar').children[1].style.width = (t * 100) + '%';
      $('#eqMeta').textContent =
        `${nf0.format(res.total)} mögliche Boards · exakt berechnet`;
      const top = res.cats.slice(0, 4).map((c) => `${c.name} ${nfa.format(+(c.pct * 100).toFixed(1))} %`).join(' · ');
      $('#evDetail').innerHTML =
        `Gewinnt: <b>${nf0.format(res.win)}</b> · Split: <b>${nf0.format(res.tie)}</b> · Verliert: <b>${nf0.format(res.lose)}</b>
         <br>Deine Endhand: ${top}`;
    },
  });
}

function wireEV() {
  $('#view-ev').addEventListener('click', (e) => {
    const s = e.target.closest('.slot');
    if (s) { openCardPicker(s.dataset.slot); return; }
  });
  $('#cpGrid').onclick = (e) => {
    const b = e.target.closest('[data-c]');
    if (b && !b.disabled) pickCard(+b.dataset.c);
  };
  $('#cpClose').onclick = closeCardPicker;
  $('#cardScrim').onclick = closeCardPicker;
  $('#cpClear').onclick = () => { delete ev.cards[ev.slot]; resetEqDisplay(); openCardPicker(ev.slot); };
  $('#evCalc').onclick = calcEquity;
  $('#evClear').onclick = () => {
    if (ev.job) { ev.job.cancel(); ev.job = null; }
    ev.cards = {}; ev.slot = null;
    $('#evProgress').classList.add('hidden');
    resetEqDisplay(); renderSlots();
  };

  const po = () => {
    const pot = num($('#poPot').value), bet = num($('#poBet').value);
    $('#poOut').innerHTML = (pot > 0 && bet > 0)
      ? `Benötigte Equity: <b>${nfa.format(bet / (pot + 2 * bet) * 100)} %</b>
         <br><span style="font-size:12px">Du zahlst ${money(bet)}, um ${money(pot + bet)} zu gewinnen.</span>`
      : 'Benötigte Equity: <b>–</b>';
  };
  $('#poPot').oninput = po; $('#poBet').oninput = po;
}

/* ── Zurück-Taste ───────────────────────────────────────────────
   Ohne Zutun beendet ein einziger Druck auf Zurück die installierte App —
   viel zu leicht aus Versehen. Deshalb liegt ein zusätzlicher Verlaufseintrag
   („Wächter") über der App: Zurück landet dann bei uns statt beim System.

   Der Druck schließt der Reihe nach, was offen ist — Kartenwähler, Sheet,
   Unterseite — und baut den Wächter danach wieder auf. Steht nichts mehr offen
   und Du bist auf der Übersicht, kommt ein Hinweis, der nächste Druck beendet die App
   (leaveHint). */
let guardUp = false;

function pushGuard() {
  if (guardUp) return;
  guardUp = true;
  try { history.pushState({ pt: 'guard' }, ''); } catch (e) { guardUp = false; }
}

/** Vor allem, was die Zurück-Taste abfangen soll: Sheet öffnen, Seite wechseln. */
function armBack() {
  pushGuard();
}

/** Zurück auf der Übersicht: Hinweis statt Dialog. Ein „Verlassen"-Knopf
    kann die installierte App nicht schließen: history.back() vom ersten
    Verlaufseintrag aus tut nichts, window.close() blockt der Browser, sobald
    der Verlauf mehr als einen Eintrag hat. Nur die System-Zurückgeste selbst
    beendet die App. Deshalb bleibt der Wächter hier unten, und der nächste
    Zurück-Druck schließt die App. Tippt man stattdessen in die App, steht der
    Wächter wieder (Antippen zählt als Nutzeraktion; ohne sie überspringt
    Chrome den Eintrag beim Zurückgehen). In der Dashboard-Vorschau nichts tun,
    dann verkleinert das Dashboard die App. */
function leaveHint(msg) {
  if (window.__dashboard) return;
  toast(msg || 'Zum Verlassen nochmal zurück wischen');
  document.addEventListener('pointerdown', pushGuard, { once: true });
}

function wireBack() {
  // Nach einem Neuladen steht der Wächter vom letzten Mal noch obenauf —
  // ein zweiter würde Zurück einen Druck verschlucken lassen.
  if (history.state && history.state.pt === 'guard') guardUp = true;
  else pushGuard();
  window.addEventListener('popstate', () => {
    guardUp = false;

    if (wrIsOpen()) { closeWrapped(); pushGuard(); return; }
    if (!$('#cardPicker').classList.contains('hidden')) { closeCardPicker(); pushGuard(); return; }
    // Erst der Zurück-Pfeil (voriger Schritt), sonst das X: verschachtelte
    // Sheets haben dort ihren Rückweg zum vorherigen Sheet hinterlegt.
    if (!$('#sheet').classList.contains('hidden')) {
      const bk = $('#sheetBack');
      (bk.classList.contains('hidden') ? $('#sheetCancel') : bk).click();
      pushGuard(); return;
    }
    if (view !== 'home') { nav('home'); pushGuard(); return; }

    leaveHint(db.live
      ? 'Nochmal zurück wischen zum Verlassen. Die laufende Session bleibt gespeichert und läuft beim nächsten Start weiter.'
      : '');
  });
}

/* ── Neuladen übersteht den Stand ───────────────────────────────
   Ohne das landet ein Neuladen (oder das Handy, das die App im Hintergrund
   beendet hat) immer auf der Übersicht, und ein halb ausgefülltes Formular
   ist weg. Beim Verlassen der Seite wandert deshalb nach sessionStorage,
   wo man war: Ansicht, Auswahlen, Scrollstand und das offene Sheet samt
   allem, was darin eingetippt oder angetippt ist.

   sessionStorage statt localStorage mit Absicht: es gilt nur für diesen
   Tab bzw. diesen App-Lauf. Wer die App morgen frisch öffnet, startet wie
   gewohnt auf der Übersicht. */
const RESUME_KEY = 'pt-resume';

/** Kennung einer Chip-Taste — je nach Auswahl steckt sie in einem anderen data-Feld. */
const chipKey = (b) => b.dataset.val ?? b.dataset.tag ?? b.dataset.pid ?? b.dataset.st;

function saveResume() {
  const st = { view, chartKey, filterKey, playerSort, statKey, statF, scroll: window.scrollY, sheet: null };
  if (sheetKind && !$('#sheet').classList.contains('hidden')) {
    const body = $('#sheetBody'), vals = {}, on = {};
    $$('input[id],select[id],textarea[id]', body).forEach((el) => {
      if (el.type !== 'file') vals[el.id] = el.value;
    });
    $$('[id]', body).forEach((box) => {
      const chips = $$(':scope > button', box).filter((b) => chipKey(b) != null);
      if (chips.length) on[box.id] = chips.filter((b) => b.classList.contains('on')).map(chipKey);
    });
    st.sheet = { kind: sheetKind, vals, on, top: body.scrollTop };
    // Das Foto steht nur in wizPhoto, solange seine Seite offen ist.
    if (sheetKind === 'wiz') st.sheet.wiz = Object.assign({}, wiz,
      { data: $('#f_photo') ? Object.assign({}, wiz.data, { photo: wizPhoto }) : wiz.data });
  }
  try { sessionStorage.setItem(RESUME_KEY, JSON.stringify(st)); }
  catch (e) {
    // Zu groß (Foto) — dann eben ohne Bild, der Rest ist wichtiger.
    if (!st.sheet || !st.sheet.wiz) return;
    st.sheet.wiz.data = Object.assign({}, st.sheet.wiz.data, { photo: null });
    try { sessionStorage.setItem(RESUME_KEY, JSON.stringify(st)); } catch (e2) { /* egal */ }
  }
}

function readResume() {
  try { return JSON.parse(sessionStorage.getItem(RESUME_KEY)); } catch (e) { return null; }
}

/** Auswahlen der Ansichten zurückholen — vor nav(), das gleich damit zeichnet. */
function applyResume(st) {
  if (!st) return;
  const mark = (id, k) => $$('button', $(id)).forEach((b) => b.classList.toggle('on', b.dataset.k === k));
  if (st.chartKey) { chartKey = st.chartKey; mark('#chartSeg', chartKey); }
  if (st.filterKey) { filterKey = st.filterKey; mark('#filterSeg', filterKey); }
  if (st.playerSort) { playerSort = st.playerSort; mark('#playerSeg', playerSort); }
  if (st.statKey) { statKey = st.statKey; mark('#statSeg', statKey); }
  if (st.statF) statF = Object.assign(statFilterBlank(), st.statF);
}

/** Öffnet das Sheet von vorhin wieder und trägt die Eingaben ein.
    false, wenn es nicht mehr passt (Session gelöscht, Uhr gestoppt, …). */
function restoreSheet(sh) {
  if (!sh || !sh.kind) return false;
  const i = sh.kind.indexOf(':');
  const kind = i < 0 ? sh.kind : sh.kind.slice(0, i), id = i < 0 ? '' : sh.kind.slice(i + 1);

  if (kind === 'wiz') {
    const w = sh.wiz;
    if (!w || !w.data) return false;
    if ((w.mode === 'live' || w.mode === 'finish') && !db.live) return false;
    if (w.mode === 'edit' && !db.sessions.some((x) => x.id === w.data.id)) return false;
    wiz = w;
    wizPhoto = w.data.photo || null;
    openWizardStep();
  } else if (kind === 'live') {
    if (!db.live) return false;
    openLive();
  } else if (kind === 'player') {
    if (!playerById(id)) return false;
    openPlayer(id);
  } else if (kind === 'bankroll') {
    if (!TYPES[id]) return false;
    openBankroll(id);
  } else if (kind === 'settings') {
    openSettings(id);
  } else return false;

  const body = $('#sheetBody');
  Object.entries(sh.on || {}).forEach(([bid, keys]) => {
    const box = body.querySelector('#' + CSS.escape(bid)); if (!box) return;
    $$(':scope > button', box).forEach((b) => {
      const k = chipKey(b);
      if (k != null) b.classList.toggle('on', keys.includes(k));
    });
  });
  Object.entries(sh.vals || {}).forEach(([fid, v]) => {
    const el = body.querySelector('#' + CSS.escape(fid));
    if (el && el.type !== 'file') el.value = v;
  });
  // Eigene Werte („＋ Neuer Ort" …) brauchen ihr aufgeklapptes Textfeld wieder.
  $$('.pick-new', body).forEach((inp) => {
    const box = $('#' + inp.id + '_box', body);
    const on = box && $('button.on', box);
    const neu = !!(on && on.dataset.val === '__new');
    inp.classList.toggle('hidden', !neu);
  });
  // Betragswähler zeigen nach dem Eintragen der Rohwerte wieder den Betrag.
  amtRefreshAll();
  body.scrollTop = sh.top || 0;
  return true;
}

/* ── Verdrahtung ────────────────────────────────────────────── */
function wire() {
  document.body.addEventListener('click', (e) => {
    const n = e.target.closest('[data-nav]'); if (n) { nav(n.dataset.nav); return; }
    const r = e.target.closest('[data-sid]'); if (r) { editSession(r.dataset.sid); return; }
    const p = e.target.closest('[data-player]'); if (p) { openPlayer(p.dataset.player); return; }
    const mn = e.target.closest('[data-mnav]'); if (mn) { shiftMonth(Number(mn.dataset.mnav)); return; }
    const dy = e.target.closest('[data-day]'); if (dy) { monthPick = dy.dataset.day; renderHome(); return; }
    if (e.target.closest('[data-act="new"]')) { $('#btnNew').click(); return; }
  });
  $('#btnNew').onclick = () => (db.live ? openLive() : newSession());
  $('#btnNewPlayer').onclick = newPlayerSheet;
  $('#btnSettings').onclick = () => openSettings();
  $('#liveOpen').onclick = openLive;
  $('#sheetCancel').onclick = closeSheet;
  // Wie Abbrechen, nicht closeSheet: eine Rückfrage über einem Formular
  // führt so zum Formular zurück, statt alles zuzuklappen.
  $('#scrim').onclick = () => $('#sheetCancel').click();
  $('#sheetSave').onclick = () => sheetSaveFn && sheetSaveFn();
  wireSheetSwipe();

  const seg = (id, set) => $(id).addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    $$('button', $(id)).forEach((x) => x.classList.toggle('on', x === b));
    set(b.dataset.k);
  });
  seg('#chartSeg', (k) => { chartKey = k; drawChart(); fitHome(); });
  seg('#filterSeg', (k) => { filterKey = k; renderSessions(); });
  // Ort und Stakes gehören zum Bereich — beim Wechsel würden sie sonst
  // weiterfiltern und die neue Auswahl leer aussehen lassen.
  seg('#statSeg', (k) => { statKey = k; statF.loc = []; statF.stakes = []; renderStats(); });
  $('#statFilterBtn').onclick = openStatFilter;
  $('#statFilterClear').onclick = () => { statF = statFilterBlank(); renderStats(); toast('Filter zurückgesetzt'); };
  seg('#playerSeg', (k) => { playerSort = k; renderPlayers(); });

  wireEV();
  wireWrapped();
}

/* ── Start ──────────────────────────────────────────────────── */
load();
applyTheme(db.theme);
wire();
wireBack();
renderSlots();
/* App-Shortcuts aus dem Manifest (langer Druck aufs Icon): ?aktion=neu
   öffnet sofort die Erfassung, ?ansicht=… springt in einen Tab. Danach wird
   die Adresse bereinigt, sonst landet ein Neuladen wieder im Shortcut. */
const shortcut = new URLSearchParams(location.search);
if (shortcut.has('aktion') || shortcut.has('ansicht')) {
  try { history.replaceState(history.state, '', location.pathname); } catch (e) { /* egal */ }
  sessionStorage.removeItem(RESUME_KEY);
}
const resume = readResume();
applyResume(resume);
const startView = TITLES[shortcut.get('ansicht')] ? shortcut.get('ansicht') : null;
nav(startView || (resume && TITLES[resume.view] ? resume.view : 'home'));
if (resume) window.scrollTo(0, resume.scroll || 0);
if (shortcut.get('aktion') === 'neu' && (db.setup || db.sessions.length || db.txns.length)) {
  db.live ? openLive() : newSession();
} else if (!(resume && restoreSheet(resume.sheet))) {
  // Nach einem Neuladen mit zugeklapptem Sheet bleibt es zu — auch die
  // laufende Session springt dann nicht von selbst wieder auf.
  if (db.live && !resume) openLive();
  else if (!db.setup && !db.sessions.length && !db.txns.length) openStartBankroll(true);
}
window.addEventListener('pagehide', saveResume);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveResume(); });

if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
// Drehen, Tastatur, Fenstergröße: die Spielkarte neu einpassen.
window.addEventListener('resize', fitCard);
window.addEventListener('resize', fitHome);
// Mit den nachgeladenen Schriften ändern sich die Höhen noch einmal.
document.fonts.ready.then(() => { fitHome(); fitCard(); });
if (window.visualViewport) window.visualViewport.addEventListener('resize', fitCard);
wireUpdates();
