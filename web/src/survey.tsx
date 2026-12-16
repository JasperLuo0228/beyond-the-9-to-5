import { useEffect, useState } from 'react';
import { geoFetch, type Boundary, type Zone } from './geo-data';
import { hours, hourShares, integer, pct, shareAt, sum, type MobilityData } from './data';
import type { ModeAnalysis } from './mode-visuals';
import './survey.css';

// Local equirectangular projection, with longitude scaled at NYC's latitude.
function point([lon, lat]: number[]) {
  return [88 + (lon + 74.256) * 853, 30 + (40.916 - lat) * 1125];
}

function outline({ geometry }: Zone) {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  return polygons.flatMap(polygon => polygon.map(ring => 'M' + ring.map(pair =>
    point(pair).map(n => n.toFixed(2)).join(',')).join('L') + 'Z')).join('');
}

type Region = { id: number; name: string; path: string; records: number; people: number };

export function SurveyMap() {
  const [regions, setRegions] = useState<Region[]>([]);
  const [selected, setSelected] = useState(8);
  const [hover, setHover] = useState<number | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      geoFetch<Boundary>('cms-zones.geojson', controller.signal),
      geoFetch<ModeAnalysis>('mode-analysis.json', controller.signal),
    ]).then(([zones, modes]) => {
      setRegions(zones.features.map(zone => {
        const { id, name } = zone.properties;
        const [records, , people] = modes.zones.published.All[id][0];
        return { id, name, records, people, path: outline(zone) };
      }));
    }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, []);
  const active = regions.find(zone => zone.id === (hover ?? selected));
  if (!active) return <p role="status">{error ? 'Survey map unavailable. Reload to retry.' : 'Loading survey zones…'}</p>;
  return <div className="survey-map">
    <svg viewBox="0 0 650 534" role="group" aria-label="Explore the 12 NYC survey zones" onPointerLeave={() => setHover(null)}>
      <defs>
        <pattern id="survey-dots" width="3.8" height="3.8" patternUnits="userSpaceOnUse">
          <rect width="3.8" height="3.8" fill="#142c40"/>
          <circle cx="1.9" cy="1.9" r="1.05" fill="#6babda"/>
        </pattern>
        <pattern id="survey-grid" width="50" height="50" patternUnits="userSpaceOnUse">
          <path d="M50 0H0V50" stroke="#658ca7" opacity=".17" fill="none"/>
          <path d="M22 25h6M25 22v6" stroke="#688ba9" opacity=".3"/>
        </pattern>
      </defs>
      <rect width="650" height="534" fill="url(#survey-grid)" className="survey-graticule"/>
      {regions.map(zone => <path key={zone.id} d={zone.path} fillRule="evenodd" role="button"
        tabIndex={0} aria-label={zone.name + ', ' + integer(zone.records) + ' departure records'}
        aria-pressed={selected === zone.id} className={zone.id === active.id ? 'lit' : ''}
        onPointerEnter={() => setHover(zone.id)} onPointerLeave={() => setHover(null)}
        onFocus={() => setHover(zone.id)} onBlur={() => setHover(null)}
        onClick={() => setSelected(zone.id)} onKeyDown={e => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelected(zone.id); }
        }} />)}
      <g className="survey-labels" pointerEvents="none">
        {[
          { label: 'Bronx', x: 435, y: 89, dx: 68, dy: -32 },
          { label: 'Manhattan', x: 316, y: 213, dx: -94, dy: -18 },
          { label: 'Queens', x: 493, y: 246, dx: 60, dy: -46 },
          { label: 'Brooklyn', x: 353, y: 333, dx: 58, dy: 107 },
          { label: 'Staten Island', x: 174, y: 394, dx: -36, dy: -98 },
        ].map(({label,x,y,dx,dy}) => <g key={label}>
          <path d={`M${x} ${y}l${dx * .48} ${dy}H${x + dx}`} fill="none" stroke="#adc7dd" />
          <circle cx={x} cy={y} r="3.2" fill="white" stroke="#1d4967"/>
          <text x={x+dx+Math.sign(dx)*7} y={y+dy+4} textAnchor={dx < 0 ? 'end' : 'start'}>{label}</text>
        </g>)}
      </g>
    </svg>
    <p className="survey-key">Select a zone for unweighted departure counts. Dots show the zone shape only.</p>
    <div className="survey-readout">
      <label>Origin zone
        <select aria-label="Origin zone" value={active.id} onChange={e => { setHover(null); setSelected(Number(e.target.value)); }}>
          {regions.map(zone => <option key={zone.id} value={zone.id}>{zone.name}</option>)}
        </select>
      </label>
      <p aria-live="polite">{integer(active.records)} records<br/>{integer(active.people)} respondents</p>
    </div>
  </div>;
}

export function SurveyIntro({data}: {data: MobilityData}) {
  const sample = data.published.All.overall;
  return <header id="data-and-sources" className="survey-intro">
    <div>
      <div className="survey-kicker">NYC DOT · 2024 Citywide Mobility Survey</div>
      <h1>Behind the <em>Data</em></h1>
      <p>How much travel falls outside rush hour? Start with the diaries of adult New Yorkers, then change the hours we count as rush hour.</p>
      <dl className="survey-totals">
        <div><dt>Trip records</dt><dd>{integer(sum(sample.counts))}</dd></div>
        <div><dt>Respondents</dt><dd>{integer(sample.people)}</dd></div>
        <div><dt>Survey zones</dt><dd>12</dd></div>
      </dl>
      <p className="survey-note">May 6 – June 22, 2024 · All times Eastern</p>
      <nav aria-label="Method sections">
        <a href="#methodology">Rush hours ↓</a><a href="#counts-and-weights">Counting trips ↓</a><a href="#robustness">Checks ↓</a><a href="#reproduce">Sources ↓</a>
      </nav>
    </div>
    <SurveyMap/>
  </header>;
}

export function RushLab({data}: {data: MobilityData}) {
  const [windowName, setWindowName] = useState('standard');
  const [day, setDay] = useState<'Weekday' | 'Weekend'>('Weekday');
  const {am, pm} = data.windows[windowName];
  const rush = [...am, ...pm];
  const profile = data.published[day].overall;
  const off = hours.filter(hour => !rush.includes(hour));
  const shares = hourShares(profile);
  const period = (range: number[]) => range[0] + ':00–' + (range[range.length - 1] + 1) + ':00';
  return <section id="methodology" className="survey-row">
    <div>
      <div className="survey-kicker">The definition</div>
      <h2>When is rush hour?</h2>
      <p>Move the boundaries of the morning and evening peaks. The same departures can tell a different story depending on where you draw the line.</p>
      <div className="window-options" role="group" aria-label="Rush windows">
        {['narrow','standard','expanded'].map(key => <button key={key} aria-pressed={windowName === key}
          onClick={() => setWindowName(key)}>{key}</button>)}
      </div>
    </div>
    <div className="rush-lab">
      <div className="rush-caption"><span aria-live="polite"><b>{pct(shareAt(profile,off))}</b> off-peak</span>
        <select aria-label="Departure day" value={day} onChange={event => setDay(event.target.value as typeof day)}>
          <option value="Weekday">Weekdays</option><option value="Weekend">Weekends</option>
        </select>
      </div>
      <div className="rush-bars" role="img" aria-label={'Hourly shares of weighted departures. Rush hours ' + period(am) + ' and ' + period(pm)}>
        {shares.map((value,hour) => <div key={hour} className={rush.includes(hour) ? 'in-peak' : ''}
          title={hour + ':00 · ' + pct(value)}><i style={{height: value*10+'%'}}/>
          {hour%4===0 && <span>{String(hour).padStart(2,'0')}:00</span>}</div>)}
      </div>
      <p>Each bar is one hour’s share of weighted {day.toLowerCase()} departures. <strong>Rush hours</strong> run {period(am)} and {period(pm)} ET. <b>Off-peak</b> covers the other {off.length} hours.</p>
    </div>
  </section>;
}
