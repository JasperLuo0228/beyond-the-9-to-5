"""Export the six figures and reproduce the plotted data for the seven-slide deck.

Run with Python 3.9+ and PyMuPDF installed. No network access is required.
The HTML and PDF are inputs and are never overwritten.
"""
import argparse
import csv
import re
from pathlib import Path

import fitz  # PyMuPDF

HERE = Path(__file__).resolve().parent
# The course upload keeps the figures beside the slides. Also support a figures subfolder.
DECK = next((d for d in (HERE, HERE.parent)
             if (d / "presentation.html").is_file() and (d / "presentation.pdf").is_file()), None)
if DECK is None:
    raise FileNotFoundError("Place presentation.html and presentation.pdf together next to this script or one directory above it.")
DEFAULT_TABLE = DECK.parent / "outputs" / "tables" / "final_results.csv"
GROUPS = (
    "Full-time", "Part-time", "Self-employed", "Not employed, not seeking",
    "Unemployed, seeking", "Employed, currently on leave", "Unpaid volunteer or intern",
)
MODES = ("Public transit", "Walking", "Private vehicle")
RUSH = {7, 8, 9, 16, 17, 18}
NAMES = (
    "01_weekday_map.png", "02_weekday_weekend.png", "03_mode_timing.png",
    "04_employment_heatmap.png", "05_employment_gap.png", "06_gap_by_mode.png",
)
# The first region includes the map attribution. Other regions retain the
# measure, chart, legend and interpretation without the slide navigation.
CLIPS = (
    (534.75, 29, 1080, 606), (32, 139, 1048, 561), (32, 139, 1048, 561),
    (32, 132, 1048, 559), (32, 136, 1048, 562), (32, 129, 1048, 556),
)


def export_panels():
    with fitz.open(DECK / "presentation.pdf") as pdf:
        if len(pdf) != 7 or "Employment status" not in pdf[3].get_text():
            raise ValueError("Expected the seven-slide deck with a heatmap on slide 4.")
        for page, clip, name in zip(pdf, CLIPS, NAMES):
            destination = HERE / "rebuilt" if page.number == 0 else HERE
            destination.mkdir(exist_ok=True)
            page.get_pixmap(matrix=fitz.Matrix(2.5, 2.5), clip=fitz.Rect(clip),
                            alpha=False).save(destination / name)


def read_table(path):
    results = {}
    with path.open(encoding="utf-8-sig", newline="") as src:
        for row in csv.DictReader(src):
            if row["scenario"] != "published_official":
                continue
            if row["metric"] == "hour_given_group" and not row["window"]:
                hour, field = int(float(row["hour_et"])), "share_pct"
            elif row["metric"] == "period_summary" and row["window"] == "standard":
                hour, field = None, "off_peak_pct"
            else:
                continue
            key = row["day_type"], row["mode_group"], row["employment_group"], hour
            if key in results:
                raise ValueError(f"Duplicate summary for {key}")
            results[key] = float(row[field]), int(float(row["denominator_respondents"]))
    return results


def export_values(path):
    values = read_table(path)
    data = []

    def add(slide, day, mode, group, hour=None):
        pct, n = values[day, mode, group, hour]
        metric = "off_peak" if hour is None else "hourly"
        data.append([slide, metric, day, mode, group, hour, f"{pct:.9f}", n])
        return pct

    def profile(slide, day, mode, group):
        shares = [add(slide, day, mode, group, h) for h in range(24)]
        if abs(sum(shares) - 100) > 1e-6:
            raise ValueError(f"Hourly total for {day}, {mode}, {group}")
        if slide in (2, 4):
            off_peak = add(slide, day, mode, group)
            if abs(sum(p for h, p in enumerate(shares) if h not in RUSH) - off_peak) > 1e-6:
                raise ValueError(f"Off-peak total for {day}, {group}")
        return shares

    for day in ("Weekday", "Weekend"):
        profile(2, day, "All", "All")
    for mode in ("Public transit", "Private vehicle"):
        profile(3, "All", mode, "All")
    heat = [profile(4, "Weekday", "All", group) for group in GROUPS]
    markup = (DECK / "presentation.html").read_text(encoding="utf-8")
    cells = re.findall(r'data-r="(\d+)" data-h="(\d+)" data-pct="([\d.]+)"', markup)
    if len(cells) != 168 or len({(r, h) for r, h, _ in cells}) != 168:
        raise ValueError("Expected 168 distinct employment-by-hour cells.")
    for row, hour, shown in cells:
        if abs(heat[int(row)][int(hour)] - float(shown)) > 1e-6:
            raise ValueError(f"Heatmap mismatch at row {row}, hour {hour}")

    for day in ("Weekday", "Weekend"):
        for group in (GROUPS[0], GROUPS[3]):
            add(5, day, "All", group)
    for mode in MODES:
        for group in (GROUPS[0], GROUPS[3]):
            add(6, "Weekday", mode, group)
    with (HERE / "figure_data.csv").open("w", encoding="utf-8", newline="") as dst:
        writer = csv.writer(dst, lineterminator="\n")
        writer.writerow(["slide", "measure", "day_type", "mode", "employment",
                         "hour_et", "weighted_share_pct", "group_respondents"])
        writer.writerows(data)
    print(f"Exported {len(data)} summary values. Checked all {len(cells)} heatmap cells.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--table", type=Path, default=DEFAULT_TABLE,
                        help="Path to the project's final_results.csv")
    args = parser.parse_args()
    export_values(args.table)
    export_panels()
    print(f"Wrote {len(NAMES)} PNGs including the cover in rebuilt/")
