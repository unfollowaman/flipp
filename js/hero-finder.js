(function () {
  const TOOLS = [
    { name: 'Edit PDF', category: 'Edit & Sign', path: './tools/edit-pdf/', keywords: 'annotate draw highlight text whiteout' },
    { name: 'Compress PDF', category: 'Organize', path: './tools/compress-pdf/', keywords: 'reduce size shrink optimize smaller' },
    { name: 'Merge PDF', category: 'Organize', path: './tools/merge-pdf/', keywords: 'combine join append' },
    { name: 'Split PDF', category: 'Organize', path: './tools/split-pdf/', keywords: 'extract separate cut range' },
    { name: 'PDF to Word', category: 'Convert', path: './tools/pdf-to-word/', keywords: 'docx doc editable document' },
    { name: 'PDF to Text', category: 'Convert', path: './tools/pdf-to-text/', keywords: 'txt ocr extract copy hindi devanagari' },
    { name: 'PDF to PNG', category: 'Convert', path: './tools/pdf-to-png/', keywords: 'image picture export render' },
    { name: 'Images to PDF', category: 'Convert', path: './tools/images-to-pdf/', keywords: 'jpg jpeg png webp photo combine' },
    { name: 'Text to PDF', category: 'Convert', path: './tools/text-to-pdf/', keywords: 'txt write create document' },
    { name: 'Sign PDF', category: 'Edit & Sign', path: './tools/sign-pdf/', keywords: 'signature esign autographs' },
    { name: 'Delete PDF Pages', category: 'Organize', path: './tools/delete-pdf-pages/', keywords: 'remove drop pages trash' },
    { name: 'Rearrange PDF', category: 'Organize', path: './tools/rearrange-pdf/', keywords: 'reorder sort drag organize move' },
    { name: 'Add Watermark', category: 'Edit & Sign', path: './tools/add-watermark/', keywords: 'stamp confidential logo overlay' },
    { name: 'Add Page Numbers', category: 'Edit & Sign', path: './tools/add-page-numbers/', keywords: 'number paginate header footer' },
    { name: 'Protect PDF', category: 'Security', path: './tools/protect-pdf/', keywords: 'lock password encrypt secure' },
    { name: 'Unlock PDF', category: 'Security', path: './tools/unlock-pdf/', keywords: 'remove password decrypt open' }
  ];

  function initHeroFinder() {
    const input = document.getElementById('hero-tool-search');
    const results = document.getElementById('hero-finder-results');
    if (!input || !results) return;

    let currentMatches = [];

    function render(query) {
      const q = (query || '').trim().toLowerCase();
      results.textContent = '';

      if (!q) {
        results.hidden = true;
        currentMatches = [];
        return;
      }

      currentMatches = TOOLS.filter(tool =>
        tool.name.toLowerCase().includes(q) ||
        tool.category.toLowerCase().includes(q) ||
        tool.keywords.includes(q)
      );

      if (currentMatches.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'hero-finder-empty';
        empty.textContent = `No tools match "${query.trim()}".`;
        results.appendChild(empty);
      } else {
        currentMatches.forEach(tool => {
          const link = document.createElement('a');
          link.href = tool.path;
          link.className = 'hero-finder-item';
          link.setAttribute('role', 'option');

          const name = document.createElement('span');
          name.textContent = tool.name;

          const cat = document.createElement('span');
          cat.className = 'hero-finder-item-cat';
          cat.textContent = tool.category;

          link.appendChild(name);
          link.appendChild(cat);
          results.appendChild(link);
        });
      }

      results.hidden = false;
    }

    input.addEventListener('input', () => render(input.value));
    input.addEventListener('focus', () => {
      if (input.value.trim()) render(input.value);
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        results.hidden = true;
        input.blur();
      } else if (e.key === 'Enter' && currentMatches.length > 0) {
        e.preventDefault();
        window.location.href = currentMatches[0].path;
      }
    });

    document.addEventListener('click', (e) => {
      if (!results.hidden && !results.contains(e.target) && e.target !== input) {
        results.hidden = true;
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initHeroFinder);
  } else {
    initHeroFinder();
  }
})();
