import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { ChartTable, Clock, type Curve } from './charts';
import { dayNames, fmtHour, focusGroups, hourShares, hours, integer, pct, peak, percent, rollup, shareAt, sum,
  type Day, type MobilityData } from './data';
import { geoFetch, netNote, type Boundary, type Edge, type GeoBundle } from './geo-data';
import './story.css';
import { colors, palette } from './theme';
import { ModeShare, type ModeAnalysis, type ModeBreakdown, type ModeFlow } from './mode-visuals';
import StoryMapDetails, { type MapSelection, weight, zoneTotals } from './story-map-details';
import type { StoryZoneIntensity } from './geo-map';

const MapGraphic = lazy(() => import('./geo-map'));
const emptyEdges: Edge[] = [];
const transit = 'Public transit';
const vehicle = 'Private vehicle';

type Scene = {
  id: string; nav: string; kicker: string; title: string; hour: number; day: Day;
  layers: 'zones' | 'within' | 'flows'; mode?: string; employment?: string; highlight?: number; comparison?: 'modes' | 'days';
};

const scenes: Scene[] = [
  { id: 'story', nav: 'Introduction', kicker: 'NYC DOT · 2024 Citywide Mobility Survey', title: 'A Day in New York', hour: 0, day: 'Weekday', layers: 'zones', comparison: 'days' },
  { id: 'story-midnight', nav: 'Midnight', kicker: '00:00–00:59 ET · Weekday', title: 'The city quiets', hour: 0, day: 'Weekday', layers: 'within', comparison: 'days' },
  { id: 'story-morning', nav: 'Morning rush', kicker: '07:00–09:59 ET · Weekday', title: 'The morning builds', hour: 8, day: 'Weekday', layers: 'flows', highlight: 8, comparison: 'days' },
  { id: 'story-midday', nav: 'Midday', kicker: '10:00–15:59 ET · Employment', title: 'Different schedules at midday', hour: 12, day: 'Weekday', layers: 'flows', employment: focusGroups.noSeek },
  { id: 'story-evening', nav: 'Evening rush', kicker: '16:00–18:59 ET · Mode', title: 'Two modes, two peaks', hour: 17, day: 'All', layers: 'flows', mode: transit, comparison: 'modes' },
  { id: 'story-night', nav: 'Nighttime', kicker: '19:00–23:59 ET · Weekday', title: 'Travel continues after dark', hour: 22, day: 'Weekday', layers: 'flows', comparison: 'days' },
  { id: 'story-weekend', nav: 'Weekend', kicker: '15:00–15:59 ET · Weekend', title: 'The weekend shifts earlier', hour: 15, day: 'Weekend', layers: 'flows', comparison: 'days' },
  { id: 'story-conclusion', nav: 'Conclusion', kicker: 'Beyond the 9-to-5', title: 'Whose rush hour?', hour: 17, day: 'Weekday', layers: 'flows', comparison: 'days' },
];

const activeSeriesColor = palette.highlight;
const comparisonColor = palette.secondary;
const mapFlowColor = palette.highlight;

function profile(data: MobilityData, scene: Scene) {
  const day = data.published[scene.day];
  if (scene.employment) return rollup(day.filters[scene.employment], (1 << data.modes.length) - 1);
  return scene.mode ? day.modes[data.modes.findIndex(mode => mode.label === scene.mode)] : day.overall;
}

function storyCurves(data: MobilityData, scene: Scene): Curve[] {
  if (scene.comparison === 'days') return (['Weekday', 'Weekend'] as const).map(day => ({
    label: day, values: hourShares(data.published[day].overall),
    color: day === scene.day ? activeSeriesColor : comparisonColor, dashed: day === 'Weekend',
  }));
  if (scene.comparison === 'modes') return [transit, vehicle].map(label => {
    const mode = data.modes.findIndex(item => item.label === label);
    return { label, values: hourShares(data.published.All.modes[mode]), color: colors.modes[mode], dashed: label === vehicle };
  });
  return [{ label: scene.employment ?? dayNames[scene.day], values: hourShares(profile(data, scene)), color: activeSeriesColor }];
}

function Copy({ scene, data }: { scene: Scene; data: MobilityData }) {
  const weekday = data.published.Weekday.overall;
  const weekend = data.published.Weekend.overall;
  const rush = data.windows.standard;
  const off = hours.filter(hour => !rush.am.includes(hour) && !rush.pm.includes(hour));
  const groupShare = (day: Day, group: string) =>
    shareAt(rollup(data.published[day].filters[group], (1 << data.modes.length) - 1), off);
  const modePeak = (label: string) => peak(data.published.All.modes[data.modes.findIndex(mode => mode.label === label)]);

  switch (scene.id) {
    case 'story': return <>
      <p className="story-deck">Does everyone in New York City experience the same rush hour?</p>
      <p className="story-source">{integer(sum(data.published.All.overall.counts))} published Trip records from {integer(data.published.All.overall.people)} surveyed adults, May 6–June 22, 2024. All times are Eastern.</p>
      <a className="story-text-link" href="#story-midnight">Begin at midnight <span aria-hidden="true">↓</span></a>
    </>;
    case 'story-midnight': return <>
      <strong className="story-stat">{pct(shareAt(weekday, [0]))}</strong>
      <p>of weighted weekday departures occur in the midnight hour. The circles mark released departures that start and end in the same survey zone.</p>
    </>;
    case 'story-morning': return <>
      <strong className="story-stat">{pct(shareAt(weekday, rush.am))}</strong>
      <p>of weighted weekday departures fall within the morning rush. The busiest morning hour is 08:00.</p>
    </>;
    case 'story-midday': return <>
      <strong className="story-stat">{pct(groupShare('Weekday', focusGroups.noSeek))} <small>vs.</small> {pct(groupShare('Weekday', focusGroups.full))}</strong>
      <p>of weighted weekday departures fall outside rush windows for people not employed and not seeking work, compared with full-time workers. The map follows the first group.</p>
      <p className="story-source">Off-peak includes midday and all other hours outside 07:00–09:59 and 16:00–18:59 ET.</p>
    </>;
    case 'story-evening': return <>
      <strong className="story-stat">{modePeak(transit)} <small>vs.</small> {modePeak(vehicle)}</strong>
      <p>Across surveyed days, public transit peaks in the evening and private vehicles peak in the afternoon. The map follows public transit.</p>
    </>;
    case 'story-night': return <>
      <strong className="story-stat">{pct(shareAt(weekday, hours.slice(19)))}</strong>
      <p>of weighted weekday departures occur between 19:00 and 23:59, after the evening rush window has ended.</p>
    </>;
    case 'story-weekend': return <>
      <strong className="story-stat">{pct(shareAt(weekend, hours.slice(10, 16)))}</strong>
      <p>of weighted weekend departures are at midday, compared with {pct(shareAt(weekday, hours.slice(10, 16)))} on weekdays. The exact weekend peak varies across sensitivity scenarios.</p>
      <p className="story-source">Off-peak shares are {pct(shareAt(weekend, off))} on weekends and {pct(shareAt(weekday, off))} on weekdays. The weekend share is higher in all six sensitivity scenarios.</p>
    </>;
    default: return <>
      <p className="story-deck">New York runs on many schedules.</p>
      <p>More than half of weighted weekday departures fall outside traditional rush windows. The busiest hour varies by day, mode, and employment group.</p>
      <div className="story-next"><a href="#explore">Explore the data →</a><a href="#behind">Behind the Data →</a></div>
    </>;
  }
}

function Timeline({ data, scene, hour, playing, onHour, onPlay, onReset, modeMask }: {
  data: MobilityData; scene: Scene; hour: number; playing: boolean; modeMask?: number;
  onHour: (hour: number) => void; onPlay: () => void; onReset: () => void;
}) {
  const cube = data.published[scene.day].filters[scene.employment ?? 'All employment groups'];
  const chosen = modeMask === undefined ? [] : data.modes.filter((_, i) => modeMask & (1 << i));
  const selected = modeMask === undefined ? scene.mode ?? scene.employment ?? dayNames[scene.day]
    : chosen.length === 1 ? chosen[0].label : chosen.length ? 'Selected modes' : 'No modes selected';
  const clockProfile = useMemo(() => modeMask === undefined ? profile(data, scene) : rollup(cube, modeMask), [cube, data, scene, modeMask]);
  const curves = useMemo(() => modeMask === undefined ? storyCurves(data, scene) : sum(clockProfile.mass) > 0
    ? [{ label: selected, values: hourShares(clockProfile), color: chosen.length === 1
      ? colors.modes[data.modes.findIndex(mode => mode.label === selected)] : activeSeriesColor }]
    : [], [clockProfile, data, scene, modeMask, selected, chosen.length]);
  const x = (h: number) => (h + .5) * 20;
  const chartMax = Math.ceil(Math.max(12, ...curves.flatMap(curve => curve.values)) / 4) * 4;
  const y = (share: number) => 51 - share * 49 / chartMax;
  return <section className="story-timeline" aria-label="Mobility Clock" data-hour={hour}>
    <div className="story-clock">
      <Clock profile={clockProfile} rush={data.windows.standard} hour={hour} day={selected}
        onHour={onHour} compact />
    </div>
    <div className="story-comparison">
      <div className="story-time-head">
        <h3>Hourly departures</h3>
        <div className="story-transport">
          {scene.layers !== 'zones' && <button type="button" onClick={onPlay}>{playing ? 'Pause' : 'Play'}</button>}
          <button type="button" onClick={onReset}>Reset hour</button>
        </div>
      </div>
      <p className="story-hour-label">{modeMask === 0 ? 'Select a mode to show departures' : 'Weighted share within each series · Eastern Time'}</p>
      <div className="story-trace">
        <span className="story-axis" aria-hidden="true"><span>{chartMax}%</span><span>0%</span></span>
        <svg viewBox="0 0 480 54" preserveAspectRatio="none" aria-hidden="true">
          {[data.windows.standard.am, data.windows.standard.pm].map(range =>
            <rect key={range[0]} x={range[0] * 20} y={0} width={range.length * 20} height={54} fill="var(--theme-rush)" />)}
          <path d="M0 2H480 M0 51H480" stroke="var(--theme-control)" strokeOpacity=".55" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          {curves.map(curve => <polyline key={curve.label} points={curve.values.map((share, h) => x(h) + ',' + y(share)).join(' ')}
            fill="none" stroke={curve.color} strokeDasharray={curve.dashed ? '5 4' : undefined} strokeWidth={2} vectorEffect="non-scaling-stroke" />)}
          <line className="story-hour-marker" x1={x(0)} x2={x(0)} y1={0} y2={54}
            style={{ transform: `translateX(${hour / 24 * 100}%)` }}
            stroke="var(--theme-active)" strokeWidth={1.4} vectorEffect="non-scaling-stroke" />
        </svg>
        <input type="range" min={0} max={23} value={hour} aria-label="Story departure hour"
          aria-valuetext={fmtHour(hour) + ' Eastern Time'} onChange={event => onHour(Number(event.currentTarget.value))} />
      </div>
      <div className="story-ticks" aria-hidden="true"><span>00</span><span>06</span><span>12</span><span>18</span><span>23</span></div>
      <div className="story-series" aria-label="Weighted share within each group at the selected hour">
        {curves.map(curve => <span key={curve.label} className={curve.label === selected ? 'active' : undefined}>
          <i style={{ borderColor: curve.color, borderTopStyle: curve.dashed ? 'dashed' : 'solid' }} />
          {curve.label} <b>{pct(curve.values[hour])}</b>
        </span>)}
      </div>
      <p className="story-rush-note"><i aria-hidden="true" /> Rush windows</p>
    </div>
  </section>;
}

export default function Story({ data }: { data: MobilityData }) {
  const [index, setIndex] = useState(() => Math.max(0, scenes.findIndex(scene => '#' + scene.id === location.hash)));
  const [override, setOverride] = useState<{ index: number; hour: number } | null>(null);
  const [playIndex, setPlayIndex] = useState<number | null>(null);
  const [inView, setInView] = useState(false);
  const [geography, setGeography] = useState<{ boundary: Boundary; bundle: GeoBundle }>();
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [selection, setSelection] = useState<MapSelection | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [motion, setMotion] = useState(true);
  const [modeOverride, setModeOverride] = useState<{ index: number; mask: number } | null>(null);
  const [modeData, setModeData] = useState<ModeAnalysis>();
  const [modeError, setModeError] = useState(false);
  const steps = useRef<HTMLElement[]>([]);
  const stage = useRef<HTMLDivElement>(null);
  const scene = scenes[index];
  const hour = override?.index === index ? override.hour : scene.hour;
  const modeMask = modeOverride?.index === index ? modeOverride.mask : undefined;
  const layers = selection || modeMask !== undefined || (scene.layers === 'zones' && override?.index === index) ? 'flows' : scene.layers;
  const playing = playIndex === index && inView && scene.layers !== 'zones';

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([geoFetch<Boundary>('cms-zones.geojson', controller.signal),
      geoFetch<GeoBundle>('geography-published.json', controller.signal)])
      .then(([boundary, bundle]) => setGeography({ boundary, bundle }))
      .catch(error => { if (error.name !== 'AbortError') setError(true); });
    return () => controller.abort();
  }, [retry]);

  useEffect(() => {
    const controller = new AbortController();
    geoFetch<ModeAnalysis>('mode-analysis.json', controller.signal).then(setModeData)
      .catch(error => { if (error.name !== 'AbortError') setModeError(true); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const mobile = matchMedia('(max-width: 760px)');
    let frame = 0;
    const sync = () => {
      frame = 0;
      const line = innerHeight * (mobile.matches ? .35 : .48);
      let next = 0;
      for (let i = 1; i < steps.current.length; i += 1) {
        const step = steps.current[i];
        if (!step || step.getBoundingClientRect().top > line) break;
        next = i;
      }
      setIndex(next);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(sync); };
    const resize = new ResizeObserver(schedule);
    resize.observe(stage.current!);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, []);

  useEffect(() => {
    setOverride(null);
    setPlayIndex(null);
    setModeOverride(null);
  }, [index]);

  useEffect(() => {
    let intersecting = false;
    const sync = () => {
      const visible = intersecting && !document.hidden;
      setInView(visible);
      if (!visible) setPlayIndex(null);
    };
    const observer = new IntersectionObserver(([entry]) => { intersecting = entry.isIntersecting; sync(); }, { threshold: .1 });
    observer.observe(stage.current!);
    document.addEventListener('visibilitychange', sync);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);

  useEffect(() => {
    if (!playing) return;
    if (hour === 23) {
      setPlayIndex(null);
      return;
    }
    const timer = window.setTimeout(() => setOverride({ index, hour: hour + 1 }), 950);
    return () => clearTimeout(timer);
  }, [hour, index, playing]);

  const allMask = (1 << data.modes.length) - 1;
  const mode = scene.mode ? data.modes.findIndex(item => item.label === scene.mode) : -1;
  const visibleMask = modeMask ?? (mode >= 0 ? 1 << mode : allMask);
  const singleMode = data.modes.findIndex((_, i) => visibleMask === (1 << i));
  const group = scene.employment ? geography?.bundle.employment.indexOf(scene.employment) : 0;
  const dayProfiles = geography?.bundle.profiles[scene.day];
  const allProfile = dayProfiles?.['-1/' + group];
  const geoProfile = singleMode >= 0 ? dayProfiles?.[singleMode + '/' + group] : allProfile;
  const frame = geoProfile?.hours[hour];
  const allFrame = allProfile?.hours[hour];
  const modeFlows = useMemo(() => data.modes.flatMap((_, i): ModeFlow[] => !(visibleMask & (1 << i)) ? []
    : (dayProfiles?.[i + '/' + group]?.hours[hour][1] ?? []).map(edge => ({ edge, color: colors.modes[i] }))),
  [data.modes, visibleMask, dayProfiles, group, hour]);
  const particleBase = useMemo(() => Math.max(1, ...(allProfile?.hours ?? []).map(([, edges]) =>
    edges.reduce((mass, edge) => mass + (edge[0] !== edge[1] ? edge[3] : 0), 0))), [allProfile]);
  const edges = useMemo(() => {
    if (!frame || layers === 'zones') return emptyEdges;
    if (layers === 'within') return frame[1].filter(edge => edge[0] === edge[1]);
    if (modeMask === undefined || modeMask === allMask) return frame[1];
    const releasedPairs = new Set(modeFlows.map(({ edge }) => edge[0] + '/' + edge[1]));
    return frame[1].filter(edge => releasedPairs.has(edge[0] + '/' + edge[1]));
  }, [frame, layers, modeMask, modeFlows, allMask]);
  const highlight = !selection && hour === scene.hour ? scene.highlight : undefined;
  const annotation = layers === 'zones' ? '12 survey zones'
    : [dayNames[scene.day], (modeMask === undefined ? scene.mode : 'Filtered mode layers') ?? scene.employment ?? (highlight ? 'Manhattan Core outlined' : null)].filter(Boolean).join(' · ');
  const focusZone = selection && 'zone' in selection ? selection.zone : 0;
  const pair = selection && 'pair' in selection ? selection.pair : null;
  const scope = [fmtHour(hour) + ' ET', dayNames[scene.day], scene.employment].filter(Boolean).join(' · ');
  const modeProfiles = data.modes.map((_, i) => dayProfiles?.[i + '/' + group]);
  const cityCube = data.published[scene.day].filters[scene.employment ?? 'All employment groups'];
  const cityParts = data.modes.map((_, i) =>
    [cityCube.counts[i][hour], cityCube.mass[i][hour], 0] as const);
  const visualBase = sum(cityParts.map((cell, i) => visibleMask & (1 << i) ? cell[1] : 0));
  const zoneModeRows = modeData?.storyZones[scene.day][group ?? 0];
  const restrictedModeLayers = singleMode < 0 && visibleMask !== allMask;
  const storyIntensity: Record<number, StoryZoneIntensity> | undefined = geography && layers !== 'zones'
    ? Object.fromEntries(geography.boundary.features.map(({ properties: { id } }) => {
      const row = zoneModeRows?.[id + '/' + hour];
      const modeCells = row?.[1].filter((_, i) => visibleMask & (1 << i));
      const departures = !row ? null : visibleMask === allMask ? row[0][1]
        : modeCells?.length && modeCells.every(cell => cell !== null) ? sum(modeCells.map(cell => cell![1])) : null;
      const within = restrictedModeLayers ? sum(modeFlows.filter(({ edge }) => edge[0] === id && edge[1] === id)
        .map(({ edge }) => edge[3])) : edges.find(edge => edge[0] === id && edge[1] === id)?.[3];
      return [id, {
        departure: departures === null ? null : percent(departures, visualBase),
        within: within ? percent(within, visualBase) : null,
      }];
    })) : undefined;
  const cityBreakdown: ModeBreakdown = [[sum(cityParts.map(cell => cell[0])), sum(cityParts.map(cell => cell[1])), 0],
    cityParts.map(cell => [...cell])];
  const odEdge = pair && allFrame?.[1].find(edge => edge[0] === pair[0] && edge[1] === pair[1]);
  const breakdown: ModeBreakdown | undefined = pair ? odEdge ? [[odEdge[2], odEdge[3], odEdge[4]],
    modeProfiles.map(current => {
      const edge = current?.hours[hour][1].find(edge => edge[0] === pair[0] && edge[1] === pair[1]);
      return edge ? [edge[2], edge[3], edge[4]] : null;
    })] : undefined : focusZone ? zoneModeRows?.[focusZone + '/' + hour] : cityBreakdown;
  const modeScope = pair ? 'Selected connection' : focusZone ? 'Departures from selected zone' : 'Resident diary departures';
  const sharePanel = <ModeShare labels={data.modes.map(item => item.label)} breakdown={breakdown} selected={visibleMask}
    scope={scope + ' · ' + modeScope}
    onIsolate={i => setModeOverride({ index, mask: i < 0 ? allMask : 1 << i })}
    onToggle={i => setModeOverride({ index, mask: visibleMask ^ (1 << i) })} />;
  function inspect(value: MapSelection) {
    setSelection(value);
    setInspecting(true);
  }
  function chooseHour(value: number) {
    setPlayIndex(null);
    setOverride({ index, hour: value });
  }

  return <div id="story" className="story" data-scene={scene.id}>
    <div ref={stage} className="story-stage">
      <div className="story-map-slot">
        {geography ? <Suspense fallback={<p className="story-map-status" role="status">Loading NYC map…</p>}>
          <MapGraphic boundary={geography.boundary} label="NYC survey geography and released aggregate departures"
            edges={edges} base={frame?.[0][1]} color={singleMode < 0 ? mapFlowColor : colors.modes[singleMode]}
            running={motion && layers === 'flows'}
            modeFlows={modeFlows} particleBase={particleBase} highlight={highlight} focusZone={focusZone}
            storyIntensity={storyIntensity} restrictedModeLayers={restrictedModeLayers} storyVisualBase={visualBase}
            selected={pair} primary story
            onZone={zone => inspect({ zone })} onEdge={(origin, destination) => inspect({ pair: [origin, destination] })}
            zoneDetail={zone => {
              const total = zoneTotals(frame?.[1] ?? [], zone).total;
              return total ? weight(total) + ' in Trip weights across released connections · ' + fmtHour(hour) + ' ET'
                : 'No released connections at ' + fmtHour(hour) + ' ET';
            }}>
            <div className="story-map-note">{annotation}</div>
          </MapGraphic>
        </Suspense> : <p className="story-map-status" role={error ? 'alert' : 'status'}>
          {error ? <>Survey geography could not load. <button type="button" onClick={() => { setError(false); setRetry(retry + 1); }}>Retry</button></>
            : 'Loading NYC map…'}
        </p>}
      </div>
    </div>
    <div className="story-hud">
      <div className="story-stage-head">
        <span>New York City <b> / </b> {String(index + 1).padStart(2, '0')} of {String(scenes.length).padStart(2, '0')}</span>
        <label><span className="sr-only">Jump to story chapter</span>
          <select value={scene.id} onChange={event => {
            const id = event.currentTarget.value;
            if (location.hash !== '#' + id) location.hash = id;
            else if (id === 'story') window.scrollTo({ top: 0, behavior: 'instant' });
            else document.getElementById(id)?.scrollIntoView({ block: 'start', behavior: 'instant' });
          }}>
            {scenes.map(item => <option key={item.id} value={item.id}>{item.nav}</option>)}
          </select>
        </label>
      </div>
      {geography && frame && geoProfile && dayProfiles && <div className="story-map-inspector">
        <button type="button" aria-expanded={inspecting} onClick={() => {
          if (inspecting) setSelection(null);
          setInspecting(!inspecting);
        }}>{inspecting ? 'Close map details' : 'Inspect the map'}</button>
        {inspecting && <StoryMapDetails boundary={geography.boundary} frame={frame} profile={geoProfile}
          modeProfiles={modeProfiles} modes={data.modes} modeShare={sharePanel}
          hour={hour} onHour={chooseHour} selection={selection} onSelect={setSelection}
          scope={[dayNames[scene.day], singleMode < 0 ? 'All modes' : data.modes[singleMode].label, scene.employment].filter(Boolean).join(' · ')} />}
      </div>}
      {!inspecting && <details className="story-mode-dock">
        <summary>Transportation modes</summary>
        {sharePanel}
      </details>}
      {modeError && inspecting && focusZone > 0 && <p className="sr-only" role="status">Zone mode shares could not load.</p>}
      <div className="story-instruments">
        <Timeline data={data} scene={scene} hour={hour} playing={playing} modeMask={modeMask}
          onHour={chooseHour}
          onPlay={() => {
            if (playing) setPlayIndex(null);
            else {
              if (hour === 23) setOverride({ index, hour: 0 });
              setPlayIndex(index);
            }
          }}
          onReset={() => { setPlayIndex(null); setOverride(null); }} />
        <div className="story-legend">
          {layers === 'zones' ? <span>Survey zone boundaries</span> : <>
            {layers === 'flows' && <>
              <span>Schematic flow bundles · symbolic trails</span>
              {modeMask !== undefined && <button type="button" className="story-motion" onClick={() => setModeOverride(null)}>Reset modes</button>}
              <button className="story-motion story-particle-toggle" type="button" aria-pressed={motion}
                onClick={() => setMotion(value => !value)}>Particle motion</button>
            </>}
            <span className="story-intensity-key"><i aria-hidden="true" />Zone departure share · 0–20%+</span>
            <span className="story-within-key"><i aria-hidden="true" />Released within-zone activity</span>
          </>}
          {frame && frame[0][1] > 0 && <span className="story-outside"
            title={integer(frame[0][5]) + ' observed records with at least one endpoint outside NYC. Included in the weighted departure base.'}>
            {pct(percent(frame[0][9], frame[0][1]))} outside NYC <span className="sr-only">at one or both endpoints, weighted share</span>
          </span>}
        </div>
      </div>
    </div>
    <div className="story-steps">
      {scenes.map((item, i) => {
        const Heading = i === 0 ? 'h1' : 'h2';
        return <article ref={node => { if (node) steps.current[i] = node; }} key={item.id} id={i === 0 ? 'story-intro' : item.id}
          className="story-step" aria-current={i === index ? 'step' : undefined} aria-labelledby={item.id + '-title'}>
          <div className="story-copy">
            <p className="eyebrow">{item.kicker}</p>
            <Heading id={item.id + '-title'} tabIndex={-1}>{item.title}{i === 0 && <em>.</em>}</Heading>
            <Copy scene={item} data={data} />
            {i === scenes.length - 1 && <details className="story-map-context">
              <summary>How to read the map</summary>
              <p>{netNote} Brighter zones account for a larger share of weighted departures in the current hour and filters. A stronger dashed outline marks more released within-zone activity. Blank or muted areas may have no released estimate. Bundle width and intensity rise with released flow share. Particle density tracks independently released mode-specific Trip weights on a fixed scale across hours within a chapter. Trails show direction. Outside-NYC and withheld activity stay in the denominator for shares.</p>

              <ChartTable curves={storyCurves(data, scene)} label="Current timeline values" />
            </details>}
          </div>
        </article>;
      })}
    </div>
  </div>;
}
