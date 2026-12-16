import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { arc, line, scaleLinear, interpolateRgb } from 'd3';
import { fmtHour, hours, pct, type Profile, hourShares } from './data';

import { palette } from './theme';

export interface Curve {
  label: string;
  values: number[];
  color: string;
  dashed?: boolean;
}

export function useWidth() {
  const chart = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    const target = chart.current;
    if (!target) return;
    function resize() { setWidth(Math.max(target!.clientWidth, 260)); }
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(target);
    return () => observer.disconnect();
  }, []);
  return { chart, width };
}

export function HourControl({ hour, onHour, id }: {
  hour: number; onHour: (value: number) => void; id: string;
}) {
  return <div className="hour-control">
    <label htmlFor={id}>Departure hour <output htmlFor={id}>{fmtHour(hour)}</output></label>
    <input id={id} type="range" min={0} max={23} step={1} value={hour}
      aria-valuetext={fmtHour(hour) + ' Eastern Time'}
      onChange={event => onHour(Number(event.currentTarget.value))} />
    <div className="hour-ends" aria-hidden="true"><span>00:00</span><span>12:00</span><span>23:00</span></div>
  </div>;
}

export function ChartTable({ curves, label }: { curves: Curve[]; label: string }) {
  if (!curves.length) return null;
  return <details className="chart-table">
    <summary>{label}</summary>
    <div className="table-scroll"><table>
      <thead><tr><th scope="col">Hour (ET)</th>{curves.map((curve, i) =>
        <th scope="col" key={i}>{curve.label}</th>)}</tr></thead>
      <tbody>{hours.map(hour => <tr key={hour}>
        <th scope="row">{fmtHour(hour)}</th>
        {curves.map((curve, i) => <td key={i}>{pct(curve.values[hour])}</td>)}
      </tr>)}</tbody>
    </table></div>
  </details>;
}

export function LineChart({ curves, hour, onHour, label, rush, dark = false, maxValue }: {
  curves: Curve[]; hour: number; onHour: (value: number) => void; label: string;
  rush: { am: number[]; pm: number[] }; dark?: boolean; maxValue?: number;
}) {
  const { chart, width } = useWidth();
  const height = width < 510 ? 225 : 306;
  const x = scaleLinear().domain([-.5, 23.5]).range([38, width - 13]);
  const highest = Math.max(1, ...curves.flatMap(curve => curve.values));
  const y = scaleLinear().domain([0, maxValue ?? highest * 1.15]).nice(4).range([height - 34, 15]);
  const tickHours = width < 440 ? [0, 6, 12, 18, 23] : [0, 3, 6, 9, 12, 15, 18, 21, 23];
  const path = line<number>().x((_, i) => x(i)).y(value => y(value));
  return <div className={'linear-chart' + (dark ? ' dark-chart' : '')} ref={chart}>
    <svg viewBox={'0 0 ' + width + ' ' + height} role="img" aria-label={label}>
      <title>{label}</title>
      {[rush.am, rush.pm].map((range, i) => <rect className="rush-zone" key={i}
        x={x(range[0] - .5)} width={x(range.at(-1)! + .5) - x(range[0] - .5)}
        y={15} height={height - 49} />)}
      {y.ticks(4).map(value => <g key={value}>
        <line className="chart-grid" x1={38} x2={width - 13} y1={y(value)} y2={y(value)} />
        <text className="chart-axis" x={31} y={y(value) + 4} textAnchor="end">{value}%</text>
      </g>)}
      {tickHours.map(tick => <text className="chart-axis" key={tick}
        x={x(tick)} y={height - 11} textAnchor="middle">{String(tick).padStart(2, '0')}</text>)}
      <line className="chart-cursor" x1={x(hour)} x2={x(hour)} y1={15} y2={height - 34} />
      {curves.map((curve, i) => <g key={i}>
        <path d={path(curve.values) ?? ''} fill="none" stroke={curve.color} strokeWidth={2.6}
          strokeLinecap="round" strokeLinejoin="round" strokeDasharray={curve.dashed ? '6 5' : undefined} />
        <circle cx={x(hour)} cy={y(curve.values[hour])} r={4} fill={curve.color} className="chart-marker" />
      </g>)}
      <rect x={38} y={15} width={width - 51} height={height - 49} fill="transparent"
        onPointerMove={event => {
          const bounds = event.currentTarget.ownerSVGElement!.getBoundingClientRect();
          onHour(Math.max(0, Math.min(23, Math.round(x.invert((event.clientX - bounds.left) * width / bounds.width)))));
        }}
        onPointerDown={event => {
          const bounds = event.currentTarget.ownerSVGElement!.getBoundingClientRect();
          onHour(Math.max(0, Math.min(23, Math.round(x.invert((event.clientX - bounds.left) * width / bounds.width)))));
        }} />
    </svg>
  </div>;
}

export function Clock({ profile, rush, hour, onHour, day, compact = false, barColor }: {
  profile: Profile; rush: { am: number[]; pm: number[] }; hour: number;
  onHour: (hour: number) => void; day: string; compact?: boolean; barColor?: string;
}) {
  const values = hourShares(profile);
  const positions = useRef<(SVGPathElement | null)[]>([]);
  const step = Math.PI / 12;
  const radius = scaleLinear().domain([0, 10]).range([102, 180]);
  const sector = arc<{ innerRadius: number; outerRadius: number; startAngle: number; endAngle: number }>();
  function point(r: number, angle: number) {
    return [r * Math.sin(angle), -r * Math.cos(angle)];
  }
  function move(event: KeyboardEvent<SVGPathElement>, current: number) {
    const map: Record<string, number> = {
      ArrowRight: (current + 1) % 24, ArrowDown: (current + 1) % 24,
      ArrowLeft: (current + 23) % 24, ArrowUp: (current + 23) % 24, Home: 0, End: 23,
    };
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onHour(current);
    } else if (event.key in map) {
      event.preventDefault();
      positions.current[map[event.key]]?.focus();
    }
  }
  return <svg className={compact ? "mobility-clock compact-clock" : "mobility-clock"} viewBox="0 0 440 440" role="group"
    aria-label={day + ' 24-hour mobility clock. Use the arrow keys to inspect hours.'}>
    <g transform="translate(220 220)">
      {[78, 98, 122, 154, 186].map(r => <circle key={r} r={r} className="clock-grid" fill="none" />)}
      {hours.map(h => {
        const [x1, y1] = point(187, step * h);
        const [x2, y2] = point(h % 6 === 0 ? 197 : 191, step * h);
        return <line key={h} x1={x1} y1={y1} x2={x2} y2={y2} className="clock-grid" />;
      })}
      {[rush.am, rush.pm].map((range, i) => <path key={i} className="clock-rush-arc"
        d={sector({ innerRadius: 184, outerRadius: 187,
          startAngle: (range[0] - .46) * step, endAngle: (range.at(-1)! + .46) * step }) ?? ''} />)}
      {hours.filter(h => !compact || h % 3 === 0).map(h => {
        const [x, y] = point(h % 6 === 0 ? 207 : 205, step * h);
        return <text key={h} x={x} y={y + 4.5} textAnchor="middle"
          className={h === hour ? 'clock-number selected' : 'clock-number' + (h % 6 === 0 ? ' major' : '')}>
          {String(h).padStart(2, '0')}
        </text>;
      })}
      {hours.map(h => {
        const active = h === hour;
        const rushHour = rush.am.includes(h) || rush.pm.includes(h);
        return <g key={h}>
          <path className={'clock-bar' + (active ? ' active' : '') + (rushHour ? ' rush' : '')}
            style={barColor && !active ? { fill: barColor, opacity: rushHour ? 1 : .67 } : undefined}
            d={sector({ innerRadius: 100, outerRadius: radius(values[h]),
              startAngle: (h - .40) * step, endAngle: (h + .40) * step }) ?? ''} />
          <path className="clock-hit" role="button" tabIndex={active ? 0 : -1} aria-pressed={active}
            aria-label={fmtHour(h) + ', ' + pct(values[h]) + ' of ' + day.toLowerCase() + ' departures'}
            ref={node => { positions.current[h] = node; }}
            d={sector({ innerRadius: 91, outerRadius: 195,
              startAngle: (h - .49) * step, endAngle: (h + .49) * step }) ?? ''}
            onPointerEnter={compact ? undefined : () => onHour(h)} onClick={() => onHour(h)}
            onFocus={event => { if (!compact || event.currentTarget.matches(':focus-visible')) onHour(h); }} onKeyDown={event => move(event, h)} />
        </g>;
      })}
      <text className="clock-center-label" y={-31} textAnchor="middle">EASTERN TIME</text>
      <text className="clock-center-value" y={15} textAnchor="middle">{fmtHour(hour)}</text>
      <text className="clock-center-detail" y={42} textAnchor="middle">{pct(values[hour])} of departures</text>
    </g>
  </svg>;
}

export function Slope({ lines, domain }: {
  lines: { label: string; weekday: number | null; weekend: number | null; color: string; dashed?: boolean }[];
  domain: [number, number];
}) {
  const { chart, width } = useWidth();
  const height = width < 460 ? 246 : 283;
  const left = width * .27;
  const right = width * .78;
  const y = scaleLinear().domain(domain).range([height - 31, 49]);
  return <div ref={chart} className="slope-chart"><svg viewBox={'0 0 ' + width + ' ' + height} role="img"
    aria-label={lines.map(item => item.label + ', weekday ' + pct(item.weekday) + ', weekend ' + pct(item.weekend)).join('. ')}>
    <text className="slope-head" x={left} y={23} textAnchor="middle">Weekday</text>
    <text className="slope-head" x={right} y={23} textAnchor="middle">Weekend</text>
    {y.ticks(4).map(tick => <g key={tick}>
      <line className="chart-grid" x1={left} x2={right} y1={y(tick)} y2={y(tick)} />
      <text className="chart-axis" x={left - 10} y={y(tick) + 4} textAnchor="end">{tick}%</text>
    </g>)}
    {lines.map((item, i) => item.weekday === null || item.weekend === null ? null : <g key={i}>
      <line x1={left} x2={right} y1={y(item.weekday)} y2={y(item.weekend)} stroke={item.color}
        strokeWidth={3} strokeDasharray={item.dashed ? '6 5' : undefined} />
      <circle cx={left} cy={y(item.weekday)} r={5} fill={item.color} className="chart-marker" />
      <circle cx={right} cy={y(item.weekend)} r={5} fill={item.color} className="chart-marker" />
    </g>)}
  </svg></div>;
}

export const heatColor = (value: number, max: number) => value < max / 2
  ? interpolateRgb(palette.elevated, '#367fae')(2 * value / max)
  : interpolateRgb('#367fae', '#c7efff')(2 * value / max - 1);
