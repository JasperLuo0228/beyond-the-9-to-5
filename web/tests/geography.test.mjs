import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('../', import.meta.url));
const read = name => JSON.parse(readFileSync(path.join(web, 'public/data', name), 'utf8'));
const boundary = read('cms-zones.geojson');
const published = read('geography-published.json');
const linked = read('geography-linked.json');
const sum = values => values.reduce((a, b) => a + b, 0);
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
