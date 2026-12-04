import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync, mkdirSync, readFileSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { preview } from 'vite';

const web = fileURLToPath(new URL('../', import.meta.url));
const screenshots = path.resolve(web, '../outputs/screenshots');
const read = name => JSON.parse(readFileSync(path.join(web, 'public/data', name), 'utf8'));
const boundary = read('cms-zones.geojson');
const published = read('geography-published.json');
const linked = read('geography-linked.json');
const num = n => new Intl.NumberFormat('en-US').format(n);
const sum = values => values.reduce((a, b) => a + b, 0);
const executablePath = process.env.CMS_BROWSER_EXECUTABLE || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find(existsSync);

test('geographic payload verifies 2024 codes, screened cells, and additive coverage', () => {
  assert.equal(boundary.source.map, '4xfb-z29j');
  assert.equal(boundary.source.dataset, 'sx7h-iavd');
  assert.deepEqual(boundary.features.map(f => f.properties.id), Array.from({length: 12}, (_, i) => i + 1));
  assert.equal(boundary.features[10].properties.name, 'JFK');
  assert.equal(boundary.features[11].properties.name, 'LGA');
  for (const [bundle, expected] of [[published, 109464], [linked, 75210]]) {
    assert.equal(bundle.profiles.All['-1/0'].whole[0], expected);
    assert.doesNotMatch(JSON.stringify(bundle), /person_id|hh_id|trip_id|linked_trip_id|departure_et/);
    for (const day of Object.values(bundle.profiles)) {
      for (const profile of Object.values(day)) {
        assert.equal(profile.hours.length, 24);
        assert.equal(sum(profile.hours.map(([ledger]) => ledger[0])), profile.whole[0]);
        assert.equal(profile.cumulativePeople[23], profile.whole[2]);
        let priorPeople = 0;
        for (const [hour, [ledger, arcs]] of profile.hours.entries()) {
          assert.equal(sum(ledger.slice(3, 7)), ledger[0]);
          assert.ok(Math.abs(sum(ledger.slice(7, 11)) - ledger[1]) < 1e-6);
          assert.ok(profile.cumulativePeople[hour] >= priorPeople);
          priorPeople = profile.cumulativePeople[hour];
          assert.ok(sum(arcs.map(edge => edge[2])) <= ledger[3] + ledger[4]);
          for (const [from, to, n, weight, people, cumulative] of arcs) {
            assert.ok(from >= 1 && to >= 1 && from <= 12 && to <= 12);
            assert.ok(n >= people && people >= boundary.screen.flows && cumulative >= people && weight > 0);
          }
        }
      }
    }
  }
});

test('production geography plays, stays synchronized, compares, and has a keyboard-accessible matrix', { timeout: 180000 }, async t => {
  const server = await preview({ root: web, preview: { host: '127.0.0.1', port: 4177, strictPort: true } });
  const browser = await chromium.launch({ executablePath, headless: true, args: ['--enable-unsafe-swiftshader'] });
  t.after(async () => {
    try {
      await browser.close();
    } finally {
      server.httpServer.closeAllConnections();
      await new Promise(resolve => server.httpServer.close(resolve));
    }
  });
  const url = 'http://127.0.0.1:4177/';
  const desktop = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  const errors = [];
  desktop.on('pageerror', e => errors.push(e.message));
  assert.equal((await desktop.goto(url + '#nyc-in-motion', {waitUntil: 'domcontentloaded'})).status(), 200);
  const map = desktop.locator('#nyc-in-motion');
  const geoHour = desktop.locator('#geo-hour');
  const comparison = desktop.locator('#two-new-yorks');
  const distribution = desktop.locator('#zone-distribution');
  const mapView = map.locator('.geo-map');
  await mapView.scrollIntoViewIfNeeded();
  await map.locator('[data-basemap="ready"]').waitFor({timeout: 30000});
  const canvas = mapView.locator('.maplibregl-canvas');
  assert.equal(await mapView.locator('canvas').count(), 2);
  assert.ok(Number(await mapView.getAttribute('data-cross-flows')) > 0);
  assert.ok(Number(await mapView.getAttribute('data-within-flows')) > 0);
  assert.equal(await mapView.locator('.basemap-attribution a').count(), 3);
  const initialZoom = Number(await canvas.getAttribute('data-zoom'));
  await mapView.getByRole('button', {name: 'Zoom in', exact: true}).click();
  await desktop.waitForFunction(zoom => Number(document.querySelector('#nyc-in-motion .maplibregl-canvas')?.dataset.zoom) > zoom + .5, initialZoom);
  const center = await canvas.getAttribute('data-center');
  const box = await canvas.boundingBox();
  await desktop.mouse.move(box.x + box.width * .46, box.y + box.height * .50);
  await desktop.mouse.down();
  await desktop.mouse.move(box.x + box.width * .46 + 90, box.y + box.height * .50 + 24, {steps: 6});
  await desktop.mouse.up();
  assert.notEqual(await canvas.getAttribute('data-center'), center);
  await mapView.getByRole('button', {name: 'Fit NYC'}).click();
  await desktop.waitForFunction(zoom => Number(document.querySelector('#nyc-in-motion .maplibregl-canvas')?.dataset.zoom) === zoom, initialZoom);
  await mapView.getByRole('button', {name: /fullscreen/i}).click();
  await desktop.waitForFunction(() => document.fullscreenElement?.classList.contains('interactive-map'));
  await mapView.getByRole('button', {name: /fullscreen/i}).click();
  await desktop.waitForFunction(() => !document.fullscreenElement);
  const firstWithin = mapView.locator('.flow-ranking button').filter({hasText: /within/}).first();
  await firstWithin.click();
  assert.equal(await firstWithin.getAttribute('aria-pressed'), 'true');
  await firstWithin.click();
  await map.locator('.geo-accounting summary').click();
  assert.equal(await geoHour.inputValue(), '17');

  const profile = published.profiles.Weekday['-1/0'];
  const sample = profile.hours[17][0][0];
  assert.match(await map.locator('.geo-countline').first().innerText(), new RegExp('of ' + num(sample) + ' records'));
  await map.getByLabel('Flow view').selectOption('cumulative');
  const runningCount = sum(profile.hours.slice(0, 18).map(([ledger]) => ledger[0]));
  assert.match(await map.locator('.geo-countline').first().innerText(), new RegExp('of ' + num(runningCount) + ' records'));
  assert.match(await map.locator('.geo-countline').first().innerText(), new RegExp(num(profile.cumulativePeople[17]) + ' respondents'));

  await map.getByLabel('Playback speed').selectOption('4');
  await map.getByRole('button', {name: 'Restart'}).click();
  assert.equal(await geoHour.inputValue(), '0');
  await map.getByRole('button', {name: 'Play', exact: true}).click();
  await desktop.waitForFunction(() => Number(document.querySelector('#geo-hour').value) > 0);
  await map.getByRole('button', {name: 'Pause'}).click();
  assert.match(await mapView.locator('.geo-map-header output').innerText(), new RegExp(String(await geoHour.inputValue()).padStart(2, '0') + ':59'));
  assert.equal(await mapView.getAttribute('data-flow-motion'), 'false');
  await geoHour.focus();
  await desktop.keyboard.press('End');
  assert.match(await mapView.locator('.geo-map-header output').innerText(), /23:59/);
  await map.getByLabel('Day type').selectOption('Weekend');
  assert.equal(await map.getByLabel('Day type').inputValue(), 'Weekend');

  await map.getByLabel('Map click assigns').selectOption('destination');
  await map.getByLabel('Destination', {exact: true}).selectOption('8');
  assert.equal(await map.getByLabel('Destination', {exact: true}).inputValue(), '8');
  await map.getByRole('button', {name: 'Clear zone focus'}).click();
  const matrix = map.locator('.geo-matrix');
  await matrix.locator('summary').click();
  assert.equal(await matrix.locator('button[data-matrix-cell]').count(), 144);
  await matrix.locator('button[data-matrix-cell="1/1"]').focus();
  await desktop.keyboard.press('ArrowRight');
  await desktop.keyboard.press('Enter');
  assert.equal(await map.getByLabel('Origin', {exact: true}).inputValue(), '1');
  assert.equal(await map.getByLabel('Destination', {exact: true}).inputValue(), '2');

  await desktop.locator('#spatial-comparisons summary').first().click();
  await comparison.getByLabel('Comparison preset').selectOption('1');
  assert.match(await comparison.locator('.comparison-card').first().innerText(), /Full-time/);
  await comparison.getByLabel('Comparison preset').selectOption('2');
  assert.match(await comparison.locator('.comparison-card').last().innerText(), /Private vehicle/);
  await comparison.getByLabel('Comparison preset').selectOption('3');
  assert.match(await comparison.locator('.comparison-card').first().innerText(), /Morning rush/);
  await comparison.getByLabel('Flow measurement').selectOption('count');
  assert.match(await comparison.locator('.geo-unit-line').innerText(), /observed counts/);
  const comparisonViews = comparison.locator('.comparison-card .geo-map');
  await comparisonViews.first().scrollIntoViewIfNeeded();
  await comparisonViews.last().locator('.maplibregl-canvas').waitFor();
  const comparisonCanvases = comparison.locator('.comparison-card .maplibregl-canvas');
  assert.equal(await comparisonCanvases.first().getAttribute('data-zoom'), await comparisonCanvases.last().getAttribute('data-zoom'));

  await desktop.locator('#zone-timing summary').first().click();
  await distribution.getByLabel('Share within each departure zone').selectOption('morning');
  const zone = published.profiles.Weekend['-1/0'].zones[8];
  assert.match(await distribution.locator('.distribution-detail').innerText(),
    new RegExp((100 * zone[5] / zone[1]).toFixed(1).replace('.', '\\.') + '%'));
  await map.getByLabel('Mode', {exact: true}).selectOption('2');
  await map.getByLabel('Employment', {exact: true}).selectOption('1');
  await map.getByLabel('Analysis unit').selectOption('linked');
  await desktop.waitForFunction(() => document.querySelector('#two-new-yorks .geo-unit-line')?.textContent.includes('Unweighted linked'));
  await map.locator('.geo-accounting summary').click();
  const linkedCum = linked.profiles.Weekend['2/1'].whole[0];
  assert.match(await map.locator('.geo-countline').first().innerText(), new RegExp('of ' + num(linkedCum) + ' journeys'));
  assert.deepEqual(errors, []);

  await desktop.close();

  const mobile = await browser.newPage({viewport:{width:390,height:960}, isMobile:true,
    hasTouch:true, deviceScaleFactor:1, reducedMotion:'reduce'});
  await mobile.goto(url + '#nyc-in-motion', {waitUntil:'domcontentloaded'});
  const mobileMap = mobile.locator('#nyc-in-motion');
  await mobileMap.locator('.geo-map').scrollIntoViewIfNeeded();
  await mobileMap.locator('[data-basemap="ready"]').waitFor({timeout: 30000});
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  const mobileRanking = mobileMap.locator('.flow-ranking');
  assert.equal(await mobileRanking.evaluate(el => el.open), false);
  await mobileRanking.locator('summary').tap();
  assert.equal(await mobileRanking.evaluate(el => el.open), true);
  await mobileRanking.locator('summary').tap();
  await mobileMap.locator('.geo-matrix summary').tap();
  assert.ok(await mobile.locator('.matrix-scroll').evaluate(el => el.scrollWidth > el.clientWidth));
  await mobileMap.locator('.geo-matrix summary').tap();
  await mobile.close();
});

test('animated production playback visits all 24 departure hours', { timeout: 90000 }, async t => {
  const server = await preview({ root: web, preview: { host: '127.0.0.1', port: 4178, strictPort: true } });
  const browser = await chromium.launch({ executablePath, headless: true, args: ['--enable-unsafe-swiftshader'] });
  t.after(async () => {
    try {
      await browser.close();
    } finally {
      server.httpServer.closeAllConnections();
      await new Promise(resolve => server.httpServer.close(resolve));
    }
  });
  const size = {width: 1120, height: 850};
  const recordVideo = process.env.CMS_RECORD_PLAYBACK === '1' ? {dir: screenshots, size} : undefined;
  if (recordVideo) mkdirSync(screenshots, {recursive: true});
  const context = await browser.newContext({ viewport: size, recordVideo });
  const page = await context.newPage();
  await page.goto('http://127.0.0.1:4178/#nyc-in-motion', {waitUntil: 'domcontentloaded'});
  const explorer = page.locator('#nyc-in-motion');
  await explorer.locator('.geo-map').scrollIntoViewIfNeeded();
  await explorer.locator('[data-basemap="ready"]').waitFor({timeout: 30000});
  await explorer.getByLabel('Playback speed').selectOption(recordVideo ? '2' : '4');
  await explorer.getByRole('button', {name: 'Restart'}).click();
  await page.addStyleTag({ content: '.site-header { visibility: hidden; } html { scroll-behavior: auto !important; }' });
  await explorer.locator('.geo-shell').evaluate(el => el.scrollIntoView({block: 'start', behavior: 'instant'}));
  await page.evaluate(() => {
    const hour = document.querySelector('#geo-hour');
    window.playbackHours = [Number(hour.value)];
    new MutationObserver(() => window.playbackHours.push(Number(hour.value))).observe(hour,
      {attributes: true, attributeFilter: ['value']});
  });
  await explorer.getByRole('button', {name: 'Play', exact: true}).click();
  assert.equal(await explorer.locator('.geo-map').getAttribute('data-flow-motion'), 'true');
  await page.waitForFunction(() => document.querySelector('#geo-hour')?.value === '23', null, {timeout: 60000});
  assert.deepEqual(await page.evaluate(() => [...new Set(window.playbackHours)]), Array.from({length: 24}, (_, i) => i));
  await explorer.getByRole('button', {name: 'Play', exact: true}).waitFor();
  const video = page.video();
  await context.close();
  if (video) {
    const original = await video.path();
    await video.saveAs(path.join(screenshots, 'nyc-in-motion-playback.webm'));
    unlinkSync(original);
  }
});
