// Генератор пояснювальної записки курсового проєкту DORA Meter (.docx)
// за вимогами методичних вказівок ТНТУ до курсового проєкту (2026).
// Використання: node build.js <out.docx> [state.json]
const fs = require("fs");
const path = require("path");
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, ImageRun, Tab,
  AlignmentType, WidthType, BorderStyle, LevelFormat, Header, PageNumber, VerticalAlign,
  TableLayoutType, TabStopType, LeaderType, Math: OMath, MathRun, MathFraction, MathSubScript,
  SectionType, NumberFormat, LevelSuffix, HeadingLevel, Bookmark, ImportedXmlComponent, HeightRule,
} = require("docx");

const DIR = __dirname;
const REPO = path.resolve(DIR, "..", "..", "..");
// рисунки: знімки екрана лежать поруч, діаграми – у docs/architecture/uml
const IMG_DIRS = [path.join(DIR, "img"), path.join(REPO, "docs", "architecture", "uml")];
const OUT = process.argv[2] || path.join(DIR, "out", "kp.docx");
const STATE_FILE = process.argv[3] || path.join(DIR, "state.json");
const STATE = fs.existsSync(STATE_FILE) ? JSON.parse(fs.readFileSync(STATE_FILE, "utf8")) : {};
const TOCPAGES = STATE.toc || {};
const STATS = STATE.stats || {};
const SPLITS = STATE.splits || {};
const BREAKS = STATE.breaks || {};

const front = require("./content/front.js");
const chapters = [require("./content/ch1.js"), require("./content/ch2.js"), require("./content/ch3.js")];
const end = require("./content/end.js");

const FONT = "Times New Roman";
const CODE_FONT = "Arial";
const CM = 567;
const INDENT = 709;            // 1,25 см
const LINE15 = 360;            // 1,5 інтервалу
const BLANK = 420;             // порожній рядок 14 pt × 1,5
const TEXT_W = 11906 - 1418 - 567;
const NBSP = " ";

// ---------- нумерація об'єктів і посилань ----------
const labels = { f: {}, t: {}, e: {}, l: {}, a: {} };
const refOrder = [];
const tocEntries = [];
const tableKeys = [];
let figCount = 0, tabCount = 0;

function scanRefs(text) {
  const re = /\{r:([^}]+)\}/g; let m;
  while ((m = re.exec(text)) !== null)
    for (const k of m[1].split(",").map((s) => s.trim())) {
      // кожне джерело цитується один раз, тож номери в тексті йдуть строго 1, 2, 3...
      if (!end.refs[k]) throw new Error("unknown ref " + k);
      if (refOrder.includes(k)) throw new Error("ref cited more than once: " + k);
      refOrder.push(k);
    }
}
function scanBlocks(blocks, chap) {
  const c = { f: 0, t: 0, e: 0, l: 0 };
  for (const b of blocks) {
    if (b.text) scanRefs(b.text);
    if (b.items) b.items.forEach((i) => typeof i === "string" && scanRefs(i));
    if (b.rows) b.rows.forEach((r) => r.forEach((x) => scanRefs(String(x))));
    if (b.t === "fig") labels.f[b.id] = `${chap}.${++c.f}`;
    if (b.t === "table") labels.t[b.id] = `${chap}.${++c.t}`;
    if (b.t === "eq") labels.e[b.id] = `${chap}.${++c.e}`;
    if (b.t === "listing") labels.l[b.id] = `${chap}.${++c.l}`;
  }
}
scanBlocks(front.intro, 0);
chapters.forEach((ch, i) => scanBlocks(ch, i + 1));
scanBlocks(end.conclusions, 0);
for (const ap of end.appendices) {
  labels.a[ap.key] = ap.letter;
  const c = { t: 0, l: 0, f: 0 };
  for (const b of ap.blocks) {
    if (b.t === "table") b.label = `${ap.letter}.${++c.t}`;
    if (b.t === "listing") b.label = `${ap.letter}.${++c.l}`;
    if (b.t === "fig") b.label = `${ap.letter}.${++c.f}`;
  }
}
const unused = Object.keys(end.refs).filter((k) => !refOrder.includes(k));
if (unused.length) throw new Error("refs never cited: " + unused.join(", "));

// ---------- inline-розмітка ----------
function resolve(text) {
  return text
    .replace(/\s*\{r:([^}]+)\}/g, (_, ks) => NBSP + "[" + ks.split(",").map((k) => refOrder.indexOf(k.trim()) + 1).join(", ") + "]")
    .replace(/\{([ftela]):([^}]+)\}/g, (_, kind, id) => {
      const v = labels[kind][id];
      if (!v) throw new Error(`unknown label ${kind}:${id}`);
      return kind === "e" ? `(${v})` : v;
    })
    .replace(/\{stat:([a-z]+)\}/g, (_, k) => String(STATS[k] ?? "00"))
    .replace(/(\d) (?=%|хв|год|мс|с[\s,.;)]|ГБ|днів|дні|рядк|запит|репозитор|розгортан|тест|ціл|сценар|табл|рис|vCPU)/g, `$1${NBSP}`)
    .replace(/\b(NFR|US|ADR|sha)-(?=\d)/g, "$1\u2011")
    .replace(/ – /g, `${NBSP}– `);
}
// символ із нижнім індексом: N_s, t_d(c), x_(1), LT_c, N_rw
function mathRuns(sym, opts) {
  const m = sym.match(/^([A-Za-z]+)_(\([^)]*\)|[a-z]+(?:\([a-z]\))?)(.*)$/);
  if (!m) return [new TextRun({ text: sym, font: FONT, italics: true, ...opts })];
  return [
    new TextRun({ text: m[1], font: FONT, italics: true, ...opts }),
    new TextRun({ text: m[2], font: FONT, italics: true, subScript: true, ...opts }),
    ...(m[3] ? [new TextRun({ text: m[3], font: FONT, ...opts })] : []),
  ];
}
function runs(text, opts = {}, { mathAll = false } = {}) {
  const out = [];
  const t = resolve(text);
  const parts = t.split(/(`[^`]+`|\$[^$]+\$)/);
  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith("`")) {
      out.push(new TextRun({ text: part.slice(1, -1), font: CODE_FONT, size: opts.size ? opts.size - 2 : 26, bold: opts.bold }));
    } else if (part.startsWith("$")) {
      out.push(...mathRuns(part.slice(1, -1), opts));
    } else if (mathAll) {
      // у поясненнях до формул: усі токени виду X_y – символи
      for (const piece of part.split(/([A-Za-z]+_(?:\([^)]*\)|[a-z]+)(?:\([a-z]\))?)/)) {
        if (!piece) continue;
        if (/^[A-Za-z]+_/.test(piece)) out.push(...mathRuns(piece, opts));
        else out.push(new TextRun({ text: piece, font: FONT, ...opts }));
      }
    } else {
      out.push(new TextRun({ text: part, font: FONT, ...opts }));
    }
  }
  return out;
}

// ---------- базові абзаци ----------
const sp = (line = LINE15, before = 0, after = 0) => ({ lineRule: "auto", line, before, after });
const P = (text, extra = {}) => new Paragraph({
  children: runs(text), alignment: AlignmentType.JUSTIFIED, indent: { firstLine: INDENT }, spacing: sp(), ...extra,
});
const EMPTY = (line = LINE15) => new Paragraph({ children: [], spacing: sp(line) });

// ---------- емітер з контролем порожніх рядків ----------
let body = [];
let lastBlank = true;
function emit(...ps) { for (const p of ps) body.push(p); lastBlank = false; }
function blank() { if (!lastBlank) { body.push(EMPTY()); lastBlank = true; } }

// Заголовки, що входять до змісту (від ВСТУПУ до СПИСКУ ВИКОРИСТАНИХ ДЖЕРЕЛ включно, п. 5.2
// методички), мають вбудовані стилі Word Heading 1 і Heading 2: з них Word будує зміст.
// АНОТАЦІЯ, ABSTRACT, ПЕРЕЛІК СКОРОЧЕНЬ, ЗМІСТ і ДОДАТКИ лишаються звичайними абзацами.
let inToc = false;
// закладка, на яку посилається рядок змісту; номер збігається з порядком у tocEntries
const tocAnchor = (i) => `_Toc${210000001 + i}`;
const tocHeading = (text) => [new Bookmark({ id: tocAnchor(tocEntries.length), children: [new TextRun(text)] })];
function structuralHeading(text, { toc = true } = {}) {
  const upper = text.toUpperCase();
  body.push(inToc
    ? new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: true, children: tocHeading(upper) })
    : new Paragraph({
      pageBreakBefore: true, alignment: AlignmentType.CENTER, keepNext: true, spacing: sp(LINE15, 0, BLANK),
      children: [new TextRun({ text: upper, bold: true, font: FONT, size: 28 })],
    }));
  lastBlank = true;
  if (toc) tocEntries.push({ level: 0, text });
}
function chapterHeading(text) {
  structuralHeading(text);
}
function subHeading(text, level) {
  if (level !== 1) throw new Error("only two heading levels are used: " + text);
  body.push(new Paragraph({
    heading: HeadingLevel.HEADING_2, ...(lastBlank ? { spacing: sp(LINE15, 0, BLANK) } : {}),
    children: tocHeading(text),
  }));
  lastBlank = true;
  tocEntries.push({ level, text });
}

// ---------- списки ----------
const numberingConfigs = [{
  reference: "dash",
  levels: [{ level: 0, format: LevelFormat.BULLET, text: "–", alignment: AlignmentType.LEFT,
    style: { paragraph: { indent: { left: INDENT + 425, hanging: 425 } }, run: { font: FONT } } }],
}];
let listCounter = 0;
function list(items, kind) {
  let ref = "dash";
  if (kind === "ol") {
    ref = `ol${++listCounter}`;
    numberingConfigs.push({ reference: ref, levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1)",
      alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: INDENT + 425, hanging: 425 } }, run: { font: FONT } } }] });
  }
  emit(...items.map((t) => new Paragraph({
    numbering: { reference: ref, level: 0 }, alignment: AlignmentType.JUSTIFIED, spacing: sp(), children: runs(t),
  })));
}

// ---------- таблиці ----------
const line1 = { style: BorderStyle.SINGLE, size: 4, color: "000000" };
const borders = { top: line1, bottom: line1, left: line1, right: line1 };
const none = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
const noBorders = { top: none, bottom: none, left: none, right: none };
function cell(text, w, { bold = false, center = false, keep = false, size = 24, line = 240, brd = borders, align } = {}) {
  return new TableCell({
    width: { size: w, type: WidthType.DXA }, borders: brd,
    margins: { top: 30, bottom: 30, left: 80, right: 80 }, verticalAlign: VerticalAlign.TOP,
    children: String(text).split("\n").map((ln) => new Paragraph({
      keepNext: keep, alignment: align || (center ? AlignmentType.CENTER : AlignmentType.LEFT), spacing: sp(line),
      children: runs(ln, { size, bold }),
    })),
  });
}
function mkTable(rows, widths, extra = {}) {
  return new Table({
    width: { size: widths.reduce((a, b) => a + b, 0), type: WidthType.DXA }, columnWidths: widths,
    alignment: AlignmentType.CENTER, layout: TableLayoutType.FIXED, rows, ...extra,
  });
}
function colWidths(parts, total = TEXT_W) {
  const sum = parts.reduce((a, b) => a + b, 0);
  const w = parts.map((x) => Math.round((x / sum) * total));
  w[w.length - 1] += total - w.reduce((a, b) => a + b, 0);
  return w;
}
function captionPara(text, extra = {}) {
  return new Paragraph({ keepNext: true, alignment: AlignmentType.LEFT, indent: { firstLine: INDENT }, spacing: sp(), children: runs(text), ...extra });
}
function table(t, label) {
  const widths = colWidths(t.widths);
  const splits = SPLITS[label] || [];
  tableKeys.push({ id: label, keys: t.rows.map((r) => String(r[0]).split("\n")[0]) });
  const numRow = () => new TableRow({ cantSplit: true, children: widths.map((w, i) => cell(String(i + 1), w, { center: true })) });
  const headRow = new TableRow({ cantSplit: true, children: t.head.map((h, i) => cell(h, widths[i], { bold: true, center: true, keep: true })) });
  const dataRow = (r) => new TableRow({ cantSplit: true, children: r.map((c, i) => cell(c, widths[i])) });
  blank();
  emit(captionPara(`Таблиця ${label} – ${t.title}`, BREAKS[label] ? { pageBreakBefore: true } : {}));
  const bounds = [0, ...splits, t.rows.length];
  for (let k = 0; k < bounds.length - 1; k++) {
    const part = t.rows.slice(bounds[k], bounds[k + 1]).map(dataRow);
    if (k === 0) emit(mkTable(splits.length ? [headRow, numRow(), ...part] : [headRow, ...part], widths));
    else {
      emit(captionPara(`Продовження таблиці ${label}`, { pageBreakBefore: true }));
      emit(mkTable([numRow(), ...part], widths));
    }
  }
  blank();
}

// ---------- рисунки ----------
function figure(f, label) {
  const file = IMG_DIRS.map((d) => path.join(d, f.file)).find((x) => fs.existsSync(x));
  if (!file) throw new Error("image not found " + f.file);
  const buf = fs.readFileSync(file);
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
  let wcm = f.w, hcm = (f.w * h) / w;
  if (f.h && hcm > f.h) { hcm = f.h; wcm = (f.h * w) / h; }
  const px = (cm) => Math.round((cm / 2.54) * 96);
  blank();
  emit(
    new Paragraph({ alignment: AlignmentType.CENTER, keepNext: true, spacing: sp(240),
      children: [new ImageRun({ type: "png", data: buf, transformation: { width: px(wcm), height: px(hcm) },
        altText: { title: f.caption, description: f.caption, name: f.file } })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: sp(LINE15, 120, 0), children: runs(`Рисунок ${label} – ${f.caption}`) }),
  );
  figCount++;
  blank();
}

// ---------- формули ----------
const M = {
  r: (t) => new MathRun(t),
  frac: (n, d) => new MathFraction({ numerator: n, denominator: d }),
  sub: (b, s) => new MathSubScript({ children: [new MathRun(b)], subScript: [new MathRun(s)] }),
};
function equation(e, label) {
  blank();
  const kids = e.math(M);
  if (e.after) kids.push(new MathRun(e.after));
  emit(new Paragraph({
    alignment: AlignmentType.LEFT, keepNext: e.keep !== false, spacing: sp(),
    tabStops: [{ type: TabStopType.CENTER, position: Math.round(TEXT_W / 2) }, { type: TabStopType.RIGHT, position: TEXT_W }],
    children: [new TextRun({ children: [new Tab()] }), new OMath({ children: kids }), new TextRun({ children: [new Tab(), `(${label})`], font: FONT })],
  }));
  blank();
}
function where(items) {
  // пояснення: перший рядок «де» без абзацного відступу, кожен символ з нового рядка
  body.pop(); lastBlank = false; // пояснення йде одразу після формули, без порожнього рядка
  items.forEach((it, i) => {
    const text = i === 0 ? it : it;
    emit(new Paragraph({ alignment: AlignmentType.JUSTIFIED, spacing: sp(), keepNext: i < items.length - 1,
      indent: i === 0 ? {} : { left: 454 }, children: runs(text, {}, { mathAll: true }) }));
  });
  blank();
}

// ---------- лістинги ----------
function listing(l, label) {
  let lines = fs.readFileSync(path.resolve(REPO, l.file), "utf8").replace(/\s+$/, "").split("\n");
  if (l.from) lines = lines.slice(l.from - 1, l.to);
  if (l.fromText) {
    const a = lines.findIndex((x) => x.startsWith(l.fromText));
    const b = lines.findIndex((x) => x.startsWith(l.toText));
    if (a < 0 || b < 0) throw new Error("listing range not found " + l.file);
    lines = lines.slice(a, b + 1);
  }
  // общий відступ прибираємо, щоб перший рядок коду не мав відступу
  const indent = Math.min(...lines.filter((x) => x.trim()).map((x) => x.match(/^ */)[0].length));
  lines = lines.map((x) => x.slice(indent));
  blank();
  emit(captionPara(`Лістинг ${label} – ${l.title}`));
  emit(...lines.map((ln, i) => new Paragraph({ spacing: sp(240), keepNext: !l.app && i < lines.length - 1,
    children: [new TextRun({ text: ln.replace(/\t/g, "    ") || " ", font: "Courier New", size: 24 })] })));
  blank();
}

// ---------- обробка блоків ----------
function renderBlocks(blocks, { app = false } = {}) {
  for (const b of blocks) {
    switch (b.t) {
      case "h1": chapterHeading(b.text); break;
      case "h1s": structuralHeading(b.text); break;
      case "h2": subHeading(b.text, 1); break;
      case "h3": subHeading(b.text, 2); break;
      case "p": emit(P(b.text)); break;
      case "gap": blank(); break;
      case "ul": list(b.items, "ul"); break;
      case "ol": list(b.items, "ol"); break;
      case "table": table(b, app ? b.label : labels.t[b.id]); break;
      case "fig": figure(b, app ? b.label : labels.f[b.id]); break;
      case "eq": equation(b, labels.e[b.id]); break;
      case "where": where(b.items); break;
      case "listing": listing({ ...b, app }, app ? b.label : labels.l[b.id]); break;
      case "abbr": {
        const widths = [1500, 500, TEXT_W - 2000];
        emit(mkTable(b.items.map(([a, d]) => new TableRow({ children: [
          cell(a, widths[0], { size: 28, line: LINE15, brd: noBorders }),
          cell("–", widths[1], { size: 28, line: LINE15, brd: noBorders, center: true }),
          cell(d, widths[2], { size: 28, line: LINE15, brd: noBorders }),
        ] })), widths, { borders: { top: none, bottom: none, left: none, right: none, insideHorizontal: none, insideVertical: none } }));
        break;
      }
      default: throw new Error("unknown block " + b.t);
    }
  }
}

// ---------- титульний аркуш (бланк з додатка А методички) ----------
const meta = front.meta;
const C = (text, opts = {}, line = LINE15, extra = {}) => new Paragraph({ alignment: AlignmentType.CENTER, spacing: sp(line), ...extra, children: runs(text, opts) });
const PT = 20; // розміри бланків знято з методички в пунктах
const L1 = 240;
// лінія бланка: підкреслений табулятор до позиції pos від лівого поля
const lineTo = () => new TextRun({ children: [new Tab()], font: FONT, underline: {} });
const stops = (...positions) => positions.map((position) => ({ type: position === TEXT_W ? TabStopType.RIGHT : TabStopType.LEFT, position }));
const formCell = (text, w, { size = 24, center = false, under = false, span, before = 0 } = {}) => new TableCell({
  width: { size: w, type: WidthType.DXA }, columnSpan: span, verticalAlign: VerticalAlign.BOTTOM,
  borders: under ? { ...noBorders, bottom: line1 } : noBorders, margins: { top: 0, bottom: 0, left: 0, right: 0 },
  children: [new Paragraph({ alignment: center ? AlignmentType.CENTER : AlignmentType.LEFT, spacing: sp(L1, before), run: { font: FONT, size }, children: runs(text, { size }) })],
});
// рядок підписів: назва, лінія підпису, лінія прізвища; під лініями дрібні пояснення
function signRows([label, name, caption = "(прізвище та ініціали)"], w, before) {
  return [
    new TableRow({ cantSplit: true, children: [formCell(label, w[0], { before }), formCell("", w[1], { under: true }), formCell("", w[2]),
      formCell(name, w[3], { under: true, center: true })] }),
    new TableRow({ cantSplit: true, children: [formCell("", w[0], { size: 16 }), formCell("(підпис)", w[1], { size: 16, center: true }),
      formCell("", w[2], { size: 16 }), formCell(caption, w[3], { size: 16, center: true })] }),
  ];
}
const formTable = (rows, widths, indent) => new Table({
  width: { size: widths.reduce((a, b) => a + b, 0), type: WidthType.DXA }, columnWidths: widths, layout: TableLayoutType.FIXED,
  indent: { size: indent, type: WidthType.DXA },
  borders: { top: none, bottom: none, left: none, right: none, insideHorizontal: none, insideVertical: none }, rows,
});
const titleW = [113 * PT, 74 * PT, 22 * PT, 134 * PT];
const infoRow = (label, value) => new TableRow({ children: [formCell(label, titleW[0]),
  formCell(value, titleW[1] + titleW[2] + titleW[3], { span: 3 })] });
const gradeIndent = 248 * PT;
const titlePage = [
  C("Міністерство освіти і науки України", { size: 24 }, 276),
  C("Тернопільський національний технічний університет імені Івана Пулюя", { size: 24 }, 276),
  C("Факультет комп’ютерно-інформаційних систем і програмної інженерії", { size: 24 }, 276),
  C("Кафедра програмної інженерії", { size: 24 }, 276),
  C("КУРСОВИЙ ПРОЄКТ", { bold: true, size: 44 }, L1, { spacing: sp(L1, 96 * PT, 10 * PT) }),
  C("з дисципліни", {}, L1, { spacing: sp(L1, 0, 12 * PT) }),
  C("«Життєвий цикл ПЗ та DevOps-технології»", { bold: true }, L1, { spacing: sp(L1, 0, 12 * PT) }),
  C("на тему:", {}, L1, { spacing: sp(L1, 0, 12 * PT) }),
  C(`«${meta.topic}»`, { bold: true }, 276, { spacing: sp(276, 0, 36 * PT) }),
  formTable([
    infoRow("Виконав:", `студент ${meta.course} курсу, групи ${meta.group}`),
    infoRow("спеціальності", "F2 «Інженерія програмного забезпечення»"),
    ...signRows(["", meta.student], titleW, 14 * PT),
    ...signRows(["Керівник", meta.supervisor], titleW, 10 * PT),
    ...signRows(["Завідувач кафедри", ""], titleW, 10 * PT),
    ...signRows(["Члени комісії", ""], titleW, 10 * PT),
    ...signRows(["", ""], titleW, 10 * PT),
  ], titleW, 143 * PT),
  new Paragraph({ indent: { left: gradeIndent }, spacing: sp(L1, 14 * PT, 0), tabStops: stops(TEXT_W),
    children: [...runs("Оцінка за національною шкалою ", { size: 20 }), lineTo()] }),
  new Paragraph({ indent: { left: gradeIndent }, spacing: sp(L1, 12 * PT, 0), tabStops: stops(371 * PT, TEXT_W),
    children: [...runs("Кількість балів: ", { size: 20 }), lineTo(), ...runs("  Оцінка ECTS ", { size: 20 }), lineTo()] }),
  C(`Тернопіль ${meta.year}`, {}, L1, { spacing: sp(L1, 84 * PT, 0) }),
];

// ---------- завдання з календарним планом (двосторонній аркуш, бланк з додатка Б) ----------
const T = front.task;
const LF = 324; // міжрядковий інтервал бланка завдання
const F12 = { size: 24 };
const underlined = (text) => [...runs(` ${text}`, { ...F12, underline: {} }), lineTo()];
// поле бланка: назва і вписаний текст, останній рядок якого підкреслено до правого поля
const field = (label, text, extra = {}) => new Paragraph({ alignment: AlignmentType.JUSTIFIED, spacing: sp(LF), tabStops: stops(TEXT_W),
  children: [...runs(label, F12), ...underlined(text)], ...extra });
const taskPage = [
  C("Міністерство освіти і науки України", F12, L1, { pageBreakBefore: true }),
  C("Тернопільський національний технічний університет імені Івана Пулюя", {}, L1, { spacing: sp(L1, 0, 14 * PT),
    border: { bottom: { style: BorderStyle.THICK_THIN_SMALL_GAP, size: 24, space: 6, color: "000000" } } }),
  field("Кафедра", "програмної інженерії"),
  field("Дисципліна", "Життєвий цикл ПЗ та DevOps-технології"),
  field("Спеціальність", "F2 «Інженерія програмного забезпечення»"),
  new Paragraph({ spacing: sp(LF), tabStops: stops(2600, 6000, TEXT_W), children: [
    ...runs("Курс", F12), ...underlined(meta.courseNum), ...runs(" Група", F12), ...underlined(meta.group),
    ...runs(" Семестр", F12), ...underlined(meta.semester)] }),
  C("ЗАВДАННЯ", { bold: true, size: 32 }, L1, { spacing: sp(L1, 22 * PT, 2 * PT) }),
  C("на курсовий проєкт", { bold: true, size: 24 }, L1, { spacing: sp(L1, 0, 16 * PT) }),
  field("Студентові", meta.studentDative, { spacing: sp(L1) }),
  C("(прізвище, ім’я, по батькові)", { size: 16 }, L1, { spacing: sp(L1, 0, 4 * PT) }),
  field("1. Тема проєкту", `«${meta.topic}»`),
  field("2. Термін здачі студентом закінченого проєкту", ""),
  field("3. Вихідні дані до проєкту", T.initial),
  field("4. Зміст розрахунково-пояснювальної записки (перелік питань, які підлягають розробці)", T.contents),
  field("5. Перелік графічного (ілюстративного) матеріалу, якщо передбачено", T.graphics),
  field("6. Дата видачі завдання", meta.issued),
];
const planWidths = colWidths([32, 241, 100, 122]);
const planCell = (text, i, { size = 24, center = false } = {}) => new TableCell({
  width: { size: planWidths[i], type: WidthType.DXA }, borders, margins: { top: 40, bottom: 40, left: 80, right: 80 }, verticalAlign: VerticalAlign.CENTER,
  children: [new Paragraph({ alignment: center ? AlignmentType.CENTER : AlignmentType.LEFT, spacing: sp(L1), children: runs(text, { size }) })],
});
const planRow = (cells) => new TableRow({ cantSplit: true, height: { value: 40 * PT, rule: HeightRule.ATLEAST }, children: cells });
const signW = [100 * PT, 80 * PT, 14 * PT, 302 * PT];
const taskBack = [
  C("КАЛЕНДАРНИЙ ПЛАН", { bold: true }, L1, { pageBreakBefore: true, spacing: sp(L1, 0, 4 * PT) }),
  mkTable([
    planRow(["№ п/п", "Назва етапів курсового проєкту", "Термін виконання етапів проєкту", "Примітка"].map((h, i) => planCell(h, i, { size: 20, center: true }))),
    ...T.plan.map(([name, term, note], i) => planRow([planCell(String(i + 1), 0, { center: true }), planCell(name, 1),
      planCell(term, 2, { center: true }), planCell(note, 3, { center: true })])),
  ], planWidths),
  new Paragraph({ spacing: sp(L1, 20 * PT, 0), children: [] }),
  formTable([
    ...signRows(["Студент", meta.studentFull, "(прізвище, ім’я, по батькові)"], signW, 0),
    ...signRows(["Керівник проєкту", meta.supervisor], signW, 12 * PT),
  ], signW, 0),
];

// ---------- основна частина ----------
renderBlocks(front.annotation);
renderBlocks(front.abstract);
renderBlocks(front.abbreviations);
const tocAt = body.length;
tocEntries.length = 0;
inToc = true;
renderBlocks(front.intro);
chapters.forEach((ch) => renderBlocks(ch));
renderBlocks(end.conclusions);
structuralHeading("СПИСОК ВИКОРИСТАНИХ ДЖЕРЕЛ");
numberingConfigs.push({ reference: "refs", levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", suffix: LevelSuffix.SPACE,
  alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 0, firstLine: INDENT } }, run: { font: FONT } } }] });
emit(...refOrder.map((k) => new Paragraph({ numbering: { reference: "refs", level: 0 }, alignment: AlignmentType.JUSTIFIED,
  spacing: sp(), children: runs(end.refs[k]) })));
inToc = false;

// ---------- зміст ----------
// Справжнє поле Word TOC за стилями Heading 1 і Heading 2 у такому самому блоці, який створює
// «Посилання – Зміст», тож його можна оновити кнопкою «Оновити таблицю» або клавішею F9.
// Оформлення тримається на стилях TOC 1 і TOC 2. Збережені в полі номери сторінок узято
// з попереднього проходу (state.json), щоб зміст був заповнений одразу після відкриття.
const xml = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// fromXmlString повертає обгортку документа без імені, потрібен сам елемент у ній
const importXml = (text) => ImportedXmlComponent.fromXmlString(text).root[0];
const fld = (type) => `<w:r><w:fldChar w:fldCharType="${type}"/></w:r>`;
const instr = (code) => `<w:r><w:instrText xml:space="preserve"> ${code} </w:instrText></w:r>`;
const tocRow = (e, i) => {
  const page = TOCPAGES[`${i}:${e.text}`] ?? "00";
  return `<w:p><w:pPr><w:pStyle w:val="TOC${e.level + 1}"/></w:pPr>`
    + (i === 0 ? fld("begin") + instr('TOC \\o "1-2" \\h \\z \\u') + fld("separate") : "")
    + `<w:hyperlink w:anchor="${tocAnchor(i)}" w:history="1"><w:r><w:t xml:space="preserve">${xml(e.text)}</w:t></w:r><w:r><w:tab/></w:r>`
    + `${fld("begin")}${instr(`PAGEREF ${tocAnchor(i)} \\h`)}${fld("separate")}<w:r><w:t>${page}</w:t></w:r>${fld("end")}</w:hyperlink></w:p>`;
};
const toc = [
  new Paragraph({ pageBreakBefore: true, alignment: AlignmentType.CENTER, keepNext: true, spacing: sp(LINE15, 0, BLANK),
    children: [new TextRun({ text: "ЗМІСТ", bold: true, font: FONT, size: 28 })] }),
  importXml(
    '<w:sdt><w:sdtPr><w:docPartObj><w:docPartGallery w:val="Table of Contents"/><w:docPartUnique/></w:docPartObj></w:sdtPr><w:sdtContent>'
    + tocEntries.map(tocRow).join("")
    + `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/></w:pPr>${fld("end")}</w:p></w:sdtContent></w:sdt>`),
];
body.splice(tocAt, 0, ...toc);

// ---------- додатки ----------
const appBody = [];
{
  const saved = body; body = appBody; lastBlank = true;
  for (const ap of end.appendices) {
    body.push(new Paragraph({ pageBreakBefore: body.length > 0, alignment: AlignmentType.RIGHT, spacing: sp(),
      children: [new TextRun({ text: `Додаток ${ap.letter}`, font: FONT })] }));
    body.push(new Paragraph({ alignment: AlignmentType.CENTER, keepNext: true, spacing: sp(LINE15, 0, BLANK),
      children: [new TextRun({ text: ap.title, bold: true, font: FONT })] }));
    lastBlank = true;
    renderBlocks(ap.blocks, { app: true });
  }
  body = saved;
}

// ---------- документ ----------
const pageProps = (extra = {}) => ({
  page: { size: { width: 11906, height: 16838 }, margin: { top: 1134, bottom: 1134, left: 1418, right: 567, header: 567, footer: 567 }, ...extra },
});
const emptyHeader = new Header({ children: [new Paragraph({ children: [] })] });
const numHeader = new Header({ children: [new Paragraph({ alignment: AlignmentType.RIGHT,
  children: [new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 28 })] })] });

const doc = new Document({
  creator: meta.studentFull,
  title: "Курсовий проєкт: " + meta.topic,
  styles: {
    default: {
      document: { run: { font: FONT, size: 28, color: "000000" }, paragraph: { spacing: { line: LINE15 } } },
      // оформлення заголовків за методичкою: TNR 14 жирний, розділи по центру великими літерами,
      // підрозділи з абзацного відступу; порожній рядок (14 pt × 1,5) між заголовком і текстом
      heading1: {
        run: { font: FONT, size: 28, bold: true, italics: false, color: "000000" },
        paragraph: { alignment: AlignmentType.CENTER, indent: { left: 0, firstLine: 0 }, keepNext: true, keepLines: true,
          spacing: { lineRule: "auto", line: LINE15, before: 0, after: BLANK }, outlineLevel: 0 },
      },
      heading2: {
        run: { font: FONT, size: 28, bold: true, italics: false, color: "000000" },
        paragraph: { alignment: AlignmentType.LEFT, indent: { left: 0, firstLine: INDENT }, keepNext: true, keepLines: true,
          spacing: { lineRule: "auto", line: LINE15, before: BLANK, after: BLANK }, outlineLevel: 1 },
      },
      // рядки змісту є посиланнями: без цього Word зробив би їх синіми з підкресленням
      hyperlink: { run: { color: "000000", underline: { type: "none" } } },
    },
    // Стилі рядків змісту. Word застосовує їх щоразу, коли оновлює зміст, тому оформлення не злітає:
    // TNR 14, інтервал 1,5, крапки до номера сторінки, підрозділи з відступом у два знаки.
    // Відступ праворуч не дає довгій назві зайти на номер сторінки.
    paragraphStyles: [1, 2].map((level) => ({
      id: `TOC${level}`, name: `toc ${level}`, basedOn: "Normal", next: "Normal", uiPriority: 39,
      run: { font: FONT, size: 28, color: "000000" },
      paragraph: {
        alignment: AlignmentType.LEFT, spacing: sp(), indent: { left: level === 1 ? 0 : 283, right: 567 },
        tabStops: [{ type: TabStopType.RIGHT, position: TEXT_W, leader: LeaderType.DOT }],
      },
    })),
  },
  numbering: { config: numberingConfigs },
  sections: [
    { properties: { ...pageProps() }, headers: { default: emptyHeader }, children: [...titlePage, ...taskPage, ...taskBack] },
    { properties: { type: SectionType.NEXT_PAGE, ...pageProps({ pageNumbers: { start: 3, formatType: NumberFormat.DECIMAL } }) },
      headers: { default: numHeader }, children: body },
    { properties: { type: SectionType.NEXT_PAGE, ...pageProps() }, headers: { default: emptyHeader },
      children: [...Array.from({ length: 13 }, () => EMPTY()),
        C("ДОДАТКИ", { bold: true })] },
    { properties: { type: SectionType.NEXT_PAGE, ...pageProps() }, headers: { default: emptyHeader }, children: appBody },
  ],
});

fs.writeFileSync(path.join(path.dirname(OUT), "meta.json"), JSON.stringify({
  toc: tocEntries.map((e, i) => ({ key: `${i}:${e.text}`, text: e.text, level: e.level })),
  tables: tableKeys, figs: figCount, refs: refOrder.length, apps: end.appendices.length,
  tabsMain: Object.keys(labels.t).length,
}, null, 1));
Packer.toBuffer(doc).then((buf) => { fs.writeFileSync(OUT, buf); console.log("written", OUT); });
