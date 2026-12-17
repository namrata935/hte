#!/usr/bin/env python3
"""Builds the BedFlow project report (PDF) in the RVCE report format.

Run from the repo root:  python3 docs/report/build_report.py
Needs: playwright (node, already a dev dependency), pypdf, poppler's pdftotext.
Edit the TEAM / GUIDE constants below, then re-run.
"""
import base64, html, json, re, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'docs' / 'report'
SHOTS = ROOT / 'docs' / 'screenshots'

# ----------------------------------------------------------------- editable
TITLE = 'BedFlow – Discharge &amp; Bed Turnover Command Center'
TITLE_PLAIN = 'BedFlow – Discharge & Bed Turnover Command Center'
SUBJECT = 'HEALTHCARE TECHNOLOGY FOR ENGINEERS'
TEAM = [
    ('Namrata Srinivasa', '1RV23CS146'),
    ('Nithya J', '1RV23CS159'),
    ('Madhumeeta Omprakash', '1RV23CS125'),
    ('M L Varshitha', '1RV23CS121'),
]
GUIDE = 'Dr. Manjunatha Reddy'
GUIDE_ROLE = 'Course Instructor, Healthcare Technology for Engineers'
YEAR = '2026-2027'
# ------------------------------------------------------------------------

esc = html.escape
many = len(TEAM) > 1
WE, OUR = ('We', 'our') if many else ('I', 'my')
_nm = [f'{n} ({u})' for n, u in TEAM]
NAMES_INLINE = _nm[0] if len(_nm) == 1 else ', '.join(_nm[:-1]) + ' and ' + _nm[-1]


def b64(path: Path, mime: str) -> str:
    return f'data:{mime};base64,' + base64.b64encode(path.read_bytes()).decode()


LOGO = b64(OUT / 'logo.png', 'image/png')

# ------------------------------------------------------------ numbering state
H = []        # (level, number, title)
FIGS = []     # (number, caption)
TABS = []     # (number, caption)
ch = [0, 0, 0]
figc = {}
tabc = {}


def chapter(title):
    ch[0] += 1; ch[1] = ch[2] = 0
    H.append((1, f'{ch[0]}', title))
    return f'<h1 class="chap pb"><span class="cn">Chapter {ch[0]}:</span><span class="ct">{title}</span></h1>'


def h2(title):
    ch[1] += 1; ch[2] = 0
    n = f'{ch[0]}.{ch[1]}'
    H.append((2, n, title))
    return f'<h2>{n} {title}</h2>'


def h3(title):
    ch[2] += 1
    n = f'{ch[0]}.{ch[1]}.{ch[2]}'
    H.append((3, n, title))
    return f'<h3>{n} {title}</h3>'


def p(t):
    return f'<p>{t}</p>'


def ul(items, ordered=False):
    tag = 'ol' if ordered else 'ul'
    return f'<{tag}>' + ''.join(f'<li>{i}</li>' for i in items) + f'</{tag}>'


def fig(body, caption, cls=''):
    figc[ch[0]] = figc.get(ch[0], 0) + 1
    n = f'{ch[0]}.{figc[ch[0]]}'
    FIGS.append((n, caption))
    return f'<figure class="{cls}">{body}<figcaption>Fig {n}: {caption}</figcaption></figure>'


def shot(name, caption, maxh=118):
    src = b64(SHOTS / name, 'image/png')
    return fig(f'<img src="{src}" style="max-height:{maxh}mm">', caption)


def table(caption, head, rows, widths=None):
    tabc[ch[0]] = tabc.get(ch[0], 0) + 1
    n = f'{ch[0]}.{tabc[ch[0]]}'
    TABS.append((n, caption))
    cols = ''
    if widths:
        cols = '<colgroup>' + ''.join(f'<col style="width:{w}%">' for w in widths) + '</colgroup>'
    th = ''.join(f'<th>{c}</th>' for c in head)
    tr = ''.join('<tr>' + ''.join(f'<td>{c}</td>' for c in r) + '</tr>' for r in rows)
    return (f'<div class="tw"><p class="tcap">Table {n}: {caption}</p>'
            f'<table>{cols}<thead><tr>{th}</tr></thead><tbody>{tr}</tbody></table></div>')


def code(path, names, title):
    """Whole functions (by name) from a source file; names=None means the whole file."""
    src = (ROOT / path).read_text().split('\n')
    if names is None:
        chunks = [src]
    else:
        chunks = []
        for nm in names:
            i = next(k for k, l in enumerate(src) if re.match(rf'(export )?function {nm}\b', l))
            while i > 0 and src[i - 1].lstrip().startswith(('/**', '*', '//')):
                i -= 1
            j = next(k for k in range(i, len(src)) if src[k] == '}')
            chunks.append(src[i:j + 1])
    return f'<h4>{title}</h4><pre>{esc(chr(10).join(chr(10).join(c) + chr(10) for c in chunks))}</pre>'


# ------------------------------------------------------------------ diagrams
def svg(w, h, inner):
    return (f'<svg viewBox="0 0 {w} {h}" xmlns="http://www.w3.org/2000/svg" '
            f'font-family="Times New Roman, serif" font-size="13">'
            '<defs><marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" '
            'orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#222"/></marker></defs>' + inner + '</svg>')


BOLD = 'font-weight="bold"'


def box(x, y, w, h, text, fill='#fff', stroke='#222', bold=False, rx=4, size=13):
    out = f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}" stroke="{stroke}" stroke-width="1.3"/>'
    ls = text.split('\n')
    y0 = y + h / 2 - (len(ls) - 1) * (size + 1) / 2 + size * 0.35
    for i, l in enumerate(ls):
        out += (f'<text x="{x + w / 2}" y="{y0 + i * (size + 1)}" text-anchor="middle" font-size="{size}" '
                f'{BOLD if bold else ""}>{l}</text>')
    return out


def arrow(x1, y1, x2, y2, label='', dy=-4, dx=0, both=False, anchor='middle'):
    ms = ' marker-start="url(#a)"' if both else ''
    out = (f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="#222" stroke-width="1.2" '
           f'marker-end="url(#a)"{ms}/>')
    if label:
        out += (f'<text x="{(x1 + x2) / 2 + dx}" y="{(y1 + y2) / 2 + dy}" text-anchor="{anchor}" '
                f'font-size="11" font-style="italic" style="paint-order:stroke;stroke:#fff;stroke-width:4px">{label}</text>')
    return out


def circle(cx, cy, r, text, fill='#fff'):
    out = f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{fill}" stroke="#222" stroke-width="1.3"/>'
    ls = text.split('\n')
    y0 = cy - (len(ls) - 1) * 7.5 + 4
    for i, l in enumerate(ls):
        out += f'<text x="{cx}" y="{y0 + i * 15}" text-anchor="middle" font-size="12">{l}</text>'
    return out


def fig_architecture():
    s = ''
    s += box(20, 20, 560, 150, '', fill='#f4f8ff', stroke='#7a9cc6')
    s += '<text x="30" y="40" font-weight="bold">Simulation core (src/sim – pure TypeScript, no React)</text>'
    s += box(40, 55, 110, 40, 'rng.ts\nseeded PRNG', fill='#fff')
    s += box(40, 110, 110, 40, 'constants.ts\nunits, barriers', fill='#fff')
    s += box(200, 78, 120, 56, 'engine.ts\ntick() + actions', fill='#fff', bold=True)
    s += box(370, 55, 190, 40, 'metrics.ts\nKPIs, alerts, aggregates', fill='#fff')
    s += box(370, 110, 190, 40, 'forecast.ts\nforecast, what-if, rules', fill='#fff')
    s += arrow(150, 75, 200, 98, '') + arrow(150, 130, 200, 115, '') + arrow(320, 98, 370, 75, '') + arrow(320, 115, 370, 130, '')
    s += box(140, 210, 320, 44, 'store/useStore.ts (Zustand)\nimmutable SimState, speed, theme, route', fill='#eefaf3', bold=True)
    s += arrow(260, 134, 260, 210, 'SimState')
    s += box(20, 300, 270, 60, 'Pages\nCommand · Pipeline · Analytics\nForecast · EVS', fill='#fff7e8')
    s += box(310, 300, 270, 60, 'Shell\nSidebar · Topbar · Bed drawer\nPalette · Tour · Wall · Assistant', fill='#fff7e8')
    s += arrow(230, 254, 150, 300) + arrow(370, 254, 450, 300)
    s += arrow(150, 360, 150, 395, '')
    s += box(20, 395, 560, 34, 'Browser: React 18 render, Recharts, Framer Motion, Tailwind (no backend, no network)', fill='#f2f2f2')
    return svg(600, 440, s)


def fig_dfd0():
    s = circle(300, 150, 75, 'BedFlow\nCommand\nCenter', '#eef4ff')
    s += box(20, 20, 150, 44, 'Bed management\nteam')
    s += box(430, 20, 150, 44, 'EVS supervisor\n(housekeeping)')
    s += box(20, 236, 150, 44, 'Nursing / ED\nflow coordinators')
    s += box(430, 236, 150, 44, 'Hospital\nleadership')
    s += arrow(170, 55, 245, 105, 'expedite, move, assign', dx=-52, dy=-8)
    s += arrow(430, 55, 355, 105, 'assign, start, finish', dx=60, dy=-8)
    s += arrow(245, 195, 170, 248, 'what-if, surge', dx=-58, dy=14)
    s += arrow(355, 195, 430, 248, 'KPIs, forecast, export', dx=60, dy=14)
    return svg(600, 300, s)


def fig_dfd1():
    s = ''
    s += box(10, 10, 120, 40, 'Operations staff')
    s += box(470, 10, 120, 40, 'Leadership')
    s += circle(110, 140, 48, '1.0\nSimulate\nhospital')
    s += circle(300, 140, 48, '2.0\nCompute\nmetrics')
    s += circle(490, 140, 48, '3.0\nForecast &\nwhat-if')
    s += circle(110, 270, 48, '4.0\nHandle\nactions')
    s += circle(300, 270, 48, '5.0\nRender\ndashboards')
    s += circle(490, 270, 48, '6.0\nAnswer\nassistant')
    s += box(190, 335, 220, 32, 'D1  SimState (beds, cases, tasks, cycles)', fill='#fff7e8', size=12)
    s += arrow(158, 140, 252, 140, 'SimState')
    s += arrow(348, 140, 442, 140, 'KPIs')
    s += arrow(300, 188, 300, 222, 'KPIs, alerts')
    s += arrow(442, 150, 340, 232, 'projection')
    s += arrow(110, 188, 110, 222, 'updated state', dx=-2, dy=0, both=True)
    s += arrow(70, 50, 82, 94, '')
    s += arrow(348, 270, 442, 270, 'query', both=True)
    s += arrow(300, 318, 300, 335, '')
    s += arrow(180, 335, 130, 310, '', both=False)
    s += arrow(530, 50, 520, 94, '')
    s += arrow(110, 50, 110, 92, '')
    return svg(600, 380, s)


def fig_structure():
    s = box(235, 10, 130, 36, 'App.tsx', bold=True)
    kids = [('Sidebar\nTopbar', 10), ('Pages\n(5 screens)', 130), ('Bed Drawer\nAlert Strip', 250), ('Palette\nTour · Wall', 370), ('Assistant\n(ChatDock)', 490)]
    for t, x in kids:
        s += box(x, 100, 100, 44, t)
        s += f'<path d="M300 46 V73 H{x + 50} V100" fill="none" stroke="#222" stroke-width="1.2"/>'
    s += box(215, 200, 170, 36, 'useStore (Zustand)', bold=True, fill='#eefaf3')
    s += f'<path d="M300 73 V73" />'
    for x in (60, 180, 300, 420, 540):
        s += f'<path d="M{x} 144 V172 H300 V200" fill="none" stroke="#222" stroke-width="1.2" stroke-dasharray="4 3"/>'
    s += box(60, 290, 120, 40, 'engine.ts\ntick · actions')
    s += box(240, 290, 120, 40, 'metrics.ts\nKPIs · alerts')
    s += box(420, 290, 120, 40, 'forecast.ts\nwhat-if · rules')
    for x in (120, 300, 480):
        s += f'<path d="M300 236 V263 H{x} V290" fill="none" stroke="#222" stroke-width="1.2"/>'
    s += box(60, 370, 480, 34, 'constants.ts · types.ts · rng.ts · clock.ts · assistant.ts', fill='#f2f2f2')
    for x in (120, 300, 480):
        s += arrow(x, 330, x, 370)
    return svg(600, 420, s)


def fig_lifecycle():
    names = ['occupied', 'discharge\nordered', 'awaiting\npickup', 'patient\nleft']
    names2 = ['needs\ncleaning', 'cleaning', 'ready', 'assigned']
    s = ''
    for i, n in enumerate(names):
        x = 20 + i * 145
        s += box(x, 40, 105, 48, n, fill='#eaf2ff')
        if i: s += arrow(x - 40, 64, x, 64)
    for i, n in enumerate(names2):
        x = 20 + (3 - i) * 145
        s += box(x, 190, 105, 48, n, fill='#eafaf0')
        if i: s += arrow(x + 145, 214, x + 105, 214)
    s += f'<path d="M{20 + 3 * 145 + 52} 88 V190" fill="none" stroke="#222" stroke-width="1.2" marker-end="url(#a)"/>'
    s += f'<path d="M72 190 V120 H72 V88" fill="none" stroke="#222" stroke-width="1.2" marker-end="url(#a)"/>'
    s += '<text x="80" y="146" font-size="11" font-style="italic">patient arrives (bed assigned)</text>'
    s += '<text x="490" y="146" font-size="11" font-style="italic">EVS task created</text>'
    s += box(210, 300, 180, 36, 'blocked (maintenance)', fill='#f6f6f6')
    s += '<text x="300" y="360" text-anchor="middle" font-size="11" font-style="italic">entered and left only through explicit actions; excluded from occupancy</text>'
    return svg(600, 375, s)


def fig_phases():
    s = ''
    xs = [30, 120, 280, 430, 570]
    labels = ['Patient\nleft', 'Cleaning\nstarts', 'Cleaning\ndone', 'Bed\nassigned', 'Patient\narrives']
    for x, l in zip(xs, labels):
        s += f'<circle cx="{x}" cy="70" r="7" fill="#222"/>'
        ls = l.split('\n')
        s += f'<text x="{x}" y="105" text-anchor="middle" font-size="12">{ls[0]}</text><text x="{x}" y="119" text-anchor="middle" font-size="12">{ls[1]}</text>'
    cols = ['#f4c27a', '#7fb5e6', '#b9a2e0', '#8fd0a4']
    names = ['Waiting for cleaning', 'Cleaning', 'Waiting for assignment', 'Incoming transit']
    for i in range(4):
        s += f'<rect x="{xs[i]}" y="64" width="{xs[i + 1] - xs[i]}" height="12" fill="{cols[i]}" stroke="#222"/>'
        s += f'<text x="{(xs[i] + xs[i + 1]) / 2}" y="50" text-anchor="middle" font-size="11">{names[i]}</text>'
    s += '<path d="M30 140 H570" stroke="#222" stroke-width="1.2" marker-start="url(#a)" marker-end="url(#a)"/>'
    s += '<text x="300" y="158" text-anchor="middle" font-size="12" font-weight="bold">Bed turnover time</text>'
    return svg(600, 170, s)


def fig_dataflow():
    s = ''
    items = ['setInterval\n(250 ms)', 'tick(state,\nminutes)', 'new SimState\n(immutable)', 'Zustand\nstore', 'selectors\n(useShallow)', 'React\nrender']
    for i, t in enumerate(items):
        x = 10 + i * 98
        s += box(x, 40, 88, 50, t, fill='#eef4ff' if i != 3 else '#eefaf3', size=11)
        if i: s += arrow(x - 10, 65, x, 65)
    s += '<path d="M54 90 V140 H500 V92" fill="none" stroke="#222" stroke-width="1.2" marker-end="url(#a)" stroke-dasharray="4 3"/>'
    s += '<text x="280" y="134" text-anchor="middle" font-size="11" font-style="italic">user actions (expedite, assign, surge, sliders) re-enter through the same store</text>'
    return svg(600, 160, s)


# ---------------------------------------------------------------- the body
def body():
    o = []
    # ---------------- Chapter 1
    o.append(chapter('Introduction'))
    o.append(h2('About the Project'))
    o.append(p('BedFlow is a web-based command center that helps a hospital bed-management team discharge patients earlier and turn a vacated bed over faster. It runs entirely in an ordinary browser and shows, on one screen, which beds are occupied, which patients are waiting on a discharge barrier, which dirty beds are waiting for housekeeping, and which patients in the emergency department (ED) are waiting for a bed. Instead of looking at a static report written the next morning, the team sees the situation as it develops and can act on it.'))
    o.append(p('The application is organised as five screens: a Command Center with eight live key performance indicators (KPIs) and a bed board of about 120 beds; a Discharge Pipeline where discharge cases are moved across stages by drag and drop; Turnover Analytics that breaks every bed cycle into phases and shows where the time goes; a Forecast and What-If screen that predicts the next 24 hours and tests staffing and process changes; and an EVS (Environmental Services) Queue that ranks cleaning tasks by how urgently a bed is needed.'))
    o.append(p('No real patient data is used. All data comes from a seeded, deterministic simulation of a 120-bed hospital, and a "Demo data" badge is always visible. Because the simulation is deterministic, every chart, KPI and test result in this report can be reproduced exactly. The same code structure also shows where a real hospital feed (HL7 ADT or FHIR) would plug in, which is described in Section 3.9.'))
    o.append(h2('Historical Background'))
    o.append(p('Hospital beds are among the most expensive and most constrained resources in a health system. When a patient is declared fit to go home, a chain of steps still has to finish before the next patient can use the same bed: medicines must be dispensed, the physician must sign off, test results or imaging may be pending, the patient or family must be educated and must arrange a ride, and paperwork or a nursing-facility acceptance may have to be completed. Only then does the bed become dirty, get cleaned, get assigned and receive the next patient.'))
    o.append(p('Hospital managers have long tracked indicators such as length of stay, occupancy and the share of discharges completed before noon. Early software support came mostly as reports and bed boards that were refreshed by hand. More recently hospitals have started to use "command center" style displays that combine admission, discharge and transfer (ADT) events with housekeeping and transport status so that operational decisions are made with a current picture rather than yesterday\'s numbers. BedFlow follows this idea at the scale of a course project.'))
    o.append(p('The delay between a bed being vacated and the next patient arriving is called bed turnover time. When turnover is long, patients wait in the ED (called ED boarding), elective procedures are postponed and staff work under pressure. Shortening it by even a few minutes per bed adds usable capacity without building a single new bed, which is why it is an attractive target for engineers.'))
    o.append(h2('Healthcare Technology and its applications'))
    o.append(p('Healthcare technology covers the hardware, software and data standards used to deliver and manage care. It spans devices that measure the patient, software that records and exchanges clinical information, and tools that help the organisation itself run efficiently. Some important areas are:'))
    o.append(ul([
        '<b>Electronic health records (EHR):</b> a digital record of a patient\'s history, orders and results that is shared by the care team.',
        '<b>Health information exchange and standards:</b> HL7 v2 messages and FHIR resources let different hospital systems share admissions, discharges and orders in a common format.',
        '<b>Clinical decision support:</b> rules and models that suggest an action, such as an alert for a drug interaction or a sepsis warning, while leaving the final decision to the clinician.',
        '<b>Medical devices and monitoring:</b> bedside monitors, infusion pumps and wearable sensors that produce continuous patient data.',
        '<b>Telemedicine:</b> remote consultation and monitoring that reduces the need for patients to travel.',
        '<b>Hospital operations and capacity management:</b> bed management, operating-theatre scheduling, staffing and patient flow tools. This is the area of this project.',
    ], ordered=True))
    o.append(h2('Real-Time Web Applications for Hospital Operations'))
    o.append(h3('Real-Time Updating'))
    o.append(p('An operations dashboard is only useful if it reflects the present. BedFlow advances its simulated clock on a timer (one simulated minute per real second at normal speed, with 10 and 60 times options) and re-renders only the parts of the screen whose data changed. Numbers count up smoothly, sparklines extend and bed tiles change colour as their state changes, so a user can see the effect of an action immediately.'))
    o.append(h3('Input and Output Devices'))
    o.append(p('The application is operated with a mouse or touch screen and a keyboard. Drag and drop moves discharge cases, a Cmd+K command palette jumps to any screen, unit or bed, and a "?" overlay lists keyboard shortcuts. Output is the screen itself, a wall-display mode intended for a large monitor in a bed-management office, and exports to CSV and to PDF through the browser\'s print function.'))
    o.append(h3('System Architecture'))
    o.append(p('BedFlow has no server. A pure TypeScript simulation core produces an immutable state object; a small state store holds it; React pages read from the store and draw charts. Fig 1.1 shows the layers. Because the core has no dependency on React, it can be tested in isolation and could later be replaced by a real data feed without touching the screens.'))
    o.append(fig_(fig_architecture(), 'System architecture of BedFlow'))
    o.append(h3('Operational Modelling and Types'))
    o.append(p('Two ideas from operations research are used. First, the hospital is modelled as a discrete-event system that is stepped one minute at a time: beds change state, discharge cases move through barriers, cleaning tasks queue for cleaners and requests wait for beds. Second, the delays in each step are drawn from log-normal distributions, because real waiting times have a long tail (most are short, a few are very long). The what-if model on the Forecast screen is a deliberately simple analytical model (a queueing load at the peak hour) so that its results can be explained to a manager.'))
    o.append(h3('Programming Tools'))
    o.append(ul([
        '<b>TypeScript (strict mode):</b> catches state-machine and data-shape mistakes before the program runs.',
        '<b>React 18 and Vite:</b> component-based user interface and a fast development and build tool.',
        '<b>Zustand:</b> a minimal state store that holds the simulation state and interface settings.',
        '<b>Recharts and Framer Motion:</b> charts (stacked bars, heatmap, Pareto, area charts) and animations such as count-up numbers.',
        '<b>Tailwind CSS and Radix primitives:</b> styling with light and dark themes, and accessible dialogs, tooltips, popovers, sliders and switches.',
        '<b>Vitest and Playwright:</b> 31 automated unit tests and scripted browser runs used to produce the screenshots in this report.',
    ], ordered=True))
    o.append(h3('Applications of Hospital Flow Software'))
    o.append(p('Patient-flow tools are used for daily bed huddles, for managing ED overcrowding, for planning staffing against expected discharges, for deciding which cleaning task should be done first, and for reviewing at the end of the week which barriers cost the most time. Hospital leadership uses the same data to decide where a process change or an extra housekeeper would help most.'))
    o.append(h2('Proposed System'))
    o.append(p('Bed-management teams face four recurring problems. Discharge orders are often written late in the day, so beds free up in the afternoon when the ED is already crowded. Several barriers (pharmacy, sign-off, transport) are worked one after another when they could run in parallel. Housekeeping usually cleans in the order tasks arrive, not in the order the beds are needed. And managers lack a safe way to ask "what happens if we add two cleaners or move 15 percent of discharges before noon?"'))
    o.append(p('<b>Problem statement:</b> To design and implement a real-time, browser-based command center that models the discharge-to-admission cycle of a hospital, exposes the delays that lengthen bed turnover, supports actions that shorten it, and lets the user test the effect of changes before making them, while using only synthetic data.'))
    o.append(h3('Objective of the project'))
    o.append(ul([
        'Model the full bed lifecycle (occupied, discharge ordered, awaiting pickup, patient left, needs cleaning, cleaning, ready, assigned) and measure bed turnover and its four phases.',
        'Show live operational indicators: turnover, order-to-departure time, discharges before noon, ED boarding, occupancy, predicted discharges and cleaner utilisation, each against a target.',
        'Provide action screens: a discharge pipeline with expedite and a cleaning queue ranked by priority.',
        'Provide a 24-hour forecast and a what-if tool for staffing, before-noon discharge share and transport delay, with plain-language recommendations.',
        'Keep the work reproducible, tested, accessible and free of real patient information.',
    ], ordered=True))
    o.append(h3('Methodology'))
    o.append(p('The work was done in stages, running and checking the application after each stage: (1) define the data types and the bed state machine; (2) build the seeded simulation engine and tune it until the baseline looks like a busy but functioning hospital; (3) add metric functions and tests; (4) build the forecast and what-if model and tests; (5) build the five screens and the shared shell (drawer, palette, tour, wall display); (6) add the rule-based assistant; (7) capture screenshots with Playwright and verify the build, type check, lint and tests. Simulation parameters were adjusted over several iterations until occupancy, turnover and boarding stayed in a realistic band instead of saturating.'))
    o.append(h3('Scope'))
    o.append(p('The project covers a single synthetic 120-bed hospital in eight units, runs in the browser and stores nothing outside it. It does not connect to a real EHR, does not store patient identifiers (only initials are shown) and does not make clinical decisions; its recommendations are decision support for operations staff. Connecting a real HL7 or FHIR feed, user authentication and audit logging are discussed as future work in Chapter 5.'))

    # ---------------- Chapter 2
    o.append(chapter('Requirement Specifications'))
    o.append(h2('Hardware Requirements'))
    o.append(p('BedFlow runs fully on the client, so the requirements are those of a modern web browser.'))
    o.append(table('Hardware requirements', ['Component', 'Minimum', 'Recommended'], [
        ['Processor', 'Dual-core, 2 GHz', 'Quad-core or better (Apple M-series or equivalent)'],
        ['Memory (RAM)', '4 GB', '8 GB or more'],
        ['Display', '1280 × 720', '1440 × 900 or larger; a wall monitor for display mode'],
        ['Storage', '300 MB free for the project and dependencies', '1 GB free'],
        ['Input devices', 'Keyboard and mouse or touch screen', 'Keyboard and mouse'],
        ['Network', 'Needed only to install dependencies', 'Not required at run time'],
    ], [22, 36, 42]))
    o.append(h2('Software Requirements'))
    o.append(table('Software requirements', ['Item', 'Version / detail', 'Purpose'], [
        ['Operating system', 'macOS, Windows or Linux', 'Development and use'],
        ['Node.js', '18 or later', 'Runs the build tools and tests'],
        ['Package manager', 'npm', 'Installs dependencies'],
        ['Web browser', 'Recent Chrome, Edge, Firefox or Safari', 'Runs the application'],
        ['React / TypeScript / Vite', '18 / 5 (strict) / 5', 'Interface, language, build tool'],
        ['Zustand, Recharts, Framer Motion', 'Current stable releases', 'State, charts, animation'],
        ['Tailwind CSS, Radix, lucide-react, sonner', 'Current stable releases', 'Styling, accessible components, icons, toasts'],
        ['Vitest, ESLint, Prettier', 'Current stable releases', 'Testing and code quality'],
        ['Playwright (Chromium)', 'Development only', 'Automated screenshots'],
    ], [32, 34, 34]))

    # ---------------- Chapter 3
    o.append(chapter('System Design and Implementation'))
    o.append(h2('Data Flow Diagrams'))
    o.append(p('The level 0 data flow diagram (Fig 3.1) shows BedFlow as one process exchanging data with four kinds of users: the bed-management team, the EVS supervisor, nursing and ED flow coordinators, and hospital leadership. The level 1 diagram (Fig 3.2) splits the process into six: simulating hospital events, computing metrics, forecasting, handling user actions, rendering dashboards and answering assistant queries. All of them share one data store, the simulation state.'))
    o.append(fig(fig_dfd0(), 'Level 0 DFD of BedFlow'))
    o.append(fig(fig_dfd1(), 'Level 1 DFD of BedFlow'))
    o.append(h2('Structure Chart'))
    o.append(p('Fig 3.3 shows how the modules call one another. The root component, App.tsx, owns the layout and the timer. The pages and shell components read from the store and never modify the simulation directly; every change goes through a named action in engine.ts. The simulation modules do not import anything from React.'))
    o.append(fig(fig_structure(), 'Structure chart of BedFlow'))
    o.append(h2('Data Flow per Tick'))
    o.append(p('A timer in App.tsx calls tick() every 250 ms with the number of simulated minutes that correspond to the chosen speed. tick() copies the state (the long history arrays are shared and only appended to), advances it minute by minute and returns a new object. The store publishes it, components that subscribe through selectors re-render and nothing else does. Fig 3.4 summarises this loop.'))
    o.append(fig(fig_dataflow(), 'Update loop from timer to screen'))
    o.append(h2('Simulation Engine'))
    o.append(h3('Bed state machine'))
    o.append(p('Every bed is always in exactly one of nine states (Table 3.1). Legal transitions follow the real workflow (Fig 3.5), and a unit test replays a long run and fails if a bed ever makes an illegal move. Each state has a colour, an icon and a description, and delayed beds additionally get stripes and a pulse, so status is never conveyed by colour alone.'))
    o.append(fig(fig_lifecycle(), 'Bed state machine'))
    o.append(table('Bed states', ['State', 'Meaning', 'Next state'], [
        ['Occupied', 'Patient in bed', 'Discharge ordered'],
        ['Discharge ordered', 'Order written; barriers being cleared', 'Awaiting pickup'],
        ['Awaiting pickup', 'All barriers cleared; transport arranged', 'Patient left'],
        ['Patient left', 'Bed vacated; EVS task is created', 'Needs cleaning'],
        ['Needs cleaning', 'Dirty bed waiting for a cleaner', 'Cleaning'],
        ['Cleaning', 'Cleaner working', 'Ready'],
        ['Ready', 'Clean bed waiting for a request', 'Assigned'],
        ['Assigned', 'Bed reserved; patient in transit', 'Occupied'],
        ['Blocked', 'Out of service (maintenance)', 'Ready (explicit action)'],
    ], [24, 48, 28]))
    o.append(h3('Units and demand'))
    o.append(p('The hospital has eight units totalling 120 beds (Table 3.2). Each unit has its own discharge-order rate, median cleaning time and minimum length of stay before a discharge order can occur. Admissions arrive from the ED, the operating theatre and transfers; each admission takes a request that waits for a suitable clean bed. Medical-surgical units can overflow into each other, and requests that wait too long expire, which prevents the queue from growing without limit.'))
    o.append(table('Units of the simulated hospital', ['Unit', 'Beds', 'Median cleaning (min)', 'Orders per bed per day'], [
        ['ICU', '14', '48', '0.32'], ['Med-Surg A', '20', '32', '0.48'], ['Med-Surg B', '20', '32', '0.48'],
        ['Cardiology', '16', '34', '0.44'], ['Orthopedics', '16', '36', '0.52'], ['Pediatrics', '12', '38', '0.58'],
        ['Maternity', '12', '40', '0.75'], ['ED Holding', '10', '24', '1.70'], ['<b>Total</b>', '<b>120</b>', '', ''],
    ], [34, 14, 30, 22]))
    o.append(h3('Discharge barriers'))
    o.append(p('When a discharge order is written, between one and several barriers start in parallel. Each barrier has a median time to clear and a log-normal spread (Table 3.3), and some units are more likely to hit particular barriers: skilled-nursing acceptance for orthopedics, patient education for pediatrics and maternity, labs and physician sign-off for the ICU and cardiology. The case is ready only when the last barrier clears. The Expedite action pulls the remaining clear times forward.'))
    o.append(table('Discharge barriers', ['Barrier', 'Median time to clear (min)', 'Relative frequency'], [
        ['Pharmacy meds-to-beds', '62', '22'], ['Physician sign-off', '52', '24'], ['Transport / family pickup', '70', '20'],
        ['SNF acceptance', '170', '6'], ['Labs / imaging pending', '68', '14'], ['Patient education', '40', '14'], ['Insurance / paperwork', '85', '10'],
    ], [44, 30, 26]))
    o.append(h3('Randomness and reproducibility'))
    o.append(p('A seeded Mulberry32 pseudo-random number generator stores its state inside the simulation object, so the whole state can be copied and a given seed always produces the same hospital. Log-normal delays are produced as median × exp(σ·Z), where Z is a standard normal value generated by the Box–Muller method. The first 21 simulated days are generated at start-up as a warm-up (about 1,060 completed bed cycles) so that analytics have real history; the live simulation then starts at 08:30 on the following Monday.'))
    o.append(h3('Environmental Services dispatch'))
    o.append(p('Cleaners work in a shift pattern. Each cleaning task has a priority score of 0.8 × ED wait + 18 × unit demand + 0.6 × minutes dirty, so a dirty bed that an ED patient is waiting for is cleaned before an equally old bed that nobody needs. Auto-dispatch assigns the highest-priority task to a free cleaner; it can be switched off so the supervisor assigns, starts and finishes tasks by hand.'))
    o.append(h2('Metrics'))
    o.append(p('Every number shown on screen is computed by a pure function in metrics.ts from the simulation state, which makes the definitions testable. Table 3.4 gives them. Turnover is split into four phases that add up to the total (Fig 3.6), which is what the analytics stacked bars show.'))
    o.append(fig(fig_phases(), 'Phases of bed turnover'))
    o.append(table('Metric definitions and targets', ['Metric', 'Definition', 'Target'], [
        ['Bed turnover', 'Patient left to next patient arrived (four phases)', '≤ 120 min'],
        ['Order to departure', 'Discharge order written to patient leaves the bed', '≤ 150 min'],
        ['Discharged before noon', 'Share of departures before 12:00 (rolling 3 days)', '≥ 40 %'],
        ['ED boarding', 'Admitted ED patients waiting for an inpatient bed', '≤ 4'],
        ['Occupancy', 'Beds with a patient ÷ non-blocked beds', '≤ 92 %'],
        ['EVS utilisation', 'Cleaners on a task ÷ cleaners on shift', '≈ 85 %'],
        ['Predicted discharges today', 'Left so far + in-flight cases + expected new orders leaving before midnight', '≥ 42'],
    ], [26, 54, 20]))
    o.append(h2('Forecast and What-If Model'))
    o.append(p('The forecast builds an hourly profile for the next 24 hours of discharges, admissions and projected free beds from the current census, the in-flight cases and the typical lag between order and departure (a log-normal cumulative distribution, computed with an error-function approximation). An ED surge raises the admission profile.'))
    o.append(p('The what-if projection takes a baseline measured from the current state and three levers: extra or fewer cleaners, a shift of the before-noon share in percentage points, and minutes removed from transport or pickup delay. Each lever changes a specific phase: more cleaners shorten the wait-for-cleaning phase, earlier discharges and faster pickup shorten the wait-for-assignment phase and the order-to-departure time. Boarding and occupancy follow from the new turnover through a queueing load at the peak hour. Unit tests assert that more cleaners never increase turnover and that outputs stay within sane bounds for extreme slider positions. The rule-based recommendations read the same state and suggest actions such as moving cleaners to the unit with the most blocked demand.'))
    o.append(h2('User Interface'))
    o.append(p('The interface has a left sidebar (a bottom bar on tablets), a top bar with the clock, speed control, "Trigger ED surge", theme toggle and export, and five lazily loaded pages. Alerts are derived from the state (for example a bed dirty for too long, high occupancy or boarding above target) and shown in a strip at the top of the Command Center. Clicking any bed opens a drawer with its timeline. Further features: a Cmd+K palette, a five-step first-run tour, a wall-display mode that cycles Command, Pipeline and Analytics every 20 seconds, skeleton loaders, an error boundary, support for reduced motion and a dark theme.'))
    o.append(h2('Assistant'))
    o.append(p('A floating assistant answers hospital questions from the live state. It is rule-based: it matches keywords and unit or bed names in the question (for example "how is cardiology?" or "ICU-03") and builds an answer from the same metric functions used by the dashboard, with buttons that open the relevant screen or bed. It works offline in any browser and does not call an outside service. Questions outside the hospital data get a short message listing what it can answer.'))
    o.append(h2('Mapping to Healthcare Standards'))
    o.append(p('The simulation was designed so that its events correspond to real hospital messages. A production version would replace tick() with a projector that folds incoming events into the same Bed, DischargeCase, CleaningTask and BedRequest shapes, so the metrics, forecast and interface would not change (Table 3.5).'))
    o.append(table('Simulated events and their HL7 v2 / FHIR counterparts', ['Simulated event', 'HL7 v2 message', 'FHIR R4 resource'], [
        ['Admission / bed assigned', 'ADT^A01, ADT^A02 (transfer)', 'Encounter, Location'],
        ['Discharge order (pending)', 'ADT^A16', 'Encounter (status), ServiceRequest'],
        ['Cancel pending discharge', 'ADT^A25', 'Encounter'],
        ['Patient left', 'ADT^A03', 'Encounter (period.end)'],
        ['Bed clean / dirty / blocked', 'ADT^A20 or housekeeping feed', 'Location (operationalStatus)'],
        ['Barrier and cleaning tasks', '(orders feeds)', 'Task, ServiceRequest'],
    ], [32, 34, 34]))
    o.append(p('Production use would also need minimisation of patient information (initials and a surrogate encounter identifier only), role-based access, audit logging, handling of duplicated and re-ordered messages, backtesting of the forecast against historical ADT data and clinical-safety review before any write-back such as assigning a bed or paging housekeeping.'))
    o.append(h2('Modular Description'))
    o.append(table('Modules and their responsibilities', ['Module', 'Responsibility'], [
        ['sim/types.ts, constants.ts', 'Data shapes; units, barriers, targets, state colours'],
        ['sim/rng.ts, clock.ts', 'Seeded random numbers and log-normal delays; date and time helpers'],
        ['sim/engine.ts', 'createSim, tick, discharge and cleaning logic, bed assignment, user actions (expedite, move, assign, surge, parameters)'],
        ['sim/metrics.ts', 'Turnover phases, KPIs, heatmap, Pareto, occupancy, boarding, alerts, priority scores'],
        ['sim/forecast.ts', '24-hour forecast, what-if projection, recommendations'],
        ['sim/assistant.ts', 'Keyword-based answers and suggested questions'],
        ['store/useStore.ts', 'Simulation state, speed, theme, route, drawer, palette, tour, wall mode'],
        ['pages/*', 'Command Center, Pipeline, Analytics, Forecast, EVS'],
        ['components/*', 'Bed board and tiles, KPI cards, drawer, alert strip, palette, tour, wall bar, assistant, error boundary'],
        ['tests/*', '31 unit tests for the engine, metrics, forecast and assistant'],
    ], [30, 70]))

    # ---------------- Chapter 4
    o.append(chapter('Results and Snapshots'))
    o.append(h2('Command Center'))
    o.append(p('The Command Center is the main screen. It shows eight KPI cards with count-up numbers, sparklines and the change against 24 hours ago, the bed board with one tile per bed, a state legend that filters the board, an alert strip and an activity feed. Hovering over a tile shows the patient initials, state, time in state and any barriers.'))
    o.append(shot('01-command-center.png', 'Command Center with KPIs, bed board and alerts'))
    o.append(shot('02-bed-drawer.png', 'Bed drawer with the state timeline and discharge barriers'))
    o.append(h2('Discharge Pipeline'))
    o.append(p('Discharge cases appear as cards in four columns: Pending, Ready, Transport arranged and Left. Cards can be dragged forward, filtered by unit or barrier, and expedited, which shows a confirmation toast. Barrier chips show what is holding each patient and a ring shows the share of departures before noon.'))
    o.append(shot('03-discharge-pipeline.png', 'Discharge Pipeline (kanban with barrier chips)'))
    o.append(h2('Turnover Analytics'))
    o.append(p('This screen answers where the time goes. Stacked bars split average turnover per unit into its four phases; a weekday-by-hour heatmap shows when departures happen; a histogram marks the 11:00 target; a Pareto chart ranks barriers by total delay minutes; and a sortable table lists the slowest cycles. The date range can be changed and the data exported as CSV or printed to PDF.'))
    o.append(shot('04-turnover-analytics.png', 'Turnover Analytics', maxh=150))
    o.append(h2('Forecast and What-If'))
    o.append(p('The Forecast screen plots discharges, admissions and projected free beds for the next 24 hours. Three sliders (EVS staff, before-noon share, transport delay) recompute the projected turnover, boarding and occupancy instantly, and the recommendations panel explains what to do.'))
    o.append(shot('05-forecast-what-if.png', 'Forecast and What-If with sliders and recommendations', maxh=150))
    o.append(h2('EVS Queue'))
    o.append(p('Cleaning tasks are ranked by priority. The supervisor can assign a cleaner, start and finish a task with live timers, change the number of cleaners on shift and switch auto-dispatch on or off.'))
    o.append(shot('06-evs-queue.png', 'EVS Queue with ranked tasks and crew panel'))
    o.append(h2('ED Surge'))
    o.append(p('The "Trigger ED surge" button adds ten boarders and raises demand to 2.6 times normal for four hours. Alerts appear, boarding rises above target and the forecast shows fewer free beds, which is used to demonstrate how the system responds under stress.'))
    o.append(shot('07-ed-surge.png', 'Command Center during an ED surge with alerts'))
    o.append(h2('Interface Features'))
    o.append(shot('08-dark-mode.png', 'Dark theme'))
    o.append(shot('09-command-palette.png', 'Cmd+K command palette'))
    o.append(shot('10-wall-display.png', 'Wall-display mode'))
    o.append(shot('00-tour.png', 'First-run guided tour'))
    o.append(h2('Assistant'))
    o.append(shot('11-assistant.png', 'Assistant answering hospital questions with shortcuts to the relevant screen', maxh=120))
    o.append(h2('Summary of Results'))
    o.append(p('The baseline simulation (seed 20260302) completed about 1,060 bed cycles in its 21-day warm-up across the 120 beds. Averaged over those cycles, bed turnover was about 126 minutes and order-to-departure time about 133 minutes. Table 4.1 gives the four phases of turnover. The longest phase was waiting for assignment (about 50 minutes), followed by cleaning (about 37 minutes). In the barrier Pareto chart, transport and family pickup, physician sign-off and pharmacy caused the most delay minutes, followed by labs and imaging.'))
    o.append(table('Average turnover phases in the baseline run (minutes)', ['Phase', 'Average', 'Share of turnover'], [
        ['Waiting for cleaning', '13.3', '11 %'], ['Cleaning', '36.8', '29 %'], ['Waiting for assignment', '49.9', '40 %'], ['Incoming transit', '25.7', '20 %'], ['<b>Turnover</b>', '<b>125.8</b>', '100 %'],
    ], [46, 27, 27]))
    o.append(p('Turnover differed by unit; for example the ICU, with longer cleaning and more waiting for assignment, averaged about 160 minutes, while Med-Surg B averaged about 116 minutes. Table 4.2 shows what the what-if model projected from a state four simulated hours into the live day.'))
    o.append(table('What-if projections from the baseline', ['Scenario', 'Turnover (min)', 'Order to departure (min)', 'Boarding', 'Before noon'], [
        ['Baseline', '127.6', '129.9', '3.0', '31 %'],
        ['+2 cleaners', '118.0', '129.9', '2.6', '31 %'],
        ['15 points more discharges before noon', '118.4', '120.9', '1.6', '46 %'],
        ['30 min less transport delay', '115.7', '104.4', '1.4', '31 %'],
        ['All three together', '96.8', '95.4', '0.0', '46 %'],
    ], [34, 17, 21, 14, 14]))
    o.append(p('The main conclusions are: (1) procedural modelling of the workflow is enough to reproduce a realistic long-tailed set of delays; (2) the biggest single saving comes from reducing waiting rather than the physical cleaning, because waiting for assignment and for pickup together outweigh cleaning; (3) the three levers combine, bringing projected turnover below the 120-minute target and removing boarding in the model; and (4) an ED surge quickly pushes boarding well above the target of four (13 boarders in a test run), showing why a faster cycle is needed as a buffer. These results come from synthetic data and show the behaviour of the model, not the performance of a real hospital.'))
    o.append(h2('Testing'))
    o.append(p('The 31 unit tests run in about five seconds with Vitest (Table 4.3). Type checking (tsc), ESLint (strict, no any) and the production build also pass.'))
    o.append(table('Test cases', ['Area', 'Test', 'Result'], [
        ['Engine', 'Creates about 120 beds across eight units', 'Pass'],
        ['Engine', 'Is deterministic for a given seed', 'Pass'],
        ['Engine', 'Follows only the legal bed lifecycle', 'Pass'],
        ['Engine', 'Records complete, ordered timestamps for every finished cycle', 'Pass'],
        ['Engine', 'Never double-books a bed or a cleaner', 'Pass'],
        ['Engine', 'ED surge adds boarders and raises an event', 'Pass'],
        ['Engine', 'Expedite pulls barrier clear times forward; cases move forward only', 'Pass'],
        ['Engine', 'A queued cleaning task can be assigned manually', 'Pass'],
        ['Metrics', 'Phases add up to turnover; averages group by unit; range filter', 'Pass'],
        ['Metrics', 'Slowest cycles ranked; before-noon share; Pareto sorted with cumulative %', 'Pass'],
        ['Metrics', 'Heatmap buckets by weekday and hour; delayed beds flagged; lag CDF monotonic', 'Pass'],
        ['Forecast', '24 non-negative hourly points; surge raises admissions and lowers free beds', 'Pass'],
        ['Forecast', 'No change returns the baseline; more cleaners never raise turnover', 'Pass'],
        ['Forecast', 'Earlier discharges and faster transport lower turnover and boarding; extreme sliders stay in bounds', 'Pass'],
        ['Forecast', 'Recommendations are always present and suggest relief when boarding is high', 'Pass'],
        ['Assistant', 'Answers every suggested question; reports boarding; looks up a bed; summarises a unit', 'Pass'],
        ['Assistant', 'Greets and politely declines non-hospital questions', 'Pass'],
    ], [16, 70, 14]))

    # ---------------- Chapter 5
    o.append(chapter('Conclusion'))
    o.append(p('BedFlow shows how a small, well-structured piece of software can make the discharge-to-admission cycle visible and actionable. By modelling the bed lifecycle explicitly, measuring turnover in four phases and attaching every delay to a named barrier, it turns the vague complaint "beds are slow to turn over" into specific numbers that a team can act on: waiting for assignment and for pickup are larger than cleaning itself, and a handful of barriers account for most of the delay minutes.'))
    o.append(p('The action screens (discharge pipeline and prioritised cleaning queue) and the what-if model connect those measurements to decisions, and the simulation can be reproduced exactly from its seed, so every result in this report can be regenerated. The system is tested, accessible (status is conveyed by icon and pattern as well as colour, with a dark theme and reduced-motion support) and runs without a server.'))
    o.append(p('<b>Limitations.</b> All data is synthetic and the parameters are plausible, not measured from a hospital. The what-if model is intentionally simple and has not been validated against real ADT history. The assistant is rule-based and answers only hospital questions.'))
    o.append(p('<b>Future work.</b> (1) Replace the simulator with a projector fed by HL7 v2 ADT or FHIR subscriptions, as outlined in Table 3.5. (2) Add authentication, role-based views and audit logging, and keep only minimal patient identifiers. (3) Calibrate the delay distributions and validate the forecast on historical data. (4) Add write-back to housekeeping and transport systems after clinical-safety review. (5) Extend the model to operating-theatre scheduling and staffing.'))

    # Bibliography
    H.append((1, '6', 'Bibliography'))
    o.append('<h1 class="bib pb">Bibliography</h1>')
    refs = [
        'HL7 International, "HL7 Version 2 Product Suite: Chapter 3 – Patient Administration (ADT messages)." https://www.hl7.org/',
        'HL7 International, "FHIR Release 4 (R4): Encounter, Location, Task and ServiceRequest resources." https://hl7.org/fhir/R4/',
        'A. M. Law, <i>Simulation Modeling and Analysis</i>, 5th ed., McGraw-Hill Education, 2014.',
        'J. D. C. Little, "A Proof for the Queuing Formula: L = λW," <i>Operations Research</i>, vol. 9, no. 3, pp. 383–387, 1961.',
        'Meta Open Source, "React documentation." https://react.dev/',
        'Vite contributors, "Vite documentation." https://vitejs.dev/',
        'Poimandres, "Zustand: a small, fast and scalable state-management solution." https://github.com/pmndrs/zustand',
        'Recharts contributors, "Recharts: a composable charting library built on React components." https://recharts.org/',
        'Tailwind Labs, "Tailwind CSS documentation." https://tailwindcss.com/docs',
        'Radix UI, "Radix Primitives." https://www.radix-ui.com/primitives',
        'Vitest team, "Vitest: a Vite-native testing framework." https://vitest.dev/',
        'Microsoft, "Playwright documentation." https://playwright.dev/',
    ]
    o.append('<ol class="bibl">' + ''.join(f'<li>{r}</li>' for r in refs) + '</ol>')

    # Appendix
    H.append((1, 'A', 'APPENDIX A – SOURCE CODE'))
    o.append('<h1 class="bib pb">Appendix A – Source Code</h1>')
    o.append(p('Selected extracts from the project source. The complete code is in the project repository (src/sim, src/store, src/pages, src/components and tests).'))
    o.append(code('src/sim/rng.ts', None, 'Seeded random numbers (src/sim/rng.ts)'))
    o.append(code('src/sim/engine.ts', ['tick', 'fork'], 'Immutable tick and state copy (src/sim/engine.ts)'))
    o.append(code('src/sim/engine.ts', ['createCase', 'markReady', 'patientLeaves', 'taskPriority'], 'Discharge case lifecycle and cleaning priority (src/sim/engine.ts)'))
    o.append(code('src/sim/metrics.ts', ['phases', 'avgPhases', 'pareto', 'beforeNoonShare'], 'Turnover phases, Pareto and before-noon share (src/sim/metrics.ts)'))
    o.append(code('src/sim/forecast.ts', ['projectScenario'], 'What-if projection (src/sim/forecast.ts)'))
    return '\n'.join(o)


def fig_(svg_markup, caption):
    return fig(svg_markup, caption)


CSS = """
@page { size: A4; margin: 25mm 25mm 25mm 25mm; }
* { box-sizing: border-box; }
body { font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 1.5; color: #000; margin: 0; }
p { text-align: justify; margin: 0 0 8pt; }
h1.chap { margin: 0 0 12pt; } h1.chap .cn { display:block; font-size: 16pt; text-align: left; }
h1.chap .ct { display:block; font-size: 18pt; text-align: center; margin-top: 8pt; }
h1.bib { font-size: 18pt; text-align: center; margin: 0 0 14pt; }
.pb { break-before: page; }
h2 { font-size: 15pt; margin: 18pt 0 8pt; break-after: avoid; }
h3 { font-size: 12.5pt; margin: 12pt 0 6pt; break-after: avoid; }
h4 { font-size: 11.5pt; margin: 14pt 0 4pt; break-after: avoid; }
ul, ol { margin: 0 0 8pt; padding-left: 26pt; text-align: justify; } li { margin-bottom: 3pt; }
figure { margin: 10pt 0; text-align: center; break-inside: avoid; }
figure img { max-width: 100%; border: 0.5pt solid #999; }
figure svg { width: 100%; max-height: 120mm; }
figcaption { font-weight: bold; font-size: 11pt; margin-top: 5pt; line-height: 1.3; }
.tw { margin: 10pt 0; break-inside: avoid; }
.tcap { font-weight: bold; font-size: 11pt; text-align: center; margin: 0 0 4pt; }
table { width: 100%; border-collapse: collapse; font-size: 10.5pt; line-height: 1.3; }
th, td { border: 0.8pt solid #000; padding: 3pt 5pt; text-align: left; vertical-align: top; }
th { background: #e9e9e9; }
pre { font-family: 'Courier New', monospace; font-size: 8pt; line-height: 1.25; white-space: pre-wrap; margin: 0 0 8pt; }
ol.bibl li { margin-bottom: 6pt; }
"""

FRONT_CSS = """
@page { size: A4; margin: 0; }
* { box-sizing: border-box; }
body { font-family: 'Times New Roman', Times, serif; font-size: 12pt; color:#000; margin:0; }
.page { width: 210mm; height: 297mm; position: relative; overflow: hidden; page-break-after: always; break-after: page; }
.page.bord::before { content:''; position:absolute; inset: 9mm; border: 2.6mm solid #000; }
.page .in { position:absolute; inset: 9mm; padding: 0 17mm; }
.orange { color: #d9731a; } .navy { color: #1f3a63; }
.c { text-align:center; } .b { font-weight:bold; }
p { margin: 0 0 8pt; line-height: 1.5; text-align: justify; }
h1.t { text-align:center; font-size: 18pt; margin: 0 0 14pt; }
.toc { width:100%; font-size: 11.5pt; line-height: 1.25; border-collapse:collapse; }
.toc td { padding: 1pt 0; vertical-align: top; } .toc td.n { text-align:right; width: 12mm; }
.l1 td:first-child { padding-left: 0; } .l2 td:first-child { padding-left: 12mm; } .l3 td:first-child { padding-left: 24mm; }
.lst td { padding: 3pt 0; } .lst td.n { width: 14mm; }
"""

def front(pages):
    hdr = ('<div class="c b orange" style="font-size:20pt;letter-spacing:.5pt;line-height:1.2">RV COLLEGE OF ENGINEERING<sup style="font-size:11pt">®</sup><br>BENGALURU – 560059</div>'
           '<div class="c orange" style="font-size:19pt;margin-top:2pt">(Autonomous Institution Affiliated to VTU, Belagavi)</div>'
           '<div class="c b orange" style="font-size:13pt;margin-top:22pt">DEPARTMENT OF COMPUTER SCIENCE AND ENGINEERING</div>')
    hdr2 = ('<div class="c b orange" style="font-size:13.5pt;line-height:1.35;margin-top:28mm">RV COLLEGE OF ENGINEERING<sup style="font-size:8pt">®</sup>, BENGALURU - 560059<br>(Autonomous Institution Affiliated to VTU, Belagavi)</div>'
            '<div class="c b orange" style="font-size:13.5pt;margin-top:20pt">DEPARTMENT OF COMPUTER SCIENCE AND ENGINEERING</div>')
    logo = f'<div class="c"><img src="{LOGO}" style="width:36mm"></div>'
    team_rows = ''.join(f'<tr><td style="color:#e00000;font-weight:bold;font-size:14pt;padding-right:26mm">{n}</td><td style="color:#e00000;font-weight:bold;font-size:14pt">{u}</td></tr>' for n, u in TEAM)
    cover = f"""
<div class="page bord"><div class="in">
 <div style="margin-top:10mm">{hdr}</div>
 <div style="margin-top:20mm">{logo}</div>
 <div class="c b navy" style="font-size:20pt;margin-top:18mm">“{TITLE}”</div>
 <div class="c b" style="font-size:14pt;margin-top:12mm">{SUBJECT}</div>
 <div class="c b" style="font-size:11pt;margin-top:6pt">PROJECT REPORT</div>
 <div class="c b" style="font-size:14pt;margin-top:14pt">VII SEMESTER</div>
 <div class="c b orange" style="font-size:16pt;margin-top:14pt">{YEAR}</div>
 <div class="c b" style="font-size:13pt;margin-top:22pt">Submitted by</div>
 <table style="margin:14pt auto 0">{team_rows}</table>
 <div class="c b" style="font-size:13pt;margin-top:22pt">Under the Guidance of</div>
 <div class="c b" style="font-size:13pt;color:#7a2d2d;margin-top:10pt">{GUIDE}</div>
 <div class="c b" style="font-size:12.5pt;line-height:1.3">{GUIDE_ROLE}<br>R.V.C.E., Bengaluru - 560059</div>
</div></div>"""
    cert = f"""
<div class="page bord"><div class="in">
 {hdr2}
 <div style="margin-top:14mm">{logo}</div>
 <h1 class="t navy" style="margin-top:14mm;text-decoration:underline">CERTIFICATE</h1>
 <p style="line-height:1.75">Certified that the project titled <b>“{TITLE}”</b> has been carried out by <b>{NAMES_INLINE}</b>, bonafide {'students' if many else 'student'} of RV College of Engineering, Bengaluru, and has been submitted in partial fulfilment for the <b>Internal Assessment of Course: {SUBJECT}</b> during the year {YEAR}. It is certified that all corrections/suggestions indicated for the Internal Assessment have been incorporated in the report.</p>
 <table style="width:100%;margin-top:22mm;font-size:11.5pt;line-height:1.35"><tr valign="top">
  <td style="width:34%"><b>{GUIDE}</b><br>{GUIDE_ROLE}<br>R.V.C.E., Bengaluru –59</td>
  <td style="width:33%"><b>Dr. Shanta Rangaswamy</b><br>Head of Department,<br>Department of CSE,<br>R.V.C.E., Bengaluru–59</td>
  <td style="width:33%"><b>Dr. Ramakanth Kumar P</b><br>Dean CSE Cluster,<br>R.V.C.E.<br>Bengaluru–59</td></tr></table>
</div></div>"""
    names_list = '<br>'.join(f'{i + 1}. {n}' for i, (n, u) in enumerate(TEAM))
    decl = f"""
<div class="page bord"><div class="in">
 {hdr2.replace('margin-top:28mm', 'margin-top:24mm')}
 <h1 class="t navy" style="margin-top:14mm;text-decoration:underline">DECLARATION</h1>
 <p style="line-height:1.9">{WE}, <b>{NAMES_INLINE}</b>, {'the students' if many else 'a student'} of Seventh Semester B.E., Computer Science and Engineering, R.V. College of Engineering, Bengaluru, hereby declare that the project titled <b>“{TITLE}”</b> has been carried out by {'us' if many else 'me'} and submitted in partial fulfilment for the <b>Internal Assessment of Course: {SUBJECT}</b> during the year {YEAR}. {WE} do declare that the matter embodied in this report has not been submitted to any other university or institution for the award of any other degree or diploma.</p>
 <table style="width:100%;margin-top:16mm"><tr><td class="b">Place: Bengaluru<br><br>Date:</td><td style="text-align:right;padding-right:12mm" class="b">Signature<br><br><span style="display:block;text-align:left;margin-left:30mm">{names_list}</span></td></tr></table>
</div></div>"""
    ack = f"""
<div class="page"><div style="padding:25mm 25mm 0">
 <h1 class="t">Acknowledgement</h1>
 <p>Any achievement, be it scholastic or otherwise, does not depend solely on the individual efforts but on the guidance, encouragement and cooperation of intellectuals, elders and friends. A number of personalities, in their own capacities, have helped {'us' if many else 'me'} in carrying out this project work. {WE} would like to take this opportunity to thank them all.</p>
 <p>{WE} {'are' if many else 'am'} indebted to {OUR} guide, <b>{GUIDE}</b>, R.V.C.E., Bengaluru, for the wholehearted support, suggestions and invaluable advice throughout the project work and for helping in the preparation of this report.</p>
 <p>Our sincere thanks to <b>Dr. Ramakanth Kumar P.</b>, Professor and Dean CSE Cluster, Department of Computer Science and Engineering, RVCE, for his support and encouragement.</p>
 <p>Our sincere thanks to <b>Dr. Shanta Rangaswamy</b>, Professor and Head, Department of Computer Science and Engineering, RVCE, for her support and encouragement.</p>
 <p>{WE} would like to thank <b>Dr. Subramanya K N</b>, Principal, RVCE, Bengaluru, for his moral support towards completing {OUR} project work.</p>
 <p>{WE} thank {OUR} parents and all the faculty members of the Department of Computer Science &amp; Engineering for their constant support and encouragement.</p>
 <p>Last, but not the least, {WE if WE == 'I' else WE.lower()} would like to thank {OUR} peers and friends who have provided {'us' if many else 'me'} with valuable suggestions to improve {OUR} project.</p>
</div></div>"""
    abstract = f"""
<div class="page"><div style="padding:25mm 25mm 0">
 <h1 class="t">Abstract</h1>
 <p>BedFlow is an interactive, browser-based command center for hospital bed management. It is built to help operations teams shorten the time between a patient being declared ready for discharge and the next patient occupying the same bed. Conventional bed reports are static and are usually reviewed after the day is over, which leaves little room to act. BedFlow instead shows the discharge-to-admission cycle as it develops and lets the team act on it, using only synthetic data and no backend.</p>
 <p>The application models a 120-bed hospital in eight units with a seeded, deterministic simulation. Beds move through a nine-state lifecycle; discharge cases are held up by seven kinds of barriers whose delays follow log-normal distributions; cleaning tasks queue for environmental-services staff and are ranked by how urgently a bed is needed; and admission requests wait for clean beds. Bed turnover is measured in four phases (waiting for cleaning, cleaning, waiting for assignment, incoming transit), which exposes where the time actually goes. Five screens present the result: a Command Center with eight live KPIs and a bed board, a Discharge Pipeline with drag-and-drop and expedite actions, Turnover Analytics with a heatmap and a barrier Pareto, a Forecast and What-If screen that predicts the next 24 hours and tests staffing and process changes, and a cleaning queue for EVS.</p>
 <p>The system is written in TypeScript with React, Vite, Zustand, Recharts and Tailwind. The simulation core is pure TypeScript with no interface code, produces an immutable state on every step and is covered by 31 automated tests. The design maps each simulated event to an HL7 v2 ADT message and a FHIR resource, which shows where a real hospital feed would connect. In the baseline run, average turnover was about 126 minutes, and the what-if model projected that two extra cleaners, 15 percentage points more discharges before noon and 30 minutes less pickup delay would together bring it to about 97 minutes. These results describe the model, not a real hospital.</p>
</div></div>"""

    def rows(entries, cls):
        return ''.join(f'<tr class="{cls(l)}"><td>{n_}{t_}</td><td class="n">{pg}</td></tr>' for (l, n_, t_, pg) in entries)
    toc_entries = []
    for lvl, num, title in H:
        label = f'{num}. ' if lvl == 1 and num != 'A' else (f'{num} ' if lvl > 1 else '')
        toc_entries.append((lvl, label, title, pages['h'].get(f'{lvl}|{num}', '')))
    toc = f"""
<div class="page"><div style="padding:25mm 25mm 0"><h1 class="t">TABLE OF CONTENTS</h1>
<table class="toc">{rows(toc_entries, lambda l: f'l{l}')}</table></div></div>"""
    lof = f"""
<div class="page"><div style="padding:25mm 25mm 0"><h1 class="t">LIST OF FIGURES</h1>
<table class="toc lst">{''.join(f'<tr><td>Fig {n}: {c}</td><td class="n">{pages["f"].get(n, "")}</td></tr>' for n, c in FIGS)}</table></div></div>"""
    lot = f"""
<div class="page"><div style="padding:25mm 25mm 0"><h1 class="t">LIST OF TABLES</h1>
<table class="toc lst">{''.join(f'<tr><td>Table {n}: {c}</td><td class="n">{pages["t"].get(n, "")}</td></tr>' for n, c in TABS)}</table></div></div>"""
    return f'<!doctype html><html><head><meta charset="utf-8"><style>{FRONT_CSS}</style></head><body>{cover}{cert}{decl}{ack}{abstract}{toc}{lof}{lot}</body></html>'


def render(html_text, out_pdf, footer):
    f = OUT / '_tmp.html'
    f.write_text(html_text)
    cfg = {'html': str(f), 'pdf': str(out_pdf), 'footer': footer}
    (OUT / '_cfg.json').write_text(json.dumps(cfg))
    js = r"""
const { chromium } = require('/Users/namratasrinivasa/Desktop/VII-sem/hte/node_modules/playwright');
const cfg = require(process.argv[2]);
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  await p.goto('file://' + cfg.html); await p.waitForTimeout(500);
  const o = { path: cfg.pdf, format: 'A4', printBackground: true, preferCSSPageSize: true };
  if (cfg.footer) { o.displayHeaderFooter = true; o.headerTemplate = '<span></span>';
    o.footerTemplate = '<div style="width:100%;font-family:Times New Roman,serif;font-size:11pt;text-align:right;padding-right:25mm"><span class="pageNumber"></span></div>'; }
  await p.pdf(o); await b.close();
})();
"""
    (OUT / '_r.cjs').write_text(js)
    subprocess.run(['node', str(OUT / '_r.cjs'), str(OUT / '_cfg.json')], check=True)


def find_pages(pdf):
    n = int(re.search(r'Pages:\s+(\d+)', subprocess.run(['pdfinfo', str(pdf)], capture_output=True, text=True).stdout).group(1))
    texts = [subprocess.run(['pdftotext', '-f', str(i), '-l', str(i), '-layout', str(pdf), '-'], capture_output=True, text=True).stdout for i in range(1, n + 1)]
    res = {'h': {}, 'f': {}, 't': {}}
    cur = 1

    def has(i, pat):
        return any(re.match(pat, l.strip()) for l in texts[i - 1].split('\n'))
    for lvl, num, title in H:
        if lvl == 1 and num == 'A':
            pat = r'Appendix A'
        elif lvl == 1 and num == '6':
            pat = r'Bibliography$'
        elif lvl == 1:
            pat = rf'Chapter {num}:'
        else:
            pat = re.escape(f'{num} {title}'[:40])
        for i in range(cur, n + 1):
            if has(i, pat):
                res['h'][f'{lvl}|{num}'] = i; cur = i; break
    for n_, c in FIGS:
        for i in range(1, n + 1):
            if has(i, rf'Fig {re.escape(n_)}:'):
                res['f'][n_] = i; break
    for n_, c in TABS:
        for i in range(1, n + 1):
            if has(i, rf'Table {re.escape(n_)}:'):
                res['t'][n_] = i; break
    return res, n


if __name__ == '__main__':
    inner = body()
    body_html = f'<!doctype html><html><head><meta charset="utf-8"><style>{CSS}</style></head><body>{inner}</body></html>'
    body_pdf = OUT / '_body.pdf'
    render(body_html, body_pdf, True)
    pages, n = find_pages(body_pdf)
    missing = [k for k in [f'{l}|{nu}' for l, nu, _ in H] if k not in pages['h']]
    print('body pages:', n, '| unresolved headings:', missing, '| figs', len(pages['f']), '/', len(FIGS), '| tables', len(pages['t']), '/', len(TABS))
    front_pdf = OUT / '_front.pdf'
    render(front(pages), front_pdf, False)
    from pypdf import PdfWriter, PdfReader
    w = PdfWriter()
    for f in (front_pdf, body_pdf):
        for pg in PdfReader(str(f)).pages:
            w.add_page(pg)
    w.add_metadata({'/Title': TITLE_PLAIN, '/Author': ', '.join(n for n, _ in TEAM), '/Subject': SUBJECT.title()})
    final = OUT / 'BedFlow_HTE_Report.pdf'
    w.write(str(final))
    for t in ('_tmp.html', '_cfg.json', '_r.cjs', '_front.pdf', '_body.pdf'):
        (OUT / t).unlink(missing_ok=True)
    print('wrote', final)
