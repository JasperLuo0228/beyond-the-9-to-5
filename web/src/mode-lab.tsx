import { useState, type KeyboardEvent } from 'react';
import { fmtHour, hours, integer, pct, percent, rollup, shortEmployment, sum, dayNames, type Day, type MobilityData, type Unit } from './data';
import { heatColor } from './charts';
import { ModeIcon } from './mode-visuals';
import { colors } from './theme';
import './mode-lab.css';

const days: Day[] = ['All', 'Weekday', 'Weekend'];
const allGroups = 'All employment groups';

function keyboardMove(event: KeyboardEvent<HTMLButtonElement>, hour: number, row = 0, table?: HTMLTableElement | null) {
  const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1 };
  if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
    if (!table) return;
    event.preventDefault();
    const target = Math.max(0, Math.min(table.tBodies[0].rows.length - 1, row + (event.key === 'ArrowUp' ? -1 : 1)));
    table.tBodies[0].rows[target].querySelectorAll('button')[hour]?.focus();
    return;
  }
  if (!(event.key in offsets) && event.key !== 'Home' && event.key !== 'End') return;
  event.preventDefault();
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? 23 : Math.max(0, Math.min(23, hour + offsets[event.key]));
  const buttons = table ? table.tBodies[0].rows[row].querySelectorAll('button')
    : event.currentTarget.parentElement?.querySelectorAll('button');
  buttons?.[next]?.focus();
}

export default function ModeLab({ data }: { data: MobilityData }) {
  const [unit, setUnit] = useState<Unit>('published');
  const [day, setDay] = useState<Day>('All');
  const [group, setGroup] = useState(allGroups);
  const [dimension, setDimension] = useState<'employment' | 'mode'>('employment');
  const [heatMode, setHeatMode] = useState((1 << data.modes.length) - 1);
  const [heatRow, setHeatRow] = useState(0);
  const [hour, setHour] = useState(6);

  const rush = new Set([...data.windows.standard.am, ...data.windows.standard.pm]);
  const unitLabel = unit === 'published' ? 'Weighted published Trip records' : 'Unweighted linked journey starts';
  const unitNoun = unit === 'published' ? 'records' : 'journey starts';
  const profiles = data[unit][day].filters;
  const composition = hours.map(h => {
    const mass = profiles[group].mass.map(series => series[h]);
    const base = sum(mass);
    return mass.map(value => percent(value, base));
  });
  const selectedHourCount = sum(profiles[group].counts.map(series => series[hour]));

  const groups = data.employment.filter(value => value !== allGroups);
  const heatRowsFor = (selectedDay: Day) => {
    const cubes = data[unit][selectedDay].filters;
    const categories = dimension === 'employment'
      ? groups.map(label => ({ label: shortEmployment(label), icon: null, profile: rollup(cubes[label], heatMode) }))
      : data.modes.map((mode, index) => ({ label: mode.label, icon: index, profile: rollup(cubes[group], 1 << index) }));
    return categories.map(row => {
      const base = sum(row.profile.mass);
      return { ...row, shares: row.profile.mass.map(value => percent(value, base)) };
    });
  };
  const heatRows = heatRowsFor(day);
  const heatMax = Math.max(1, Math.ceil(Math.max(...days.flatMap(value =>
    heatRowsFor(value).flatMap(row => row.shares.map(share => share ?? 0))))));
  const activeRow = heatRows[heatRow];
  const known = activeRow.shares[hour];

  return <div className="explore-workspace wrap">
    <div className="mode-lab-filters">
      <label className="select-label">Analysis unit<select value={unit} onChange={event => setUnit(event.currentTarget.value as Unit)}>
        <option value="published">Published Trip records</option><option value="linked">Linked journey starts</option>
      </select></label>
      <label className="select-label">Day type<select value={day} onChange={event => setDay(event.currentTarget.value as Day)}>
        {days.map(value => <option key={value} value={value}>{dayNames[value]}</option>)}
      </select></label>
      <label className="select-label">Employment filter<select value={group} onChange={event => setGroup(event.currentTarget.value)}>
        {data.employment.map(value => <option key={value} value={value}>{shortEmployment(value)}</option>)}
      </select></label>
      <span className="unit-note">{unitLabel} · Eastern Time</span>
    </div>
    <section id="employment-timing" className="mode-analysis-block">
      <header className="explore-chart-heading">
        <h2>Hourly Departure Heatmap</h2>
        <div className="mode-lab-filters">
          <label className="select-label">Compare by<select value={dimension} onChange={event => {
            setDimension(event.currentTarget.value as 'employment' | 'mode');
            setHeatRow(0);
          }}><option value="employment">Employment group</option><option value="mode">Transportation mode</option></select></label>
          {dimension === 'employment' ? <label className="select-label">Heatmap mode<select value={heatMode} onChange={event => setHeatMode(Number(event.currentTarget.value))}>
            <option value={(1 << data.modes.length) - 1}>All modes</option>
            {data.modes.map((mode, index) => <option key={mode.label} value={1 << index}>{mode.label}</option>)}
          </select></label> : null}
        </div>
      </header>
      <p className="caption">Brighter cells show a larger share of that row’s daily departures. The scale stays fixed across day types. Underlined hours mark the rush windows.
        {dimension === 'employment' && group !== allGroups && ' The employment filter applies to composition and to the mode view.'}</p>
      <div className="heat-scroll" tabIndex={0} aria-label="Scrollable departure heatmap">
        <table className="heatmap">
          <thead><tr><th scope="col">{dimension === 'employment' ? 'Employment' : 'Mode'}</th>
            {hours.map(h => <th key={h} scope="col" className={rush.has(h) ? 'heat-rush' : undefined}>
              {h % 3 === 0 || h === 23 ? String(h).padStart(2, '0') : <span className="sr-only">{fmtHour(h)}</span>}
            </th>)}
          </tr></thead>
          <tbody>{heatRows.map((row, index) => <tr key={row.label}>
            <th scope="row"><span className="mode-label">{row.icon !== null && <ModeIcon index={row.icon} />}{row.label}</span>
              {row.profile.people > 0 && row.profile.people < 50 && <small>Small sample</small>}</th>
            {row.shares.map((share, h) => {
              const isActive = heatRow === index && hour === h;
              const select = () => { setHeatRow(index); setHour(h); };
              return <td key={h}><button type="button" aria-pressed={isActive} tabIndex={isActive ? 0 : -1}
                aria-label={row.label + ', ' + fmtHour(h) + ', ' + (share === null ? 'no estimate' : pct(share))}
                style={share === null ? undefined : {background: heatColor(share, heatMax)}}
                onClick={select} onFocus={select}
                onKeyDown={event => keyboardMove(event, h, index, event.currentTarget.closest('table'))}>
                {share === null ? '—' : null}
              </button></td>;
            })}
          </tr>)}</tbody>
        </table>
      </div>
      <div className="heat-bottom">
        <div className="heat-legend" aria-label={'Color scale, 0 to ' + heatMax + ' percent'}>
          <span>0%</span>{[0, .25, .5, .75, 1].map(value => <i key={value} style={{background: heatColor(value * heatMax, heatMax)}} />)}<span>{heatMax}%</span>
        </div>
        <p className="live-values" aria-live="polite"><b>{activeRow.label} · {fmtHour(hour)}</b> · {known === null ? 'No estimate' : pct(known)}
          {' · '}{integer(activeRow.profile.counts[hour])} observed {unitNoun} · {integer(activeRow.profile.people)} respondents across the day</p>
      </div>
    </section>

    <section id="moving" className="mode-analysis-block">
      <header className="explore-chart-heading"><h2>Transportation Mode Composition</h2></header>
      <p className="caption">Each bar shows how an hour’s departures are divided among modes, including Unknown. An empty bar means no departures in the selection.</p>
      <div className="mode-stack-layout">
        <div className="mode-stack-axis" aria-hidden="true"><span>100%</span><span>50%</span><span>0%</span></div>
        <div className="mode-stack-hours" role="group" aria-label="100 percent stacked mode composition by departure hour">
          {composition.map((parts, h) => <button type="button" key={h} aria-pressed={h === hour}
            aria-label={fmtHour(h) + ' Eastern Time'} onFocus={() => setHour(h)} onClick={() => setHour(h)}
            onKeyDown={event => keyboardMove(event, h)} tabIndex={h === hour ? 0 : -1}>
            {parts.map((share, i) => share === null ? null : <span key={i} style={{flexBasis: share + '%', background: colors.modes[i]}} />)}
            <small aria-hidden="true">{h % 4 === 0 || h === 23 ? String(h).padStart(2, '0') : ''}</small>
          </button>)}
        </div>
      </div>
      <div className="mode-composition-values" aria-live="polite">
        <h3>{fmtHour(hour)} ET · {integer(selectedHourCount)} observed {unitNoun}
          {selectedHourCount > 0 && selectedHourCount < 50 ? ' · small sample' : ''}</h3>
        {composition[hour].map((share, i) => <div key={data.modes[i].label}>
          <span className="mode-label"><ModeIcon index={i} />{data.modes[i].label}</span> <b>{pct(share)}</b>
        </div>)}
      </div>
    </section>
  </div>;
}
