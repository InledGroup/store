/* Owner statistics page: reads /api/stats/package for one package. */
(() => {
  const root = document.querySelector('[data-stats-pkg]');
  if (!root) return;
  const pkg = root.dataset.statsPkg || '';
  const state = document.getElementById('stats-state');
  const body = document.getElementById('stats-body');
  const periods = [...document.querySelectorAll('[data-days]')];
  let days = 30;

  const $ = (id) => document.getElementById(id);

  const number = (value) => Number(value || 0).toLocaleString('en-GB');

  const countryName = (code) => {
    if (!code || code === '??') return 'Unknown';
    try {
      return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) || code;
    } catch {
      return code;
    }
  };

  const clear = (node) => { while (node.firstChild) node.removeChild(node.firstChild); };

  const message = (text, href, label) => {
    clear(state);
    state.hidden = false;
    state.append(document.createTextNode(text));
    if (href) {
      const link = document.createElement('a');
      link.href = href;
      link.textContent = ` ${label} `;
      link.style.color = 'var(--accent)';
      state.append(link);
    }
  };

  const renderBars = (node, series, label) => {
    clear(node);
    const max = Math.max(1, ...series.map((item) => item.n));
    for (const item of series) {
      const bar = document.createElement('div');
      bar.className = 'bar';
      bar.dataset.zero = item.n ? '0' : '1';
      const height = item.n ? Math.max(3, Math.round((item.n / max) * 100)) : 2;
      bar.style.height = `${height}%`;
      bar.title = `${label(item)}: ${number(item.n)}`;
      node.append(bar);
    }
  };

  const renderRank = (node, rows, nameOf) => {
    clear(node);
    if (!rows.length) {
      const empty = document.createElement('p');
      empty.className = 'hint';
      empty.textContent = 'No downloads in this period yet.';
      node.append(empty);
      return;
    }
    const max = Math.max(1, ...rows.map((row) => row.n));
    for (const row of rows) {
      const line = document.createElement('div');
      line.className = 'rank-row';
      const bar = document.createElement('div');
      bar.className = 'rank-bar';
      const fill = document.createElement('i');
      fill.style.width = `${Math.max(3, Math.round((row.n / max) * 100))}%`;
      const label = document.createElement('span');
      label.textContent = nameOf(row.key);
      bar.append(fill, label);
      const count = document.createElement('span');
      count.className = 'rank-n';
      count.textContent = number(row.n);
      line.append(bar, count);
      node.append(line);
    }
  };

  const render = (data) => {
    state.hidden = true;
    body.hidden = false;

    $('stat-total').textContent = number(data.total);
    $('stat-today').textContent = number(data.today);
    $('stat-country').textContent = data.countries[0]
      ? countryName(data.countries[0].key)
      : '—';
    $('stat-os').textContent = data.os[0]?.key || '—';

    renderBars($('chart-days'), data.series, (item) => item.key);
    renderBars($('chart-hours'), data.hours, (item) => `${item.key.padStart(2, '0')}:00 UTC`);

    renderRank($('list-countries'), data.countries, countryName);
    renderRank($('list-os'), data.os, (key) => key);
    renderRank($('list-browsers'), data.browsers, (key) => key);
    renderRank($('list-versions'), data.versions, (key) => key || 'Unknown');
    renderRank($('list-sources'), data.sources, (key) => {
      if (key === 'web') return 'Web';
      if (key === 'appinstall') return 'AppInstall';
      return 'Other';
    });
  };

  const load = async () => {
    body.hidden = true;
    state.hidden = false;
    state.textContent = 'Loading stats…';
    try {
      const response = await fetch(
        `/api/stats/package?id=${encodeURIComponent(pkg)}&days=${days}`,
        { headers: { Accept: 'application/json' } },
      );
      if (response.status === 401) {
        message('Sign in to see these stats.', '/auth/login?next=/account', 'Sign in');
        return;
      }
      if (response.status === 403) {
        message('Only the package owner can see these stats.');
        return;
      }
      if (response.status === 404) {
        message('This package has no owner linked yet.');
        return;
      }
      if (!response.ok) {
        message('Could not load the stats. Try again later.');
        return;
      }
      render(await response.json());
    } catch {
      message('Could not load the stats. Check your connection.');
    }
  };

  for (const button of periods) {
    button.addEventListener('click', () => {
      days = Number(button.dataset.days) || 30;
      for (const item of periods) item.classList.toggle('is-active', item === button);
      load();
    });
  }

  load();
})();
