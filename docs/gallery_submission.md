# Beyond the 9-to-5: Who Travels When in New York City?

[Interactive project](https://jasperluo0228.github.io/beyond-the-9-to-5/) · [Source code](https://github.com/JasperLuo0228/beyond-the-9-to-5) · [Preview image](images/story-morning.png)

Ruiming Luo, Yuhan Chi, and Yihan Wang · Columbia University

## Project description

Does everyone in New York City experience the same rush hour? Start at midnight and follow a day of travel through New York’s survey zones. Then compare the schedules of full-time workers and other residents, or see when public transit and private vehicle departures peak.

We analyzed 109,464 published trip records from 3,349 adult New Yorkers in NYC DOT’s 2024 Citywide Mobility Survey. During the survey period, 56.7% of weighted weekday departures fell outside the rush windows of 7–10 a.m. and 4–7 p.m. That share rose to 68.1% on weekends.

For New Yorkers discussing transit schedules, the map and charts offer a way to ask whose travel gets overlooked when conversations focus on the commute. The survey describes when residents traveled. It cannot tell us whether service met their needs.

## How we built this

We joined travel diaries with employment and survey-day records in Python. One journey can include several travel legs, so we compared official trip-weighted results with estimates based on journey starts. We also varied the rush windows. Across six checks, the weekend off-peak share remained higher, even as the exact peak hour shifted.

The clock, map and charts share a selected hour. React and TypeScript coordinate the controls, D3 draws the charts, and MapLibre GL JS and deck.gl display the map. The animated connections represent aggregated travel between survey zones. We suppress sparse cells and publish only summary data and public boundaries. Vite builds the static site for GitHub Pages.

## AI use

We discussed possible questions with AI and used it to help write and debug code, refine the design and check calculations. The team defined the rush windows, reviewed survey documentation and verified the charts. We emphasized the narrowing of the employment gap because the small weekend difference was not tested for statistical significance.

## NYC Open Data sources

- [Citywide Mobility Survey 2024 — Trip](https://data.cityofnewyork.us/d/wgnh-qwsg) for departure times, modes, survey zones and weights
- [Citywide Mobility Survey 2024 — Person](https://data.cityofnewyork.us/d/i2im-iqtt) for employment and participant eligibility
- [Citywide Mobility Survey 2024 — Day](https://data.cityofnewyork.us/d/naav-ygga) for diary-day and weighting checks
- [Citywide Mobility Survey 2024 — Household](https://data.cityofnewyork.us/d/5mb3-padx) for household and diary validation
- [Citywide Mobility Survey Zone Boundaries](https://data.cityofnewyork.us/d/sx7h-iavd) for the 12 published zone polygons

[Survey methods and limitations](https://jasperluo0228.github.io/beyond-the-9-to-5/#behind) · [Analysis and sensitivity checks](findings.md) · [Reproduction instructions](development.md)

Basemap by [OpenFreeMap](https://openfreemap.org/) · [© OpenMapTiles](https://openmaptiles.org/) · [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
