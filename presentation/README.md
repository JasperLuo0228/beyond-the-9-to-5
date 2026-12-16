# Beyond the 9-to-5 — Presentation

[View the PDF](presentation.pdf) · [Interactive HTML slides](presentation.html) · [Explore the live site](https://jasperluo0228.github.io/beyond-the-9-to-5/)

Seven slides compare departure times across weekdays, weekends, travel modes and employment groups. Use GitHub’s **Download raw file** button to save the HTML file and open it locally to interact with the heatmap on slide 4. Slide 7 summarizes the weekday comparison and explains how we used AI. It links to the [sensitivity checks](https://jasperluo0228.github.io/beyond-the-9-to-5/#robustness).

[Supporting work](supporting_work.md) · [Chart data](figure_data.csv) · [Research findings](../docs/findings.md)

## Rebuild the slides

Run these commands from the project root with Python 3.10 or later. The [builder](build.py) checks the chart data against the study checksum and fills the [slide template](slide_template.html). For HTML alone, run `python presentation/build.py --html-only` with the standard library.

```sh
python -m pip install "playwright>=1.49,<2" PyMuPDF
python -m playwright install chromium
python presentation/build.py
python presentation/export_figures.py
```

The [exporter](export_figures.py) extracts six PNG panels from the submitted PDF, checks all 168 heatmap cells against the [analysis table](../outputs/tables/final_results.csv) and regenerates the chart CSV. All generated files go into `presentation/rebuilt/`.

In the CSV, blank hours denote off-peak totals. Respondent counts describe each group and can overlap across day types.
