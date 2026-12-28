import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calculateSummitGHG } from '../src/engine.js';

const factorSet = JSON.parse(
  readFileSync(new URL('../data/factors.json', import.meta.url), 'utf8')
);

test('calculates total, scope split, and intensity accurately', () => {
  const sampleSummit = {
    meta: { name: 'Test Summit 2026', year: 2026, attendees: 100 },
    activities: [
      { factorKey: 'venue_electricity_kwh', quantity: 1000 }, // 500 kg (Scope 2)
      { factorKey: 'flight_economy_pkm', quantity: 20000 },   // 3000 kg (Scope 3)
    ],
  };

  const report = calculateSummitGHG(sampleSummit, factorSet);

  assert.equal(report.results.totalKgCO2e, 3500);
  assert.equal(report.results.totalTonnesCO2e, 3.5);
  assert.equal(report.results.kgCO2ePerAttendee, 35);
  assert.deepEqual(report.results.byScope, { 1: 0, 2: 500, 3: 3000 });
});

test('fails closed on negative or unknown inputs', () => {
  assert.throws(() =>
    calculateSummitGHG(
      {
        meta: { name: 'Bad Input', year: 2026, attendees: 50 },
        activities: [{ factorKey: 'venue_electricity_kwh', quantity: -10 }],
      },
      factorSet
    )
  );
});
