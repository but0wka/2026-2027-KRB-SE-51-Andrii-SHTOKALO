// Генератор пояснювальної записки курсового проєкту DORA Meter (.docx)
// за вимогами методичних вказівок ТНТУ до курсового проєкту (2026).
// Використання: node build.js <out.docx> [state.json]
const fs = require("fs");
const path = require("path");
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, ImageRun, Tab,
  AlignmentType, WidthType, BorderStyle, LevelFormat, Header, PageNumber, VerticalAlign,
  TableLayoutType, TabStopType, LeaderType, Math: OMath, MathRun, MathFraction, MathSubScript,
  SectionType, NumberFormat, LevelSuffix, HeadingLevel, Bookmark, ImportedXmlComponent, ExternalHyperlink,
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
const TOPS = STATE.tops || {}; // підрозділи, що починають сторінку

const front = require("./content/front.js");
const chapters = [require("./content/ch1.js"), require("./content/ch2.js"), require("./content/ch3.js")];
const end = require("./content/end.js");

const FONT = "Times New Roman";
const CODE_FONT = "Arial";
const CM = 567;
const INDENT = 709;            // 1,25 см
const LINE15 = 360;            // 1,5 інтервалу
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
const EMPTY = (extra = {}) => new Paragraph({ children: [], spacing: sp(), ...extra });

// ---------- емітер з контролем порожніх рядків ----------
let body = [];
let lastBlank = true;
function emit(...ps) { for (const p of ps) body.push(p); lastBlank = false; }
function blank() { if (!lastBlank) { body.push(EMPTY()); lastBlank = true; } }
// Заголовки не мають інтервалів «перед» і «після»: від тексту їх відділяють звичайні порожні
// рядки (п. 5.1 методички). Рядок після заголовка тримається разом із текстом, щоб заголовок
// не лишився сам унизу сторінки.
function blankAfterHeading() { body.push(EMPTY({ keepNext: true })); lastBlank = true; }

// Заголовки, що входять до змісту (від ВСТУПУ до аркуша ДОДАТКИ), мають вбудовані стилі Word
// Heading 1 і Heading 2: з них Word будує зміст. АНОТАЦІЯ, ABSTRACT, ПЕРЕЛІК СКОРОЧЕНЬ і ЗМІСТ
// лишаються звичайними абзацами. Додатки потрапляють до змісту через приховані поля TC.
let inToc = false;
// закладка, на яку посилається рядок змісту; номер збігається з порядком у tocEntries
const tocAnchor = (i) => `_Toc${210000001 + i}`;
const tocHeading = (text) => [new Bookmark({ id: tocAnchor(tocEntries.length), children: [new TextRun(text)] })];
function structuralHeading(text, { toc = true, newPage = true, blankAfter = true } = {}) {
  const upper = text.toUpperCase();
  body.push(inToc
    ? new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: newPage, children: tocHeading(upper) })
    : new Paragraph({
      pageBreakBefore: true, alignment: AlignmentType.CENTER, keepNext: true, spacing: sp(),
      children: [new TextRun({ text: upper, bold: true, font: FONT, size: 28 })],
    }));
  if (blankAfter) blankAfterHeading();
  if (toc) tocEntries.push({ level: 0, text });
}
function chapterHeading(text) {
  structuralHeading(text);
}
function subHeading(text, level) {
  if (level !== 1) throw new Error("only two heading levels are used: " + text);
  // на початку сторінки порожній рядок перед назвою підрозділу не ставиться (п. 5.1 методички)
  const top = TOPS[text.split(" ")[0]] === true;
  if (!top) blank();
  else if (lastBlank) body.pop();
  body.push(new Paragraph({ heading: HeadingLevel.HEADING_2, pageBreakBefore: top, children: tocHeading(text) }));
  blankAfterHeading();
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
  tableKeys.push({ id: label, after: tocEntries.length, keys: t.rows.map((r) => String(r[0]).split("\n")[0]) });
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
      case "link": emit(new Paragraph({ alignment: AlignmentType.LEFT, indent: { firstLine: INDENT }, spacing: sp(),
        children: [new ExternalHyperlink({ link: b.url, children: [new TextRun({ text: b.url, font: FONT })] })] })); break;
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

// ---------- титульний аркуш і завдання (офіційні бланки кафедри) ----------
// forms/*.xml – це розмітка бланків .doc, наданих кафедрою (по одному елементу тіла документа
// в рядку), де в порожніх місцях стоять поля {{...}}. Тут поля лише заповнюються даними.
const meta = front.meta;
const xml = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// fromXmlString повертає обгортку документа без імені, потрібен сам елемент у ній
const importXml = (text) => ImportedXmlComponent.fromXmlString(text).root[0];
// текст, розкладений на рядки бланка: topic -> topic1, topic2, ...
const formLines = (name, lines) => Object.fromEntries(lines.map((line, i) => [`${name}${i + 1}`, line]));
function form(file, values) {
  const used = new Set();
  const text = fs.readFileSync(path.join(DIR, "forms", file), "utf8")
    .replace(/\{\{(\w+)\}\}/g, (_, key) => { used.add(key); return xml(values[key] ?? ""); });
  const lost = Object.keys(values).filter((key) => !used.has(key));
  if (lost.length) throw new Error(`${file}: no place for ${lost.join(", ")}`);
  return text.trim().split("\n").map(importXml);
}
const T = front.task;
const titleForm = form("title.xml", {
  department: `Кафедра ${meta.department}`, discipline: `дисципліни «${meta.discipline}»`, ...formLines("topic", meta.topicLines),
  course: meta.course, group: meta.group, ...formLines("speciality", meta.specialityLines),
  student: meta.student, supervisor: meta.supervisor, year: meta.year,
});
const taskForm = form("task.xml", {
  department: meta.department, discipline: `«${meta.discipline}»`, speciality: meta.specialityLines.join(" "),
  course: meta.course, group: meta.group, semester: meta.semester, student: meta.studentDative,
  ...formLines("topic", meta.topicLines), deadline: T.deadline, ...formLines("initial", T.initial),
  ...formLines("contents", T.contents), ...formLines("graphics", T.graphics), issued: meta.issued,
  ...Object.assign({}, ...T.plan.map(([stage, term, note], i) => ({
    [`n${i + 1}`]: `${i + 1}`, [`stage${i + 1}`]: stage, [`term${i + 1}`]: term, [`note${i + 1}`]: note }))),
  studentFull: meta.studentFull, supervisor: meta.supervisor,
});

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
// ---------- додатки ----------
// П. 5.9 методички: окремий аркуш зі словом ДОДАТКИ, кожен додаток з нової сторінки, праворуч
// «Додаток А», нижче заголовок по центру; сторінки з додатками не нумеруються. Тому в змісті
// аркуш ДОДАТКИ має номер сторінки, а рядки додатків його не мають (ключ \n у полі TC).
const mainBody = body;
body = Array.from({ length: 13 }, () => EMPTY());
structuralHeading("ДОДАТКИ", { newPage: false, blankAfter: false });
inToc = false;
const appSheet = body;
body = []; lastBlank = true;
for (const ap of end.appendices) {
  const entry = `Додаток ${ap.letter} ${ap.title}`;
  const anchor = tocAnchor(tocEntries.length);
  tocEntries.push({ level: 1, text: entry, page: false });
  body.push(new Paragraph({ style: "AppendixLabel", pageBreakBefore: body.length > 0, children: [new TextRun(`Додаток ${ap.letter}`)] }));
  body.push(new Paragraph({ style: "AppendixTitle", children: [
    new Bookmark({ id: anchor, children: [
      ...["begin", null, "end"].map((type) => importXml(`<w:r><w:rPr><w:vanish/></w:rPr>${type
        ? `<w:fldChar w:fldCharType="${type}"/>` : `<w:instrText xml:space="preserve"> TC "${xml(entry)}" \\l 2 \\n </w:instrText>`}</w:r>`)),
      new TextRun(ap.title)] })] }));
  blankAfterHeading();
  renderBlocks(ap.blocks, { app: true });
  if (lastBlank) body.pop(); // порожній рядок у кінці додатка міг би створити порожню сторінку
}
const appBody = body;
body = mainBody;

// ---------- зміст ----------
// Справжнє поле Word TOC за стилями Heading 1 і Heading 2 та полями TC (ключ \f, назви додатків)
// у такому самому блоці, який створює «Посилання – Зміст», тож його можна оновити кнопкою «Оновити таблицю» або клавішею F9.
// Оформлення тримається на стилях TOC 1 і TOC 2. Збережені в полі номери сторінок узято
// з попереднього проходу (state.json), щоб зміст був заповнений одразу після відкриття.
const fld = (type) => `<w:r><w:fldChar w:fldCharType="${type}"/></w:r>`;
const instr = (code) => `<w:r><w:instrText xml:space="preserve"> ${code} </w:instrText></w:r>`;
const tocRow = (e, i) => {
  const page = TOCPAGES[`${i}:${e.text}`] ?? "00";
  return `<w:p><w:pPr><w:pStyle w:val="TOC${e.level + 1}"/></w:pPr>`
    + (i === 0 ? fld("begin") + instr('TOC \\f \\o "1-2" \\h \\z') + fld("separate") : "")
    + `<w:hyperlink w:anchor="${tocAnchor(i)}" w:history="1"><w:r><w:t xml:space="preserve">${xml(e.text)}</w:t></w:r>`
    + (e.page === false ? "" : `<w:r><w:tab/></w:r>${fld("begin")}${instr(`PAGEREF ${tocAnchor(i)} \\h`)}${fld("separate")}<w:r><w:t>${page}</w:t></w:r>${fld("end")}`)
    + "</w:hyperlink></w:p>";
};
const toc = [
  new Paragraph({ pageBreakBefore: true, alignment: AlignmentType.CENTER, keepNext: true, spacing: sp(),
    children: [new TextRun({ text: "ЗМІСТ", bold: true, font: FONT, size: 28 })] }),
  EMPTY({ keepNext: true }),
  importXml(
    '<w:sdt><w:sdtPr><w:docPartObj><w:docPartGallery w:val="Table of Contents"/><w:docPartUnique/></w:docPartObj></w:sdtPr><w:sdtContent>'
    + tocEntries.map(tocRow).join("")
    + `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/></w:pPr>${fld("end")}</w:p></w:sdtContent></w:sdt>`),
];
body.splice(tocAt, 0, ...toc);

// ---------- документ ----------
const pageProps = (extra = {}) => ({
  page: { size: { width: 11906, height: 16838 }, margin: { top: 1134, bottom: 1134, left: 1418, right: 567, header: 567, footer: 567 }, ...extra },
});
const emptyHeader = new Header({ children: [new Paragraph({ children: [] })] });
// бланки мають власні поля сторінки
const formProps = (margin) => ({ type: SectionType.NEXT_PAGE,
  page: { size: { width: 11906, height: 16838 }, margin: { left: 1418, right: 567, footer: 0, ...margin } } });
const formHeader = new Header({ children: [new Paragraph({ style: "FormTitle", children: [] })] });
const noHeader = new Header({ children: [new Paragraph({ spacing: { lineRule: "exact", line: 20 }, children: [] })] });
const numHeader = new Header({ children: [new Paragraph({ alignment: AlignmentType.RIGHT,
  children: [new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 28 })] })] });

const doc = new Document({
  creator: meta.studentFull,
  title: "Курсовий проєкт: " + meta.topic,
  styles: {
    default: {
      document: { run: { font: FONT, size: 28, color: "000000" }, paragraph: { spacing: { line: LINE15 } } },
      // оформлення заголовків за методичкою: TNR 14 жирний, розділи по центру великими літерами,
      // підрозділи з абзацного відступу; інтервалів немає, порожні рядки стоять окремими абзацами
      heading1: {
        run: { font: FONT, size: 28, bold: true, italics: false, color: "000000" },
        paragraph: { alignment: AlignmentType.CENTER, indent: { left: 0, firstLine: 0 }, keepNext: true, keepLines: true,
          spacing: sp(), outlineLevel: 0 },
      },
      heading2: {
        run: { font: FONT, size: 28, bold: true, italics: false, color: "000000" },
        paragraph: { alignment: AlignmentType.LEFT, indent: { left: 0, firstLine: INDENT }, keepNext: true, keepLines: true,
          spacing: sp(), outlineLevel: 1 },
      },
      // рядки змісту є посиланнями: без цього Word зробив би їх синіми з підкресленням
      hyperlink: { run: { color: "000000", underline: { type: "none" } } },
    },
    // Стилі рядків змісту. Word застосовує їх щоразу, коли оновлює зміст, тому оформлення не злітає:
    // TNR 14, інтервал 1,5, крапки до номера сторінки, підрозділи з відступом у два знаки.
    // Відступ праворуч не дає довгій назві зайти на номер сторінки.
    paragraphStyles: [...[1, 2].map((level) => ({
      id: `TOC${level}`, name: `toc ${level}`, basedOn: "Normal", next: "Normal", uiPriority: 39,
      run: { font: FONT, size: 28, color: "000000" },
      paragraph: {
        alignment: AlignmentType.LEFT, spacing: sp(), indent: { left: level === 1 ? 0 : 283, right: 567 },
        tabStops: [{ type: TabStopType.RIGHT, position: TEXT_W, leader: LeaderType.DOT }],
      },
    })),
    // «Додаток А» має рівень структури, щоб додатки було видно в області навігації Word
    { id: "AppendixLabel", name: "Додаток", basedOn: "Normal", next: "AppendixTitle",
      run: { font: FONT, size: 28 }, paragraph: { alignment: AlignmentType.RIGHT, spacing: sp(), keepNext: true, outlineLevel: 2 } },
    { id: "AppendixTitle", name: "Назва додатка", basedOn: "Normal", next: "Normal",
      run: { font: FONT, size: 28, bold: true }, paragraph: { alignment: AlignmentType.CENTER, spacing: sp(), keepNext: true } },
    // основні стилі бланків: у кожного бланка свій, як у файлах кафедри
    { id: "FormTitle", name: "Бланк титулу", basedOn: "Normal", run: { font: FONT, size: 24 },
      paragraph: { alignment: AlignmentType.LEFT, spacing: sp(240) } },
    { id: "FormTask", name: "Бланк завдання", basedOn: "Normal", run: { font: FONT, size: 28 },
      paragraph: { alignment: AlignmentType.JUSTIFIED, spacing: sp(240) } }],
  },
  numbering: { config: numberingConfigs },
  sections: [
    { properties: formProps({ top: 623, bottom: 567, header: 567 }), headers: { default: formHeader }, children: titleForm },
    { properties: formProps({ top: 567, bottom: 567, header: 0 }), headers: { default: noHeader }, children: taskForm },
    { properties: { type: SectionType.NEXT_PAGE, ...pageProps({ pageNumbers: { start: 3, formatType: NumberFormat.DECIMAL } }) },
      headers: { default: numHeader }, children: body },
    { properties: { type: SectionType.NEXT_PAGE, ...pageProps() }, headers: { default: numHeader }, children: appSheet },
    { properties: { type: SectionType.NEXT_PAGE, ...pageProps() }, headers: { default: emptyHeader }, children: appBody },
  ],
});

fs.writeFileSync(path.join(path.dirname(OUT), "meta.json"), JSON.stringify({
  toc: tocEntries.map((e, i) => ({ key: `${i}:${e.text}`, text: e.text, level: e.level, page: e.page !== false })),
  tables: tableKeys, figs: figCount, refs: refOrder.length, apps: end.appendices.length,
  tabsMain: Object.keys(labels.t).length,
}, null, 1));
Packer.toBuffer(doc).then((buf) => { fs.writeFileSync(OUT, buf); console.log("written", OUT); });
