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
import { palette } from './theme';
import { SurveyIntro, RushLab } from './survey';

const dataUrl = import.meta.env.BASE_URL + 'data/mobility.json';
const sourceUrl = import.meta.env.BASE_URL + 'source.zip';
function Method({ data }: { data: MobilityData }) {
  const [contrast, setContrast] = useState(0);
  const gaps = data.sensitivity.scenarios.map(row => row.gaps[contrast]);
  const comparisons = ['Weekends vs. weekdays', 'Walking vs. public transit', 'Not employed, not seeking vs. full-time'];
  const findings = ['Weekend departures have a higher off-peak share', 'Walking has a higher off-peak share than transit', 'Adults neither employed nor seeking work have a higher off-peak share than full-time workers'];
  const showWindow = (range: number[]) => fmtHour(range[0]) + '–' + fmtHour(range.at(-1)!).slice(0, 2) + ':59';
  return <div className="survey wrap">
    <SurveyIntro data={data}/>
    <RushLab data={data}/>
    <section id="counts-and-weights" className="survey-row">
      <div><div className="survey-kicker">The counting rule</div>
        <h2>One journey,<br/><em>several records.</em></h2>
        <p>Walking to a train, riding it and walking to your destination can produce three departure records. Count the journey once and only the first departure remains.</p>
      </div>
      <div>
        <div className="method-units">
          <div><h3>Published Trip records</h3><p><strong>{integer(sum(data.published.All.overall.counts))}</strong> records from {integer(data.published.All.overall.people)} respondents. Official citywide Trip weights apply to published rows, which can include components of a journey.</p></div>
          <div><h3>Linked journey starts</h3><p><strong>{integer(sum(data.linked.All.overall.counts))}</strong> starts from {integer(data.linked.All.overall.people)} respondents. Each eligible linked journey contributes one unweighted start. NYC DOT supplies no official linked-journey weight.</p></div>
        </div>
        <p>We checked identifiers and diary completion and reconstructed departures in Eastern Time. Published records require a valid departure, a complete assigned diary day, and a positive citywide Trip weight. Linked journeys use the first valid departure in verified component order and require a complete starting diary day.</p>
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
      </div>
    </section>
    <section id="robustness" className="survey-row">
      <div><div className="survey-kicker">Robustness &amp; limitations</div>
        <h2>Does the result hold?</h2>
        <p aria-live="polite">{findings[contrast]} in all {gaps.length} checks. The gap ranges from <strong>{Math.min(...gaps).toFixed(1)} to {Math.max(...gaps).toFixed(1)} percentage points</strong>.</p>
        <p>We varied the rush windows, excluded synthetic records and counted linked journeys. The candidate weight is experimental. These checks test definitions, not statistical significance.</p>
      </div>
      <figure className="survey-checks">
        <label>Off-peak contrast
          <select value={contrast} onChange={event => setContrast(Number(event.target.value))}>
            {comparisons.map((name,i) => <option key={name} value={i}>{name}</option>)}
          </select>
        </label>
        <ul className="sensitivity-list">{data.sensitivity.scenarios.map(row =>
          <li key={row.label}><div><span>{row.label}</span><b>{pp(row.gaps[contrast])}</b></div>
            <div className="sensitivity-track"><span style={{width: (100 * row.gaps[contrast] / 15) + '%'}}/></div>
          </li>)}</ul>
        <figcaption>Difference in off-peak shares, first group minus second. Each scale runs from 0 to 15 percentage points.</figcaption>
        <details className="chart-table"><summary>See the alternate rush windows</summary>
          <p>Expanded windows are {showWindow(data.windows.expanded.am)} and {showWindow(data.windows.expanded.pm)}. Narrow windows are {showWindow(data.windows.narrow.am)} and {showWindow(data.windows.narrow.pm)}. All times are Eastern.</p>
        </details>
      </figure>
    </section>
    <section id="limitations" className="survey-row">
      <div><div className="survey-kicker">Survey coverage</div><h2>Where the map ends</h2>
        <p>The survey includes NYC residents’ travel outside the city. Visitors are outside its scope, and a spring survey cannot describe a full year.</p>
      </div>
      <div>
        <p>A person can depart from several zones, so adding the zone counts would count some respondents more than once. The origin zone tells us where a departure began, not where the traveler lives.</p>
        <p>Respondents may contribute multiple records and some use longer diaries. The unweighted journey sample gives more influence to people who recorded more departures. Estimates are descriptive. Small sample flags indicate limited respondents and do not measure uncertainty.</p>
        <p>The map uses 12 released survey-zone polygons and schematic connections between their representative points. The street basemap provides context. Hourly links require at least five distinct respondents and released zone summaries require at least 30. Unreleased cells can be absent or withheld. Both withheld and unmapped activity remain in the relevant denominator.</p>
      </div>
    </section>
    <section id="reproduce" className="survey-row">
      <div><div className="survey-kicker">NYC Open Data</div><h2>Sources &amp; code</h2>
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
      </div>
      <div>
      <div id="how-we-built-this" className="method-disclosure"><h3>How We Built This</h3>
        <p>To see whose schedules fit the rush hour, we joined travel diaries to employment and survey-day records in Python. A transit journey can span several rows, so we checked whether counting each journey once changed our conclusions.</p>
        <p>We grouped departures by hour and survey zone. MapLibre GL JS and deck.gl draw the flows between zones. React and D3 keep the map, clock and charts on the same hour. The public site loads only group summaries and zone boundaries.</p>
      </div>
      <div className="method-disclosure"><h3>Reproduce the analysis</h3>
        <p>Run <code>python scripts/download_data.py</code> from the repository root, then run notebooks 02 and 03 in order. See the <a href="https://github.com/JasperLuo0228/beyond-the-9-to-5#reproduce-the-analysis">reproduction guide</a> for setup and export commands.</p>
      </div>
      <div id="ai-use" className="method-disclosure"><h3>AI Use Statement</h3>
        <p>We used AI to discuss research questions, write and debug code, refine the design and check calculations. Our team chose the comparison groups and rush windows, checked the survey definitions against NYC DOT documentation and reviewed the figures.</p>
        <p>For example, the off-peak share for full-time workers was 14.0 percentage points lower than for adults neither employed nor seeking work on weekdays and 1.6 points higher on weekends. We emphasize how much the gap narrowed. We did not test statistical significance.</p>
      </div>
      </div>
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
