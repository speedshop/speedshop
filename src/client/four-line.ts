const input = document.querySelector<HTMLInputElement>('#four-line-search');
const countEl = document.getElementById('four-line-result-count');
const noResultsEl = document.getElementById('four-line-no-results');

if (input && countEl && noResultsEl) {
  const items = Array.from(document.querySelectorAll<HTMLLIElement>('.four-line-result'));
  const haystack = items.map((item) =>
    `${item.textContent || ''} ${item.dataset.date || ''}`.toLowerCase()
  );

  input.addEventListener('input', () => {
    const q = input.value.toLowerCase().trim();
    let matched = 0;
    for (let i = 0; i < items.length; i += 1) {
      const hide = q.length > 0 && !haystack[i].includes(q);
      items[i].hidden = hide;
      if (!hide) {matched += 1;}
    }
    countEl.textContent = `${matched} result${matched === 1 ? '' : 's'}`;
    noResultsEl.hidden = matched > 0;
  });
}
