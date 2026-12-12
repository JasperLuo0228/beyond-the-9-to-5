import { useEffect, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/dm-sans';
import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-serif/400-italic.css';
import './style.css';
import {
  colors, dayNames, fmtHour, focusGroups, hourShares, hours, integer, peak,
  pct, percent, pp, rollup, shareAt, shortEmployment, sum,
  type Day, type MobilityData, type Unit,
} from './data';
import { ChartTable, Clock, heatColor, HourControl, LineChart, Slope, type Curve } from './charts';
import Geography from './geography';
import Story from './story';

const dataUrl = import.meta.env.BASE_URL + 'data/mobility.json';
const sourceUrl = import.meta.env.BASE_URL + 'source.zip';
const midpoint = [10, 11, 12, 13, 14, 15];

function Options<T extends string>({ values, selected, onSelect, label }: {
  values: { value: T; label: string }[]; selected: T; onSelect: (value: T) => void; label: string;
}) {
  return <div className="segmented" role="group" aria-label={label}>
    {values.map(({ value, label: text }) => <button type="button" key={value}
      aria-pressed={selected === value} onClick={() => onSelect(value)}>{text}</button>)}
  </div>;
}

const dayOptions = (['All', 'Weekday', 'Weekend'] as const).map(value => ({ value, label: dayNames[value] }));
const unitOptions = [
  { value: 'published', label: 'Published records' },
  { value: 'linked', label: 'Linked journeys' },
] as const;

function UnitNote({ unit = 'published' }: { unit?: Unit }) {
  return <span className="unit-note">
    {unit === 'published' ? 'Official citywide Trip weights · published records' : 'Unweighted sample · linked journey starts'}
  </span>;
}

function Headline({ label, title, description }: { label: string; title: string; description: ReactNode }) {
  return <header className="section-head">
    <div><p className="eyebrow">{label}</p><h2>{title}</h2></div>
    <p className="section-intro">{description}</p>
  </header>;
}

function SupportingClock({ data, off, day, setDay, hour, setHour }: {
  data: MobilityData; off: number[]; day: Day; setDay: (day: Day) => void;
  hour: number; setHour: (hour: number) => void;
}) {
  const [view, setView] = useState<'clock' | 'linear'>('clock');
  const sample = data.published[day].overall;
  const overall = data.published.All.overall;
  const curve = { label: day, values: hourShares(sample), color: day === 'Weekend' ? '#ffd298' : '#b2dec3' };
  return <details className="supporting-clock wrap" id="mobility-clock">
    <summary>Open the radial Mobility Clock</summary>
    <div className="clock-panel">
      <header className="clock-heading">
        <div><p className="eyebrow">24 HOURS · EASTERN TIME</p><h2>Mobility Clock</h2></div>
        <Options values={dayOptions} selected={day} onSelect={setDay} label="Clock day" />
      </header>
      <div className={'clock-stage ' + day.toLowerCase()}>
        {view === 'clock' ? <Clock profile={sample} rush={data.windows.standard} hour={hour} onHour={setHour} day={day} />
          : <div className="clock-linear">
            <LineChart curves={[curve]} rush={data.windows.standard} hour={hour} onHour={setHour}
              label={'Hourly share of ' + day.toLowerCase() + ' weighted departures'} dark maxValue={10} />
            <HourControl id="clock-linear-hour" hour={hour} onHour={setHour} />
          </div>}
      </div>
      <div className="clock-bottom">
        <div><span className="clock-offpeak">{pct(shareAt(sample, off))}</span><span className="clock-caption"> off-peak</span></div>
        <div className="clock-actions">
          <span className="legend-item"><i className="rush-key" /> Rush windows</span>
          <button type="button" className="text-button" onClick={() => setView(view === 'clock' ? 'linear' : 'clock')}>
            {view === 'clock' ? 'Linear view' : 'Clock view'}
          </button>
        </div>
      </div>
      <p className="clock-live" aria-live="off">{fmtHour(hour)} · {pct(curve.values[hour])} of {dayNames[day].toLowerCase()} departures · {integer(sample.counts[hour])} records</p>
      <UnitNote />
    </div>
  </details>;
}

function DailyPulse({ data, off, hour, setHour }: {
  data: MobilityData; off: number[]; hour: number; setHour: (hour: number) => void;
}) {
  const worksheet = data.published;
  const weekday = worksheet.Weekday.overall;
  const weekend = worksheet.Weekend.overall;
  const weekdayOff = shareAt(weekday, off)!;
  const weekendOff = shareAt(weekend, off)!;
  const curves = [
    { label: 'Weekday', values: hourShares(weekday), color: colors.weekday },
    { label: 'Weekend', values: hourShares(weekend), color: colors.weekend, dashed: true },
  ];
  return <section id="daily-pulse" className="chapter">
    <div className="wrap">
      <Headline label="WHEN NEW YORK MOVES" title="The city’s daily pulse"
        description={<>Weekday departures cluster around the commute. On weekends a larger share falls outside the two rush windows, and the busiest hour moves earlier.</>} />
      <div className="stat-band">
        <div><strong>{pct(weekdayOff)}</strong><span>Weekday off-peak</span></div>
        <div><strong>{pct(weekendOff)}</strong><span>Weekend off-peak</span></div>
        <div><strong>{(weekendOff - weekdayOff).toFixed(1)}<small> pp</small></strong><span>Weekend–weekday gap</span></div>
      </div>
      <figure className="figure paper-chart">
        <header className="figure-head"><div><h3>A day in departures</h3><UnitNote /></div>
          <div className="line-legend">{curves.map(curve => <span key={curve.label} className="legend-item">
            <i className={curve.dashed ? 'line-swatch dashed' : 'line-swatch'} style={{ color: curve.color }} /> {curve.label}</span>)}</div>
        </header>
        <LineChart curves={curves} hour={hour} onHour={setHour} rush={data.windows.standard}
          label="Weighted share of departures within weekdays and weekends, across 24 hours" />
        <div className="chart-footer">
          <HourControl id="daily-hour" hour={hour} onHour={setHour} />
          <p className="live-values" aria-live="polite"><b>{fmtHour(hour)} ET</b> · Weekday {pct(curves[0].values[hour])} · Weekend {pct(curves[1].values[hour])}</p>
        </div>
        <figcaption>Shading marks 07:00–09:59 and 16:00–18:59 ET. The weighted weekday profile peaks at <b>{peak(weekday)}</b> and the weekend profile at <b>{peak(weekend)}</b>. Each line sums to 100% within its day type.</figcaption>
        <ChartTable curves={curves} label="View the hourly values as a table" />
      </figure>
    </div>
  </section>;
}

function CityAtHour({ data }: { data: MobilityData }) {
  const [hour, setHour] = useState(6);
  const [view, setView] = useState<'mix' | 'timing'>('mix');
  const [modeIndex, setMode] = useState(data.modes.findIndex(mode => mode.label === 'Public transit'));
  const { overall, modes } = data.published.All;
  const transitIndex = data.modes.findIndex(mode => mode.label === 'Public transit');
  const transit = modes[transitIndex];
  const transitAtSix = percent(transit.mass[6], overall.mass[6]);
  const allMass = sum(overall.mass);
  const selectedBase = overall.mass[hour];
  const mode = modes[modeIndex];
  const timing = { label: data.modes[modeIndex].label, values: hourShares(mode), color: colors.modes[modeIndex] };
  return <section id="moving" className="chapter tinted">
    <div className="wrap">
      <Headline label="MODES OF TRAVEL" title="NYC at any hour"
        description={<>At <b>06:00</b>, public transit makes up <b>{pct(transitAtSix)}</b> of weighted departures. But across public transit’s own departures, its peak is <b>{peak(transit)}</b>. One measure asks <em>which mode at this hour</em>; the other asks <em>which hour for this mode</em>.</>} />
      <div className="story-grid mode-grid">
        <aside className="story-aside">
          <UnitNote />
          <h3>Choose an hour</h3>
          <div className="selected-time" aria-hidden="true">{fmtHour(hour)}<small> ET</small></div>
          <HourControl id="mode-hour" hour={hour} onHour={setHour} />
          <p className="sample-meta" aria-live="polite">{integer(overall.counts[hour])} published records · {integer(overall.hourlyPeople![hour])} distinct respondents in this hour</p>
          <div className="denominator-note"><b>Two perspectives</b><p>Mode mix, P(mode | hour), divides by all activity in the selected hour. Mode timing, P(hour | mode), divides by all activity on the selected mode.</p></div>
        </aside>
        <figure className="figure mode-figure paper-chart">
          <Options values={[{ value: 'mix', label: 'Mode mix at this hour' }, { value: 'timing', label: 'Timing within a mode' }]}
            selected={view} onSelect={setView} label="Mode chart conditioning" />
          {view === 'mix' ? <>
            <h3>How people travel at {fmtHour(hour)}</h3>
            <div className="mix-label"><span>Mode</span><span>{fmtHour(hour)}</span><span>Other hours</span></div>
            <ul className="mix-list">
              {data.modes.map((item, i) => {
                const current = percent(modes[i].mass[hour], selectedBase);
                const rest = percent(sum(modes[i].mass) - modes[i].mass[hour], allMass - selectedBase);
                return <li key={item.label}>
                  <div className="mix-label"><span><i style={{ background: colors.modes[i] }} />{item.label}</span>
                    <b>{pct(current)}</b><span>{pct(rest)}</span></div>
                  <div className="mix-track" aria-hidden="true">
                    <span style={{ width: (current ?? 0) + '%', background: colors.modes[i] }} />
                    <i style={{ left: (rest ?? 0) + '%' }} />
                  </div>
                  <small>{integer(modes[i].counts[hour])} records · {integer(modes[i].hourlyPeople![hour])} respondents</small>
                </li>;
              })}
            </ul>
            <figcaption>Each percentage column sums to 100% before rounding, including Unknown. The narrow marker shows the share across all other hours combined.</figcaption>
          </> : <>
            <label className="select-label" htmlFor="rhythm-mode">Transportation mode
              <select id="rhythm-mode" value={modeIndex} onChange={event => setMode(Number(event.currentTarget.value))}>
                {data.modes.map((item, i) => <option key={item.label} value={i}>{item.label}</option>)}
              </select>
            </label>
            <LineChart curves={[timing]} hour={hour} onHour={setHour} rush={data.windows.standard}
              label={'Weighted share of daily departures within ' + timing.label} />
            <p className="live-values"><b>{pct(timing.values[hour])}</b> of this mode’s departures occur at {fmtHour(hour)}. Peak: {peak(mode)}.</p>
            <figcaption>{integer(sum(mode.counts))} published records · {integer(mode.people)} distinct respondents using this mode.</figcaption>
            <ChartTable curves={[timing]} label="View the hourly values as a table" />
          </>}
        </figure>
      </div>
    </div>
  </section>;
}

function EmploymentSelect({ id, text, value, change, groups }: {
  id: string; text: string; value: string; change: (x: string) => void; groups: string[];
}) {
  return <label className="select-label" htmlFor={id}>{text}
    <select id={id} value={value} onChange={event => change(event.currentTarget.value)}>
      {groups.map(group => <option key={group} value={group}>{shortEmployment(group)}</option>)}
    </select>
  </label>;
}

function EmploymentStory({ data, off, allMask }: { data: MobilityData; off: number[]; allMask: number }) {
  // Employment comparison update: linked mode, window, and group controls.
  const [a, setA] = useState(focusGroups.full);
  const [b, setB] = useState(focusGroups.noSeek);
  const [mode, setMode] = useState('All modes');
  const [windowKey, setWindowKey] = useState('standard');
  const groups = data.employment.slice(1);
  const majorModes = ['Public transit', 'Walking', 'Private vehicle'];
  const modeOptions = ['All modes', ...majorModes].map(value => ({ value, label: value }));
  const windowOptions = [
    { value: 'standard', label: 'Standard' },
    { value: 'expanded', label: 'Expanded' },
    { value: 'narrow', label: 'Narrow' },
  ];
  const mask = mode === 'All modes' ? allMask : 1 << data.modes.findIndex(item => item.label === mode);
  const selectedWindow = data.windows[windowKey];
  const offFor = (key: string) => key === 'standard' ? off : hours.filter(hour =>
    !data.windows[key].am.includes(hour) && !data.windows[key].pm.includes(hour));
  const selectedOff = offFor(windowKey);
  const forGroup = (group: string, day: Day, selectedMask = mask) =>
    rollup(data.published[day].filters[group], selectedMask);
  const profiles = [a, b].map(group => ({
    group, weekday: forGroup(group, 'Weekday'), weekend: forGroup(group, 'Weekend'),
  }));
  const lines = profiles.map((row, i) => ({
    label: shortEmployment(row.group),
    weekday: shareAt(row.weekday, selectedOff), weekend: shareAt(row.weekend, selectedOff),
    color: i ? colors.groupB : colors.groupA, dashed: i === 1,
  }));
  const difference = (first: number | null, second: number | null) =>
    first === null || second === null ? null : second - first;
  const weekdayGap = difference(lines[0].weekday, lines[1].weekday);
  const weekendGap = difference(lines[0].weekend, lines[1].weekend);
  const formatGap = (value: number | null) => value === null ? '—' : pp(value);
  const windowText = (key: string) => {
    const range = (values: number[]) => fmtHour(values[0]) + '–' + fmtHour(values[values.length - 1]).slice(0, 3) + '59';
    return range(data.windows[key].am) + ' and ' + range(data.windows[key].pm) + ' ET';
  };
  const unavailable = lines.some(line => line.weekday === null || line.weekend === null);
  const smallBase = profiles.some(row => row.weekday.people < 50 || row.weekend.people < 50);
  const reset = () => { setA(focusGroups.full); setB(focusGroups.noSeek); setMode('All modes'); setWindowKey('standard'); };

  return <section id="work" className="chapter employment-comparison">
    <div className="wrap">
      <Headline label="WORK AND THE CLOCK" title="Beyond the 9-to-5"
        description={<>How does the employment gap change on weekends? Compare the same two groups within a transportation mode, then check a different rush-hour definition.</>} />
      <div className="story-grid employment-grid">
        <figure className="figure paper-chart slope-figure">
          <header className="figure-head">
            <div><h3>From weekday to weekend</h3><UnitNote /></div>
            <button type="button" className="text-button" onClick={reset}>Reset comparison</button>
          </header>
          <div className="control-pair">
            <EmploymentSelect id="work-group-a" text="Group A · solid line" value={a} change={setA} groups={groups} />
            <EmploymentSelect id="work-group-b" text="Group B · dashed line" value={b} change={setB} groups={groups} />
          </div>
          <div className="employment-mode-control">
            <p className="field-title">Transportation mode</p>
            <Options values={modeOptions} selected={mode} onSelect={setMode} label="Employment comparison transportation mode" />
          </div>
          <p className="caption employment-selection">{mode} · {windowOptions.find(item => item.value === windowKey)!.label} rush windows: {windowText(windowKey)}</p>
          {a === b && <p className="small-sample">The same group is selected twice. Choose different groups to compare employment patterns.</p>}
          {unavailable && <p className="small-sample">No departure activity is available for at least one selected group/day. Missing estimates are shown as —.</p>}
          <div className="employment-gap-cards" aria-label="Group B minus Group A off-peak gaps">
            <div><span>Weekday gap</span><strong>{formatGap(weekdayGap)}</strong></div>
            <div><span>Weekend gap</span><strong>{formatGap(weekendGap)}</strong></div>
          </div>
          <p className="caption">Gap = Group B minus Group A. Positive means Group B has a higher off-peak share.</p>
          <Slope lines={lines} domain={[0, 100]} />
          <p className="employment-live caption" role="status" aria-live="polite">
            {unavailable ? 'Select a different group or mode to obtain both day-type estimates.' :
              <>For {mode.toLowerCase()}, the estimated gap is <b>{formatGap(weekdayGap)}</b> on weekdays and <b>{formatGap(weekendGap)}</b> on weekends.</>}
          </p>
          <div className="table-scroll"><table className="slope-table">
            <thead><tr><th scope="col">Employment group</th><th scope="col">Weekday</th><th scope="col">Weekend</th></tr></thead>
            <tbody>{lines.map((item, i) => <tr key={i}>
              <th scope="row"><i className={item.dashed ? 'line-swatch dashed' : 'line-swatch'} style={{ color: item.color }} />{item.label}</th>
              <td>{pct(item.weekday)}<small className="employment-base">{integer(profiles[i].weekday.people)} respondents</small></td>
              <td>{pct(item.weekend)}<small className="employment-base">{integer(profiles[i].weekend.people)} respondents</small></td>
            </tr>)}</tbody>
          </table></div>
          {smallBase && <p className="small-sample">Small sample: at least one selected group/day has fewer than 50 distinct respondents. This flag is not a precision estimate.</p>}
          <figcaption>Each percentage is the weighted share of departures outside the selected rush windows, within its employment group, mode selection, and day type. Respondents can contribute to both day types.</figcaption>
          <details className="employment-window-check">
            <summary>Does the result depend on the rush-hour definition?</summary>
            <p className="caption">The same selected groups and mode are used in every row. Choose a definition to update the chart.</p>
            <Options values={windowOptions} selected={windowKey} onSelect={setWindowKey} label="Employment comparison rush-hour definition" />
            <div className="table-scroll"><table>
              <thead><tr><th scope="col">Definition</th><th scope="col">Rush windows · ET</th><th scope="col">Weekday gap</th><th scope="col">Weekend gap</th></tr></thead>
              <tbody>{windowOptions.map(option => {
                const windowOff = offFor(option.value);
                const gap = (day: 'weekday' | 'weekend') => difference(shareAt(profiles[0][day], windowOff), shareAt(profiles[1][day], windowOff));
                return <tr key={option.value} data-selected={windowKey === option.value}>
                  <th scope="row">{option.label}</th><td>{windowText(option.value).replace(' ET', '')}</td>
                  <td>{formatGap(gap('weekday'))}</td><td>{formatGap(gap('weekend'))}</td>
                </tr>;
              })}</tbody>
            </table></div>
            <p className="caption">This checks time-window definitions only. The published-record unit and official Trip weights stay fixed. It does not establish statistical significance or test alternative journey weights.</p>
          </details>
        </figure>
        <aside className="work-aside">
          <p className="eyebrow">READING THE CHANGE</p>
          <h3>Who changes more?</h3>
          <p>Within {mode.toLowerCase()}, compare each group's off-peak share from weekday to weekend.</p>
          <div className="employment-changes">
            {lines.map((line, i) => <div key={i}>
              <span><i className={line.dashed ? 'line-swatch dashed' : 'line-swatch'} style={{ color: line.color }} />{line.label}</span>
              <strong>{formatGap(difference(line.weekday, line.weekend))}</strong>
              <small>Weekend minus weekday</small>
            </div>)}
          </div>
          <p className="caption">These compare group-level departure distributions; they do not measure a change for every individual.</p>
          <p className="eyebrow employment-within-heading">THE WEEKDAY GAP, WITHIN MODES</p>
          <h3>Check the mode mix</h3>
          <p>Group B minus Group A under the selected rush definition. Select a mode to update the comparison.</p>
          <div className="employment-mode-links">
            {majorModes.map(label => {
              const index = data.modes.findIndex(item => item.label === label);
              const left = forGroup(a, 'Weekday', 1 << index);
              const right = forGroup(b, 'Weekday', 1 << index);
              const gap = difference(shareAt(left, selectedOff), shareAt(right, selectedOff));
              const sparse = left.people < 50 || right.people < 50;
              return <button type="button" key={label} aria-pressed={mode === label} onClick={() => setMode(label)}>
                <span><i style={{ background: colors.modes[index] }} />{label}</span><strong>{formatGap(gap)}</strong>
                {sparse && <small>Small sample · fewer than 50 respondents in at least one group</small>}
              </button>;
            })}
          </div>
          <p className="caption">Survey-period descriptive associations, not causal effects. A small gap or a sign reversal is not evidence of a statistically significant difference.</p>
        </aside>
      </div>
    </div>
  </section>;
}


function EmploymentTiming({ data, allMask }: { data: MobilityData; allMask: number }) {
  const [heatDay, setHeatDay] = useState<Day>('All');
  const [heatGroup, setHeatGroup] = useState(focusGroups.full);
  const [heatHour, setHeatHour] = useState(17);
  const groups = data.employment.slice(1);
  const forGroup = (group: string, day: Day) => rollup(data.published[day].filters[group], allMask);
  const heatRows = groups.map(group => {
    const profile = forGroup(group, heatDay);
    return { label: group, profile, shares: hourShares(profile) };
  });
  const heatSelected = heatRows.find(row => row.label === heatGroup)!;
  const heatMax = Math.ceil(Math.max(...heatRows.flatMap(row => row.shares)));
  return <section id="employment-timing" className="chapter">
    <div className="wrap">
      <figure className="figure paper-chart heat-figure">
        <header className="figure-head">
          <div><h3>When each employment group departs</h3><UnitNote /></div>
          <Options values={dayOptions} selected={heatDay} onSelect={setHeatDay} label="Heatmap day" />
        </header>
        <p className="caption">Darker cells show a larger share of that employment group’s departures. Select a cell or scroll to see every hour.</p>
        <div className="heat-scroll" tabIndex={0} aria-label="Scrollable 24-hour employment heatmap">
          <table className="heatmap">
            <thead><tr><th scope="col">Employment</th>{hours.map(hour => <th key={hour} scope="col">
              {hour % 3 === 0 || hour === 23 ? String(hour).padStart(2, '0') : <span className="sr-only">{fmtHour(hour)}</span>}</th>)}</tr></thead>
            <tbody>{heatRows.map(row => <tr key={row.label}>
              <th scope="row">{shortEmployment(row.label)}{row.profile.people < 50 && <small>Small sample</small>}</th>
              {hours.map(hour => <td key={hour}>
                <button type="button" style={{ background: heatColor(row.shares[hour], heatMax) }}
                  aria-label={shortEmployment(row.label) + ', ' + fmtHour(hour) + ', ' + pct(row.shares[hour])}
                  aria-pressed={heatGroup === row.label && heatHour === hour}
                  tabIndex={heatHour === hour ? 0 : -1}
                  onKeyDown={event => {
                    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                    event.preventDefault();
                    const next = Math.max(0, Math.min(23, hour + (event.key === 'ArrowRight' ? 1 : -1)));
                    const cells = event.currentTarget.closest('tr')!.querySelectorAll('button');
                    cells[next]?.focus();
                  }}
                  onFocus={() => { setHeatGroup(row.label); setHeatHour(hour); }}
                  onClick={() => { setHeatGroup(row.label); setHeatHour(hour); }}
                />
              </td>)}
            </tr>)}</tbody>
          </table>
        </div>
        <div className="heat-bottom">
          <div className="heat-legend" aria-label={'Color scale, 0 to ' + heatMax + ' percent'}>
            <span>0%</span>{[0, .2, .4, .6, .8, 1].map(value => <i key={value} style={{ background: heatColor(value * heatMax, heatMax) }} />)}<span>{heatMax}%</span>
          </div>
          <p className="live-values" aria-live="polite"><b>{shortEmployment(heatGroup)} · {fmtHour(heatHour)}</b> · {pct(heatSelected.shares[heatHour])} · {integer(heatSelected.profile.counts[heatHour])} records ({integer(heatSelected.profile.people)} respondents in the group)</p>
        </div>
        <ChartTable curves={heatRows.map(row => ({ label: shortEmployment(row.label), values: row.shares, color: '' }))}
          label="View the heatmap values as a table" />
      </figure>
    </div>
  </section>;
}

function Explorer({ data, off, allMask }: { data: MobilityData; off: number[]; allMask: number }) {
  const [unit, setUnit] = useState<Unit>('published');
  const [day, setDay] = useState<Day>('All');
  const [mask, setMask] = useState(allMask);
  const [a, setA] = useState(focusGroups.full);
  const [b, setB] = useState(focusGroups.noSeek);
  const [hour, setHour] = useState(17);
  const filtered = data[unit][day].filters;
  const groups = [
    { label: a, profile: rollup(filtered[a], mask), color: colors.groupA, dashed: false },
    { label: b, profile: rollup(filtered[b], mask), color: colors.groupB, dashed: true },
  ];
  const curves: Curve[] = groups.filter(group => sum(group.profile.mass) > 0).map(group => ({
    ...group, label: shortEmployment(group.label), values: hourShares(group.profile),
  }));
  const unitName = unit === 'published' ? 'published records' : 'linked journeys';
  const selectedModes = data.modes.filter((_, i) => mask & (1 << i));
  return <section id="departure-profiles" className="chapter explorer">
    <div className="wrap">
      <Headline label="INTERACTIVE EXPLORER" title="Explore your rhythm"
        description={<>Compare two employment groups across the modes and days you choose. Each line is normalized within its own selection.</>} />
      <div className="explorer-layout">
        <div className="explorer-controls">
          <div><p className="field-title">Analysis unit</p>
            <Options values={[...unitOptions]} selected={unit} onSelect={setUnit} label="Explorer analytical unit" /></div>
          <div><p className="field-title">Departure day</p>
            <Options values={dayOptions} selected={day} onSelect={setDay} label="Explorer day" /></div>
          <details className="mode-picker" open>
            <summary>Transportation modes <span>{selectedModes.length} of {data.modes.length}</span></summary>
            <div className="mode-choice-actions">
              <button type="button" onClick={() => setMask(allMask)}>Select all</button>
              <button type="button" onClick={() => setMask(0)}>Clear</button>
            </div>
            {data.modes.map((mode, i) => <label key={mode.label}>
              <input type="checkbox" checked={Boolean(mask & (1 << i))}
                onChange={() => setMask(current => current ^ (1 << i))} />
              <i style={{ background: colors.modes[i] }} />{mode.label}
            </label>)}
          </details>
          <EmploymentSelect id="explorer-group-a" text="Group A" value={a} change={setA} groups={data.employment} />
          <EmploymentSelect id="explorer-group-b" text="Group B" value={b} change={setB} groups={data.employment} />
        </div>
        <div className="explorer-results">
          <div className="explorer-heading"><h3>{dayNames[day]} · {unitName}</h3><UnitNote unit={unit} /></div>
          <div className="group-results" aria-live="polite">
            {groups.map((group, i) => <div className="group-summary" key={i} style={{ borderTopColor: group.color }}>
              <h4><i className={group.dashed ? 'line-swatch dashed' : 'line-swatch'} style={{ color: group.color }} />{shortEmployment(group.label)}</h4>
              <p className="sample-meta">{integer(sum(group.profile.counts))} {unitName} · {integer(group.profile.people)} respondents</p>
              {group.profile.people > 0 && group.profile.people < 50 && <p className="small-sample">Small sample · fewer than 50 respondents</p>}
              {mask !== 0 && group.profile.people === 0 && <p className="small-sample">No observations for this group and selection.</p>}
              <dl><div><dt>Off-peak</dt><dd>{pct(shareAt(group.profile, off))}</dd></div>
                <div><dt>Midday</dt><dd>{pct(shareAt(group.profile, midpoint))}</dd></div></dl>
            </div>)}
          </div>
          {curves.length ? <>
            <LineChart curves={curves} hour={hour} onHour={setHour} rush={data.windows.standard}
              label={'Hourly shares by selected group, ' + unitName + ', ' + dayNames[day]} />
            <div className="chart-footer"><HourControl id="explorer-hour" hour={hour} onHour={setHour} />
              <p className="live-values" aria-live="polite">
                <b>{fmtHour(hour)} ET</b>{curves.map((curve, i) => <span key={i}> · {curve.label} {pct(curve.values[hour])}</span>)}
              </p>
            </div>
            <ChartTable curves={curves} label="View the comparison as a table" />
          </> : <p className="empty-state" role="status">{mask === 0
            ? 'Select at least one transportation mode to see departures.'
            : 'There are no observations for these selections. Try another group, day, or mode.'}</p>}
          <p className="caption">Sample sizes are unweighted. Respondents may contribute to both selections. Midday is 10:00–15:59 ET.</p>
        </div>
      </div>
    </div>
  </section>;
}

function Method({ data }: { data: MobilityData }) {
  const [contrast, setContrast] = useState(0);
  const max = Math.ceil(Math.max(...data.sensitivity.scenarios.flatMap(row => row.gaps.map(Math.abs))) / 5) * 5;
  const showWindow = (range: number[]) => fmtHour(range[0]) + '–' + fmtHour(range.at(-1)!).slice(0, 2) + ':59';
  return <section id="methodology" className="chapter methodology">
    <div className="wrap">
      <Headline label="METHODS AND SOURCES" title="How we read the survey"
        description={<>The same records can answer different questions depending on what counts as a departure. Here is how the survey was used and what changes when those choices change.</>} />
      <div className="method-grid">
        <div className="method-accordion">
          <details open><summary>Who and when the survey covers</summary><p>NYC DOT fielded the 2024 Citywide Mobility Survey from May 6 to June 22, 2024. This analysis describes departures by surveyed adult NYC residents in the sampling frame, including travel outside the city. It does not represent visitors, all movement in NYC, or year-round travel.</p></details>
          <details><summary>Published records and linked journeys</summary><p>The main view uses {integer(sum(data.published.All.overall.counts))} published Trip records from {integer(data.published.All.overall.people)} respondents, with official citywide Trip weights. Some records are journey components. The companion view uses {integer(sum(data.linked.All.overall.counts))} linked journeys from {integer(data.linked.All.overall.people)} respondents, one first departure per linked trip, without weights.</p></details>
          <details><summary>Synthetic access and egress</summary><p>DOT adds synthetic records when a transit access or egress leg is missing. An access timestamp can be copied from the next transit component. It may therefore be later than the actual journey start. The no-synthetic sensitivity keeps the same official weights and removes those rows.</p></details>
          <details><summary>Weights, diary length, and uncertainty</summary><p>Trip weights apply to published rows. NYC DOT provides no official linked-journey weight. The candidate first-component weight appears only in sensitivity analysis. Smartphone diaries are longer than web and phone diaries, so the unweighted journey sample gives more influence to people with more trips or recorded days. These are descriptive comparisons, with no significance or causal claims.</p></details>
          <details><summary>Mode mappings and missing categories</summary><p>Unknown mode remains in the share denominator. The explorer shows all observed employment groups. Fewer than 50 distinct respondents is flagged as a small sample.</p>
            <ul className="crosswalk">{data.modes.map(mode => <li key={mode.label}>{mode.label} · {mode.label === 'Unknown'
              ? '995, blank, or unrecognized' : mode.codes.join(', ')}</li>)}</ul></details>
          <details><summary>Survey sources and project code</summary>
            <ul className="source-links">
              <li><a href="https://data.cityofnewyork.us/d/wgnh-qwsg">2024 CMS Trip</a></li>
              <li><a href="https://data.cityofnewyork.us/d/i2im-iqtt">2024 CMS Person</a></li>
              <li><a href="https://data.cityofnewyork.us/d/naav-ygga">2024 CMS Day</a></li>
              <li><a href="https://data.cityofnewyork.us/d/5mb3-padx">2024 CMS Household</a></li>
              <li><a href="https://data.cityofnewyork.us/d/sx7h-iavd">CMS Survey Zone Boundaries</a></li>
              <li><a href="https://www.nyc.gov/html/dot/downloads/pdf/2024-cms-user-guide.pdf">NYC DOT CMS User Guide</a></li>
              <li><a href="https://www.nyc.gov/html/dot/downloads/pdf/2024-cms-report.pdf">2024 CMS Survey Results</a></li>
              <li><a href={sourceUrl} download>Download project frontend and export source</a></li>
            </ul>
          </details>
        </div>
        <figure className="figure paper-chart sensitivity">
          <h3>What holds across analyses?</h3>
          <label className="select-label" htmlFor="sensitivity-contrast">Off-peak contrast
            <select id="sensitivity-contrast" value={contrast} onChange={event => setContrast(Number(event.currentTarget.value))}>
              {data.sensitivity.contrasts.map((name, i) => <option key={name} value={i}>{name}</option>)}
            </select>
          </label>
          <ul className="sensitivity-list">{data.sensitivity.scenarios.map(row => <li key={row.label}>
            <div><span>{row.label}</span><b>{pp(row.gaps[contrast])}</b></div>
            <div className="sensitivity-track" aria-hidden="true"><span style={{
              width: (Math.abs(row.gaps[contrast]) / max * 100) + '%',
              background: row.scenario.startsWith('linked') ? '#3c6795' : colors.weekday,
            }} /></div>
          </li>)}</ul>
          <figcaption>The direction holds for each gap. The weekend daily peak shifts from {peak(data.published.Weekend.overall)} for weighted published records to {peak(data.linked.Weekend.overall)} for unweighted linked starts. The sample-level candidate is shown for sensitivity only.</figcaption>
          <details className="chart-table"><summary>See the alternate rush windows</summary>
            <p className="caption">Expanded windows are {showWindow(data.windows.expanded.am)} and {showWindow(data.windows.expanded.pm)}. Narrow windows are {showWindow(data.windows.narrow.am)} and {showWindow(data.windows.narrow.pm)}. All times are Eastern.</p>
          </details>
        </figure>
      </div>
    </div>
  </section>;
}

type Experience = 'story' | 'explore' | 'behind';
function experienceFor(hash: string): Experience {
  if (['#explore', '#nyc-in-motion', '#geography', '#two-new-yorks', '#zone-distribution',
    '#spatial-comparisons', '#zone-timing', '#departure-profiles', '#work'].includes(hash)) return 'explore';
  if (['#behind', '#methodology', '#daily-pulse', '#moving', '#mobility-clock', '#employment-timing'].includes(hash)) return 'behind';
  return 'story';
}

function App() {
  const [data, setData] = useState<MobilityData | null>(null);
  const [hour, setHour] = useState(17);
  const [day, setDay] = useState<Day>('Weekday');
  const [error, setError] = useState(false);
  const [hash, setHash] = useState(location.hash);
  const experience = experienceFor(hash);
  useEffect(() => {
    const syncLocation = () => setHash(location.hash);
    window.addEventListener('hashchange', syncLocation);
    return () => window.removeEventListener('hashchange', syncLocation);
  }, []);
  useEffect(() => {
    if (!data || hash === '#main') return;
    const id = hash.slice(1);
    const frame = requestAnimationFrame(() => {
      const fallback = id === 'two-new-yorks' ? 'spatial-comparisons' : id === 'zone-distribution' ? 'zone-timing' : '';
      const target = document.getElementById(id) ?? document.getElementById(fallback);
      if (!target || id === 'story') {
        if (!id || id === 'top' || id === 'story') window.scrollTo({ top: 0, behavior: 'instant' });
        return;
      }
      if (target instanceof HTMLDetailsElement) target.open = true;
      for (let parent = target.closest('details'); parent; parent = parent.parentElement?.closest('details') ?? null) {
        parent.open = true;
      }
      target.scrollIntoView({ block: 'start', behavior: 'instant' });
    });
    return () => cancelAnimationFrame(frame);
  }, [data, hash]);
  useEffect(() => {
    const controller = new AbortController();
    fetch(dataUrl, { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('Aggregate file not available');
        return response.json();
      })
      .then(payload => setData(payload as MobilityData))
      .catch(error => { if (error.name !== 'AbortError') setError(true); });
    return () => controller.abort();
  }, []);
  const off = data ? hours.filter(value => !data.windows.standard.am.includes(value) && !data.windows.standard.pm.includes(value)) : [];
  const allMask = data ? (1 << data.modes.length) - 1 : 0;
  return <>
    <a href="#main" className="skip-link" onClick={event => {
      event.preventDefault();
      document.getElementById('main')?.focus();
    }}>Skip to content</a>
    <header className="site-header">
      <div className="wrap masthead">
        <a className="brand" href="#story"><span className="brand-mark" aria-hidden="true" />Beyond the 9-to-5</a>
        <nav className="experience-nav" aria-label="Site sections">
          {([['story', 'The Story'], ['explore', 'Explore'], ['behind', 'Behind the Data']] as const).map(([id, label]) =>
            <a key={id} href={'#' + id} aria-current={experience === id ? 'page' : undefined}>{label}</a>)}
        </nav>
      </div>
    </header>
    <main id="main" tabIndex={-1}>
      {error ? <p className="wrap load-message" role="alert">The survey aggregates could not load. Reload the page to try again.</p>
        : !data ? <p className="wrap load-message" role="status">Loading the survey aggregates…</p>
        : experience === 'story' ? <Story data={data} />
        : experience === 'explore' ? <div id="explore" className="experience">
          <header className="experience-intro wrap">
            <h1>Explore</h1>
            <p>See where departures happen, then compare the hours and schedules that interest you.</p>
            <nav className="experience-tools" aria-label="Explore tools">
              <a href="#nyc-in-motion">Flow map</a><a href="#spatial-comparisons">Paired maps</a>
              <a href="#zone-timing">Zone timing</a><a href="#departure-profiles">Departure profiles</a>
              <a href="#work">Employment comparisons</a>
            </nav>
          </header>
          <Geography data={data} day={day} setDay={setDay} hour={hour} setHour={setHour} />
          <Explorer data={data} off={off} allMask={allMask} />
          <EmploymentStory data={data} off={off} allMask={allMask} />
        </div> : <div id="behind" className="experience">
          <header className="experience-intro wrap">
            <h1>Behind the Data</h1>
            <nav className="experience-tools" aria-label="Methods and figures">
              <a href="#methodology">Methods and sources</a><a href="#daily-pulse">Weekday and weekend</a>
              <a href="#moving">Mode timing and mix</a><a href="#employment-timing">Employment timing</a><a href="#mobility-clock">Radial clock</a>
            </nav>
          </header>
          <Method data={data} />
          <SupportingClock data={data} off={off} day={day} setDay={setDay} hour={hour} setHour={setHour} />
          <DailyPulse data={data} off={off} hour={hour} setHour={setHour} />
          <CityAtHour data={data} />
          <EmploymentTiming data={data} allMask={allMask} />
        </div>}
    </main>
    <footer className="site-footer"><div className="wrap">
      <div><b>Beyond the 9-to-5</b><p>Ruiming Luo, Yuhan Chi, and Yihan Wang · Columbia University STAT5702</p></div>
      <a href="https://www.nyc.gov/opendata">NYC Open Data</a><a href={sourceUrl} download>Project source</a>
    </div></footer>
  </>;
}

createRoot(document.getElementById('root')!).render(<App />);
