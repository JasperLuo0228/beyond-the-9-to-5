import { useEffect, useMemo, useRef, useState } from 'react';
import { color as parseColor, interpolateRgb, polygonArea, polygonHull } from 'd3';
import { Map as LibreMap, LngLatBounds, setWorkerUrl, NavigationControl, FullscreenControl, type LngLatBoundsLike, type StyleSpecification, type ExpressionSpecification } from 'maplibre-gl';
import { MapboxOverlay } from '@deck.gl/mapbox';
import { PathLayer, ScatterplotLayer } from '@deck.gl/layers';
import type { Color, Layer } from '@deck.gl/core';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { integer, pct } from './data';
import { flowValue, zoneMetricIndex, type Boundary, type Edge, type FlowMetric, type ZoneMetric, type ZoneStats } from './geo-data';

setWorkerUrl(workerUrl);

const styleUrl = 'https://tiles.openfreemap.org/styles/dark';
const cityBounds: LngLatBoundsLike = [[-74.26, 40.49], [-73.69, 40.92]];
const fallback: StyleSpecification = {
  version: 8, sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#102620' } }],
};
const tint = interpolateRgb('#355c53', '#e5e99a');
const noEdges: Edge[] = [];
type Point = [number, number];
type Flow = { edge: Edge; value: number; path: Point[] };
type Hover = { x: number; y: number; edge?: Edge; zone?: number };

function schematicCurve(a: Point, b: Point): Point[] {
  const longitude = (b[0] - a[0]) * .76;
  const latitude = b[1] - a[1];
  const midpoint: Point = [(a[0] + b[0]) / 2 - latitude * .24 / .76, (a[1] + b[1]) / 2 + longitude * .24];
  return Array.from({ length: 41 }, (_, i) => {
    const t = i / 40;
    const rest = 1 - t;
    return [rest * rest * a[0] + 2 * rest * t * midpoint[0] + t * t * b[0],
      rest * rest * a[1] + 2 * rest * t * midpoint[1] + t * t * b[1]];
  });
}

function pointAt(path: Point[], progress: number): Point {
  const index = progress * (path.length - 1);
  const start = path[Math.floor(index)];
  const end = path[Math.min(Math.floor(index) + 1, path.length - 1)];
  const fraction = index % 1;
  return [start[0] + (end[0] - start[0]) * fraction, start[1] + (end[1] - start[1]) * fraction];
}

function directionMark(path: Point[]): Point[] {
  const tip = pointAt(path, .69);
  const previous = pointAt(path, .63);
  const longitude = (tip[0] - previous[0]) * .76, latitude = tip[1] - previous[1];
  const distance = Math.hypot(longitude, latitude);
  const size = Math.max(.0022, Math.min(.006, distance)) / distance;
  const dx = longitude * size, dy = latitude * size;
  return [[tip[0] - (dx + dy * .52) / .76, tip[1] - dy + dx * .52], tip,
    [tip[0] - (dx - dy * .52) / .76, tip[1] - dy - dx * .52]];
}

function surveyPoints(boundary: Boundary): Point[] {
  return boundary.features.flatMap(({ geometry }) =>
    (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates)
      .flatMap(polygon => polygon[0].map(([lon, lat]): Point => [lon, lat])));
}

function addSurveyBackdrop(map: LibreMap, points: Point[]) {
  // This hull is only a cartographic vignette. The official zone outlines and flow ledger define coverage.
  const hull = polygonHull(points);
  if (!hull) return;
  if (polygonArea(hull) < 0) hull.reverse();
  map.addSource('survey-backdrop', {
    type: 'geojson',
    data: { type: 'Polygon', coordinates: [
      [[-80, 36], [-67, 36], [-67, 46], [-80, 46], [-80, 36]],
      [...hull, hull[0]],
    ] },
  });
  map.addLayer({ id: 'survey-backdrop', type: 'fill', source: 'survey-backdrop', minzoom: 8,
    paint: { 'fill-color': '#0c1d19', 'fill-opacity': .33, 'fill-antialias': false } });
}

function styleBasemap(map: LibreMap, story: boolean) {
  const paint = (id: string, property: Parameters<LibreMap['setPaintProperty']>[1], value: string | number) => {
    if (map.getLayer(id)) map.setPaintProperty(id, property, value);
  };
  paint('background', 'background-color', '#203831');
  paint('water', 'fill-color', '#101f23');
  paint('landuse_residential', 'fill-color', '#253a33');
  paint('landuse_park', 'fill-color', '#345445');
  paint('landcover_wood', 'fill-color', '#2e4b3f');
  paint('building', 'fill-color', '#354840');
  paint('building', 'fill-outline-color', '#40524a');
  paint('highway_minor', 'line-color', story ? '#3e544a' : '#52645a');
  paint('highway_major_inner', 'line-color', story ? '#495d53' : '#5b6d61');
  paint('highway_motorway_inner', 'line-color', story ? '#526359' : '#778074');
  if (story) {
    paint('highway_motorway_casing', 'line-opacity', .38);
    paint('highway_major_casing', 'line-opacity', .43);
    paint('highway_major_subtle', 'line-opacity', .56);
  }
  paint('water_name', 'text-color', '#96afb0');
  for (const layer of map.getStyle().layers) {
    if (layer.type !== 'symbol' || !layer.id.startsWith('place_')) continue;
    if (layer.layout?.['icon-image']) map.setLayoutProperty(layer.id, 'icon-image', undefined);
    const local = ['place_other', 'place_suburb', 'place_village'].includes(layer.id);
    paint(layer.id, 'text-color', local ? '#8d9e91' : story ? '#819487' : '#adb8aa');
    paint(layer.id, 'text-halo-color', '#20352c');
  }
  if (map.getSource('openmaptiles')) {
    const label = map.getStyle().layers.find(layer => layer.type === 'symbol')?.id;
    map.addLayer({
      id: 'nyc-bridges', type: 'line', source: 'openmaptiles', 'source-layer': 'transportation', minzoom: 10,
      filter: ['all', ['==', ['get', 'brunnel'], 'bridge'], ['match', ['get', 'class'],
        ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor'], true, false]],
      paint: { 'line-color': story ? '#6a7d70' : '#a4a38a', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1, 15, 3], 'line-opacity': .8 },
    }, label);
    map.addLayer({
      id: 'nyc-place-labels', type: 'symbol', source: 'openmaptiles', 'source-layer': 'place', minzoom: 9,
      filter: ['match', ['get', 'name'], ['Manhattan', 'Brooklyn', 'Queens', 'The Bronx', 'Bronx', 'Staten Island'], true, false],
      layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 13, 'text-padding': 5 },
      paint: { 'text-color': '#c8d6bf', 'text-halo-color': '#172a23', 'text-halo-width': 1.5 },
    });
    map.addLayer({
      id: 'nyc-park-labels', type: 'symbol', source: 'openmaptiles', 'source-layer': 'poi', minzoom: 11,
      filter: ['match', ['get', 'name'], ['Central Park', 'Prospect Park', 'Flushing Meadows–Corona Park',
        'Pelham Bay Park', 'Forest Park', 'Van Cortlandt Park'], true, false],
      layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 11 },
      paint: { 'text-color': '#9dc2a6', 'text-halo-color': '#172a23', 'text-halo-width': 1.5 },
    });
  }
}

export default function MapGraphic({
  boundary, edges = noEdges, base = 0, metric = 'share', scale = 100, origin = 0, destination = 0,
  onZone, label, limit = 48, compact = false, running = false, color = '#c8e6a5', zones,
  zoneMetric = 'offPeak', onEdge, primary = false, children, selected, onCamera, camera, story = false, highlight = 0,
}: {
  boundary: Boundary; edges?: Edge[]; base?: number; metric?: FlowMetric; scale?: number;
  origin?: number; destination?: number; onZone?: (zone: number) => void;
  label: string; limit?: number; compact?: boolean; running?: boolean; color?: string;
  zones?: Record<string, ZoneStats>; zoneMetric?: ZoneMetric; onEdge?: (origin: number, destination: number) => void;
  primary?: boolean; story?: boolean; highlight?: number; children?: React.ReactNode; selected?: [number, number] | null;
  onCamera?: (camera: Camera) => void; camera?: Camera;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const instance = useRef<LibreMap | null>(null);
  const followBounds = useRef(true);
  const reducedRef = useRef(false);
  const [smallMap, setSmallMap] = useState(false);
  const deck = useRef<MapboxOverlay | null>(null);
  const callbacks = useRef({ onZone, onEdge, onCamera });
  callbacks.current = { onZone, onEdge, onCamera };
  const [visible, setVisible] = useState(false);
  const [inView, setInView] = useState(false);
  const [ready, setReady] = useState(false);
  const [tileStatus, setTileStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [noWebGL, setNoWebGL] = useState(false);
  const [hover, setHover] = useState<Hover | null>(null);
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  reducedRef.current = reduced;
  const points = useMemo(() => story ? surveyPoints(boundary) : [], [boundary, story]);
  const bounds = useMemo(() => story && points.length
    ? points.reduce((extent, point) => extent.extend(point), new LngLatBounds(points[0], points[0]))
    : cityBounds, [points, story]);
  const anchors = useMemo(() => new Map(boundary.features.map(zone => [zone.properties.id, zone.properties.anchor])), [boundary]);
  const names = useMemo(() => new Map(boundary.features.map(zone => [zone.properties.id, zone.properties.name])), [boundary]);

  const flows = useMemo(() => {
    const ranked = edges.filter(edge => (!origin || edge[0] === origin) && (!destination || edge[1] === destination))
      .map(edge => ({ edge, value: flowValue(edge, base, metric) })).sort((a, b) => b.value - a.value);
    const within = ranked.filter(({ edge }) => edge[0] === edge[1]).map(flow => ({ ...flow, path: [anchors.get(flow.edge[0])!] }));
    const cross = ranked.filter(({ edge }) => edge[0] !== edge[1]).slice(0, limit).reverse().map(flow => ({
      ...flow, path: schematicCurve(anchors.get(flow.edge[0])!, anchors.get(flow.edge[1])!),
    }));
    return { within, cross };
  }, [edges, origin, destination, anchors, base, metric, limit]);

  useEffect(() => {
    let intersecting = false;
    const sync = () => setInView(intersecting && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => {
      intersecting = entry.isIntersecting;
      if (intersecting) setVisible(true);
      sync();
    });
    observer.observe(stage.current!);
    document.addEventListener('visibilitychange', sync);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);

  useEffect(() => {
    const preference = matchMedia('(prefers-reduced-motion: reduce)');
    const change = () => setReduced(preference.matches);
    preference.addEventListener('change', change);
    return () => preference.removeEventListener('change', change);
  }, []);

  function fit(duration = 0) {
    const map = instance.current;
    if (!map) return;
    const width = map.getContainer().clientWidth;
    const padding = story ? { top: 8, right: 10, bottom: 15, left: 10 } : compact ? 20 : width < 600 ? { top: 42, right: 24, bottom: 32, left: 24 }
      : primary ? { top: 35, right: 205, bottom: 28, left: 140 } : 38;
    map.fitBounds(bounds, { padding, maxZoom: 11, duration: reducedRef.current ? 0 : duration });
  }

  useEffect(() => {
    if (!visible) return;
    let map: LibreMap;
    try {
      map = new LibreMap({
        container: container.current!, style: styleUrl, center: [-73.97, 40.71], zoom: 9.8,
        minZoom: 8, maxZoom: 17, attributionControl: false, renderWorldCopies: false,
        dragRotate: false, touchPitch: false, pitchWithRotate: false, cooperativeGestures: true,
      });
    } catch {
      setNoWebGL(true);
      return;
    }
    instance.current = map;
    map.touchZoomRotate.disableRotation();
    fit();
    if (primary) {
      map.addControl(new NavigationControl({ showCompass: false }), 'top-right');
      map.addControl(new FullscreenControl({ container: stage.current! }), 'top-right');
    }
    const overlay = new MapboxOverlay({ interleaved: false, layers: [] });
    deck.current = overlay;
    map.addControl(overlay);
    let setup = false;
    let basemapDrawn = false;
    let fallbackActive = false;
    const timeout = window.setTimeout(() => {
      if (basemapDrawn) return;
      if (!setup && !fallbackActive) {
        fallbackActive = true;
        map.setStyle(fallback);
      }
      setTileStatus('unavailable');
    }, 8500);

    map.on('style.load', () => {
      if (!fallbackActive) {
        styleBasemap(map, story);
        if (story) addSurveyBackdrop(map, points);
      }
      map.addSource('cms-zones', { type: 'geojson', data: boundary });
      const before = map.getStyle().layers.find(layer => layer.type === 'symbol')?.id;
      map.addLayer({ id: 'cms-fill', type: 'fill', source: 'cms-zones',
        paint: { 'fill-color': '#86b99a', 'fill-opacity': .08 } }, before);
      map.addLayer({ id: 'cms-outline', type: 'line', source: 'cms-zones',
        paint: { 'line-color': '#92b8a5', 'line-opacity': .59, 'line-width': 1.05 } }, before);
      setup = true;
      setReady(true);
    });
    map.on('error', () => {
      if (setup || fallbackActive) return;
      fallbackActive = true;
      setTileStatus('unavailable');
      map.setStyle(fallback);
    });
    map.on('render', () => {
      if (fallbackActive || !setup || basemapDrawn || !map.getLayer('highway_motorway_inner') ||
        !map.queryRenderedFeatures({ layers: ['highway_motorway_inner'] }).length) return;
      basemapDrawn = true;
      clearTimeout(timeout);
      setTileStatus('ready');
    });
    const markCamera = () => {
      const canvas = map.getCanvas();
      canvas.dataset.zoom = map.getZoom().toFixed(4);
      canvas.dataset.center = map.getCenter().toArray().map(value => value.toFixed(5)).join(',');
    };
    markCamera();
    map.on('move', () => {
      markCamera();
      const center = map.getCenter();
      callbacks.current.onCamera?.({ center: center.toArray(), zoom: map.getZoom() });
    });
    const zoneAt = (point: [number, number]) => setup
      ? map.queryRenderedFeatures(point, { layers: ['cms-fill'] })[0]?.properties.id as number | undefined : undefined;
    map.on('mousemove', event => {
      const { x, y } = event.point;
      const edge = overlay.pickObject({ x, y, radius: 4 })?.object?.edge as Edge | undefined;
      const zone = edge ? undefined : zoneAt([x, y]);
      map.getCanvas().style.cursor = edge || (zone && callbacks.current.onZone) ? 'pointer' : '';
      setHover(edge || zone ? { x, y, edge, zone } : null);
    });
    map.on('mouseout', () => setHover(null));
    map.on('movestart', event => {
      setHover(null);
      if (event.originalEvent) followBounds.current = false;
    });
    map.on('click', event => {
      const { x, y } = event.point;
      const edge = overlay.pickObject({ x, y, radius: 4 })?.object?.edge as Edge | undefined;
      if (edge && callbacks.current.onEdge) callbacks.current.onEdge(edge[0], edge[1]);
      else {
        const zone = zoneAt([x, y]);
        if (zone) callbacks.current.onZone?.(zone);
      }
    });
    const resize = new ResizeObserver(([entry]) => {
      map.resize();
      setSmallMap(entry.contentRect.width < 580);
      if (story && followBounds.current) fit();
    });
    resize.observe(container.current!);
    return () => {
      clearTimeout(timeout);
      resize.disconnect();
      deck.current = null;
      instance.current = null;
      map.remove();
    };
  }, [boundary, visible, primary, compact, story, bounds, points]);

  useEffect(() => {
    const map = instance.current;
    if (!map || !camera) return;
    const center = map.getCenter();
    if (Math.abs(map.getZoom() - camera.zoom) < 1e-6 && Math.abs(center.lng - camera.center[0]) < 1e-6
      && Math.abs(center.lat - camera.center[1]) < 1e-6) return;
    map.jumpTo(camera);
  }, [camera, visible]);

  useEffect(() => {
    const map = instance.current;
    if (!ready || !map?.getLayer('cms-fill')) return;
    const fill = zones ? boundary.features.reduceRight<string | ExpressionSpecification>((previous, { properties }) => {
      const stats = zones[properties.id];
      return stats ? ['case', ['==', ['get', 'id'], properties.id],
        tint(stats[zoneMetricIndex[zoneMetric]] / stats[1]), previous] : previous;
    }, '#294237') : '#83baa2';
    map.setPaintProperty('cms-fill', 'fill-color', fill);
    map.setPaintProperty('cms-fill', 'fill-opacity', zones ? .62 : .075);
    map.setPaintProperty('cms-outline', 'line-color', ['case', ['any', ['==', ['get', 'id'], origin],
      ['==', ['get', 'id'], destination], ['==', ['get', 'id'], highlight]], '#ffdb9f', '#92b8a5']);
    map.setPaintProperty('cms-outline', 'line-width', ['case', ['any', ['==', ['get', 'id'], origin],
      ['==', ['get', 'id'], destination], ['==', ['get', 'id'], highlight]], 2.2, 1.05]);
  }, [ready, boundary, zones, zoneMetric, origin, destination, highlight]);

  const currentHover = hover?.edge && edges.includes(hover.edge) ? hover.edge : undefined;
  const hoveredPair = currentHover ? currentHover[0] + '/' + currentHover[1] : '';
  const activePair = hoveredPair || selected?.join('/') || '';
  useEffect(() => {
    const overlay = deck.current;
    if (!overlay || !ready) return;
    const rgb = parseColor(color)!.rgb();
    const normal: Color = [rgb.r, rgb.g, rgb.b, story ? 214 : 180];
    const accent: Color = [255, 219, 155, 255];
    const isActive = (flow: Flow) => flow.edge[0] + '/' + flow.edge[1] === activePair;
    const lineColor = (flow: Flow): Color => isActive(flow) ? accent : activePair ? [rgb.r, rgb.g, rgb.b, 85] : normal;
    const width = (flow: Flow) => (story ? (smallMap ? 116 : 149) : smallMap ? 95 : 124) * flow.value / scale;
    const radius = (flow: Flow) => (story ? (smallMap ? 30 : 43) : smallMap ? 35 : 53) * Math.sqrt(flow.value / scale);
    const layers: Layer[] = [
      new PathLayer<Flow>({
        id: 'cross-zone-flows', data: flows.cross, pickable: true, getPath: flow => flow.path,
        getColor: lineColor, getWidth: width, widthUnits: 'pixels', widthMinPixels: story ? .75 : .6,
        capRounded: true, jointRounded: true, updateTriggers: { getColor: [activePair, color], getWidth: scale },
        transitions: reduced ? {} : { getWidth: 190 },
      }),
      new PathLayer<Flow>({
        id: 'flow-direction-marks', data: flows.cross, getPath: flow => directionMark(flow.path),
        getColor: story ? flow => isActive(flow) ? accent : [rgb.r, rgb.g, rgb.b, activePair ? 105 : 244] : lineColor, getWidth: story ? 1.6 : 1.3, widthUnits: 'pixels', capRounded: true,
        updateTriggers: { getColor: [activePair, color] },
      }),
      new ScatterplotLayer<Flow>({
        id: 'within-zone-circles', data: flows.within, pickable: true, getPosition: flow => flow.path[0],
        getRadius: radius, radiusUnits: 'pixels', getFillColor: flow => isActive(flow) ? [255, 219, 155, 120] : [rgb.r, rgb.g, rgb.b, story ? 46 : 77],
        getLineColor: lineColor, stroked: true, lineWidthUnits: 'pixels', getLineWidth: story ? 1.8 : 1.6,
        updateTriggers: { getRadius: scale, getFillColor: [activePair, color], getLineColor: [activePair, color] },
        transitions: reduced ? {} : { getRadius: 190 },
      }),
    ];
    let animation = 0;
    let lastFrame = 0;
    function draw(time: number) {
      if (time - lastFrame >= 27) {
        const particles = flows.cross.flatMap(flow => [0, .5].map(offset => {
          const phase = (time / 2200 + offset + (flow.edge[0] * 13 + flow.edge[1] * 7) % 23 / 23) % 1;
          return { flow, point: pointAt(flow.path, phase), alpha: 245 * Math.min(1, phase * 9, (1 - phase) * 9) };
        }));
        overlay!.setProps({ layers: [...layers, new ScatterplotLayer<(typeof particles)[number]>({
          id: 'directional-flow-highlights', data: particles, getPosition: item => item.point,
          getRadius: item => Math.max(1.45, width(item.flow) * .52), radiusUnits: 'pixels',
          getFillColor: item => [240, 255, 213, activePair && !isActive(item.flow) ? item.alpha * .30 : item.alpha],
        })] });
        lastFrame = time;
      }
      animation = requestAnimationFrame(draw);
    }
    overlay.setProps({ layers });
    if (running && inView && !reduced && flows.cross.length) animation = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(animation);
  }, [ready, flows, scale, color, activePair, running, inView, reduced, story, smallMap]);

  const hoverEdge = currentHover;
  const attribution = <span className="basemap-attribution">
    <a href="https://openfreemap.org/" target="_blank" rel="noreferrer">OpenFreeMap</a>{' · '}
    <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">© OpenMapTiles</a>{' · '}
    <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>
  </span>;
  return <div ref={stage} className={'geo-map' + (compact ? ' compact-map' : '') + (primary ? ' interactive-map' : '') + (story ? ' story-map' : '')}
    role="group" aria-label={label} data-basemap={tileStatus} data-cross-flows={flows.cross.length}
    data-within-flows={flows.within.length} data-flow-motion={running && inView && !reduced}>
    <div ref={container} className="map-viewport" />
    {primary && ready && <div className="map-navigation">
      <button type="button" onClick={() => { followBounds.current = true; fit(400); }}>Fit NYC</button>
      {!story && <button type="button" onClick={() => instance.current?.easeTo({
        center: [-73.968, 40.72], zoom: 10.45, bearing: 0, pitch: 0, duration: reduced ? 0 : 400,
      })}>Reset view</button>}
    </div>}
    {children}
    {noWebGL ? <p className="basemap-status" role="status">Interactive maps require WebGL. The ranking and data tables are available below.</p>
      : visible && tileStatus === 'unavailable' ? <p className="basemap-status" role="status">Street tiles are unavailable. Survey overlays use the same released aggregates.</p> : null}
    {hover && (hoverEdge || hover.zone) && <div className="map-tooltip" style={{ left: hover.x, top: hover.y }}>
      {hoverEdge ? <><strong>{names.get(hoverEdge[0])}{hoverEdge[0] !== hoverEdge[1] ? ' → ' + names.get(hoverEdge[1]) : ' · within zone'}</strong>
        <span>{metric === 'share' ? pct(flowValue(hoverEdge, base, metric)) + ' of departures' : integer(hoverEdge[2]) + ' observations'}
          {' · '}{integer(hoverEdge[4])} respondents</span></> : <strong>{names.get(hover.zone!)}</strong>}
    </div>}
    {attribution}
  </div>;
}

export type Camera = { center: Point; zoom: number };
