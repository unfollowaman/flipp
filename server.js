const express = require('express');
const path = require('path');
const { createAgentRouter } = require('./lib/agent-http.js');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const ROOT_DIR = __dirname;

app.disable('x-powered-by');

// Security headers
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Redirects matching _redirects
const EXACT_REDIRECTS = new Map([
  ['/index.html', '/'],
  ['/pdf-to-png', '/tools/pdf-to-png/'],
  ['/pdf-to-png/', '/tools/pdf-to-png/'],
  ['/images-to-pdf', '/tools/images-to-pdf/'],
  ['/images-to-pdf/', '/tools/images-to-pdf/'],
  ['/merge-pdf', '/tools/merge-pdf/'],
  ['/merge-pdf/', '/tools/merge-pdf/'],
  ['/split-pdf', '/tools/split-pdf/'],
  ['/split-pdf/', '/tools/split-pdf/'],
  ['/protect-pdf', '/tools/protect-pdf/'],
  ['/protect-pdf/', '/tools/protect-pdf/'],
  ['/add-page-numbers', '/tools/add-page-numbers/'],
  ['/add-page-numbers/', '/tools/add-page-numbers/'],
  ['/pdf-to-text', '/tools/pdf-to-text/'],
  ['/pdf-to-text/', '/tools/pdf-to-text/'],
  ['/text-to-pdf', '/tools/text-to-pdf/'],
  ['/text-to-pdf/', '/tools/text-to-pdf/'],
  ['/add-watermark', '/tools/add-watermark/'],
  ['/add-watermark/', '/tools/add-watermark/'],
  ['/sign-pdf', '/tools/sign-pdf/'],
  ['/sign-pdf/', '/tools/sign-pdf/'],
  ['/delete-pdf-pages', '/tools/delete-pdf-pages/'],
  ['/delete-pdf-pages/', '/tools/delete-pdf-pages/'],
  ['/rearrange-pdf', '/tools/rearrange-pdf/'],
  ['/rearrange-pdf/', '/tools/rearrange-pdf/'],
  ['/unlock-pdf', '/tools/unlock-pdf/'],
  ['/unlock-pdf/', '/tools/unlock-pdf/'],
  ['/blog/what-is-a-pdf', '/blog/free-pdf-converters-privacy-risk/'],
  ['/blog/what-is-a-pdf/', '/blog/free-pdf-converters-privacy-risk/'],
  ['/blog/how-browser-pdf-tools-work', '/blog/merge-confidential-pdf-documents-browser/'],
  ['/blog/how-browser-pdf-tools-work/', '/blog/merge-confidential-pdf-documents-browser/'],
  ['/blog/pdf-file-size-guide', '/blog/server-side-vs-client-side-pdf-processing/'],
  ['/blog/pdf-file-size-guide/', '/blog/server-side-vs-client-side-pdf-processing/'],
  ['/blog/how-to-protect-pdf-files', '/blog/remove-password-protection-pdf-locally/'],
  ['/blog/how-to-protect-pdf-files/', '/blog/remove-password-protection-pdf-locally/'],
  ['/blog/merge-vs-combine-pdf', '/blog/free-pdf-tools-no-storage-verify/'],
  ['/blog/merge-vs-combine-pdf/', '/blog/free-pdf-tools-no-storage-verify/'],
]);

app.use((req, res, next) => {
  const target = EXACT_REDIRECTS.get(req.path);
  if (target) {
    return res.redirect(301, target);
  }
  if (req.path === '/compress-pdf' || req.path.startsWith('/compress-pdf/')) {
    return res.redirect(301, '/tools/compress-pdf/');
  }
  next();
});

// Prevent exposing internal server/repo files while explicitly allowing /.well-known/*
const BLOCKED_FILES = new Set([
  '/server.js',
  '/package.json',
  '/package-lock.json',
  '/metadata.json',
  '/skills-lock.json',
  '/_headers',
  '/_redirects',
  '/LICENSE',
]);

const BLOCKED_PREFIXES = [
  '/node_modules',
  '/tests',
  '/docs',
  '/artifacts',
  '/lib',
  '/scripts',
];

app.use((req, res, next) => {
  const p = req.path;
  const isWellKnown = p === '/.well-known' || p.startsWith('/.well-known/');
  const hasDotSegment = !isWellKnown && p.split('/').some((seg) => seg.startsWith('.') && seg.length > 0);
  if (
    hasDotSegment ||
    BLOCKED_FILES.has(p) ||
    p.startsWith('/mcp/') ||
    BLOCKED_PREFIXES.some((prefix) => p === prefix || p.startsWith(`${prefix}/`)) ||
    p.endsWith('.md')
  ) {
    return res.status(404).sendFile(path.join(ROOT_DIR, '404.html'));
  }
  next();
});

// Agent compatibility layer: /.well-known/*, /mcp, /api/v1/*, /openapi.json, Accept: text/markdown
app.use(createAgentRouter());

app.use(
  express.static(ROOT_DIR, {
    dotfiles: 'ignore',
    redirect: true,
    index: 'index.html',
  })
);

app.use((req, res) => {
  res.status(404).sendFile(path.join(ROOT_DIR, '404.html'));
});

if (require.main === module) {
  app.listen(PORT, HOST, () => {
    console.log(`Flipp server running at http://${HOST}:${PORT}`);
  });
}

module.exports = app;
