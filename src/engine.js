const SCHEMA_VERSION = '2.0';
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
}

// --- Tier-1 low-data screening (surrogate model) ---

function requireFactor(factorSet, key) {
  if (!Object.hasOwn(factorSet.factors, key)) {
    throw new Error(`Unknown emission factor: "${key}"`);
  }
  const factor = factorSet.factors[key];
  if (!Number.isFinite(factor.kgCO2ePerUnit) || factor.kgCO2ePerUnit < 0) {
    throw new Error(`Invalid kgCO2ePerUnit on factor "${key}"`);
  }
  return factor;
}

function lookupOwn(map, key, label) {
  if (map !== null && typeof map === 'object' && Object.hasOwn(map, key)) {
    return map[key];
  }
  throw new Error(`Invalid ${label}: "${key}"`);
}

export function screenTier1(input, factorSet, tier1) {
  if (!factorSet || typeof factorSet.factors !== 'object' || factorSet.factors === null) {
    throw new Error('factorSet.factors must be an object');
  }
  if (!tier1 || typeof tier1 !== 'object') {
    throw new Error('tier1 defaults must be an object');
  }
  for (const section of ['regions', 'hostRegions', 'budgetTiers', 'interactionLevels', 'constants']) {
    if (tier1[section] === null || typeof tier1[section] !== 'object') {
      throw new Error(`tier1.${section} must be an object`);
    }
  }

  const flightFactor = requireFactor(factorSet, 'flight_economy_pkm');
  const hotelFactor = requireFactor(factorSet, 'hotel_night');
  const cateringFactor = requireFactor(factorSet, 'catering_meal_standard');

  const headcount = input?.headcount;
  if (!Number.isInteger(headcount) || headcount <= 0) {
    throw new Error('headcount must be a positive integer');
  }
  const durationDays = input?.durationDays;
  if (!Number.isInteger(durationDays) || durationDays <= 0) {
    throw new Error('durationDays must be a positive integer');
  }

  const host = lookupOwn(tier1.hostRegions, input?.hostRegion, 'hostRegion');
  if (!Number.isFinite(host.gridKgCO2ePerKwh) || host.gridKgCO2ePerKwh < 0) {
    throw new Error(`Invalid gridKgCO2ePerKwh on host region "${input.hostRegion}"`);
  }
  const budget = lookupOwn(tier1.budgetTiers, input?.budgetTier, 'budgetTier');
  if (
    !Number.isFinite(budget.cateringMultiplier) || budget.cateringMultiplier < 0 ||
    !Number.isFinite(budget.hotelMultiplier) || budget.hotelMultiplier < 0
  ) {
    throw new Error(`Invalid multiplier on budget tier "${input.budgetTier}"`);
  }
  const interaction = lookupOwn(tier1.interactionLevels, input?.interactionLevel, 'interactionLevel');
  const virtualShare = interaction.virtualShare;
  if (!Number.isFinite(virtualShare) || virtualShare < 0 || virtualShare > 1) {
    throw new Error(`Invalid virtualShare on interaction level "${input.interactionLevel}"`);
  }

  const C = tier1.constants;
  const requiredConstants = [
    'railKgCO2ePerPkm',
    'radiativeForcingMultiplier',
    'multiPurposeTripAttribution',
    'venueKwhPerAttendeeDay',
    'mealsPerAttendeeDay',
    'materialsKgCO2ePerAttendee',
    'digitalKgCO2ePerAttendeeDay',
    'presentationRate',
  ];
  for (const key of requiredConstants) {
    if (!Number.isFinite(C[key]) || C[key] < 0) {
      throw new Error(`Invalid tier1 constant "${key}"`);
    }
  }

  const shares = input?.originShares;
  if (shares === null || typeof shares !== 'object') {
    throw new Error('originShares must be an object');
  }

  const regionTotals = Object.create(null);
  let shareSum = 0;
  for (const regionKey of Object.keys(tier1.regions)) {
    const region = tier1.regions[regionKey];
    if (!Number.isFinite(region.avgRoundTripKm) || region.avgRoundTripKm < 0) {
      throw new Error(`Invalid avgRoundTripKm on region "${regionKey}"`);
    }
    if (!Number.isFinite(region.flightShare) || region.flightShare < 0 || region.flightShare > 1) {
      throw new Error(`Invalid flightShare on region "${regionKey}"`);
    }
    const share = shares[regionKey];
    if (!Number.isFinite(share) || share < 0) {
      throw new Error(`Invalid origin share for "${regionKey}": ${share}`);
    }
    regionTotals[regionKey] = share;
    shareSum += share;
  }
  if (shareSum <= 0) {
    throw new Error('originShares must have a positive sum');
  }

  const inPerson = headcount * (1 - virtualShare);
  const virtual = headcount * virtualShare;
  const nights = Math.max(1, durationDays - 1);
  const RF = C.radiativeForcingMultiplier;
  const alpha = C.multiPurposeTripAttribution;

  const byCategory = Object.create(null);
  let scope2 = 0;
  let scope3 = 0;

  let transport = 0;
  for (const regionKey of Object.keys(tier1.regions)) {
    const region = tier1.regions[regionKey];
    const share = regionTotals[regionKey] / shareSum;
    const delegates = headcount * share;
    const distance = region.avgRoundTripKm;
    const flight = delegates * distance * region.flightShare * flightFactor.kgCO2ePerUnit * RF;
    const ground = delegates * distance * (1 - region.flightShare) * C.railKgCO2ePerPkm;
    transport += (flight + ground) * alpha;
  }
  byCategory.transport = transport;
  scope3 += transport;

  const accommodation = inPerson * nights * hotelFactor.kgCO2ePerUnit * budget.hotelMultiplier;
  byCategory.accommodation = accommodation;
  scope3 += accommodation;

  const venue = inPerson * durationDays * C.venueKwhPerAttendeeDay * host.gridKgCO2ePerKwh;
  byCategory.venue = venue;
  scope2 += venue;

  const catering =
    inPerson * durationDays * C.mealsPerAttendeeDay * cateringFactor.kgCO2ePerUnit * budget.cateringMultiplier;
  byCategory.catering = catering;
  scope3 += catering;

  const materials = inPerson * C.materialsKgCO2ePerAttendee;
  byCategory.materials = materials;
  scope3 += materials;

  const digital = virtual * durationDays * C.digitalKgCO2ePerAttendeeDay;
  byCategory.digital = digital;
  scope2 += digital;

  const organiser = venue + catering + materials + digital;
  const delegate = transport + accommodation;
  const totalKgCO2e = organiser + delegate;
  const participantDays = headcount * durationDays;
  const presentations = Math.max(1, Math.round(headcount * C.presentationRate));

  return {
    schemaVersion: SCHEMA_VERSION,
    calculatedAt: new Date().toISOString(),
    factorSetVersion:
      typeof factorSet.factorSetVersion === 'string' ? factorSet.factorSetVersion : 'UNKNOWN',
    tier1Version: typeof tier1.schemaVersion === 'string' ? tier1.schemaVersion : 'UNKNOWN',
    mode: 'tier1',
    results: {
      totalKgCO2e: round(totalKgCO2e),
      totalTonnesCO2e: round(totalKgCO2e / 1000),
      kgCO2ePerParticipantDay: round(totalKgCO2e / participantDays),
      kgCO2ePerPresentation: round(totalKgCO2e / presentations),
      byScope: {
        1: round(0),
        2: round(scope2),
        3: round(scope3),
      },
      byCategory: Object.fromEntries(
        Object.entries(byCategory).map(([k, v]) => [k, round(v)])
      ),
      attribution: {
        organiser: round(organiser),
        delegate: round(delegate),
      },
      equity: {
        virtualShare: round(virtualShare),
        intercontinentalShare: round((regionTotals.intercontinental ?? 0) / shareSum),
        inPersonDelegates: Math.round(inPerson),
        virtualDelegates: Math.round(virtual),
      },
    },
  };
}
const SCHEMA_VERSION = '2.0';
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
}
