const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');

test('every workspace navigation item points to an existing page section', () => {
  const navTargets = [...html.matchAll(/data-page="([^"]+)"/g)].map(match => match[1]);
  const pageIds = new Set([...html.matchAll(/<section id="([^"]+)" class="page(?: active)?"/g)].map(match => match[1]));
  assert.equal(navTargets.length, 11, 'expected all 11 workspace tabs to be present');
  assert.equal(new Set(navTargets).size, navTargets.length, 'navigation targets must be unique');
  for (const target of navTargets) assert.ok(pageIds.has(target), 'missing page section for tab: ' + target);
});

test('workspace tabs and the informational plans page are not hidden by global CSS', () => {
  assert.doesNotMatch(css, /\.sidebar \.nav:not\(\[data-page=/);
  assert.doesNotMatch(css, /#plans\s*\{\s*display\s*:\s*none\s*!important\s*;?\s*\}/);
});

test('navigation handler switches active page and active tab', () => {
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  assert.match(app, /function showPage\(id\)/);
  assert.match(app, /document\.querySelectorAll\('\.nav'\)\.forEach\(b=>b\.addEventListener\('click',\(\)=>showPage\(b\.dataset\.page\)\)\)/);
});
