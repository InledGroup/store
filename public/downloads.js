/* Refreshes the public download number with the live total from D1. */
(() => {
  const nodes = [...document.querySelectorAll('[data-live-downloads]')];
  if (!nodes.length) return;

  const format = new Intl.NumberFormat('en-US');

  fetch('/api/downloads', { headers: { Accept: 'application/json' } })
    .then((response) => (response.ok ? response.json() : null))
    .then((data) => {
      if (!data || !data.packages) return;
      for (const node of nodes) {
        const entry = data.packages[node.dataset.liveDownloads];
        const total = Number(entry && entry.total);
        if (!Number.isFinite(total) || total <= 0) continue;
        node.textContent = format.format(total);
      }
    })
    .catch(() => {});
})();
