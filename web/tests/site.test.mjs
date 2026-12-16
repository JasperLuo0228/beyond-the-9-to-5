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

test('mode measurements and geographic partitions retain validated bases and screen sparse cells', () => {
  const payload = JSON.parse(readFileSync(path.join(web, 'public/data/mode-analysis.json'), 'utf8'));
  for (const day of ['All', 'Weekday', 'Weekend']) {
    for (const metric of ['duration', 'distance']) {
      for (const [i, row] of payload.distribution[day][metric].entries()) {
        assert.equal(row.all[0], sum(aggregates.published[day].modes[i].counts));
        assert.equal(row.all[0], row.valid[0] + row.missing[0] + row.flagged[0]);
        assert.ok(Math.abs(row.all[1] - row.valid[1] - row.missing[1] - row.flagged[1]) < 1e-6);
        assert.ok(row.bins.every(cell => cell === null || cell[2] === 0 || cell[2] >= 5));
      }
    }
    for (const zones of [...payload.storyZones[day], payload.zones.linked[day], payload.zones.published[day]]) {
      for (const [total, modes] of Object.values(zones)) {
        assert.ok(total[2] >= 30);
        assert.ok(modes.every(cell => cell === null || cell[2] === 0 || cell[2] >= 5));
        assert.notEqual(modes.filter(cell => cell === null).length, 1);
        const releasedMass = sum(modes.map(cell => cell?.[1] ?? 0));
        assert.ok(releasedMass <= total[1] + 1e-6);
        if (!modes.includes(null)) assert.ok(Math.abs(releasedMass - total[1]) < 1e-6);
      }
    }
  }
});

test('production preview has two compact Explore charts and interactive survey methods', { timeout: 90000 }, async t => {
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
  await desktop.evaluate(() => document.fonts.ready);
  mkdirSync(output, { recursive: true });
  const behind = desktop.locator('#behind');
  const zones = behind.locator('.survey-map path[role="button"]');
  await zones.first().waitFor();
  assert.equal(await zones.count(), 12);
  const origin = behind.getByLabel('Origin zone');
  const first = await origin.locator('option').first().getAttribute('value');
  const inside = await zones.first().evaluate(path => {
    const box = path.getBoundingClientRect();
    for (let y = box.top; y < box.bottom; y += 3) {
      for (let x = box.left; x < box.right; x += 3) {
        if (document.elementFromPoint(x, y) === path) return {x, y};
      }
    }
  });
  await desktop.mouse.move(inside.x, inside.y);
  assert.equal(await origin.inputValue(), first);
  await zones.first().press('Enter');
  await desktop.mouse.move(0, 0);
  assert.equal(await origin.inputValue(), first);
  await origin.selectOption('8');
  assert.equal(await origin.inputValue(), '8');
  await check(behind.locator('.rush-caption'), /56\.7%/);
  await behind.getByLabel('Departure day').selectOption('Weekend');
  await check(behind.locator('.rush-caption'), /68\.1%/);
  for (const [key, count] of [['narrow',4], ['expanded',8], ['standard',6]]) {
    await behind.getByRole('button', {name:key, exact:true}).click();
    assert.equal(await behind.locator('.rush-bars .in-peak').count(), count);
  }
  assert.equal(await behind.locator('.sensitivity-list li').count(), 6);
  for (const id of ['counts-and-weights', 'how-we-built-this', 'ai-use', 'reproduce']) {
    assert.ok(await behind.locator('#' + id).isVisible());
  }
  await check(behind.locator('#counts-and-weights'), /109,464/);
  await check(behind.locator('#counts-and-weights'), /75,210/);
  await behind.getByText('Synthetic records and mode definitions', {exact:true}).click();
  await check(behind.locator('.crosswalk'), /Unknown/);
  assert.ok(await behind.locator('.source-links').isVisible());
  assert.equal(await behind.locator('.source-links a[href*="data.cityofnewyork.us"]').count(), 5);
  await behind.getByLabel('Off-peak contrast').selectOption('1');
  await check(behind.locator('.sensitivity-list li').first(), /\+5\.7 pp/);
  await behind.getByText('See the alternate rush windows', {exact:true}).click();
  await check(behind.locator('.chart-table'), /All times are Eastern/);
  await desktop.reload({waitUntil:'domcontentloaded'});
  await desktop.getByRole('heading', {name:'Behind the Data', exact:true}).waitFor();
  await desktop.screenshot({path: path.join(output, 'behind-the-data-desktop.png')});

  await desktop.getByRole('navigation', {name: 'Site sections'}).getByRole('link', {name: 'Explore', exact: true}).click();
  const explore = desktop.locator('#explore');
  await explore.getByRole('heading', {name:'Explore', exact:true}).waitFor();
  assert.deepEqual(await explore.locator('.explore-workspace > section h2').allTextContents(),
    ['Hourly Departure Heatmap', 'Transportation Mode Composition']);
  assert.equal(await explore.locator('.geo-map, .mobility-clock, .linear-chart, .slope-chart').count(), 0);
  assert.ok(await explore.evaluate(el => el.getBoundingClientRect().height <= innerHeight * 2));
  await desktop.screenshot({path: path.join(output, 'explore-workspace-desktop.png')});

  const heat = explore.locator('.heatmap');
  const composition = explore.getByRole('group', {name: '100 percent stacked mode composition by departure hour'});
  assert.equal(await heat.locator('button').count(), (aggregates.employment.length - 1) * 24);
  assert.equal(await composition.getByRole('button').count(), 24);
  await check(explore.locator('.mode-composition-values').getByText('Public transit', {exact:true}).locator('..'), /37\.2%/);

  const noon = composition.getByRole('button', {name:'12:00 Eastern Time'});
  const heatNoon = heat.getByRole('button', {name:/^Full-time, 12:00/});
  await noon.hover();
  assert.equal(await heatNoon.getAttribute('data-current'), 'true');
  await explore.locator('h1').hover();
  assert.equal(await heatNoon.getAttribute('data-current'), 'false');
  await heatNoon.click();
  await explore.locator('h1').hover();
  assert.equal(await noon.getAttribute('aria-pressed'), 'true');
  await check(explore.locator('.mode-composition-values h3'), /12:00/);

  await explore.getByLabel('Day type').selectOption('Weekend');
  await explore.getByLabel('Analysis unit').selectOption('linked');
  await explore.getByLabel('Heatmap mode').selectOption('4');
  const linkedTransit = aggregates.linked.Weekend.filters['Full-time'].mass[2];
  const cell = heat.getByRole('button', {name: /^Full-time, 06:00/});
  await check(heat.locator('tbody tr').first().locator('th'), /Full-time/);
  assert.match(await cell.getAttribute('aria-label'), literal(percent(linkedTransit[6], sum(linkedTransit))));
  await cell.press('ArrowRight');
  await check(explore.locator('.heat-bottom .live-values'), /07:00/);
  assert.equal(await composition.getByRole('button', {name:'07:00 Eastern Time'}).getAttribute('aria-pressed'), 'true');
  const heatScale = await explore.locator('.heat-legend').getAttribute('aria-label');
  await explore.getByLabel('Day type').selectOption('Weekday');
  assert.equal(await explore.locator('.heat-legend').getAttribute('aria-label'), heatScale);
  await explore.getByLabel('Day type').selectOption('Weekend');

  await explore.getByLabel('Compare by').selectOption('mode');
  await explore.getByLabel('Employment filter').selectOption('Part-time');
  assert.equal(await heat.locator('button').count(), aggregates.modes.length * 24);
  const partTime = aggregates.linked.Weekend.filters['Part-time'];
  const transitAtSeven = heat.getByRole('button', {name:/^Public transit, 07:00/});
  assert.match(await transitAtSeven.getAttribute('aria-label'), literal(percent(partTime.mass[2][7], sum(partTime.mass[2]))));
  await transitAtSeven.press('ArrowDown');
  await check(explore.locator('.heat-bottom .live-values'), /Private vehicle/);
  await composition.getByRole('button', {name:'07:00 Eastern Time'}).press('End');
  await check(explore.locator('.mode-composition-values h3'), /23:00/);
  const expectedShare = percent(partTime.mass[2][23], sum(partTime.mass.map(series => series[23])));
  await check(explore.locator('.mode-composition-values').getByText('Public transit', {exact:true}).locator('..'), literal(expectedShare));

  await desktop.goto(url + '#departure-profiles', {waitUntil:'domcontentloaded'});
  await explore.getByRole('heading', {name:'Hourly Departure Heatmap'}).waitFor();
  assert.equal(await explore.locator('.explore-workspace > section').count(), 2);
  await desktop.goto(url + '#od-matrix', {waitUntil:'domcontentloaded'});
  await explore.getByRole('heading', {name:'Explore', exact:true}).waitFor();
  assert.equal(await explore.locator('.geo-map').count(), 0);
  const archive = await desktop.request.get(url + 'source.zip');
  assert.equal(archive.status(), 200);
  assert.equal((await archive.body()).subarray(0, 2).toString(), 'PK');
  assert.deepEqual(errors, []);

  const mobile = await browser.newPage({viewport:{width:390,height:844}, isMobile:true, hasTouch:true, reducedMotion:'reduce'});
  for (const [route, title, screenshot] of [
    ['explore', 'Explore', 'explore-workspace-mobile.png'],
    ['behind', 'Behind the Data', 'behind-the-data-mobile.png'],
  ]) {
    await mobile.goto(url + '#' + route, {waitUntil:'domcontentloaded'});
    await mobile.getByRole('heading', {name:title, exact:true}).waitFor();
    assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await mobile.screenshot({path:path.join(output, screenshot)});
    if (route === 'explore') {
      await mobile.getByRole('button', {name:'23:00 Eastern Time'}).tap();
      await mobile.waitForFunction(() => {
        const selected = document.querySelector('.heatmap [aria-pressed="true"]');
        return selected?.getAttribute('aria-label').includes('23:00') && selected.getBoundingClientRect().right <= innerWidth;
      });
    }
  }
  await mobile.close();
});

const sceneCases = [
  ['story', 0, '12 survey zones'], ['story-midnight', 0, 'Weekday'],
  ['story-morning', 8, 'Manhattan Core outlined'], ['story-midday', 12, 'Not employed, not seeking'],
  ['story-evening', 17, 'Public transit'], ['story-night', 22, 'Weekday'], ['story-weekend', 15, 'Weekend'], ['story-conclusion', 17, 'Weekday'],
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
    payload.profiles.All['2/0'].hours[17][1], payload.profiles.Weekday['-1/0'].hours[22][1],
    payload.profiles.Weekend['-1/0'].hours[15][1],
    payload.profiles.Weekday['-1/0'].hours[17][1],
  ];
  const clock = timeline.locator('.mobility-clock');
  assert.equal(await clock.locator('.clock-bar').count(), 24);
  assert.equal(await clock.locator('.clock-bar.rush').count(), 6);
  const canvas = await map.locator('.maplibregl-canvas').elementHandle();
  const zoom = await canvas.getAttribute('data-zoom');
  const mapBox = await map.boundingBox();
  assert.equal(mapBox.width, size.width);
  assert.equal(mapBox.height, size.height);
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
    assert.equal(Number(await map.getAttribute('data-cross-flows')), released.length - within);
    assert.equal(await canvas.evaluate(el => el.isConnected && el === document.querySelector('.story .maplibregl-canvas')), true);
    assert.equal(await canvas.getAttribute('data-zoom'), zoom);
  }

  await scene(...sceneCases[0]);
  await page.mouse.move(1050, 380);
  await page.mouse.wheel(0, 160);
  await page.waitForFunction(() => scrollY > 0);
  assert.equal(await canvas.getAttribute('data-zoom'), zoom);
  assert.equal(await map.locator('.maplibregl-cooperative-gesture-screen').isVisible(), false);
  await page.evaluate(() => scrollTo({top:0, behavior:'instant'}));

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
  await slider.press('End');
  assert.ok(Number(await active.locator('.story-map').getAttribute('data-within-flows')) > 0);
  await active.getByRole('button', {name: 'Reset hour'}).click();
  assert.equal(await active.locator('.story-map').getAttribute('data-within-flows'), '0');
  assert.deepEqual(errors, []);

  const motionPage = await browser.newPage({viewport: size});
  const motionErrors = [];
  motionPage.on('pageerror', error => motionErrors.push(error.message));
  await motionPage.goto(url + '#story-morning', {waitUntil: 'domcontentloaded'});
  const movingMap = motionPage.locator('.story-map[data-basemap="ready"]');
  await movingMap.waitFor({timeout: 30000});
  await motionPage.waitForFunction(() => Number(document.querySelector('.story-map')?.dataset.particleCount) > 500);
  const particleCount = Number(await movingMap.getAttribute('data-particle-count'));
  assert.ok(particleCount <= 1650);
  assert.equal(Number(await movingMap.getAttribute('data-trail-points')), particleCount * 2);
  assert.ok(Number(await movingMap.getAttribute('data-bundle-strands')) > Number(await movingMap.getAttribute('data-cross-flows')) * 2);
  const modeAudit = JSON.parse(readFileSync(path.join(web, 'public/data/mode-analysis.json'), 'utf8'));
  const shadedAtEight = Object.keys(modeAudit.storyZones.Weekday[0]).filter(key => key.endsWith('/8')).length;
  assert.equal(Number(await movingMap.getAttribute('data-shaded-zones')), shadedAtEight);
  const withinAtEight = payload.profiles.Weekday['-1/0'].hours[8][1].filter(([a, b]) => a === b).length;
  assert.equal(Number(await movingMap.getAttribute('data-within-outlines')), withinAtEight);

  assert.equal(await movingMap.locator('canvas').count(), 2);
  const timings = await motionPage.evaluate(async () => {
    const map = document.querySelector('.story-map');
    const updates = [];
    const start = performance.now();
    return new Promise(resolve => {
      function sample(time) {
        if (map.dataset.particleUpdateMs) updates.push(Number(map.dataset.particleUpdateMs));
        if (time - start < 700) requestAnimationFrame(sample);
        else resolve(updates);
      }
      requestAnimationFrame(sample);
    });
  });
  assert.ok(timings.length >= 5);
  assert.ok(timings.sort((a, b) => a - b)[Math.floor(timings.length / 2)] < 32);
  await motionPage.screenshot({path: path.join(output, 'story-particle-flows-desktop.png')});
  const modeDock = motionPage.locator('.story-mode-dock');
  await modeDock.locator('summary').click();
  const morningMass = aggregates.published.Weekday.overall.mass[8];
  const transitShare = percent(aggregates.published.Weekday.modes[2].mass[8], morningMass);
  const transitChip = modeDock.getByRole('button', {name: 'Public transit · ' + transitShare});
  await transitChip.click();
  assert.equal(await transitChip.getAttribute('aria-pressed'), 'false');
  assert.equal(await motionPage.locator('.story-timeline').getByText('Selected modes', {exact:false}).count(), 1);
  await motionPage.waitForFunction(initial => Number(document.querySelector('.story-map')?.dataset.particleCount) < initial, particleCount);
  await motionPage.screenshot({path: path.join(output, 'story-transportation-modes.png')});
  await modeDock.getByLabel('Isolate a mode').selectOption('2');
  assert.equal(await modeDock.locator('.story-mode-grid button[aria-pressed="true"]').count(), 1);
  await check(motionPage.locator('.story-timeline .story-series'), /Public transit/);
  assert.equal(Number(await movingMap.getAttribute('data-cross-flows')),
    payload.profiles.Weekday['2/0'].hours[8][1].filter(([a, b]) => a !== b).length);
  await motionPage.getByRole('button', {name:'Reset modes'}).click();
  await modeDock.locator('summary').click();
  const motionToggle = motionPage.getByRole('button', {name: 'Particle motion'});
  await motionToggle.click();
  await motionPage.waitForFunction(() => document.querySelector('.story-map')?.dataset.particleCount === '0');

  const boundary = JSON.parse(readFileSync(path.join(web, 'public/data/cms-zones.geojson'), 'utf8'));
  const anchor = id => boundary.features.find(feature => feature.properties.id === id).properties.anchor;
  const anchorPixels = point => movingMap.locator('.maplibregl-canvas').evaluate((canvas, lonLat) => {
    const project = ([lon, lat]) => [lon / 360, -Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / (2 * Math.PI)];
    const center = project(canvas.dataset.center.split(',').map(Number));
    const location = project(lonLat);
    const scale = 512 * 2 ** Number(canvas.dataset.zoom);
    const box = canvas.getBoundingClientRect();
    return [box.left + box.width / 2 + (location[0] - center[0]) * scale,
      box.top + box.height / 2 + (location[1] - center[1]) * scale];
  }, point);

  const anchors = await Promise.all(boundary.features.map(feature => anchorPixels(feature.properties.anchor)));
  assert.ok(anchors.every(([x, y]) => x >= 350 && x <= size.width - 12 && y >= 75 && y <= size.height - 130));
  const north = await anchorPixels(anchor(1));
  const south = await anchorPixels(anchor(10));
  assert.ok(south[1] - north[1] > size.height * .55);
  const focusedZoom = Number(await movingMap.locator('.maplibregl-canvas').getAttribute('data-zoom'));
  await movingMap.getByRole('button', {name: 'All boundaries'}).click();
  await motionPage.waitForFunction(value => Number(document.querySelector('.story-map .maplibregl-canvas')?.dataset.zoom) < value - .2, focusedZoom);
  await movingMap.getByRole('button', {name:'Fit NYC'}).click();
  await motionPage.waitForFunction(value => Math.abs(Number(document.querySelector('.story-map .maplibregl-canvas')?.dataset.zoom) - value) < .0001, focusedZoom);
  const [zoneX, zoneY] = await anchorPixels(anchor(8));
  await motionPage.mouse.move(zoneX, zoneY);
  await check(movingMap.locator('.map-tooltip'), /Manhattan Core\s+[\d,]+ in Trip weights/);
  await motionPage.mouse.click(zoneX, zoneY);
  const inspector = motionPage.getByRole('complementary', {name: 'Story map details'});
  await inspector.getByRole('heading', {name: 'Manhattan Core'}).waitFor();
  assert.equal(await movingMap.getAttribute('data-focus-zone'), '8');
  const morningEdges = payload.profiles.Weekday['-1/0'].hours[8][1];
  const inbound = morningEdges.filter(edge => edge[1] === 8 && edge[0] !== 8).reduce((n, edge) => n + edge[3], 0);
  await check(inspector.locator('dl').first(), literal(number(Math.round(inbound))));
  await inspector.getByRole('button', {name: /^09:00 ET/}).click();
  assert.equal(await motionPage.getByRole('slider', {name: 'Story departure hour'}).inputValue(), '9');
  await motionPage.getByRole('button', {name: 'Reset hour'}).click();
  await motionPage.getByRole('button', {name: 'Close map details'}).click();

  const cross = morningEdges.filter(edge => edge[0] !== edge[1]).sort((a, b) => b[3] - a[3]);
  let picked = false;
  for (const [origin, destination] of cross.slice(0, 8)) {
    const [aX, aY] = anchor(origin);
    const [bX, bY] = anchor(destination);
    const [x, y] = await anchorPixels([(aX + bX) / 2 - (bY - aY) * .12 / .76, (aY + bY) / 2 + (bX - aX) * .76 * .12]);
    if (x < 550 || x > 1350 || y < 190 || y > 670) continue;
    await motionPage.mouse.move(x, y);
    const tip = movingMap.locator('.map-tooltip');
    if (!(await tip.count()) || !(await tip.innerText()).includes('→')) continue;
    await check(tip, /full selected hour as share base/);
    await motionPage.mouse.click(x, y);
    await inspector.getByRole('heading', {name: /→/}).waitFor();
    picked = true;
    break;
  }
  assert.equal(picked, true);
  const strongest = cross[0];
  await inspector.getByText('Mode shares and layers').click();
  const selectedModePanel = inspector.getByRole('region', {name:'Map mode share'});
  await check(selectedModePanel, /Selected connection/);
  await inspector.getByText('Mode shares and layers').click();
  await inspector.getByLabel('Released connection').selectOption(strongest[0] + '/' + strongest[1]);
  await check(inspector.locator('dl').first(), literal(percent(strongest[3], payload.profiles.Weekday['-1/0'].hours[8][0][1])));
  assert.equal(await movingMap.getAttribute('data-selected-pair'), strongest[0] + '/' + strongest[1]);
  assert.equal(Number(await movingMap.getAttribute('data-cross-flows')), cross.length);
  await inspector.getByText('Released mode breakdown').click();
  const transit = payload.profiles.Weekday['2/0'].hours[8][1].find(edge => edge[0] === strongest[0] && edge[1] === strongest[1]);
  await check(inspector.locator('.story-map-mode-details[open]'), literal(transit ? number(Math.round(transit[3])) : '—'));
  await motionPage.screenshot({path: path.join(output, 'story-connection-details-desktop.png')});
  const zoomBefore = Number(await movingMap.locator('.maplibregl-canvas').getAttribute('data-zoom'));
  await movingMap.getByRole('button', {name: 'Zoom in', exact:true}).click();
  await motionPage.waitForFunction(zoom => Number(document.querySelector('.story-map .maplibregl-canvas')?.dataset.zoom) > zoom + .5, zoomBefore);
  assert.equal(await movingMap.getAttribute('data-selected-pair'), strongest[0] + '/' + strongest[1]);
  assert.deepEqual(motionErrors, []);
  await motionPage.close();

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
    const clock = stage.parentElement.querySelector('.mobility-clock').getBoundingClientRect();
    const narrative = stage.parentElement.querySelector('#story-midday .story-copy').getBoundingClientRect();
    return {top:box.top, bottom:box.bottom, mapRatio:map.height / box.height,
      attributionBottom:attribution.bottom, attributionRight:attribution.right, right:box.right,
      clockBottom:clock.bottom, clockLeft:clock.left, narrativeRight:narrative.right};
  });
  assert.ok(Math.abs(placement.top) < 1 && Math.abs(placement.bottom - 720) < 1);
  assert.ok(Math.abs(placement.mapRatio - 1) < .01);
  assert.ok(placement.attributionRight <= placement.right && placement.attributionBottom <= placement.bottom);
  assert.ok(placement.clockBottom <= placement.bottom);
  assert.ok(placement.narrativeRight < placement.clockLeft);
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
    clockTop: document.querySelector('.story-timeline').getBoundingClientRect().top,
    textTop: document.querySelector('#story-weekend-title').getBoundingClientRect().top,
    modeBottom: document.querySelector('.story-mode-dock').getBoundingClientRect().bottom,
  }));
  const mobileClock = await mobileStory.locator('.mobility-clock').boundingBox();
  assert.ok(layout.width <= 390 && Math.abs(layout.stageEnd - 844) < 1);
  assert.ok(layout.textTop > 100 && layout.textTop < layout.clockTop);
  assert.ok(layout.modeBottom < layout.textTop);
  assert.ok(mobileClock.width >= 100);
  await mobile.screenshot({path: path.join(output, 'mobility-clock-mobile-390x844.png')});
  await mobileStory.getByRole('button', {name: 'Inspect the map'}).tap();
  const mobileInspector = mobile.getByRole('complementary', {name: 'Story map details'});
  await mobileInspector.getByLabel('Survey zone').selectOption('8');
  await mobileInspector.getByRole('heading', {name: 'Manhattan Core'}).waitFor();
  await mobileInspector.getByText('Mode shares and layers').tap();
  const zoneShare = mobileInspector.getByRole('region', {name:'Map mode share'});
  await check(zoneShare, /Departures from selected zone/);
  await zoneShare.getByRole('button', {name:/Public transit/}).tap();
  await mobileInspector.getByText('Mode shares and layers').tap();
  assert.ok(await mobileInspector.evaluate(el => el.getBoundingClientRect().right <= innerWidth));
  await mobile.screenshot({path: path.join(output, 'story-zone-details-mobile.png')});
  await mobileStory.getByRole('button', {name: 'Close map details'}).tap();
  await mobileStory.getByLabel('Jump to story chapter').selectOption('story-morning');
  await mobile.waitForFunction(() => document.querySelector('.story-timeline')?.dataset.hour === '8');
  await mobile.getByRole('navigation', {name: 'Site sections'}).getByRole('link', {name: 'Explore', exact: true}).tap();
  await mobile.locator('#explore').getByLabel('Analysis unit').selectOption('linked');
  await check(mobile.locator('.explore-workspace .unit-note'), /Unweighted linked journey starts/);
  assert.equal(await mobile.locator('#explore .mode-analysis-block').count(), 2);
});
