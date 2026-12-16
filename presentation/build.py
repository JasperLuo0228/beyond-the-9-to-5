"""Build the seven-slide Beyond the 9-to-5 deck from published survey summaries.

The template contains the authors, narrative, typography, cover map, and
navigation. The charts on slides 2–7 are drawn here. Generated files go
into rebuilt/ so the checked-in slides remain untouched.
"""
from html import escape
from pathlib import Path
import argparse
import csv
import hashlib
import json
import math

HERE = Path(__file__).resolve().parent
wd, we = "Weekday", "Weekend"
modes = ["Public transit", "Walking", "Private vehicle"]
groups = ["Full-time", "Part-time", "Self-employed", "Not employed, not seeking",
          "Unemployed, seeking", "Employed, currently on leave", "Unpaid volunteer or intern"]
A, B = groups[0], groups[3]
rush = {7, 8, 9, 16, 17, 18}
data = {}


def load_data():
    # The text and callouts describe this release. Stop if a new export
    # would place different data under the original captions.
    csv_text = (HERE / "figure_data.csv").read_text(encoding="utf-8-sig")
    if hashlib.sha256(csv_text.encode()).hexdigest() != "3f52826f2c75f6bc9ae17605f65706de178ec5dcc7e3cd7ff10cdbfbd3f3cf2a":
        raise ValueError("The chart data changed. Check the release, captions and data before rebuilding.")
    data.clear()
    for row in csv.DictReader(csv_text.splitlines()):
        hour = int(row["hour_et"]) if row["hour_et"] else None
        key = row["day_type"], row["mode"], row["employment"], hour
        record = float(row["weighted_share_pct"]), int(row["group_respondents"])
        if key in data and data[key] != record:
            raise ValueError(f"Inconsistent estimates for {key}")
        data[key] = record


def item(day, mode="All", group="All"):
    return data[day, mode, group, None][0]


def hourly(day, mode="All", group="All"):
    values = [data[day, mode, group, h][0] for h in range(24)]
    if not math.isclose(sum(values), 100, abs_tol=1e-6):
        raise ValueError("Invalid hourly total")
    if day == wd or day == we:
        off = sum(v for h, v in enumerate(values) if h not in rush)
        if abs(off - item(day, mode, group)) > 1e-6:
            raise ValueError("Off-peak share does not match the hourly distribution")
    return values


def gap(day, mode):
    return item(day, mode, B) - item(day, mode, A)


# SVG primitives, hourly profiles, the weekday/weekend slope chart and mode bars.
blue = '#135a85'
orange = '#aa451d'
ink = '#112639'
linegrey = '#c9d4db'
muted = '#455c6a'
paper = '#fcfcfb'
shade = '#e5ecf1'

def pct(z):
    return f'{z:.1f}%'

def point(x, y, c, r=8, stroke=paper, sw=2.5):
    return f'<circle cx="{x:.2f}" cy="{y:.2f}" r="{r}" fill="{c}" stroke="{stroke}" stroke-width="{sw}"/>'

def rule(x, y, x1, y1, c=linegrey, w=1.3, dash=''):
    return f'<line x1="{x:.2f}" y1="{y:.2f}" x2="{x1:.2f}" y2="{y1:.2f}" stroke="{c}" stroke-width="{w}" ' + (f'stroke-dasharray="{dash}"' if dash else '') + '/>'

def label(x, y, s, c=ink, sz=23, a='start', bold=False, halo='', extra=''):
    return f'<text x="{x:.2f}" y="{y:.2f}" font-size="{sz}" text-anchor="{a}" font-weight="{(700 if bold else 400)}" fill="{c}" ' + (f'style="paint-order:stroke;stroke:{halo};stroke-width:6px;stroke-linejoin:round" ' if halo else '') + extra + '>' + escape(s) + '</text>'

def svg(w, h, title, contents, cls=''):
    return f'<svg xmlns="http://www.w3.org/2000/svg" class="{cls}" viewBox="0 0 {w} {h}" role="img" aria-label="{escape(title)}"><title>{escape(title)}</title>{contents}</svg>'

def houraxis():
    return [(0, 'Midnight'), (4, '4 a.m.'), (8, '8 a.m.'), (12, 'Noon'), (16, '4 p.m.'), (20, '8 p.m.'), (23, '11 p.m.')]

def profiles(isday):
    a, b = [hourly(wd), hourly(we)] if isday else [hourly('All', 'Public transit'), hourly('All', 'Private vehicle')]
    x0 = 82
    x1 = 1267
    top = 28
    bot = 412
    step = (x1 - x0) / 24
    X = lambda z: x0 + (z + 0.5) * step
    Y = lambda v: bot - (bot - top) * v / 11
    q = ''
    for t in [7, 16]:
        q += f'<rect x="{x0 + step * t:.2f}" y="{top}" width="{step * 3:.2f}" height="{bot - top}" fill="{shade}"/>'
    for t in range(0, 11, 2):
        q += rule(x0, Y(t), x1, Y(t), '#8aa0ad' if not t else linegrey, 1.35)
        q += label(x0 - 14, Y(t) + 8, f'{t}%', muted, 22, 'end')
    for hour, t in houraxis():
        q += label(X(hour), bot + 38, t, muted, 22, 'middle')
    for arr, c in [(a, blue), (b, orange)]:
        pts = ' '.join((f'{X(j):.2f},{Y(v):.2f}' for j, v in enumerate(arr)))
        dash = 'stroke-dasharray="14 10"' if c == orange else ''
        q += f'<polyline fill="none" stroke="{c}" stroke-linejoin="round" stroke-linecap="round" stroke-width="5" {dash} points="{pts}"/>'
    if isday:
        for series, c in ((a, blue), (b, orange)):
            x, y = (X(8), Y(series[8]))
            q += point(x, y, c, 9, shade)
            q += label(x if c == blue else x + 12, y - 19 if c == blue else y + 34, pct(series[8]), c, 28, 'middle' if c == blue else 'start', True, shade)
        desc = 'At 8 a.m., the share of daily departures is 7.7% on weekdays and 3.6% on weekends. Midday travel is more prominent on weekends.'
    else:
        for series, c in ((a, blue), (b, orange)):
            t = series.index(max(series))
            x, y = (X(t), Y(series[t]))
            q += point(x, y, c, 9, shade if t == 17 else paper)
            if t == 17:
                q += rule(x + 9, y - 6, x + 55, y - 29, c, 2) + label(x + 61, y - 23, f'5 p.m.  ({pct(series[t])})', c, 26, 'start', True, paper)
            else:
                q += rule(x - 3, y - 11, x - 25, y - 49, c, 2) + label(x - 32, y - 44, f'2 p.m.  ({pct(series[t])})', c, 26, 'end', True, paper)
        desc = 'Across all days, private vehicles peak at 2 p.m. (8.0%) and transit at 5 p.m. (9.6%).'
    return svg(1304, 467, desc, q, 'hourly')

def slope():
    x0 = 462
    x1 = 1026
    top = 81
    bottom = 433
    Y = lambda p: bottom - (p - 45) * (bottom - top) / 30
    q = ''
    for val in range(45, 76, 5):
        q += rule(x0, Y(val), x1, Y(val))
        q += label(1278, Y(val) + 8, f'{val}%', muted, 21, 'end')
        q += rule(x1, Y(val), 1205, Y(val), '#d5dde2', 1.1, '3 6')
    for pos, n in [(x0, 'Weekdays'), (x1, 'Weekends')]:
        q += rule(pos, top, pos, bottom, '#8ca1ae', 1.7)
        q += label(pos, 44, n, ink, 26, 'middle', True)
    for group, c in [(B, orange), (A, blue)]:
        v = item(wd, 'All', group)
        w = item(we, 'All', group)
        y0, y1 = (Y(v), Y(w))
        q += rule(x0, y0, x1, y1, c, 5, '15 10' if group == B else '')
        q += point(x0, y0, c, 9) + point(x1, y1, c, 9)
        if group == B:
            q += label(6, y0 - 5, 'Not employed and', c, 25, 'start', True)
            q += label(6, y0 + 26, 'not seeking work', c, 25, 'start', True)
        else:
            q += label(6, y0 + 10, 'Full-time workers', c, 25, 'start', True)
        q += label(x0 - 24, y0 + 11, pct(v), c, 33, 'end', True)
        off = 21 if group == B else -23
        q += rule(x1 + 11, y1, x1 + 35, y1 + off, c, 1.8)
        q += label(x1 + 42, y1 + off + 11, pct(w), c, 33, 'start', True, paper)
        q += label((x0 + x1) / 2 - 20, (y0 + y1) / 2 + (-21 if group == B else 52), f'+{w - v:.1f} points', c, 23, 'middle', True, paper)
    return svg(1304, 465, 'Off-peak shares by day type. Full-time workers rise from 51.4% to 68.5%. Adults not employed and not seeking work move from 65.4% to 66.9%.', q, 'slope')

def table_bars():
    x0 = 756
    x1 = 1234
    scale = (x1 - x0) / 20
    q = label(3, 61, 'Mode', ink, 24, 'start', True) + label(321, 32, 'Full-time', blue, 23, 'middle', True) + label(321, 61, 'workers', blue, 23, 'middle', True)
    q += label(552, 32, 'Not employed and', orange, 23, 'middle', True) + label(552, 61, 'not seeking work', orange, 23, 'middle', True)
    q += label(x0, 61, 'Difference in percentage points', ink, 24, 'start', True)
    for v in [0, 5, 10, 15, 20]:
        x = x0 + v * scale
        q += rule(x, 88, x, 337, muted if v == 0 else linegrey, 1.25)
        q += label(x, 372, str(v), muted, 22, 'middle')
    q += rule(0, 86, 1292, 86, '#91a4ae', 1.6)
    for i, m in enumerate(modes):
        y = 129 + i * 83
        q += label(3, y + 9, m, ink, 25, 'start', True)
        q += label(321, y + 10, pct(item(wd, m, A)), blue, 28, 'middle', True)
        q += label(552, y + 10, pct(item(wd, m, B)), orange, 28, 'middle', True)
        g = gap(wd, m)
        q += f'<rect x="{x0}" y="{y - 17}" width="{g * scale:.2f}" height="34" fill="#335b73"/>'
        q += label(x0 + scale * g + 13, y + 9, f'{g:.1f}', ink, 25, 'start', True, paper)
        q += rule(0, y + 41, 1292, y + 41, '#d7dfe2')
    return svg(1304, 394, 'Weighted share of weekday departures outside rush hours. Public transit 46.1% and 64.5%, walking 52.2% and 65.8%, private vehicle 58.1% and 65.7%. Gaps are 18.4, 13.6 and 7.6 percentage points.', q, 'barstable')


def heat_color(value):
    # Piecewise linear interpolation on the shared 0–11% scale.
    palette = ["eff4f7", "d4e5ef", "a4cbe1", "6ba5c9", "3379a5", "07436d"]
    position = min(1, max(0, value / 11)) * (len(palette) - 1)
    left = min(len(palette) - 2, int(position))
    mix = position - left
    start, end = (bytes.fromhex(c) for c in palette[left:left + 2])
    return "#" + bytes(round(a * (1 - mix) + b * mix) for a, b in zip(start, end)).hex()


def heat_rows():
    labels = {"Full-time": "Full-time workers", "Employed, currently on leave": "Employed, on leave",
              "Unemployed, seeking": "Unemployed, seeking work"}
    rows = ["<tbody>"]
    for r, group in enumerate(groups):
        name = labels.get(group, group)
        count = data[wd, "All", group, None][1]
        star = " *" if count < 50 else ""
        style = {0: "fullrow", 3: "outrow"}.get(r, "")
        rows.append(f'<tr class="{style}"><th scope="row">{escape(name)}{star}</th>')
        for h, share in enumerate(hourly(wd, "All", group)):
            tab = 0 if (r, h) == (0, 17) else -1
            alt = f"{name} · {h:02}:00–{h:02}:59 ET · {share:.1f}% of weekday departures in this group"
            rows.append(f'<td><button class="hmcell" data-r="{r}" data-h="{h}" data-pct="{share:.9f}" '
                        f'aria-label="{escape(alt)}" tabindex="{tab}" '
                        f'style="background-color:{heat_color(share)}"></button></td>')
        rows.append(f'<td class="off">{item(wd, "All", group):.1f}%</td></tr>')
    return "".join(rows) + "</tbody>"


def sensitivity_rows():
    source = HERE.parent / "web/public/data/mobility.json"
    scenarios = json.loads(source.read_text(encoding="utf-8"))["sensitivity"]["scenarios"]
    if len(scenarios) != 6 or not all(0 < row["gaps"][0] <= 15 for row in scenarios):
        raise ValueError("Review the weekend comparison and chart scale on slide 7")
    rows = []
    for row in scenarios:
        gap = row["gaps"][0]
        label = escape(row["label"].replace(" \u00b7 ", ", "))
        rows.append(f'<li><span>{label}</span><i style="width:{gap / 15:.4%}"></i><b>+{gap:.1f}</b></li>')
    return "\n".join(rows)


def build_html():
    load_data()
    html = (HERE / "slide_template.html").read_text(encoding="utf-8")
    charts = {"DAY_LINES": profiles(True), "MODE_LINES": profiles(False), "HEAT_ROWS": heat_rows(),
              "EMPLOYMENT_SLOPE": slope(), "MODE_GAPS": table_bars(),
              "CHECKS": sensitivity_rows()}
    for name, chart in charts.items():
        token = "{{" + name + "}}"
        if html.count(token) != 1:
            raise ValueError(f"Check the template slot for {name}")
        html = html.replace(token, chart)
    return html


def print_pdf(source, browser_path):
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=browser_path)
        page = browser.new_page(viewport={"width": 1440, "height": 810}, offline=True)
        page.goto(source.as_uri())
        page.emulate_media(media="print")
        page.evaluate("document.fonts.ready")
        if page.locator("section").count() != 7 or page.locator("button.hmcell").count() != 168:
            raise ValueError("Unexpected number of slides or heatmap cells")
        if not page.evaluate("Array.from(document.images).every(im => im.naturalWidth > 0)"):
            raise ValueError("The cover map could not be loaded")
        page.evaluate("document.title = 'Beyond the 9-to-5'")
        page.pdf(path=source.with_suffix(".pdf"), prefer_css_page_size=True,
                 print_background=True, tagged=True, outline=True)
        browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--html-only", action="store_true", help="Skip PDF rendering")
    parser.add_argument("--chromium", help="Path to a local Chromium executable")
    args = parser.parse_args()
    target = HERE / "rebuilt" / "presentation.html"
    target.parent.mkdir(exist_ok=True)
    target.write_text(build_html(), encoding="utf-8")
    print("Wrote", target)
    if not args.html_only:
        print_pdf(target, args.chromium)
        print("Wrote", target.with_suffix(".pdf"))
