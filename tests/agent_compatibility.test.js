import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const app = require('../server.js');
const agentBridge = require('../js/agent-bridge.js');

const ROOT = path.resolve(process.cwd());

// Valid 1x1 transparent PNG
const PNG_1X1_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

async function startTestServer() {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    baseUrl,
    close: () => new Promise((resolve) => server.close(resolve))
  };
}

test('Agent Discovery: /.well-known/*, llms.txt, openapi.json, ai-plugin.json, and sitemap.xml return valid payloads', async () => {
  const srv = await startTestServer();
  try {
    for (const ep of [
      '/.well-known/agent-card.json',
      '/.well-known/mcp/server-card.json',
      '/.well-known/ai-catalog.json',
      '/ai-plugin.json',
      '/openapi.json',
      '/api/v1/tools'
    ]) {
      const res = await fetch(`${srv.baseUrl}${ep}`);
      assert.equal(res.status, 200, `${ep} should return 200`);
      assert.equal(res.headers.get('access-control-allow-origin'), '*', `${ep} should allow CORS`);
      const json = await res.json();
      assert.equal(typeof json, 'object', `${ep} should return JSON object`);
    }

    const card = await (await fetch(`${srv.baseUrl}/.well-known/agent-card.json`)).json();
    assert.equal(card.name, 'Flipp PDF Toolkit');
    assert.ok(Array.isArray(card.skills) && card.skills.length >= 13);

    const mcpCard = await (await fetch(`${srv.baseUrl}/.well-known/mcp/server-card.json`)).json();
    assert.ok(Array.isArray(mcpCard.tools) && mcpCard.tools.length >= 13);
    assert.ok(mcpCard.transports.some((t) => t.type === 'streamable-http'));
    assert.ok(mcpCard.transports.some((t) => t.type === 'stdio'));

    const llms = await fetch(`${srv.baseUrl}/llms.txt`);
    assert.equal(llms.status, 200);
    const llmsText = await llms.text();
    assert.match(llmsText, /Flipp/);
    assert.match(llmsText, /\/mcp/);

    const llmsFull = await fetch(`${srv.baseUrl}/llms-full.txt`);
    assert.equal(llmsFull.status, 200);
    assert.match(await llmsFull.text(), /merge-pdf/);

    const spec = await (await fetch(`${srv.baseUrl}/openapi.json`)).json();
    assert.equal(spec.openapi, '3.1.0');
    assert.ok(spec.paths['/api/v1/tools/merge-pdf']);

    const sitemap = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
    assert.match(sitemap, /\/llms\.txt/);
    assert.match(sitemap, /\/\.well-known\/agent-card\.json/);
    assert.doesNotMatch(sitemap, /<lastmod>2024-/);
  } finally {
    await srv.close();
  }
});

test('Agent Security: Internal repo/server files & internal markdown docs remain blocked at 404', async () => {
  const srv = await startTestServer();
  try {
    for (const blockedPath of [
      '/package.json',
      '/server.js',
      '/CLOUDFLARE_DEPLOYMENT_AUDIT.md',
      '/lib/agent-pdf-engine.js',
      '/lib/agent-http.js',
      '/mcp/flipp-mcp.js',
      '/.git/config',
      '/_headers'
    ]) {
      const res = await fetch(`${srv.baseUrl}${blockedPath}`);
      assert.equal(res.status, 404, `${blockedPath} must return 404`);
    }
  } finally {
    await srv.close();
  }
});

test('Content Negotiation: Accept: text/markdown returns clean Markdown with Vary and Link discovery headers', async () => {
  const srv = await startTestServer();
  try {
    for (const pagePath of ['/', '/tools/', '/tools/merge-pdf/']) {
      const res = await fetch(`${srv.baseUrl}${pagePath}`, {
        headers: { Accept: 'text/markdown, text/html;q=0.5' }
      });
      assert.equal(res.status, 200, `${pagePath} should return 200 for text/markdown`);
      assert.match(res.headers.get('content-type') || '', /^text\/markdown/i);
      assert.match(res.headers.get('vary') || '', /Accept/i);
      assert.match(res.headers.get('link') || '', /\/llms\.txt/);
      const md = await res.text();
      assert.ok(md.startsWith('# '), `${pagePath} markdown should start with heading`);
      assert.ok(!md.includes('<!doctype html'), `${pagePath} markdown must not dump raw HTML`);
    }

    const mergeMd = await (
      await fetch(`${srv.baseUrl}/tools/merge-pdf/`, { headers: { Accept: 'text/markdown' } })
    ).text();
    assert.match(mergeMd, /POST \/api\/v1\/tools\/merge-pdf/);

    // Browser HTML Accept header should still receive HTML
    const htmlRes = await fetch(`${srv.baseUrl}/`, { headers: { Accept: 'text/html' } });
    assert.equal(htmlRes.status, 200);
    assert.match(htmlRes.headers.get('content-type') || '', /text\/html/i);
  } finally {
    await srv.close();
  }
});

test('REST API: Stateless in-memory PDF pipeline handles creation, inspection, manipulation, images, and structured validation', async () => {
  const srv = await startTestServer();
  try {
    const postTool = async (toolId, body) => {
      const res = await fetch(`${srv.baseUrl}/api/v1/tools/${toolId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      return { status: res.status, data: await res.json() };
    };

    // 1. text-to-pdf
    const created1 = await postTool('text-to-pdf', {
      text: 'Flipp Agent PDF Line 1\nLine 2 on page.',
      pageSize: 'letter',
      outputFilename: 'doc1.pdf'
    });
    assert.equal(created1.status, 200);
    assert.equal(created1.data.ok, true);
    const pdf1B64 = created1.data.output.dataBase64;
    assert.ok(Buffer.from(pdf1B64, 'base64').toString('ascii', 0, 5) === '%PDF-');

    const created2 = await postTool('text-to-pdf', {
      text: 'Second document body',
      outputFilename: 'doc2.pdf'
    });
    assert.equal(created2.status, 200);
    const pdf2B64 = created2.data.output.dataBase64;

    // 2. inspect-pdf
    const inspected = await postTool('inspect-pdf', { dataBase64: pdf1B64 });
    assert.equal(inspected.status, 200);
    assert.equal(inspected.data.meta.pageCount, 1);
    assert.equal(Math.round(inspected.data.meta.pages[0].widthPt), 612);

    // 3. merge-pdf
    const merged = await postTool('merge-pdf', {
      files: [
        { filename: 'doc1.pdf', dataBase64: pdf1B64 },
        { filename: 'doc2.pdf', dataBase64: pdf2B64 }
      ]
    });
    assert.equal(merged.status, 200);
    assert.equal(merged.data.meta.pageCount, 2);
    const mergedB64 = merged.data.output.dataBase64;

    // 4. split-pdf
    const split = await postTool('split-pdf', {
      dataBase64: mergedB64,
      mode: 'every_n',
      everyN: 1
    });
    assert.equal(split.status, 200);
    assert.equal(split.data.outputs.length, 2);

    // 5. add-watermark & add-page-numbers
    const wm = await postTool('add-watermark', {
      dataBase64: mergedB64,
      text: 'CONFIDENTIAL',
      opacity: 0.25
    });
    assert.equal(wm.status, 200);
    assert.equal(wm.data.meta.pageCount, 2);

    const numbered = await postTool('add-page-numbers', {
      dataBase64: wm.data.output.dataBase64,
      position: 'bottom-center',
      format: 'page_x_of_y'
    });
    assert.equal(numbered.status, 200);
    assert.equal(numbered.data.meta.pageCount, 2);

    // 6. delete-pdf-pages & rearrange-pdf & compress-pdf & unlock-pdf
    const deleted = await postTool('delete-pdf-pages', {
      dataBase64: numbered.data.output.dataBase64,
      pagesToDelete: [2]
    });
    assert.equal(deleted.status, 200);
    assert.equal(deleted.data.meta.pageCount, 1);

    const rearranged = await postTool('rearrange-pdf', {
      dataBase64: mergedB64,
      order: [2, 1],
      rotations: { '1': 90 }
    });
    assert.equal(rearranged.status, 200);
    assert.equal(rearranged.data.meta.pageCount, 2);

    const compressed = await postTool('compress-pdf', { dataBase64: rearranged.data.output.dataBase64 });
    assert.equal(compressed.status, 200);

    const unlocked = await postTool('unlock-pdf', { dataBase64: compressed.data.output.dataBase64 });
    assert.equal(unlocked.status, 200);

    // 7. sign-pdf & edit-pdf
    const signed = await postTool('sign-pdf', {
      dataBase64: pdf1B64,
      signatureText: 'Jane Doe',
      pageNumber: 1,
      x: 120,
      y: 120
    });
    assert.equal(signed.status, 200);

    const edited = await postTool('edit-pdf', {
      dataBase64: signed.data.output.dataBase64,
      annotations: [{ type: 'text', pageNumber: 1, text: 'Approved', x: 72, y: 700, fontSize: 14 }]
    });
    assert.equal(edited.status, 200);

    // 8. images-to-pdf (1x1 PNG)
    const imgPdf = await postTool('images-to-pdf', {
      images: [{ dataBase64: PNG_1X1_BASE64, filename: 'pixel.png' }]
    });
    assert.equal(imgPdf.status, 200);
    assert.equal(imgPdf.data.meta.pageCount, 1);

    // 9. Validation errors: reject non-PDF magic bytes and out-of-range page numbers
    const badMagic = await postTool('inspect-pdf', {
      dataBase64: Buffer.from('not a pdf document').toString('base64')
    });
    assert.equal(badMagic.status, 400);
    assert.equal(badMagic.data.ok, false);
    assert.equal(badMagic.data.error.code, 'INVALID_PDF');

    const badDelete = await postTool('delete-pdf-pages', {
      dataBase64: pdf1B64,
      pagesToDelete: [1]
    });
    assert.equal(badDelete.status, 400);
    assert.equal(badDelete.data.error.code, 'EMPTY_DOCUMENT');
  } finally {
    await srv.close();
  }
});

test('Streamable HTTP MCP (/mcp): JSON-RPC initialize, ping, tools/list, tools/call, notification 202', async () => {
  const srv = await startTestServer();
  try {
    const rpc = async (payload) => {
      const res = await fetch(`${srv.baseUrl}/mcp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      return { status: res.status, text: await res.text() };
    };

    const init = await rpc({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-03-26', clientInfo: { name: 'test-client', version: '1.0.0' } }
    });
    assert.equal(init.status, 200);
    const initJson = JSON.parse(init.text);
    assert.equal(initJson.result.serverInfo.name, 'flipp-pdf');

    const notif = await rpc({ jsonrpc: '2.0', method: 'notifications/initialized' });
    assert.equal(notif.status, 202);

    const list = await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const listJson = JSON.parse(list.text);
    assert.ok(listJson.result.tools.some((t) => t.name === 'merge_pdf'));

    const callCreate = await rpc({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'text_to_pdf', arguments: { text: 'MCP Hello World' } }
    });
    const callJson = JSON.parse(callCreate.text);
    assert.equal(callJson.result.isError, false);
    assert.equal(callJson.result.structuredContent.ok, true);
    const b64 = callJson.result.structuredContent.output.dataBase64;

    const callInspect = await rpc({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'inspect_pdf', arguments: { dataBase64: b64 } }
    });
    const inspectJson = JSON.parse(callInspect.text);
    assert.equal(inspectJson.result.structuredContent.meta.pageCount, 1);
  } finally {
    await srv.close();
  }
});

test('Local stdio MCP (mcp/flipp-mcp.js): file path I/O and --root confinement guard', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flipp-mcp-test-'));
  const proc = spawn('node', [path.join(ROOT, 'mcp/flipp-mcp.js'), '--root', tmpDir], {
    stdio: ['pipe', 'pipe', 'pipe']
  });

  const pending = new Map();
  let buf = '';
  proc.stdout.setEncoding('utf8');
  proc.stdout.on('data', (chunk) => {
    buf += chunk;
    const lines = buf.split('\n');
    buf = lines.pop() || '';
    for (const line of lines) {
      if (!line.trim()) continue;
      const msg = JSON.parse(line);
      if (msg.id != null && pending.has(msg.id)) {
        pending.get(msg.id)(msg);
        pending.delete(msg.id);
      }
    }
  });

  const send = (req) =>
    new Promise((resolve) => {
      pending.set(req.id, resolve);
      proc.stdin.write(JSON.stringify(req) + '\n');
    });

  try {
    const initRes = await send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
    assert.equal(initRes.result.serverInfo.name, 'flipp-pdf-mcp');

    const outPdf = path.join(tmpDir, 'created.pdf');
    const wmPdf = path.join(tmpDir, 'watermarked.pdf');

    const createRes = await send({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: {
        name: 'text_to_pdf',
        arguments: { text: 'Stdio MCP local file test', outputPath: outPdf }
      }
    });
    assert.equal(createRes.result.isError, false);
    assert.ok(fs.existsSync(outPdf), 'text_to_pdf should write outputPath on local disk');

    const wmRes = await send({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {
        name: 'add_watermark',
        arguments: { inputPath: outPdf, outputPath: wmPdf, text: 'DRAFT' }
      }
    });
    assert.equal(wmRes.result.isError, false);
    assert.ok(fs.existsSync(wmPdf), 'add_watermark should read inputPath and write outputPath');

    // Attempt path escape outside --root
    const escaped = await send({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: {
        name: 'inspect_pdf',
        arguments: { inputPath: path.join(tmpDir, '..', 'outside.pdf') }
      }
    });
    assert.equal(escaped.result.isError, true);
    assert.equal(escaped.result.structuredContent.error.code, 'PATH_OUTSIDE_ROOT');
  } finally {
    proc.kill();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('HTML semantic markup & WebMCP browser bridge: agent discovery links, valid JSON-LD, and FlippAgent API', async () => {
  const htmlTargets = [
    path.join(ROOT, 'index.html'),
    path.join(ROOT, 'tools/index.html'),
    ...fs
      .readdirSync(path.join(ROOT, 'tools'))
      .filter((d) => fs.statSync(path.join(ROOT, 'tools', d)).isDirectory())
      .map((d) => path.join(ROOT, 'tools', d, 'index.html'))
  ];

  for (const filePath of htmlTargets) {
    const html = fs.readFileSync(filePath, 'utf8');
    const rel = path.relative(ROOT, filePath);
    assert.match(html, /rel="alternate" type="text\/markdown" href="\/llms\.txt"/, `${rel} missing llms.txt link`);
    assert.match(html, /rel="describedby" type="application\/json" href="\/\.well-known\/agent-card\.json"/, `${rel} missing agent-card link`);
    assert.match(html, /agent-bridge\.js\?v=/, `${rel} missing versioned agent-bridge.js`);

    const ldScripts = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/gi)];
    assert.ok(ldScripts.length >= 1, `${rel} should include JSON-LD`);
    for (const m of ldScripts) {
      assert.doesNotThrow(() => JSON.parse(m[1]), `${rel} contains invalid JSON-LD`);
    }
  }

  assert.equal(agentBridge.listTools().length, 15);
  assert.equal(agentBridge.getToolSchema('merge-pdf').mcpName, 'merge_pdf');

  // Verify WebMCP registration with mock document.modelContext
  const registered = [];
  globalThis.window = { location: { pathname: '/' }, PDFLib: {} };
  globalThis.document = {
    readyState: 'complete',
    modelContext: {
      registerTool(def) {
        registered.push(def);
      }
    }
  };
  try {
    await agentBridge.registerWebMcpTools();
    assert.ok(registered.some((t) => t.name === 'merge_pdf'));
    assert.ok(registered.some((t) => t.name === 'inspect_pdf'));
  } finally {
    delete globalThis.window;
    delete globalThis.document;
  }
});
