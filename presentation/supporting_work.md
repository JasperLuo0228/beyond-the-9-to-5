# Beyond the 9-to-5

**STAT GR5702 · Supporting work**  
Jasper Luo, Yuhan Chi, and Yihan Wang

[Project repository](https://github.com/JasperLuo0228/beyond-the-9-to-5) · [Interactive website](https://jasperluo0228.github.io/beyond-the-9-to-5/) · [Slides (PDF)](presentation.pdf) · [Slides (HTML)](presentation.html) · [All six figures](README.md)

## Data sources

We used the [2024 Citywide Mobility Survey](https://www.nyc.gov/html/dot/html/about/citywide-mobility-survey.shtml) from the New York City Department of Transportation. The survey ran from May 6 to June 22, 2024. The following NYC Open Data files support the analysis and the map.

[Trip](https://data.cityofnewyork.us/d/wgnh-qwsg) · [Person](https://data.cityofnewyork.us/d/i2im-iqtt) · [Household](https://data.cityofnewyork.us/d/5mb3-padx) · [Day](https://data.cityofnewyork.us/d/naav-ygga) · [Survey zones](https://data.cityofnewyork.us/d/sx7h-iavd)

## Analysis

We matched trip records to the people and diary days in the survey, checked household coverage, and kept complete diary days with valid departure times and positive citywide trip weights. Our main sample includes 109,464 trip records from 3,349 adult New Yorkers. A respondent can contribute several departures.

We classified departures by local time in New York. We used the same rush windows on weekdays and weekends, from 7 to 10 a.m. and 4 to 7 p.m., excluding the end of each window. Within each group, we divided the sum of weights outside those windows by the total weight of departures in the group.

## Code and reproducibility

1. Install the [Python dependencies](../requirements.txt) and restore the six Trip, Person, Household, and Day CSV files listed in the [snapshot manifest](../outputs/tables/journey_weight_validation/snapshot_manifest.csv) under `data/raw/`. See the [Trip and Person queries](../docs/data_audit.md#reproduction-and-validation) and [Household and Day queries](../docs/journey_weight_validation.md#7-original-notebook-and-reproducible-snapshots).
2. Run [02_preprocessing.ipynb](../notebooks/02_preprocessing.ipynb) and then [03_final_analysis.ipynb](../notebooks/03_final_analysis.ipynb). The first creates the processed tables. The second computes the [summary estimates](../outputs/tables/final_results.csv) and compares alternative rush windows, weights, and definitions of a trip.
3. To verify the slides without the raw survey files, install PyMuPDF and run `python3 presentation/export_figures.py` from the project root. The [export script](export_figures.py) extracts six PNGs from the PDF, reads the [plotted values](figure_data.csv) from the analysis summaries, and checks the 168 weekday heatmap cells against the HTML.

## How the figures use the data

| Slide | Figure | What the figure measures |
| --- | --- | --- |
| 1 | [Survey zone map](01_weekday_map.png) | Weekday flows at 8 a.m. from the [interactive map](https://jasperluo0228.github.io/beyond-the-9-to-5/#story). |
| 2 | [Weekdays and weekends](02_weekday_weekend.png) | Hourly share of departures within each day type. |
| 3 | [Transit and private vehicles](03_mode_timing.png) | Hourly share within each mode, pooling all days. |
| 4 | [Employment heatmap](04_employment_heatmap.png) | Each row distributes one group's weighted weekday departures across 24 hours. |
| 5 | [Weekday and weekend gap](05_employment_gap.png) | Off-peak shares for full-time workers and adults neither employed nor seeking work. |
| 6 | [Gap by mode](06_gap_by_mode.png) | Weekday differences between those groups within each travel mode. |

The absolute gap fell from 14.0 percentage points on weekdays to 1.6 on weekends. These are descriptive survey estimates. We did not test the statistical significance of the small weekend difference. See [Behind the Data](https://jasperluo0228.github.io/beyond-the-9-to-5/#behind) for additional context.
