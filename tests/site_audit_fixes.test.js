import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  getAllHtmlFiles,
  getVersionForFile,
  resolveLocalAsset
} = require('../scripts/version-assets.js');

const ROOT = path.resolve(process.cwd());

const EXPECTED_TOOLS_HREFS = [
  'tools/edit-pdf/',
  'tools/pdf-to-word/',
  'tools/pdf-to-png/',
  'tools/images-to-pdf/',
  'tools/merge-pdf/',
  'tools/split-pdf/',
  'tools/compress-pdf/',
  'tools/protect-pdf/',
  'tools/unlock-pdf/',
  'tools/add-page-numbers/',
  'tools/text-to-pdf/',
  'tools/pdf-to-text/',
  'tools/delete-pdf-pages/',
  'tools/rearrange-pdf/',
  'tools/add-watermark/',
  'tools/sign-pdf/'
];

const EXPECTED_INFO_HREFS = [
  'blog/',
  'about/',
  'privacy-policy/',
  'terms/'
];

test('Item 1: All local CSS/JS assets carry matching ?v=<hash> versions and immutable headers cover /css/*', () => {
  const headers = fs.readFileSync(path.join(ROOT, '_headers'), 'utf8');
  assert.match(headers, /^\/css\/\*/m, '_headers should configure /css/* immutable caching');
  assert.match(headers, /^\/js\/\*/m, '_headers should configure /js/* immutable caching');

  const htmlFiles = getAllHtmlFiles();
  assert.equal(htmlFiles.length, 34, 'Expected all 34 HTML pages');

  for (const filePath of htmlFiles) {
    const rel = path.relative(ROOT, filePath);
    const html = fs.readFileSync(filePath, 'utf8');

    const cssMatches = [...html.matchAll(/<link\b[^>]*rel=["'](?:stylesheet|modulepreload|preload)["'][^>]*\bhref=(["'])([^"']+)\1/gi)];
    for (const m of cssMatches) {
      const resolved = resolveLocalAsset(filePath, m[2]);
      if (!resolved) continue;
      const expectedVer = getVersionForFile(resolved.absPath);
      assert.ok(
        m[2].endsWith(`?v=${expectedVer}`),
        `${rel}: linked asset ${m[2]} should end with ?v=${expectedVer}`
      );
    }

    const jsMatches = [...html.matchAll(/<script\b[^>]*\bsrc=(["'])([^"']+)\1/gi)];
    for (const m of jsMatches) {
      const resolved = resolveLocalAsset(filePath, m[2]);
      if (!resolved) continue;
      const expectedVer = getVersionForFile(resolved.absPath);
      assert.ok(
        m[2].endsWith(`?v=${expectedVer}`),
        `${rel}: script ${m[2]} should end with ?v=${expectedVer}`
      );
    }
  }
});

test('Item 2: card-reveal settles initial viewport cards immediately and preserves quick below-fold reveal', () => {
  const js = fs.readFileSync(path.join(ROOT, 'js/card-reveal.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'css/card-reveal.css'), 'utf8');

  assert.match(js, /getBoundingClientRect\(\)/, 'card-reveal.js should check card viewport position');
  assert.match(js, /showInstantly\(card\)/, 'card-reveal.js should settle initial viewport cards immediately');
  assert.match(css, /\.is-settled[\s\S]*animation:\s*none/, 'card-reveal.css should disable keyframes for .is-settled');
  assert.match(css, /prefers-reduced-motion:\s*reduce/, 'card-reveal.css should honor prefers-reduced-motion');
});

test('Item 4: favicon.png is lightweight and .cloudflareignore excludes test fixture & non-runtime dirs', () => {
  const favStats = fs.statSync(path.join(ROOT, 'favicon.png'));
  assert.ok(favStats.size <= 100 * 1024, `favicon.png should be <= 100KB, got ${favStats.size} bytes`);

  const testPdfPath = path.join(ROOT, 'assets/test.pdf');
  assert.ok(fs.existsSync(testPdfPath), 'assets/test.pdf must remain on disk for local OCR tests');

  const ignore = fs.readFileSync(path.join(ROOT, '.cloudflareignore'), 'utf8');
  for (const requiredPattern of [
    'assets/test.pdf',
    'artifacts/',
    '.aistudio/',
    'CLOUDFLARE_DEPLOYMENT_AUDIT.md'
  ]) {
    assert.ok(ignore.includes(requiredPattern), `.cloudflareignore should exclude ${requiredPattern}`);
  }
});

test('Item 5: All 34 HTML pages share canonical 21-link footer and external CDN scripts enforce SRI', () => {
  const htmlFiles = getAllHtmlFiles();
  assert.equal(htmlFiles.length, 34);

  for (const filePath of htmlFiles) {
    const rel = path.relative(ROOT, filePath).replace(/\\/g, '/');
    const html = fs.readFileSync(filePath, 'utf8');

    const footerMatch = html.match(/<footer class="footer" aria-label="Site footer">[\s\S]*?<\/footer>/);
    assert.ok(footerMatch, `${rel} should have canonical footer`);
    const footer = footerMatch[0];

    const brandMatch = footer.match(/class="footer-brand-logo"/g) || [];
    assert.equal(brandMatch.length, 1, `${rel} should have 1 brand footer link`);

    const footerLinks = [...footer.matchAll(/<a href="([^"]+)" class="footer-link"(?: aria-current="page")?>([^<]+)<\/a>/g)];
    assert.equal(footerLinks.length, 20, `${rel} should have all 20 footer nav links (21 total with brand)`);

    const expectedPrefix =
      rel === '404.html' ? '/' :
      rel === 'index.html' ? './' :
      rel.split('/').length === 2 ? '../' : '../../';

    const actualHrefs = footerLinks.map(m => m[1]);
    const expectedHrefs = [...EXPECTED_TOOLS_HREFS, ...EXPECTED_INFO_HREFS].map(p => expectedPrefix + p);
    assert.deepEqual(actualHrefs, expectedHrefs, `${rel} footer links should match canonical order and paths`);

    const extScripts = [...html.matchAll(/<script\b[^>]*\bsrc=(["'])(https?:\/\/[^"']+)\1[^>]*>/gi)];
    for (const m of extScripts) {
      assert.ok(
        /\bintegrity="sha(?:256|384|512)-[^"]+"/.test(m[0]) && /\bcrossorigin="anonymous"/.test(m[0]),
        `${rel}: external CDN script missing SRI integrity or crossorigin attribute: ${m[0]}`
      );
    }
  }
});
