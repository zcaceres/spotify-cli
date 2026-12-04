(() => {
  // Tabbed terminal blocks and command reference tabs
  for (const block of document.querySelectorAll('[data-tabs]')) {
    const buttons = block.querySelectorAll('[data-tab-target]');
    const panels = block.querySelectorAll('[data-tab-panel]');
    const filenameEl = block.querySelector('[data-tab-filename]');

    for (const btn of buttons) {
      btn.addEventListener('click', () => {
        const target = btn.getAttribute('data-tab-target');
        const filename = btn.getAttribute('data-filename');
        for (const b of buttons) {
          const active = b === btn;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-selected', String(active));
        }
        for (const panel of panels) {
          panel.classList.toggle('is-active', panel.getAttribute('data-tab-panel') === target);
        }
        if (filenameEl !== null && filename !== null) {
          filenameEl.textContent = filename;
        }
      });
    }
  }

  // Copy-to-clipboard buttons
  for (const btn of document.querySelectorAll('[data-copy-block]')) {
    const defaultLabel = btn.textContent || 'Copy';
    let resetTimer;
    btn.addEventListener('click', async () => {
      const container = btn.closest('.terminal-block');
      if (!container) return;
      const activePanel = container.querySelector('.terminal-panel.is-active pre') || container.querySelector('pre');
      if (!activePanel) return;
      const text = activePanel.textContent || '';
      try {
        await navigator.clipboard.writeText(text);
        window.clearTimeout(resetTimer);
        btn.textContent = 'Copied!';
        btn.classList.add('is-copied');
        resetTimer = window.setTimeout(() => {
          btn.textContent = defaultLabel;
          btn.classList.remove('is-copied');
        }, 1600);
      } catch {
        // Ignore clipboard errors in restricted contexts
      }
    });
  }

  // Mobile sidebar drawer
  const sidebar = document.getElementById('sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');
  const toggleBtn = document.getElementById('menu-toggle');

  const closeSidebar = () => {
    sidebar?.classList.remove('is-open');
    backdrop?.classList.remove('is-open');
    toggleBtn?.setAttribute('aria-expanded', 'false');
  };

  toggleBtn?.addEventListener('click', () => {
    const open = !sidebar?.classList.contains('is-open');
    sidebar?.classList.toggle('is-open', open);
    backdrop?.classList.toggle('is-open', open);
    toggleBtn.setAttribute('aria-expanded', String(open));
  });

  backdrop?.addEventListener('click', closeSidebar);
  for (const link of document.querySelectorAll('.sidebar-link')) {
    link.addEventListener('click', closeSidebar);
  }

  // Dismissible floating zach.dev statue badge
  const zachBadge = document.getElementById('zach-footer-logo');
  const zachDismiss = document.getElementById('zach-footer-dismiss');
  zachDismiss?.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (zachBadge) zachBadge.hidden = true;
  });

  // Scroll-spy sidebar highlighting
  const sections = Array.from(document.querySelectorAll('[data-section]'));
  const sidebarLinks = Array.from(document.querySelectorAll('.sidebar-link'));

  const setActive = (id) => {
    for (const link of sidebarLinks) {
      link.classList.toggle('is-active', link.getAttribute('href') === `#${id}`);
    }
  };

  if ('IntersectionObserver' in window && sections.length > 0) {
    const visibleSections = new Set();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            visibleSections.add(entry.target);
          } else {
            visibleSections.delete(entry.target);
          }
        }
        const ordered = Array.from(visibleSections).sort(
          (a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top,
        );
        if (ordered[0]?.id) {
          setActive(ordered[0].id);
        }
      },
      { rootMargin: '-84px 0px -65% 0px', threshold: 0 },
    );

    for (const section of sections) {
      observer.observe(section);
    }
  }

  // Live GitHub Releases rendered as flat spec-list rows
  const releasesRoot = document.getElementById('releases-list');
  if (releasesRoot) {
    const REPO = 'zcaceres/spotify-cli';
    const platformLabels = {
      'darwin-arm64': 'macOS ARM64',
      'darwin-x64': 'macOS Intel',
      'linux-x64': 'Linux x64',
      'linux-arm64': 'Linux ARM64',
      'windows-x64': 'Windows x64',
    };

    const labelFor = (name) => {
      for (const [key, label] of Object.entries(platformLabels)) {
        if (name.includes(key)) return label;
      }
      return name;
    };

    const formatDate = (iso) =>
      new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });

    fetch(`https://api.github.com/repos/${REPO}/releases?per_page=5`)
      .then((res) => {
        if (!res.ok) throw new Error(`GitHub API ${res.status}`);
        return res.json();
      })
      .then((releases) => {
        if (!Array.isArray(releases) || releases.length === 0) {
          releasesRoot.innerHTML = `<p class="releases-status">No releases published yet. <a class="footer-link" href="https://github.com/${REPO}/releases" target="_blank" rel="noopener noreferrer">View on GitHub ↗</a></p>`;
          return;
        }
        releasesRoot.textContent = '';
        releases.forEach((rel, index) => {
          const row = document.createElement('div');
          row.className = 'spec-row';

          const key = document.createElement('span');
          key.className = 'spec-key';
          key.textContent = rel.tag_name;
          if (rel.published_at) {
            const dateEl = document.createElement('span');
            dateEl.className = 'release-date-inline';
            dateEl.textContent = formatDate(rel.published_at);
            key.appendChild(dateEl);
          }

          const desc = document.createElement('div');
          desc.className = 'spec-desc';
          if (Array.isArray(rel.assets) && rel.assets.length > 0) {
            const links = document.createElement('div');
            links.className = 'release-links';
            for (const asset of rel.assets) {
              const a = document.createElement('a');
              a.className = 'release-asset-link';
              a.href = asset.browser_download_url;
              a.textContent = `${labelFor(asset.name)} ↓`;
              links.appendChild(a);
            }
            desc.appendChild(links);
          } else {
            desc.textContent = rel.name || rel.tag_name;
          }

          const tag = document.createElement('a');
          tag.className = 'spec-tag footer-link';
          tag.href = rel.html_url;
          tag.target = '_blank';
          tag.rel = 'noopener noreferrer';
          tag.textContent = index === 0 ? 'latest ↗' : 'notes ↗';

          row.append(key, desc, tag);
          releasesRoot.appendChild(row);
        });
      })
      .catch(() => {
        releasesRoot.innerHTML = `<p class="releases-status">Unable to load releases. <a class="footer-link" href="https://github.com/${REPO}/releases" target="_blank" rel="noopener noreferrer">GitHub Releases ↗</a></p>`;
      });
  }
})();
