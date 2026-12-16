import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/dm-sans';
import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-serif/400-italic.css';
import './style.css';
import './geo.css';
import { fmtHour, integer, pp, sum, type MobilityData } from './data';
import Story from './story';
import ModeLab from './mode-lab';
import { colors, palette } from './theme';

const dataUrl = import.meta.env.BASE_URL + 'data/mobility.json';
const sourceUrl = import.meta.env.BASE_URL + 'source.zip';
function Method({ data }: { data: MobilityData }) {
  const [contrast, setContrast] = useState(0);
  const max = Math.ceil(Math.max(...data.sensitivity.scenarios.flatMap(row => row.gaps.map(Math.abs))) / 5) * 5;
  const showWindow = (range: number[]) => fmtHour(range[0]) + '–' + fmtHour(range.at(-1)!).slice(0, 2) + ':59';
  return <div className="methodology wrap">
    <section id="data-and-sources" className="method-section">
      <h2>Data &amp; Sources</h2>
      <p>The NYC DOT survey recorded travel by adult NYC residents from May 6 to June 22, 2024. Resident travel outside the city is included. The survey does not cover visitors or represent year-round travel.</p>
      <details id="reproduce" className="method-disclosure"><summary>Survey sources and project code</summary>
        <ul className="source-links">
          <li><a href="https://data.cityofnewyork.us/d/wgnh-qwsg">Citywide Mobility Survey – Trip 2024</a></li>
          <li><a href="https://data.cityofnewyork.us/d/i2im-iqtt">Citywide Mobility Survey – Person 2024</a></li>
          <li><a href="https://data.cityofnewyork.us/d/naav-ygga">Citywide Mobility Survey – Day 2024</a></li>
          <li><a href="https://data.cityofnewyork.us/d/5mb3-padx">Citywide Mobility Survey – Household 2024</a></li>
          <li><a href="https://data.cityofnewyork.us/d/sx7h-iavd">Citywide Mobility Survey Zone Boundaries</a></li>
          <li><a href="https://www.nyc.gov/html/dot/downloads/pdf/2024-cms-user-guide.pdf">NYC DOT survey user guide</a></li>
          <li><a href="https://www.nyc.gov/html/dot/downloads/pdf/2024-cms-report.pdf">NYC DOT survey results</a></li>
          <li><a href="https://github.com/JasperLuo0228/beyond-the-9-to-5#reproduce-the-analysis">Repository, notebooks, and input manifest</a></li>
          <li><a href={sourceUrl} download>Download website source and released aggregates</a></li>
        </ul>
      </details>
      <details id="how-we-built-this" className="method-disclosure"><summary>How We Built This</summary>
        <p>To see whose schedules fit the rush hour, we joined travel diaries to employment and survey-day records in Python. A transit journey can span several rows, so we checked whether counting each journey once changed our conclusions.</p>
        <p>We grouped departures by hour and survey zone. MapLibre GL JS and deck.gl draw the flows between zones. React and D3 keep the map, clock and charts on the same hour. The public site loads only group summaries and zone boundaries.</p>
      </details>
      <details className="method-disclosure"><summary>Reproduce the analysis</summary>
        <p>Run <code>python scripts/download_data.py</code> from the repository root, then run notebooks 02 and 03 in order. See the <a href="https://github.com/JasperLuo0228/beyond-the-9-to-5#reproduce-the-analysis">reproduction guide</a> for setup and export commands.</p>
      </details>
      <details id="ai-use" className="method-disclosure"><summary>AI Use Statement</summary>
        <p>We used AI to discuss research questions, write and debug code, refine the design and check calculations. Our team chose the comparison groups and rush windows, checked the survey definitions against NYC DOT documentation and reviewed the figures.</p>
        <p>For example, the off-peak share for full-time workers was 14.0 percentage points lower than for adults neither employed nor seeking work on weekdays and 1.6 points higher on weekends. We emphasize how much the gap narrowed. We did not test statistical significance.</p>
      </details>
      <p>Ruiming Luo, Yuhan Chi, and Yihan Wang · Columbia University STAT5702</p>
    </section>
    <section id="methodology" className="method-section">
      <h2>Methodology</h2>
      <p>The Story uses official citywide Trip weights. Explore can also show unweighted linked-journey starts from the survey sample.</p>
      <details id="counts-and-weights" className="method-disclosure"><summary>Trip records, linked journeys, and weights</summary>
        <div className="method-units">
          <div><h3>Published Trip records</h3><p><strong>{integer(sum(data.published.All.overall.counts))}</strong> records from {integer(data.published.All.overall.people)} respondents. Official citywide Trip weights apply to published rows, which can include components of a journey.</p></div>
          <div><h3>Linked journey starts</h3><p><strong>{integer(sum(data.linked.All.overall.counts))}</strong> starts from {integer(data.linked.All.overall.people)} respondents. Each eligible linked journey contributes one unweighted start. NYC DOT supplies no official linked-journey weight.</p></div>
        </div>
        <p>We checked identifiers and diary completion and reconstructed departures in Eastern Time. Published records require a valid departure, a complete assigned diary day, and a positive citywide Trip weight. Linked journeys use the first valid departure in verified component order and require a complete starting diary day.</p>
      </details>
      <details className="method-disclosure"><summary>Synthetic records and mode definitions</summary>
        <p>NYC DOT adds synthetic access or egress records when a transit component is missing. An access timestamp can be copied from the next transit leg, which can place it later than the actual start. The no-synthetic check omits synthetic rows and keeps the published weights for the other rows.</p>
        <p>Published rows use the released mode type. Linked journeys use the highest valid mode type among nonsynthetic components as a proxy for main mode. The official benchmark comparison is documented in the project’s mode audit. Unknown remains in the denominator and includes code 995, blank, and unrecognized responses.</p>
        <ul className="crosswalk">{data.modes.map(mode => <li key={mode.label}>{mode.label} · {mode.label === 'Unknown'
          ? '995, blank, or unrecognized' : mode.codes.join(', ')}</li>)}</ul>
      </details>
      <details className="method-disclosure"><summary>What each percentage measures</summary>
        <dl className="denominator-list">
          <div><dt>Hourly Departure Heatmap</dt><dd>Each hour’s share of departures across the day within its row, day type, and analysis unit.</dd></div>
          <div><dt>Transportation Mode Composition</dt><dd>Each mode’s share of departures in the selected hour and group, including Unknown.</dd></div>
          <div><dt>Story origin–destination share</dt><dd>Each connection’s share of all departures in the selected hour and group, including withheld and unmapped activity.</dd></div>
        </dl>
      </details>
    </section>
    <section id="robustness" className="method-section">
      <h2>Robustness &amp; Limitations</h2>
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
              background: row.scenario.startsWith('linked') ? colors.groupB : colors.groupA,
            }} /></div>
          </li>)}</ul>
          <figcaption>Each row reports the selected off-peak gap in percentage points. The candidate linked-journey weight is included only as a sensitivity check.</figcaption>
          <details className="chart-table"><summary>See the alternate rush windows</summary>
            <p className="caption">Expanded windows are {showWindow(data.windows.expanded.am)} and {showWindow(data.windows.expanded.pm)}. Narrow windows are {showWindow(data.windows.narrow.am)} and {showWindow(data.windows.narrow.pm)}. All times are Eastern.</p>
          </details>
        </figure>
      <details id="limitations" className="method-disclosure"><summary>Survey and geographic limitations</summary>
        <p>Respondents may contribute multiple records and some use longer diaries. The unweighted journey sample gives more influence to people who recorded more departures. Estimates are descriptive. Small sample flags indicate limited respondents and do not measure uncertainty.</p>
        <p>The map uses 12 released survey-zone polygons and schematic connections between their representative points. The street basemap provides context. Hourly links require at least five distinct respondents and released zone summaries require at least 30. Unreleased cells can be absent or withheld. Both withheld and unmapped activity remain in the relevant denominator.</p>
      </details>
    </section>
  </div>;
}

type Experience = 'story' | 'explore' | 'behind';
function experienceFor(hash: string): Experience {
  if (['#explore', '#nyc-in-motion', '#od-matrix', '#flow-inspector', '#geography', '#two-new-yorks', '#zone-distribution',
    '#spatial-comparisons', '#zone-timing', '#departure-profiles', '#work', '#moving', '#employment-timing'].includes(hash)) return 'explore';
  if (['#behind', '#data-and-sources', '#methodology', '#counts-and-weights', '#robustness', '#limitations', '#reproduce', '#how-we-built-this', '#ai-use'].includes(hash)) return 'behind';
  return 'story';
}

function App() {
  const [data, setData] = useState<MobilityData | null>(null);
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
      if (['', 'top', 'story', 'explore', 'behind'].includes(id)) {
        window.scrollTo({ top: 0, behavior: 'instant' });
        return;
      }
      const fallback = {
        'departure-profiles': 'employment-timing', work: 'employment-timing',
        'nyc-in-motion': 'explore', 'od-matrix': 'explore', 'flow-inspector': 'explore', geography: 'explore',
        'two-new-yorks': 'explore', 'zone-distribution': 'explore', 'spatial-comparisons': 'explore', 'zone-timing': 'explore',
        'daily-pulse': 'story-weekend', 'mobility-clock': 'story-intro',
      }[id] ?? '';
      if (fallback === 'explore') {
        window.scrollTo({ top: 0, behavior: 'instant' });
        return;
      }
      const target = document.getElementById(id) ?? document.getElementById(fallback);
      if (!target) return;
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
  return <>
    <a href="#main" className="skip-link" onClick={event => {
      event.preventDefault();
      document.getElementById('main')?.focus();
    }}>Skip to content</a>
    <header className={experience === 'story' ? 'site-header story-header' : 'site-header'}>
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
            <nav className="experience-tools" aria-label="Explore tools">
              <a href="#employment-timing">Hourly Departure Heatmap</a>
              <a href="#moving">Transportation Mode Composition</a>
            </nav>
          </header>
          <ModeLab data={data} />
        </div> : <div id="behind" className="experience">
          <header className="experience-intro wrap">
            <h1>Behind the Data</h1>
            <nav className="experience-tools" aria-label="Method sections">
              <a href="#data-and-sources">Data &amp; Sources</a><a href="#methodology">Methodology</a>
              <a href="#robustness">Robustness &amp; Limitations</a>
            </nav>
          </header>
          <Method data={data} />
        </div>}
    </main>
    <footer className="site-footer"><div className="wrap">
      <div><b>Beyond the 9-to-5</b><p>Ruiming Luo, Yuhan Chi, and Yihan Wang · Columbia University STAT5702</p></div>
      <a href="https://www.nyc.gov/opendata">NYC Open Data</a><a href={sourceUrl} download>Project source</a>
    </div></footer>
  </>;
}

for (const [name, value] of Object.entries(palette)) {
  document.documentElement.style.setProperty('--theme-' + name, value);
}
createRoot(document.getElementById('root')!).render(<App />);
