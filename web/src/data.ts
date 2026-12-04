export type Day = 'All' | 'Weekday' | 'Weekend';
export type Unit = 'published' | 'linked';

export interface FilterCube {
  mass: number[][];
  counts: number[][];
  peopleByMask: number[];
}
export interface Profile {
  mass: number[];
  counts: number[];
  people: number;
  hourlyPeople?: number[];
}
export interface DayData {
  overall: Profile;
  modes: Profile[];
  filters: Record<string, FilterCube>;
}
export interface MobilityData {
  modes: { label: string; codes: number[] }[];
  employment: string[];
  windows: Record<string, { am: number[]; pm: number[] }>;
  published: Record<Day, DayData>;
  linked: Record<Day, DayData>;
  sensitivity: {
    contrasts: string[];
    scenarios: { label: string; scenario: string; window: string; gaps: number[] }[];
  };
}

export const hours = Array.from({ length: 24 }, (_, i) => i);
export const dayNames: Record<Day, string> = { All: 'All days', Weekday: 'Weekday', Weekend: 'Weekend' };
export const colors = {
  weekday: '#14675c', weekend: '#ad4829', groupA: '#14675c', groupB: '#ad4829',
  modes: ['#257868', '#638240', '#3c6795', '#a35438', '#826091', '#79684a', '#656d6a'],
};
export const focusGroups = { full: 'Full-time', noSeek: 'Not employed, not seeking' };
export const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
export const fmtHour = (hour: number) => String(hour).padStart(2, '0') + ':00';
export const pct = (value: number | null) => value === null ? '—' : value.toFixed(1) + '%';
export const pp = (value: number) => (value > 0 ? '+' : '') + value.toFixed(1) + ' pp';
export const integer = (value: number) => new Intl.NumberFormat('en-US').format(value);
export const hourShares = (profile: Profile) => profile.mass.map(x => percent(x, sum(profile.mass)) ?? 0);
export const percent = (value: number, base: number) => base > 0 ? 100 * value / base : null;

export function rollup(cube: FilterCube, mask: number): Profile {
  const mass = hours.map(() => 0);
  const counts = hours.map(() => 0);
  cube.mass.forEach((mode, i) => {
    if (!(mask & (1 << i))) return;
    for (const hour of hours) {
      mass[hour] += mode[hour];
      counts[hour] += cube.counts[i][hour];
    }
  });
  return { mass, counts, people: cube.peopleByMask[mask] };
}

export function shareAt(profile: Profile, period: number[]) {
  return percent(sum(period.map(hour => profile.mass[hour])), sum(profile.mass));
}
export function peak(profile: Profile) {
  const max = Math.max(...profile.mass);
  return profile.mass.flatMap((value, hour) =>
    max > 0 && Math.abs(value - max) < max * 1e-12 ? [fmtHour(hour)] : []).join(' / ');
}
export function shortEmployment(group: string) {
  return ({
    'Not employed, not seeking': 'Not employed, not seeking',
    'Unemployed, seeking': 'Unemployed, seeking work',
    'Employed, currently on leave': 'Employed, on leave',
    'Unpaid volunteer or intern': 'Volunteer or intern',
  } as Record<string, string>)[group] ?? group;
}
