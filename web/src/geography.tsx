import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { interpolateRgb } from 'd3';
import { dayNames, fmtHour, integer, pct, percent, type Day, type MobilityData, type Unit } from './data';
import { HourControl } from './charts';
import {
  flowValue, geoFetch, labelledUnit, netNote, sampleUnit, selectFrame, zoneMetricIndex, zoneMetricLabel,
  type Boundary, type Edge, type FlowMetric, type Frame, type GeoBundle, type Ledger, type PlayView,
  type Profile, type ZoneMetric,
} from './geo-data';
import type { Camera } from './geo-map';
import './geo.css';
import { colors, palette } from './theme';

const MapGraphic = lazy(() => import('./geo-map'));
const allModes = -1;
const pad = (zone: number) => String(zone).padStart(2, '0');
const dayOptions: Day[] = ['All', 'Weekday', 'Weekend'];
const compareLabels = [
  'Weekday vs. weekend', 'Full-time vs. not employed, not seeking',
  'Public transit vs. private vehicle', 'Morning rush vs. midday',
];
const sectionTitle = (overline: string, title: string, desc: string) =>
  <header className="section-head geo-section-head"><div><p className="eyebrow">{overline}</p><h2>{title}</h2></div>
    <p className="section-intro">{desc}</p></header>;

function option<T extends string | number>(value: T, label: string) {
  return <option key={value} value={value}>{label}</option>;
}

function timeLabel(hour: number, view: PlayView) {
  return view === 'hour' ? fmtHour(hour) + '–' + fmtHour(hour).slice(0, 2) + ':59' : '00:00 through ' + fmtHour(hour).slice(0, 2) + ':59';
}
function pairId(origin: number, destination: number) { return origin + '/' + destination; }
function cellShare(value: number) { return value > 0 && value < .05 ? '<0.1%' : pct(value); }
const matrixRamp = interpolateRgb(palette.elevated, '#416383');
const matrixColor = (share: number) => matrixRamp(Math.sqrt(share / 100));

function Coverage({ frame, unit, focus }: { frame: Frame; unit: Unit; focus: boolean }) {
  const [total, edges] = frame;
  const [n, mass, people, within, cross, outside, unknown, withinMass, crossMass, outsideMass, unknownMass, synthetic, transfer] = total;
  const mapped = within + cross;
  const shown = edges.reduce((sum, edge) => sum + edge[2], 0);
  const shownMass = edges.reduce((sum, edge) => sum + edge[3], 0);
  const withheld = mapped - shown;
  const weightedWithheld = Math.max(0, withinMass + crossMass - shownMass);
  const rows: [string, number, number][] = [
    ['Within a mapped zone', within, withinMass], ['Between mapped zones', cross, crossMass],
    ['Outside NYC endpoint', outside, outsideMass], ['Unknown endpoint', unknown, unknownMass],
    ['Mapped, withheld by screen', withheld, weightedWithheld],
  ];
  return <aside className="geo-coverage" aria-label="Sample and geographic coverage">
    <p className="eyebrow">BOTH ENDS MAPPED</p>
    <strong className="geo-number">{pct(percent(mapped, n))}</strong>
    <p className="geo-countline">{integer(mapped)} of {integer(n)} {sampleUnit[unit]} · {integer(people)} respondents in this frame</p>
    {unit === 'published' && <p className="geo-countline">Weighted mapped share {pct(percent(withinMass + crossMass, mass))}</p>}
    <dl>{rows.map(([name, count, weight]) => <div key={name}>
      <dt>{name}</dt><dd>{integer(count)} <small>{pct(percent(weight, mass))}</small></dd>
    </div>)}</dl>
    <p className="caption">{integer(synthetic)} with a synthetic endpoint · {integer(transfer)} with a change-mode boundary.</p>
    <p className="caption">{focus ? 'Zone focus changes the lines shown. ' : ''}Shares use the full selected time and group base. Withheld is a subset of the mapped observations.</p>
  </aside>;
}

function Matrix({ boundary, frame, selected, onPick, unit }: {
  boundary: Boundary; frame: Frame; selected: [number, number]; onPick: (a: number, b: number) => void; unit: Unit;
}) {
  const [inspected, setInspected] = useState<[number, number]>([1, 1]);
  const [origin, dest] = inspected;
  const zones = boundary.features.map(zone => zone.properties);
  const pairs = new Map(frame[1].map(edge => [pairId(edge[0], edge[1]), edge]));
  const active = pairs.get(pairId(origin, dest));
  const getName = (code: number) => zones[code - 1].name;
  return <details id="od-matrix" className="geo-matrix" open>
    <summary>Origin–destination matrix and accessible flow detail</summary>
    <p className="caption">Rows are origins. Columns are destinations. The diagonal shows within-zone activity. A dash is either absent or withheld, without distinguishing the two.</p>
    <div className="matrix-legend">
      <span>{unit === 'published' ? 'Weighted share' : 'Unweighted share'} of all selected departures</span>
      {[0, 1, 10, 100].map(share => <span key={share}><i style={{ background: matrixColor(share) }} />{share}%</span>)}
    </div>
    <div className="matrix-scroll" tabIndex={0} aria-label="Scrollable 12 by 12 origin–destination matrix">
      <table data-testid="od-matrix"><thead><tr><th scope="col">Origin / Destination</th>{zones.map(zone =>
        <th scope="col" key={zone.id} title={zone.name}>{pad(zone.id)}</th>)}</tr></thead>
        <tbody>{zones.map(o => <tr key={o.id}><th scope="row">{pad(o.id)} · {o.short}</th>
          {zones.map(d => {
            const edge = pairs.get(pairId(o.id, d.id));
            const share = edge ? flowValue(edge, frame[0][1], 'share') : 0;
            const color = edge ? matrixColor(share) : undefined;
            return <td key={d.id}><button type="button" className={'matrix-cell' + (o.id === d.id ? ' diagonal' : '')}
              aria-pressed={selected[0] === o.id && selected[1] === d.id} style={color ? {background: color} : {}}
              aria-label={o.name + ' to ' + d.name + ', ' + (edge ? cellShare(share) : 'absent or withheld')}
              tabIndex={origin === o.id && dest === d.id ? 0 : -1}
              data-matrix-cell={pairId(o.id, d.id)} onFocus={() => setInspected([o.id, d.id])}
              onPointerEnter={() => setInspected([o.id, d.id])}
              onClick={() => { setInspected([o.id, d.id]); onPick(o.id, d.id); }}
              onKeyDown={event => {
                const next: Record<string, [number, number]> = {
                  ArrowRight: [o.id, d.id + 1], ArrowLeft: [o.id, d.id - 1],
                  ArrowDown: [o.id + 1, d.id], ArrowUp: [o.id - 1, d.id],
                };
                if (!next[event.key]) return;
                event.preventDefault();
                const [row, col] = next[event.key];
                event.currentTarget.closest('table')!.querySelector<HTMLButtonElement>(
                  '[data-matrix-cell="' + pairId(row, col) + '"]')?.focus();
              }}>
              {edge ? cellShare(share).slice(0, -1) : '—'}
            </button></td>;
          })}
        </tr>)}</tbody>
      </table>
    </div>
    <p className="matrix-status" aria-live="polite"><b>{getName(origin)} to {getName(dest)}</b>
      {active ? ' · ' + cellShare(flowValue(active, frame[0][1], 'share')) + ' of all selected departures · '
        + integer(active[2]) + ' ' + sampleUnit[unit] + ' · ' + integer(active[4]) + ' distinct respondents'
        : ' · No released estimate for this cell.'}</p>
  </details>;
}

function Comparisons({ boundary, bundle, day, hour, view, unit, modes, origin, destination }: {
  boundary: Boundary; bundle: GeoBundle;
  day: Day; hour: number; view: PlayView; unit: Unit; modes: MobilityData['modes']; origin: number; destination: number;
}) {
  const [preset, setPreset] = useState(0);
  const [camera, setCamera] = useState<Camera>();
  const [metric, setMetric] = useState<FlowMetric>('share');
  const dataset = bundle.profiles;
  const index = (name: string) => bundle.employment.indexOf(name);
  const mode = (name: string) => modes.findIndex(item => item.label === name);
  const profileFor = (which: Day, m = -1, e = 0) => dataset[which][m + '/' + e];
  const select = (p: Profile) => selectFrame(p, hour, view);
  let comparison: [label: string, frame: Frame, color: string][];
  if (preset === 0) comparison = [
    ['Weekday', select(profileFor('Weekday')), colors.groupA], ['Weekend', select(profileFor('Weekend')), colors.groupB],
  ];
  else if (preset === 1) comparison = [
    ['Full-time', select(profileFor(day, -1, index('Full-time'))), colors.groupA],
    ['Not employed, not seeking', select(profileFor(day, -1, index('Not employed, not seeking'))), colors.groupB],
  ];
  else if (preset === 2) comparison = ['Public transit', 'Private vehicle'].map(name => [
    name, select(profileFor(day, mode(name))), interpolateRgb(colors.modes[mode(name)], palette.ink)(.35),
  ]);
  else comparison = [
    ['Morning rush · 07:00–09:59', profileFor(day).periods!.morning, colors.groupA],
    ['Midday · 10:00–15:59', profileFor(day).periods!.midday, colors.groupB],
  ];
  const scale = metric === 'share' ? 100 : bundle.scales[preset === 3 ? 'period' : view];
  const names = Object.fromEntries(boundary.features.map(({ properties }) => [properties.id, properties.name]));
  return <section id="two-new-yorks" className="chapter geo-comparison">
    <div className="wrap">
      {sectionTitle('COMPARE SPATIAL PATTERNS', 'Two New Yorks', 'Compare where departures begin and end for two schedules or groups. Both panels use the same map and visual scale.')}
      <div className="geo-choices compare-choices">
        <label>Comparison preset<select value={preset} onChange={e => setPreset(Number(e.currentTarget.value))}>
          {compareLabels.map((label, i) => option(i, label))}</select></label>
        <label>Flow measurement<select value={metric} onChange={e => setMetric(e.currentTarget.value as FlowMetric)}>
          {option('share', 'Share of each group’s departures')}{option('count', 'Observed sample count')}</select></label>
      </div>
      <p className="geo-unit-line">{unit === 'published' && metric === 'count' ? 'Published Trip records · observed counts' : labelledUnit[unit]} · {preset === 3 ? 'Fixed time windows' : timeLabel(hour, view) + ' ET'}
        {preset !== 0 && ' · ' + dayNames[day]}</p>
      <div className="geo-comparison-grid">{comparison.map(([label, frame, color]) => {
        const [total, edges] = frame;
        const focus = edges.filter(edge => (!origin || edge[0] === origin) && (!destination || edge[1] === destination));
        const top = [...focus].sort((a, b) => flowValue(b, total[1], metric) - flowValue(a, total[1], metric)).slice(0, 4);
        return <figure key={label} className="comparison-card">
          <div className="comparison-label"><h3>{label}</h3>
            <p>{integer(total[0])} {sampleUnit[unit]} · {integer(total[2])} respondents · {pct(percent(total[3] + total[4], total[0]))} mapped</p></div>
          <MapGraphic boundary={boundary} edges={edges} origin={origin} destination={destination}
            base={total[1]} metric={metric} scale={scale} label={label + ' departure connections'}
            limit={30} compact color={color} camera={camera} onCamera={setCamera} />
          {!top.length && <p className="no-flows">No released connections in this view.</p>}
          <details><summary>Largest released connections</summary>{top.length ? <ol>{top.map(edge =>
            <li key={pairId(edge[0], edge[1])}>{names[edge[0]]} to {names[edge[1]]} · {metric === 'share'
              ? pct(flowValue(edge, total[1], metric)) : integer(edge[2])} · {integer(edge[4])} respondents</li>)}
          </ol> : <p>No released connections.</p>}</details>
        </figure>;
      })}</div>
      <p className="caption">{metric === 'share' ? 'Width and ring size encode each connection’s share of all departures in its own group and window, including unmapped activity in the denominator.'
        : 'Width and ring size encode observed counts. Groups and windows can have different exposure and sample sizes.'} Each map shows up to 30 of the largest released connections. The preset sets the comparison groups. Zone focus carries over from NYC in Motion.</p>
      <div className="geo-findings" aria-label="Geographic findings from weighted published records">
        <p className="eyebrow">ALL MODES · CITYWIDE TRIP WEIGHTS</p>
        {boundary.findings.map(finding => <div className="geo-finding" key={finding.title}>
          <b>{finding.metric}</b><span>{finding.groups.map(group => group.label + ' ' + pct(group.pct)).join(' · ')}</span>
        </div>)}
        <p className="caption">These three comparisons use all eligible weighted published records in each named group or period. Cross-zone numerators require two different mapped endpoints. The denominators include all departures in the specified selection.</p>
      </div>
    </div>
  </section>;
}

function Distribution({ boundary, profile, unit, day, group, mode }: {
  boundary: Boundary; profile: Profile; unit: Unit;
  day: Day; group: string; mode: string;
}) {
  const [metric, setMetric] = useState<ZoneMetric>('offPeak');
  const [zone, setZone] = useState(8);
  const zones = boundary.features.map(({ properties }) => properties);
  const value = profile.zones[zone];
  const valueText = (data: typeof value) => data ? pct(percent(data[zoneMetricIndex[metric]], data[1])) : 'Withheld / no observations';
  return <section id="zone-distribution" className="chapter geo-distribution">
    <div className="wrap">
      {sectionTitle('THE GEOGRAPHY OF DEPARTURE TIMES', 'A closer look at each zone', 'Read the whole-day timing profile by departure zone. Select a zone to see the denominator and how many destinations are also mapped.')}
      <div className="distribution-grid">
        <figure className="geo-distribution-map">
          <MapGraphic boundary={boundary} zones={profile.zones} zoneMetric={metric}
            origin={zone} label={zoneMetricLabel[metric] + ' share by departure zone'} onZone={setZone} />
          <figcaption><span>0%</span>{[0, .2, .4, .6, .8, 1].map(t =>
            <i key={t} style={{background: interpolateRgb(palette.scale, palette.highlight)(t)}} />)}<span>100%</span>
            <span className="distribution-no-data">Dark zones have no released estimate</span></figcaption>
        </figure>
        <div className="distribution-side">
          <p className="geo-unit-line">{labelledUnit[unit]} · {dayNames[day]} · {mode} · {group}</p>
          <label className="geo-field">Share within each departure zone
            <select value={metric} onChange={e => setMetric(e.currentTarget.value as ZoneMetric)}>
              {Object.entries(zoneMetricLabel).map(([key, label]) => option(key, label))}</select>
          </label>
          <label className="geo-field">Departure zone
            <select value={zone} onChange={e => setZone(Number(e.currentTarget.value))}>
              {zones.map(z => option(z.id, z.name))}</select>
          </label>
          <div className="distribution-detail" aria-live="polite">
            <h3>{zones[zone - 1].name}</h3>
            <strong className="geo-number">{valueText(value)}</strong>
            {value && <p>{integer(value[0])} {sampleUnit[unit]} · {integer(value[2])} distinct respondents ·
              {' '}{pct(percent(value[3], value[0]))} with a mapped destination</p>}
          </div>
          <p className="caption">The denominator is all departures from the selected zone across all 24 hours, including departures with unmapped destinations. Estimates need at least {boundary.screen.zones} distinct respondents per departure zone. This map follows the day, mode, employment and unit filters above.</p>
          <details className="geo-zone-table"><summary>View all departure-zone values</summary>
            <table><thead><tr><th scope="col">Zone</th><th scope="col">Share</th><th scope="col">Sample</th></tr></thead>
              <tbody>{zones.map(z => {
                const row = profile.zones[z.id];
                return <tr key={z.id}><th scope="row">{z.name}</th><td>{valueText(row)}</td>
                  <td>{row ? integer(row[0]) + ' ' + sampleUnit[unit] + ', ' + integer(row[2]) + ' people' : '—'}</td></tr>;
              })}</tbody></table>
          </details>
        </div>
      </div>
    </div>
  </section>;
}

export default function Geography({ data, hour, setHour, day, setDay }: {
  data: MobilityData; hour: number; setHour: (value: number) => void; day: Day; setDay: (value: Day) => void;
}) {
  const [boundary, setBoundary] = useState<Boundary | null>(null);
  const [bundles, setBundles] = useState<Partial<Record<Unit, GeoBundle>>>({});
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [unit, setUnit] = useState<Unit>('published');
  const [mode, setMode] = useState(allModes);
  const [employment, setEmployment] = useState(0);
  const [view, setView] = useState<PlayView>('hour');
  const [focusOn, setFocusOn] = useState<'origin' | 'destination'>('origin');
  const [origin, setOrigin] = useState(0);
  const [destination, setDestination] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const shell = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<[number, number] | null>(null);

  useEffect(() => {
    if (boundary) return;
    const abort = new AbortController();
    geoFetch<Boundary>('cms-zones.geojson', abort.signal).then(setBoundary)
      .catch(e => { if (e.name !== 'AbortError') setError(true); });
    return () => abort.abort();
  }, [boundary, retry]);
  useEffect(() => {
    if (bundles[unit]) return;
    const abort = new AbortController();
    geoFetch<GeoBundle>('geography-' + unit + '.json', abort.signal)
      .then(value => setBundles(current => ({...current, [unit]: value})))
      .catch(e => { if (e.name !== 'AbortError') setError(true); });
    return () => abort.abort();
  }, [unit, bundles, retry]);
  useEffect(() => {
    const stop = () => { if (document.hidden) setPlaying(false); };
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) setPlaying(false);
    });
    if (!shell.current) return;
    observer.observe(shell.current);
    document.addEventListener('visibilitychange', stop);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', stop);
    };
  }, []);

  const bundle = bundles[unit];
  useEffect(() => {
    if (!playing || !bundle) return;
    if (hour === 23) {
      setPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => setHour(hour + 1), 1050 / speed);
    return () => window.clearTimeout(timer);
  }, [playing, bundle, hour, speed, setHour]);

  const profile = bundle?.profiles[day][mode + '/' + employment];
  const frame = useMemo(() => profile && selectFrame(profile, hour, view), [profile, hour, view]);
  const geographyReady = Boolean(boundary && frame);
  useEffect(() => {
    if (!geographyReady || !['#flow-inspector', '#od-matrix'].includes(location.hash)) return;
    const target = document.getElementById(location.hash.slice(1));
    if (target instanceof HTMLDetailsElement) {
      target.open = true;
      target.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
  }, [geographyReady]);
  const modeLabel = mode === allModes ? 'All modes' : data.modes[mode].label;
  const arcColor = mode === allModes ? palette.highlight : interpolateRgb(colors.modes[mode], palette.ink)(.5);
  const ranked = useMemo(() => {
    if (!frame) return [];
    const ranked = frame[1].filter(edge => (!origin || edge[0] === origin) && (!destination || edge[1] === destination))
      .sort((a, b) => b[3] - a[3]);
    return [...ranked.filter(edge => edge[0] === edge[1]).slice(0, 2),
      ...ranked.filter(edge => edge[0] !== edge[1]).slice(0, 2)];
  }, [frame, origin, destination]);
  const zoneName = (code: number) => boundary?.features.find(zone => zone.properties.id === code)?.properties.short;
  function selectPair(a: number, b: number) {
    setSelected(current => current?.[0] === a && current[1] === b ? null : [a, b]);
  }
  const zoneOptions = (none: string) => [option(0, none), ...(boundary?.features ?? []).map(z => option(z.properties.id, z.properties.name))];
  function pickPair(a: number, b: number) { setOrigin(a); setDestination(b); setSelected(a && b ? [a, b] : null); }
  function switchUnit(next: Unit) {
    setError(false);
    setPlaying(false);
    setUnit(next);
  }
  return <div id="geography" className="geography">
    <section id="nyc-in-motion" className="chapter geo-chapter">
      <div className="wrap">
        {sectionTitle('SURVEY GEOGRAPHY', 'Zone connections', 'Compare where published records or linked journeys start and end. Select a matrix cell to inspect the sample and focus its origin and destination.')}
        <div className="geo-shell" ref={shell}>
          <div className="geo-toolbar geo-choices">
            <label>Analysis unit<select value={unit} onChange={e => switchUnit(e.currentTarget.value as Unit)}>
              {option('published', 'Weighted published records')}{option('linked', 'Unweighted linked journeys')}</select></label>
            <label>Day type<select value={day} onChange={e => setDay(e.currentTarget.value as Day)}>
              {dayOptions.map(d => option(d, dayNames[d]))}</select></label>
            <label>Mode<select aria-label="Mode" value={mode} onChange={e => setMode(Number(e.currentTarget.value))}>
              {option(allModes, 'All modes')}{data.modes.map((m, i) => option(i, m.label))}</select></label>
            <label>Employment<select aria-label="Employment" value={employment} onChange={e => setEmployment(Number(e.currentTarget.value))}>
              {(bundle?.employment ?? bundles.published?.employment ?? ['All employment groups']).map((g, i) => option(i, g))}</select></label>
          </div>
          {error ? <div className="geo-state" role="alert">The map data could not load.
            <button type="button" onClick={() => { setError(false); setRetry(n => n + 1); }}>Retry</button></div>
            : !boundary || !frame || !profile ? <div className="geo-state" role="status">Loading official boundaries and aggregate flows…</div>
            : <>
              <div className="geo-player">
                <div className="geo-hour-control"><HourControl hour={hour} id="geo-hour" onHour={value => {
                  setPlaying(false); setHour(value);
                }} /></div>
                <label className="geo-field">Flow view<select value={view} onChange={e => setView(e.currentTarget.value as PlayView)}>
                  {option('hour', 'Hourly flow')}{option('cumulative', 'Cumulative flow')}</select></label>
              </div>
              <div className="geo-focus geo-choices">
                <label>Origin<select aria-label="Origin" value={origin} onChange={e => setOrigin(Number(e.currentTarget.value))}>{zoneOptions('All origins')}</select></label>
                <label>Destination<select aria-label="Destination" value={destination} onChange={e => setDestination(Number(e.currentTarget.value))}>{zoneOptions('All destinations')}</select></label>
                <button type="button" onClick={() => pickPair(0, 0)}>Clear zone focus</button>
              </div>
              <details className="geo-accounting">
                <summary>Coverage and suppressed flows <strong>{pct(percent(frame[0][3] + frame[0][4], frame[0][0]))} mapped</strong></summary>
                <Coverage frame={frame} unit={unit} focus={Boolean(origin || destination)} />
              </details>
              <Matrix boundary={boundary} frame={frame} selected={[origin, destination]} onPick={pickPair} unit={unit} />
              <details id="flow-inspector" className="detail-section flow-inspector"
                onToggle={event => { if (!event.currentTarget.open) setPlaying(false); }}>
                <summary>Open map for selected connections</summary>
                <div className="geo-toolbar geo-choices geo-map-tools">
                  <div className="geo-play-actions">
                    <button type="button" className="geo-play" onClick={() => {
                      if (!playing && hour === 23) setHour(0);
                      setPlaying(!playing);
                    }}>{playing ? 'Pause' : 'Play'}</button>
                    <button type="button" onClick={() => setHour(0)}>Restart</button>
                  </div>
                  <label className="geo-field">Playback speed<select value={speed} onChange={e => setSpeed(Number(e.currentTarget.value))}>
                    {option(.5, '0.5×')}{option(1, '1×')}{option(2, '2×')}{option(4, '4×')}</select></label>
                  <label>Map click assigns<select value={focusOn} onChange={e => setFocusOn(e.currentTarget.value as 'origin' | 'destination')}>
                    {option('origin', 'Origin zone')}{option('destination', 'Destination zone')}</select></label>
                </div>
                <div className="geo-scene">
                  <figure className="main-map-card">
                    <Suspense fallback={<p className="geo-state" role="status">Loading map…</p>}><MapGraphic primary boundary={boundary} edges={frame[1]} base={frame[0][1]}
                      origin={origin} destination={destination} onEdge={selectPair} color={arcColor} running={playing}
                      selected={selected} label="NYC survey zones and aggregated departure connections"
                      onZone={code => {
                        setSelected(null);
                        if (focusOn === 'origin') setOrigin(origin === code ? 0 : code);
                        else setDestination(destination === code ? 0 : code);
                      }}>
                      <div className="geo-map-header">
                        <p className="eyebrow">{dayNames[day]} · Eastern Time</p>
                        <output aria-live={playing ? 'off' : 'polite'}>{timeLabel(hour, view)}</output>
                        <span>{view === 'hour' ? 'Hourly departures' : 'Cumulative departures'}</span>
                      </div>
                      <details className="flow-ranking" open={matchMedia('(min-width: 950px)').matches}>
                        <summary>Top connections</summary>
                        {ranked.length ? <ol>{ranked.map(edge => {
                          const within = edge[0] === edge[1];
                          const active = selected?.[0] === edge[0] && selected[1] === edge[1];
                          return <li key={pairId(edge[0], edge[1])}>
                            <button type="button" aria-pressed={active} onClick={() => selectPair(edge[0], edge[1])}>
                              <span><i className={within ? 'geo-ring-key' : 'geo-arrow-key'} />
                                {zoneName(edge[0])}{within ? ' · within' : ' → ' + zoneName(edge[1])}</span>
                              <b>{cellShare(flowValue(edge, frame[0][1], 'share'))}</b>
                            </button>
                          </li>;
                        })}</ol> : <p>No released connections in this view.</p>}
                        <p>Share of all selected departures</p>
                      </details>
                      {!ranked.length && <p className="map-empty">No released flows for this view</p>}
                    </MapGraphic></Suspense>
                    <figcaption className="geo-flow-legend">
                      <span><i className="geo-arrow-key" style={{color: arcColor}} /> Cross-zone flow width</span>
                      <span><i className="geo-ring-key" style={{color: arcColor}} /> Within-zone circle area</span>
                      <span>Both encode share of selected departures.</span>
                      <span className="map-mapped-share">{pct(percent(frame[0][3] + frame[0][4], frame[0][0]))} of observations mapped</span>
                    </figcaption>
                  </figure>
                </div>
                <p className="geo-map-caption">{netNote} The moving highlights indicate direction. Their speed is illustrative. An hourly connection needs at least {boundary.screen.flows} respondents.
                  Cumulative lines sum released hourly cells; withheld departures remain in the denominator. The map draws up to 48 released cross-zone flows and every released within-zone circle.</p>
              </details>
            </>}
        </div>
      </div>
    </section>
    <details id="spatial-comparisons" className="detail-section">
      <summary className="wrap">Open paired maps</summary>
      {boundary && bundle && <Suspense><Comparisons boundary={boundary} bundle={bundle} day={day} hour={hour} view={view}
        unit={unit} modes={data.modes} origin={origin} destination={destination} /></Suspense>}
    </details>
    <details id="zone-timing" className="detail-section">
      <summary className="wrap">Open departure-zone timing</summary>
      {boundary && bundle && profile && <Suspense><Distribution boundary={boundary} profile={profile}
        unit={unit} day={day} group={bundle.employment[employment]} mode={modeLabel} /></Suspense>}
    </details>
  </div>;
}
