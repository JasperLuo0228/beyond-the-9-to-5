import type { Day, Unit } from './data';

export type ZoneProperties = { id: number; name: string; short: string; anchor: [number, number] };
type Polygon = { type: 'Polygon'; coordinates: number[][][] };
type MultiPolygon = { type: 'MultiPolygon'; coordinates: number[][][][] };
export type Zone = { type: 'Feature'; properties: ZoneProperties; geometry: Polygon | MultiPolygon };
export type Boundary = {
  type: 'FeatureCollection';
  features: Zone[];
  screen: { flows: number; zones: number };
  source: { dataset: string; map: string; sha256: string; method: string };
  findings: { title: string; metric: string; groups: { label: string; pct: number; n: number; people: number }[] }[];
};
// The compact export contains only aggregate values. All people counts are offline respondent unions.
export type Ledger = [
  n: number, mass: number, people: number, within: number, cross: number, outside: number, unknown: number,
  withinMass: number, crossMass: number, outsideMass: number, unknownMass: number,
  synthetic: number, transfer: number,
];
export type Edge = [origin: number, destination: number, n: number, mass: number, people: number, runningPeople: number];
export type ZoneStats = [n: number, mass: number, people: number, mappedDestination: number,
  offPeak: number, morning: number, afternoon: number];
export type Frame = [Ledger, Edge[]];
export type Profile = {
  hours: Frame[]; cumulativePeople: number[]; whole: Ledger; zones: Record<string, ZoneStats>;
  periods?: Record<'morning' | 'midday', Frame>;
};
export type GeoBundle = {
  employment: string[];
  profiles: Record<Day, Record<string, Profile>>;
  scales: Record<'hour' | 'cumulative' | 'period', number>;
};
export type PlayView = 'hour' | 'cumulative';
export type FlowMetric = 'share' | 'count';
export type ZoneMetric = 'offPeak' | 'morning' | 'afternoon';

export const labelledUnit: Record<Unit, string> = {
  published: 'Weighted published Trip records',
  linked: 'Unweighted linked journey starts',
};
export const sampleUnit: Record<Unit, string> = { published: 'records', linked: 'journeys' };
export const netNote = 'Animated aggregate flows between CMS survey zones. Lines do not represent actual traveled routes or live vehicle locations.';
export const zoneMetricIndex: Record<ZoneMetric, 4 | 5 | 6> = { offPeak: 4, morning: 5, afternoon: 6 };
export const zoneMetricLabel: Record<ZoneMetric, string> = { offPeak: 'Off-peak', morning: 'Morning rush', afternoon: 'Afternoon rush' };

const dataBase = import.meta.env.BASE_URL + 'data/';
export async function geoFetch<T>(file: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(dataBase + file, { signal });
  if (!response.ok) throw new Error('The geographic aggregates could not load.');
  return response.json() as Promise<T>;
}

export function selectFrame(profile: Profile, hour: number, view: PlayView): Frame {
  if (view === 'hour') return profile.hours[hour];
  const ledger = profile.hours[0][0].map(() => 0) as Ledger;
  const byPair = new Map<string, Edge>();
  for (const [total, edges] of profile.hours.slice(0, hour + 1)) {
    total.forEach((value, i) => { if (i !== 2) ledger[i] += value; });
    for (const edge of edges) {
      const key = edge[0] + '/' + edge[1];
      const running = byPair.get(key);
      byPair.set(key, [edge[0], edge[1], (running?.[2] ?? 0) + edge[2],
        (running?.[3] ?? 0) + edge[3], edge[5], edge[5]]);
    }
  }
  ledger[2] = profile.cumulativePeople[hour];
  return [ledger, [...byPair.values()]];
}
export function flowValue(edge: Edge, base: number, metric: FlowMetric) {
  return metric === 'count' ? edge[2] : base > 0 ? 100 * edge[3] / base : 0;
}
