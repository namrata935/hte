#!/usr/bin/env python3
"""Builds the editable Word (.docx) version of the BedFlow report.

Run from the repo root:  python3 docs/report/build_docx.py
Reuses the content, team and diagrams from build_report.py, so edit TEAM etc. there.
The contents / list-of-figures / list-of-tables are real Word fields: in Word, right-click
them and choose "Update field" (Word also offers to update them when the file opens).
"""
import base64, io, json, re, subprocess, sys
from pathlib import Path

from bs4 import BeautifulSoup, NavigableString
from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK, WD_TAB_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Mm, Pt, RGBColor, Emu
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))
import build_report as br

OUT = br.OUT
FONT = 'Times New Roman'
ORANGE, NAVY, RED, MAROON = 'D9731A', '1F3A63', 'E00000', '7A2D2D'
TEXT_W_MM = 160

# ------------------------------------------------------------ content + pages
inner = br.body()                      # fills br.H, br.FIGS, br.TABS
body_html = f'<!doctype html><html><head><meta charset="utf-8"><style>{br.CSS}</style></head><body>{inner}</body></html>'
tmp_pdf = OUT / '_body_for_pages.pdf'
br.render(body_html, tmp_pdf, True)
pages, _ = br.find_pages(tmp_pdf)
tmp_pdf.unlink(missing_ok=True)

# svg diagrams -> png (in document order)
svgs = re.findall(r'<svg .*?</svg>', inner, re.S)
svg_dir = OUT / '_svg'
svg_dir.mkdir(exist_ok=True)
page_html = '<html><body style="margin:0;background:#fff">' + ''.join(
    f'<div id="s{i}" style="width:900px;padding:6px;background:#fff">{s}</div>' for i, s in enumerate(svgs)) + '</body></html>'
(svg_dir / 'all.html').write_text(page_html)
js = r"""
const { chromium } = require('/Users/namratasrinivasa/Desktop/VII-sem/hte/node_modules/playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ deviceScaleFactor: 2, viewport: { width: 920, height: 800 } });
  await p.goto('file://' + process.argv[2] + '/all.html');
  const n = await p.locator('div[id^=s]').count();
  for (let i = 0; i < n; i++) await p.locator('#s' + i).screenshot({ path: process.argv[2] + '/s' + i + '.png' });
  await b.close();
})();
"""
(svg_dir / 'r.cjs').write_text(js)
subprocess.run(['node', str(svg_dir / 'r.cjs'), str(svg_dir)], check=True)

# ------------------------------------------------------------------ doc setup
doc = Document()
st = doc.styles['Normal']
st.font.name = FONT; st.font.size = Pt(12)
st.element.rPr.rFonts.set(qn('w:eastAsia'), FONT)


def set_font(style, size, bold=True, color=None):
    style.font.name = FONT; style.font.size = Pt(size); style.font.bold = bold
    style.font.color.rgb = RGBColor.from_string(color or '000000')
    style.element.get_or_add_rPr().rFonts.set(qn('w:eastAsia'), FONT)
    rf = style.element.rPr.rFonts
    for a in ('w:ascii', 'w:hAnsi', 'w:cs'):
        rf.set(qn(a), FONT)


for name, size in (('Heading 1', 18), ('Heading 2', 15), ('Heading 3', 12.5)):
    s = doc.styles[name]; set_font(s, size)
    s.paragraph_format.space_before = Pt(14 if name != 'Heading 1' else 0); s.paragraph_format.space_after = Pt(6)
    s.paragraph_format.keep_with_next = True
doc.styles['Heading 1'].paragraph_format.alignment = WD_ALIGN_PARAGRAPH.CENTER
from docx.enum.style import WD_STYLE_TYPE
for nm in ('Figure Caption', 'Table Caption'):
    s = doc.styles.add_style(nm, WD_STYLE_TYPE.PARAGRAPH); s.base_style = doc.styles['Normal']
    s.font.name = FONT; s.font.size = Pt(11); s.font.bold = True
    s.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.CENTER; s.paragraph_format.space_after = Pt(8)
    s.paragraph_format.line_spacing = 1.15
doc.styles['Table Caption'].paragraph_format.keep_with_next = True
doc.styles['Figure Caption'].paragraph_format.keep_with_next = False
for lvl, ind in ((1, 0), (2, 8), (3, 16)):
    s = doc.styles[f'TOC {lvl}'] if f'TOC {lvl}' in [x.name for x in doc.styles] else doc.styles.add_style(f'TOC {lvl}', WD_STYLE_TYPE.PARAGRAPH)
    s.base_style = doc.styles['Normal']; s.font.name = FONT; s.font.size = Pt(11.5)
    s.paragraph_format.left_indent = Mm(ind); s.paragraph_format.space_after = Pt(0); s.paragraph_format.line_spacing = 1.1
# list-of-figures / tables styles (Word's built-in "Table of Figures" is what a \c TOC uses; we use custom \t styles)

sec = doc.sections[0]
sec.page_width, sec.page_height = Mm(210), Mm(297)
for m in ('left_margin', 'right_margin', 'top_margin', 'bottom_margin'):
    setattr(sec, m, Mm(25))


def para(text='', size=12, bold=False, italic=False, color=None, align=WD_ALIGN_PARAGRAPH.JUSTIFY, before=0, after=6, spacing=1.5, style=None, keep=False):
    p = doc.add_paragraph(style=style)
    pf = p.paragraph_format; pf.alignment = align; pf.space_before = Pt(before); pf.space_after = Pt(after); pf.line_spacing = spacing
    if keep: pf.keep_with_next = True
    if text:
        r = p.add_run(text); r.font.size = Pt(size); r.bold = bold; r.italic = italic
        if color: r.font.color.rgb = RGBColor.from_string(color)
    return p


def run(p, text, size=12, bold=False, italic=False, color=None, sup=False, mono=False):
    r = p.add_run(text); r.font.size = Pt(size); r.bold = bold; r.italic = italic
    if color: r.font.color.rgb = RGBColor.from_string(color)
    if sup: r.font.superscript = True
    if mono:
        r.font.name = 'Courier New'; r._element.rPr.rFonts.set(qn('w:eastAsia'), 'Courier New')
    return r


C = WD_ALIGN_PARAGRAPH.CENTER


def add_field(p, instr, cached='', size=None):
    def fc(t):
        r = p.add_run(); e = OxmlElement('w:fldChar'); e.set(qn('w:fldCharType'), t); r._element.append(e); return r
    fc('begin')
    r = p.add_run(); it = OxmlElement('w:instrText'); it.set(qn('xml:space'), 'preserve'); it.text = instr; r._element.append(it)
    fc('separate')
    rr = p.add_run(cached)
    if size: rr.font.size = Pt(size)
    fc('end')


def border_section(sectPr, on):
    for e in sectPr.findall(qn('w:pgBorders')):
        sectPr.remove(e)
    if not on:
        return
    b = OxmlElement('w:pgBorders'); b.set(qn('w:offsetFrom'), 'page')
    for side in ('top', 'left', 'bottom', 'right'):
        e = OxmlElement(f'w:{side}'); e.set(qn('w:val'), 'single'); e.set(qn('w:sz'), '24'); e.set(qn('w:space'), '28'); e.set(qn('w:color'), '000000'); b.append(e)
    # pgBorders must come after pgMar
    pg = sectPr.find(qn('w:pgMar')); pg.addnext(b)


def page_break():
    p = doc.add_paragraph(); p.add_run().add_break(WD_BREAK.PAGE)
    p.paragraph_format.space_after = Pt(0)


# ------------------------------------------------------------------ front matter
def college_head(big):
    if big:
        p = para(align=C, after=0, spacing=1.15); run(p, 'RV COLLEGE OF ENGINEERING', 20, True, color=ORANGE); run(p, '®', 11, True, color=ORANGE, sup=True)
        para('BENGALURU – 560059', 20, True, color=ORANGE, align=C, after=0, spacing=1.15)
        para('(Autonomous Institution Affiliated to VTU, Belagavi)', 18, color=ORANGE, align=C, after=14, spacing=1.15)
    else:
        p = para(align=C, after=0, spacing=1.2); run(p, 'RV COLLEGE OF ENGINEERING', 13.5, True, color=ORANGE); run(p, '®', 8, True, color=ORANGE, sup=True); run(p, ', BENGALURU - 560059', 13.5, True, color=ORANGE)
        para('(Autonomous Institution Affiliated to VTU, Belagavi)', 13.5, True, color=ORANGE, align=C, after=12, spacing=1.2)
    para('DEPARTMENT OF COMPUTER SCIENCE AND ENGINEERING', 13 if big else 13.5, True, color=ORANGE, align=C, after=10, spacing=1.2)


def logo(width=36, after=10):
    p = para(align=C, after=after, spacing=1.0); p.add_run().add_picture(str(OUT / 'logo.png'), width=Mm(width))


TITLE = br.TITLE_PLAIN
# cover
college_head(True)
logo(30, 8)
para(f'“{TITLE}”', 20, True, color=NAVY, align=C, before=8, after=10, spacing=1.2)
para(br.SUBJECT, 14, True, align=C, before=6, after=2, spacing=1.2)
para('PROJECT REPORT', 11, True, align=C, after=8, spacing=1.2)
para('VII SEMESTER', 14, True, align=C, after=8, spacing=1.2)
para(br.YEAR, 16, True, color=ORANGE, align=C, after=14, spacing=1.2)
para('Submitted by', 13, True, align=C, after=6, spacing=1.2)
t = doc.add_table(rows=len(br.TEAM), cols=2); t.alignment = WD_TABLE_ALIGNMENT.CENTER
for i, (n, u) in enumerate(br.TEAM):
    for j, txt in enumerate((n, u)):
        c = t.cell(i, j); c.width = Mm(70 if j == 0 else 40)
        pp = c.paragraphs[0]; pp.paragraph_format.space_after = Pt(0); pp.paragraph_format.line_spacing = 1.2
        run(pp, txt, 14, True, color=RED)
para('Under the Guidance of', 13, True, align=C, before=14, after=4, spacing=1.2)
para(br.GUIDE, 13, True, color=MAROON, align=C, after=0, spacing=1.2)
para(br.GUIDE_ROLE, 12.5, True, align=C, after=0, spacing=1.2)
para('R.V.C.E., Bengaluru - 560059', 12.5, True, align=C, after=0, spacing=1.2)
page_break()
# certificate
para(after=14)
college_head(False)
logo(36, 14)
para('CERTIFICATE', 18, True, color=NAVY, align=C, before=12, after=12).runs[0].underline = True
p = para(spacing=1.75)
many = len(br.TEAM) > 1
run(p, 'Certified that the project titled '); run(p, f'“{TITLE}”', bold=True); run(p, ' has been carried out by ')
run(p, br.NAMES_INLINE, bold=True); run(p, f', bonafide {"students" if many else "student"} of RV College of Engineering, Bengaluru, and has been submitted in partial fulfilment for the ')
run(p, f'Internal Assessment of Course: {br.SUBJECT}', bold=True)
run(p, f' during the year {br.YEAR}. It is certified that all corrections/suggestions indicated for the Internal Assessment have been incorporated in the report.')
para(after=24)
t = doc.add_table(rows=1, cols=3)
for c, lines in zip(t.rows[0].cells, ([br.GUIDE, br.GUIDE_ROLE, 'R.V.C.E., Bengaluru –59'], ['Dr. Shanta Rangaswamy', 'Head of Department,', 'Department of CSE,', 'R.V.C.E., Bengaluru–59'], ['Dr. Ramakanth Kumar P', 'Dean CSE Cluster,', 'R.V.C.E.', 'Bengaluru–59'])):
    c.paragraphs[0].paragraph_format.space_after = Pt(0)
    for k, l in enumerate(lines):
        pp = c.paragraphs[0] if k == 0 else c.add_paragraph()
        pp.paragraph_format.space_after = Pt(0); pp.paragraph_format.line_spacing = 1.2
        run(pp, l, 11.5, bold=(k == 0))
page_break()
# declaration
para(after=24)
college_head(False)
para('DECLARATION', 18, True, color=NAVY, align=C, before=14, after=14).runs[0].underline = True
WE, OUR = br.WE, br.OUR
p = para(spacing=1.9)
run(p, f'{WE}, '); run(p, br.NAMES_INLINE, bold=True)
run(p, f', {"the students" if many else "a student"} of Seventh Semester B.E., Computer Science and Engineering, R.V. College of Engineering, Bengaluru, hereby declare that the project titled ')
run(p, f'“{TITLE}”', bold=True); run(p, f' has been carried out by {"us" if many else "me"} and submitted in partial fulfilment for the ')
run(p, f'Internal Assessment of Course: {br.SUBJECT}', bold=True)
run(p, f' during the year {br.YEAR}. {WE} do declare that the matter embodied in this report has not been submitted to any other university or institution for the award of any other degree or diploma.')
para(after=18)
t = doc.add_table(rows=1, cols=2)
l, r = t.rows[0].cells
run(l.paragraphs[0], 'Place: Bengaluru', bold=True); l.add_paragraph(); run(l.add_paragraph(), 'Date:', bold=True)
run(r.paragraphs[0], 'Signature', bold=True); r.add_paragraph()
for i, (n, u) in enumerate(br.TEAM):
    pp = r.add_paragraph(); pp.paragraph_format.space_after = Pt(0); run(pp, f'{i + 1}. {n}', bold=True)

# ---- section 2: acknowledgement .. list of tables (no border, no numbers)
s2 = doc.add_section(WD_SECTION.NEW_PAGE)


def title_page(text):
    return para(text, 18, True, align=C, after=12)


title_page('Acknowledgement')
ack = [
    f'Any achievement, be it scholastic or otherwise, does not depend solely on the individual efforts but on the guidance, encouragement and cooperation of intellectuals, elders and friends. A number of personalities, in their own capacities, have helped {"us" if many else "me"} in carrying out this project work. {WE} would like to take this opportunity to thank them all.',
    f'{WE} {"are" if many else "am"} indebted to {OUR} guide, **{br.GUIDE}**, R.V.C.E., Bengaluru, for the wholehearted support, suggestions and invaluable advice throughout the project work and for helping in the preparation of this report.',
    'Our sincere thanks to **Dr. Ramakanth Kumar P.**, Professor and Dean CSE Cluster, Department of Computer Science and Engineering, RVCE, for his support and encouragement.',
    'Our sincere thanks to **Dr. Shanta Rangaswamy**, Professor and Head, Department of Computer Science and Engineering, RVCE, for her support and encouragement.',
    f'{WE} would like to thank **Dr. Subramanya K N**, Principal, RVCE, Bengaluru, for his moral support towards completing {OUR} project work.',
    f'{WE} thank {OUR} parents and all the faculty members of the Department of Computer Science & Engineering for their constant support and encouragement.',
    f'Last, but not the least, {WE if WE == "I" else WE.lower()} would like to thank {OUR} peers and friends who have provided {"us" if many else "me"} with valuable suggestions to improve {OUR} project.',
]


def md_para(text, **kw):
    p = para(**kw)
    for i, part in enumerate(re.split(r'\*\*(.+?)\*\*', text)):
        if part: run(p, part, bold=(i % 2 == 1))
    return p


for a in ack:
    md_para(a)
page_break()
title_page('Abstract')
# reuse abstract text from the PDF front (kept in sync by reading build_report source strings)
abs_src = Path(br.__file__).read_text()
abs_html = re.search(r'abstract = f"""(.*?)"""', abs_src, re.S).group(1)
for m in re.findall(r'<p>(.*?)</p>', abs_html, re.S):
    para(m.strip())
page_break()

# TOC (field with cached entries from the PDF's page numbers)
title_page('TABLE OF CONTENTS')
entries = []
for lvl, num, title in br.H:
    if lvl == 1 and num not in ('A', '6'):
        label = f'Chapter {num}: {title}'
    elif lvl == 1:
        label = title if num == '6' else 'Appendix A – Source Code'
    else:
        label = f'{num} {title}'
    entries.append((lvl, label, pages['h'].get(f'{lvl}|{num}', '')))


def toc_block(instr, items, style_for):
    """A TOC field whose cached result is the given (level, text, page) rows."""
    for i, (lvl, text, pg) in enumerate(items):
        p = doc.add_paragraph(style=style_for(lvl)); p.paragraph_format.tab_stops.add_tab_stop(Mm(TEXT_W_MM), WD_TAB_ALIGNMENT.RIGHT)
        if i == 0:
            def fc(t):
                r = p.add_run(); e = OxmlElement('w:fldChar'); e.set(qn('w:fldCharType'), t); r._element.append(e)
            fc('begin')
            r = p.add_run(); it = OxmlElement('w:instrText'); it.set(qn('xml:space'), 'preserve'); it.text = instr; r._element.append(it)
            fc('separate')
        p.add_run(f'{text}\t{pg}')
        if i == len(items) - 1:
            r = p.add_run(); e = OxmlElement('w:fldChar'); e.set(qn('w:fldCharType'), 'end'); r._element.append(e)


toc_block('TOC \\o "1-3" \\h \\z \\u', entries, lambda l: f'TOC {l}')
page_break()
title_page('LIST OF FIGURES')
toc_block('TOC \\h \\z \\t "Figure Caption,1"', [(1, f'Fig {n}: {c}', pages['f'].get(n, '')) for n, c in br.FIGS], lambda l: 'TOC 2')
page_break()
title_page('LIST OF TABLES')
toc_block('TOC \\h \\z \\t "Table Caption,1"', [(1, f'Table {n}: {c}', pages['t'].get(n, '')) for n, c in br.TABS], lambda l: 'TOC 2')

# ---- section 3: body, page numbers from 1
s3 = doc.add_section(WD_SECTION.NEW_PAGE)

# ------------------------------------------------------------------- body
soup = BeautifulSoup(f'<div id="root">{inner}</div>', 'html.parser')
root = soup.find(id='root')
svg_i = 0


def inline(p, node, size=12, bold=False, italic=False, mono=False):
    for ch in node.children:
        if isinstance(ch, NavigableString):
            s = str(ch)
            if s:
                run(p, s, size, bold, italic, mono=mono)
        elif ch.name in ('b', 'strong'):
            inline(p, ch, size, True, italic, mono)
        elif ch.name in ('i', 'em'):
            inline(p, ch, size, bold, True, mono)
        elif ch.name == 'sup':
            run(p, ch.get_text(), size, bold, italic, sup=True)
        else:
            inline(p, ch, size, bold, italic, mono)


def shade(cell, fill):
    tcPr = cell._element.get_or_add_tcPr(); sh = OxmlElement('w:shd')
    sh.set(qn('w:val'), 'clear'); sh.set(qn('w:color'), 'auto'); sh.set(qn('w:fill'), fill); tcPr.append(sh)


def add_picture_fit(png_bytes_or_path, max_w_mm=TEXT_W_MM, max_h_mm=118):
    im = Image.open(io.BytesIO(png_bytes_or_path) if isinstance(png_bytes_or_path, bytes) else png_bytes_or_path)
    w, h = im.size
    wmm = max_w_mm; hmm = wmm * h / w
    if hmm > max_h_mm:
        hmm = max_h_mm; wmm = hmm * w / h
    p = para(align=C, after=4, spacing=1.0, keep=True)
    src = io.BytesIO(png_bytes_or_path) if isinstance(png_bytes_or_path, bytes) else str(png_bytes_or_path)
    p.add_run().add_picture(src, width=Mm(wmm))


first_chapter = True
for el in root.children:
    if not getattr(el, 'name', None):
        continue
    cls = el.get('class', [])
    if el.name == 'h1' and 'chap' in cls:
        cn = el.find(class_='cn').get_text(); ct = el.find(class_='ct').get_text()
        p = doc.add_paragraph(style='Heading 1')
        if not first_chapter:
            p.paragraph_format.page_break_before = True
        first_chapter = False
        run(p, cn, 16, True).font.color.rgb = RGBColor(0, 0, 0)
        p.add_run().add_break()
        run(p, ct, 18, True).font.color.rgb = RGBColor(0, 0, 0)
        p.paragraph_format.alignment = C
    elif el.name == 'h1':   # bibliography / appendix
        p = doc.add_paragraph(style='Heading 1'); p.paragraph_format.page_break_before = True
        run(p, el.get_text(), 18, True).font.color.rgb = RGBColor(0, 0, 0)
    elif el.name == 'h2':
        p = doc.add_paragraph(style='Heading 2'); run(p, el.get_text(), 15, True).font.color.rgb = RGBColor(0, 0, 0)
    elif el.name == 'h3':
        p = doc.add_paragraph(style='Heading 3'); run(p, el.get_text(), 12.5, True).font.color.rgb = RGBColor(0, 0, 0)
    elif el.name == 'h4':
        para(el.get_text(), 11.5, True, align=WD_ALIGN_PARAGRAPH.LEFT, before=8, after=3, keep=True)
    elif el.name == 'p':
        p = para(); inline(p, el)
    elif el.name in ('ul', 'ol'):
        for i, li in enumerate(el.find_all('li', recursive=False), 1):
            p = para(after=3)
            p.paragraph_format.left_indent = Mm(10); p.paragraph_format.first_line_indent = Mm(-6)
            run(p, f'{i}.  ' if el.name == 'ol' else '•  ')
            inline(p, li)
        doc.paragraphs[-1].paragraph_format.space_after = Pt(8)
    elif el.name == 'figure':
        img = el.find('img'); cap = el.find('figcaption').get_text()
        if el.find('svg'):
            add_picture_fit(svg_dir / f's{svg_i}.png', max_h_mm=105); svg_i += 1
        else:
            data = base64.b64decode(img['src'].split(',', 1)[1])
            mh = re.search(r'max-height:(\d+)mm', img.get('style', ''))
            add_picture_fit(data, max_h_mm=int(mh.group(1)) if mh else 118)
        para(cap, 11, True, align=C, after=10, spacing=1.15, style='Figure Caption')
    elif el.name == 'div' and 'tw' in cls:
        cap = el.find(class_='tcap').get_text()
        para(cap, 11, True, align=C, after=4, spacing=1.15, style='Table Caption')
        tb = el.find('table'); heads = [th.get_text() for th in tb.find('thead').find_all('th')]
        rows = [[td for td in tr.find_all('td')] for tr in tb.find('tbody').find_all('tr')]
        widths = [int(re.search(r'width:(\d+)', c['style']).group(1)) for c in tb.find_all('col')] or [100 // len(heads)] * len(heads)
        t = doc.add_table(rows=1 + len(rows), cols=len(heads)); t.style = 'Table Grid'; t.alignment = WD_TABLE_ALIGNMENT.CENTER
        t.autofit = False
        for j, h in enumerate(heads):
            c = t.cell(0, j); c.width = Mm(TEXT_W_MM * widths[j] / 100); shade(c, 'E9E9E9')
            pp = c.paragraphs[0]; pp.paragraph_format.space_after = Pt(0); pp.paragraph_format.line_spacing = 1.1; run(pp, h, 10.5, True)
        for i, row in enumerate(rows, 1):
            for j, td in enumerate(row):
                c = t.cell(i, j); c.width = Mm(TEXT_W_MM * widths[j] / 100)
                pp = c.paragraphs[0]; pp.paragraph_format.space_after = Pt(0); pp.paragraph_format.line_spacing = 1.1
                pp.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.LEFT
                inline(pp, td, 10.5)
        # repeat header row, keep rows intact
        trPr = t.rows[0]._tr.get_or_add_trPr(); th_ = OxmlElement('w:tblHeader'); th_.set(qn('w:val'), 'true'); trPr.append(th_)
        for rw in t.rows:
            cs = OxmlElement('w:cantSplit'); cs.set(qn('w:val'), 'true'); rw._tr.get_or_add_trPr().append(cs)
        para(after=6, spacing=1.0)
    elif el.name == 'pre':
        for line in el.get_text().rstrip('\n').split('\n'):
            p = para(align=WD_ALIGN_PARAGRAPH.LEFT, after=0, spacing=1.0)
            run(p, line.replace(' ', ' ') if line.startswith(' ') else line, 8, mono=True)
        para(after=6, spacing=1.0)
    elif el.name == 'ol':
        pass

# bibliography list is <ol class="bibl"> handled above via ul/ol branch

# ------------------------------------------------------- sections, footer, borders
secs = doc.sections
for i, s in enumerate(secs):
    s.page_width, s.page_height = Mm(210), Mm(297)
    for m in ('left_margin', 'right_margin', 'top_margin', 'bottom_margin'):
        setattr(s, m, Mm(25))
    border_section(s._sectPr, i == 0)
    s.footer.is_linked_to_previous = False
    s.header.is_linked_to_previous = False
    if i == 0:
        # cover/certificate/declaration sit inside a border; give them slightly smaller margins so text clears it
        for m in ('left_margin', 'right_margin'):
            setattr(s, m, Mm(28))
        s.top_margin = Mm(22); s.bottom_margin = Mm(18)
    if i == 2:
        fp = s.footer.paragraphs[0]; fp.alignment = WD_ALIGN_PARAGRAPH.RIGHT
        add_field(fp, 'PAGE', '1', 11)
        pg = OxmlElement('w:pgNumType'); pg.set(qn('w:start'), '1')
        anchor = s._sectPr.find(qn('w:pgBorders'))
        if anchor is None:
            anchor = s._sectPr.find(qn('w:pgMar'))
        anchor.addnext(pg)

# ask Word to refresh the TOC / lists when the file is opened
settings = doc.settings.element
uf = OxmlElement('w:updateFields'); uf.set(qn('w:val'), 'true')
after = [settings.find(qn(f'w:{n}')) for n in ('hdrShapeDefaults', 'footnotePr', 'endnotePr', 'compat', 'docVars', 'rsids')]
after = [a for a in after if a is not None]
if after:
    after[0].addprevious(uf)
else:
    settings.append(uf)

core = doc.core_properties
core.title = TITLE; core.author = ', '.join(n for n, _ in br.TEAM); core.subject = br.SUBJECT.title()

final = OUT / 'BedFlow_HTE_Report.docx'
doc.save(str(final))
import shutil
shutil.rmtree(svg_dir, ignore_errors=True)
for f in ('_tmp.html', '_cfg.json', '_r.cjs'):
    (OUT / f).unlink(missing_ok=True)
print('wrote', final, '| svgs', len(svgs), 'used', svg_i)
