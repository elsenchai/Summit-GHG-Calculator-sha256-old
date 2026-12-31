import { calculateSummitGHG, screenTier1 } from './engine.js';

let factorSet = null;
let tier1 = null;
let lastReport = null;
let lastTier1Report = null;

const el = {
  badge: document.getElementById('factor-badge'),
  error: document.getElementById('error-banner'),
  // Tier 2 (detailed)
  inputCard: document.getElementById('input-card'),
  form: document.getElementById('summit-form'),
  name: document.getElementById('summit-name'),
  year: document.getElementById('summit-year'),
  attendees: document.getElementById('summit-attendees'),
  list: document.getElementById('activities-list'),
  addRowBtn: document.getElementById('add-row-btn'),
  submitBtn: document.getElementById('calculate-btn'),
  rowTemplate: document.getElementById('activity-row-template'),
  reportSection: document.getElementById('report-section'),
  reportTitle: document.getElementById('report-title'),
  reportMeta: document.getElementById('report-meta'),
  statTonnes: document.getElementById('stat-tonnes'),
  statIntensity: document.getElementById('stat-intensity'),
  statScopes: document.getElementById('stat-scopes'),
  breakdownBody: document.getElementById('breakdown-body'),
  exportJsonBtn: document.getElementById('export-json-btn'),
  exportCsvBtn: document.getElementById('export-csv-btn'),
  printBtn: document.getElementById('print-btn'),
  // Tabs
  tabTier1: document.getElementById('tab-tier1'),
  tabTier2: document.getElementById('tab-tier2'),
  // Tier 1 (quick screening)
  tier1Card: document.getElementById('tier1-card'),
  tier1Form: document.getElementById('tier1-form'),
  tier1Report: document.getElementById('tier1-report'),
  t1Headcount: document.getElementById('t1-headcount'),
  t1Duration: document.getElementById('t1-duration'),
  t1Host: document.getElementById('t1-host'),
  t1Budget: document.getElementById('t1-budget'),
  t1Interaction: document.getElementById('t1-interaction'),
  t1OriginLocal: document.getElementById('t1-origin-local'),
  t1OriginRegional: document.getElementById('t1-origin-regional'),
  t1OriginIntercontinental: document.getElementById('t1-origin-intercontinental'),
  t1RunBtn: document.getElementById('t1-run-btn'),
  t1ReportMeta: document.getElementById('t1-report-meta'),
  t1StatTonnes: document.getElementById('t1-stat-tonnes'),
  t1StatIntensity: document.getElementById('t1-stat-intensity'),
  t1StatPresentation: document.getElementById('t1-stat-presentation'),
  t1StatScopes: document.getElementById('t1-stat-scopes'),
  t1AttributionOrg: document.getElementById('t1-attribution-org'),
  t1AttributionDel: document.getElementById('t1-attribution-del'),
  t1ScopeChart: document.getElementById('t1-scope-chart'),
  t1CategoryChart: document.getElementById('t1-category-chart'),
  t1Equity: document.getElementById('t1-equity'),
};

function showError(message) {
  el.error.textContent = message;
  el.error.hidden = false;
}

function clearError() {
  el.error.textContent = '';
  el.error.hidden = true;
}

function setMode(mode) {
  const isTier1 = mode === 'tier1';
  el.tabTier1.classList.toggle('active', isTier1);
  el.tabTier2.classList.toggle('active', !isTier1);
  el.tier1Card.hidden = !isTier1;
  el.tier1Report.hidden = !isTier1 || !lastTier1Report;
  el.inputCard.hidden = isTier1;
  el.reportSection.hidden = isTier1 || !lastReport;
}

// --- Tier 2 (detailed activity calculator) ---

function syncUnitLabel(row) {
  const key = row.querySelector('.factor-select').value;
  const unit = Object.hasOwn(factorSet.factors, key) ? factorSet.factors[key].unit : '';
  row.querySelector('.unit-label').textContent = unit;
}

function addActivityRow() {
  const fragment = el.rowTemplate.content.cloneNode(true);
  const row = fragment.querySelector('.activity-row');
  const select = row.querySelector('.factor-select');

  for (const [key, factor] of Object.entries(factorSet.factors)) {
    const option = document.createElement('option');
    option.value = key;
    option.textContent = `${factor.label} (Scope ${factor.scope})`;
    select.appendChild(option);
  }

  syncUnitLabel(row);
  el.list.appendChild(fragment);
}

function renderReport(report) {
  const { meta, results } = report;

  el.reportTitle.textContent = `${meta.name} (${meta.year})`;
  el.reportMeta.textContent =
    `Attendees: ${meta.attendees} | Factor Set: ${report.factorSetVersion} | Calculated: ${report.calculatedAt.slice(0, 10)}`;

  el.statTonnes.textContent = `${results.totalTonnesCO2e} tCO2e`;
  el.statIntensity.textContent = `${results.kgCO2ePerAttendee} kg / attendee`;
  el.statScopes.textContent =
    `${results.byScope[1]} / ${results.byScope[2]} / ${results.byScope[3]}`;

  const fragment = document.createDocumentFragment();
  for (const item of results.breakdown) {
    const tr = document.createElement('tr');
    const cells = [
      { text: item.label },
      { text: item.category },
      { text: `Scope ${item.scope}` },
      { text: `${item.quantity} ${item.unit}`, num: true },
      { text: item.kgCO2e.toFixed(2), num: true },
    ];
    for (const c of cells) {
      const td = document.createElement('td');
      td.textContent = c.text;
      if (c.num) td.className = 'num';
      tr.appendChild(td);
    }
    fragment.appendChild(tr);
  }

  el.breakdownBody.replaceChildren(fragment);
  el.reportSection.hidden = false;
}

function downloadFile(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvCell(value) {
  let str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) str = `'${str}`;
  return `"${str.replaceAll('"', '""')}"`;
}

function reportToCsv(report) {
  const header = ['Activity', 'Category', 'Scope', 'Quantity', 'Unit', 'kgCO2e'];
  const rows = report.results.breakdown.map((item) => [
    item.label,
    item.category,
    item.scope,
    item.quantity,
    item.unit,
    item.kgCO2e,
  ]);
  return [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\n');
}

function safeFilename(base, ext) {
  const slug = base.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${slug || 'summit-ghg'}.${ext}`;
}

function handleCalculate(event) {
  event.preventDefault();
  clearError();

  const activities = [];
  for (const row of el.list.querySelectorAll('.activity-row')) {
    const factorKey = row.querySelector('.factor-select').value;
    const rawQty = row.querySelector('.quantity-input').value.trim();
    const quantity = rawQty === '' ? Number.NaN : Number(rawQty);
    activities.push({ factorKey, quantity });
  }

  const summit = {
    meta: {
      name: el.name.value.trim(),
      year: Number(el.year.value),
      attendees: Number(el.attendees.value),
    },
    activities,
  };

  try {
    lastReport = calculateSummitGHG(summit, factorSet);
    renderReport(lastReport);
  } catch (err) {
    lastReport = null;
    el.reportSection.hidden = true;
    showError(err.message);
  }
}

// --- Tier 1 (quick screening) ---

function numberValue(inputEl) {
  const raw = inputEl.value.trim();
  return raw === '' ? Number.NaN : Number(raw);
}

function populateSelect(selectEl, map) {
  for (const [key, entry] of Object.entries(map)) {
    const option = document.createElement('option');
    option.value = key;
    option.textContent = entry.label;
    selectEl.appendChild(option);
  }
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function renderBarChart(container, entries) {
  const max = Math.max(1, ...entries.map((e) => e.value));
  const rowH = 26;
  const labelW = 150;
  const barLeft = labelW + 8;
  const barMax = 300;
  const valueW = 84;
  const width = barLeft + barMax + valueW + 12;
  const height = entries.length * rowH + 6;

  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', '100%');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Bar chart');

  entries.forEach((e, i) => {
    const y = i * rowH + 4;

    const label = document.createElementNS(SVG_NS, 'text');
    label.setAttribute('x', '0');
    label.setAttribute('y', String(y + 14));
    label.setAttribute('font-size', '12');
    label.setAttribute('fill', '#475569');
    label.textContent = e.label;
    svg.appendChild(label);

    const barLen = Math.max(1, Math.round((e.value / max) * barMax));
    const rect = document.createElementNS(SVG_NS, 'rect');
    rect.setAttribute('x', String(barLeft));
    rect.setAttribute('y', String(y));
    rect.setAttribute('width', String(barLen));
    rect.setAttribute('height', '18');
    rect.setAttribute('rx', '3');
    rect.setAttribute('fill', e.color || '#0f766e');
    svg.appendChild(rect);

    const value = document.createElementNS(SVG_NS, 'text');
    value.setAttribute('x', String(barLeft + barLen + 6));
    value.setAttribute('y', String(y + 14));
    value.setAttribute('font-size', '12');
    value.setAttribute('fill', '#0f172a');
    value.textContent = Math.round(e.value).toLocaleString('en-US');
    svg.appendChild(value);
  });

  container.replaceChildren(svg);
}

function renderTier1Report(report) {
  const r = report.results;

  el.t1ReportMeta.textContent =
    `Tier 1 surrogate estimate | Factor set: ${report.factorSetVersion} | Calculated: ${report.calculatedAt.slice(0, 10)}`;
  el.t1StatTonnes.textContent = `${r.totalTonnesCO2e} tCO2e`;
  el.t1StatIntensity.textContent = `${r.kgCO2ePerParticipantDay} kg / participant-day`;
  el.t1StatPresentation.textContent = `${r.kgCO2ePerPresentation} kg`;
  el.t1StatScopes.textContent = `${r.byScope[1]} / ${r.byScope[2]} / ${r.byScope[3]}`;
  el.t1AttributionOrg.textContent = `${r.attribution.organiser} kg`;
  el.t1AttributionDel.textContent = `${r.attribution.delegate} kg`;

  renderBarChart(el.t1ScopeChart, [
    { label: 'Scope 1', value: r.byScope[1], color: '#dc2626' },
    { label: 'Scope 2', value: r.byScope[2], color: '#0f766e' },
    { label: 'Scope 3', value: r.byScope[3], color: '#2563eb' },
  ]);
  renderBarChart(el.t1CategoryChart, [
    { label: 'Transport', value: r.byCategory.transport, color: '#0f766e' },
    { label: 'Accommodation', value: r.byCategory.accommodation, color: '#0f766e' },
    { label: 'Venue energy', value: r.byCategory.venue, color: '#0f766e' },
    { label: 'Catering', value: r.byCategory.catering, color: '#0f766e' },
    { label: 'Materials & waste', value: r.byCategory.materials, color: '#0f766e' },
    { label: 'Digital ICT', value: r.byCategory.digital, color: '#0f766e' },
  ]);

  const eq = r.equity;
  el.t1Equity.textContent =
    `Accessibility: ${eq.inPersonDelegates} in-person / ${eq.virtualDelegates} virtual delegates ` +
    `(virtual ${(eq.virtualShare * 100).toFixed(0)}%, intercontinental ${(eq.intercontinentalShare * 100).toFixed(0)}%). ` +
    (eq.intercontinentalShare > 0.4 && eq.virtualShare < 0.5
      ? 'High intercontinental share with low virtual uptake concentrates travel burden on distant delegates — consider the distance-threshold hybrid lever or travel grants.'
      : 'Travel burden is relatively balanced across origin regions.');

  el.tier1Report.hidden = false;
}

function handleTier1Submit(event) {
  event.preventDefault();
  clearError();

  const input = {
    headcount: numberValue(el.t1Headcount),
    durationDays: numberValue(el.t1Duration),
    hostRegion: el.t1Host.value,
    budgetTier: el.t1Budget.value,
    interactionLevel: el.t1Interaction.value,
    originShares: {
      local: numberValue(el.t1OriginLocal),
      regional: numberValue(el.t1OriginRegional),
      intercontinental: numberValue(el.t1OriginIntercontinental),
    },
  };

  try {
    lastTier1Report = screenTier1(input, factorSet, tier1);
    renderTier1Report(lastTier1Report);
    setMode('tier1');
  } catch (err) {
    lastTier1Report = null;
    el.tier1Report.hidden = true;
    showError(err.message);
  }
}

async function init() {
  try {
    const [factorsRes, tier1Res] = await Promise.all([
      fetch('./data/factors.json'),
      fetch('./data/tier1.json'),
    ]);
    if (!factorsRes.ok) throw new Error(`HTTP ${factorsRes.status} loading factors.json`);
    if (!tier1Res.ok) throw new Error(`HTTP ${tier1Res.status} loading tier1.json`);
    factorSet = await factorsRes.json();
    tier1 = await tier1Res.json();
    el.badge.textContent = `Dataset: ${factorSet.factorSetVersion} (${factorSet.region})`;
  } catch (err) {
    el.badge.textContent = 'Dataset failed to load';
    el.addRowBtn.disabled = true;
    el.submitBtn.disabled = true;
    el.t1RunBtn.disabled = true;
    showError(`Could not load data: ${err.message}`);
    return;
  }

  populateSelect(el.t1Host, tier1.hostRegions);
  populateSelect(el.t1Budget, tier1.budgetTiers);
  populateSelect(el.t1Interaction, tier1.interactionLevels);

  el.tabTier1.addEventListener('click', () => setMode('tier1'));
  el.tabTier2.addEventListener('click', () => setMode('tier2'));
  el.tier1Form.addEventListener('submit', handleTier1Submit);

  el.list.addEventListener('click', (e) => {
    if (e.target instanceof Element && e.target.matches('.remove-row-btn')) {
      e.target.closest('.activity-row')?.remove();
    }
  });

  el.list.addEventListener('change', (e) => {
    if (e.target instanceof Element && e.target.matches('.factor-select')) {
      syncUnitLabel(e.target.closest('.activity-row'));
    }
  });

  el.addRowBtn.addEventListener('click', addActivityRow);
  el.form.addEventListener('submit', handleCalculate);

  el.exportJsonBtn.addEventListener('click', () => {
    if (!lastReport) return;
    downloadFile(
      JSON.stringify(lastReport, null, 2),
      safeFilename(`${lastReport.meta.name}-${lastReport.meta.year}`, 'json'),
      'application/json'
    );
  });

  el.exportCsvBtn.addEventListener('click', () => {
    if (!lastReport) return;
    downloadFile(
      reportToCsv(lastReport),
      safeFilename(`${lastReport.meta.name}-${lastReport.meta.year}`, 'csv'),
      'text/csv;charset=utf-8'
    );
  });

  el.printBtn.addEventListener('click', () => window.print());

  addActivityRow();
  setMode('tier1');
}

init();
import { calculateSummitGHG } from './engine.js';

let factorSet = null;
let lastReport = null;

const el = {
  badge: document.getElementById('factor-badge'),
  error: document.getElementById('error-banner'),
  form: document.getElementById('summit-form'),
  name: document.getElementById('summit-name'),
  year: document.getElementById('summit-year'),
  attendees: document.getElementById('summit-attendees'),
  list: document.getElementById('activities-list'),
  addRowBtn: document.getElementById('add-row-btn'),
  submitBtn: document.getElementById('calculate-btn'),
  rowTemplate: document.getElementById('activity-row-template'),
  reportSection: document.getElementById('report-section'),
  reportTitle: document.getElementById('report-title'),
  reportMeta: document.getElementById('report-meta'),
  statTonnes: document.getElementById('stat-tonnes'),
  statIntensity: document.getElementById('stat-intensity'),
  statScopes: document.getElementById('stat-scopes'),
  breakdownBody: document.getElementById('breakdown-body'),
  exportJsonBtn: document.getElementById('export-json-btn'),
  exportCsvBtn: document.getElementById('export-csv-btn'),
  printBtn: document.getElementById('print-btn'),
};

function showError(message) {
  el.error.textContent = message;
  el.error.hidden = false;
}

function clearError() {
  el.error.textContent = '';
  el.error.hidden = true;
}

function syncUnitLabel(row) {
  const key = row.querySelector('.factor-select').value;
  const unit = Object.hasOwn(factorSet.factors, key) ? factorSet.factors[key].unit : '';
  row.querySelector('.unit-label').textContent = unit;
}

function addActivityRow() {
  const fragment = el.rowTemplate.content.cloneNode(true);
  const row = fragment.querySelector('.activity-row');
  const select = row.querySelector('.factor-select');

  for (const [key, factor] of Object.entries(factorSet.factors)) {
    const option = document.createElement('option');
    option.value = key;
    option.textContent = `${factor.label} (Scope ${factor.scope})`;
    select.appendChild(option);
  }

  syncUnitLabel(row);
  el.list.appendChild(fragment);
}

function renderReport(report) {
  const { meta, results } = report;

  el.reportTitle.textContent = `${meta.name} (${meta.year})`;
  el.reportMeta.textContent =
    `Attendees: ${meta.attendees} | Factor Set: ${report.factorSetVersion} | Calculated: ${report.calculatedAt.slice(0, 10)}`;

  el.statTonnes.textContent = `${results.totalTonnesCO2e} tCO2e`;
  el.statIntensity.textContent = `${results.kgCO2ePerAttendee} kg / attendee`;
  el.statScopes.textContent =
    `${results.byScope[1]} / ${results.byScope[2]} / ${results.byScope[3]}`;

  const fragment = document.createDocumentFragment();
  for (const item of results.breakdown) {
    const tr = document.createElement('tr');
    const cells = [
      { text: item.label },
      { text: item.category },
      { text: `Scope ${item.scope}` },
      { text: `${item.quantity} ${item.unit}`, num: true },
      { text: item.kgCO2e.toFixed(2), num: true },
    ];
    for (const c of cells) {
      const td = document.createElement('td');
      td.textContent = c.text;
      if (c.num) td.className = 'num';
      tr.appendChild(td);
    }
    fragment.appendChild(tr);
  }

  el.breakdownBody.replaceChildren(fragment);
  el.reportSection.hidden = false;
}

function downloadFile(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvCell(value) {
  let str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) str = `'${str}`;
  return `"${str.replaceAll('"', '""')}"`;
}

function reportToCsv(report) {
  const header = ['Activity', 'Category', 'Scope', 'Quantity', 'Unit', 'kgCO2e'];
  const rows = report.results.breakdown.map((item) => [
    item.label,
    item.category,
    item.scope,
    item.quantity,
    item.unit,
    item.kgCO2e,
  ]);
  return [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\n');
}

function safeFilename(base, ext) {
  const slug = base.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${slug || 'summit-ghg'}.${ext}`;
}

function handleCalculate(event) {
  event.preventDefault();
  clearError();

  const activities = [];
  for (const row of el.list.querySelectorAll('.activity-row')) {
    const factorKey = row.querySelector('.factor-select').value;
    const rawQty = row.querySelector('.quantity-input').value.trim();
    const quantity = rawQty === '' ? Number.NaN : Number(rawQty);
    activities.push({ factorKey, quantity });
  }

  const summit = {
    meta: {
      name: el.name.value.trim(),
      year: Number(el.year.value),
      attendees: Number(el.attendees.value),
    },
    activities,
  };

  try {
    lastReport = calculateSummitGHG(summit, factorSet);
    renderReport(lastReport);
  } catch (err) {
    lastReport = null;
    el.reportSection.hidden = true;
    showError(err.message);
  }
}

async function init() {
  try {
    const res = await fetch('./data/factors.json');
    if (!res.ok) throw new Error(`HTTP ${res.status} loading factors.json`);
    factorSet = await res.json();
    el.badge.textContent = `Dataset: ${factorSet.factorSetVersion} (${factorSet.region})`;
  } catch (err) {
    el.badge.textContent = 'Dataset failed to load';
    el.addRowBtn.disabled = true;
    el.submitBtn.disabled = true;
    showError(`Could not load emission factors: ${err.message}`);
    return;
  }

  el.list.addEventListener('click', (e) => {
    if (e.target instanceof Element && e.target.matches('.remove-row-btn')) {
      e.target.closest('.activity-row')?.remove();
    }
  });

  el.list.addEventListener('change', (e) => {
    if (e.target instanceof Element && e.target.matches('.factor-select')) {
      syncUnitLabel(e.target.closest('.activity-row'));
    }
  });

  el.addRowBtn.addEventListener('click', addActivityRow);
  el.form.addEventListener('submit', handleCalculate);

  el.exportJsonBtn.addEventListener('click', () => {
    if (!lastReport) return;
    downloadFile(
      JSON.stringify(lastReport, null, 2),
      safeFilename(`${lastReport.meta.name}-${lastReport.meta.year}`, 'json'),
      'application/json'
    );
  });

  el.exportCsvBtn.addEventListener('click', () => {
    if (!lastReport) return;
    downloadFile(
      reportToCsv(lastReport),
      safeFilename(`${lastReport.meta.name}-${lastReport.meta.year}`, 'csv'),
      'text/csv;charset=utf-8'
    );
  });

  el.printBtn.addEventListener('click', () => window.print());

  addActivityRow();
}

init();
