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
  { id: 'story', nav: 'Introduction', kicker: 'NYC DOT · 2024 Citywide Mobility Survey', title: 'One city, many schedules', hour: 8, day: 'Weekday', layers: 'zones', comparison: 'days' },
  { id: 'story-weekend', nav: '01 · When', kicker: '01 · When we travel', title: 'The weekend changes the rhythm', hour: 15, day: 'Weekend', layers: 'flows', comparison: 'days' },
  { id: 'story-evening', nav: '02 · How', kicker: '02 · How we travel', title: 'Different modes, different clocks', hour: 17, day: 'All', layers: 'flows', mode: transit, comparison: 'modes' },
  { id: 'story-midday', nav: '03 · Who', kicker: '03 · Who is traveling', title: 'The employment gap nearly disappears on weekends', hour: 12, day: 'Weekday', layers: 'flows', employment: focusGroups.noSeek },
  { id: 'story-conclusion', nav: '04 · Why it matters', kicker: '04 · Why it matters', title: 'Beyond the commute', hour: 17, day: 'Weekday', layers: 'flows', comparison: 'days' },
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
  const off = hours.filter(h => !data.windows.standard.am.includes(h) && !data.windows.standard.pm.includes(h));
  const dayShare = (day: Day) => shareAt(data.published[day].overall, off) ?? 0;
  const groupShare = (day: Day, name: string, mask = (1 << data.modes.length) - 1) => shareAt(rollup(data.published[day].filters[name], mask), off) ?? 0;
  const modes = [transit, 'Walking', vehicle];
  const modeIndex = (name: string) => data.modes.findIndex(m => m.label === name);
  const modeProfile = (name: string) => data.published.All.modes[modeIndex(name)];
  const full = (day: Day) => groupShare(day, focusGroups.full);
  const other = (day: Day) => groupShare(day, focusGroups.noSeek);
  const bars = (rows: {label: string; value: number}[]) => <div className="finding-bars">{rows.map(row => <div key={row.label}><div className="finding-label"><span>{row.label}</span><b>{pct(row.value)}</b></div><div className="finding-track"><span style={{width: row.value + '%'}} /></div></div>)}</div>;
  const y = (v: number) => 170 - (v - 40) * 3.8;
  switch (index) {
    case 0: return <>
      <p className="story-deck">Does everyone in New York City experience the same rush hour?</p>
      <strong className="story-stat">{pct(dayShare('Weekday'))}</strong>
      <p>of weighted weekday departures occur outside traditional rush windows.</p>
      {bars([{label:'Weekday',value:dayShare('Weekday')},{label:'Weekend',value:dayShare('Weekend')}])}
      <p className="story-source">Off-peak means outside 07:00–09:59 and 16:00–18:59 ET. Based on {integer(sum(data.published.All.overall.counts))} published Trip records, May 6–June 22, 2024. Shares describe departure activity, not people.</p>
    </>;
    case 1: return <>
      <strong className="story-stat">+{(dayShare('Weekend')-dayShare('Weekday')).toFixed(1)} <small>pp</small></strong>
      <p>Weekend off-peak share exceeds weekday share. Midday accounts for {pct(shareAt(data.published.Weekend.overall, hours.slice(10,16)))} of weekend departures.</p>
      <svg className="finding-chart" viewBox="0 0 340 190" role="img" aria-label="Hourly weighted departure shares by day type">
        {[0,4,8,12].map(v=><g key={v}><line x1="30" x2="330" y1={150-v*10} y2={150-v*10} stroke="#d8dfda"/><text x="25" y={154-v*10} textAnchor="end">{v}%</text></g>)}
        {[7,16].map(h=><rect key={h} x={30+h*12.5} y="20" width="37.5" height="130" fill="#e1e6df"/>)}
        {(['Weekday','Weekend'] as const).map((day,i)=><polyline key={day} points={hourShares(data.published[day].overall).map((v,h)=>`${30+(h+.5)*12.5},${150-v*10}`).join(' ')} fill="none" stroke={i?'#ad4829':'#14675c'} strokeWidth="2.5"/>)}
        {[0,6,12,18,23].map(h=><text key={h} x={30+(h+.5)*12.5} y="167" textAnchor="middle">{h}</text>)}
        <text x="180" y="184" textAnchor="middle">Departure hour (ET)</text>
      </svg><div className="finding-key"><span>● Weekday</span><span>● Weekend</span></div>
      <p className="story-source">Shaded areas mark rush windows. The exact weekend peak varies across sensitivity scenarios.</p>
    </>;
    case 2: return <>
      <strong className="story-stat">{peak(modeProfile(transit))} <small>vs.</small> {peak(modeProfile(vehicle))}</strong>
      <p>Public transit peaks later than private vehicles in the weighted published records.</p>
      <h3>Off-peak share by mode</h3>{bars(modes.map(label=>({label,value:shareAt(modeProfile(label),off)??0})))}
      <p className="story-source">Three major modes shown; all modes remain available in Explore. The map shows transit at the selected hour.</p>
    </>;
    case 3: return <>
      <strong className="story-stat">{(other('Weekday')-full('Weekday')).toFixed(1)} <small>pp</small></strong>
      <p>Weekday off-peak gap between the two employment groups. On weekends the estimated gap is much smaller and reverses direction.</p>
      <svg className="finding-chart" viewBox="0 0 340 200" role="img" aria-label={`Full-time: ${pct(full('Weekday'))} weekday, ${pct(full('Weekend'))} weekend. Not employed, not seeking: ${pct(other('Weekday'))} weekday, ${pct(other('Weekend'))} weekend.`}>
        {[40,50,60,70,80].map(v=><g key={v}><line x1="35" x2="305" y1={y(v)} y2={y(v)} stroke="#d8dfda"/><text x="30" y={y(v)+4} textAnchor="end">{v}%</text></g>)}
        {[full,other].map((fn,i)=><g key={i} fill={i?'#ad4829':'#14675c'}><line x1="95" x2="245" y1={y(fn('Weekday'))} y2={y(fn('Weekend'))} stroke={i?'#ad4829':'#14675c'} strokeWidth="3"/>{(['Weekday','Weekend'] as const).map((day,j)=><g key={day}><circle cx={j?245:95} cy={y(fn(day))} r="4"/><text x={j?254:86} y={y(fn(day))+(j?(i?13:-5):4)} textAnchor={j?'start':'end'}>{pct(fn(day))}</text></g>)}</g>)}
        <text x="95" y="190" textAnchor="middle">Weekday</text><text x="245" y="190" textAnchor="middle">Weekend</text>
      </svg><div className="finding-key"><span>● Full-time</span><span>● Not employed, not seeking</span></div>
      <h3>Does the gap persist within modes?</h3>
      <div className="finding-pairs">{modes.map(name=>{const mask=1<<modeIndex(name); const a=groupShare('Weekday',focusGroups.full,mask), b=groupShare('Weekday',focusGroups.noSeek,mask);return <div key={name}><b>{name}</b><div className="finding-pair-track"><i style={{left:a+'%',width:(b-a)+'%'}}/><span style={{left:a+'%',background:'#14675c'}}/><span style={{left:b+'%',background:'#ad4829'}}/></div><div className="finding-label"><span>{pct(a)} · Full-time</span><span>{pct(b)} · Not seeking</span></div></div>})}</div>
      <p className="story-source">Descriptive associations, not causal effects. The map shows the not-employed, not-seeking group at the selected hour.</p>
    </>;
    default: return <>
      <p className="story-deck">Traditional commuting schedules do not represent everyone's travel.</p>
      <p>Off-peak activity, differences across modes and employment schedules deserve attention in transport planning.</p>
      <p>Weekend off-peak share exceeds weekday share across all six sensitivity scenarios. Exact peak hours and some mode rankings depend on the analysis definition.</p>
      <p className="story-source">Survey-period evidence, not live traffic or a causal policy evaluation.</p>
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
            {i === 0 && <a className="story-text-link" href="#story-weekend">Discover the patterns ↓</a>}
            {i === scenes.length - 1 && <details className="story-map-context">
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
