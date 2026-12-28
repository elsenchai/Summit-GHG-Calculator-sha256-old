import { calculateSummitGHG } from './engine.js';

// Bounded state: only the active factor table and the latest report snapshot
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
  const unit = factorSet?.factors?.[key]?.unit ?? '';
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

  // Build rows in a detached fragment for a single clean DOM update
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
  link.click();

  // Release Blob memory after browser initiates download
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvCell(value) {
  let str = String(value);
  // Prevent spreadsheet formula injection on untrusted text fields
  if (/^[=+\-@]/.test(str)) str = `'${str}`;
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
    showError(`Could not load emission factors: ${err.message}`);
    return;
  }

  // Event delegation: 2 listeners on the parent instead of per-row listeners
  el.list.addEventListener('click', (e) => {
    if (e.target.matches('.remove-row-btn')) {
      e.target.closest('.activity-row')?.remove();
    }
  });

  el.list.addEventListener('change', (e) => {
    if (e.target.matches('.factor-select')) {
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
