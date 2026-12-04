import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { interpolateRgb } from 'd3';
import { ChartTable, Clock, type Curve } from './charts';
import { colors, dayNames, fmtHour, focusGroups, hourShares, hours, integer, pct, peak, percent, rollup, shareAt, sum,
  type Day, type MobilityData } from './data';
import { geoFetch, netNote, type Boundary, type Edge, type GeoBundle } from './geo-data';
import './story.css';

const MapGraphic = lazy(() => import('./geo-map'));
const emptyEdges: Edge[] = [];
const transit = 'Public transit';
const vehicle = 'Private vehicle';

type Scene = {
  id: string; nav: string; kicker: string; title: string; hour: number; day: Day;
  layers: 'zones' | 'within' | 'flows'; mode?: string; employment?: string; highlight?: number; comparison?: 'modes' | 'days';
};

const scenes: Scene[] = [
  { id: 'story', nav: 'Introduction', kicker: 'NYC DOT · 2024 Citywide Mobility Survey',
    title: 'A Day in New York', hour: 0, day: 'Weekday', layers: 'zones' },
  { id: 'story-midnight', nav: 'Midnight', kicker: '00:00 ET · Weekday',
    title: 'The day starts quietly', hour: 0, day: 'Weekday', layers: 'within' },
  { id: 'story-morning', nav: 'Morning rush', kicker: '07:00–09:59 ET · Weekday',
    title: 'The morning builds', hour: 8, day: 'Weekday', layers: 'flows', highlight: 8 },
  { id: 'story-midday', nav: 'Midday', kicker: '10:00–15:59 ET · Employment',
    title: 'Beyond the 9-to-5', hour: 12, day: 'Weekday', layers: 'flows', employment: focusGroups.noSeek },
  { id: 'story-evening', nav: 'Evening rush', kicker: '16:00–18:59 ET · Transportation modes',
    title: 'Two modes, two peaks', hour: 17, day: 'All', layers: 'flows', mode: transit, comparison: 'modes' },
  { id: 'story-weekend', nav: 'Weekend', kicker: '15:00 ET · Weekend',
    title: 'The weekend shifts earlier', hour: 15, day: 'Weekend', layers: 'flows', comparison: 'days' },
  { id: 'story-conclusion', nav: 'Conclusion', kicker: 'One city. Many schedules.',
    title: 'Whose rush hour?', hour: 17, day: 'Weekday', layers: 'flows', comparison: 'days' },
];

const modeColor = (mode: number, label: string) =>
  interpolateRgb(colors.modes[mode], label === transit ? '#c1eaff' : '#faf4d9')(.55);
const weekdayColor = '#c8e6a5';
const weekendColor = '#ffd298';

function profile(data: MobilityData, scene: Scene) {
  const day = data.published[scene.day];
  if (scene.employment) return rollup(day.filters[scene.employment], (1 << data.modes.length) - 1);
  return scene.mode ? day.modes[data.modes.findIndex(mode => mode.label === scene.mode)] : day.overall;
}

function storyCurves(data: MobilityData, scene: Scene): Curve[] {
  if (scene.comparison === 'days') return (['Weekday', 'Weekend'] as const).map(day => ({
    label: day, values: hourShares(data.published[day].overall),
    color: day === 'Weekday' ? weekdayColor : weekendColor, dashed: day === 'Weekend',
  }));
  if (scene.comparison === 'modes') return [transit, vehicle].map(label => {
    const mode = data.modes.findIndex(item => item.label === label);
    return { label, values: hourShares(data.published.All.modes[mode]), color: modeColor(mode, label), dashed: label === vehicle };
  });
  return [{ label: scene.employment ?? dayNames[scene.day], values: hourShares(profile(data, scene)), color: weekdayColor }];
}

function Copy({ index, data }: { index: number; data: MobilityData }) {
  const weekday = data.published.Weekday.overall;
  const weekend = data.published.Weekend.overall;
  const morning = data.windows.standard.am;
  const afternoon = data.windows.standard.pm;
  const midday = hours.slice(10, 16);
  const off = hours.filter(hour => !morning.includes(hour) && !afternoon.includes(hour));
  const group = (name: string) => rollup(data.published.Weekday.filters[name], (1 << data.modes.length) - 1);
  const gap = shareAt(group(focusGroups.noSeek), off)! - shareAt(group(focusGroups.full), off)!;
  const allMode = (name: string) => data.published.All.modes[data.modes.findIndex(mode => mode.label === name)];
  switch (index) {
    case 0: return <>
      <p className="story-deck">Does everyone in New York City experience the same rush hour?</p>
      <p>Follow a 24-hour profile of departures by surveyed adult New Yorkers. NYC DOT collected the diaries from May 6 to June 22, 2024.</p>
      <p className="story-source">{integer(sum(data.published.All.overall.counts))} published Trip records, weighted for analysis. The hours summarize many diary days.</p>
    </>;
    case 1: return <>
      <strong className="story-stat">{pct(shareAt(weekday, [0]))}</strong>
      <p>of weighted weekday departures occur from midnight to 00:59. Each circle shows released departures that begin and end in the same survey zone.</p>
    </>;
    case 2: return <>
      <strong className="story-stat">{pct(shareAt(weekday, morning))}</strong>
      <p>of weighted weekday departures fall in the morning rush. At the 08:00 morning peak, Manhattan Core has the largest released within-zone share.</p>
    </>;
    case 3: return <>
      <strong className="story-stat">{gap.toFixed(1)} <small>points</small></strong>
      <p>On weekdays, the off-peak share is this much higher for people who are out of work and not seeking work than for full-time workers. The map shows the first group at noon. Off-peak includes midday and every other hour outside both rush windows.</p>
      <a className="story-text-link" href="#work">See the employment comparison</a>
    </>;
    case 4: return <>
      <strong className="story-stat">{peak(allMode(transit))} <small>vs.</small> {peak(allMode(vehicle))}</strong>
      <p>Public transit departures peak at 17:00 across all surveyed days, while private vehicle departures peak at 14:00. The map shows public transit at the selected hour.</p>
    </>;
    case 5: return <>
      <strong className="story-stat">{pct(shareAt(weekend, midday))}</strong>
      <p>of weekend weighted departures fall between 10:00 and 15:59, compared with {pct(shareAt(weekday, midday))} on weekdays. The weekend daily peak is at 15:00.</p>
    </>;
    default: return <>
      <p className="story-deck">New York has no single rush hour.</p>
      <p>The hour with the most departures depends on the day, how people travel, and whose schedule we look at. Choose a group or hour in Explore to see those differences for yourself.</p>
      <a className="button primary" href="#explore">Explore the data</a>
    </>;
  }
}

function Timeline({ data, scene, hour, color, playing, onHour, onPlay, onReset }: {
  data: MobilityData; scene: Scene; hour: number; color: string; playing: boolean;
  onHour: (hour: number) => void; onPlay: () => void; onReset: () => void;
}) {
  const curves = useMemo(() => storyCurves(data, scene), [data, scene]);
  const selected = scene.mode ?? scene.employment ?? dayNames[scene.day];
  const clockProfile = useMemo(() => profile(data, scene), [data, scene]);
  const x = (h: number) => (h + .5) * 20;
  const y = (share: number) => 51 - share * 51 / 12;
  return <section className="story-timeline" aria-label="Mobility Clock" data-hour={hour}>
    <div className="story-clock">
      <Clock profile={clockProfile} rush={data.windows.standard} hour={hour} day={selected}
        onHour={onHour} compact barColor={color} />
    </div>
    <div className="story-comparison">
      <div className="story-time-head">
        <h3>Mobility Clock</h3>
        <div className="story-transport">
          {scene.layers !== 'zones' && <button type="button" onClick={onPlay}>{playing ? 'Pause' : 'Play'}</button>}
          <button type="button" onClick={onReset}>Reset hour</button>
        </div>
      </div>
      <output className="sr-only" aria-live="off">{fmtHour(hour)}</output>
      <div className="story-trace">
        <svg viewBox="0 0 480 54" preserveAspectRatio="none" aria-hidden="true">
          {[data.windows.standard.am, data.windows.standard.pm].map(range =>
            <rect key={range[0]} x={range[0] * 20} y={0} width={range.length * 20} height={54} fill="#324d40" />)}
          {curves.map(curve => <polyline key={curve.label} points={curve.values.map((share, h) => x(h) + ',' + y(share)).join(' ')}
            fill="none" stroke={curve.color} strokeDasharray={curve.dashed ? '5 4' : undefined} strokeWidth={2} vectorEffect="non-scaling-stroke" />)}
          <line x1={x(hour)} x2={x(hour)} y1={0} y2={54} stroke="#fff3cf" strokeWidth={1.4} vectorEffect="non-scaling-stroke" />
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
  const steps = useRef<HTMLElement[]>([]);
  const stage = useRef<HTMLElement>(null);
  const scene = scenes[index];
  const hour = override?.index === index ? override.hour : scene.hour;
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
    const mobile = matchMedia('(max-width: 760px)');
    let frame = 0;
    const sync = () => {
      frame = 0;
      const line = innerHeight * (mobile.matches ? .78 : .53);
      let next = 0;
      for (let i = 1; i < steps.current.length; i += 1) {
        if (steps.current[i].getBoundingClientRect().top > line) break;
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

  const mode = scene.mode ? data.modes.findIndex(item => item.label === scene.mode) : -1;
  const group = scene.employment ? geography?.bundle.employment.indexOf(scene.employment) : 0;
  const frame = geography?.bundle.profiles[scene.day][mode + '/' + group]?.hours[hour];
  const edges = useMemo(() => {
    if (!frame || scene.layers === 'zones') return emptyEdges;
    return scene.layers === 'within' ? frame[1].filter(edge => edge[0] === edge[1]) : frame[1];
  }, [frame, scene.layers]);
  const color = mode >= 0 ? modeColor(mode, data.modes[mode].label) : scene.day === 'Weekend' ? weekendColor : weekdayColor;
  const highlight = hour === scene.hour ? scene.highlight : undefined;
  const annotation = scene.layers === 'zones' ? '12 survey zones'
    : [dayNames[scene.day], scene.mode ?? scene.employment ?? (highlight ? 'Manhattan Core outlined' : null)].filter(Boolean).join(' · ');

  return <div id="story" className="story wrap" data-scene={scene.id}>
    <figure ref={stage} className="story-stage" aria-label="Map and coordinated departure timeline">
      <div className="story-stage-head">
        <span>New York City</span>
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
      <div className="story-map-slot">
        {geography ? <Suspense fallback={<p className="story-map-status" role="status">Loading NYC map…</p>}>
          <MapGraphic boundary={geography.boundary} label="NYC survey geography and released aggregate departures"
            edges={edges} base={frame?.[0][1]} color={color} running={playing} highlight={highlight} primary story>
            <div className="story-map-note">{annotation}</div>
          </MapGraphic>
        </Suspense> : <p className="story-map-status" role={error ? 'alert' : 'status'}>
          {error ? <>Survey geography could not load. <button type="button" onClick={() => { setError(false); setRetry(retry + 1); }}>Retry</button></>
            : 'Loading NYC map…'}
        </p>}
      </div>
      <Timeline data={data} scene={scene} hour={hour} color={color} playing={playing}
        onHour={value => { setPlayIndex(null); setOverride({ index, hour: value }); }}
        onPlay={() => {
          if (playing) setPlayIndex(null);
          else {
            if (hour === 23) setOverride({ index, hour: 0 });
            setPlayIndex(index);
          }
        }}
        onReset={() => { setPlayIndex(null); setOverride(null); }} />
      <figcaption className="story-legend">
        {scene.layers === 'zones' ? <span>Survey zone boundaries</span> : <>
          {scene.layers === 'flows' && <span>↗ Schematic zone-to-zone flows</span>}<span>○ Within zone</span>
        </>}
        {frame && frame[0][1] > 0 && <span className="story-outside"
          title={integer(frame[0][5]) + ' observed records with at least one endpoint outside NYC. Included in the weighted departure base.'}>
          {pct(percent(frame[0][9], frame[0][1]))} outside NYC <span className="sr-only">at one or both endpoints, weighted share</span>
        </span>}
      </figcaption>
    </figure>
    <div className="story-steps">
      {scenes.map((item, i) => {
        const Heading = i === 0 ? 'h1' : 'h2';
        return <article ref={node => { if (node) steps.current[i] = node; }} key={item.id} id={i === 0 ? 'story-intro' : item.id}
          className="story-step" aria-current={i === index ? 'step' : undefined} aria-labelledby={item.id + '-title'}>
          <div className="story-copy">
            <p className="eyebrow">{item.kicker}</p>
            <Heading id={item.id + '-title'} tabIndex={-1}>{item.title}{i === 0 && <em>.</em>}</Heading>
            <Copy index={i} data={data} />
            {i === 0 && <a className="story-text-link" href="#story-midnight">Follow the day ↓</a>}
            {i === 6 && <details className="story-map-context">
              <summary>How to read the map</summary>
              <p>{netNote} The map shows released connections only. Circles and curves encode shares of weighted departures at the same hour. The outside-NYC share includes departures with at least one endpoint outside the city. That activity stays in the denominator.</p>
              {frame && <p>{pct(percent(frame[0][3] + frame[0][4], frame[0][0]))} of observations in the current view have both endpoints mapped.</p>}
              <ChartTable curves={storyCurves(data, scene)} label="Current timeline values" />
            </details>}
          </div>
        </article>;
      })}
    </div>
  </div>;
}
