import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Always locate files relative to build.mjs, even if run from another folder
const ROOT = dirname(fileURLToPath(import.meta.url));
const OUT_FILE = join(ROOT, 'dist', 'calculator.html');

// Read a text file and strip Windows Notepad's invisible BOM marker if present
function readUtf8(relPath) {
  return readFileSync(join(ROOT, relPath), 'utf8').replace(/^\uFEFF/, '');
}

// Check that data/factors.json won't break the calculator before packing it
function validateFactorSet(data) {
  if (!data || typeof data.factorSetVersion !== 'string') {
    throw new Error('data/factors.json is missing a valid "factorSetVersion" string.');
  }
  if (!data.factors || typeof data.factors !== 'object' || Array.isArray(data.factors)) {
    throw new Error('data/factors.json must have a "factors" object.');
  }

  for (const [key, factor] of Object.entries(data.factors)) {
    if (['__proto__', 'constructor', 'prototype'].includes(key)) {
      throw new Error(`Unsafe factor key name in data/factors.json: "${key}"`);
    }
    if (!factor || typeof factor !== 'object') {
      throw new Error(`Factor "${key}" must be an object.`);
    }
    for (const field of ['label', 'category', 'unit', 'source']) {
      if (typeof factor[field] !== 'string') {
        throw new Error(`Factor "${key}" is missing text field "${field}".`);
      }
    }
    if (![1, 2, 3].includes(factor.scope)) {
      throw new Error(`Factor "${key}" scope must be 1, 2, or 3.`);
    }
    if (!Number.isFinite(factor.kgCO2ePerUnit) || factor.kgCO2ePerUnit < 0) {
      throw new Error(`Factor "${key}" has an invalid kgCO2ePerUnit value.`);
    }
  }
}

// Check that data/tier1.json won't break the Tier-1 screening before packing it
function validateTier1(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('data/tier1.json must be an object.');
  }
  if (typeof data.schemaVersion !== 'string') {
    throw new Error('data/tier1.json is missing a valid "schemaVersion" string.');
  }
  for (const section of ['regions', 'hostRegions', 'budgetTiers', 'interactionLevels', 'constants']) {
    if (!data[section] || typeof data[section] !== 'object' || Array.isArray(data[section])) {
      throw new Error(`data/tier1.json must have a "${section}" object.`);
    }
  }
  for (const [key, region] of Object.entries(data.regions)) {
    if (!region || typeof region !== 'object') throw new Error(`Region "${key}" must be an object.`);
    if (typeof region.label !== 'string') throw new Error(`Region "${key}" is missing "label".`);
    if (!Number.isFinite(region.avgRoundTripKm) || region.avgRoundTripKm < 0) {
      throw new Error(`Region "${key}" has an invalid avgRoundTripKm.`);
    }
    if (!Number.isFinite(region.flightShare) || region.flightShare < 0 || region.flightShare > 1) {
      throw new Error(`Region "${key}" has an invalid flightShare.`);
    }
  }
  for (const [key, host] of Object.entries(data.hostRegions)) {
    if (!host || typeof host !== 'object') throw new Error(`Host region "${key}" must be an object.`);
    if (typeof host.label !== 'string') throw new Error(`Host region "${key}" is missing "label".`);
    if (!Number.isFinite(host.gridKgCO2ePerKwh) || host.gridKgCO2ePerKwh < 0) {
      throw new Error(`Host region "${key}" has an invalid gridKgCO2ePerKwh.`);
    }
  }
  for (const [key, tier] of Object.entries(data.budgetTiers)) {
    if (!tier || typeof tier !== 'object') throw new Error(`Budget tier "${key}" must be an object.`);
    if (typeof tier.label !== 'string') throw new Error(`Budget tier "${key}" is missing "label".`);
    for (const field of ['cateringMultiplier', 'hotelMultiplier']) {
      if (!Number.isFinite(tier[field]) || tier[field] < 0) {
        throw new Error(`Budget tier "${key}" has an invalid ${field}.`);
      }
    }
  }
  for (const [key, level] of Object.entries(data.interactionLevels)) {
    if (!level || typeof level !== 'object') throw new Error(`Interaction level "${key}" must be an object.`);
    if (typeof level.label !== 'string') throw new Error(`Interaction level "${key}" is missing "label".`);
    if (!Number.isFinite(level.virtualShare) || level.virtualShare < 0 || level.virtualShare > 1) {
      throw new Error(`Interaction level "${key}" has an invalid virtualShare.`);
    }
  }
  for (const key of Object.keys(data.constants)) {
    if (!Number.isFinite(data.constants[key]) || data.constants[key] < 0) {
      throw new Error(`Constant "${key}" has an invalid value.`);
    }
  }
}

// Prevent text like "</script>" or "<!--" inside code from breaking the HTML tag
function escapeInlineJs(code) {
  return code
    .replace(/<\/(script)/gi, '<\\/$1')
    .replace(/<!--/g, '<\\!--');
}

function build() {
  const html = readUtf8('index.html');
  const rawFactors = readUtf8('data/factors.json');
  const rawTier1 = readUtf8('data/tier1.json');
  const engineCode = readUtf8('src/engine.js');
  const appCode = readUtf8('src/app.js');

  // 1. Validate JSON data (stops broken builds early)
  let factorSet;
  try {
    factorSet = JSON.parse(rawFactors);
  } catch (err) {
    throw new Error(`data/factors.json is not valid JSON: ${err.message}`);
  }
  validateFactorSet(factorSet);

  let tier1Data;
  try {
    tier1Data = JSON.parse(rawTier1);
  } catch (err) {
    throw new Error(`data/tier1.json is not valid JSON: ${err.message}`);
  }
  validateTier1(tier1Data);

  // Escape "<" so embedded JSON can never prematurely close the <script> tag
  // JSON.parse() automatically turns "\u003c" right back into "<" when the app runs
  const safeFactorsJson = JSON.stringify(factorSet)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
  const safeTier1Json = JSON.stringify(tier1Data)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');

  // 2. Strip "export" from engine.js so it works inside a plain <script> tag
  const cleanEngine = engineCode.replace(
    /^export\s+(?=(?:async\s+)?function\b|const\b|let\b|var\b|class\b)/gm,
    ''
  );
  if (/^\s*(?:import|export)\b/m.test(cleanEngine)) {
    throw new Error('src/engine.js has an unsupported import/export line.');
  }

  // 3. Strip the single "./engine.js" import line from app.js
  const importPattern = /^import\s*\{[^}]*\}\s*from\s*['"]\.\/engine\.js['"];?[ \t]*\r?$/gm;
  const matchedImports = appCode.match(importPattern) ?? [];
  if (matchedImports.length !== 1) {
    throw new Error(
      `Expected exactly 1 import from "./engine.js" in src/app.js, found ${matchedImports.length}.`
    );
  }
  const cleanApp = appCode.replace(importPattern, '');
  if (/^\s*(?:import|export)\b/m.test(cleanApp)) {
    throw new Error('src/app.js has an extra unsupported import/export line.');
  }
  if (!cleanApp.includes('data/factors.json')) {
    throw new Error('src/app.js no longer references "data/factors.json" — update build.mjs to match.');
  }
  if (!cleanApp.includes('data/tier1.json')) {
    throw new Error('src/app.js no longer references "data/tier1.json" — update build.mjs to match.');
  }

  // 4. Glue engine.js + app.js together with a tiny offline substitute for fetch()
  //    Using "() => { ... }" keeps variables neatly contained and out of global scope.
  const bundledJs = [
    '(() => {',
    "  'use strict';",
    '  const fetch = async (input, init) => {',
    "    const target = typeof input === 'string' ? input : (input?.url ?? input?.href ?? '');",
    "    const embedded = {",
    "      './data/factors.json': 'embedded-factors',",
    "      'data/factors.json': 'embedded-factors',",
    "      './data/tier1.json': 'embedded-tier1',",
    "      'data/tier1.json': 'embedded-tier1',",
    '    };',
    '    if (Object.hasOwn(embedded, target)) {',
    "      const raw = document.getElementById(embedded[target]).textContent;",
    '      return {',
    '        ok: true,',
    '        status: 200,',
    "        statusText: 'OK',",
    '        text: async () => raw,',
    '        json: async () => JSON.parse(raw),',
    '      };',
    '    }',
    "    if (typeof globalThis.fetch !== 'function') {",
    "      throw new Error('Network fetch is not available in this browser.');",
    '    }',
    '    return globalThis.fetch.call(globalThis, input, init);',
    '  };',
    '',
    '  // --- src/engine.js ---',
    cleanEngine,
    '',
    '  // --- src/app.js ---',
    cleanApp,
    '})();',
  ].join('\n');

  // 5. Syntax-check the packed JS WITHOUT running it — refuses to emit a broken file
  try {
    new Function(bundledJs);
  } catch (err) {
    throw new Error(`Bundled JavaScript has a syntax error: ${err.message}`);
  }

  // 6. Find the module <script> tag in index.html (attribute order doesn't matter)
  const moduleTagPattern =
    /<script\b(?=[^>]*\btype=["']module["'])(?=[^>]*\bsrc=["']\.\/src\/app\.js["'])[^>]*><\/script>/gi;
  const matchedTags = html.match(moduleTagPattern) ?? [];
  if (matchedTags.length !== 1) {
    throw new Error(
      `Expected exactly 1 <script type="module" src="./src/app.js"> tag in index.html, found ${matchedTags.length}.`
    );
  }

  const inlineBlock = [
    `<script id="embedded-factors" type="application/json">${safeFactorsJson}</script>`,
    `<script id="embedded-tier1" type="application/json">${safeTier1Json}</script>`,
    '<script>',
    escapeInlineJs(bundledJs),
    '</script>',
  ].join('\n');

  // Callback function "() => inlineBlock" prevents special "$" signs in code/notes from breaking
  let output = html.replace(moduleTagPattern, () => inlineBlock);

  // Stamp a warning comment right AFTER <!DOCTYPE html> (putting it before breaks layout mode)
  if (/<!DOCTYPE\s+html>/i.test(output)) {
    output = output.replace(
      /<!DOCTYPE\s+html>/i,
      (match) =>
        `${match}\n<!-- AUTO-GENERATED by build.mjs — edit source files, then re-run: npm run build -->`
    );
  }

  // Only create/overwrite dist/calculator.html AFTER every check above succeeded
  mkdirSync(dirname(OUT_FILE), { recursive: true });
  writeFileSync(OUT_FILE, output, 'utf8');

  const sizeKb = (Buffer.byteLength(output, 'utf8') / 1024).toFixed(1);
  console.log(`Built dist/calculator.html (${sizeKb} KB) — double-click it to run offline.`);
}

try {
  build();
} catch (err) {
  console.error(`Build failed: ${err.message}`);
  process.exitCode = 1;
}
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Always locate files relative to build.mjs, even if run from another folder
const ROOT = dirname(fileURLToPath(import.meta.url));
const OUT_FILE = join(ROOT, 'dist', 'calculator.html');

// Read a text file and strip Windows Notepad's invisible BOM marker if present
function readUtf8(relPath) {
  return readFileSync(join(ROOT, relPath), 'utf8').replace(/^\uFEFF/, '');
}

// Check that data/factors.json won't break the calculator before packing it
function validateFactorSet(data) {
  if (!data || typeof data.factorSetVersion !== 'string') {
    throw new Error('data/factors.json is missing a valid "factorSetVersion" string.');
  }
  if (!data.factors || typeof data.factors !== 'object' || Array.isArray(data.factors)) {
    throw new Error('data/factors.json must have a "factors" object.');
  }

  for (const [key, factor] of Object.entries(data.factors)) {
    if (['__proto__', 'constructor', 'prototype'].includes(key)) {
      throw new Error(`Unsafe factor key name in data/factors.json: "${key}"`);
    }
    if (!factor || typeof factor !== 'object') {
      throw new Error(`Factor "${key}" must be an object.`);
    }
    for (const field of ['label', 'category', 'unit', 'source']) {
      if (typeof factor[field] !== 'string') {
        throw new Error(`Factor "${key}" is missing text field "${field}".`);
      }
    }
    if (![1, 2, 3].includes(factor.scope)) {
      throw new Error(`Factor "${key}" scope must be 1, 2, or 3.`);
    }
    if (!Number.isFinite(factor.kgCO2ePerUnit) || factor.kgCO2ePerUnit < 0) {
      throw new Error(`Factor "${key}" has an invalid kgCO2ePerUnit value.`);
    }
  }
}

// Prevent text like "</script>" or "<!--" inside code from breaking the HTML tag
function escapeInlineJs(code) {
  return code
    .replace(/<\/(script)/gi, '<\\/$1')
    .replace(/<!--/g, '<\\!--');
}

function build() {
  const html = readUtf8('index.html');
  const rawFactors = readUtf8('data/factors.json');
  const engineCode = readUtf8('src/engine.js');
  const appCode = readUtf8('src/app.js');

  // 1. Validate JSON data (stops broken builds early)
  let factorSet;
  try {
    factorSet = JSON.parse(rawFactors);
  } catch (err) {
    throw new Error(`data/factors.json is not valid JSON: ${err.message}`);
  }
  validateFactorSet(factorSet);

  // Escape "<" so embedded JSON can never prematurely close the <script> tag
  // JSON.parse() automatically turns "\u003c" right back into "<" when the app runs
  const safeFactorsJson = JSON.stringify(factorSet)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');

  // 2. Strip "export" from engine.js so it works inside a plain <script> tag
  const cleanEngine = engineCode.replace(
    /^export\s+(?=(?:async\s+)?function\b|const\b|let\b|var\b|class\b)/gm,
    ''
  );
  if (/^\s*(?:import|export)\b/m.test(cleanEngine)) {
    throw new Error('src/engine.js has an unsupported import/export line.');
  }

  // 3. Strip the single "./engine.js" import line from app.js
  const importPattern = /^import\s*\{[^}]*\}\s*from\s*['"]\.\/engine\.js['"];?[ \t]*\r?$/gm;
  const matchedImports = appCode.match(importPattern) ?? [];
  if (matchedImports.length !== 1) {
    throw new Error(
      `Expected exactly 1 import from "./engine.js" in src/app.js, found ${matchedImports.length}.`
    );
  }
  const cleanApp = appCode.replace(importPattern, '');
  if (/^\s*(?:import|export)\b/m.test(cleanApp)) {
    throw new Error('src/app.js has an extra unsupported import/export line.');
  }
  if (!cleanApp.includes('data/factors.json')) {
    throw new Error('src/app.js no longer references "data/factors.json" — update build.mjs to match.');
  }

  // 4. Glue engine.js + app.js together with a tiny offline substitute for fetch()
  //    Using "() => { ... }" keeps variables neatly contained and out of global scope.
  const bundledJs = [
    '(() => {',
    "  'use strict';",
    '  const fetch = async (input, init) => {',
    "    const target = typeof input === 'string' ? input : (input?.url ?? input?.href ?? '');",
    "    if (target === './data/factors.json' || target === 'data/factors.json') {",
    "      const raw = document.getElementById('embedded-factors').textContent;",
    '      return {',
    '        ok: true,',
    '        status: 200,',
    "        statusText: 'OK',",
    '        text: async () => raw,',
    '        json: async () => JSON.parse(raw),',
    '      };',
    '    }',
    "    if (typeof globalThis.fetch !== 'function') {",
    "      throw new Error('Network fetch is not available in this browser.');",
    '    }',
    '    return globalThis.fetch.call(globalThis, input, init);',
    '  };',
    '',
    '  // --- src/engine.js ---',
    cleanEngine,
    '',
    '  // --- src/app.js ---',
    cleanApp,
    '})();',
  ].join('\n');

  // 5. Syntax-check the packed JS WITHOUT running it — refuses to emit a broken file
  try {
    new Function(bundledJs);
  } catch (err) {
    throw new Error(`Bundled JavaScript has a syntax error: ${err.message}`);
  }

  // 6. Find the module <script> tag in index.html (attribute order doesn't matter)
  const moduleTagPattern =
    /<script\b(?=[^>]*\btype=["']module["'])(?=[^>]*\bsrc=["']\.\/src\/app\.js["'])[^>]*><\/script>/gi;
  const matchedTags = html.match(moduleTagPattern) ?? [];
  if (matchedTags.length !== 1) {
    throw new Error(
      `Expected exactly 1 <script type="module" src="./src/app.js"> tag in index.html, found ${matchedTags.length}.`
    );
  }

  const inlineBlock = [
    `<script id="embedded-factors" type="application/json">${safeFactorsJson}</script>`,
    '<script>',
    escapeInlineJs(bundledJs),
    '</script>',
  ].join('\n');

  // Callback function "() => inlineBlock" prevents special "$" signs in code/notes from breaking
  let output = html.replace(moduleTagPattern, () => inlineBlock);

  // Stamp a warning comment right AFTER <!DOCTYPE html> (putting it before breaks layout mode)
  if (/<!DOCTYPE\s+html>/i.test(output)) {
    output = output.replace(
      /<!DOCTYPE\s+html>/i,
      (match) =>
        `${match}\n<!-- AUTO-GENERATED by build.mjs — edit source files, then re-run: npm run build -->`
    );
  }

  // Only create/overwrite dist/calculator.html AFTER every check above succeeded
  mkdirSync(dirname(OUT_FILE), { recursive: true });
  writeFileSync(OUT_FILE, output, 'utf8');

  const sizeKb = (Buffer.byteLength(output, 'utf8') / 1024).toFixed(1);
  console.log(`Built dist/calculator.html (${sizeKb} KB) — double-click it to run offline.`);
}

try {
  build();
} catch (err) {
  console.error(`Build failed: ${err.message}`);
  process.exitCode = 1;
}
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Always locate files relative to build.mjs, even if run from another folder
const ROOT = dirname(fileURLToPath(import.meta.url));
const OUT_FILE = join(ROOT, 'dist', 'calculator.html');

// Read a text file and strip Windows Notepad's invisible BOM marker if present
function readUtf8(relPath) {
  return readFileSync(join(ROOT, relPath), 'utf8').replace(/^\uFEFF/, '');
}

// Check that data/factors.json won't break the calculator before packing it
function validateFactorSet(data) {
  if (!data || typeof data.factorSetVersion !== 'string') {
    throw new Error('data/factors.json is missing a valid "factorSetVersion" string.');
  }
  if (!data.factors || typeof data.factors !== 'object' || Array.isArray(data.factors)) {
    throw new Error('data/factors.json must have a "factors" object.');
  }

  for (const [key, factor] of Object.entries(data.factors)) {
    if (['__proto__', 'constructor', 'prototype'].includes(key)) {
      throw new Error(`Unsafe factor key name in data/factors.json: "${key}"`);
    }
    if (!factor || typeof factor !== 'object') {
      throw new Error(`Factor "${key}" must be an object.`);
    }
    for (const field of ['label', 'category', 'unit', 'source']) {
      if (typeof factor[field] !== 'string') {
        throw new Error(`Factor "${key}" is missing text field "${field}".`);
      }
    }
    if (![1, 2, 3].includes(factor.scope)) {
      throw new Error(`Factor "${key}" scope must be 1, 2, or 3.`);
    }
    if (!Number.isFinite(factor.kgCO2ePerUnit) || factor.kgCO2ePerUnit < 0) {
      throw new Error(`Factor "${key}" has an invalid kgCO2ePerUnit value.`);
    }
  }
}

// Prevent text like "</script>" or "<!--" inside code from breaking the HTML tag
function escapeInlineJs(code) {
  return code
    .replace(/<\/(script)/gi, '<\\/$1')
    .replace(/<!--/g, '<\\!--');
}

function build() {
  const html = readUtf8('index.html');
  const rawFactors = readUtf8('data/factors.json');
  const engineCode = readUtf8('src/engine.js');
  const appCode = readUtf8('src/app.js');

  // 1. Validate JSON data (stops broken builds early)
  let factorSet;
  try {
    factorSet = JSON.parse(rawFactors);
  } catch (err) {
    throw new Error(`data/factors.json is not valid JSON: ${err.message}`);
  }
  validateFactorSet(factorSet);

  // Escape "<" so embedded JSON can never prematurely close the <script> tag
  // JSON.parse() automatically turns "\u003c" right back into "<" when the app runs
  const safeFactorsJson = JSON.stringify(factorSet)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');

  // 2. Strip "export" from engine.js so it works inside a plain <script> tag
  const cleanEngine = engineCode.replace(
    /^export\s+(?=(?:async\s+)?function\b|const\b|let\b|var\b|class\b)/gm,
    ''
  );
  if (/^\s*(?:import|export)\b/m.test(cleanEngine)) {
    throw new Error('src/engine.js has an unsupported import/export line.');
  }

  // 3. Strip the single "./engine.js" import line from app.js
  const importPattern = /^import\s*\{[^}]*\}\s*from\s*['"]\.\/engine\.js['"];?[ \t]*\r?$/gm;
  const matchedImports = appCode.match(importPattern) ?? [];
  if (matchedImports.length !== 1) {
    throw new Error(
      `Expected exactly 1 import from "./engine.js" in src/app.js, found ${matchedImports.length}.`
    );
  }
  const cleanApp = appCode.replace(importPattern, '');
  if (/^\s*(?:import|export)\b/m.test(cleanApp)) {
    throw new Error('src/app.js has an extra unsupported import/export line.');
  }
  if (!cleanApp.includes('data/factors.json')) {
    throw new Error('src/app.js no longer references "data/factors.json" — update build.mjs to match.');
  }

  // 4. Glue engine.js + app.js together with a tiny offline substitute for fetch()
  //    Using "() => { ... }" keeps variables neatly contained and out of global scope.
  const bundledJs = [
    '(() => {',
    "  'use strict';",
    '  const fetch = async (input, init) => {',
    "    const target = typeof input === 'string' ? input : (input?.url ?? input?.href ?? '');",
    "    if (target === './data/factors.json' || target === 'data/factors.json') {",
    "      const raw = document.getElementById('embedded-factors').textContent;",
    '      return {',
    '        ok: true,',
    '        status: 200,',
    "        statusText: 'OK',",
    '        text: async () => raw,',
    '        json: async () => JSON.parse(raw),',
    '      };',
    '    }',
    "    if (typeof globalThis.fetch !== 'function') {",
    "      throw new Error('Network fetch is not available in this browser.');",
    '    }',
    '    return globalThis.fetch.call(globalThis, input, init);',
    '  };',
    '',
    '  // --- src/engine.js ---',
    cleanEngine,
    '',
    '  // --- src/app.js ---',
    cleanApp,
    '})();',
  ].join('\n');

  // 5. Syntax-check the packed JS WITHOUT running it — refuses to emit a broken file
  try {
    new Function(bundledJs);
  } catch (err) {
    throw new Error(`Bundled JavaScript has a syntax error: ${err.message}`);
  }

  // 6. Find the module <script> tag in index.html (attribute order doesn't matter)
  const moduleTagPattern =
    /<script\b(?=[^>]*\btype=["']module["'])(?=[^>]*\bsrc=["']\.\/src\/app\.js["'])[^>]*><\/script>/gi;
  const matchedTags = html.match(moduleTagPattern) ?? [];
  if (matchedTags.length !== 1) {
    throw new Error(
      `Expected exactly 1 <script type="module" src="./src/app.js"> tag in index.html, found ${matchedTags.length}.`
    );
  }

  const inlineBlock = [
    `<script id="embedded-factors" type="application/json">${safeFactorsJson}</script>`,
    '<script>',
    escapeInlineJs(bundledJs),
    '</script>',
  ].join('\n');

  // Callback function "() => inlineBlock" prevents special "$" signs in code/notes from breaking
  let output = html.replace(moduleTagPattern, () => inlineBlock);

  // Stamp a warning comment right AFTER <!DOCTYPE html> (putting it before breaks layout mode)
  if (/<!DOCTYPE\s+html>/i.test(output)) {
    output = output.replace(
      /<!DOCTYPE\s+html>/i,
      (match) =>
        `${match}\n<!-- AUTO-GENERATED by build.mjs — edit source files, then re-run: npm run build -->`
    );
  }

  // Only create/overwrite dist/calculator.html AFTER every check above succeeded
  mkdirSync(dirname(OUT_FILE), { recursive: true });
  writeFileSync(OUT_FILE, output, 'utf8');

  const sizeKb = (Buffer.byteLength(output, 'utf8') / 1024).toFixed(1);
  console.log(`Built dist/calculator.html (${sizeKb} KB) — double-click it to run offline.`);
}

try {
  build();
} catch (err) {
  console.error(`Build failed: ${err.message}`);
  process.exitCode = 1;
}
