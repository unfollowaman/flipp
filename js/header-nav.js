const PDF_TOOLS = [
  { id: 'merge-pdf', label: 'Merge', path: 'tools/merge-pdf/' },
  { id: 'split-pdf', label: 'Split', path: 'tools/split-pdf/' },
  { id: 'compress-pdf', label: 'Compress', path: 'tools/compress-pdf/' },
  { id: 'pdf-to-png', label: 'PDF to PNG', path: 'tools/pdf-to-png/' },
  { id: 'images-to-pdf', label: 'Images to PDF', path: 'tools/images-to-pdf/' },
  { id: 'sign-pdf', label: 'Sign', path: 'tools/sign-pdf/' },
  { id: 'protect-pdf', label: 'Protect', path: 'tools/protect-pdf/' },
  { id: 'unlock-pdf', label: 'Unlock', path: 'tools/unlock-pdf/' },
  { id: 'pdf-to-word', label: 'PDF to Word', path: 'tools/pdf-to-word/' },
  { id: 'pdf-to-text', label: 'PDF to Text', path: 'tools/pdf-to-text/' },
  { id: 'add-watermark', label: 'Watermark', path: 'tools/add-watermark/' },
  { id: 'delete-pdf-pages', label: 'Delete Pages', path: 'tools/delete-pdf-pages/' },
  { id: 'rearrange-pdf', label: 'Rearrange', path: 'tools/rearrange-pdf/' },
  { id: 'add-page-numbers', label: 'Page Numbers', path: 'tools/add-page-numbers/' },
  { id: 'edit-pdf', label: 'Edit PDF', path: 'tools/edit-pdf/' },
  { id: 'text-to-pdf', label: 'Text to PDF', path: 'tools/text-to-pdf/' }
];

const TOOL_GROUPS = [
  {
    id: 'convert',
    title: 'Convert',
    subtitle: 'Word, PNG, text & images',
    accent: 'var(--yellow)',
    tint: '#fff6b3',
    ids: ['pdf-to-word', 'pdf-to-text', 'pdf-to-png', 'images-to-pdf', 'text-to-pdf']
  },
  {
    id: 'organize',
    title: 'Organize',
    subtitle: 'Merge, split, compress & pages',
    accent: 'var(--mint)',
    tint: '#cff5e2',
    ids: ['merge-pdf', 'split-pdf', 'compress-pdf', 'delete-pdf-pages', 'rearrange-pdf']
  },
  {
    id: 'edit-sign',
    title: 'Edit & Sign',
    subtitle: 'Annotate, watermark & sign',
    accent: 'var(--sky-blue)',
    tint: '#d6effc',
    ids: ['edit-pdf', 'sign-pdf', 'add-watermark', 'add-page-numbers']
  },
  {
    id: 'security',
    title: 'Security',
    subtitle: 'Encrypt or unlock PDFs',
    accent: 'var(--pink)',
    tint: '#fbd6ee',
    ids: ['protect-pdf', 'unlock-pdf']
  }
];

const TOOL_META = {
  'pdf-to-word': {
    desc: 'Convert PDF to editable DOCX',
    keywords: 'docx word document ocr',
    icon: 'document.svg',
    next: ['compress-pdf', 'edit-pdf', 'sign-pdf']
  },
  'pdf-to-text': {
    desc: 'Extract plain text & Hindi OCR',
    keywords: 'txt extract copy ocr',
    icon: 'paste-as-text.svg',
    next: ['text-to-pdf', 'pdf-to-word', 'compress-pdf']
  },
  'pdf-to-png': {
    desc: 'Export pages as PNG images',
    keywords: 'image picture photo export',
    icon: 'image.svg',
    next: ['images-to-pdf', 'split-pdf', 'compress-pdf']
  },
  'images-to-pdf': {
    desc: 'Combine JPG & PNG into PDF',
    keywords: 'jpg png photo combine',
    icon: 'pdf-2.svg',
    next: ['compress-pdf', 'merge-pdf', 'rearrange-pdf']
  },
  'text-to-pdf': {
    desc: 'Turn plain text into a PDF',
    keywords: 'txt write notes',
    icon: 'document.svg',
    next: ['add-page-numbers', 'protect-pdf', 'sign-pdf']
  },
  'merge-pdf': {
    desc: 'Combine multiple PDFs into one',
    keywords: 'combine join append',
    icon: 'merge-horizontal.svg',
    next: ['compress-pdf', 'rearrange-pdf', 'add-page-numbers']
  },
  'split-pdf': {
    desc: 'Extract a range of pages',
    keywords: 'separate extract slice',
    icon: 'split-horizontal.svg',
    next: ['merge-pdf', 'delete-pdf-pages', 'compress-pdf']
  },
  'compress-pdf': {
    desc: 'Shrink file size locally',
    keywords: 'reduce size optimize shrink',
    icon: 'compress.svg',
    next: ['protect-pdf', 'sign-pdf', 'merge-pdf']
  },
  'delete-pdf-pages': {
    desc: 'Remove unwanted PDF pages',
    keywords: 'remove erase trim',
    icon: 'filled-trash.svg',
    next: ['rearrange-pdf', 'compress-pdf', 'split-pdf']
  },
  'rearrange-pdf': {
    desc: 'Drag and reorder pages',
    keywords: 'sort organize move order',
    icon: 'reorder.svg',
    next: ['add-page-numbers', 'compress-pdf', 'merge-pdf']
  },
  'edit-pdf': {
    desc: 'Add text, shapes & markup',
    keywords: 'annotate draw highlight',
    icon: 'document.svg',
    next: ['sign-pdf', 'add-watermark', 'compress-pdf']
  },
  'sign-pdf': {
    desc: 'Draw or type your signature',
    keywords: 'signature esign autograph',
    icon: 'signing-a-document.svg',
    next: ['protect-pdf', 'compress-pdf', 'add-watermark']
  },
  'add-watermark': {
    desc: 'Stamp text or image overlays',
    keywords: 'stamp confidential logo',
    icon: 'rubber-stamp.svg',
    next: ['protect-pdf', 'compress-pdf', 'sign-pdf']
  },
  'add-page-numbers': {
    desc: 'Number pages automatically',
    keywords: 'paginate footer header',
    icon: '1-key.svg',
    next: ['compress-pdf', 'protect-pdf', 'merge-pdf']
  },
  'protect-pdf': {
    desc: 'Encrypt PDF with a password',
    keywords: 'lock password encrypt secure',
    icon: 'lock.svg',
    next: ['compress-pdf', 'sign-pdf', 'unlock-pdf']
  },
  'unlock-pdf': {
    desc: 'Remove password restrictions',
    keywords: 'decrypt unprotect open',
    icon: 'unlock-pdf.svg',
    next: ['edit-pdf', 'merge-pdf', 'compress-pdf']
  }
};

const RECENT_TOOLS_KEY = 'flipp_recent_tools';
const POPULAR_TOOL_IDS = ['merge-pdf', 'compress-pdf', 'split-pdf', 'pdf-to-word', 'images-to-pdf', 'sign-pdf'];

function getCurrentToolId(currentPath = '') {
  if (!currentPath) return null;
  const tool = PDF_TOOLS.find(t =>
    currentPath.includes(`/tools/${t.id}/`) ||
    currentPath.includes(`/tools/${t.id}`) ||
    currentPath.includes(`tools/${t.id}/`) ||
    currentPath.includes(`tools/${t.id}`)
  );
  return tool ? tool.id : null;
}

function getHeaderTools(currentPath = '') {
  const currentId = getCurrentToolId(currentPath);
  return PDF_TOOLS.filter(t => t.id !== currentId).slice(0, 6);
}

function getRootPrefix() {
  if (typeof document === 'undefined') return './';
  const logo = document.querySelector('a.logo');
  if (logo && logo.getAttribute('href')) {
    let href = logo.getAttribute('href');
    if (href.endsWith('index.html')) {
      href = href.replace(/index\.html$/, '');
    }
    if (!href.endsWith('/')) {
      href += '/';
    }
    return href;
  }
  return './';
}

function getToolById(id) {
  return PDF_TOOLS.find(t => t.id === id) || null;
}

function getGroupForTool(toolId) {
  return TOOL_GROUPS.find(g => g.ids.includes(toolId)) || TOOL_GROUPS[0];
}

function readRecentTools() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(RECENT_TOOLS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(id => Boolean(getToolById(id))).slice(0, 4);
  } catch {
    return [];
  }
}

function recordRecentTool(toolId) {
  if (!toolId || !getToolById(toolId)) return;
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const prev = readRecentTools().filter(id => id !== toolId);
    const next = [toolId, ...prev].slice(0, 4);
    window.localStorage.setItem(RECENT_TOOLS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

function getQuickAccessEntries(currentId) {
  const recentIds = readRecentTools().filter(id => id !== currentId);
  const nextIds = currentId && TOOL_META[currentId] && Array.isArray(TOOL_META[currentId].next)
    ? TOOL_META[currentId].next.filter(id => id !== currentId)
    : [];
  const merged = [];
  const seen = new Set();

  const pushId = (id, source) => {
    if (!id || id === currentId || seen.has(id) || !getToolById(id)) return;
    seen.add(id);
    merged.push({ id, source });
  };

  recentIds.forEach(id => pushId(id, 'recent'));
  nextIds.forEach(id => pushId(id, 'next'));
  POPULAR_TOOL_IDS.forEach(id => pushId(id, 'popular'));

  return {
    hasRecents: recentIds.length > 0,
    hasNext: nextIds.length > 0,
    items: merged.slice(0, 4)
  };
}

function searchToolsRanked(rawQuery) {
  const query = String(rawQuery || '').trim().toLowerCase();
  if (!query) return [];
  const tokens = query.split(/\s+/).filter(Boolean);

  const scored = [];
  TOOL_GROUPS.forEach(group => {
    group.ids.forEach(id => {
      const tool = getToolById(id);
      if (!tool) return;
      const meta = TOOL_META[id] || { desc: '', keywords: '' };
      const labelLower = tool.label.toLowerCase();
      const keywordsLower = (meta.keywords || '').toLowerCase();
      const descLower = (meta.desc || '').toLowerCase();
      const groupLower = group.title.toLowerCase();
      const haystack = `${labelLower} ${keywordsLower} ${descLower} ${groupLower}`;

      if (!tokens.every(tok => haystack.includes(tok))) return;

      let score = 0;
      if (labelLower === query) score += 120;
      else if (labelLower.startsWith(query)) score += 90;
      else if (labelLower.includes(query)) score += 65;

      tokens.forEach(tok => {
        if (labelLower.split(/\s+/).some(w => w.startsWith(tok))) score += 25;
        else if (keywordsLower.includes(tok)) score += 18;
        else if (descLower.includes(tok)) score += 8;
        else if (groupLower.includes(tok)) score += 5;
      });

      scored.push({ tool, group, score });
    });
  });

  scored.sort((a, b) => b.score - a.score);
  return scored;
}

function createSvgIcon(paths, size = 18) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2.25');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');

  paths.forEach(def => {
    const el = document.createElementNS(ns, def.tag || 'path');
    Object.keys(def).forEach(attr => {
      if (attr !== 'tag') {
        el.setAttribute(attr, def[attr]);
      }
    });
    svg.appendChild(el);
  });

  return svg;
}

function createToolIconBadge(toolId, rootPrefix, group, sizeClass = '') {
  const meta = TOOL_META[toolId] || {};
  const wrap = document.createElement('span');
  wrap.className = sizeClass ? `nav-tool-icon-box ${sizeClass}` : 'nav-tool-icon-box';
  wrap.style.background = group ? group.tint : 'var(--cream)';
  wrap.setAttribute('aria-hidden', 'true');

  if (meta.icon) {
    const img = document.createElement('img');
    img.src = `${rootPrefix}assets/feature-cards-icons/${meta.icon}`;
    img.alt = '';
    img.width = 20;
    img.height = 20;
    img.loading = 'eager';
    img.decoding = 'async';
    img.className = 'nav-tool-icon-img';
    wrap.appendChild(img);
  }
  return wrap;
}

function renderHeaderToolsNav() {
  if (typeof document === 'undefined') return;
  const navbar = document.querySelector('.navbar');
  if (!navbar) return;

  let container = document.getElementById('header-tools-nav');
  if (!container) {
    container = document.createElement('div');
    container.id = 'header-tools-nav';
    container.className = 'header-tools-nav';
    container.setAttribute('aria-label', 'PDF tool shortcuts');
    const navEnd = navbar.querySelector('.nav-end');
    if (navEnd) {
      navbar.insertBefore(container, navEnd);
    } else {
      navbar.appendChild(container);
    }
  }

  const currentPath = (typeof window !== 'undefined' && window.location)
    ? (window.location.pathname || window.location.href || '')
    : '';

  const rootPrefix = getRootPrefix();
  const toolsToShow = getHeaderTools(currentPath);

  container.textContent = '';
  toolsToShow.forEach(tool => {
    const a = document.createElement('a');
    a.href = rootPrefix + tool.path;
    a.className = 'header-tool-shortcut';
    a.textContent = tool.label;
    container.appendChild(a);
  });
}

function buildToolRow(tool, rootPrefix, currentId, group, showCategory) {
  const meta = TOOL_META[tool.id] || { desc: '' };
  const a = document.createElement('a');
  a.href = rootPrefix + tool.path;
  a.className = 'mobile-tool-row';
  if (tool.id === currentId) {
    a.setAttribute('aria-current', 'page');
  }

  a.appendChild(createToolIconBadge(tool.id, rootPrefix, group));

  const textWrap = document.createElement('div');
  textWrap.className = 'mobile-tool-row-text';

  const titleRow = document.createElement('div');
  titleRow.className = 'mobile-tool-row-title-line';

  const name = document.createElement('span');
  name.className = 'mobile-tool-row-name';
  name.textContent = tool.label;
  titleRow.appendChild(name);

  if (showCategory && group) {
    const sep = document.createElement('span');
    sep.className = 'mobile-tool-row-cat';
    sep.textContent = `· ${group.title}`;
    titleRow.appendChild(sep);
  } else if (tool.id === currentId) {
    const currentTag = document.createElement('span');
    currentTag.className = 'mobile-tool-row-current';
    currentTag.textContent = '· Active';
    titleRow.appendChild(currentTag);
  }

  textWrap.appendChild(titleRow);

  if (meta.desc) {
    const desc = document.createElement('div');
    desc.className = 'mobile-tool-row-desc';
    desc.textContent = meta.desc;
    textWrap.appendChild(desc);
  }

  const arrow = document.createElement('span');
  arrow.className = 'mobile-tool-row-arrow';
  arrow.setAttribute('aria-hidden', 'true');
  arrow.appendChild(createSvgIcon([{ d: 'M5 12h14' }, { d: 'm13 6 6 6-6 6' }], 16));

  a.appendChild(textWrap);
  a.appendChild(arrow);
  return a;
}

function buildQuickTile(entry, rootPrefix) {
  const tool = getToolById(entry.id);
  const group = getGroupForTool(entry.id);
  const a = document.createElement('a');
  a.href = rootPrefix + tool.path;
  a.className = 'mobile-quick-tile';

  a.appendChild(createToolIconBadge(tool.id, rootPrefix, group, 'nav-tool-icon-box--sm'));

  const text = document.createElement('div');
  text.className = 'mobile-quick-tile-text';

  const label = document.createElement('span');
  label.className = 'mobile-quick-tile-name';
  label.textContent = tool.label;

  const sub = document.createElement('span');
  sub.className = 'mobile-quick-tile-sub';
  sub.textContent = entry.source === 'recent'
    ? 'Recent'
    : entry.source === 'next'
      ? 'Suggested'
      : group.title;

  text.appendChild(label);
  text.appendChild(sub);
  a.appendChild(text);
  return a;
}

function renderToolsDropdownAndDrawer() {
  if (typeof document === 'undefined' || !document.body) return;
  const navbar = document.querySelector('.navbar');
  if (!navbar) return;

  const currentPath = (typeof window !== 'undefined' && window.location)
    ? (window.location.pathname || window.location.href || '')
    : '';
  const currentId = getCurrentToolId(currentPath);
  if (currentId) {
    recordRecentTool(currentId);
  }
  const currentTool = currentId ? getToolById(currentId) : null;
  const rootPrefix = getRootPrefix();

  // ── Desktop grouped "All Tools" dropdown ─────────────────
  if (!document.getElementById('header-tools-menu-wrap')) {
    const wrap = document.createElement('div');
    wrap.id = 'header-tools-menu-wrap';
    wrap.className = 'header-tools-menu-wrap';

    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.id = 'header-tools-toggle';
    toggle.className = 'header-tools-toggle';
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-controls', 'header-tools-dropdown');
    toggle.setAttribute('aria-haspopup', 'true');

    const toggleLabel = document.createElement('span');
    toggleLabel.textContent = 'All Tools';
    const caret = document.createElement('span');
    caret.className = 'header-tools-caret';
    caret.setAttribute('aria-hidden', 'true');
    caret.appendChild(createSvgIcon([{ d: 'm6 9 6 6 6-6' }], 14));
    toggle.appendChild(toggleLabel);
    toggle.appendChild(caret);

    const dropdown = document.createElement('div');
    dropdown.id = 'header-tools-dropdown';
    dropdown.className = 'header-tools-dropdown';
    dropdown.setAttribute('role', 'region');
    dropdown.setAttribute('aria-label', 'All PDF tools');
    dropdown.hidden = true;

    // Desktop quick-filter bar
    const deskSearchBox = document.createElement('div');
    deskSearchBox.className = 'dropdown-search-box';
    const deskSearchIcon = document.createElement('span');
    deskSearchIcon.className = 'dropdown-search-icon';
    deskSearchIcon.setAttribute('aria-hidden', 'true');
    deskSearchIcon.appendChild(
      createSvgIcon([{ tag: 'circle', cx: '11', cy: '11', r: '7' }, { d: 'm20 20-3.5-3.5' }], 15)
    );
    const deskSearchInput = document.createElement('input');
    deskSearchInput.type = 'search';
    deskSearchInput.id = 'dropdown-tools-search';
    deskSearchInput.className = 'dropdown-search-input';
    deskSearchInput.placeholder = 'Quick find any tool… (press Enter to open)';
    deskSearchInput.setAttribute('aria-label', 'Filter PDF tools');
    deskSearchInput.setAttribute('autocomplete', 'off');
    deskSearchBox.appendChild(deskSearchIcon);
    deskSearchBox.appendChild(deskSearchInput);
    dropdown.appendChild(deskSearchBox);

    const grid = document.createElement('div');
    grid.className = 'dropdown-groups-grid';

    TOOL_GROUPS.forEach(group => {
      const col = document.createElement('div');
      col.className = 'dropdown-group';

      const heading = document.createElement('div');
      heading.className = 'dropdown-group-title';

      const swatch = document.createElement('span');
      swatch.className = 'dropdown-group-swatch';
      swatch.style.background = group.accent;
      swatch.setAttribute('aria-hidden', 'true');
      heading.appendChild(swatch);

      const headingText = document.createElement('span');
      headingText.textContent = group.title;
      heading.appendChild(headingText);

      col.appendChild(heading);

      const list = document.createElement('div');
      list.className = 'dropdown-group-list';

      group.ids.forEach(id => {
        const tool = getToolById(id);
        if (!tool) return;
        const a = document.createElement('a');
        a.href = rootPrefix + tool.path;
        a.className = 'dropdown-tool-link';
        if (tool.id === currentId) {
          a.setAttribute('aria-current', 'page');
        }
        a.appendChild(createToolIconBadge(tool.id, rootPrefix, group, 'nav-tool-icon-box--xs'));
        const lbl = document.createElement('span');
        lbl.textContent = tool.label;
        a.appendChild(lbl);
        list.appendChild(a);
      });

      col.appendChild(list);
      grid.appendChild(col);
    });

    dropdown.appendChild(grid);

    const deskSearchResults = document.createElement('div');
    deskSearchResults.className = 'dropdown-search-results';
    deskSearchResults.hidden = true;
    dropdown.appendChild(deskSearchResults);

    const updateDesktopFilter = () => {
      const query = deskSearchInput.value.trim();
      if (!query) {
        grid.hidden = false;
        deskSearchResults.hidden = true;
        deskSearchResults.textContent = '';
        return;
      }

      grid.hidden = true;
      deskSearchResults.hidden = false;
      deskSearchResults.textContent = '';

      const matches = searchToolsRanked(query);
      if (matches.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'dropdown-search-empty';
        empty.textContent = `No tools match "${query}".`;
        deskSearchResults.appendChild(empty);
        return;
      }

      matches.slice(0, 6).forEach(({ tool, group }, index) => {
        const row = buildToolRow(tool, rootPrefix, currentId, group, true);
        if (index === 0) row.classList.add('is-highlighted');
        deskSearchResults.appendChild(row);
      });
    };

    deskSearchInput.addEventListener('input', updateDesktopFilter);
    deskSearchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const topLink = deskSearchResults.querySelector('.mobile-tool-row');
        if (topLink && topLink.href) {
          e.preventDefault();
          if (typeof window !== 'undefined' && window.location) {
            window.location.href = topLink.href;
          }
        }
      }
    });

    const footer = document.createElement('div');
    footer.className = 'dropdown-footer-links';

    const leftGroup = document.createElement('div');
    leftGroup.className = 'dropdown-footer-group';

    const allToolsLink = document.createElement('a');
    allToolsLink.href = rootPrefix + 'tools/';
    allToolsLink.className = 'dropdown-footer-link';
    allToolsLink.textContent = 'View all 16 tools →';
    leftGroup.appendChild(allToolsLink);

    const rightGroup = document.createElement('div');
    rightGroup.className = 'dropdown-footer-group';

    const blogLink = document.createElement('a');
    blogLink.href = rootPrefix + 'blog/';
    blogLink.className = 'dropdown-footer-link dropdown-footer-link--quiet';
    blogLink.textContent = 'PDF Guides';
    rightGroup.appendChild(blogLink);

    const sep = document.createElement('span');
    sep.className = 'dropdown-footer-sep';
    sep.setAttribute('aria-hidden', 'true');
    sep.textContent = '·';
    rightGroup.appendChild(sep);

    const aboutLink = document.createElement('a');
    aboutLink.href = rootPrefix + 'about/';
    aboutLink.className = 'dropdown-footer-link dropdown-footer-link--quiet';
    aboutLink.textContent = 'About';
    rightGroup.appendChild(aboutLink);

    footer.appendChild(leftGroup);
    footer.appendChild(rightGroup);
    dropdown.appendChild(footer);

    wrap.appendChild(toggle);
    wrap.appendChild(dropdown);

    const toolsNav = document.getElementById('header-tools-nav');
    const navEnd = navbar.querySelector('.nav-end');
    if (toolsNav && toolsNav.parentNode === navbar) {
      navbar.insertBefore(wrap, toolsNav);
    } else if (navEnd) {
      navbar.insertBefore(wrap, navEnd);
    } else {
      navbar.appendChild(wrap);
    }

    const closeDropdown = () => {
      dropdown.hidden = true;
      toggle.setAttribute('aria-expanded', 'false');
    };

    toggle.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = dropdown.hidden;
      dropdown.hidden = !willOpen;
      toggle.setAttribute('aria-expanded', String(willOpen));
      if (willOpen) {
        deskSearchInput.value = '';
        updateDesktopFilter();
        setTimeout(() => deskSearchInput.focus(), 20);
      }
    });

    document.addEventListener('click', (e) => {
      if (!dropdown.hidden && !wrap.contains(e.target)) {
        closeDropdown();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !dropdown.hidden) {
        closeDropdown();
        toggle.focus();
      }
    });
  }

  // ── Mobile Menu Button & Floating Bottom Sheet ───────────
  const navEnd = navbar.querySelector('.nav-end');
  if (navEnd && !document.getElementById('mobile-menu-btn')) {
    const menuBtn = document.createElement('button');
    menuBtn.type = 'button';
    menuBtn.id = 'mobile-menu-btn';
    menuBtn.className = 'mobile-menu-btn';
    menuBtn.setAttribute('aria-label', 'Open navigation menu');
    menuBtn.setAttribute('aria-expanded', 'false');
    menuBtn.setAttribute('aria-controls', 'mobile-nav-drawer');
    menuBtn.setAttribute('aria-haspopup', 'dialog');

    const menuIcon = createSvgIcon(
      [{ d: 'M4 7h16' }, { d: 'M4 12h16' }, { d: 'M4 17h16' }],
      16
    );
    const menuText = document.createElement('span');
    menuText.textContent = 'Menu';
    menuBtn.appendChild(menuIcon);
    menuBtn.appendChild(menuText);
    navEnd.appendChild(menuBtn);

    const backdrop = document.createElement('div');
    backdrop.id = 'mobile-nav-backdrop';
    backdrop.className = 'mobile-nav-backdrop';
    backdrop.hidden = true;

    const drawer = document.createElement('div');
    drawer.id = 'mobile-nav-drawer';
    drawer.className = 'mobile-nav-drawer';
    drawer.setAttribute('role', 'dialog');
    drawer.setAttribute('aria-modal', 'true');
    drawer.setAttribute('aria-label', 'Navigation menu');

    // Sheet Drag Handle + Header
    const sheetTop = document.createElement('div');
    sheetTop.className = 'mobile-drawer-top';

    const handleBar = document.createElement('div');
    handleBar.className = 'mobile-drawer-handle';
    handleBar.setAttribute('aria-hidden', 'true');
    sheetTop.appendChild(handleBar);

    const header = document.createElement('div');
    header.className = 'mobile-drawer-header';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'mobile-drawer-brand-wrap';

    const brand = document.createElement('a');
    brand.href = rootPrefix;
    brand.className = 'mobile-drawer-brand';
    brand.textContent = 'Flipp';

    const sep = document.createElement('span');
    sep.className = 'mobile-drawer-brand-sep';
    sep.setAttribute('aria-hidden', 'true');
    sep.textContent = '·';

    const title = document.createElement('span');
    title.className = 'mobile-drawer-title';
    title.textContent = currentTool ? `On ${currentTool.label}` : 'All 16 PDF tools';

    titleWrap.appendChild(brand);
    titleWrap.appendChild(sep);
    titleWrap.appendChild(title);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'mobile-drawer-close';
    closeBtn.setAttribute('aria-label', 'Close navigation menu');
    closeBtn.appendChild(createSvgIcon([{ d: 'M18 6 6 18' }, { d: 'm6 6 12 12' }], 18));

    header.appendChild(titleWrap);
    header.appendChild(closeBtn);
    sheetTop.appendChild(header);
    drawer.appendChild(sheetTop);

    // Search Input (Ranked + Keyboard Navigable)
    const searchSection = document.createElement('div');
    searchSection.className = 'mobile-drawer-search-wrap';

    const searchBox = document.createElement('div');
    searchBox.className = 'mobile-drawer-search-box';

    const searchIcon = document.createElement('span');
    searchIcon.className = 'mobile-drawer-search-icon';
    searchIcon.setAttribute('aria-hidden', 'true');
    searchIcon.appendChild(
      createSvgIcon(
        [{ tag: 'circle', cx: '11', cy: '11', r: '7' }, { d: 'm20 20-3.5-3.5' }],
        16
      )
    );

    const searchInput = document.createElement('input');
    searchInput.type = 'search';
    searchInput.id = 'mobile-drawer-search';
    searchInput.className = 'mobile-drawer-search-input';
    searchInput.placeholder = 'Search tools (e.g. merge, word, lock)…';
    searchInput.setAttribute('aria-label', 'Search PDF tools');
    searchInput.setAttribute('autocomplete', 'off');
    searchInput.setAttribute('spellcheck', 'false');

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'mobile-drawer-search-clear';
    clearBtn.setAttribute('aria-label', 'Clear search');
    clearBtn.hidden = true;
    clearBtn.appendChild(createSvgIcon([{ d: 'M18 6 6 18' }, { d: 'm6 6 12 12' }], 14));

    searchBox.appendChild(searchIcon);
    searchBox.appendChild(searchInput);
    searchBox.appendChild(clearBtn);
    searchSection.appendChild(searchBox);
    drawer.appendChild(searchSection);

    // Scrollable Sheet Body
    const body = document.createElement('div');
    body.className = 'mobile-drawer-body';

    // Quick Access Section (Recents + Contextual Suggested Next / Top 4)
    const quickWrap = document.createElement('div');
    quickWrap.className = 'mobile-quick-section';

    const quickData = getQuickAccessEntries(currentId);
    const quickLabel = document.createElement('div');
    quickLabel.className = 'mobile-drawer-section-label';
    quickLabel.textContent = quickData.hasRecents
      ? 'Jump back in'
      : quickData.hasNext
        ? 'Suggested next'
        : 'Quick access';
    quickWrap.appendChild(quickLabel);

    const quickGrid = document.createElement('div');
    quickGrid.className = 'mobile-quick-grid';
    quickData.items.forEach(entry => {
      quickGrid.appendChild(buildQuickTile(entry, rootPrefix));
    });
    quickWrap.appendChild(quickGrid);
    body.appendChild(quickWrap);

    // Browse Section with Segmented Category Tabs
    const browseWrap = document.createElement('div');
    browseWrap.className = 'mobile-browse-section';

    const browseLabel = document.createElement('div');
    browseLabel.className = 'mobile-drawer-section-label';
    browseLabel.textContent = 'Browse by category';
    browseWrap.appendChild(browseLabel);

    const tabsWrap = document.createElement('div');
    tabsWrap.className = 'mobile-cat-tabs';
    tabsWrap.setAttribute('role', 'tablist');
    tabsWrap.setAttribute('aria-label', 'Tool categories');

    const panel = document.createElement('div');
    panel.className = 'mobile-cat-panel';
    panel.setAttribute('role', 'tabpanel');

    const activeGroup = currentId ? getGroupForTool(currentId) : TOOL_GROUPS[0];
    let selectedCatId = activeGroup.id;

    const tabDefinitions = TOOL_GROUPS.map(g => ({
      id: g.id,
      label: g.title,
      accent: g.accent
    }));

    const tabButtons = [];

    const renderCategoryPanel = (catId) => {
      selectedCatId = catId;
      tabButtons.forEach(({ id, btn }) => {
        const isSelected = id === catId;
        btn.setAttribute('aria-selected', String(isSelected));
        btn.classList.toggle('is-active', isSelected);
      });

      panel.textContent = '';

      const group = TOOL_GROUPS.find(g => g.id === catId) || TOOL_GROUPS[0];
      const listBox = document.createElement('div');
      listBox.className = 'mobile-tools-surface';
      group.ids.forEach(id => {
        const tool = getToolById(id);
        if (!tool) return;
        listBox.appendChild(buildToolRow(tool, rootPrefix, currentId, group, false));
      });
      panel.appendChild(listBox);
    };

    tabDefinitions.forEach(def => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mobile-cat-tab';
      btn.setAttribute('role', 'tab');
      btn.dataset.catId = def.id;

      if (def.accent) {
        const sw = document.createElement('span');
        sw.className = 'mobile-cat-swatch';
        sw.style.background = def.accent;
        sw.setAttribute('aria-hidden', 'true');
        btn.appendChild(sw);
      }

      const txt = document.createElement('span');
      txt.textContent = def.label;
      btn.appendChild(txt);

      btn.addEventListener('click', () => {
        renderCategoryPanel(def.id);
      });

      tabButtons.push({ id: def.id, btn });
      tabsWrap.appendChild(btn);
    });

    renderCategoryPanel(selectedCatId);

    browseWrap.appendChild(tabsWrap);
    browseWrap.appendChild(panel);
    body.appendChild(browseWrap);

    // Search Results Container
    const searchResultsWrap = document.createElement('div');
    searchResultsWrap.className = 'mobile-search-results';
    searchResultsWrap.hidden = true;
    body.appendChild(searchResultsWrap);

    drawer.appendChild(body);

    let highlightedSearchIdx = -1;

    const updateHighlight = (rows) => {
      rows.forEach((row, idx) => {
        row.classList.toggle('is-highlighted', idx === highlightedSearchIdx);
      });
    };

    const updateSearchResults = () => {
      const rawQuery = searchInput.value;
      const query = rawQuery.trim();
      clearBtn.hidden = rawQuery.length === 0;
      highlightedSearchIdx = -1;

      if (!query) {
        quickWrap.hidden = false;
        browseWrap.hidden = false;
        searchResultsWrap.hidden = true;
        searchResultsWrap.textContent = '';
        return;
      }

      quickWrap.hidden = true;
      browseWrap.hidden = true;
      searchResultsWrap.hidden = false;
      searchResultsWrap.textContent = '';

      const matches = searchToolsRanked(query);

      const countLabel = document.createElement('div');
      countLabel.className = 'mobile-drawer-section-label';
      countLabel.textContent = matches.length === 1
        ? '1 matching tool'
        : `${matches.length} matching tools`;
      searchResultsWrap.appendChild(countLabel);

      if (matches.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'mobile-search-empty';

        const emptyMsg = document.createElement('p');
        emptyMsg.className = 'mobile-search-empty-text';
        emptyMsg.textContent = `No tools match "${query}". Try merge, word, compress, or sign.`;

        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'mobile-search-empty-btn';
        resetBtn.textContent = 'Clear search';
        resetBtn.addEventListener('click', () => {
          searchInput.value = '';
          updateSearchResults();
          searchInput.focus();
        });

        empty.appendChild(emptyMsg);
        empty.appendChild(resetBtn);
        searchResultsWrap.appendChild(empty);
        return;
      }

      const listContainer = document.createElement('div');
      listContainer.className = 'mobile-tools-surface mobile-search-results-list';
      matches.forEach(({ tool, group }, idx) => {
        const row = buildToolRow(tool, rootPrefix, currentId, group, true);
        if (idx === 0) row.classList.add('is-highlighted');
        listContainer.appendChild(row);
      });
      highlightedSearchIdx = 0;
      searchResultsWrap.appendChild(listContainer);
    };

    searchInput.addEventListener('input', updateSearchResults);
    searchInput.addEventListener('keydown', (e) => {
      if (searchResultsWrap.hidden) return;
      const rows = Array.from(searchResultsWrap.querySelectorAll('.mobile-tool-row'));
      if (rows.length === 0) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        highlightedSearchIdx = (highlightedSearchIdx + 1) % rows.length;
        updateHighlight(rows);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        highlightedSearchIdx = (highlightedSearchIdx - 1 + rows.length) % rows.length;
        updateHighlight(rows);
      } else if (e.key === 'Enter') {
        const target = rows[Math.max(0, highlightedSearchIdx)];
        if (target && target.href) {
          e.preventDefault();
          if (typeof window !== 'undefined' && window.location) {
            window.location.href = target.href;
          }
        }
      }
    });

    clearBtn.addEventListener('click', () => {
      searchInput.value = '';
      updateSearchResults();
      searchInput.focus();
    });

    // Sticky Thumb-Zone Footer
    const footer = document.createElement('div');
    footer.className = 'mobile-drawer-footer';

    const primaryCta = document.createElement('a');
    primaryCta.href = rootPrefix + 'tools/';
    primaryCta.className = 'mobile-drawer-all-btn';
    const ctaLabel = document.createElement('span');
    ctaLabel.textContent = 'View all 16 tools';
    const ctaArrow = createSvgIcon([{ d: 'M5 12h14' }, { d: 'm13 6 6 6-6 6' }], 17);
    primaryCta.appendChild(ctaLabel);
    primaryCta.appendChild(ctaArrow);
    footer.appendChild(primaryCta);

    const secondaryNav = document.createElement('div');
    secondaryNav.className = 'mobile-drawer-secondary';

    const secondaryLinks = [
      { label: 'Guides', href: rootPrefix + 'blog/' },
      { label: 'About', href: rootPrefix + 'about/' },
      { label: 'Feedback', href: 'mailto:idontknowaman@gmail.com?subject=Flipp%20Feedback' },
      { label: 'GitHub', href: 'https://github.com/unfollowaman/flipp', external: true }
    ];

    secondaryLinks.forEach((item, idx) => {
      if (idx > 0) {
        const dot = document.createElement('span');
        dot.className = 'mobile-drawer-secondary-sep';
        dot.setAttribute('aria-hidden', 'true');
        dot.textContent = '·';
        secondaryNav.appendChild(dot);
      }
      const a = document.createElement('a');
      a.href = item.href;
      a.className = 'mobile-drawer-secondary-link';
      a.textContent = item.label;
      if (item.external) {
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
      }
      secondaryNav.appendChild(a);
    });

    footer.appendChild(secondaryNav);
    drawer.appendChild(footer);

    backdrop.appendChild(drawer);
    document.body.appendChild(backdrop);

    let closeTimer = null;

    const prefersReducedMotion = () =>
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const openDrawer = () => {
      if (closeTimer) {
        clearTimeout(closeTimer);
        closeTimer = null;
      }
      drawer.style.transform = '';
      backdrop.hidden = false;
      menuBtn.setAttribute('aria-expanded', 'true');
      document.body.style.overflow = 'hidden';

      if (prefersReducedMotion()) {
        backdrop.classList.add('is-open');
      } else if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => {
          backdrop.classList.add('is-open');
        });
      } else {
        backdrop.classList.add('is-open');
      }
      closeBtn.focus();
    };

    const closeDrawer = () => {
      drawer.style.transform = '';
      backdrop.classList.remove('is-open');
      menuBtn.setAttribute('aria-expanded', 'false');
      document.body.style.overflow = '';

      if (prefersReducedMotion()) {
        backdrop.hidden = true;
      } else {
        closeTimer = setTimeout(() => {
          backdrop.hidden = true;
          closeTimer = null;
        }, 180);
      }
      menuBtn.focus();
    };

    // Touch swipe-down to dismiss on sheet handle/header
    let touchStartY = null;
    let touchDeltaY = 0;

    sheetTop.addEventListener('touchstart', (e) => {
      if (!e.touches || e.touches.length !== 1) return;
      touchStartY = e.touches[0].clientY;
      touchDeltaY = 0;
      drawer.style.transition = 'none';
    }, { passive: true });

    sheetTop.addEventListener('touchmove', (e) => {
      if (touchStartY === null || !e.touches || e.touches.length !== 1) return;
      const dy = e.touches[0].clientY - touchStartY;
      if (dy > 0) {
        touchDeltaY = dy;
        drawer.style.transform = `translateY(${Math.min(dy, 260)}px)`;
      }
    }, { passive: true });

    const finishSwipe = () => {
      if (touchStartY === null) return;
      drawer.style.transition = '';
      if (touchDeltaY > 72) {
        closeDrawer();
      } else {
        drawer.style.transform = '';
      }
      touchStartY = null;
      touchDeltaY = 0;
    };

    sheetTop.addEventListener('touchend', finishSwipe, { passive: true });
    sheetTop.addEventListener('touchcancel', finishSwipe, { passive: true });

    // Focus trap inside open dialog
    drawer.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab') return;
      const focusable = Array.from(
        drawer.querySelectorAll('a[href], button:not([disabled]), input:not([disabled])')
      ).filter(el => !el.hidden && el.offsetParent !== null);
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    });

    menuBtn.addEventListener('click', openDrawer);
    closeBtn.addEventListener('click', closeDrawer);
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeDrawer();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !backdrop.hidden) closeDrawer();
    });
  }
}

function initHeaderNav() {
  renderHeaderToolsNav();
  renderToolsDropdownAndDrawer();
}

if (typeof window !== 'undefined') {
  window.FlippHeaderNav = {
    PDF_TOOLS,
    TOOL_GROUPS,
    TOOL_META,
    getCurrentToolId,
    getHeaderTools,
    getRootPrefix,
    searchToolsRanked,
    renderHeaderToolsNav,
    renderToolsDropdownAndDrawer
  };
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initHeaderNav);
  } else {
    initHeaderNav();
  }
}
