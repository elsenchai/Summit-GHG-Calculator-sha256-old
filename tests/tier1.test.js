import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { screenTier1 } from '../src/engine.js';

const factorSet = JSON.parse(
  readFileSync(new URL('../data/factors.json', import.meta.url), 'utf8')
);
const tier1 = JSON.parse(
  readFileSync(new URL('../data/tier1.json', import.meta.url), 'utf8')
);

const baseInput = {
  headcount: 100,
  durationDays: 3,
  hostRegion: 'asia',
  budgetTier: 'standard',
  interactionLevel: 'inPerson',
  originShares: { local: 0.2, regional: 0.3, intercontinental: 0.5 },
};

test('data/tier1.json matches required schema', () => {
  assert.equal(typeof tier1.schemaVersion, 'string');
  assert.equal(tier1.status, 'DRAFT-PLACEHOLDER');
  for (const key of ['regions', 'hostRegions', 'budgetTiers', 'interactionLevels']) {
    assert.ok(tier1[key] && typeof tier1[key] === 'object', `${key} must be an object`);
  }
  assert.ok(tier1.constants && typeof tier1.constants === 'object');

  for (const [key, r] of Object.entries(tier1.regions)) {
    assert.equal(typeof r.label, 'string', `${key}: missing label`);
    assert.ok(Number.isFinite(r.avgRoundTripKm) && r.avgRoundTripKm >= 0, `${key}: bad distance`);
    assert.ok(Number.isFinite(r.flightShare) && r.flightShare >= 0 && r.flightShare <= 1, `${key}: bad flightShare`);
  }
  for (const [key, h] of Object.entries(tier1.hostRegions)) {
    assert.equal(typeof h.label, 'string', `${key}: missing label`);
    assert.ok(Number.isFinite(h.gridKgCO2ePerKwh) && h.gridKgCO2ePerKwh >= 0, `${key}: bad grid factor`);
  }
  for (const [key, b] of Object.entries(tier1.budgetTiers)) {
    assert.equal(typeof b.label, 'string', `${key}: missing label`);
    assert.ok(Number.isFinite(b.cateringMultiplier) && b.cateringMultiplier >= 0, `${key}: bad cateringMultiplier`);
    assert.ok(Number.isFinite(b.hotelMultiplier) && b.hotelMultiplier >= 0, `${key}: bad hotelMultiplier`);
  }
  for (const [key, i] of Object.entries(tier1.interactionLevels)) {
    assert.equal(typeof i.label, 'string', `${key}: missing label`);
    assert.ok(Number.isFinite(i.virtualShare) && i.virtualShare >= 0 && i.virtualShare <= 1, `${key}: bad virtualShare`);
  }
});

test('screenTier1 computes math parity for a standard in-person case', () => {
  const report = screenTier1(baseInput, factorSet, tier1);
  const r = report.results;

  assert.equal(r.totalKgCO2e, 144702);
  assert.equal(r.totalTonnesCO2e, 144.702);
  assert.deepEqual(r.byScope, { 1: 0, 2: 1500, 3: 143202 });
  assert.deepEqual(r.attribution, { organiser: 3750, delegate: 140952 });
  assert.equal(r.byCategory.transport, 135952);
  assert.equal(r.byCategory.accommodation, 5000);
  assert.equal(r.byCategory.venue, 1500);
  assert.equal(r.byCategory.catering, 2100);
  assert.equal(r.byCategory.materials, 150);
  assert.equal(r.byCategory.digital, 0);
  assert.equal(r.kgCO2ePerParticipantDay, 482.34);
  assert.equal(r.kgCO2ePerPresentation, 4823.4);
});

test('screenTier1 fails closed on invalid inputs and prototype keys', () => {
  const bad = (patch) => screenTier1({ ...baseInput, ...patch }, factorSet, tier1);

  assert.throws(() => bad({ headcount: 0 }));
  assert.throws(() => bad({ headcount: NaN }));
  assert.throws(() => bad({ headcount: 1.5 }));
  assert.throws(() => bad({ durationDays: 0 }));
  assert.throws(() => bad({ durationDays: NaN }));
  assert.throws(() => bad({ hostRegion: 'mars' }));
  assert.throws(() => bad({ budgetTier: 'nope' }));
  assert.throws(() => bad({ interactionLevel: 'nope' }));
  assert.throws(() => bad({ hostRegion: 'toString' }));
  assert.throws(() => bad({ originShares: { local: -0.1, regional: 0.3, intercontinental: 0.8 } }));
  assert.throws(() => bad({ originShares: { local: NaN, regional: 0.3, intercontinental: 0.8 } }));
  assert.throws(() => bad({ originShares: { local: 0, regional: 0, intercontinental: 0 } }));
});
