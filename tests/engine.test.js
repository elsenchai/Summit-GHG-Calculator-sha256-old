import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calculateSummitGHG } from '../src/engine.js';

const factorSet = JSON.parse(
  readFileSync(new URL('../data/factors.json', import.meta.url), 'utf8')
);

test('calculates total, scope split, category split, and intensity accurately', () => {
  const sampleSummit = {
    meta: { name: 'Test Summit 2026', year: 2026, attendees: 100 },
    activities: [
      { factorKey: 'venue_electricity_kwh', quantity: 1000 },
      { factorKey: 'flight_economy_pkm', quantity: 20000 },
    ],
  };

  const report = calculateSummitGHG(sampleSummit, factorSet);

  assert.equal(report.results.totalKgCO2e, 3500);
  assert.equal(report.results.totalTonnesCO2e, 3.5);
  assert.equal(report.results.kgCO2ePerAttendee, 35);
  assert.deepEqual(report.results.byScope, { 1: 0, 2: 500, 3: 3000 });
  assert.deepEqual(report.results.byCategory, { venue: 500, travel: 3000 });
});

test('fails closed on negative quantity, unknown factor, invalid attendees, or prototype keys', () => {
  assert.throws(() =>
    calculateSummitGHG(
      {
        meta: { name: 'Bad Qty', year: 2026, attendees: 50 },
        activities: [{ factorKey: 'venue_electricity_kwh', quantity: -10 }],
      },
      factorSet
    )
  );

  assert.throws(() =>
    calculateSummitGHG(
      {
        meta: { name: 'Bad Factor', year: 2026, attendees: 50 },
        activities: [{ factorKey: 'nonexistent_key', quantity: 10 }],
      },
      factorSet
    )
  );

  assert.throws(() =>
    calculateSummitGHG(
      {
        meta: { name: 'Zero Attendees', year: 2026, attendees: 0 },
        activities: [],
      },
      factorSet
    )
  );

  assert.throws(() =>
    calculateSummitGHG(
      {
        meta: { name: 'Prototype Key', year: 2026, attendees: 50 },
        activities: [{ factorKey: 'toString', quantity: 1 }],
      },
      factorSet
    )
  );
});

test('data/factors.json matches required schema', () => {
  assert.equal(typeof factorSet.factorSetVersion, 'string');
  assert.ok(factorSet.factors && typeof factorSet.factors === 'object');

  for (const [key, factor] of Object.entries(factorSet.factors)) {
    assert.equal(typeof factor.label, 'string', `${key}: missing label`);
    assert.equal(typeof factor.category, 'string', `${key}: missing category`);
    assert.ok([1, 2, 3].includes(factor.scope), `${key}: scope must be 1, 2, or 3`);
    assert.equal(typeof factor.unit, 'string', `${key}: missing unit`);
    assert.ok(
      Number.isFinite(factor.kgCO2ePerUnit) && factor.kgCO2ePerUnit >= 0,
      `${key}: invalid kgCO2ePerUnit`
    );
    assert.equal(typeof factor.source, 'string', `${key}: missing source`);
  }
});
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calculateSummitGHG } from '../src/engine.js';

const factorSet = JSON.parse(
  readFileSync(new URL('../data/factors.json', import.meta.url), 'utf8')
);

test('calculates total, scope split, category split, and intensity accurately', () => {
  const sampleSummit = {
    meta: { name: 'Test Summit 2026', year: 2026, attendees: 100 },
    activities: [
      { factorKey: 'venue_electricity_kwh', quantity: 1000 },
      { factorKey: 'flight_economy_pkm', quantity: 20000 },
    ],
  };

  const report = calculateSummitGHG(sampleSummit, factorSet);

  assert.equal(report.results.totalKgCO2e, 3500);
  assert.equal(report.results.totalTonnesCO2e, 3.5);
  assert.equal(report.results.kgCO2ePerAttendee, 35);
  assert.deepEqual(report.results.byScope, { 1: 0, 2: 500, 3: 3000 });
  assert.deepEqual(report.results.byCategory, { venue: 500, travel: 3000 });
});

test('fails closed on negative quantity, unknown factor, invalid attendees, or prototype keys', () => {
  assert.throws(() =>
    calculateSummitGHG(
      {
        meta: { name: 'Bad Qty', year: 2026, attendees: 50 },
        activities: [{ factorKey: 'venue_electricity_kwh', quantity: -10 }],
      },
      factorSet
    )
  );

  assert.throws(() =>
    calculateSummitGHG(
      {
        meta: { name: 'Bad Factor', year: 2026, attendees: 50 },
        activities: [{ factorKey: 'nonexistent_key', quantity: 10 }],
      },
      factorSet
    )
  );

  assert.throws(() =>
    calculateSummitGHG(
      {
        meta: { name: 'Zero Attendees', year: 2026, attendees: 0 },
        activities: [],
      },
      factorSet
    )
  );

  assert.throws(() =>
    calculateSummitGHG(
      {
        meta: { name: 'Prototype Key', year: 2026, attendees: 50 },
        activities: [{ factorKey: 'toString', quantity: 1 }],
      },
      factorSet
    )
  );
});

test('data/factors.json matches required schema', () => {
  assert.equal(typeof factorSet.factorSetVersion, 'string');
  assert.ok(factorSet.factors && typeof factorSet.factors === 'object');

  for (const [key, factor] of Object.entries(factorSet.factors)) {
    assert.equal(typeof factor.label, 'string', `${key}: missing label`);
    assert.equal(typeof factor.category, 'string', `${key}: missing category`);
    assert.ok([1, 2, 3].includes(factor.scope), `${key}: scope must be 1, 2, or 3`);
    assert.equal(typeof factor.unit, 'string', `${key}: missing unit`);
    assert.ok(
      Number.isFinite(factor.kgCO2ePerUnit) && factor.kgCO2ePerUnit >= 0,
      `${key}: invalid kgCO2ePerUnit`
    );
    assert.equal(typeof factor.source, 'string', `${key}: missing source`);
  }
});
