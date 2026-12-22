// Генератор пояснювальної записки курсового проєкту DORA Meter (.docx)
// за вимогами методичних вказівок ТНТУ до курсового проєкту (2026).
// Використання: node build.js <out.docx> [state.json]
const fs = require("fs");
const path = require("path");
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, ImageRun, Tab,
  AlignmentType, WidthType, BorderStyle, LevelFormat, Header, PageNumber, VerticalAlign,
  TableLayoutType, TabStopType, LeaderType, Math: OMath, MathRun, MathFraction, MathSubScript,
  SectionType, NumberFormat, LevelSuffix, HeadingLevel,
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

// Заголовки, що входять до змісту (від ВСТУПУ до ДОДАТКІВ), мають вбудовані стилі Word
// Heading 1 і Heading 2, щоб зміст можна було згенерувати в Word автоматично.
// АНОТАЦІЯ, ABSTRACT, ПЕРЕЛІК СКОРОЧЕНЬ і ЗМІСТ до змісту не входять і лишаються звичайними абзацами.
let inToc = false;
function structuralHeading(text, { toc = true } = {}) {
  const upper = text.toUpperCase();
  body.push(inToc
    ? new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: true, children: [new TextRun(upper)] })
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
    children: [new TextRun(text)],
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

// ---------- титульна сторінка ----------
const meta = front.meta;
const C = (text, opts = {}, line = LINE15, extra = {}) => new Paragraph({ alignment: AlignmentType.CENTER, spacing: sp(line), ...extra, children: runs(text, opts) });
const L = (text, opts = {}, line = LINE15, extra = {}) => new Paragraph({ alignment: AlignmentType.LEFT, spacing: sp(line), ...extra, children: runs(text, opts) });
function signTable(rows, widths) {
  // rows: [label, sign, name, captionSign, captionName]
  const trs = [];
  for (const r of rows) {
    if (r.span) {
      trs.push(new TableRow({ children: [cell(r.label || "", widths[0], { size: 28, line: 276, brd: noBorders }),
        new TableCell({ columnSpan: 2, width: { size: widths[1] + widths[2], type: WidthType.DXA }, borders: noBorders,
          margins: { top: 0, bottom: 0, left: 80, right: 80 },
          children: [new Paragraph({ spacing: sp(276), children: runs(r.span, { size: 28 }) })] })] }));
      continue;
    }
    trs.push(new TableRow({ children: [
      cell(r.label, widths[0], { size: 28, line: 276, brd: noBorders }),
      cell("____________", widths[1], { size: 28, line: 276, brd: noBorders, center: true }),
      cell(r.name, widths[2], { size: 28, line: 276, brd: noBorders, center: true }),
    ] }));
    trs.push(new TableRow({ children: [
      cell("", widths[0], { size: 18, line: 240, brd: noBorders }),
      cell("(підпис)", widths[1], { size: 18, line: 240, brd: noBorders, center: true }),
      cell(r.cap || "(прізвище та ініціали)", widths[2], { size: 18, line: 240, brd: noBorders, center: true }),
    ] }));
  }
  return mkTable(trs, widths, { borders: { top: none, bottom: none, left: none, right: none, insideHorizontal: none, insideVertical: none } });
}
const titlePage = [
  C("Міністерство освіти і науки України"),
  C("Тернопільський національний технічний університет імені Івана Пулюя"),
  C("Факультет комп’ютерно-інформаційних систем і програмної інженерії"),
  C("Кафедра програмної інженерії"),
  EMPTY(), EMPTY(),
  C("КУРСОВИЙ ПРОЄКТ", { bold: true, size: 32 }),
  C("з дисципліни"),
  C("«Життєвий цикл ПЗ та DevOps-технології»"),
  EMPTY(),
  C("на тему:"),
  C(`«${meta.topic}»`, { bold: true }),
  EMPTY(),
  signTable([
    { label: "Виконав:", span: `студент ${meta.course} курсу, групи ${meta.group}` },
    { label: "спеціальності", span: "F2 «Інженерія програмного забезпечення»" },
    { label: "", name: meta.student },
    { label: "Керівник", name: meta.supervisor },
    { label: "Завідувач кафедри", name: "____________________" },
    { label: "Члени комісії", name: "____________________" },
    { label: "", name: "____________________" },
    { label: "", span: " " },
    { label: "", span: "Оцінка за національною шкалою ______________" },
    { label: "", span: "Кількість балів: ______   Оцінка ECTS ______" },
  ], [2700, 2600, 4300]),
  EMPTY(), EMPTY(),
  C(`Тернопіль ${meta.year}`),
];

// ---------- завдання (двосторонній аркуш) ----------
const T = front.task;
const L115 = 300;
const numbered = (n, head, text) => new Paragraph({ alignment: AlignmentType.JUSTIFIED, spacing: sp(L115, 60, 0),
  children: [...runs(`${n}. ${head}`, {}), ...(text ? runs(" " + text, { underline: {} }) : [])] });
const taskPage = [
  C("Міністерство освіти і науки України", {}, L115, { pageBreakBefore: true }),
  C("Тернопільський національний технічний університет імені Івана Пулюя", {}, L115),
  EMPTY(L115),
  L("Кафедра програмної інженерії", {}, L115),
  L("Дисципліна «Життєвий цикл ПЗ та DevOps-технології»", {}, L115),
  L("Спеціальність F2 «Інженерія програмного забезпечення»", {}, L115),
  new Paragraph({ spacing: sp(L115), tabStops: [{ type: TabStopType.LEFT, position: 3400 }, { type: TabStopType.LEFT, position: 6800 }],
    children: [new TextRun({ font: FONT, children: [`Курс ${meta.courseNum}`, new Tab(), `Група ${meta.group}`, new Tab(), `Семестр ${meta.semester}`] })] }),
  EMPTY(L115),
  C("ЗАВДАННЯ", { bold: true }, L115),
  C("на курсовий проєкт", {}, L115),
  EMPTY(L115),
  new Paragraph({ spacing: sp(L115), children: [...runs("Студентові "), ...runs(meta.studentDative, { underline: {} })] }),
  new Paragraph({ spacing: sp(240), indent: { left: 1700 }, children: runs("(прізвище, ім’я, по батькові)", { size: 18 }) }),
  numbered(1, "Тема проєкту:", `«${meta.topic}»`),
  numbered(2, "Термін здачі студентом закінченого проєкту:", "________________"),
  numbered(3, "Вихідні дані до проєкту:", T.initial),
  numbered(4, "Зміст розрахунково-пояснювальної записки (перелік питань, які підлягають розробці):", T.contents),
  numbered(5, "Перелік графічного (ілюстративного) матеріалу:", T.graphics),
  numbered(6, "Дата видачі завдання:", meta.issued),
];
const planWidths = colWidths([8, 52, 24, 16]);
const taskBack = [
  C("КАЛЕНДАРНИЙ ПЛАН", { bold: true }, LINE15, { pageBreakBefore: true }),
  EMPTY(),
  mkTable([
    new TableRow({ cantSplit: true, children: ["№ з/п", "Назва етапів курсового проєкту", "Термін виконання етапів проєкту", "Примітка"]
      .map((h, i) => cell(h, planWidths[i], { bold: true, center: true })) }),
    ...T.plan.map(([name, term], i) => new TableRow({ cantSplit: true, children: [
      cell(String(i + 1), planWidths[0], { center: true }), cell(name, planWidths[1]),
      cell(term, planWidths[2], { center: true }), cell(i < T.plan.length - 1 ? "виконано" : "", planWidths[3], { center: true }),
    ] })),
  ], planWidths),
  EMPTY(), EMPTY(),
  signTable([
    { label: "Студент", name: meta.studentFull, cap: "(прізвище, ім’я, по батькові)" },
    { label: "Керівник проєкту", name: meta.supervisor },
  ], [2700, 2600, 4300]),
];

// ---------- основна частина ----------
renderBlocks(front.annotation);
renderBlocks(front.abstract);
renderBlocks(front.abbreviations);
// ЗМІСТ: статичний, номери сторінок з попереднього проходу (state.json);
// охоплює елементи від ВСТУП до СПИСКУ ВИКОРИСТАНИХ ДЖЕРЕЛ включно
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

// зміст: студент генерує його в Word за стилями заголовків, тому тут лише назва «ЗМІСТ»
// і порожні сторінки під нього (TOC_PAGES = обсяг змісту з двох рівнів, виміряний у режимі static)
const TOC_MODE = process.env.TOC_MODE || "blank";
const TOC_PAGES = 1;
const toc = [];
toc.push(new Paragraph({ pageBreakBefore: true, alignment: AlignmentType.CENTER, keepNext: true, spacing: sp(LINE15, 0, BLANK),
  children: [new TextRun({ text: "ЗМІСТ", bold: true, font: FONT, size: 28 })] }));
if (TOC_MODE === "blank") {
  toc.push(EMPTY());
  for (let i = 1; i < TOC_PAGES; i++) toc.push(new Paragraph({ pageBreakBefore: true, children: [] }));
} else tocEntries.forEach((e, i) => {
  const key = `${i}:${e.text}`;
  const pg = TOCPAGES[key] ?? "00";
  const left = [0, 283, 567][e.level];
  toc.push(new Paragraph({
    alignment: AlignmentType.LEFT, spacing: sp(), indent: { left, right: 400 },
    tabStops: [{ type: TabStopType.RIGHT, position: TEXT_W - left, leader: LeaderType.DOT }],
    children: [new TextRun({ font: FONT, children: [e.text, new Tab(), String(pg)] })],
  }));
});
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

// Титульний аркуш, завдання і календарний план тимчасово порожні: студент вставляє
// їх із власного шаблону, тому тут лишаються три чисті сторінки, щоб решта не зсунулася.
// Заготовки titlePage, taskPage і taskBack збережено вище для подальшого заповнення.
const FILL_FRONT = false;
const blankFrontPages = FILL_FRONT ? [...titlePage, ...taskPage, ...taskBack]
  : [EMPTY(), new Paragraph({ pageBreakBefore: true, children: [] }), new Paragraph({ pageBreakBefore: true, children: [] })];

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
    },
    // стилі елементів змісту, які Word застосує під час автоматичного створення змісту
    paragraphStyles: [
      { id: "TOC1", name: "toc 1", basedOn: "Normal", next: "Normal", uiPriority: 39,
        run: { font: FONT, size: 28 }, paragraph: { spacing: { lineRule: "auto", line: LINE15, before: 0, after: 0 }, indent: { left: 0, right: 400 } } },
      { id: "TOC2", name: "toc 2", basedOn: "Normal", next: "Normal", uiPriority: 39,
        run: { font: FONT, size: 28 }, paragraph: { spacing: { lineRule: "auto", line: LINE15, before: 0, after: 0 }, indent: { left: 283, right: 400 } } },
    ],
  },
  numbering: { config: numberingConfigs },
  sections: [
    { properties: { ...pageProps() }, headers: { default: emptyHeader }, children: blankFrontPages },
    { properties: { type: SectionType.NEXT_PAGE, ...pageProps({ pageNumbers: { start: 3, formatType: NumberFormat.DECIMAL } }) },
      headers: { default: numHeader }, children: body },
    { properties: { type: SectionType.NEXT_PAGE, ...pageProps() }, headers: { default: emptyHeader },
      children: [...Array.from({ length: 13 }, () => EMPTY()),
        new Paragraph({ heading: HeadingLevel.HEADING_1, spacing: sp(), children: [new TextRun("ДОДАТКИ")] })] },
    { properties: { type: SectionType.NEXT_PAGE, ...pageProps() }, headers: { default: emptyHeader }, children: appBody },
  ],
});

fs.writeFileSync(path.join(path.dirname(OUT), "meta.json"), JSON.stringify({
  toc: tocEntries.map((e, i) => ({ key: `${i}:${e.text}`, text: e.text, level: e.level })),
  tables: tableKeys, figs: figCount, refs: refOrder.length, apps: end.appendices.length,
  tabsMain: Object.keys(labels.t).length,
}, null, 1));
Packer.toBuffer(doc).then((buf) => { fs.writeFileSync(OUT, buf); console.log("written", OUT); });
