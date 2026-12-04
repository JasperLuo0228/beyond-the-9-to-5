import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync, mkdirSync, readFileSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { preview } from 'vite';

const web = fileURLToPath(new URL('../', import.meta.url));
const output = path.resolve(web, '../outputs/screenshots');
const aggregates = JSON.parse(readFileSync(path.join(web, 'public/data/mobility.json'), 'utf8'));
const sum = list => list.reduce((a, b) => a + b, 0);
const number = n => new Intl.NumberFormat('en-US').format(n);
const percent = (a, b) => (100 * a / b).toFixed(1) + '%';
const check = async (locator, pattern) => assert.match(await locator.innerText(), pattern);
const escapeRegex = text => text.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&');
const literal = text => new RegExp(escapeRegex(text));
const executablePath = process.env.CMS_BROWSER_EXECUTABLE || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find(existsSync);

test('aggregate payload has complete hours, consistent sums, and no respondent identifiers', () => {
  const all = (1 << aggregates.modes.length) - 1;
  assert.deepEqual(Object.keys(aggregates).sort(), ['employment', 'linked', 'modes', 'published', 'sensitivity', 'windows']);
  assert.deepEqual(aggregates.windows.standard, { am: [7, 8, 9], pm: [16, 17, 18] });
  for (const unit of ['published', 'linked']) {
    for (const day of ['All', 'Weekday', 'Weekend']) {
      const { overall, modes, filters } = aggregates[unit][day];
      assert.equal(overall.mass.length, 24);
      const cube = filters['All employment groups'];
      assert.equal(cube.peopleByMask[all], overall.people);
      for (let h = 0; h < 24; h++) {
        assert.equal(sum(modes.map(m => m.counts[h])), overall.counts[h]);
        assert.ok(Math.abs(sum(modes.map(m => m.mass[h])) - overall.mass[h]) < 1e-7);
      }
      for (const entry of Object.values(filters)) {
        assert.equal(entry.peopleByMask.length, 128);
        assert.equal(entry.peopleByMask[0], 0);
        for (let mask = 1; mask <= all; mask++) {
          assert.ok(entry.peopleByMask[mask] <= entry.peopleByMask[all]);
        }
      }
    }
  }
  assert.doesNotMatch(JSON.stringify(aggregates), /person_id|hh_id|trip_id|linked_trip_id|departure_et/);
  assert.equal(sum(aggregates.published.All.overall.counts), 109464);
  assert.equal(sum(aggregates.linked.All.overall.counts), 75210);
  const transit = aggregates.modes.findIndex(mode => mode.label === 'Public transit');
  assert.equal(percent(aggregates.published.All.modes[transit].mass[6], aggregates.published.All.overall.mass[6]), '37.2%');
});

test('production preview supports the article, keyboard, exact explorer unions, and mobile layout', { timeout: 90000 }, async t => {
  const server = await preview({ root: web, preview: { host: '127.0.0.1', port: 4176, strictPort: true } });
  const browser = await chromium.launch({ executablePath, headless: true, args: ['--enable-unsafe-swiftshader'] });
  t.after(async () => {
    try {
      await browser.close();
    } finally {
      server.httpServer.closeAllConnections();
      await new Promise(resolve => server.httpServer.close(resolve));
    }
  });
  const url = 'http://127.0.0.1:4176/';
  const errors = [];
  const desktop = await browser.newPage({ viewport: { width: 1440, height: 990 }, reducedMotion: 'reduce' });
  desktop.on('pageerror', error => errors.push(error.message));
  assert.equal((await desktop.goto(url + '#behind', { waitUntil: 'domcontentloaded' })).status(), 200);
  await desktop.getByRole('heading', { name: 'Behind the Data', exact: true }).waitFor();
  await desktop.locator('#mobility-clock summary').click();
  await desktop.evaluate(() => document.fonts.ready);
  mkdirSync(output, { recursive: true });
  assert.equal(await desktop.locator('.clock-hit').count(), 24);
  const clock = desktop.locator('.clock-panel');
  await check(clock.locator('.clock-offpeak'), /56\.7%/);
  await desktop.getByRole('group', { name: 'Clock day' }).getByRole('button', { name: 'Weekend' }).click();
  await check(clock.locator('.clock-offpeak'), /68\.1%/);
  await clock.locator('.clock-hit[aria-pressed="true"]').focus();
  await desktop.keyboard.press('ArrowRight');
  await check(clock.locator('.clock-live'), /18:00/);
  await clock.getByRole('button', { name: 'Linear view' }).click();
  await desktop.locator('#clock-linear-hour').focus();
  await desktop.keyboard.press('Home');
  await check(clock.locator('.clock-live'), /00:00/);

  const pulse = desktop.locator('#daily-pulse');
  await desktop.locator('#daily-hour').focus();
  await desktop.keyboard.press('End');
  await check(pulse.locator('.live-values'), /23:00/);
  await pulse.getByText('View the hourly values as a table').click();
  assert.equal(await pulse.locator('tbody tr').count(), 24);

  const mode = desktop.locator('#moving');
  await check(mode.locator('.mix-list li').filter({ hasText: 'Public transit' }), /37\.2%/);
  await desktop.locator('#mode-hour').focus();
  await desktop.keyboard.press('End');
  await check(mode.locator('.mode-figure h3'), /23:00/);
  await mode.getByRole('button', { name: 'Timing within a mode' }).click();
  await mode.getByLabel('Transportation mode').selectOption('0');
  await check(mode.locator('.live-values'), /Peak:/);
  assert.equal(await mode.locator('select').inputValue(), '0');

  await desktop.getByRole('navigation', {name: 'Site sections'}).getByRole('link', {name: 'Explore', exact: true}).click();
  const work = desktop.locator('#work');
  await check(work.locator('.slope-table tbody'), /51\.4%/);
  await desktop.locator('#work-group-a').selectOption('Part-time');
  await check(work.locator('.slope-table tbody'), /Part-time/);
  const explorer = desktop.locator('#departure-profiles');
  await explorer.getByRole('button', { name: 'Linked journeys' }).click();
  await explorer.getByRole('group', { name: 'Explorer day' }).getByRole('button', { name: 'Weekend' }).click();
  await explorer.getByRole('button', { name: 'Clear' }).click();
  await check(explorer.locator('.empty-state'), /Select at least one/);
  await explorer.getByRole('checkbox', { name: 'Walking', exact: true }).check();
  await explorer.getByRole('checkbox', { name: 'Public transit', exact: true }).check();
  await desktop.locator('#explorer-group-a').selectOption('Part-time');
  const filter = aggregates.linked.Weekend.filters['Part-time'];
  const mass = filter.mass[0].map((n, i) => n + filter.mass[2][i]);
  const expectedN = sum(filter.counts[0]) + sum(filter.counts[2]);
  const expectedPeople = filter.peopleByMask[5];
  assert.ok(expectedPeople < filter.peopleByMask[1] + filter.peopleByMask[4]);
  const group = explorer.locator('.group-summary').first();
  await check(group.locator('.sample-meta'), literal(number(expectedN) + ' linked journeys · ' + number(expectedPeople) + ' respondents'));
  const offPeak = sum(mass.filter((_, i) => !(i >= 7 && i <= 9) && !(i >= 16 && i <= 18)));
  await check(group.locator('dl'), literal(percent(offPeak, sum(mass))));
  await check(group.locator('dl'), literal(percent(sum(mass.slice(10, 16)), sum(mass))));
  assert.equal(await explorer.locator('.linear-chart svg').count(), 1);
  await explorer.getByRole('button', { name: 'Published records' }).click();
  await check(explorer.locator('.explorer-heading .unit-note'), /Official citywide Trip weights/);
  await explorer.getByRole('button', { name: 'Select all' }).click();
  await desktop.locator('#explorer-group-b').selectOption('Unpaid volunteer or intern');
  await check(explorer.locator('.group-summary').last().locator('.small-sample'), /fewer than 50/);

  await desktop.getByRole('navigation', {name: 'Site sections'}).getByRole('link', {name: 'Behind the Data'}).click();
  const timing = desktop.locator('#employment-timing');
  await timing.getByRole('group', { name: 'Heatmap day' }).getByRole('button', { name: 'Weekend' }).click();
  const heat = timing.locator('.heatmap');
  assert.equal(await heat.locator('button').count(), 24 * (aggregates.employment.length - 1));
  await heat.locator('tbody tr').first().locator('button[tabindex="0"]').focus();
  await desktop.keyboard.press('ArrowLeft');
  await check(timing.locator('.heat-bottom .live-values'), /16:00/);

  const behind = desktop.locator('#behind');
  await behind.getByLabel('Off-peak contrast').selectOption('1');
  await check(behind.locator('.sensitivity-list li').first(), /\+5\.7 pp/);
  await behind.getByText('Survey sources and project code', { exact: true }).click();
  assert.equal(await behind.locator('.source-links a[href*="data.cityofnewyork.us"]').count(), 5);
  const archive = await desktop.request.get(url + 'source.zip');
  assert.equal(archive.status(), 200);
  assert.equal((await archive.body()).subarray(0, 2).toString(), 'PK');
  assert.deepEqual(errors, []);

});

const sceneCases = [
  ['story', 0, '12 survey zones'], ['story-midnight', 0, 'Weekday'],
  ['story-morning', 8, 'Manhattan Core outlined'], ['story-midday', 12, 'Not employed, not seeking'],
  ['story-evening', 17, 'Public transit'], ['story-weekend', 15, 'Weekend'], ['story-conclusion', 17, 'Weekday'],
];

test('one persistent story map follows native scrolling, chapter jumps, and manual timeline controls', {timeout: 110000}, async t => {
  const server = await preview({root: web, preview: {host: '127.0.0.1', port: 4179, strictPort: true}});
  const browser = await chromium.launch({executablePath, headless: true, args: ['--enable-unsafe-swiftshader']});
  t.after(async () => {
    try {
      await browser.close();
    } finally {
      server.httpServer.closeAllConnections();
      await new Promise(resolve => server.httpServer.close(resolve));
    }
  });
  const url = 'http://127.0.0.1:4179/';
  const size = {width: 1440, height: 900};
  const recording = process.env.CMS_RECORD_STORY === '1' ? {dir: output, size} : undefined;
  mkdirSync(output, {recursive: true});
  const context = await browser.newContext({viewport: size, recordVideo: recording, reducedMotion: 'reduce'});
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  assert.equal((await page.goto(url, {waitUntil: 'domcontentloaded'})).status(), 200);
  await page.getByRole('heading', {name: 'A Day in New York.'}).waitFor();
  await page.locator('.story-map[data-basemap="ready"]').waitFor({timeout: 30000});
  const story = page.locator('.story');
  const map = story.locator('.story-map');
  const chapter = story.getByLabel('Jump to story chapter');
  const timeline = story.getByRole('region', {name: 'Mobility Clock'});
  const payload = JSON.parse(readFileSync(path.join(web, 'public/data/geography-published.json'), 'utf8'));
  const pulses = [
    [], payload.profiles.Weekday['-1/0'].hours[0][1].filter(edge => edge[0] === edge[1]),
    payload.profiles.Weekday['-1/0'].hours[8][1], payload.profiles.Weekday['-1/4'].hours[12][1],
    payload.profiles.All['2/0'].hours[17][1], payload.profiles.Weekend['-1/0'].hours[15][1],
    payload.profiles.Weekday['-1/0'].hours[17][1],
  ];
  const clock = timeline.locator('.mobility-clock');
  assert.equal(await clock.locator('.clock-bar').count(), 24);
  assert.equal(await clock.locator('.clock-bar.rush').count(), 6);
  const canvas = await map.locator('.maplibregl-canvas').elementHandle();
  const zoom = await canvas.getAttribute('data-zoom');
  assert.equal(await story.locator('.geo-map').count(), 1);
  assert.equal(await page.locator('#explore, #behind').count(), 0);

  async function scene(id, hour, annotation) {
    await story.locator('[aria-current="step"]').and(page.locator(id === 'story' ? '#story-intro' : '#' + id)).waitFor();
    assert.equal(await chapter.inputValue(), id);
    assert.equal(await timeline.getAttribute('data-hour'), String(hour));
    assert.equal(await timeline.getByRole('slider').inputValue(), String(hour));
    assert.equal(await clock.locator('.clock-center-value').textContent(), String(hour).padStart(2, '0') + ':00');
    assert.equal(await clock.locator('.clock-hit[aria-pressed="true"]').count(), 1);
    assert.match(await map.locator('.story-map-note').innerText(), literal(annotation));
    const released = pulses[sceneCases.findIndex(entry => entry[0] === id)];
    const within = released.filter(edge => edge[0] === edge[1]).length;
    assert.equal(Number(await map.getAttribute('data-within-flows')), within);
    assert.equal(Number(await map.getAttribute('data-cross-flows')), Math.min(48, released.length - within));
    assert.equal(await canvas.evaluate(el => el.isConnected && el === document.querySelector('.story .maplibregl-canvas')), true);
    assert.equal(await canvas.getAttribute('data-zoom'), zoom);
  }

  await scene(...sceneCases[0]);
  assert.equal(await map.getAttribute('data-within-flows'), '0');
  const stageTop = await story.locator('.story-stage').evaluate(el => el.getBoundingClientRect().top);
  for (const [id, hour, annotation] of sceneCases.slice(1)) {
    await page.evaluate(async id => {
      const start = window.scrollY;
      const destination = start + document.getElementById(id).getBoundingClientRect().top - window.innerHeight * .16;
      await new Promise(resolve => {
        const begin = performance.now();
        function step(time) {
          const progress = Math.min((time - begin) / 850, 1);
          window.scrollTo({top: start + (destination - start) * progress, behavior: 'instant'});
          if (progress < 1) requestAnimationFrame(step);
          else resolve();
        }
        requestAnimationFrame(step);
      });
    }, id);
    await scene(id, hour, annotation);
    if (id === 'story-midnight') {
      assert.ok(Number(await map.getAttribute('data-within-flows')) > 0);
      assert.equal(await map.getAttribute('data-cross-flows'), '0');
    }
    if (id === 'story-morning') {
      const [ledger] = payload.profiles.Weekday['-1/0'].hours[8];
      await check(story.locator('.story-outside'), literal(percent(ledger[9], ledger[1]) + ' outside NYC'));
      await page.screenshot({path: path.join(output, 'mobility-clock-morning-1440x900.png')});
    }
    if (id === 'story-evening') {
      assert.ok(Number(await map.getAttribute('data-cross-flows')) > 0);
      assert.ok(Math.abs(await story.locator('.story-stage').evaluate(el => el.getBoundingClientRect().top) - stageTop) < 16);
      await page.screenshot({path: path.join(output, 'mobility-clock-evening-1440x900.png')});
    }
    if (recording) await page.waitForTimeout(850);
  }
  if (recording) {
    const video = page.video();
    await context.close();
    const original = await video.path();
    await video.saveAs(path.join(output, 'mobility-clock-map-scroll.webm'));
    unlinkSync(original);
  } else await page.waitForTimeout(50);

  const verify = recording ? await browser.newPage({viewport: size, reducedMotion: 'reduce'}) : page;
  if (recording) await verify.goto(url + '#story-conclusion', {waitUntil: 'domcontentloaded'});
  const active = verify.locator('.story');
  const picker = active.getByLabel('Jump to story chapter');
  await picker.selectOption('story-morning');
  await verify.waitForFunction(() => document.querySelector('.story')?.dataset.scene === 'story-morning');
  const slider = active.getByRole('slider', {name: 'Story departure hour'});
  const radix = active.locator('.mobility-clock');
  await radix.locator('.clock-hit[aria-pressed="true"]').focus();
  await verify.keyboard.press('ArrowRight');
  assert.equal(await slider.inputValue(), '9');
  await radix.getByRole('button', {name: /^12:00,/}).click();
  assert.equal(await slider.inputValue(), '12');
  assert.ok(Number(await active.locator('.story-map').getAttribute('data-cross-flows')) > 0);
  await slider.press('End');
  assert.equal(await radix.locator('.clock-center-value').textContent(), '23:00');
  await active.getByRole('button', {name: 'Reset hour'}).click();
  assert.equal(await slider.inputValue(), '8');
  await active.getByRole('button', {name: 'Play', exact: true}).click();
  await verify.waitForFunction(() => document.querySelector('.story-timeline')?.dataset.hour === '9');
  assert.equal(await active.locator('.story-map').getAttribute('data-flow-motion'), 'false');
  await picker.selectOption('story-weekend');
  await verify.waitForFunction(() => document.querySelector('.story-timeline')?.dataset.hour === '15');
  assert.equal(await active.getByRole('button', {name: 'Play', exact: true}).count(), 1);
  await picker.selectOption('story-morning');
  await verify.waitForFunction(() => document.querySelector('.story-timeline')?.dataset.hour === '8');
  await verify.evaluate(() => window.scrollTo({top: 0, behavior: 'instant'}));
  await verify.waitForFunction(() => document.querySelector('.story')?.dataset.scene === 'story');
  assert.deepEqual(errors, []);

  const compact = await browser.newPage({viewport: {width:1280,height:720}, reducedMotion:'reduce'});
  await compact.goto(url + '#story-midday', {waitUntil:'domcontentloaded'});
  await compact.locator('.story-map[data-basemap="ready"]').waitFor({timeout: 30000});
  await compact.waitForFunction(() => document.querySelector('.story')?.dataset.scene === 'story-midday');
  await compact.evaluate(() => document.fonts.ready);
  await compact.evaluate(() => {
    const top = document.querySelector('#story-midday').getBoundingClientRect().top;
    window.scrollBy({top:top - innerHeight * .16, behavior:'instant'});
  });
  const compactStage = compact.locator('.story-stage');
  const placement = await compactStage.evaluate(stage => {
    const box = stage.getBoundingClientRect();
    const map = stage.querySelector('.story-map').getBoundingClientRect();
    const attribution = stage.querySelector('.basemap-attribution').getBoundingClientRect();
    const clock = stage.querySelector('.mobility-clock').getBoundingClientRect();
    return {top:box.top, bottom:box.bottom, mapRatio:map.height / box.height,
      attributionBottom:attribution.bottom, attributionRight:attribution.right, right:box.right, clockBottom:clock.bottom};
  });
  assert.ok(placement.top >= 68 && placement.bottom <= 720);
  assert.ok(placement.mapRatio > .60 && placement.mapRatio < .73);
  assert.ok(placement.attributionRight <= placement.right && placement.attributionBottom <= placement.bottom);
  assert.ok(placement.clockBottom <= placement.bottom);
  await compact.screenshot({path:path.join(output, 'mobility-clock-midday-1280x720.png')});
  const compactCanvas = await compact.locator('.story-map .maplibregl-canvas').elementHandle();
  const beforeResize = Number(await compactCanvas.getAttribute('data-zoom'));
  await compact.setViewportSize({width:1280,height:880});
  await compact.waitForFunction(before => Number(document.querySelector('.story-map .maplibregl-canvas')?.dataset.zoom) > before + .05, beforeResize);
  assert.equal(await compactCanvas.evaluate(canvas => canvas.isConnected), true);
  await compact.close();

  const mobile = await browser.newPage({viewport: {width:390,height:844}, isMobile:true,
    hasTouch:true, deviceScaleFactor:1, reducedMotion:'reduce'});
  await mobile.goto(url + '#story-weekend', {waitUntil:'domcontentloaded'});
  const mobileStory = mobile.locator('.story');
  await mobileStory.locator('.story-map[data-basemap="ready"]').waitFor({timeout: 30000});
  await mobile.waitForFunction(() => document.querySelector('.story')?.dataset.scene === 'story-weekend');
  await mobile.evaluate(() => document.fonts.ready);
  const layout = await mobile.evaluate(() => ({
    width: document.documentElement.scrollWidth,
    stageEnd: document.querySelector('.story-stage').getBoundingClientRect().bottom,
    textTop: document.querySelector('#story-weekend-title').getBoundingClientRect().top,
  }));
  const mobileClock = await mobileStory.locator('.mobility-clock').boundingBox();
  assert.ok(layout.width <= 390 && layout.stageEnd < layout.textTop && layout.textTop < 844);
  assert.ok(mobileClock.width >= 150);
  await mobile.screenshot({path: path.join(output, 'mobility-clock-mobile-390x844.png')});
  await mobileStory.getByLabel('Jump to story chapter').selectOption('story-morning');
  await mobile.waitForFunction(() => document.querySelector('.story-timeline')?.dataset.hour === '8');
  await mobile.getByRole('navigation', {name: 'Site sections'}).getByRole('link', {name: 'Explore', exact: true}).tap();
  await mobile.locator('#departure-profiles').getByRole('button', {name: 'Linked journeys'}).tap();
  await check(mobile.locator('#departure-profiles .explorer-heading'), /linked journeys/);
});
