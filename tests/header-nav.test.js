const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const srcPath = path.join(__dirname, '../js/header-nav.js');
const src = fs.readFileSync(srcPath, 'utf8');

const evaluateCode = `
  ${src}
  return {
    PDF_TOOLS,
    getCurrentToolId,
    getHeaderTools,
    getRootPrefix,
    renderHeaderToolsNav
  };
`;

function createMockDOM(opts = {}) {
  const elements = new Map();

  function getMockElement(tag, id = '', className = '') {
    const attrs = new Map();
    const children = [];
    let innerHTMLVal = '';

    const el = {
      tagName: tag.toUpperCase(),
      id,
      className,
      children,
      getAttribute(name) {
        return attrs.get(name) || null;
      },
      setAttribute(name, val) {
        attrs.set(name, val);
      },
      querySelector(sel) {
        if (sel === '.nav-end') return elements.get('nav-end') || null;
        if (sel === 'a.logo') return elements.get('logo') || null;
        return null;
      },
      querySelectorAll(sel) {
        if (sel === '.header-tool-shortcut') {
          const links = [];
          for (const child of children) {
            if (child.className && child.className.includes('header-tool-shortcut')) {
              links.push(child);
            }
          }
          if (links.length > 0) return links;
          const regex = /<a href="([^"]+)" class="header-tool-shortcut">([^<]+)<\/a>/g;
          let match;
          while ((match = regex.exec(innerHTMLVal)) !== null) {
            links.push({ href: match[1], textContent: match[2] });
          }
          return links;
        }
        return [];
      },
      insertBefore(newChild, refChild) {
        const idx = children.indexOf(refChild);
        if (idx >= 0) children.splice(idx, 0, newChild);
        else children.push(newChild);
        return newChild;
      },
      appendChild(child) {
        children.push(child);
        return child;
      }
    };

    let textContentVal = '';

    Object.defineProperty(el, 'innerHTML', {
      get() { return innerHTMLVal; },
      set(val) { innerHTMLVal = val; }
    });

    Object.defineProperty(el, 'textContent', {
      get() { return textContentVal || innerHTMLVal; },
      set(val) {
        textContentVal = val;
        if (val === '') {
          children.length = 0;
          innerHTMLVal = '';
        }
      }
    });

    Object.defineProperty(el, 'href', {
      get() { return attrs.get('href') || ''; },
      set(val) { attrs.set('href', val); }
    });

    return el;
  }

  const logoEl = getMockElement('a', 'logo-id', 'logo');
  logoEl.setAttribute('href', opts.logoHref || '../../');
  elements.set('logo', logoEl);

  const navEndEl = getMockElement('div', 'nav-end-id', 'nav-end');
  elements.set('nav-end', navEndEl);

  const navbarEl = getMockElement('nav', 'navbar-id', 'navbar');
  navbarEl.children.push(logoEl, navEndEl);
  elements.set('navbar', navbarEl);

  const mockDocument = {
    readyState: 'complete',
    querySelector(sel) {
      if (sel === '.navbar') return elements.get('navbar');
      if (sel === 'a.logo') return elements.get('logo');
      return null;
    },
    getElementById(id) {
      if (id === 'header-tools-nav') return elements.get('header-tools-nav') || null;
      return null;
    },
    createElement(tag) {
      const el = getMockElement(tag);
      if (tag === 'div') {
        elements.set('header-tools-nav', el);
      }
      return el;
    },
    addEventListener() {}
  };

  const mockWindow = {
    location: {
      pathname: opts.pathname || '/tools/merge-pdf/'
    }
  };

  return { mockDocument, mockWindow, elements };
}

test('PDF_TOOLS metadata contains 16 PDF tools with concise labels', () => {
  const fn = new Function(evaluateCode);
  const { PDF_TOOLS } = fn();

  assert.strictEqual(PDF_TOOLS.length, 16);
  assert.strictEqual(PDF_TOOLS.find(t => t.id === 'merge-pdf').label, 'Merge');
  assert.strictEqual(PDF_TOOLS.find(t => t.id === 'split-pdf').label, 'Split');
  assert.strictEqual(PDF_TOOLS.find(t => t.id === 'compress-pdf').label, 'Compress');
  assert.strictEqual(PDF_TOOLS.find(t => t.id === 'pdf-to-png').label, 'PDF to PNG');
  assert.strictEqual(PDF_TOOLS.find(t => t.id === 'sign-pdf').label, 'Sign');
});

test('getCurrentToolId identifies current tool from pathname and handles non-tool pages', () => {
  const fn = new Function(evaluateCode);
  const { getCurrentToolId } = fn();

  assert.strictEqual(getCurrentToolId('/tools/merge-pdf/'), 'merge-pdf');
  assert.strictEqual(getCurrentToolId('/tools/compress-pdf/index.html'), 'compress-pdf');
  assert.strictEqual(getCurrentToolId('/tools/sign-pdf/'), 'sign-pdf');
  assert.strictEqual(getCurrentToolId('/tools/pdf-to-png/'), 'pdf-to-png');
  assert.strictEqual(getCurrentToolId('/'), null);
  assert.strictEqual(getCurrentToolId('/blog/'), null);
});

test('getHeaderTools excludes current page tool and selects top 6 remaining tools', () => {
  const fn = new Function(evaluateCode);
  const { getHeaderTools } = fn();

  const mergeTools = getHeaderTools('/tools/merge-pdf/');
  assert.strictEqual(mergeTools.length, 6);
  assert.strictEqual(mergeTools.some(t => t.id === 'merge-pdf'), false);
  assert.strictEqual(mergeTools[0].id, 'split-pdf');
  assert.strictEqual(mergeTools[1].id, 'compress-pdf');

  const compressTools = getHeaderTools('/tools/compress-pdf/');
  assert.strictEqual(compressTools.length, 6);
  assert.strictEqual(compressTools.some(t => t.id === 'compress-pdf'), false);
  assert.strictEqual(compressTools[0].id, 'merge-pdf');
  assert.strictEqual(compressTools[1].id, 'split-pdf');

  const homeTools = getHeaderTools('/');
  assert.strictEqual(homeTools.length, 6);
  assert.strictEqual(homeTools[0].id, 'merge-pdf');
  assert.strictEqual(homeTools[1].id, 'split-pdf');
});

test('renderHeaderToolsNav creates container and renders 6 shortcuts into DOM', () => {
  const { mockDocument, mockWindow, elements } = createMockDOM({
    logoHref: '../../',
    pathname: '/tools/merge-pdf/'
  });

  const fn = new Function('document', 'window', evaluateCode);
  const { renderHeaderToolsNav } = fn(mockDocument, mockWindow);

  renderHeaderToolsNav();

  const container = elements.get('header-tools-nav');
  assert.notStrictEqual(container, null);
  assert.strictEqual(container.id, 'header-tools-nav');
  assert.strictEqual(container.className, 'header-tools-nav');

  const links = container.querySelectorAll('.header-tool-shortcut');
  assert.strictEqual(links.length, 6);

  assert.strictEqual(links.some(l => l.textContent === 'Merge'), false);
  assert.strictEqual(links[0].textContent, 'Split');
  assert.strictEqual(links[0].href, '../../tools/split-pdf/');
  assert.strictEqual(links[1].textContent, 'Compress');
  assert.strictEqual(links[1].href, '../../tools/compress-pdf/');
});

test('renderHeaderToolsNav safely escapes dynamic text content against XSS', () => {
  const { mockDocument, mockWindow, elements } = createMockDOM({
    logoHref: '../../',
    pathname: '/'
  });

  const modifiedSrc = src.replace(
    /PDF_TOOLS = \[[\s\S]*?\];/,
    `PDF_TOOLS = [{ id: 'malicious', label: '<img src=x onerror=alert(1)>', path: 'tools/malicious/' }];`
  );

  const evalXssCode = `
    ${modifiedSrc}
    return { renderHeaderToolsNav };
  `;

  const fn = new Function('document', 'window', evalXssCode);
  const { renderHeaderToolsNav } = fn(mockDocument, mockWindow);

  renderHeaderToolsNav();

  const container = elements.get('header-tools-nav');
  const links = container.querySelectorAll('.header-tool-shortcut');

  assert.strictEqual(links.length, 1);
  assert.strictEqual(links[0].textContent, '<img src=x onerror=alert(1)>');
  assert.strictEqual(links[0].innerHTML, '');
});

function createDrawerMockDOM(opts = {}) {
  const allElements = [];

  function createEl(tag) {
    const attrs = new Map();
    const listeners = new Map();
    const classes = new Set();
    const children = [];
    let hiddenVal = false;
    let valueVal = '';
    let textContentVal = '';

    const el = {
      tagName: tag.toUpperCase(),
      id: '',
      dataset: {},
      children,
      style: {},
      classList: {
        add(...names) { names.forEach(n => classes.add(n)); },
        remove(...names) { names.forEach(n => classes.delete(n)); },
        toggle(name, force) {
          if (force === undefined) {
            if (classes.has(name)) { classes.delete(name); return false; }
            classes.add(name); return true;
          }
          if (force) classes.add(name);
          else classes.delete(name);
          return force;
        },
        contains(name) { return classes.has(name); }
      },
      get className() { return Array.from(classes).join(' '); },
      set className(val) {
        classes.clear();
        String(val).split(/\s+/).filter(Boolean).forEach(n => classes.add(n));
      },
      get hidden() { return hiddenVal; },
      set hidden(val) { hiddenVal = Boolean(val); },
      get value() { return valueVal; },
      set value(val) { valueVal = String(val); },
      get textContent() { return textContentVal; },
      set textContent(val) {
        textContentVal = String(val);
        if (textContentVal === '') children.length = 0;
      },
      setAttribute(name, val) { attrs.set(name, String(val)); },
      getAttribute(name) { return attrs.has(name) ? attrs.get(name) : null; },
      appendChild(child) {
        child.parentNode = el;
        children.push(child);
        return child;
      },
      insertBefore(newChild, refChild) {
        newChild.parentNode = el;
        const idx = children.indexOf(refChild);
        if (idx >= 0) children.splice(idx, 0, newChild);
        else children.push(newChild);
        return newChild;
      },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      dispatchEvent(type, eventObj = {}) {
        const list = listeners.get(type) || [];
        list.forEach(fn => fn({ target: el, stopPropagation() {}, ...eventObj }));
      },
      focus() {},
      contains(target) {
        if (target === el) return true;
        return children.some(c => c.contains && c.contains(target));
      },
      querySelector(sel) {
        return el.querySelectorAll(sel)[0] || null;
      },
      querySelectorAll(sel) {
        const matches = [];
        const walk = (node) => {
          for (const child of node.children || []) {
            if (sel.startsWith('.') && child.classList && child.classList.contains(sel.slice(1))) {
              matches.push(child);
            } else if (sel === 'a.logo' && child.tagName === 'A' && child.classList.contains('logo')) {
              matches.push(child);
            }
            walk(child);
          }
        };
        walk(el);
        return matches;
      }
    };

    allElements.push(el);
    return el;
  }

  const body = createEl('body');
  const navbar = createEl('nav');
  navbar.className = 'navbar';
  const logo = createEl('a');
  logo.className = 'logo';
  logo.setAttribute('href', opts.logoHref || '../../');
  const navEnd = createEl('div');
  navEnd.className = 'nav-end';
  navbar.appendChild(logo);
  navbar.appendChild(navEnd);
  body.appendChild(navbar);

  const mockDocument = {
    readyState: 'complete',
    body,
    createElement: createEl,
    createElementNS: (_ns, tag) => createEl(tag),
    querySelector(sel) {
      if (sel === '.navbar') return navbar;
      if (sel === 'a.logo') return logo;
      return null;
    },
    getElementById(id) {
      return allElements.find(el => el.id === id) || null;
    },
    addEventListener() {}
  };

  const mockWindow = {
    location: { pathname: opts.pathname || '/' },
    matchMedia: () => ({ matches: true })
  };

  return { mockDocument, mockWindow };
}

test('TOOL_GROUPS and TOOL_META cover all 16 PDF_TOOLS with icons and ranked search', () => {
  const fn = new Function(`
    ${src}
    return { PDF_TOOLS, TOOL_GROUPS, TOOL_META, searchToolsRanked };
  `);
  const { PDF_TOOLS, TOOL_GROUPS, TOOL_META, searchToolsRanked } = fn();

  assert.strictEqual(TOOL_GROUPS.length, 4);
  const groupedIds = TOOL_GROUPS.flatMap(g => g.ids);
  assert.strictEqual(groupedIds.length, 16);
  PDF_TOOLS.forEach(tool => {
    assert.ok(groupedIds.includes(tool.id), `${tool.id} should belong to a category group`);
    assert.ok(TOOL_META[tool.id] && TOOL_META[tool.id].desc, `${tool.id} should have a concise description`);
    assert.ok(TOOL_META[tool.id] && TOOL_META[tool.id].icon, `${tool.id} should have a tool icon`);
  });

  const wordMatches = searchToolsRanked('word');
  assert.strictEqual(wordMatches[0].tool.id, 'pdf-to-word');
});

test('Mobile drawer renders Quick Access tiles, category tabs, and ranked search filtering', () => {
  const { mockDocument, mockWindow } = createDrawerMockDOM({
    logoHref: '../../',
    pathname: '/tools/merge-pdf/'
  });

  const fn = new Function('document', 'window', `
    ${src}
    return { renderToolsDropdownAndDrawer };
  `);
  const { renderToolsDropdownAndDrawer } = fn(mockDocument, mockWindow);
  renderToolsDropdownAndDrawer();

  const drawer = mockDocument.getElementById('mobile-nav-drawer');
  assert.ok(drawer, 'Mobile drawer should be rendered');

  const quickTiles = drawer.querySelectorAll('.mobile-quick-tile');
  assert.strictEqual(quickTiles.length, 4);

  const tabs = drawer.querySelectorAll('.mobile-cat-tab');
  assert.strictEqual(tabs.length, 4);

  // Organize (index 1) should auto-select on /tools/merge-pdf/
  assert.strictEqual(tabs[0].getAttribute('aria-selected'), 'false');
  assert.strictEqual(tabs[1].getAttribute('aria-selected'), 'true');

  // Clicking Convert (index 0) switches panel and updates aria-selected
  tabs[0].dispatchEvent('click');
  assert.strictEqual(tabs[0].getAttribute('aria-selected'), 'true');
  assert.strictEqual(tabs[1].getAttribute('aria-selected'), 'false');

  // Live search hides Quick Access + Browse and displays ranked matches
  const searchInput = mockDocument.getElementById('mobile-drawer-search');
  const quickSection = drawer.querySelector('.mobile-quick-section');
  const browseSection = drawer.querySelector('.mobile-browse-section');
  const searchResults = drawer.querySelector('.mobile-search-results');

  searchInput.value = 'word';
  searchInput.dispatchEvent('input');
  assert.strictEqual(quickSection.hidden, true);
  assert.strictEqual(browseSection.hidden, true);
  assert.strictEqual(searchResults.hidden, false);
  const rows = searchResults.querySelectorAll('.mobile-tool-row');
  assert.strictEqual(rows[0].querySelector('.mobile-tool-row-name').textContent, 'PDF to Word');

  const clearBtn = drawer.querySelector('.mobile-drawer-search-clear');
  clearBtn.dispatchEvent('click');
  assert.strictEqual(searchInput.value, '');
  assert.strictEqual(quickSection.hidden, false);
  assert.strictEqual(browseSection.hidden, false);
  assert.strictEqual(searchResults.hidden, true);
});
