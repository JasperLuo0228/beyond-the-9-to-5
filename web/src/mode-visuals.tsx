import { colors } from './theme';
import { pct, percent, type Day, type Unit } from './data';
import type { Edge } from './geo-data';

export type ModeCell = [records: number, mass: number, respondents: number];
export type ModeBreakdown = [total: ModeCell, modes: (ModeCell | null)[]];
export type Metric = 'duration' | 'distance';
export type Distribution = { all: ModeCell; valid: ModeCell; missing: ModeCell; flagged: ModeCell; bins: (ModeCell | null)[] };
export type ModeAnalysis = {
  breaks: Record<Metric, number[]>;
  distribution: Record<Day, Record<Metric, Distribution[]>>;
  zones: Record<Unit, Record<Day, Record<string, ModeBreakdown>>>;
  storyZones: Record<Day, Record<string, ModeBreakdown>[]>;
};
export type ModeFlow = { edge: Edge; color: string };
const glyphs = [
  'M13 5a1.5 1.5 0 1 0 0 .1M14 8l-3 3-3 1m3-1 2 4-2 5m2-5 4 3m-6-7 1-3',
  'M8 15a4 4 0 1 0 0 .1m12 0a4 4 0 1 0 0 .1M4 15l5-8 5 8H4m10 0 2-8h3M7 7h4',
  'M7 4h10a2 2 0 0 1 2 2v11H5V6a2 2 0 0 1 2-2Zm-2 8h14M8 17l-2 3m10-3 2 3M8 14h1m6 0h1',
  'M4 11l2-5h12l2 5v7H4Zm0 0h16m-13 3h2m6 0h2M6 18v2m12-2v2',
  'M4 11l2-5h12l2 5v7H4Zm0 0h16m-13 3h2m6 0h2M9 3h6M6 18v2m12-2v2',
  'M4 6h16l-4 5h-5l-5 8H4l2-8H4z',
  'M9 8a3 3 0 1 1 4 3c-1 .5-1 1.5-1 3m0 3v1',
];
const shortMode = ['Walk', 'Bike / micro', 'Transit', 'Private car', 'Taxi / app', 'Other', 'Unknown'];

export function ModeIcon({ index }: { index: number }) {
  return <svg className="mode-icon" viewBox="0 0 24 24" aria-hidden="true" style={{ color: colors.modes[index] }}>
    <path d={glyphs[index]} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}

export function ModeShare({ labels, breakdown, selected, onToggle, onIsolate, scope }: {
  labels: string[]; breakdown?: ModeBreakdown; selected: number; onToggle: (index: number) => void;
  onIsolate: (index: number) => void; scope: string;
}) {
  const isolated = labels.findIndex((_, index) => selected === (1 << index));
  return <section className="story-mode-share" aria-label="Map mode share">
    <div><h3>Mode share</h3><p>{scope}</p></div>
    <div className="story-mode-grid" role="group" aria-label="Transportation mode layers">
      {labels.map((label, i) => {
        const cell = breakdown?.[1][i];
        const share = cell && breakdown ? percent(cell[1], breakdown[0][1]) : null;
        return <button type="button" key={label} aria-pressed={Boolean(selected & (1 << i))}
          onClick={() => onToggle(i)} title={label + ' · ' + (share === null ? 'No released share' : pct(share))}
          aria-label={label + ' · ' + (share === null ? 'No released share' : pct(share))}>
          <ModeIcon index={i} /> <span><span className="mode-short-label">{shortMode[i]}</span>{pct(share)}</span>
        </button>;
      })}
    </div>
    <label className="story-mode-isolate"><span>Isolate a mode</span>
      <select value={isolated < 0 ? '' : isolated} onChange={event => onIsolate(Number(event.currentTarget.value))}>
        <option value="" disabled>Choose a mode</option>
        <option value="-1">Show all modes</option>
        {labels.map((label, i) => <option key={label} value={i}>{label}</option>)}
      </select>
    </label>
    <p>All modes form the denominator. A dash marks an unreleased share. Visible shares may add to less than 100%.</p>
  </section>;
}
