"""Збирання пояснювальної записки: docx -> pdf і повторні проходи, доки не
стабілізуються номери сторінок змісту, лічильники анотації та розриви таблиць
з підписом «Продовження таблиці».

Використання: python3 run.py [--reset]
  --reset  обчислити розриви таблиць заново (після зміни тексту)
"""

import itertools
import json
import os
import re
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

BUILD_DIR = Path(__file__).resolve().parent
OUT = BUILD_DIR / "out"
DOCX = OUT / "kp.docx"
PDF = OUT / "kp.pdf"
STATE = BUILD_DIR / "state.json"
# LibreOffice: обгортка sandbox-середовища, якщо вона є, інакше soffice з PATH
SOFFICE_PY = Path(os.environ.get("SOFFICE_PY", "/mnt/skills/public/docx/scripts/office/soffice.py"))
MAX_PASSES = 40
# формули: розмір основного тексту (14 pt) і шрифт Cambria Math
MATH_RUN = (
    '<m:r><w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>'
    '<w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr>'
)


def tool(name: str) -> str:
    path = shutil.which(name)
    if path is None:
        sys.exit(f"{name} not found in PATH")
    return path


def run(args: list[str], **kwargs) -> subprocess.CompletedProcess:
    # аргументи формує сам скрипт, зовнішнього введення немає
    return subprocess.run(args, capture_output=True, text=True, check=False, **kwargs)  # noqa: S603


def build(env: dict) -> None:
    r = run([tool("node"), str(BUILD_DIR / "build.js"), str(DOCX), str(STATE)], env=env)
    if r.returncode:
        sys.exit(r.stderr)
    if r.stderr.strip():
        print(r.stderr.strip())
    # прибрати записи каталогів із zip: Word через хмарні сервіси їх не відкриває
    tmp = DOCX.with_suffix(".tmp")
    with zipfile.ZipFile(DOCX) as zin, zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as zout:
        for item in zin.infolist():
            if item.filename.endswith("/"):
                continue
            data = zin.read(item.filename)
            if item.filename == "word/document.xml":
                text = data.decode("utf-8").replace("<m:r>", MATH_RUN)
                # бібліотека docx дає всім закладкам заголовків однаковий id, а Word вимагає різних;
                # закладки не вкладені, тому початок і кінець нумеруються в тому самому порядку
                for tag in ("bookmarkStart", "bookmarkEnd"):
                    numbers = itertools.count(1)
                    text = re.sub(
                        rf'(<w:{tag}\b[^>]*?\bw:id=")[^"]*', lambda m, n=numbers: m.group(1) + str(next(n)), text
                    )
                # бібліотека ставить розрив розділу в окремий порожній абзац; переносимо його в останній
                # абзац розділу, щоб бланки не виходили на зайву сторінку
                text = re.sub(
                    r"(<w:p>(?:(?!</w:p>).)*?)</w:pPr>((?:(?!</?w:p>).)*)</w:p><w:p><w:pPr>(<w:sectPr\b.*?</w:sectPr>)</w:pPr></w:p>",
                    r"\1\3</w:pPr>\2</w:p>",
                    text,
                )
                data = text.encode("utf-8")
            if item.filename == "word/styles.xml":
                # Word записує вбудовані стилі заголовків малими літерами («heading 1»)
                text = data.decode("utf-8")
                for level in ("1", "2"):
                    text = text.replace(f'<w:name w:val="Heading {level}"/>', f'<w:name w:val="heading {level}"/>')
                data = text.encode("utf-8")
            zout.writestr(item, data)
    tmp.replace(DOCX)
    soffice = [sys.executable, str(SOFFICE_PY)] if SOFFICE_PY.exists() else [tool("soffice")]
    run([*soffice, "--headless", "--convert-to", "pdf", "--outdir", str(OUT), str(DOCX)])


def pages(mode: str = "-layout") -> list[str]:
    text = run([tool("pdftotext"), mode, str(PDF), "-"]).stdout
    result = text.split("\f")
    if result and not result[-1].strip():
        result.pop()
    return result


def norm(s: str) -> str:
    return re.sub(r"\s+", " ", s.replace(" ", " ").replace("‑", "-")).strip()


def has_line(page: str, text: str) -> bool:
    return any(norm(line) == text for line in page.splitlines())


def analyse(pgs: list[str], meta: dict) -> tuple[dict, dict]:
    """Номери сторінок пунктів змісту та статистика для анотації."""
    flat = [norm(p) for p in pgs]
    # друкований номер: сторінка АНОТАЦІЯ має номер 3 (титул – 1, завдання – 2)
    ann = next(i for i, p in enumerate(pgs) if has_line(p, "АНОТАЦІЯ"))

    def printed(i: int) -> int:
        return i - ann + 3

    toc_page = next(i for i, p in enumerate(pgs) if has_line(p, "ЗМІСТ"))
    toc = {}
    start = toc_page + 1
    for entry in meta["toc"]:
        if not entry["page"]:  # сторінки додатків не нумеруються
            continue
        key = norm(entry["text"])[:45]
        found = None
        for i in range(start, len(flat)):
            # заголовок шукаємо на початку рядка, щоб не сплутати з рядком змісту
            lines = [norm(x) for x in pgs[i].splitlines() if x.strip()]
            if any(line.startswith((key, key.upper())) for line in lines):
                found = i
                break
        if found is None:
            print("TOC NOT FOUND:", entry["text"])
            continue
        toc[entry["key"]] = printed(found)
        start = found
    apps_page = next(i for i, p in enumerate(flat) if re.fullmatch(r"(\d+ )?ДОДАТКИ", p))
    stats = {
        "pages": printed(apps_page - 1),
        "figs": meta["figs"],
        "tabs": len(meta["tables"]),
        "apps": meta["apps"],
        "refs": meta["refs"],
    }
    return toc, stats


def table_splits(pgs: list[str], meta: dict, splits: dict, breaks: dict) -> bool:
    """Послідовно, у порядку документа, виправляє першу таблицю, розміщення якої
    не відповідає сторінкам: перенос заголовка разом із таблицею або новий розрив
    із підписом «Продовження таблиці». Повертає True, якщо щось змінено."""
    # порівняння без пробілів: вузькі комірки розривають слова без дефіса
    text = ""
    offsets = []
    for p in pgs:
        offsets.append(len(text))
        text += re.sub(r"\s+", "", p.replace("‑", "-"))

    def page(pos: int) -> int:
        return max(i for i, o in enumerate(offsets) if o <= pos)

    for table in meta["tables"]:
        tid = table["id"]
        pos = text.find(f"Таблиця{tid}–")
        if pos < 0:
            print("table caption not found", tid)
            continue
        caption_page = page(pos)
        row_pages = []
        for k in table["keys"]:
            key = re.sub(r"\s+", "", re.sub(r"[`$]|\{[a-z]+:[^}]*\}", "", k))[:16]
            found = text.find(key, pos)
            if found < 0:
                print("row not found", tid, key)
                row_pages.append(row_pages[-1] if row_pages else caption_page)
                continue
            row_pages.append(page(found))
            pos = found + len(key)
        if row_pages and row_pages[0] != caption_page and not breaks.get(tid):
            breaks[tid] = True
            splits[tid] = []  # таблиця почнеться з нової сторінки, розриви – заново
            print("break before", tid)
            return True
        old = splits.get(tid, [])
        bounds = [0, *old, len(row_pages)]
        for a, b in zip(bounds[:-1], bounds[1:], strict=True):
            moved = [i for i in range(a + 1, b) if row_pages[i] != row_pages[i - 1]]
            if moved:
                # розриви після цього сегмента обчислюються заново
                splits[tid] = [s for s in old if s <= a] + [moved[0]]
                print("split", tid, splits[tid], row_pages)
                return True
    return False


def heading_tops(pgs: list[str], meta: dict, state: dict) -> bool:
    """Підрозділ, що опинився першим на сторінці, отримує розрив сторінки замість
    порожнього рядка перед назвою. Повертає True, якщо знайдено новий такий підрозділ."""
    toc_page = next(i for i, p in enumerate(pgs) if has_line(p, "ЗМІСТ"))
    first_lines = []
    for p in pgs[toc_page + 1 :]:
        lines = [norm(x) for x in p.splitlines() if x.strip()]
        # перший рядок сторінки – її номер у колонтитулі
        first_lines.append(next((x for x in lines if not re.fullmatch(r"\d+", x)), ""))
    for i, entry in enumerate(meta["toc"]):
        key = entry["text"].split(" ")[0]
        if not re.fullmatch(r"\d\.\d", key) or key in state["tops"]:
            continue
        if any(line.startswith(norm(entry["text"])[:30]) for line in first_lines):
            state["tops"][key] = True
            # розриви таблиць після цього місця обчислюються заново
            for table in meta["tables"]:
                if table["after"] > i:
                    state["splits"].pop(table["id"], None)
                    state["breaks"].pop(table["id"], None)
            print("page starts with", key)
            return True
    return False


def main() -> None:
    OUT.mkdir(exist_ok=True)
    env = dict(os.environ, NODE_PATH=run([tool("npm"), "root", "-g"]).stdout.strip())
    state = json.loads(STATE.read_text(encoding="utf-8")) if STATE.exists() else {}
    state.setdefault("splits", {})
    state.setdefault("breaks", {})
    state.setdefault("tops", {})
    if "--reset" in sys.argv:
        state["splits"], state["breaks"], state["tops"] = {}, {}, {}
    for n in range(MAX_PASSES):
        build(env)
        meta = json.loads((OUT / "meta.json").read_text(encoding="utf-8"))
        pgs = pages()
        toc, stats = analyse(pgs, meta)
        changed = table_splits(pages("-raw"), meta, state["splits"], state["breaks"])
        if not changed:
            changed = heading_tops(pgs, meta, state)
        if toc != state.get("toc") or stats != state.get("stats"):
            changed = True
        state["toc"], state["stats"] = toc, stats
        STATE.write_text(json.dumps(state, ensure_ascii=False, indent=1), encoding="utf-8")
        print(f"pass {n}: physical pages {len(pgs)}, numbered up to references {stats['pages']}, changed={changed}")
        if not changed:
            break


if __name__ == "__main__":
    main()
