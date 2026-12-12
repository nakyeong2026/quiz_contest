"""보고서 PDF 만들기: report/src/report.html → report/1952_보고서.pdf

1. 목차(장·절 제목)를 채우고, 없는 그림은 「캡처 준비 중」 칸으로 바꾼 HTML을 만든다.
2. Edge(headless)로 A4 PDF를 만든다.
3. PyMuPDF로 각 제목이 놓인 쪽을 찾아 목차의 쪽 번호를 채우고 다시 만든다.
4. 쪽 번호를 찍는다(보고서 작성 지침 3.3절):
   표제지·목차는 로마 숫자 소문자를 아래 가운데에, 본문은 아라비아 숫자를 위 가운데에,
   장이 시작되는 쪽은 세되 번호를 찍지 않는다.
실행: python report/src/build.py
"""
import html
import os
import re
import subprocess
import sys

import pymupdf

HERE = os.path.dirname(os.path.abspath(__file__))
REPORT = os.path.dirname(HERE)
SRC = os.path.join(HERE, "report.html")
TMP_HTML = os.path.join(HERE, "_page.html")
TMP_PDF = os.path.join(HERE, "_page.pdf")
OUT = os.path.join(REPORT, "1952_보고서.pdf")
EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
ROMAN = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii"]


def headings(src):
    """h1, h2 가운데 id가 있는 것: (수준, id, 글자)"""
    out = []
    for m in re.finditer(r'<h([12]) id="([^"]+)"[^>]*>(.*?)</h\1>', src, re.S):
        text = html.unescape(re.sub(r"<[^>]+>", "", m.group(3))).strip()
        out.append((int(m.group(1)), m.group(2), text))
    return out


def fill(src, pages):
    items = []
    for level, hid, text in headings(src):
        p = pages.get(hid, "")
        items.append(
            f'<li class="l{level}"><span class="t">{html.escape(text)}</span>'
            f'<span class="d"></span><span class="p">{p}</span></li>'
        )
    src = src.replace("{{TOC}}", "\n".join(items))

    def img(m):
        path = os.path.normpath(os.path.join(HERE, m.group(1)))
        if os.path.exists(path):
            return m.group(0)
        name = os.path.basename(path)
        return (f'<div style="border:2px dashed #c00;padding:30mm 0;color:#c00">'
                f'캡처 준비 중: {name}</div>')

    return re.sub(r'<img src="([^"]+)"[^>]*>', img, src)


def render(src):
    with open(TMP_HTML, "w", encoding="utf-8") as f:
        f.write(src)
    if os.path.exists(TMP_PDF):
        os.remove(TMP_PDF)
    subprocess.run([
        EDGE, "--headless=new", "--disable-gpu", "--no-pdf-header-footer",
        "--allow-file-access-from-files", f"--print-to-pdf={TMP_PDF}",
        "file:///" + TMP_HTML.replace("\\", "/"),
    ], check=True, capture_output=True, timeout=120)
    return pymupdf.open(TMP_PDF)


def locate(doc, src):
    """각 제목이 처음 나오는 쪽(0부터). 목차 쪽 뒤에서만 찾는다."""
    toc_page = next(i for i, p in enumerate(doc) if "목차" in p.get_text()[:200])
    found, start = {}, toc_page + 1
    for level, hid, text in headings(src):
        for i in range(start, len(doc)):
            lines = [l.strip() for l in doc[i].get_text().splitlines()]
            if text in lines:
                found[hid] = i
                start = i
                break
        else:
            sys.exit(f"제목을 찾지 못함: {text}")
    return toc_page, found


def main():
    src = open(SRC, encoding="utf-8").read()
    for k, v in {"{{과목명}}": os.environ.get("R_SUBJECT", "{{과목명}}"),
                 "{{소속}}": os.environ.get("R_DEPT", "{{소속}}"),
                 "{{제출일}}": os.environ.get("R_DATE", "{{제출일}}")}.items():
        src = src.replace(k, v)

    doc = render(fill(src, {}))
    toc_page, idx = locate(doc, src)
    body0 = toc_page + 1  # 본문 첫 쪽 = 1쪽
    pages = {hid: i - body0 + 1 for hid, i in idx.items()}
    doc.close()

    doc = render(fill(src, pages))
    toc_page2, idx2 = locate(doc, src)
    if idx2 != idx or toc_page2 != toc_page:
        sys.exit("목차 쪽수를 넣자 쪽 배치가 바뀜. 다시 확인 필요")

    chapter_starts = {idx[hid] for lv, hid, _ in headings(src) if lv == 1}
    for i, page in enumerate(doc):
        w, h = page.rect.width, page.rect.height
        if i <= toc_page:
            label, y = ROMAN[i], h - 30
            if i == 0:
                continue  # 표제지: 세되 찍지 않음
        else:
            if i in chapter_starts:
                continue
            label, y = str(i - body0 + 1), 40
        tw = pymupdf.get_text_length(label, fontname="helv", fontsize=10)
        page.insert_text(((w - tw) / 2, y), label, fontname="helv", fontsize=10)

    doc.save(OUT, garbage=3, deflate=True)
    print(f"저장: {OUT}  쪽 {len(doc)}  목차 쪽 {toc_page + 1}")
    for lv, hid, text in headings(src):
        print(("  " if lv == 2 else "") + f"{text} … {pages[hid]}")
    doc.close()
    os.remove(TMP_HTML)
    os.remove(TMP_PDF)


if __name__ == "__main__":
    main()
