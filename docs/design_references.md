# Design references

Beyond the 9-to-5 uses the 2024 Citywide Mobility Survey and its official zone geometry. The projects below informed how the site presents time, movement, and survey geography.

## Scroll and editorial pacing

- [Mapbox scrollytelling example](https://labs.mapbox.com/scrollytelling/scrollytelling.html) and [storytelling template](https://github.com/mapbox/storytelling) informed the chapter-based map and persistent viewport.
- The Pudding’s [sticky scrollytelling pattern](https://pudding.cool/process/scrollytelling-sticky/) and [visual storytelling guide](https://pudding.cool/process/how-to-make-dope-shit-part-3/) informed the layout and timing of annotations.
- [Subway Stories](https://subwaystories.nyc/) and Pentagram’s [A Data Love Letter to the Subway](https://www.pentagram.com/work/a-data-love-letter-to-the-subway) are references for pacing an editorial narrative around urban travel.
- [Visualizing MBTA Data](https://mbtaviz.github.io/) is a reference for connecting an interactive transportation graphic with explanatory text.

## Time and geographic comparison

- [Luciano Frizzera’s time wheel](https://lucianofrizzera.com/blog/exploring-personal-spatial-movement-visualizations#time-wheel) informed the radial 24-hour Mobility Clock.
- [Mapping the City’s Pulse](https://www.informationisbeautifulawards.com/showcase/7549-nyc-subway-ridership-visualization-mapping-the-city-s-pulse) and [Multimodal Symphony](https://www.informationisbeautifulawards.com/showcase/2347) are references for showing how transportation changes across a day.
- [Spatial Equity NYC](https://www.nyc.gov/opendata/get-started/gallery/projects/Spatial-Equity-NYC-) informed the use of comparable geographic views.
- MIT Senseable City Lab’s [HubCab](https://senseable.mit.edu/hubcab-legacy/) and [Flowmap.gl](https://flowmap.gl/docs/intro/) informed the distinction between directional connections and activity within an area. [FlowmapBlue](https://www.flowmap.blue/) is a related reference for aggregate flow maps.

## Rendering and cartography

- The [deck.gl TripsLayer example](https://deck.gl/examples/trips-layer) and [Google Maps animation demo](https://developers.google.com/maps/documentation/javascript/examples/deckgl-tripslayer) are motion references. The Story uses schematic paths built from screened zone aggregates.
- The [deck.gl MapLibre integration guide](https://deck.gl/docs/developer-guide/base-maps/using-with-maplibre) and [MapLibre camera fitting reference](https://maplibre.org/maplibre-gl-js/docs/API/type-aliases/FitBoundsOptions/) informed the shared map viewport and fitting controls.
- [CARTO basemaps](https://carto.com/basemaps/index.html) were a reference for contrast and cartographic hierarchy. The implemented basemap uses [OpenFreeMap](https://openfreemap.org/).
