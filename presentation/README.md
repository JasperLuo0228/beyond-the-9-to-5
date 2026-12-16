# Beyond the 9-to-5

[Supporting work](supporting_work.md) · [Presentation PDF](presentation.pdf) · [HTML slides](presentation.html) · [Interactive website](https://jasperluo0228.github.io/beyond-the-9-to-5/) · [Chart data](figure_data.csv)

The six figures below follow the slide order. Download the HTML file and open it in a browser to use the interactive heatmap. Slide 7 contains the AI use statement.

We analyzed 109,464 trip records from 3,349 adult New Yorkers in the [2024 NYC DOT Citywide Mobility Survey](https://www.nyc.gov/html/dot/html/about/citywide-mobility-survey.shtml). All times are local to New York. We use the city's trip weights. Off-peak departures fall outside 7:00–9:59 a.m. and 4:00–6:59 p.m. on both weekdays and weekends.

## 1. Where trips start and end at 8 a.m. on weekdays

The [morning map](https://jasperluo0228.github.io/beyond-the-9-to-5/#story-morning) shows weighted departures by survey zone. Curved lines summarize travel between zones. They represent aggregate flows rather than recorded routes. OpenFreeMap supplies the basemap, with data from © OpenMapTiles and © OpenStreetMap contributors.

[![The Story at 08:00 on a weekday, with aggregated flows between survey zones](../docs/images/story-morning.png)](https://jasperluo0228.github.io/beyond-the-9-to-5/#story-morning)

## 2. Weekdays and weekends

The off-peak share rises from 56.7% on weekdays to 68.1% on weekends. Each line sums to 100% within its own day type.

![Two hourly profiles show a smaller morning peak on weekends.](02_weekday_weekend.png)

## 3. Public transit and private vehicles

Across all days, the largest share of public transit trips begins at 5 p.m. Private vehicle trips peak at 2 p.m., with 3 p.m. a close second.

![Transit peaks at 5 p.m. and private vehicles peak at 2 p.m.](03_mode_timing.png)

## 4. Weekday departures by employment status

Each row shows how one group's weekday departures are distributed across 24 hours. The right column sums the 18 off-peak hours. The two starred rows each have fewer than 50 respondents. To compare with the [website heatmap](https://jasperluo0228.github.io/beyond-the-9-to-5/#employment-timing), select **Weekday**.

![Hourly shares for seven employment groups. Full-time workers have morning and evening peaks. Adults neither employed nor looking for work peak at 2 p.m.](04_employment_heatmap.png)

## 5. The gap narrows on weekends

On weekdays, the off-peak share for full-time workers is 14.0 percentage points lower than for adults neither employed nor seeking work. On weekends, it is 1.6 points higher. The comparison describes group-level departure patterns. We did not test statistical significance.

![The off-peak share rises from 51.4% to 68.5% for full-time workers and from 65.4% to 66.9% for the other group.](05_employment_gap.png)

## 6. The weekday gap within each travel mode

Each bar shows the off-peak share for adults neither employed nor seeking work minus the full-time share within the same mode. We subtract before rounding.

![The weekday gap is 18.4 percentage points on transit, 13.6 for walking and 7.6 for private vehicles.](06_gap_by_mode.png)

## Rebuild the slides

The [Python builder](build.py) draws the two line charts, heatmap, slope chart, and bars from [figure_data.csv](figure_data.csv). The [template](slide_template.html) includes the original website map, fonts, labels, text, and interactive controls. It carries the presenter credits for the distributed edition. The classroom copy includes the presenters’ university IDs.

Run these commands from the project root with Python 3.10 or later. To build only the self-contained HTML file, run `python3 presentation/build.py --html-only` without installing any packages. To produce both HTML and PDF, use the commands below.

```sh
python3 -m pip install "playwright>=1.49,<2"
python3 -m playwright install chromium
python3 presentation/build.py
```

The new files go in `presentation/rebuilt/`. The submitted slides remain untouched. The builder checks the released data against a checksum to prevent accidental changes to the charts while the captions remain fixed. If you revise the data, review the captions, scale and callouts before updating that checksum.

## Sources and reproduction

The [analysis notebook](../notebooks/03_final_analysis.ipynb) produces the [summary table](../outputs/tables/final_results.csv). The [chart data](figure_data.csv) include the hourly and off-peak shares used on slides 2–6. A blank hour means the row gives the entire off-peak share. Respondent counts apply to the group used as the denominator. They can overlap across day types.

Run the following from the repository root with Python 3.9 or later.

```sh
python3 -m pip install PyMuPDF
python3 presentation/export_figures.py
```

The [export script](export_figures.py) reads the seven-slide PDF to reproduce all six PNG panels. The PDF cover crop goes to `rebuilt/01_weekday_map.png`. This page uses the full-resolution website screenshot shared with the project README. It extracts the figures' numeric series from the summary table, checks the hourly totals and verifies all 168 heatmap cells against the HTML. The script leaves both slide files unchanged.
