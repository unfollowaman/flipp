const fs = require('fs');
const path = require('path');
const express = require('express');
const engine = require('./agent-pdf-engine.js');

const ROOT_DIR = path.resolve(__dirname, '..');

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&mdash;/g, '—')
    .replace(/&ndash;/g, '–')
    .replace(/&nbsp;/g, ' ');
}

function stripTags(html) {
  return decodeHtmlEntities(
    String(html || '')
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
      .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

function htmlPageToMarkdown(html, reqPath) {
  const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
  const descMatch = html.match(/<meta\s+name=["']description["']\s+content=(["'])([\s\S]*?)\1/i);
  const title = titleMatch ? stripTags(titleMatch[1]) : 'Flipp';
  const desc = descMatch ? decodeHtmlEntities(descMatch[2].trim()) : '';

  const bodyOnly = (html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i) || [null, html])[1]
    .replace(/<header\b[^>]*>[\s\S]*?<\/header>/gi, '')
    .replace(/<footer\b[^>]*>[\s\S]*?<\/footer>/gi, '')
    .replace(/<nav\b[^>]*>[\s\S]*?<\/nav>/gi, '');

  const lines = ['# ' + title, ''];
  if (desc) {
    lines.push('> ' + desc, '');
  }

  const blockRegex = /<(h[1-4]|p|li|a)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
  const seen = new Set();
  let m;
  while ((m = blockRegex.exec(bodyOnly)) !== null) {
    const tag = m[1].toLowerCase();
    const attrs = m[2] || '';
    const text = stripTags(m[3]);
    if (!text || text.length < 2) continue;
    if (tag === 'a') {
      const hrefM = attrs.match(/href=(["'])([^"']+)\1/i);
      if (!hrefM || hrefM[2].startsWith('#')) continue;
      const item = '- [' + text + '](' + hrefM[2] + ')';
      if (!seen.has(item)) {
        seen.add(item);
        lines.push(item);
      }
      continue;
    }
    if (seen.has(tag + ':' + text)) continue;
    seen.add(tag + ':' + text);

    if (tag === 'h1') lines.push('# ' + text, '');
    else if (tag === 'h2') lines.push('', '## ' + text, '');
    else if (tag === 'h3' || tag === 'h4') lines.push('', '### ' + text, '');
    else if (tag === 'li') lines.push('- ' + text);
    else lines.push(text, '');
  }

  const toolSlugMatch = String(reqPath || '').match(/^\/tools\/([^/]+)\//);
  if (toolSlugMatch) {
    const toolId = toolSlugMatch[1];
    const def = engine.TOOL_DEFINITIONS.find((t) => t.id === toolId);
    lines.push('', '## Machine Invocation');
    lines.push('- **Browser Agent (WebMCP)**: Available via `document.modelContext` and `window.FlippAgent`.');
    if (def) {
      lines.push('- **REST API**: `POST /api/v1/tools/' + def.id + '`');
      lines.push('- **MCP Tool Name**: `' + def.mcpName + '` via `POST /mcp` or local `npx flipp-pdf-mcp`');
    } else {
      lines.push('- **Browser Execution**: Runs 100% locally in the browser via `window.FlippAgent` / WebMCP.');
    }
  }

  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

function buildOpenApiSpec(baseUrl) {
  const origin = baseUrl || 'https://tryflipp.pages.dev';
  const paths = {
    '/api/v1/tools': {
      get: {
        summary: 'List all available agent-callable PDF tools and JSON Schemas',
        operationId: 'listTools',
        responses: {
          '200': {
            description: 'Catalog of available PDF tools',
            content: {
              'application/json': {
                schema: { type: 'object' }
              }
            }
          }
        }
      }
    }
  };

  for (const tool of engine.TOOL_DEFINITIONS) {
    paths['/api/v1/tools/' + tool.id] = {
      post: {
        summary: tool.title,
        description: tool.description + ' Runs statelessly in memory with zero file storage.',
        operationId: tool.mcpName,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: tool.inputSchema
            }
          }
        },
        responses: {
          '200': {
            description: 'Processed PDF output or inspection metadata',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    ok: { type: 'boolean' },
                    tool: { type: 'string' },
                    output: {
                      type: 'object',
                      properties: {
                        filename: { type: 'string' },
                        mimeType: { type: 'string' },
                        dataBase64: { type: 'string' },
                        byteLength: { type: 'integer' }
                      }
                    },
                    meta: { type: 'object' }
                  }
                }
              }
            }
          },
          '400': { description: 'Invalid input or malformed PDF payload' },
          '413': { description: 'File payload exceeds size limit (25 MB per file / 50 MB total)' }
        }
      }
    };
  }

  return {
    openapi: '3.1.0',
    info: {
      title: 'Flipp PDF Agent API',
      version: '1.0.0',
      description:
        'Stateless, zero-storage HTTP API & Streamable MCP bridge for Flipp PDF utilities. Browser UI remains 100% client-side; remote HTTP calls execute in RAM and never persist files.'
    },
    servers: [{ url: origin }],
    paths: paths
  };
}

function getRequestOrigin(req) {
  const host = req.get('x-forwarded-host') || req.get('host');
  const proto = req.get('x-forwarded-proto') || req.protocol || 'https';
  return host ? proto + '://' + host : 'https://tryflipp.pages.dev';
}

function resolveHtmlFileForRequest(reqPath) {
  const clean = String(reqPath || '/').split('?')[0];
  let rel = clean.replace(/^\/+/, '');
  if (!rel) rel = 'index.html';
  else if (rel.endsWith('/')) rel += 'index.html';
  else if (!rel.endsWith('.html')) rel += '/index.html';

  const resolved = path.resolve(ROOT_DIR, rel);
  if (resolved !== path.join(ROOT_DIR, 'index.html') && !resolved.startsWith(ROOT_DIR + path.sep)) {
    return null;
  }
  if (!fs.existsSync(resolved)) return null;
  return resolved;
}

function setAgentCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept, Mcp-Session-Id');
  res.setHeader('X-Flipp-Processing', 'stateless-in-memory-zero-storage');
}

function createAgentRouter() {
  const router = express.Router();

  // CORS preflight and public CORS headers for agent APIs and discovery endpoints
  router.use(
    ['/mcp', '/api/v1', '/openapi.json', '/llms.txt', '/llms-full.txt', '/ai-plugin.json', '/.well-known'],
    (req, res, next) => {
      setAgentCorsHeaders(res);
      if (req.method === 'OPTIONS') {
        return res.status(204).end();
      }
      next();
    }
  );

  // Explicit safe handlers for /.well-known/* (kept separate from express.static dotfiles:ignore)
  router.get('/.well-known/agent-card.json', (req, res) => {
    const filePath = path.join(ROOT_DIR, '.well-known', 'agent-card.json');
    if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Not found' });
    res.type('application/json; charset=utf-8').sendFile(filePath, { dotfiles: 'allow' });
  });

  router.get('/.well-known/mcp/server-card.json', (req, res) => {
    const filePath = path.join(ROOT_DIR, '.well-known', 'mcp', 'server-card.json');
    if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Not found' });
    res.type('application/json; charset=utf-8').sendFile(filePath, { dotfiles: 'allow' });
  });

  router.get('/.well-known/ai-catalog.json', (req, res) => {
    const filePath = path.join(ROOT_DIR, '.well-known', 'ai-catalog.json');
    if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Not found' });
    res.type('application/json; charset=utf-8').sendFile(filePath, { dotfiles: 'allow' });
  });

  // Dynamic OpenAPI 3.1 schema grounded in current host origin
  router.get('/openapi.json', (req, res) => {
    setAgentCorsHeaders(res);
    res.json(buildOpenApiSpec(getRequestOrigin(req)));
  });

  // REST Tool Catalog
  router.get('/api/v1/tools', (req, res) => {
    setAgentCorsHeaders(res);
    res.json({
      ok: true,
      service: 'flipp-pdf',
      processingModel: 'stateless-in-memory-zero-storage',
      browserWebMcpAvailable: true,
      localStdioMcpCommand: 'npx flipp-pdf-mcp',
      tools: engine.TOOL_DEFINITIONS
    });
  });

  const jsonBodyParser = express.json({ limit: '40mb' });

  // REST Tool Execution Endpoint
  router.post('/api/v1/tools/:toolId', jsonBodyParser, async (req, res) => {
    setAgentCorsHeaders(res);
    try {
      const result = await engine.executeTool(req.params.toolId, req.body || {});
      res.json(result);
    } catch (err) {
      const status = err && err.status ? err.status : 400;
      res.status(status).json({
        ok: false,
        error: {
          code: (err && err.code) || 'TOOL_EXECUTION_ERROR',
          message: (err && err.message) || 'Failed to process PDF tool request.',
          hint: (err && err.hint) || ''
        }
      });
    }
  });

  // Streamable HTTP MCP Endpoint (Discovery / Health)
  router.get('/mcp', (req, res) => {
    setAgentCorsHeaders(res);
    res.json({
      name: 'flipp-pdf',
      version: '1.0.0',
      protocol: 'model-context-protocol',
      transport: 'streamable-http',
      protocolVersion: '2025-03-26',
      processingModel: 'stateless-in-memory-zero-storage',
      toolCount: engine.TOOL_DEFINITIONS.length,
      tools: engine.TOOL_DEFINITIONS.map((t) => ({ name: t.mcpName, description: t.description }))
    });
  });

  // Streamable HTTP MCP Endpoint (JSON-RPC 2.0)
  router.post('/mcp', jsonBodyParser, async (req, res) => {
    setAgentCorsHeaders(res);
    const payload = req.body;
    const isBatch = Array.isArray(payload);
    const requests = isBatch ? payload : [payload];

    async function handleRpc(rpc) {
      if (!rpc || typeof rpc !== 'object' || rpc.jsonrpc !== '2.0' || typeof rpc.method !== 'string') {
        return {
          jsonrpc: '2.0',
          id: rpc && rpc.id !== undefined ? rpc.id : null,
          error: { code: -32600, message: 'Invalid JSON-RPC 2.0 Request' }
        };
      }

      const id = rpc.id !== undefined ? rpc.id : null;
      const method = rpc.method;
      const params = rpc.params && typeof rpc.params === 'object' ? rpc.params : {};

      if (method === 'notifications/initialized' || method.startsWith('notifications/')) {
        return null;
      }

      if (method === 'ping') {
        return { jsonrpc: '2.0', id, result: {} };
      }

      if (method === 'initialize') {
        return {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: '2025-03-26',
            capabilities: {
              tools: { listChanged: false }
            },
            serverInfo: {
              name: 'flipp-pdf',
              version: '1.0.0'
            },
            instructions:
              'Flipp provides stateless in-memory PDF tools (inspect, merge, split, delete pages, rearrange/rotate, compress, watermark, page numbers, text-to-pdf, images-to-pdf, sign, edit, unlock). Pass base64 payloads; output PDFs return as base64.'
          }
        };
      }

      if (method === 'tools/list') {
        return {
          jsonrpc: '2.0',
          id,
          result: {
            tools: engine.TOOL_DEFINITIONS.map((t) => ({
              name: t.mcpName,
              title: t.title,
              description: t.description,
              inputSchema: t.inputSchema
            }))
          }
        };
      }

      if (method === 'tools/call') {
        const toolName = String(params.name || '');
        const toolDef = engine.TOOL_DEFINITIONS.find(
          (t) => t.mcpName === toolName || t.id === toolName
        );
        if (!toolDef) {
          return {
            jsonrpc: '2.0',
            id,
            error: { code: -32602, message: 'Unknown MCP tool: ' + toolName }
          };
        }
        try {
          const out = await engine.executeTool(toolDef.id, params.arguments || {});
          return {
            jsonrpc: '2.0',
            id,
            result: {
              content: [{ type: 'text', text: JSON.stringify(out) }],
              structuredContent: out,
              isError: false
            }
          };
        } catch (err) {
          const errPayload = {
            ok: false,
            error: {
              code: (err && err.code) || 'TOOL_ERROR',
              message: (err && err.message) || 'Tool execution failed',
              hint: (err && err.hint) || ''
            }
          };
          return {
            jsonrpc: '2.0',
            id,
            result: {
              content: [{ type: 'text', text: JSON.stringify(errPayload) }],
              structuredContent: errPayload,
              isError: true
            }
          };
        }
      }

      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: 'Method not found: ' + method }
      };
    }

    const responses = [];
    for (const item of requests) {
      const r = await handleRpc(item);
      if (r !== null) responses.push(r);
    }

    if (responses.length === 0) {
      return res.status(202).end();
    }
    return res.json(isBatch ? responses : responses[0]);
  });

  // Handle JSON body parse / payload too large cleanly on agent endpoints
  router.use(['/mcp', '/api/v1'], (err, req, res, next) => {
    setAgentCorsHeaders(res);
    if (err && err.type === 'entity.too.large') {
      return res.status(413).json({
        ok: false,
        error: {
          code: 'PAYLOAD_TOO_LARGE',
          message: 'Request body exceeds maximum allowed size (40 MB).',
          hint: 'Compress or split files before calling the API.'
        }
      });
    }
    if (err instanceof SyntaxError) {
      return res.status(400).json({
        ok: false,
        error: {
          code: 'INVALID_JSON',
          message: 'Malformed JSON request body.'
        }
      });
    }
    next(err);
  });

  // Content Negotiation (Accept: text/markdown) + Agent Discovery Link Headers on HTML pages
  router.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    if (
      req.path.startsWith('/api/') ||
      req.path.startsWith('/mcp') ||
      req.path.startsWith('/.well-known/') ||
      /\.(?:css|js|png|jpg|jpeg|svg|webp|ico|avif|xml|txt|json|webmanifest|pdf)$/i.test(req.path)
    ) {
      return next();
    }

    const filePath = resolveHtmlFileForRequest(req.path);
    if (!filePath) return next();

    res.setHeader('Vary', 'Accept');
    res.setHeader(
      'Link',
      '</llms.txt>; rel="alternate"; type="text/markdown", </.well-known/agent-card.json>; rel="describedby"; type="application/json", </openapi.json>; rel="service-desc"; type="application/json"'
    );

    const accept = String(req.headers.accept || '').toLowerCase();
    const wantsMarkdown =
      accept.includes('text/markdown') &&
      (!accept.includes('text/html') || accept.indexOf('text/markdown') < accept.indexOf('text/html'));

    if (!wantsMarkdown) return next();

    try {
      const html = fs.readFileSync(filePath, 'utf8');
      const md = htmlPageToMarkdown(html, req.path);
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('X-Content-Source', 'semantic-markdown-negotiation');
      if (req.method === 'HEAD') return res.status(200).end();
      return res.status(200).send(md);
    } catch (_) {
      return next();
    }
  });

  return router;
}

module.exports = {
  createAgentRouter,
  htmlPageToMarkdown,
  buildOpenApiSpec
};
