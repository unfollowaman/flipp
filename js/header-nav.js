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

const TOOL_GROUPS = [
  {
    title: 'Convert',
    ids: ['pdf-to-word', 'pdf-to-text', 'pdf-to-png', 'images-to-pdf', 'text-to-pdf']
  },
  {
    title: 'Organize',
    ids: ['merge-pdf', 'split-pdf', 'compress-pdf', 'delete-pdf-pages', 'rearrange-pdf']
  },
  {
    title: 'Edit & Sign',
    ids: ['edit-pdf', 'sign-pdf', 'add-watermark', 'add-page-numbers']
  },
  {
    title: 'Security',
    ids: ['protect-pdf', 'unlock-pdf']
  }
];

function getToolById(id) {
  return PDF_TOOLS.find(t => t.id === id) || null;
}

function renderToolsDropdownAndDrawer() {
  if (typeof document === 'undefined' || !document.body) return;
  const navbar = document.querySelector('.navbar');
  if (!navbar) return;

  const currentPath = (typeof window !== 'undefined' && window.location)
    ? (window.location.pathname || window.location.href || '')
    : '';
  const currentId = getCurrentToolId(currentPath);
  const rootPrefix = getRootPrefix();

  // ── Desktop grouped "Tools" dropdown ─────────────────────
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
    caret.textContent = '▾';
    toggle.appendChild(toggleLabel);
    toggle.appendChild(caret);

    const dropdown = document.createElement('div');
    dropdown.id = 'header-tools-dropdown';
    dropdown.className = 'header-tools-dropdown';
    dropdown.setAttribute('role', 'region');
    dropdown.setAttribute('aria-label', 'All PDF tools');
    dropdown.hidden = true;

    const grid = document.createElement('div');
    grid.className = 'dropdown-groups-grid';

    TOOL_GROUPS.forEach(group => {
      const col = document.createElement('div');
      col.className = 'dropdown-group';

      const heading = document.createElement('div');
      heading.className = 'dropdown-group-title';
      heading.textContent = group.title;
      col.appendChild(heading);

      const list = document.createElement('div');
      list.className = 'dropdown-group-list';

      group.ids.forEach(id => {
        const tool = getToolById(id);
        if (!tool) return;
        const a = document.createElement('a');
        a.href = rootPrefix + tool.path;
        a.className = 'dropdown-tool-link';
        a.textContent = tool.label;
        if (tool.id === currentId) {
          a.setAttribute('aria-current', 'page');
        }
        list.appendChild(a);
      });

      col.appendChild(list);
      grid.appendChild(col);
    });

    dropdown.appendChild(grid);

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
    blogLink.className = 'dropdown-footer-link';
    blogLink.textContent = 'Blog';
    rightGroup.appendChild(blogLink);

    const aboutLink = document.createElement('a');
    aboutLink.href = rootPrefix + 'about/';
    aboutLink.className = 'dropdown-footer-link';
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

  // ── Mobile Menu Button & Slide-Over Drawer ───────────────
  const navEnd = navbar.querySelector('.nav-end');
  if (navEnd && !document.getElementById('mobile-menu-btn')) {
    const menuBtn = document.createElement('button');
    menuBtn.type = 'button';
    menuBtn.id = 'mobile-menu-btn';
    menuBtn.className = 'mobile-menu-btn';
    menuBtn.setAttribute('aria-label', 'Open navigation menu');
    menuBtn.setAttribute('aria-expanded', 'false');
    menuBtn.setAttribute('aria-controls', 'mobile-nav-drawer');
    menuBtn.textContent = 'Menu ☰';
    navEnd.appendChild(menuBtn);

    const backdrop = document.createElement('div');
    backdrop.id = 'mobile-nav-backdrop';
    backdrop.className = 'mobile-nav-backdrop';
    backdrop.hidden = true;

    const drawer = document.createElement('nav');
    drawer.id = 'mobile-nav-drawer';
    drawer.className = 'mobile-nav-drawer';
    drawer.setAttribute('aria-label', 'Mobile navigation');

    const header = document.createElement('div');
    header.className = 'mobile-drawer-header';

    const title = document.createElement('span');
    title.className = 'mobile-drawer-title';
    title.textContent = 'Flipp Tools';

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'mobile-drawer-close';
    closeBtn.setAttribute('aria-label', 'Close navigation menu');
    closeBtn.textContent = '✕';

    header.appendChild(title);
    header.appendChild(closeBtn);
    drawer.appendChild(header);

    TOOL_GROUPS.forEach(group => {
      const section = document.createElement('div');
      section.className = 'mobile-drawer-group';

      const heading = document.createElement('div');
      heading.className = 'dropdown-group-title';
      heading.textContent = group.title;
      section.appendChild(heading);

      const links = document.createElement('div');
      links.className = 'mobile-drawer-links';

      group.ids.forEach(id => {
        const tool = getToolById(id);
        if (!tool) return;
        const a = document.createElement('a');
        a.href = rootPrefix + tool.path;
        a.className = 'mobile-drawer-link';
        a.textContent = tool.label;
        if (tool.id === currentId) {
          a.setAttribute('aria-current', 'page');
        }
        links.appendChild(a);
      });

      section.appendChild(links);
      drawer.appendChild(section);
    });

    const actions = document.createElement('div');
    actions.className = 'mobile-drawer-actions';

    const drawerLinks = [
      { label: 'All 16 Tools', href: rootPrefix + 'tools/', primary: true },
      { label: 'Blog', href: rootPrefix + 'blog/' },
      { label: 'About Flipp', href: rootPrefix + 'about/' },
      { label: 'Give feedback', href: 'mailto:idontknowaman@gmail.com?subject=Flipp%20Feedback' },
      { label: 'Star on GitHub', href: 'https://github.com/unfollowaman/flipp', external: true }
    ];

    drawerLinks.forEach(item => {
      const a = document.createElement('a');
      a.href = item.href;
      a.className = item.primary
        ? 'mobile-drawer-action mobile-drawer-action--primary'
        : 'mobile-drawer-action';
      if (item.external) {
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
      }
      const lbl = document.createElement('span');
      lbl.textContent = item.label;
      const arr = document.createElement('span');
      arr.setAttribute('aria-hidden', 'true');
      arr.textContent = '→';
      a.appendChild(lbl);
      a.appendChild(arr);
      actions.appendChild(a);
    });

    drawer.appendChild(actions);
    backdrop.appendChild(drawer);
    document.body.appendChild(backdrop);

    const openDrawer = () => {
      backdrop.hidden = false;
      menuBtn.setAttribute('aria-expanded', 'true');
      document.body.style.overflow = 'hidden';
      closeBtn.focus();
    };

    const closeDrawer = () => {
      backdrop.hidden = true;
      menuBtn.setAttribute('aria-expanded', 'false');
      document.body.style.overflow = '';
      menuBtn.focus();
    };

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
    getCurrentToolId,
    getHeaderTools,
    getRootPrefix,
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
