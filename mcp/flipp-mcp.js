#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const readline = require('readline');
const engine = require('../lib/agent-pdf-engine.js');

function getRootGuard(argv) {
  const idx = argv.indexOf('--root');
  if (idx !== -1 && argv[idx + 1]) {
    return path.resolve(argv[idx + 1]);
  }
  return null;
}

function resolveSafeLocalPath(rawPath, rootGuard) {
  if (typeof rawPath !== 'string' || !rawPath.trim() || rawPath.includes('\0')) {
    throw new engine.AgentToolError('INVALID_PATH', 'Local file path must be a non-empty valid path string.', 400);
  }
  const resolved = path.resolve(rawPath.trim());
  if (rootGuard && resolved !== rootGuard && !resolved.startsWith(rootGuard + path.sep)) {
    throw new engine.AgentToolError(
      'PATH_OUTSIDE_ROOT',
      'File path escapes configured --root workspace boundary.',
      403
    );
  }
  return resolved;
}

function readLocalFileBase64(rawPath, rootGuard) {
  const resolved = resolveSafeLocalPath(rawPath, rootGuard);
  if (!fs.existsSync(resolved)) {
    throw new engine.AgentToolError('FILE_NOT_FOUND', 'Input file not found: ' + resolved, 404);
  }
  const stat = fs.statSync(resolved);
  if (!stat.isFile()) {
    throw new engine.AgentToolError('INVALID_PATH', 'Input path is not a regular file: ' + resolved, 400);
  }
  if (stat.size > 25 * 1024 * 1024) {
    throw new engine.AgentToolError('FILE_TOO_LARGE', 'File exceeds 25 MB limit: ' + resolved, 413);
  }
  return {
    filename: path.basename(resolved),
    dataBase64: fs.readFileSync(resolved).toString('base64')
  };
}

function getStdioToolDefinitions() {
  return engine.TOOL_DEFINITIONS.map((def) => {
    const props = Object.assign({}, def.inputSchema.properties || {});
    if (props.dataBase64) {
      props.inputPath = {
        type: 'string',
        description: 'Optional local PDF file path (alternative to passing dataBase64).'
      };
    }
    if (props.files) {
      props.inputPaths = {
        type: 'array',
        items: { type: 'string' },
        description: 'Optional array of local PDF file paths (alternative to passing base64 files).'
      };
    }
    if (props.images) {
      props.imagePaths = {
        type: 'array',
        items: { type: 'string' },
        description: 'Optional array of local PNG/JPEG image file paths (alternative to passing base64 images).'
      };
    }
    if (def.id !== 'inspect-pdf') {
      props.outputPath = {
        type: 'string',
        description: 'Optional local output file path (or directory for split-pdf). When set, writes output directly to disk and omits huge base64 from the JSON response.'
      };
    }

    return {
      name: def.mcpName,
      title: def.title,
      description: def.description + ' Runs 100% locally with zero network uploads.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        properties: props
      }
    };
  });
}

async function handleStdioToolCall(toolName, rawArgs, rootGuard) {
  const def = engine.TOOL_DEFINITIONS.find((t) => t.mcpName === toolName || t.id === toolName);
  if (!def) {
    throw new engine.AgentToolError('UNKNOWN_TOOL', 'Unknown MCP tool: ' + toolName, 404);
  }

  const args = Object.assign({}, rawArgs || {});

  if (args.inputPath && !args.dataBase64) {
    const loaded = readLocalFileBase64(args.inputPath, rootGuard);
    args.dataBase64 = loaded.dataBase64;
    if (!args.filename) args.filename = loaded.filename;
  }

  if (Array.isArray(args.inputPaths) && args.inputPaths.length > 0 && !args.files) {
    args.files = args.inputPaths.map((p) => readLocalFileBase64(p, rootGuard));
  }

  if (Array.isArray(args.imagePaths) && args.imagePaths.length > 0 && !args.images) {
    args.images = args.imagePaths.map((p) => readLocalFileBase64(p, rootGuard));
  }

  const result = await engine.executeTool(def.id, args);

  if (args.outputPath && result && result.ok) {
    const outPath = resolveSafeLocalPath(args.outputPath, rootGuard);
    if (Array.isArray(result.outputs) && result.outputs.length > 1) {
      const outDir = path.extname(outPath).toLowerCase() === '.pdf' ? path.dirname(outPath) : outPath;
      fs.mkdirSync(outDir, { recursive: true });
      const written = [];
      for (const item of result.outputs) {
        const dest = resolveSafeLocalPath(path.join(outDir, item.filename), rootGuard);
        fs.writeFileSync(dest, Buffer.from(item.dataBase64, 'base64'));
        written.push({ path: dest, byteLength: item.byteLength, pageRange: item.pageRange });
      }
      return {
        ok: true,
        tool: result.tool,
        writtenFiles: written,
        meta: result.meta
      };
    } else if (result.output && result.output.dataBase64) {
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, Buffer.from(result.output.dataBase64, 'base64'));
      return {
        ok: true,
        tool: result.tool,
        writtenFile: {
          path: outPath,
          byteLength: result.output.byteLength,
          mimeType: result.output.mimeType
        },
        meta: result.meta
      };
    }
  }

  return result;
}

async function processRpcMessage(rpc, rootGuard) {
  if (!rpc || typeof rpc !== 'object' || rpc.jsonrpc !== '2.0' || typeof rpc.method !== 'string') {
    return {
      jsonrpc: '2.0',
      id: rpc && rpc.id !== undefined ? rpc.id : null,
      error: { code: -32600, message: 'Invalid Request' }
    };
  }

  const id = rpc.id !== undefined ? rpc.id : null;
  const method = rpc.method;
  const params = rpc.params && typeof rpc.params === 'object' ? rpc.params : {};

  if (method.startsWith('notifications/')) {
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
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'flipp-pdf-mcp', version: '1.0.0' },
        instructions:
          'Local privacy-first Flipp PDF MCP server. Supports local file paths (inputPath/inputPaths/outputPath) as well as base64 payloads. Zero network uploads.'
      }
    };
  }

  if (method === 'tools/list') {
    return {
      jsonrpc: '2.0',
      id,
      result: { tools: getStdioToolDefinitions() }
    };
  }

  if (method === 'tools/call') {
    try {
      const res = await handleStdioToolCall(params.name, params.arguments || {}, rootGuard);
      return {
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify(res) }],
          structuredContent: res,
          isError: false
        }
      };
    } catch (err) {
      const errObj = {
        ok: false,
        error: {
          code: (err && err.code) || 'TOOL_ERROR',
          message: (err && err.message) || 'Execution error',
          hint: (err && err.hint) || ''
        }
      };
      return {
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify(errObj) }],
          structuredContent: errObj,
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

function startStdioServer(argv = process.argv) {
  const rootGuard = getRootGuard(argv);
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });

  rl.on('line', async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch (_) {
      process.stdout.write(
        JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }) + '\n'
      );
      return;
    }
    const reply = await processRpcMessage(parsed, rootGuard);
    if (reply !== null) {
      process.stdout.write(JSON.stringify(reply) + '\n');
    }
  });
}

if (require.main === module) {
  startStdioServer(process.argv);
}

module.exports = {
  getStdioToolDefinitions,
  handleStdioToolCall,
  processRpcMessage,
  resolveSafeLocalPath
};
