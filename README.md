# Beyond the 9-to-5: NYC Travel Pattern Explorer

## Project Overview

This project investigates how daily travel patterns differ across New York City residents using the 2024 NYC Citywide Mobility Survey (CMS).

The central research question is:

**Does everyone in New York City experience the same rush hour?**

Traditional citywide rush-hour summaries may obscure meaningful differences across transportation modes and employment groups. This project aims to identify these differences through survey-weighted exploratory data analysis and interactive visualizations.

## Project Information

- Course: Columbia University STAT5702 — Exploratory Data Analysis and Visualization
- Team Members: Yuhan Chi, Yihan Wang, Ruiming Luo
- Target Audience: NYC residents, transportation researchers, urban planners, and the general public
- Target Submission: NYC Open Data Project Gallery

## Research Questions

### RQ1: When do New Yorkers travel?

- How do hourly departure distributions differ between weekdays and weekends?
- When are the morning and afternoon travel peaks?
- What proportion of travel occurs outside traditional rush hours?

### RQ2: Does each transportation mode have its own rush hour?

- How do departure-time distributions differ across transportation modes?
- Which modes have the most concentrated peak-hour travel?
- How does transportation mode composition change throughout the day?

### RQ3: Who travels beyond the 9-to-5?

- How do departure-time distributions differ across employment groups?
- Which employment groups have higher off-peak travel shares?
- Do these differences persist when weekdays and weekends are analyzed separately?
- How might transportation mode and trip purpose help explain these descriptive differences?

Age-based comparisons may be considered as an extension rather than a primary research question.

## Data Sources

### 2024 Citywide Mobility Survey — Trip Data

- Source: NYC Department of Transportation
- URL: https://data.cityofnewyork.us/d/wgnh-qwsg
- Original dataset: approximately 115,920 records and 110 variables
- Relevant information: departure times, transportation modes, trip purposes, trip structure indicators, and survey weights.

### 2024 Citywide Mobility Survey — Person Data

- Source: NYC Department of Transportation
- URL: https://data.cityofnewyork.us/d/i2im-iqtt
- Original dataset: approximately 8,569 records and 249 variables
- Relevant information: age, employment status, demographic characteristics, and person identifiers.

### Official Documentation

2024 CMS Survey User Guide:

https://www.nyc.gov/html/dot/downloads/pdf/2024-cms-user-guide.pdf

The official data dictionaries, survey methodology, and weighting documentation must be consulted before finalizing analytical decisions.

The survey was conducted between May 6 and June 22, 2024. Findings should not be interpreted as year-round travel patterns or real-time transportation counts.

## Existing Work

The project currently contains preliminary exploratory analyses developed in Google Colab.

The original notebook is a local research input at `data/raw/colab.ipynb`. Obtain the preserved snapshot from the project team for the inherited-work audit.

Existing work includes:

- Loading the Trip and Person datasets.
- Joining the datasets using household and person identifiers.
- Preliminary data cleaning.
- Transportation mode classification.
- Employment status classification.
- Survey-weighted hourly departure distributions.
- Weekday versus weekend comparisons.
- Transportation mode comparisons.
- Employment group comparisons.

All existing results are preliminary and require validation before public release.

The original notebook should be preserved as a reference.

## Critical Methodological Issue: Trip Structure

The CMS Trip dataset may contain records representing different components of travel, including unlinked transportation legs and synthetic access or egress records.

A complete journey from home to work may consist of walking, subway travel, and additional walking. Treating each record as a separate complete journey can distort the interpretation of travel behavior.

The first analytical priority is therefore to determine:

- What each Trip record represents.
- Whether complete journeys can be reliably identified or reconstructed.
- How synthetic and unlinked records should be handled.
- Which survey weights are appropriate for the selected analytical unit.

The final analytical unit must be determined using official documentation and empirical data validation.

## Proposed Analytical Framework

The primary analysis will use survey-weighted descriptive statistics.

Proposed metrics include:

- Hourly departure distribution.
- Morning and afternoon peak hours.
- Off-peak travel share.
- Midday travel share.
- Transportation mode composition by hour.
- Unweighted record counts.
- Unique respondent counts.

Proposed traditional rush-hour windows:

- Morning: 07:00–09:59.
- Afternoon: 16:00–18:59.

These windows are analytical definitions rather than official universal rush-hour boundaries. Alternative windows should be examined through sensitivity analysis.

## Technology Stack

- Python, pandas, NumPy, PyArrow, Matplotlib, and Jupyter for analysis and export.
- React, TypeScript, Vite, and D3 for the static website.
- Playwright for browser tests and screenshots.

The final technology stack may be adjusted if necessary.

## Proposed Repository Structure

```text
nyc-mobility-explorer/
├── README.md
├── AGENTS.md
├── requirements.txt
├── .gitignore
├── data/
│   ├── raw/
│   └── processed/
├── docs/
│   ├── proposal.pdf
│   ├── references/
│   ├── data_audit.md
│   └── methodology.md
├── notebooks/
│   ├── 00_original_exploration.ipynb
│   ├── 01_data_audit.ipynb
│   ├── 02_data_preprocessing.ipynb
│   ├── 03_exploratory_analysis.ipynb
│   └── 04_sensitivity_analysis.ipynb
├── src/
│   ├── download_data.py
│   ├── preprocess.py
│   └── metrics.py
├── outputs/
│   ├── figures/
│   └── tables/
└── app.py
```

## Development Roadmap

### Phase 1 — Data Audit

Inspect official documentation, validate existing code, investigate trip structure, and determine appropriate analytical units and weights.

The [Phase 1 audit](docs/data_audit.md) and [Phase 1.1 validation](docs/journey_weight_validation.md) found 80,081 complete linked sequences in the public Trip release. Use unweighted linked journeys to describe journey starts in the survey sample and published Trip weights to describe population-level departure activity at the published-record level. The 40 component-weight conflicts can be traced to the released diary-day weights or trip-rate adjustments. A canonical linked-journey weight and the interpretation of synthetic terminal purposes remain open questions for NYC DOT.

### Phase 2 — Data Preprocessing

The [preprocessing notebook](notebooks/02_preprocessing.ipynb) uses the pinned CMS snapshots and the [project dependencies](requirements.txt) to build two local datasets.

- [Published records](data/processed/published_records.parquet) use the official citywide Trip weights for weighted departure activity on complete diary days.
- [Linked journeys](data/processed/linked_journeys.parquet) use one unweighted observation per eligible linked journey. Eligibility follows the starting diary day. The file preserves synthetic times, terminal purpose provenance, and component-weight conflicts.

Both use Eastern Time departure dates and define AM rush hour as 07:00–09:59 and PM rush hour as 16:00–18:59. See the [confirmed preprocessing rules](docs/journey_weight_validation.md#phase-2-preprocessing-decisions) for eligibility and field definitions.

### Phase 3 — Final Exploratory Analysis

Answer the three research questions using validated data and consistent survey-weighted metrics.

The [final analysis](notebooks/03_final_analysis.ipynb) and [findings](docs/findings.md) document the published-record, linked-journey, and rush-window sensitivity comparisons.

### Phase 4 — Public-Facing Website

**A Day in New York** is the default story. A full-viewport survey map stays in view from midnight through nighttime, followed by a weekend comparison and conclusion. Narrative and charts sit over the same canvas. Each chapter updates the map, 24-bar Mobility Clock, and hourly chart together. The camera frames the verified zone anchors and stays in place as scenes change. Use All boundaries to see the complete survey polygons. The map shows schematic weighted bundles, directional particle trails, departure-share shading, and a separate within-zone outline. Outside-NYC departures remain in the weighted base, and their share is shown by the timeline. The story uses weighted published Trip records pooled by Eastern Time diary hour. Manual time selection lasts until the reader changes chapter.

**Explore** contains two coordinated views. The hourly heatmap compares departure timing by employment group or transportation mode, and the 100% stacked chart shows the mode mix within each hour. They share the selected hour, day type, and analysis unit. **Behind the Data** is organized into Data & Sources, Methodology, and Robustness & Limitations. It retains the sensitivity analysis and provides the survey sources, sample definitions, caveats, and reproducibility steps in expandable sections. The [geographic methodology](docs/journey_weight_validation.md#phase-41-geographic-visualization) documents eligibility, weighting, and disclosure for the Story map.

The story uses sticky positioning and a viewport threshold for chapter changes. The references informed the persistent map, declarative chapter settings, concise annotations, and the shared time cursor. [Mapbox scrollytelling example](https://labs.mapbox.com/scrollytelling/scrollytelling.html) · [Mapbox storytelling template](https://github.com/mapbox/storytelling) · [The Pudding’s sticky layout](https://pudding.cool/process/scrollytelling-sticky/) · [The Pudding’s visual storytelling guide](https://pudding.cool/process/how-to-make-dope-shit-part-3/) · [Visualizing MBTA Data](https://mbtaviz.github.io/) · [Frizzera’s 24-hour Time Wheel](https://lucianofrizzera.com/blog/exploring-personal-spatial-movement-visualizations#time-wheel) · [MapLibre camera fitting](https://maplibre.org/maplibre-gl-js/docs/API/type-aliases/FitBoundsOptions/)

## Reproducing the research

Install the Python requirements and restore the pinned source files in the local, ignored `data/raw/` directory. Use the exact file names, retrieval queries, and checksums in the [input manifest](outputs/tables/journey_weight_validation/snapshot_manifest.csv), [Phase 1 source list](docs/data_audit.md#reproduction-and-validation), and [Household and Day source queries](docs/journey_weight_validation.md#7-original-notebook-and-reproducible-snapshots). The [geographic inputs](docs/journey_weight_validation.md#phase-41-geographic-visualization) are also needed to regenerate the map aggregates. If a public API response differs from the pinned bytes, obtain the validated snapshot from the project team before rerunning.

Run `notebooks/02_preprocessing.ipynb`, then `notebooks/03_final_analysis.ipynb` from top to bottom using the kernel with `requirements.txt` installed. Phase 2 reads the tracked manifest directly. To reproduce the earlier audits as well, run `01_data_audit.ipynb` followed by `01b_journey_weight_validation.ipynb` before Phase 2. Those audits also depend on the preserved inherited Colab notebook. Detailed diagnostic tables linked from the audit documentation are generated locally by those runs.

Notebook source is versioned with saved outputs removed. For contributors making notebook changes, configure the repository-local Git clean filter after cloning.

```sh
git config --local filter.strip-notebook-outputs.clean "python scripts/strip_notebook_outputs.py"
git config --local filter.strip-notebook-outputs.required true
```

## Website development and deployment

Use Node.js 20.19+ and pnpm 11. Install Python dependencies from `requirements.txt` to regenerate the aggregates. The included aggregate JSON lets you build the frontend without downloading survey records. Python is also required by the build to package the public source download.

```sh
pnpm --dir web install --frozen-lockfile
pnpm --dir web run dev
```

After running the analysis, regenerate the checked-in website aggregates if the processed data or approved Phase 3 summary changes.

```sh
pnpm --dir web run export
pnpm --dir web run export-geography
python web/scripts/export_modes.py
```

The main export checks the two Parquet inputs against `outputs/tables/final_results.csv`. It exports hourly counts and weight sums and exact distinct-respondent counts for every supported mode selection. The site computes shares from these totals within the active unit, day type, and employment group. No respondent IDs or individual trips are present in the frontend data.

The geography export additionally joins the pinned original Trip pages in memory and verifies the official files in `data/raw/`: `cms-zones.geojson`, `cms-zones-meta.json`, and `cms-zone-map-meta.json`. Its build assets are the display geometry and two screened aggregate profiles. MapLibre GL JS renders OpenFreeMap’s Dark vector style with a shared charcoal and gray-blue palette. The map emphasizes bridges and shows building footprints at closer zooms. The site can be hosted statically and sends basemap requests directly to OpenFreeMap’s public instance, which supports public and commercial use without a key or account. The interactive maps require WebGL2 and HTTPS access to `tiles.openfreemap.org`. The attribution credits OpenFreeMap, OpenMapTiles and OpenStreetMap contributors. The OpenStreetMap data is available under the ODbL. The CMS aggregate tables remain available if the tile service or WebGL is unavailable. [OpenFreeMap terms and attribution](https://openfreemap.org/) · [OpenStreetMap copyright and license](https://www.openstreetmap.org/copyright) [Official GeoJSON API](https://data.cityofnewyork.us/resource/sx7h-iavd.geojson?%24limit=100) · [Zone metadata](https://data.cityofnewyork.us/api/views/sx7h-iavd.json) · [Map view metadata](https://data.cityofnewyork.us/api/views/4xfb-z29j.json)

```sh
pnpm --dir web run build
pnpm --dir web run preview
pnpm --dir web test
```

The browser tests serve and verify the production build. On Windows they use an installed Chrome or Edge. On other platforms, run `pnpm --dir web exec playwright install chromium` first, or set `CMS_BROWSER_EXECUTABLE` to a compatible browser. The browser tests exercise WebGL and the public vector tiles and save desktop and mobile captures in `outputs/screenshots/`. To capture continuous Story scrolling, install the Playwright encoder with `pnpm --dir web exec playwright install ffmpeg` and run the tests with `CMS_RECORD_STORY=1`.

To open an existing build locally on Windows with Python, run this command from the project folder and visit [A Day in New York](http://127.0.0.1:4173/).

```powershell
python -m http.server 4173 --bind 127.0.0.1 --directory web/dist
```

Serve or upload the **contents of `web/dist/`** to a static host, with `index.html` at the site root. The build uses relative URLs for subdirectory hosting and requires no backend or authentication. Deploy the build directory only. The site's source download contains the frontend code, exporter, tests, and approved aggregate JSON. Raw and processed survey files stay in the research workspace.

The design uses time selection as a way into the story, places controls next to the comparison they change, and keeps source links and definitions close to the interpretation. [Subway Stories](https://subwaystories.nyc/) · [Spatial Equity NYC](https://www.nyc.gov/opendata/get-started/gallery/projects/Spatial-Equity-NYC-) · [NYC Open Data Gallery](https://www.nyc.gov/opendata/get-started/gallery/) · [Gallery submission rubric](https://www.nyc.gov/opendata/news/all-news/Submission-process-for-the-Open-Data-Project-Gallery)

HubCab and Flowmap.gl informed the distinction between directional links and origin–destination circles. The Google Maps deck.gl demo informed the moving highlights and the MapLibre integration guide informed the shared viewport. OpenFreeMap supplies the vector-tile context. [HubCab](https://senseable.mit.edu/hubcab-legacy/) · [Flowmap.gl](https://flowmap.gl/docs/intro/) · [Google Maps deck.gl demo](https://developers.google.com/maps/documentation/javascript/examples/deckgl-tripslayer) · [MapLibre integration](https://deck.gl/docs/developer-guide/base-maps/using-with-maplibre) · [CARTO basemap reference](https://carto.com/basemaps/index.html) Mapping the City’s Pulse and Multimodal Symphony informed the time sequence and mode colors. The deck.gl example informed playback controls. Spatial Equity NYC informed comparable geographic views, and Pentagram’s subway installation informed the editorial progression. The site's geometry, data encodings, and visual identity are its own. [HubCab](https://senseable.mit.edu/hubcab-legacy/) · [Mapping the City’s Pulse](https://www.informationisbeautifulawards.com/showcase/7549-nyc-subway-ridership-mapping-the-city-s-pulse) · [Multimodal Symphony](https://datasmart.hks.harvard.edu/solutions/multimodal-symphony-24-hours-transit-new-york-city) · [deck.gl Trips](https://deck.gl/examples/trips-layer) · [FlowmapBlue](https://www.flowmap.blue/) · [Spatial Equity NYC](https://www.nyc.gov/opendata/get-started/gallery/projects/Spatial-Equity-NYC-) · [A Data Love Letter to the Subway](https://www.pentagram.com/work/a-data-love-letter-to-the-subway)

### Phase 6 — Documentation and Submission

Publish the project, document methods and limitations, verify reproducibility, and prepare the NYC Open Data Project Gallery submission.

## Final Deliverables

- Public-facing interactive website or equivalent accessible project.
- Reproducible analysis notebooks.
- Documented data preprocessing pipeline.
- Final research visualizations and findings.
- Methodology and limitations documentation.
- Public GitHub repository.
- NYC Open Data Project Gallery submission.

## Submission References

- Project Gallery: https://www.nyc.gov/opendata/get-started/gallery/
- Submission Requirements: https://www.nyc.gov/opendata/get-started/gallery/submit-a-project
- Assessment Rubric: https://www.nyc.gov/opendata/news/all-news/Submission-process-for-the-Open-Data-Project-Gallery

## Research Principles

This project is descriptive and exploratory. It does not aim to establish causal relationships or predict individual travel behavior.

All reported findings must be traceable to validated data, documented transformations, and reproducible calculations.
