# Beyond the 9-to-5: NYC Travel Pattern Explorer

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
![Python](https://img.shields.io/badge/Python-3776AB?logo=python&logoColor=white)
![React](https://img.shields.io/badge/React-20232A?logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?logo=vite&logoColor=white)
![D3.js](https://img.shields.io/badge/D3.js-F9A03C?logo=d3.js&logoColor=white)
![MapLibre GL JS](https://img.shields.io/badge/MapLibre_GL_JS-396CB2?logoColor=white)
[![GitHub Pages deployment](https://github.com/JasperLuo0228/beyond-the-9-to-5/actions/workflows/pages.yml/badge.svg?branch=main)](https://github.com/JasperLuo0228/beyond-the-9-to-5/actions/workflows/pages.yml?query=branch%3Amain)

**Does everyone in New York City experience the same rush hour?**

Beyond the 9-to-5 is an interactive look at when adult New Yorkers travel and how departure patterns differ by day, transportation mode, and employment group. It uses travel diaries from NYC DOT’s 2024 Citywide Mobility Survey.

**[Live Demo](https://jasperluo0228.github.io/beyond-the-9-to-5/)** · [Presentation](presentation/README.md)

![The Morning Rush chapter at 08:00 Eastern Time, with weighted survey-zone flows, the Mobility Clock, and weekday and weekend departure curves](docs/images/story-morning.png)

*The Story at 08:00 Eastern Time. The moving marks represent aggregated departures between survey zones.*

## What’s on the site

- **The Story** follows a day in New York from midnight to nighttime, with a weekend comparison. The full-screen map, Mobility Clock, and hourly chart share a timeline. Select an hour, mode, zone, or connection to inspect the data.
- **Explore** brings together two interactive charts. The hourly heatmap compares when employment groups or transportation modes depart. The 100% stacked chart shows which modes account for departures within each hour. Both charts share the hour, day type, and analytical unit.
- **Behind the Data** explains the survey scope, units, weighting, and geographic limits. It also includes an interactive sensitivity comparison, dataset links, and reproducibility instructions.

## Key findings

The following results use official citywide Trip weights applied to published records. Times are Eastern.

- **More travel falls outside rush hours on weekends.** The off-peak share is 68.1% on weekends and 56.7% on weekdays, a difference of 11.4 percentage points.
- **Transportation modes peak at different hours.** The weighted departure profile peaks at 17:00 for public transit and 14:00 for private vehicles across surveyed days.
- **The employment gap narrows on weekends.** Full-time workers’ off-peak share was 14.0 percentage points lower than that of adults neither employed nor seeking work on weekdays and 1.6 points higher on weekends. We did not test statistical significance.

[Detailed findings and sensitivity checks](docs/findings.md) · [Consolidated results table](outputs/tables/final_results.csv)

## Data and methods

NYC DOT collected the survey from **May 6 to June 22, 2024**. The analysis describes departures by surveyed adult NYC residents in the sampling frame, including journeys or records with an endpoint outside NYC. It is a descriptive study of the survey period. The estimates do not cover visitors, year-round travel, or all traffic within the city.

| NYC Open Data source | What it provides |
| --- | --- |
| [Citywide Mobility Survey — Trip 2024](https://data.cityofnewyork.us/d/wgnh-qwsg) | Departure times, modes, trip structure, endpoint zones, and Trip weights |
| [Citywide Mobility Survey — Person 2024](https://data.cityofnewyork.us/d/i2im-iqtt) | Respondent characteristics, including employment |
| [Citywide Mobility Survey — Day 2024](https://data.cityofnewyork.us/d/naav-ygga) | Diary-day records and weights used in the validation |
| [Citywide Mobility Survey — Household 2024](https://data.cityofnewyork.us/d/5mb3-padx) | Household metadata used in the diary and weighting audit |
| [Citywide Mobility Survey Zone Boundaries](https://data.cityofnewyork.us/d/sx7h-iavd) | Public polygons for the survey map |

[NYC DOT survey user guide](https://www.nyc.gov/html/dot/downloads/pdf/2024-cms-user-guide.pdf) · [NYC DOT survey results](https://www.nyc.gov/html/dot/downloads/pdf/2024-cms-report.pdf)

### What counts as a departure?

| Analytical unit | Observed sample | How the site uses it |
| --- | --- | --- |
| Published Trip records | 109,464 records from 3,349 respondents | Official citywide Trip weights describe departure activity at the published-record level. A row can be a transportation leg or a synthetic access or egress record. |
| Linked journey starts | 75,210 starts from 3,360 respondents | One unweighted start per eligible linked journey. NYC DOT supplies no official linked-journey weight. |

Published records require a valid departure, a complete assigned diary day, and a positive citywide Trip weight. Linked journeys use the first valid departure in verified component order and require a complete starting diary day. A synthetic access leg can inherit the next transit component’s departure time.

Morning rush is **07:00–09:59 ET** and evening rush is **16:00–18:59 ET**. Off-peak covers all other hours. The heatmap divides each hour’s departures by all daily departures in its row. Mode composition divides each mode’s departures by all departures in that hour, including Unknown. These shares describe travel activity.

[Eligibility, weights, linked journeys, and mode definitions](docs/journey_weight_validation.md)

### Map resolution and privacy

The map uses **12 released survey zones**, including JFK and LaGuardia. Flow bundles and particles are schematic representations of aggregated, weighted origin–destination activity. The public release supplies zone codes for endpoints and withholds GPS traces. Outside-NYC and withheld activity remain in the denominator for flow shares.

Hourly connections require at least five distinct respondents. Released zone summaries require at least 30, with additional suppression for sparse mode cells. The website ships aggregate data and public boundary geometry. Individual records and respondent identifiers stay out of the website. [Geographic methodology](docs/journey_weight_validation.md#phase-41-geographic-visualization)

## Run locally

The pnpm 11 setup uses **Node.js 22.13+**, **pnpm 11**, and **Python 3.10+** available as `python`. Run these commands from the repository root:

```sh
pnpm --dir web install --frozen-lockfile
pnpm --dir web run dev
```

Open the local URL printed by Vite. The checked-in aggregates are sufficient to run the site. The interactive basemap needs WebGL2 and HTTPS access to OpenFreeMap.

### Build and test

```sh
pnpm --dir web run build
pnpm --dir web test
pnpm --dir web run preview
```

The build is in `web/dist/`. The tests start their own local servers. See the [development guide](docs/development.md) for browser setup, hosting, snapshot verification and optional audits.

## Reproduce the analysis

Download and verify the study inputs, then run [preprocessing](notebooks/02_preprocessing.ipynb) and [analysis](notebooks/03_final_analysis.ipynb) in order. The [downloader](scripts/download_data.py) preserves existing files and stops if the survey data differ from the [study snapshot](outputs/tables/journey_weight_validation/snapshot_manifest.csv).

```sh
python -m pip install -r requirements.txt
python scripts/download_data.py
```

After the notebooks finish, rebuild the web aggregates from the repository root:

```sh
pnpm --dir web run export
pnpm --dir web run export-geography
python web/scripts/export_modes.py
```

## Credits and Gallery submission

**Ruiming Luo, Yuhan Chi, and Yihan Wang** · Columbia University STAT5702, Exploratory Data Analysis and Visualization.

Basemap credits · [OpenFreeMap](https://openfreemap.org/) · [© OpenMapTiles](https://openmaptiles.org/) · [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright). See the [design references](docs/design_references.md) for visualization influences.

We used AI for brainstorming, coding, design and calculation checks. Our team chose the comparisons, reviewed the figures and interpreted the results. [How we built this](https://jasperluo0228.github.io/beyond-the-9-to-5/#how-we-built-this) · [AI use statement](https://jasperluo0228.github.io/beyond-the-9-to-5/#ai-use)

Prepared for consideration by the NYC Open Data Project Gallery. [Project description](docs/gallery_submission.md) · [Submission instructions](https://www.nyc.gov/opendata/get-started/gallery/submit-a-project) · [Assessment rubric](https://www.nyc.gov/opendata/news/all-news/Submission-process-for-the-Open-Data-Project-Gallery)

## License

The original source code and project-authored documentation are licensed under the MIT License.

Third-party datasets, map tiles, geographic data, and dependencies remain subject to their respective terms and licenses.

- [NYC Open Data Terms of Use](https://data.cityofnewyork.us/stories/s/Terms-of-Use/k9k7-3cje)
- [OpenStreetMap Copyright and License](https://www.openstreetmap.org/copyright)
- [OpenFreeMap](https://openfreemap.org/)

Copyright © 2026 Ruiming Luo, Yuhan Chi, Yihan Wang.
