#!/usr/bin/env python3
"""Builds the IEEE-style (two-column) conference paper for BedFlow as a PDF.

Run from the repo root:  python3 docs/report/build_ieee.py
Authors / affiliation come from build_report.py (TEAM). Results are the real numbers from the
simulator (see Chapter 4 of the full report).
"""
import base64, html, re, subprocess, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import build_report as br

OUT = br.OUT
SHOTS = br.SHOTS


def img(name):
    return 'data:image/png;base64,' + base64.b64encode((SHOTS / name).read_bytes()).decode()


def svg_fix(s):
    # IEEE figures are small: shrink fonts slightly by letting the viewBox scale
    return s


def fig_arch():
    return svg_fix(br.fig_architecture())


def fig_life():
    return svg_fix(br.fig_lifecycle())


def fig_phase():
    return svg_fix(br.fig_phases())


AUTHORS = ''.join(
    f'<div class="au"><b>{html.escape(n)}</b><br><i>Dept. of Computer Science and Engineering</i><br>'
    f'<i>RV College of Engineering</i><br><i>Bengaluru, India</i><br>USN: {u}</div>' for n, u in br.TEAM)

REFS = [
    'HL7 International, “HL7 Version 2 Product Suite: Patient Administration (ADT) messages.” [Online]. Available: https://www.hl7.org/',
    'HL7 International, “FHIR Release 4 (R4): Encounter, Location, Task and ServiceRequest resources.” [Online]. Available: https://hl7.org/fhir/R4/',
    'A. M. Law, <i>Simulation Modeling and Analysis</i>, 5th ed. New York, NY, USA: McGraw-Hill, 2014.',
    'J. D. C. Little, “A proof for the queuing formula: L = λW,” <i>Operations Research</i>, vol. 9, no. 3, pp. 383–387, 1961.',
    'Meta Open Source, “React documentation.” [Online]. Available: https://react.dev/',
    'Poimandres, “Zustand: A small, fast and scalable state-management solution.” [Online]. Available: https://github.com/pmndrs/zustand',
    'Recharts contributors, “Recharts: A composable charting library built on React components.” [Online]. Available: https://recharts.org/',
    'Vitest team, “Vitest: A Vite-native testing framework.” [Online]. Available: https://vitest.dev/',
]

CSS = """
@page { size: A4; margin: 18mm 15mm 20mm 15mm; }
* { box-sizing: border-box; }
body { font-family: 'Times New Roman', Times, serif; font-size: 9.6pt; line-height: 1.22; margin: 0; color: #000; }
.title { text-align: center; font-size: 22pt; line-height: 1.12; margin: 0 0 8pt; font-weight: normal; }
.auth { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6pt; text-align: center; font-size: 9.2pt; line-height: 1.25; margin-bottom: 10pt; }
.auth .au b { font-weight: normal; font-size: 10.5pt; }
.cols { column-count: 2; column-gap: 6.3mm; text-align: justify; hyphens: auto; }
.abs { font-weight: bold; font-size: 9pt; line-height: 1.2; text-align: justify; margin: 0 0 6pt; }
.abs i { font-weight: bold; }
h2 { font-size: 9.6pt; text-transform: uppercase; text-align: center; font-weight: normal; margin: 10pt 0 4pt; break-after: avoid; letter-spacing: .2pt; }
h3 { font-size: 9.6pt; font-style: italic; font-weight: normal; margin: 6pt 0 2pt; break-after: avoid; }
p { margin: 0 0 4pt; text-indent: 4.5mm; }
p.ni { text-indent: 0; }
figure { margin: 6pt 0; text-align: center; break-inside: avoid; }
figure svg { width: 100%; height: auto; }
figure img { width: 100%; border: 0.4pt solid #888; }
figcaption { font-size: 8pt; margin-top: 3pt; text-align: justify; text-align-last: center; }
.span { column-span: all; margin: 8pt 0; }
.tbl { break-inside: avoid; margin: 6pt 0; }
.tcap { font-size: 8pt; text-align: center; text-transform: uppercase; margin: 0 0 3pt; text-indent: 0; line-height: 1.2; }
table { border-collapse: collapse; width: 100%; font-size: 8pt; line-height: 1.2; }
th, td { border-top: 0.5pt solid #000; border-bottom: 0.5pt solid #000; padding: 1.5pt 3pt; text-align: center; }
th { font-weight: bold; } td:first-child, th:first-child { text-align: left; }
thead tr { border-bottom: 0.6pt solid #000; }
ol.refs { padding-left: 0; margin: 0; list-style: none; font-size: 8pt; line-height: 1.2; counter-reset: r; }
ol.refs li { counter-increment: r; padding-left: 7mm; text-indent: -7mm; margin-bottom: 2.5pt; text-align: left; }
ol.refs li::before { content: '[' counter(r) ']'; display: inline-block; width: 7mm; text-indent: 0; }
code { font-family: 'Courier New', monospace; font-size: 8.4pt; }
"""


def table(num, cap, head, rows):
    th = ''.join(f'<th>{c}</th>' for c in head)
    tr = ''.join('<tr>' + ''.join(f'<td>{c}</td>' for c in r) + '</tr>' for r in rows)
    return (f'<div class="tbl"><p class="tcap">TABLE {num}<br>{cap}</p>'
            f'<table><thead><tr>{th}</tr></thead><tbody>{tr}</tbody></table></div>')


def fig(n, body, cap, span=False):
    return f'<figure class="{"span" if span else ""}">{body}<figcaption>Fig. {n}. {cap}</figcaption></figure>'


BODY = f"""
<h1 class="title">BedFlow: A Real-Time Discharge and Bed Turnover Command Center with What-If Analysis for Hospital Bed Management</h1>
<div class="auth">{AUTHORS}</div>
<div class="cols">
<p class="abs ni"><i>Abstract—</i>Delays between a patient being declared ready for discharge and the next patient occupying the same bed
reduce hospital capacity and lengthen emergency department (ED) boarding. Static reports reviewed after the fact give
bed-management teams little room to act. This paper presents BedFlow, a browser-based command center that models the
discharge-to-admission cycle as a nine-state bed lifecycle, measures bed turnover in four phases, and links every delay to a named
discharge barrier. A seeded, deterministic simulation of a 120-bed hospital supplies synthetic data, so all results are reproducible
and no patient information is used. The system provides live indicators, a drag-and-drop discharge pipeline, a prioritised cleaning
queue, a 24-hour forecast and a what-if model for staffing and process changes. In the baseline run, bed turnover averaged
about 126 minutes; the what-if model projected about 97 minutes when two extra cleaners, 15 percentage points more discharges before
noon and 30 minutes less pickup delay were combined. The simulation core is covered by 31 automated tests, and its events map to HL7 v2 ADT
messages and FHIR resources, indicating how a real feed would connect.</p>
<p class="abs ni"><i>Index Terms—</i>bed management, patient flow, discharge planning, bed turnover, discrete-event simulation, what-if analysis, HL7, FHIR, web application.</p>

<h2>I. Introduction</h2>
<p>Inpatient beds are among the most constrained resources in a hospital. After a clinician decides that a patient can go home,
several steps must still finish before the bed can serve the next patient: medicines are dispensed, the physician signs off, pending
tests are completed, the patient is educated, paperwork or a nursing-facility acceptance is arranged, and a ride is available.
The bed is then cleaned, assigned and refilled. The interval between a patient leaving and the next patient arriving is the
<i>bed turnover time</i>. When it is long, admitted patients wait in the ED (<i>boarding</i>), procedures are postponed and staff
work under pressure.</p>
<p>Operations teams commonly watch occupancy, length of stay and the share of discharges completed before noon, but often through
static reports. We present <b>BedFlow</b>, a web application that shows the cycle as it unfolds, lets the team act on it, and lets
managers test a change before making it. The contributions are: (i) an explicit bed state machine and a four-phase decomposition of
turnover; (ii) a reproducible simulation with realistic long-tailed delays that attaches each delay to a barrier; (iii) action
screens for discharge expediting and for cleaning prioritised by demand; (iv) an explainable forecast and what-if model; and
(v) a mapping from simulated events to HL7 v2 and FHIR so that a real feed could replace the simulator.</p>

<h2>II. Background</h2>
<p>Patient-flow software usually combines admission, discharge and transfer (ADT) events with housekeeping and transport status
[1], [2]. Operational questions of this kind are classically studied with queueing theory and discrete-event simulation [3], [4];
Little’s law, for example, links the number of waiting patients to arrival rate and waiting time. BedFlow follows this tradition
but keeps the analytical model deliberately simple so that its results can be explained to a manager rather than treated as a
black box.</p>

<h2>III. System Design</h2>
<h3>A. Architecture</h3>
<p>BedFlow has no server. A pure TypeScript simulation core produces an immutable state object; a small store [6] holds it; React
[5] pages read from the store and draw charts [7] (Fig. 1). The core has no dependency on the user interface, so it can be tested
alone and later replaced by a real data feed without changing the screens. A timer calls <code>tick(state, minutes)</code>, which
copies the state, advances it minute by minute and returns a new object; only components whose selected data changed re-render.</p>
{fig(1, fig_arch(), 'System architecture: simulation core, store, pages and shell.')}

<h3>B. Bed Lifecycle</h3>
<p>Each bed is in exactly one of nine states: occupied, discharge ordered, awaiting pickup, patient left, needs cleaning, cleaning,
ready, assigned and blocked (Fig. 2). A unit test replays a long run and fails if any bed makes an illegal transition or if a bed or
cleaner is double-booked. Each state has a colour, an icon and a description, and delayed beds also receive stripes and a pulse, so
status is never conveyed by colour alone.</p>
{fig(2, fig_life(), 'Bed state machine.')}

<h3>C. Simulation Model</h3>
<p>The model represents a 120-bed hospital in eight units (ICU 14, Med-Surg A 20, Med-Surg B 20, Cardiology 16, Orthopedics 16,
Pediatrics 12, Maternity 12 and ED Holding 10 beds). Each unit has its own discharge-order rate, median cleaning time and minimum
length of stay. When an order is written, one or more of seven barriers (pharmacy, physician sign-off, transport or pickup, skilled-nursing
acceptance, labs or imaging, patient education, paperwork) start in parallel; the patient is ready when the last one clears. Each
delay is drawn from a log-normal distribution, <i>median × exp(σZ)</i> with <i>Z</i> standard normal, which reproduces the long tail of
real waiting times. Admission requests wait for clean beds, medical-surgical units can overflow into each other, and unmet
requests expire so queues stay bounded. A seeded Mulberry32 generator keeps its state inside the simulation object, so a given seed
always yields the same hospital. A 21-day warm-up (about 1,060 completed bed cycles) provides history before the live run starts.</p>
<p>Environmental services (EVS) tasks are ranked by <i>0.8 × ED wait + 18 × unit demand + 0.6 × minutes dirty</i>, so a dirty bed
that an ED patient is waiting for is cleaned before an equally old bed nobody needs.</p>

<h3>D. Metrics</h3>
<p>Turnover is split into four phases that add up to the total (Fig. 3): waiting for cleaning, cleaning, waiting for assignment and
incoming transit. Other indicators are order-to-departure time, share of discharges before noon, ED boarding, occupancy,
predicted discharges today and EVS utilisation, each compared with a target (Table I). All are pure functions of the state, which
makes them directly testable.</p>
{fig(3, fig_phase(), 'The four phases of bed turnover.')}
{table('I', 'Indicators and targets', ['Indicator', 'Target'], [
    ['Bed turnover', '≤ 120 min'], ['Order to departure', '≤ 150 min'], ['Discharged before noon', '≥ 40 %'],
    ['ED boarding', '≤ 4 patients'], ['Occupancy', '≤ 92 %'], ['EVS utilisation', '≈ 85 %']])}

<h3>E. Forecast and What-If</h3>
<p>The forecast builds an hourly profile of discharges, admissions and projected free beds for the next 24 hours from the census,
the in-flight cases and the lag between order and departure (a log-normal cumulative distribution). The what-if projection takes a
baseline measured from the current state and three levers: extra or fewer cleaners, a shift in the before-noon share, and minutes
removed from transport delay. Each lever acts on a specific phase, and boarding and occupancy follow from the new turnover through a
queueing load at the peak hour. Tests assert monotonicity (more cleaners never raise turnover) and bounded outputs under extreme settings.</p>

<h2>IV. Implementation</h2>
<p>The system is written in TypeScript (strict mode) with React, Vite, Zustand, Recharts, Framer Motion and Tailwind CSS, and
tested with Vitest [8]. It offers five screens: a Command Center with eight KPI cards and a live bed board; a Discharge Pipeline
(drag-and-drop kanban with barrier chips and an expedite action); Turnover Analytics (phase bars per unit, weekday-by-hour heatmap,
barrier Pareto chart, slowest cycles, CSV and PDF export); Forecast and What-If; and an EVS Queue. A rule-based assistant answers
hospital questions from the same metric functions. Further features include a command palette, a guided tour, a wall-display mode,
a dark theme, reduced-motion support and an error boundary. No real data is used, and a “Demo data” badge is always visible.</p>
<p>Each simulated event has a real-world counterpart (Table II), so a production version could replace the simulator with a projector that
folds incoming messages into the same data shapes while the metrics, forecast and interface stay unchanged.</p>
{table('II', 'Simulated events and standards', ['Simulated event', 'HL7 v2', 'FHIR R4'], [
    ['Bed assigned', 'ADT^A01/A02', 'Encounter, Location'], ['Discharge pending', 'ADT^A16', 'Encounter'],
    ['Patient left', 'ADT^A03', 'Encounter.period'], ['Bed clean / dirty', 'ADT^A20', 'Location.operationalStatus'],
    ['Barriers, cleaning', '—', 'Task, ServiceRequest']])}

<h2>V. Results and Discussion</h2>
<p>All numbers come from the default seed and are synthetic; they describe the behaviour of the model, not a real hospital.
Over the 21-day warm-up, the 120 beds completed about 1,060 cycles, with average bed turnover of 125.8 min and order-to-departure
time of 132.6 min. Waiting for assignment was the longest phase (Table III). Turnover differed by unit: the ICU, with longer cleaning
and more waiting for assignment, averaged about 160 min, and Med-Surg B about 116 min. In the barrier Pareto chart, transport or
pickup, physician sign-off and pharmacy caused the most delay minutes, followed by labs and imaging.</p>
{table('III', 'Average turnover phases (baseline)', ['Phase', 'Minutes', 'Share'], [
    ['Waiting for cleaning', '13.3', '11 %'], ['Cleaning', '36.8', '29 %'], ['Waiting for assignment', '49.9', '40 %'],
    ['Incoming transit', '25.7', '20 %'], ['<b>Turnover</b>', '<b>125.8</b>', '100 %']])}
<p>Table IV shows what-if projections from a state four simulated hours into the live day. Two extra cleaners shorten the
waiting-for-cleaning phase, earlier discharges and faster pickup shorten the waiting-for-assignment phase, and the three levers combine:
projected turnover falls below the 120-minute target and boarding disappears. In a separate test, triggering an ED surge raised boarding to 13
patients against a target of four, which shows why a shorter cycle is needed as a buffer.</p>
{table('IV', 'What-if projections', ['Scenario', 'Turnover', 'Boarding'], [
    ['Baseline', '127.6', '3.0'], ['+2 cleaners', '118.0', '2.6'], ['+15 pts before noon', '118.4', '1.6'],
    ['−30 min transport delay', '115.7', '1.4'], ['All three', '96.8', '0.0']])}
<p>The main findings are that (1) procedural modelling is enough to reproduce a realistic long-tailed set of delays; (2) waiting,
rather than the physical cleaning, accounts for most of the turnover time, so process levers matter as much as staffing; and
(3) combining modest changes has a larger effect than any single one. Fig. 4 shows the main screen.</p>
{fig(4, f'<img src="{img("01-command-center.png")}">', 'Command Center: KPI cards, live bed board and alerts (synthetic data).')}
<p>The 31 unit tests (engine, metrics, forecast and assistant) pass, as do type checking, linting and the production build.</p>

<h2>VI. Limitations and Future Work</h2>
<p>The parameters are plausible rather than measured, and the what-if model is intentionally simple and has not been validated
against real ADT history. The assistant is rule-based and answers hospital questions only. Future work includes feeding the system
from HL7 v2 ADT messages or FHIR subscriptions, adding authentication, role-based access and audit logging with minimal patient
identifiers, calibrating the delay distributions on historical data, adding write-back to housekeeping and transport systems after
clinical-safety review, and extending the model to operating-theatre scheduling and staffing.</p>

<h2>VII. Conclusion</h2>
<p>BedFlow turns the vague complaint that beds are slow to turn over into specific, actionable numbers. By modelling the bed
lifecycle explicitly, splitting turnover into four phases and attaching each delay to a barrier, it shows where time is lost, and its
action screens and what-if model connect those measurements to decisions. Because the simulation is seeded and tested, every result
can be reproduced, and the standards mapping shows a realistic path from demonstration to deployment.</p>

<h2>Acknowledgment</h2>
<p>The authors thank {br.GUIDE} for guidance on this work, carried out for the course Healthcare Technology for Engineers at RV College of Engineering, Bengaluru.</p>

<h2>References</h2>
<ol class="refs">{''.join(f'<li>{r}</li>' for r in REFS)}</ol>
</div>
"""

HTML = f'<!doctype html><html><head><meta charset="utf-8"><title>BedFlow – IEEE-style paper</title><style>{CSS}</style></head><body>{BODY}</body></html>'

if __name__ == '__main__':
    f = OUT / '_ieee.html'
    f.write_text(HTML)
    js = r"""
const { chromium } = require('/Users/namratasrinivasa/Desktop/VII-sem/hte/node_modules/playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  await p.goto('file://' + process.argv[2]); await p.waitForTimeout(500);
  await p.pdf({ path: process.argv[3], format: 'A4', printBackground: true, preferCSSPageSize: true,
    displayHeaderFooter: false });
  await b.close();
})();
"""
    (OUT / '_i.cjs').write_text(js)
    pdf = OUT / 'BedFlow_IEEE_Paper.pdf'
    subprocess.run(['node', str(OUT / '_i.cjs'), str(f), str(pdf)], check=True)
    f.unlink(missing_ok=True); (OUT / '_i.cjs').unlink(missing_ok=True)
    print('wrote', pdf)
