const SCHEMA_VERSION = '1.0';
const VALID_SCOPES = new Set([1, 2, 3]);

const round = (value, decimals = 4) => Number(value.toFixed(decimals));

export function calculateSummitGHG(summit, factorSet) {
  if (!factorSet || typeof factorSet.factors !== 'object' || factorSet.factors === null) {
    throw new Error('factorSet.factors must be an object');
  }

  const attendees = summit?.meta?.attendees;
  if (!Number.isInteger(attendees) || attendees <= 0) {
    throw new Error('meta.attendees must be a positive integer');
  }
  if (!Array.isArray(summit?.activities)) {
    throw new Error('activities must be an array');
  }

  const byScope = { 1: 0, 2: 0, 3: 0 };
  const categoryTotals = Object.create(null);
  const breakdown = [];
  let totalKgCO2e = 0;

  for (const item of summit.activities) {
    if (!item || typeof item !== 'object' || typeof item.factorKey !== 'string') {
      throw new Error('Each activity must have a string factorKey');
    }
    if (!Object.hasOwn(factorSet.factors, item.factorKey)) {
      throw new Error(`Unknown emission factor: "${item.factorKey}"`);
    }

    const factor = factorSet.factors[item.factorKey];
    if (!VALID_SCOPES.has(factor.scope)) {
      throw new Error(`Invalid scope on factor "${item.factorKey}"`);
    }
    if (!Number.isFinite(factor.kgCO2ePerUnit) || factor.kgCO2ePerUnit < 0) {
      throw new Error(`Invalid kgCO2ePerUnit on factor "${item.factorKey}"`);
    }
    if (!Number.isFinite(item.quantity) || item.quantity < 0) {
      throw new Error(`Invalid quantity for "${item.factorKey}": ${item.quantity}`);
    }

    const kgCO2e = item.quantity * factor.kgCO2ePerUnit;
    totalKgCO2e += kgCO2e;
    byScope[factor.scope] += kgCO2e;
    categoryTotals[factor.category] = (categoryTotals[factor.category] ?? 0) + kgCO2e;

    breakdown.push({
      factorKey: item.factorKey,
      label: factor.label,
      category: factor.category,
      scope: factor.scope,
      quantity: item.quantity,
      unit: factor.unit,
      kgCO2e: round(kgCO2e),
    });
  }

  return {
    schemaVersion: SCHEMA_VERSION,
    calculatedAt: new Date().toISOString(),
    factorSetVersion:
      typeof factorSet.factorSetVersion === 'string' ? factorSet.factorSetVersion : 'UNKNOWN',
    meta: { ...summit.meta },
    inputs: summit.activities.map((a) => ({ factorKey: a.factorKey, quantity: a.quantity })),
    results: {
      totalKgCO2e: round(totalKgCO2e),
      totalTonnesCO2e: round(totalKgCO2e / 1000),
      kgCO2ePerAttendee: round(totalKgCO2e / attendees),
      byScope: {
        1: round(byScope[1]),
        2: round(byScope[2]),
        3: round(byScope[3]),
      },
      byCategory: Object.fromEntries(
        Object.entries(categoryTotals).map(([k, v]) => [k, round(v)])
      ),
      breakdown,
    },
  };
}const SCHEMA_VERSION = '1.0';
const VALID_SCOPES = new Set([1, 2, 3]);

const round = (value, decimals = 4) => Number(value.toFixed(decimals));

export function calculateSummitGHG(summit, factorSet) {
  const attendees = summit?.meta?.attendees;
  if (!Number.isInteger(attendees) || attendees <= 0) {
    throw new Error('meta.attendees must be a positive integer');
  }
  if (!Array.isArray(summit?.activities)) {
    throw new Error('activities must be an array');
  }

  const byScope = { 1: 0, 2: 0, 3: 0 };
  const byCategory = {};
  const breakdown = [];
  let totalKgCO2e = 0;

  for (const item of summit.activities) {
    const factor = factorSet?.factors?.[item.factorKey];
    if (!factor) {
      throw new Error(`Unknown emission factor: "${item.factorKey}"`);
    }
    if (!VALID_SCOPES.has(factor.scope)) {
      throw new Error(`Invalid scope on factor "${item.factorKey}"`);
    }
    if (!Number.isFinite(item.quantity) || item.quantity < 0) {
      throw new Error(`Invalid quantity for "${item.factorKey}": ${item.quantity}`);
    }

    const kgCO2e = item.quantity * factor.kgCO2ePerUnit;
    totalKgCO2e += kgCO2e;
    byScope[factor.scope] += kgCO2e;
    byCategory[factor.category] = (byCategory[factor.category] ?? 0) + kgCO2e;

    breakdown.push({
      factorKey: item.factorKey,
      label: factor.label,
      category: factor.category,
      scope: factor.scope,
      quantity: item.quantity,
      unit: factor.unit,
      kgCO2e: round(kgCO2e),
    });
  }

  // Snapshot structure designed for v2.0 comparisons and v3.0 trendlines
  return {
    schemaVersion: SCHEMA_VERSION,
    calculatedAt: new Date().toISOString(),
    factorSetVersion: factorSet.factorSetVersion,
    meta: { ...summit.meta },
    inputs: summit.activities,
    results: {
      totalKgCO2e: round(totalKgCO2e),
      totalTonnesCO2e: round(totalKgCO2e / 1000),
      kgCO2ePerAttendee: round(totalKgCO2e / attendees),
      byScope: {
        1: round(byScope[1]),
        2: round(byScope[2]),
        3: round(byScope[3]),
      },
      byCategory: Object.fromEntries(
        Object.entries(byCategory).map(([k, v]) => [k, round(v)])
      ),
      breakdown,
    },
  };
}
