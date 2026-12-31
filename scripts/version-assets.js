const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SKIP_DIRS = new Set(['node_modules', '.git', 'artifacts', '.aistudio', '.agents', '.jules']);

function getAllHtmlFiles(dir = ROOT, out = []) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) {
        getAllHtmlFiles(path.join(dir, entry.name), out);
      }
    } else if (entry.isFile() && entry.name.endsWith('.html')) {
      out.push(path.join(dir, entry.name));
    }
  }
  return out.sort();
}

function hashBuffer(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex').slice(0, 8);
}

function getLocalImports(absFilePath, visited = new Set()) {
  if (visited.has(absFilePath) || !fs.existsSync(absFilePath)) return visited;
  visited.add(absFilePath);

  if (!absFilePath.endsWith('.js')) return visited;
  const content = fs.readFileSync(absFilePath, 'utf8');
  const importRegex = /(?:import|export)\s+(?:[\s\S]*?\s+from\s+)?["'](\.[^"']+\.js)["']/g;
  let match;
  while ((match = importRegex.exec(content)) !== null) {
    const depPath = path.resolve(path.dirname(absFilePath), match[1]);
    getLocalImports(depPath, visited);
  }
  return visited;
}

const hashCache = new Map();
function getVersionForFile(absPath) {
  if (hashCache.has(absPath)) return hashCache.get(absPath);
  const deps = Array.from(getLocalImports(absPath)).sort();
  const hash = crypto.createHash('sha256');
  for (const dep of deps) {
    hash.update(path.relative(ROOT, dep).replace(/\\/g, '/'));
    hash.update('\0');
    hash.update(fs.readFileSync(dep));
    hash.update('\0');
  }
  const digest = hash.digest('hex').slice(0, 8);
  hashCache.set(absPath, digest);
  return digest;
}

function resolveLocalAsset(htmlFilePath, rawUrl) {
  if (!rawUrl || /^(?:https?:|data:|blob:|\/\/)/i.test(rawUrl)) return null;
  const cleanUrl = rawUrl.split('?')[0].split('#')[0];
  const absPath = cleanUrl.startsWith('/')
    ? path.join(ROOT, cleanUrl.slice(1))
    : path.resolve(path.dirname(htmlFilePath), cleanUrl);

  const relFromRoot = path.relative(ROOT, absPath).replace(/\\/g, '/');
  if (!relFromRoot.startsWith('css/') && !relFromRoot.startsWith('js/')) return null;
  if (!fs.existsSync(absPath)) {
    throw new Error(`Referenced local asset does not exist (${relFromRoot}) in ${path.relative(ROOT, htmlFilePath)}`);
  }
  return { absPath, cleanUrl, relFromRoot };
}

function rewriteAssetRefs(html, htmlFilePath) {
  const referencedModuleDeps = new Map();

  // Rewrite local CSS/JS links (stylesheet, modulepreload, preload)
  let updated = html.replace(/<link\b[^>]*>/gi, (tag) => {
    if (!/\brel=["'](?:stylesheet|modulepreload|preload)["']/i.test(tag)) return tag;
    return tag.replace(/\bhref=(["'])([^"']+)\1/i, (full, quote, rawHref) => {
      const resolved = resolveLocalAsset(htmlFilePath, rawHref);
      if (!resolved) return full;
      const version = getVersionForFile(resolved.absPath);
      return `href=${quote}${resolved.cleanUrl}?v=${version}${quote}`;
    });
  });

  // Rewrite local JS scripts and collect transitive module dependencies
  updated = updated.replace(/<script\b[^>]*\bsrc=(["'])([^"']+)\1[^>]*>/gi, (tag, quote, rawSrc) => {
    const resolved = resolveLocalAsset(htmlFilePath, rawSrc);
    if (!resolved) return tag;
    const version = getVersionForFile(resolved.absPath);

    if (/\btype=["']module["']/i.test(tag)) {
      const deps = getLocalImports(resolved.absPath);
      for (const depAbs of deps) {
        if (depAbs === resolved.absPath) continue;
        const depRel = '/' + path.relative(ROOT, depAbs).replace(/\\/g, '/');
        const depVer = getVersionForFile(depAbs);
        referencedModuleDeps.set(depRel, `${depRel}?v=${depVer}`);
      }
    }

    return tag.replace(
      /\bsrc=(["'])([^"']+)\1/i,
      `src=${quote}${resolved.cleanUrl}?v=${version}${quote}`
    );
  });

  // Remove any previous generated importmap before inserting an up-to-date one if needed
  updated = updated.replace(/\n?[ \t]*<script type="importmap">[\s\S]*?<\/script>/i, '');

  if (referencedModuleDeps.size > 0) {
    const importsObj = {};
    for (const key of Array.from(referencedModuleDeps.keys()).sort()) {
      importsObj[key] = referencedModuleDeps.get(key);
    }
    const importMapTag = `    <script type="importmap">${JSON.stringify({ imports: importsObj })}</script>`;
    if (/<meta\b[^>]*\bname=["']viewport["'][^>]*>/i.test(updated)) {
      updated = updated.replace(/(<meta\b[^>]*\bname=["']viewport["'][^>]*>)/i, `$1\n${importMapTag}`);
    } else {
      updated = updated.replace(/([ \t]*<\/head>)/i, `${importMapTag}\n$1`);
    }
  }

  return updated;
}

function versionAllHtmlFiles() {
  const files = getAllHtmlFiles();
  let modifiedCount = 0;
  for (const filePath of files) {
    const before = fs.readFileSync(filePath, 'utf8');
    const after = rewriteAssetRefs(before, filePath);
    if (after !== before) {
      fs.writeFileSync(filePath, after, 'utf8');
      modifiedCount++;
    }
  }
  return { totalFiles: files.length, modifiedCount };
}

if (require.main === module) {
  const res = versionAllHtmlFiles();
  console.log(`Versioned CSS/JS assets across ${res.totalFiles} HTML files (${res.modifiedCount} updated).`);
}

module.exports = {
  getAllHtmlFiles,
  getVersionForFile,
  resolveLocalAsset,
  rewriteAssetRefs,
  versionAllHtmlFiles,
  hashBuffer
};
