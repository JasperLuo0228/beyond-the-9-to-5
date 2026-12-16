# Supporting Work

**Beyond the 9-to-5** · STAT GR5702  
Jasper Luo, Yuhan Chi, and Yihan Wang

[Project repository](https://github.com/JasperLuo0228/beyond-the-9-to-5) · [Public project website](https://jasperluo0228.github.io/beyond-the-9-to-5/) · [Slides and six figures](https://github.com/JasperLuo0228/beyond-the-9-to-5/tree/main/presentation)

## Data sources

We used the New York City Department of Transportation’s 2024 Citywide Mobility Survey. Our analysis covers 109,464 trip records from 3,349 adult residents surveyed between May 6 and June 22, 2024.

[Trip data](https://data.cityofnewyork.us/d/wgnh-qwsg) · [Person data](https://data.cityofnewyork.us/d/i2im-iqtt) · [Household data](https://data.cityofnewyork.us/d/5mb3-padx) · [Day data](https://data.cityofnewyork.us/d/naav-ygga) · [Survey zones](https://data.cityofnewyork.us/d/sx7h-iavd)

## Code and reproducibility

1. **Prepare the data.** Follow the [project setup instructions](https://github.com/JasperLuo0228/beyond-the-9-to-5#readme) and restore the six survey CSV files listed in the [source manifest](https://github.com/JasperLuo0228/beyond-the-9-to-5/blob/main/outputs/tables/journey_weight_validation/snapshot_manifest.csv) under `data/raw/`. Run [02_preprocessing.ipynb](https://github.com/JasperLuo0228/beyond-the-9-to-5/blob/main/notebooks/02_preprocessing.ipynb) to check survey identifiers and diary completion and convert departure times to New York time.
2. **Calculate the estimates.** Run [03_final_analysis.ipynb](https://github.com/JasperLuo0228/beyond-the-9-to-5/blob/main/notebooks/03_final_analysis.ipynb) to produce [final_results.csv](https://github.com/JasperLuo0228/beyond-the-9-to-5/blob/main/outputs/tables/final_results.csv). We applied official citywide trip weights and compared alternative rush windows and linked journey starts.
3. **Rebuild the slides.** [build.py](https://github.com/JasperLuo0228/beyond-the-9-to-5/blob/main/presentation/build.py) draws the charts on slides 2–6 from [figure_data.csv](https://github.com/JasperLuo0228/beyond-the-9-to-5/blob/main/presentation/figure_data.csv). The [template](https://github.com/JasperLuo0228/beyond-the-9-to-5/blob/main/presentation/slide_template.html) contains the website map on the cover, the text, and the layout. Run `python3 presentation/build.py --html-only` from the project root, or follow the [PDF instructions](https://github.com/JasperLuo0228/beyond-the-9-to-5/blob/main/presentation/README.md#rebuild-the-slides).
4. **Check the figures.** [export_figures.py](https://github.com/JasperLuo0228/beyond-the-9-to-5/blob/main/presentation/export_figures.py) extracts the plotted values from the analysis table, checks all 168 weekday heatmap cells against the HTML, and exports the six figure panels from the PDF.

## Interpreting the results

We defined rush hours as 7 to 10 a.m. and 4 to 7 p.m. on both weekdays and weekends, excluding the end of each window. Each heatmap row shows how one employment group’s weighted weekday departures are distributed across 24 hours.

Full-time workers’ off-peak share was 14.0 percentage points lower on weekdays than that of adults neither employed nor seeking work. On weekends it was 1.6 points higher. We did not test the statistical significance of the weekend difference. See [Behind the Data](https://jasperluo0228.github.io/beyond-the-9-to-5/#behind) for details.
