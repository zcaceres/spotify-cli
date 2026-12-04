(() => {
  // Tabbed terminal blocks and tabbed command reference panels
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
        if (filenameEl && filename) {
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

  // Scroll-spy active section highlighting
  const sections = Array.from(document.querySelectorAll('[data-section]'));
  const sidebarLinks = Array.from(document.querySelectorAll('.sidebar-link'));
  const topLinks = Array.from(document.querySelectorAll('.topbar-nav-link'));

  const setActive = (id) => {
    for (const link of sidebarLinks) {
      link.classList.toggle('is-active', link.getAttribute('href') === `#${id}`);
    }
    for (const link of topLinks) {
      const target = link.getAttribute('href');
      const active =
        target === `#${id}` ||
        (target === '#overview' && (id === 'overview' || id === 'quickstart' || id === 'auth' || id === 'output')) ||
        (target === '#commands' && id === 'commands') ||
        (target === '#batch' && (id === 'batch' || id === 'cache' || id === 'errors')) ||
        (target === '#releases' && (id === 'releases' || id === 'migration' || id === 'more-projects'));
      link.classList.toggle('is-active', active);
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
      { rootMargin: '-88px 0px -65% 0px', threshold: 0 },
    );

    for (const section of sections) {
      observer.observe(section);
    }
  }

  // Live GitHub Releases loader
  const releasesRoot = document.getElementById('releases-list');
  if (releasesRoot) {
    const REPO = 'zcaceres/spotify-cli';
    const platformLabels = {
      'darwin-arm64': 'macOS (Apple Silicon)',
      'darwin-x64': 'macOS (Intel)',
      'linux-x64': 'Linux (x64)',
      'linux-arm64': 'Linux (ARM64)',
      'windows-x64': 'Windows (x64)',
    };

    const labelFor = (name) => {
      for (const [key, label] of Object.entries(platformLabels)) {
        if (name.includes(key)) return label;
      }
      return name;
    };

    const formatSize = (bytes) => `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    const formatDate = (iso) =>
      new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });

    fetch(`https://api.github.com/repos/${REPO}/releases?per_page=5`)
      .then((res) => {
        if (!res.ok) throw new Error(`GitHub API ${res.status}`);
        return res.json();
      })
      .then((releases) => {
        if (!Array.isArray(releases) || releases.length === 0) {
          releasesRoot.innerHTML = `<p class="releases-status">No published releases yet. <a class="footer-link" href="https://github.com/${REPO}/releases" target="_blank" rel="noopener noreferrer">View on GitHub ↗</a></p>`;
          return;
        }
        releasesRoot.textContent = '';
        releases.forEach((rel, index) => {
          const card = document.createElement('article');
          card.className = `release-entry${index === 0 ? ' is-latest' : ''}`;

          const top = document.createElement('div');
          top.className = 'release-top';

          const name = document.createElement('span');
          name.className = 'release-name';
          name.textContent = rel.name || rel.tag_name;
          if (index === 0 && !rel.prerelease) {
            const badge = document.createElement('span');
            badge.className = 'badge-highlight';
            badge.textContent = 'latest';
            name.appendChild(badge);
          }

          const date = document.createElement('time');
          date.className = 'release-date';
          date.textContent = rel.published_at ? formatDate(rel.published_at) : '';

          top.append(name, date);
          card.appendChild(top);

          if (Array.isArray(rel.assets) && rel.assets.length > 0) {
            const assets = document.createElement('div');
            assets.className = 'release-assets';
            for (const asset of rel.assets) {
              const chip = document.createElement('a');
              chip.className = 'asset-chip';
              chip.href = asset.browser_download_url;
              const lbl = document.createElement('span');
              lbl.textContent = labelFor(asset.name);
              const size = document.createElement('span');
              size.className = 'asset-size';
              size.textContent = formatSize(asset.size);
              chip.append(lbl, size);
              assets.appendChild(chip);
            }
            card.appendChild(assets);
          }

          const link = document.createElement('a');
          link.className = 'release-meta-link';
          link.href = rel.html_url;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          link.textContent = `Release notes on GitHub ↗`;
          card.appendChild(link);

          releasesRoot.appendChild(card);
        });
      })
      .catch(() => {
        releasesRoot.innerHTML = `<p class="releases-status">Unable to load live releases. <a class="footer-link" href="https://github.com/${REPO}/releases" target="_blank" rel="noopener noreferrer">Download from GitHub Releases ↗</a></p>`;
      });
  }
})();
