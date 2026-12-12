import { useEffect, useMemo, useRef, useState } from 'react';
import { color as parseColor, interpolateRgb, polygonArea, polygonHull } from 'd3';
import { Map as LibreMap, LngLatBounds, setWorkerUrl, NavigationControl, FullscreenControl, type LngLatBoundsLike, type StyleSpecification, type ExpressionSpecification } from 'maplibre-gl';
import { MapboxOverlay } from '@deck.gl/mapbox';
import { PathLayer, ScatterplotLayer } from '@deck.gl/layers';
import type { Color, Layer } from '@deck.gl/core';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { integer, pct } from './data';
import { palette } from './theme';
import type { ModeFlow } from './mode-visuals';
import { flowValue, zoneMetricIndex, type Boundary, type Edge, type FlowMetric, type ZoneMetric, type ZoneStats } from './geo-data';

setWorkerUrl(workerUrl);

const styleUrl = 'https://tiles.openfreemap.org/styles/dark';
const cityBounds: LngLatBoundsLike = [[-74.26, 40.49], [-73.69, 40.92]];
const fallback: StyleSpecification = {
  version: 8, sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': palette.background } }],
};
const tint = interpolateRgb(palette.scale, palette.highlight);
const noEdges: Edge[] = [];
const noLanes: Point[][] = [];
type Point = [number, number];
type Flow = { edge: Edge; value: number; path: Point[]; lanes: Point[][] };
export type StoryZoneIntensity = { departure: number | null; within: number | null };
type Hover = { x: number; y: number; edge?: Edge; zone?: number };

function schematicCurve(a: Point, b: Point, curvature = .24): Point[] {
  const longitude = (b[0] - a[0]) * .76;
  const latitude = b[1] - a[1];
  const midpoint: Point = [(a[0] + b[0]) / 2 - latitude * curvature / .76, (a[1] + b[1]) / 2 + longitude * curvature];
  return Array.from({ length: 41 }, (_, i) => {
    const t = i / 40;
    const rest = 1 - t;
    return [rest * rest * a[0] + 2 * rest * t * midpoint[0] + t * t * b[0],
      rest * rest * a[1] + 2 * rest * t * midpoint[1] + t * t * b[1]];
  });
}

function bundleLanes(a: Point, b: Point, share: number) {
  const strength = Math.min(1, Math.sqrt(share / 6));
  const pairs = 1 + Math.round(strength * 4);
  const spread = .045 + strength * .17;
  return Array.from({ length: pairs * 2 + 1 }, (_, lane) =>
    schematicCurve(a, b, .24 + (lane / pairs - 1) * spread));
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

const storyMap = {
  background: palette.background,
  zoneFill: '#7898b3',
  zoneOutline: '#8195aa',
  selectedZone: palette.highlight,
  selectedFlow: [173, 220, 255, 255] as Color,
  selectedFill: [173, 220, 255, 120] as Color,
  direction: [211, 237, 255] as const,
};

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
    paint: { 'fill-color': storyMap.background, 'fill-opacity': .47, 'fill-antialias': false } });
}

function styleBasemap(map: LibreMap) {
  const paint = (id: string, property: Parameters<LibreMap['setPaintProperty']>[1], value: string | number) => {
    if (map.getLayer(id)) map.setPaintProperty(id, property, value);
  };
  paint('background', 'background-color', '#191f27');
  paint('water', 'fill-color', storyMap.background);
  paint('landuse_residential', 'fill-color', '#1b222b');
  paint('landuse_park', 'fill-color', '#222d39');
  paint('landcover_wood', 'fill-color', '#202a35');
  paint('building', 'fill-color', '#27313c');
  paint('building', 'fill-outline-color', '#364352');
  paint('highway_minor', 'line-color', '#354351');
  paint('highway_major_inner', 'line-color', '#465565');
  paint('highway_motorway_inner', 'line-color', '#526173');
  paint('highway_motorway_casing', 'line-color', '#2a3440');
  paint('highway_major_casing', 'line-color', '#28323e');
  paint('highway_major_subtle', 'line-color', '#3b4959');
  paint('highway_motorway_casing', 'line-opacity', .38);
  paint('highway_major_casing', 'line-opacity', .43);
  paint('highway_major_subtle', 'line-opacity', .56);
  paint('water_name', 'text-color', '#8291a5');
  for (const layer of map.getStyle().layers) {
    if (layer.type !== 'symbol' || !layer.id.startsWith('place_')) continue;
    if (layer.layout?.['icon-image']) map.setLayoutProperty(layer.id, 'icon-image', undefined);
    const local = ['place_other', 'place_suburb', 'place_village'].includes(layer.id);
    paint(layer.id, 'text-color', local ? '#8490a0' : palette.secondary);
    paint(layer.id, 'text-halo-color', '#151c25');
  }
  if (map.getSource('openmaptiles')) {
    const label = map.getStyle().layers.find(layer => layer.type === 'symbol')?.id;
    map.addLayer({
      id: 'nyc-bridges', type: 'line', source: 'openmaptiles', 'source-layer': 'transportation', minzoom: 10,
      filter: ['all', ['==', ['get', 'brunnel'], 'bridge'], ['match', ['get', 'class'],
        ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor'], true, false]],
      paint: { 'line-color': '#66798e', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1, 15, 3], 'line-opacity': .8 },
    }, label);
    map.addLayer({
      id: 'nyc-place-labels', type: 'symbol', source: 'openmaptiles', 'source-layer': 'place', minzoom: 9,
      filter: ['match', ['get', 'name'], ['Manhattan', 'Brooklyn', 'Queens', 'The Bronx', 'Bronx', 'Staten Island'], true, false],
      layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 13, 'text-padding': 5 },
      paint: { 'text-color': '#b7c7dc', 'text-halo-color': storyMap.background, 'text-halo-width': 1.5 },
    });
    map.addLayer({
      id: 'nyc-park-labels', type: 'symbol', source: 'openmaptiles', 'source-layer': 'poi', minzoom: 11,
      filter: ['match', ['get', 'name'], ['Central Park', 'Prospect Park', 'Flushing Meadows–Corona Park',
        'Pelham Bay Park', 'Forest Park', 'Van Cortlandt Park'], true, false],
      layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 11 },
      paint: { 'text-color': '#94a7be', 'text-halo-color': storyMap.background, 'text-halo-width': 1.5 },
    });
  }
}

export default function MapGraphic({
  boundary, edges = noEdges, base = 0, metric = 'share', scale = 100, origin = 0, destination = 0,
  onZone, label, limit = 48, compact = false, running = false, color = palette.highlight, zones,
  zoneMetric = 'offPeak', onEdge, primary = false, children, selected, onCamera, camera, story = false, highlight = 0,
  focusZone = 0, particleBase = 0, zoneDetail, modeFlows, storyIntensity, restrictedModeLayers = false, storyVisualBase = 0,
}: {
  boundary: Boundary; edges?: Edge[]; base?: number; metric?: FlowMetric; scale?: number;
  origin?: number; destination?: number; onZone?: (zone: number) => void;
  label: string; limit?: number; compact?: boolean; running?: boolean; color?: string;
  zones?: Record<string, ZoneStats>; zoneMetric?: ZoneMetric; onEdge?: (origin: number, destination: number) => void;
  primary?: boolean; story?: boolean; highlight?: number; children?: React.ReactNode; selected?: [number, number] | null;
  onCamera?: (camera: Camera) => void; camera?: Camera;
  focusZone?: number; particleBase?: number; zoneDetail?: (zone: number) => string; modeFlows?: ModeFlow[];
  storyIntensity?: Record<number, StoryZoneIntensity>; restrictedModeLayers?: boolean; storyVisualBase?: number;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const instance = useRef<LibreMap | null>(null);
  const followBounds = useRef(true);
  const fullSurveyExtent = useRef(false);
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
  const activeBounds = useMemo(() => {
    const extent = new LngLatBounds();
    for (const [lon, lat] of anchors.values()) {
      extent.extend([lon - .027, lat - .023]);
      extent.extend([lon + .027, lat + .023]);
    }
    return extent;
  }, [anchors]);

  const flows = useMemo(() => {
    const modeMass = new Map<string, number>();
    if (restrictedModeLayers) for (const { edge } of modeFlows ?? []) {
      const pair = edge[0] + '/' + edge[1];
      modeMass.set(pair, (modeMass.get(pair) ?? 0) + edge[3]);
    }
    const ranked = edges.filter(edge => (!origin || edge[0] === origin) && (!destination || edge[1] === destination))
      .map(edge => {
        const mass = modeMass.get(edge[0] + '/' + edge[1]);
        return { edge, value: mass === undefined ? flowValue(edge, base, metric) : (storyVisualBase > 0 ? 100 * mass / storyVisualBase : 0) };
      }).sort((a, b) => b.value - a.value);
    const within = ranked.filter(({ edge }) => edge[0] === edge[1]).map(flow =>
      ({ ...flow, path: [anchors.get(flow.edge[0])!], lanes: noLanes }));
    const connections = ranked.filter(({ edge }) => edge[0] !== edge[1]);
    const cross = (story ? connections : connections.slice(0, limit)).reverse().map(flow => {
      const from = anchors.get(flow.edge[0])!;
      const to = anchors.get(flow.edge[1])!;
      return { ...flow, path: schematicCurve(from, to), lanes: story ? bundleLanes(from, to, flow.value) : noLanes };
    });
    return { within, cross };
  }, [edges, origin, destination, anchors, base, metric, limit, story, restrictedModeLayers, modeFlows, storyVisualBase]);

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
    const height = map.getContainer().clientHeight;
    // The default emphasizes the released zone anchors. A separate control fits all polygon boundaries.
    const storyPadding = width <= 760
      ? { top: Math.min(105, height * .24), right: 21, bottom: height * .45, left: 21 }
      : { top: Math.min(87, height * .18), right: 64, bottom: height * .14, left: width * .295 };
    const padding = story ? storyPadding : compact ? 20 : width < 600 ? { top: 42, right: 24, bottom: 32, left: 24 }
      : primary ? { top: 35, right: 205, bottom: 28, left: 140 } : 38;
    map.fitBounds(story && !fullSurveyExtent.current && !activeBounds.isEmpty() ? activeBounds : bounds,
      { padding, maxZoom: 11, duration: reducedRef.current ? 0 : duration });
  }

  useEffect(() => {
    if (!visible) return;
    let map: LibreMap;
    try {
      map = new LibreMap({
        container: container.current!, style: styleUrl, center: [-73.97, 40.71], zoom: 9.8,
        minZoom: 8, maxZoom: 17, attributionControl: false, renderWorldCopies: false,
        dragRotate: false, touchPitch: false, pitchWithRotate: false, cooperativeGestures: true, scrollZoom: !story,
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
      if (!story) map.addControl(new FullscreenControl({ container: stage.current! }), 'top-right');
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
        styleBasemap(map);
        if (story) addSurveyBackdrop(map, points);
      }
      map.addSource('cms-zones', { type: 'geojson', data: boundary });
      const before = map.getStyle().layers.find(layer => layer.type === 'symbol')?.id;
      map.addLayer({ id: 'cms-fill', type: 'fill', source: 'cms-zones',
        paint: { 'fill-color': storyMap.zoneFill, 'fill-opacity': .08 } }, before);
      map.addLayer({ id: 'cms-outline', type: 'line', source: 'cms-zones',
        paint: { 'line-color': storyMap.zoneOutline, 'line-opacity': .59, 'line-width': 1.05 } }, before);
      if (story) {
        map.addLayer({ id: 'cms-within', type: 'line', source: 'cms-zones',
          paint: { 'line-color': palette.highlight, 'line-opacity': 0, 'line-width': 1, 'line-dasharray': [2, 2] } }, before);
        map.addSource('cms-zone-labels', {
          type: 'geojson', data: { type: 'FeatureCollection', features: boundary.features.map(({properties}) => ({
            type: 'Feature', geometry: {type: 'Point', coordinates: properties.anchor}, properties: {name: properties.short},
          })) },
        });
        map.addLayer({ id: 'cms-zone-labels', type: 'symbol', source: 'cms-zone-labels', minzoom: 10.25,
          layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 12, 'text-padding': 8,
            'text-offset': [0, 1.15] },
          paint: { 'text-color': palette.ink, 'text-halo-color': palette.background, 'text-halo-width': 1.75 } });
      }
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
      const picked = overlay.pickObject({ x, y, radius: 4 })?.object?.edge as Edge | undefined;
      const edge = story && picked?.[0] === picked?.[1] ? undefined : picked;
      const zone = edge ? undefined : picked?.[0] ?? zoneAt([x, y]);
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
      if (edge && callbacks.current.onEdge && (!story || edge[0] !== edge[1])) callbacks.current.onEdge(edge[0], edge[1]);
      else {
        const zone = edge?.[0] ?? zoneAt([x, y]);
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
  }, [boundary, visible, primary, compact, story, bounds, points, activeBounds]);

  useEffect(() => {
    const map = instance.current;
    if (!map || !camera) return;
    const center = map.getCenter();
    if (Math.abs(map.getZoom() - camera.zoom) < 1e-6 && Math.abs(center.lng - camera.center[0]) < 1e-6
      && Math.abs(center.lat - camera.center[1]) < 1e-6) return;
    map.jumpTo(camera);
  }, [camera, visible]);

  const outlineOrigin = story && selected ? selected[0] : origin;
  const outlineDestination = story && selected ? selected[1] : destination;
  useEffect(() => {
    const map = instance.current;
    if (!ready || !map?.getLayer('cms-fill')) return;
    const fill = zones ? boundary.features.reduceRight<string | ExpressionSpecification>((previous, { properties }) => {
      const stats = zones[properties.id];
      return stats ? ['case', ['==', ['get', 'id'], properties.id],
        tint(stats[zoneMetricIndex[zoneMetric]] / stats[1]), previous] : previous;
    }, palette.scale) : storyMap.zoneFill;
    const selectedZone: ExpressionSpecification = ['any', ...[outlineOrigin, outlineDestination, focusZone, highlight]
      .map((id): ExpressionSpecification => ['==', ['get', 'id'], id])] as ExpressionSpecification;
    if (story && storyIntensity && map.getLayer('cms-within')) {
      const zoneValue = (key: keyof StoryZoneIntensity, convert: (number: number) => number, fallback: number) =>
        boundary.features.reduceRight<number | ExpressionSpecification>((previous, { properties }) => {
          const value = storyIntensity[properties.id]?.[key];
          return value === undefined || value === null ? previous
            : ['case', ['==', ['get', 'id'], properties.id], convert(value), previous];
        }, fallback);
      map.setPaintProperty('cms-fill', 'fill-color', palette.highlight);
      map.setPaintProperty('cms-fill', 'fill-opacity', zoneValue('departure', value => .045 + .31 * Math.sqrt(Math.min(value / 20, 1)), .025));
      map.setPaintProperty('cms-within', 'line-opacity', zoneValue('within', value => .18 + .44 * Math.sqrt(Math.min(value / 15, 1)), 0));
      map.setPaintProperty('cms-within', 'line-width', zoneValue('within', value => 1 + 1.9 * Math.sqrt(Math.min(value / 15, 1)), 1));
    } else {
      map.setPaintProperty('cms-fill', 'fill-color', fill);
      map.setPaintProperty('cms-fill', 'fill-opacity', zones ? .62 : ['case', selectedZone, .19, .075]);
    }
    map.setPaintProperty('cms-outline', 'line-color', ['case', selectedZone, storyMap.selectedZone, storyMap.zoneOutline]);
    map.setPaintProperty('cms-outline', 'line-width', ['case', selectedZone, 2.2, 1.05]);
  }, [ready, boundary, zones, zoneMetric, outlineOrigin, outlineDestination, focusZone, highlight, story, storyIntensity]);

  const currentHover = hover?.edge && edges.includes(hover.edge) ? hover.edge : undefined;
  const hoveredPair = currentHover ? currentHover[0] + '/' + currentHover[1] : '';
  const activePair = selected?.join('/') || (!focusZone ? hoveredPair : '');
  const isFocused = Boolean(activePair || focusZone);
  useEffect(() => {
    const overlay = deck.current;
    if (!overlay || !ready) return;
    const rgb = parseColor(color)!.rgb();
    const normal: Color = [rgb.r, rgb.g, rgb.b, story ? 112 : 180];
    const accent = storyMap.selectedFlow;
    const selectedFill = storyMap.selectedFill;
    const direction = storyMap.direction;
    const isActive = (flow: Flow) => activePair ? flow.edge[0] + '/' + flow.edge[1] === activePair
      : focusZone !== 0 && (flow.edge[0] === focusZone || flow.edge[1] === focusZone);
    const lineColor = (flow: Flow): Color => isActive(flow) ? accent : isFocused ? [rgb.r, rgb.g, rgb.b, story ? 29 : 85] : normal;
    const width = (flow: Flow) => story ? Math.min(2.2, .55 + 8 * Math.sqrt(flow.value / scale))
      : (smallMap ? 95 : 124) * flow.value / scale;
    const radius = (flow: Flow) => (story ? (smallMap ? 21 : 34) : smallMap ? 35 : 53) * Math.sqrt(flow.value / scale);
    const strands = story ? flows.cross.flatMap(flow => flow.lanes.filter((_, i) => i !== Math.floor(flow.lanes.length / 2))
      .map(path => ({ flow, edge: flow.edge, path }))) : [];
    const layers: Layer[] = [
      ...(story ? [new PathLayer<(typeof strands)[number]>({
        id: 'schematic-flow-bundles', data: strands, getPath: strand => strand.path, pickable: true,
        getColor: ({ flow }) => [rgb.r, rgb.g, rgb.b, isActive(flow) ? 102 : isFocused ? 15
          : 29 + 32 * Math.sqrt(Math.min(flow.value / 6, 1))],
        getWidth: smallMap ? .65 : .8, widthUnits: 'pixels', capRounded: true, jointRounded: true,
        updateTriggers: { getColor: [activePair, focusZone, color] },
      })] : []),
      new PathLayer<Flow>({
        id: 'cross-zone-flows', data: flows.cross, pickable: true, getPath: flow => flow.path,
        getColor: lineColor, getWidth: width, widthUnits: 'pixels', widthMinPixels: story ? .75 : .6,
        capRounded: true, jointRounded: true, updateTriggers: { getColor: [activePair, focusZone, color], getWidth: scale },
        transitions: reduced ? {} : { getWidth: 190 },
      }),
      ...(!story ? [new PathLayer<Flow>({
        id: 'flow-direction-marks', data: flows.cross, getPath: flow => directionMark(flow.path),
        getColor: lineColor, getWidth: 1.3, widthUnits: 'pixels', capRounded: true,
        updateTriggers: { getColor: [activePair, color] },
      })] : []),
      new ScatterplotLayer<Flow>({
        id: 'within-zone-circles', data: flows.within, pickable: true, getPosition: flow => flow.path[0],
        getRadius: radius, radiusUnits: 'pixels', getFillColor: flow => isActive(flow) ? selectedFill : [rgb.r, rgb.g, rgb.b, story ? (isFocused ? 12 : 36) : 77],
        getLineColor: lineColor, stroked: true, lineWidthUnits: 'pixels', getLineWidth: story ? 1.8 : 1.6,
        updateTriggers: { getRadius: scale, getFillColor: [activePair, focusZone, color], getLineColor: [activePair, focusZone, color] },
        transitions: reduced ? {} : { getRadius: 190 },
      }),
    ];
    let animation = 0;
    let lastFrame = -Infinity;
    const animate = running && inView && !reduced && flows.cross.length > 0;
    const budget = smallMap ? 780 : 1650;
    const paths = new Map(flows.cross.map(flow => [flow.edge[0] + '/' + flow.edge[1], flow]));
    const categories = modeFlows ? modeFlows.flatMap(({ edge, color: modeColor }) => {
      const flow = paths.get(edge[0] + '/' + edge[1]);
      if (!flow) return [];
      const pigment = parseColor(modeColor)!.rgb();
      return [{ flow, mass: edge[3], pigment: [pigment.r, pigment.g, pigment.b] }];
    }) : flows.cross.map(flow => ({ flow, mass: flow.edge[3], pigment: direction }));
    const particles = animate ? categories.flatMap(({ flow, mass, pigment }, category) => {
      const count = story ? Math.floor(budget * mass / Math.max(particleBase, 1)) : 2;
      const offset = (flow.edge[0] * 13 + flow.edge[1] * 7 + category * 11) % 23 / 23;
      return Array.from({ length: count }, (_, i) => ({
        flow, pigment, path: story ? flow.lanes[(i + category) % flow.lanes.length] : flow.path, offset: offset + i / count, alpha: isFocused && !isActive(flow) ? 44 : story ? 207 : 245,
      }));
    }) : [];
    const trailSamples = story ? 3 : 1;
    const pointsLength = particles.length * trailSamples;
    const positions = new Float64Array(2 * pointsLength);
    const fills = new Uint8Array(4 * pointsLength);
    const radii = new Float32Array(pointsLength);
    for (let i = 0; i < particles.length; i += 1) for (let trail = 0; trail < trailSamples; trail += 1) {
      const slot = i * trailSamples + trail;
      fills.set(particles[i].pigment, slot * 4);
      radii[slot] = story ? (smallMap ? 1.05 : 1.25) - .14 * trail : 1.5;
    }
    stage.current!.dataset.particleCount = String(particles.length);
    stage.current!.dataset.bundleStrands = String(strands.length);
    stage.current!.dataset.trailPoints = String(pointsLength - particles.length);
    const renderStats = stage.current!;
    function draw(time: number) {
      if (time - lastFrame >= 32) {
        const start = performance.now();
        for (let i = 0; i < particles.length; i += 1) {
          const { path, offset, alpha } = particles[i];
          const head = (time / (story ? 4100 : 2200) + offset) % 1;
          for (let trail = 0; trail < trailSamples; trail += 1) {
            const slot = i * trailSamples + trail;
            const phase = Math.max(0, head - trail * .018);
            const position = phase * (path.length - 1);
            const index = Math.floor(position);
            const fraction = position - index;
            const x = path[index];
            const y = path[Math.min(index + 1, path.length - 1)];
            positions[slot * 2] = x[0] + (y[0] - x[0]) * fraction;
            positions[slot * 2 + 1] = x[1] + (y[1] - x[1]) * fraction;
            fills[slot * 4 + 3] = alpha * Math.min(1, phase * 9, (1 - phase) * 9) * (trail === 0 ? 1 : trail === 1 ? .38 : .16);
          }
        }
        overlay!.setProps({ layers: [...layers, new ScatterplotLayer({
          id: 'directional-flow-highlights',
          data: { length: pointsLength, attributes: {
            getPosition: { value: positions, size: 2 }, getFillColor: { value: fills, size: 4 }, getRadius: { value: radii, size: 1 },
          } },
          radiusUnits: 'pixels',
        })] });
        renderStats.dataset.particleUpdateMs = (performance.now() - start).toFixed(2);
        lastFrame = time;
      }
      animation = requestAnimationFrame(draw);
    }
    overlay.setProps({ layers });
    if (particles.length) animation = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(animation);
  }, [ready, flows, scale, color, activePair, focusZone, isFocused, running, inView, reduced, story, smallMap, particleBase, modeFlows]);

  const hoverEdge = currentHover;
  const attribution = <span className="basemap-attribution">
    <a href="https://openfreemap.org/" target="_blank" rel="noreferrer">OpenFreeMap</a>{' · '}
    <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">© OpenMapTiles</a>{' · '}
    <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>
  </span>;
  return <div ref={stage} className={'geo-map' + (compact ? ' compact-map' : '') + (primary ? ' interactive-map' : '') + (story ? ' story-map' : '')}
    role="group" aria-label={label} data-basemap={tileStatus} data-cross-flows={flows.cross.length}
    data-within-flows={flows.within.length} data-flow-motion={running && inView && !reduced}
    data-focus-zone={focusZone || undefined} data-selected-pair={selected?.join('/')}
    data-shaded-zones={storyIntensity ? Object.values(storyIntensity).filter(zone => zone.departure !== null).length : undefined}
    data-within-outlines={storyIntensity ? Object.values(storyIntensity).filter(zone => zone.within !== null).length : undefined}>
    <div ref={container} className="map-viewport" />
    {primary && ready && <div className="map-navigation">
      <button type="button" onClick={() => { fullSurveyExtent.current = false; followBounds.current = true; fit(400); }}>Fit NYC</button>
      {story && <button type="button" onClick={() => { fullSurveyExtent.current = true; followBounds.current = true; fit(400); }}>All boundaries</button>}
      {!story && <button type="button" onClick={() => instance.current?.easeTo({
        center: [-73.968, 40.72], zoom: 10.45, bearing: 0, pitch: 0, duration: reduced ? 0 : 400,
      })}>Reset view</button>}
    </div>}
    {children}
    {noWebGL ? <p className="basemap-status" role="status">{story
      ? 'The map requires WebGL. The departure timeline remains available.'
      : 'Interactive maps require WebGL. The ranking and data tables are available below.'}</p>
      : visible && tileStatus === 'unavailable' ? <p className="basemap-status" role="status">Street tiles are unavailable. Survey overlays use the same released aggregates.</p> : null}
    {hover && (hoverEdge || hover.zone) && <div className="map-tooltip" style={{ left: hover.x, top: hover.y }}>
      {hoverEdge ? <><strong>{names.get(hoverEdge[0])}{hoverEdge[0] !== hoverEdge[1] ? ' → ' + names.get(hoverEdge[1]) : ' · within zone'}</strong>
        <span>{metric === 'share' ? pct(flowValue(hoverEdge, base, metric)) + ' of departures' : integer(hoverEdge[2]) + ' observations'}
          {' · '}{integer(hoverEdge[4])} respondents</span>
        {story && <span>{integer(Math.round(hoverEdge[3]))} in citywide Trip weights · full selected hour as share base</span>}</> :
        <><strong>{names.get(hover.zone!)}</strong>{zoneDetail && <span>{zoneDetail(hover.zone!)}</span>}</>}
    </div>}
    {attribution}
  </div>;
}

export type Camera = { center: Point; zoom: number };
