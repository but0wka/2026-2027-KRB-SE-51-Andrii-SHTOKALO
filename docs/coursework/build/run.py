"""Збирання записки: docx -> pdf, обчислення сторінок змісту, статистики анотації
та розривів таблиць («Продовження таблиці») до стабільного стану."""
import json
import os
import re
import subprocess
import sys
import zipfile

B = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(B, "out")
os.makedirs(OUT, exist_ok=True)
DOCX = os.path.join(OUT, "kp.docx")
PDF = os.path.join(OUT, "kp.pdf")
STATE = os.path.join(B, "state.json")
# LibreOffice: обгортка з sandbox-середовища, якщо є, інакше soffice з PATH
SOFFICE = os.environ.get("SOFFICE_PY", "/mnt/skills/public/docx/scripts/office/soffice.py")
ENV = dict(os.environ, NODE_PATH=subprocess.run(["npm", "root", "-g"], capture_output=True, text=True).stdout.strip())


def build():
    r = subprocess.run(["node", os.path.join(B, "build.js"), DOCX, STATE], capture_output=True, text=True, env=ENV)
    if r.returncode:
        sys.exit(r.stderr)
    if r.stderr.strip():
        print(r.stderr.strip())
    # прибрати записи каталогів із zip (Word через хмарні сервіси їх не любить)
    # і задати формулам розмір основного тексту (14 pt) і шрифт Cambria Math
    tmp = DOCX + ".tmp"
    mrpr = '<m:r><w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/><w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr>'
    with zipfile.ZipFile(DOCX) as zin, zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as zout:
        for it in zin.infolist():
            if it.filename.endswith("/"):
                continue
            data = zin.read(it.filename)
            if it.filename == "word/document.xml":
                data = data.decode("utf-8").replace("<m:r>", mrpr).encode("utf-8")
            zout.writestr(it, data)
    os.replace(tmp, DOCX)
    cmd = ["python3", SOFFICE] if os.path.exists(SOFFICE) else ["soffice"]
    subprocess.run(cmd + ["--headless", "--convert-to", "pdf", "--outdir", OUT, DOCX], capture_output=True)


def pages(mode="-layout"):
    t = subprocess.run(["pdftotext", mode, PDF, "-"], capture_output=True, text=True).stdout
    res = t.split("\f")
    if res and not res[-1].strip():
        res.pop()
    return res


def norm(s):
    return re.sub(r"\s+", " ", s.replace(" ", " ").replace("\u2011", "-")).strip()


def analyse(pgs, meta):
    flat = [norm(p) for p in pgs]
    # друкований номер: сторінка АНОТАЦІЯ має номер 3 (титул – 1, завдання – 2)
    ann = next(i for i, p in enumerate(pgs) if any(norm(l) == "АНОТАЦІЯ" for l in p.splitlines()))
    printed = lambda i: i - ann + 3
    toc_phys = next(i for i, p in enumerate(flat) if p.startswith("ЗМІСТ") or " ЗМІСТ " in p[:30])
    # кінець змісту – перша сторінка з ВСТУП як заголовком після змісту
    toc = {}
    start = toc_phys + 1
    for e in meta["toc"]:
        key = norm(e["text"])[:45]
        found = None
        for i in range(start, len(flat)):
            if i <= toc_phys:
                continue
            body = flat[i]
            # заголовок на сторінці (не рядок змісту): шукаємо на початку рядка у layout-тексті
            lines = [norm(x) for x in pgs[i].splitlines() if x.strip()]
            if any(l.startswith(key) or l.startswith(key.upper()) for l in lines):
                found = i
                break
        if found is None:
            print("TOC NOT FOUND:", e["text"])
            continue
        toc[e["key"]] = printed(found)
        start = found
    refs_heading = next(i for i in range(len(flat)) if any(norm(l) == "СПИСОК ВИКОРИСТАНИХ ДЖЕРЕЛ" for l in pgs[i].splitlines()))
    apps_page = next(i for i in range(len(flat)) if norm(pgs[i]) == "ДОДАТКИ")
    stats = {"pages": printed(apps_page - 1), "figs": meta["figs"], "tabs": len(meta["tables"]), "apps": meta["apps"], "refs": meta["refs"]}
    return toc, stats, refs_heading, apps_page


def table_splits(pgs, meta, splits, breaks):
    """Послідовно, у порядку документа, виправляє першу таблицю, розміщення якої
    не відповідає сторінкам: перенос заголовка разом із таблицею або новий розрив
    із підписом «Продовження таблиці». Повертає True, якщо щось змінено."""
    # порівняння без пробілів: вузькі комірки розривають слова без дефіса
    text = ""
    offs = []
    for p in pgs:
        offs.append(len(text))
        text += re.sub(r"\s+", "", p.replace("\u2011", "-"))

    def page(pos):
        return max(i for i, o in enumerate(offs) if o <= pos)

    for tb in meta["tables"]:
        tid = tb["id"]
        pos = text.find(f"Таблиця{tid}–")
        if pos < 0:
            print("table caption not found", tid)
            continue
        cap_page = page(pos)
        pg = []
        for k in tb["keys"]:
            key = re.sub(r"\s+", "", re.sub(r"[`$]|\{[a-z]+:[^}]*\}", "", k))[:16]
            f = text.find(key, pos)
            if f < 0:
                print("row not found", tid, key)
                pg.append(pg[-1] if pg else cap_page)
                continue
            pg.append(page(f))
            pos = f + len(key)
        if pg and pg[0] != cap_page and not breaks.get(tid):
            breaks[tid] = True
            splits[tid] = []  # таблиця почнеться з нової сторінки, розриви – заново
            print("break before", tid)
            return True
        old = splits.get(tid, [])
        bounds = [0] + old + [len(pg)]
        for a, b in zip(bounds[:-1], bounds[1:]):
            ch = [i for i in range(a + 1, b) if pg[i] != pg[i - 1]]
            if ch:
                # розриви після цього сегмента обчислюються заново
                splits[tid] = [s for s in old if s <= a] + [ch[0]]
                print("split", tid, splits[tid], pg)
                return True
    return False


def main():
    state = json.load(open(STATE)) if os.path.exists(STATE) else {}
    state.setdefault("splits", {})
    state.setdefault("breaks", {})
    if "--reset" in sys.argv:
        state["splits"], state["breaks"] = {}, {}
    for it in range(40):
        build()
        meta = json.load(open(os.path.join(OUT, "meta.json")))
        pgs = pages()
        toc, stats, _, apps_page = analyse(pgs, meta)
        changed = table_splits(pages("-raw"), meta, state["splits"], state["breaks"])
        if toc != state.get("toc") or stats != state.get("stats"):
            changed = True
        state["toc"], state["stats"] = toc, stats
        json.dump(state, open(STATE, "w"), ensure_ascii=False, indent=1)
        print(f"pass {it}: physical pages {len(pgs)}, numbered up to references {stats['pages']}, changed={changed}")
        if not changed:
            break


if __name__ == "__main__":
    main()
