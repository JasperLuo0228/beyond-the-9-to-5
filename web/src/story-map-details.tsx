import type { ReactNode } from 'react';
import { fmtHour, hours, integer, pct, percent, type MobilityData } from './data';
import type { Boundary, Edge, Frame, Profile } from './geo-data';

export type MapSelection = { zone: number } | { pair: [number, number] };
export const weight = (mass: number) => integer(Math.round(mass));
const sumWeights = (edges: Edge[]) => edges.reduce((total, edge) => total + edge[3], 0);

export function zoneTotals(edges: Edge[], zone: number) {
  const inbound = sumWeights(edges.filter(([origin, destination]) => destination === zone && origin !== zone));
  const outbound = sumWeights(edges.filter(([origin, destination]) => origin === zone && destination !== zone));
  const within = edges.find(([origin, destination]) => origin === zone && destination === zone)?.[3];
  return { inbound, outbound, within, total: inbound + outbound + (within ?? 0) };
}

const findPair = (edges: Edge[], pair: [number, number]) =>
  edges.find(([origin, destination]) => origin === pair[0] && destination === pair[1]);

export default function StoryMapDetails({ boundary, frame, profile, modeProfiles, modes, selection, onSelect,
  hour, onHour, scope, modeShare }: {
  boundary: Boundary; frame: Frame; profile: Profile; modeProfiles: (Profile | undefined)[]; modes: MobilityData['modes'];
  selection: MapSelection | null; onSelect: (value: MapSelection | null) => void;
  hour: number; onHour: (hour: number) => void; scope: string; modeShare: ReactNode;
}) {
  const name = (zone: number) => boundary.features.find(feature => feature.properties.id === zone)?.properties.short ?? '';
  const pair = selection && 'pair' in selection ? selection.pair : null;
  const zone = selection && 'zone' in selection ? selection.zone : null;
  const edge = pair ? findPair(frame[1], pair) : undefined;
  const totals = zone === null ? null : zoneTotals(frame[1], zone);
  const connections = frame[1].filter(([origin, destination]) => zone === null || origin === zone || destination === zone)
    .sort((a, b) => b[3] - a[3]);
  const labelPair = ([origin, destination]: [number, number]) => origin === destination
    ? 'Within ' + name(origin) : name(origin) + ' → ' + name(destination);
  const series = profile.hours.map(([, edges]) => {
    if (pair) return findPair(edges, pair)?.[3];
    if (zone !== null) return zoneTotals(edges, zone).total || undefined;
    return undefined;
  });
  const max = Math.max(1, ...series.map(value => value ?? 0));

  return <aside className="story-map-details" aria-label="Story map details">
    <div className="story-map-pickers">
      <label><span>Survey zone</span>
        <select value={zone ?? ''} onChange={event => onSelect(event.currentTarget.value ? { zone: Number(event.currentTarget.value) } : null)}>
          <option value="">Choose a zone</option>
          {boundary.features.map(({ properties }) => <option key={properties.id} value={properties.id}>{properties.short}</option>)}
        </select>
      </label>
      <label><span>Released connection</span>
        <select value={pair?.join('/') ?? ''} onChange={event => {
          const value = event.currentTarget.value;
          const chosen = connections.find(([origin, destination]) => origin + '/' + destination === value);
          onSelect(chosen ? { pair: [chosen[0], chosen[1]] } : zone !== null ? { zone } : null);
        }}>
          <option value="">Choose a connection</option>
          {pair && !edge && <option value={pair.join('/')}>{labelPair(pair)} · unavailable</option>}
          {connections.map(([origin, destination]) => <option key={origin + '/' + destination} value={origin + '/' + destination}>
            {labelPair([origin, destination])}
          </option>)}
        </select>
      </label>
    </div>
    {selection && <>
      <div className="story-map-detail-head">
        <h3>{pair ? labelPair(pair) : name(zone!)}</h3>
        <button type="button" onClick={() => onSelect(null)}>Clear selection</button>
      </div>
      <p className="story-map-detail-scope">{fmtHour(hour)} ET · {scope}</p>
      {totals && <dl className="story-map-stats">
        {([['Outbound to other zones', totals.outbound], ['Inbound from other zones', totals.inbound], ['Within zone', totals.within]] as const)
          .map(([label, mass]) => <div key={label}><dt>{label}</dt><dd>{mass ? weight(mass) : '—'}</dd></div>)}
      </dl>}
      {pair && (edge ? <dl className="story-map-stats">
        <div><dt>Trip-weight total</dt><dd>{weight(edge[3])}</dd></div>
        <div><dt>Share of all selected departures</dt><dd>{pct(percent(edge[3], frame[0][1]))}</dd></div>
        <div><dt>Observed records · respondents</dt><dd>{integer(edge[2])} · {integer(edge[4])}</dd></div>
      </dl> : <p>No released estimate for this connection at this hour.</p>)}
      <p>{totals ? 'Trip-weight totals sum released connections only. They omit withheld and unmapped activity.' :
        'Shares use all weighted departures in the selected hour and group, including withheld and unmapped activity.'}</p>
      <h4>Trip-weight totals by hour</h4>
      <div className="story-map-hours">
        {hours.map(h => <button key={h} type="button" aria-pressed={hour === h} onClick={() => onHour(h)}
          title={fmtHour(h) + ' ET · ' + (series[h] ? weight(series[h]!) : 'No released estimate')}
          aria-label={fmtHour(h) + ' ET · ' + (series[h] ? weight(series[h]!) : 'No released estimate')}>
          <i style={{ height: (series[h] ?? 0) / max * 100 + '%' }} />
        </button>)}
      </div>
      <div className="story-map-hour-labels"><span>00:00</span><span>12:00</span><span>23:00 ET</span></div>
      <details className="story-map-mode-details">
        <summary>Mode shares and layers</summary>
        {modeShare}
      </details>
      {pair && <details className="story-map-mode-details">
        <summary>Released mode breakdown</summary>
        <p>Same hour, day type and employment group across all modes. Mode cells are screened separately. The list may omit some of the pair’s activity.</p>
        <dl className="story-map-stats">{modes.map((mode, i) => {
          const modeEdge = findPair(modeProfiles[i]?.hours[hour][1] ?? [], pair);
          return <div key={mode.label}><dt>{mode.label}</dt><dd>{modeEdge ? weight(modeEdge[3]) : '—'}</dd></div>;
        })}</dl>
      </details>}
      <p>A dash means absent or withheld. Released hourly connections require at least {boundary.screen.flows} distinct respondents.</p>
    </>}
    {!selection && modeShare}
  </aside>;
}
