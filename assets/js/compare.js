(() => {
  const limit = 3;
  const storageKey = 'evcarpo.compare';
  const bar = document.querySelector('[data-compare-bar]');
  const selectedList = bar.querySelector('[data-compare-selected]');
  const openLink = bar.querySelector('[data-compare-open]');
  const hint = bar.querySelector('[data-compare-hint]');
  const status = document.querySelector('[data-compare-status]');
  const page = document.querySelector('[data-compare-page]');
  const templates = new Map(
    [...document.querySelectorAll('[data-compare-trim]')].map((trim) => [trim.dataset.compareTrim, trim])
  );
  const models = new Map();
  templates.forEach((trim, key) => {
    const model = modelKey(key);
    if (!models.has(model)) models.set(model, []);
    models.get(model).push([key, trim]);
  });
  const toggles = [...document.querySelectorAll('[data-compare-toggle]')];
  const keys = new URLSearchParams(location.search).getAll('trim');
  let selected = storedSelection();

  function storedSelection() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      if (!Array.isArray(saved)) return [];
      return saved.filter((item, index) => typeof item?.key === 'string'
        && (typeof item.title === 'string' || typeof item.name === 'string') && saved.findIndex((entry) => entry?.key === item.key) === index)
        .slice(0, limit).map(({ key, name, title }) => {
          // Earlier selections stored the trim name after the car title.
          const suffix = ` ${key.slice(key.indexOf(':') + 1)}`;
          return { key, title: title || (name.endsWith(suffix) ? name.slice(0, -suffix.length) : name) };
        });
    } catch {
      return [];
    }
  }

  function availableSelection(key) {
    return templates.has(key) || models.has(key);
  }

  const sharedTrimsMissing = page && keys.some((key) => !availableSelection(key));
  if (page) {
    const requested = keys.length ? keys : selected.map(({ key }) => key);
    selected = [...new Set(requested)].filter(availableSelection).slice(0, limit)
      .map((key) => ({ key, title: models.get(modelKey(key))[0][1].dataset.compareModel }));
  }

  function modelKey(key) {
    return key.split(':', 1)[0];
  }

  function comparisonUrl() {
    const url = new URL(bar.dataset.compareBar, location.href);
    selected.forEach(({ key }) => url.searchParams.append('trim', key));
    return url.href;
  }

  function renderSelection() {
    toggles.forEach((button) => {
      const active = selected.some(({ key }) => modelKey(key) === modelKey(button.dataset.compareToggle));
      button.setAttribute('aria-pressed', String(active));
    });
    selectedList.replaceChildren();
    const cars = new Map(selected.map(({ key, title }) => [modelKey(key), title]));
    [...cars].forEach(([model, title], index) => {
      const item = document.createElement('li');
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = '×';
      remove.setAttribute('aria-label', `Remove ${title} from comparison`);
      remove.addEventListener('click', () => {
        selected = selected.filter(({ key }) => modelKey(key) !== model);
        saveSelection(`${title} removed.`);
        const remaining = selectedList.querySelectorAll('button');
        const focusTarget = remaining[Math.min(index, remaining.length - 1)]
          || toggles.find((button) => button.getClientRects().length && button.dataset.compareToggle === model)
          || document.querySelector('#main-content');
        focusTarget?.focus();
      });
      item.append(title, remove);
      selectedList.append(item);
    });
    bar.hidden = Boolean(page) || selected.length === 0;
    openLink.hidden = Boolean(page) || cars.size < 2;
    openLink.href = comparisonUrl();
    openLink.textContent = `Compare (${cars.size})`;
    hint.textContent = cars.size === 1 ? 'Add another car to compare.' : '';
    if (page) {
      renderTrimOptions();
      renderTable();
      renderFullSpecs();
    }
  }

  function toggleCar(button) {
    const key = button.dataset.compareToggle;
    const title = button.dataset.carTitle;
    const model = modelKey(key);
    if (selected.some((item) => modelKey(item.key) === model)) {
      selected = selected.filter((item) => modelKey(item.key) !== model);
      saveSelection('Car removed.');
    } else if (selected.length < limit) {
      selected.push({ key, title });
      saveSelection(`${title} added.`);
    } else {
      hint.textContent = 'Remove a selection before adding another. You can compare up to 3 trims.';
      status.textContent = hint.textContent;
    }
  }

  function storeSelection() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(selected));
    } catch {
      // The comparison link still carries the current selection.
    }
  }

  function saveSelection(message) {
    status.textContent = `${message} ${selected.length} of ${limit} selected.`;
    storeSelection();
    if (page) {
      history.replaceState(null, '', comparisonUrl());
      page.querySelector('[data-compare-copy-fallback]').hidden = true;
    }
    renderSelection();
  }

  function renderTrimOptions() {
    const container = page.querySelector('[data-compare-trim-options]');
    container.replaceChildren();
    container.hidden = selected.length === 0;
    page.querySelector('[data-compare-empty]').hidden = selected.length !== 0;

    selected.forEach(({ key, title }, index) => {
      const model = modelKey(key);
      const matches = models.get(model);
      const group = document.createElement('div');
      group.className = 'compare-trim-card';
      const image = matches[0][1].content.querySelector('img').cloneNode();
      const titleText = document.createElement('span');
      titleText.className = 'compare-trim-title';
      titleText.textContent = title;
      const field = document.createElement('div');
      field.className = 'compare-trim-field';
      const picker = document.createElement('details');
      picker.className = 'listing-sort compare-trim-picker';
      const summary = document.createElement('summary');
      const trimName = templates.get(key)?.dataset.compareSpec;
      summary.textContent = trimName || 'Choose trim';
      summary.setAttribute('aria-label', `${title}, selection ${index + 1}: ${summary.textContent}`);
      const options = document.createElement('div');
      options.className = 'sort-options';
      options.setAttribute('role', 'group');
      options.setAttribute('aria-label', `${title} trims`);
      matches.forEach(([candidate, trim]) => {
        const option = document.createElement('button');
        option.type = 'button';
        option.textContent = trim.dataset.compareSpec;
        option.setAttribute('aria-pressed', String(candidate === key));
        option.disabled = candidate !== key && selected.some((item) => item.key === candidate);
        option.addEventListener('click', () => {
          selected[index] = { key: candidate, title };
          saveSelection(`Changed trim to ${trim.dataset.compareName}.`);
          container.querySelectorAll('summary')[index].focus();
        });
        options.append(option);
      });
      picker.append(summary, options);
      field.append(titleText, picker);
      group.append(image, field);
      const modelSelections = selected.filter((item) => modelKey(item.key) === model);
      const firstForModel = modelSelections[0].key === key;
      if (firstForModel && selected.length < limit && modelSelections.length < matches.length
        && modelSelections.every((item) => item.key !== model)) {
        const add = document.createElement('button');
        add.type = 'button';
        add.className = 'compare-add-trim';
        add.textContent = 'Add Another Trim';
        add.setAttribute('aria-label', `Add another ${title} trim`);
        add.addEventListener('click', () => {
          selected.push({ key: model, title });
          saveSelection(`Choose another ${title} trim.`);
          container.querySelectorAll('summary')[selected.length - 1].focus();
        });
        field.append(add);
      }
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'compare-remove';
      remove.textContent = '×';
      const selectionName = templates.get(key)?.dataset.compareName || title;
      remove.setAttribute('aria-label', `Remove ${selectionName}`);
      remove.title = 'Remove selection';
      remove.addEventListener('click', () => {
        selected.splice(index, 1);
        saveSelection(`${selectionName} removed.`);
        const next = container.querySelectorAll('summary')[Math.min(index, selected.length - 1)]
          || page.querySelector('.compare-empty a');
        next.focus();
      });
      group.append(remove);
      container.append(group);
    });

    if (selected.length > 0 && selected.length < limit) {
      const addCar = page.querySelector('[data-compare-add-car]').content.querySelector('a').cloneNode(true);
      addCar.addEventListener('click', storeSelection);
      container.append(addCar);
    }
  }

  function renderTable() {
    const scroll = page.querySelector('.compare-scroll');
    const table = scroll.querySelector('table');
    const ready = selected.length >= 2 && selected.every(({ key }) => templates.has(key));
    const pending = page.querySelector('[data-compare-pending]');
    pending.hidden = selected.length !== 1;
    page.querySelector('.compare-results').hidden = !ready;
    const scrollOffset = scroll.scrollLeft;
    table.replaceChildren();
    if (!ready) return;

    const trims = selected.map(({ key }) => templates.get(key).content);
    const differencesOnly = page.querySelector('[data-compare-differences]').checked;
    addTrimHeaders(table, trims);

    const body = table.createTBody();
    const specs = trims.map((trim) => [...trim.querySelectorAll('[data-spec]')]);
    specs[0].forEach((spec, index) => {
      const values = specs.map((fields) => fields[index].textContent.trim());
      if (values.every((value) => !value) || (differencesOnly && new Set(values).size === 1)) return;
      const row = body.insertRow();
      row.classList.toggle('compare-price-row', spec.dataset.spec === 'Price');
      addHeading(row, spec.dataset.spec, 'row');
      values.forEach((value) => { row.insertCell().textContent = value || '—'; });
    });
    scroll.scrollLeft = scrollOffset;
    if (!body.rows.length) {
      const cell = body.insertRow().insertCell();
      cell.colSpan = trims.length + 1;
      cell.textContent = 'No differences in the listed specifications.';
    }
  }

  function renderFullSpecs() {
    const details = page.querySelector('[data-compare-full-specs]');
    if (!details.open || page.querySelector('.compare-results').hidden) return;

    const scroll = details.querySelector('.compare-scroll');
    const scrollOffset = scroll.scrollLeft;
    const table = scroll.querySelector('table');
    const trims = selected.map(({ key }) => templates.get(key).content);
    const groups = new Map();
    const sources = trims.map((trim, index) => {
      const full = trim.querySelector('[data-full-specifications]').content;
      full.querySelectorAll('.detail-spec-group').forEach((group) => {
        const category = group.querySelector('h3').textContent.trim();
        if (!groups.has(category)) groups.set(category, new Map());
        const specs = groups.get(category);
        group.querySelectorAll('dt').forEach((term) => {
          const label = term.textContent.trim();
          if (!specs.has(label)) specs.set(label, Array(trims.length).fill('—'));
          specs.get(label)[index] = term.nextElementSibling.textContent.trim() || '—';
        });
      });
      return full.querySelector('.detail-spec-source a');
    });

    table.replaceChildren();
    addTrimHeaders(table, trims);
    groups.forEach((specs, category) => {
      const body = table.createTBody();
      const heading = addHeading(body.insertRow(), category, 'rowgroup');
      heading.className = 'compare-spec-group-heading';
      heading.colSpan = trims.length + 1;
      specs.forEach((values, label) => {
        const row = body.insertRow();
        addHeading(row, label, 'row');
        values.forEach((value) => { row.insertCell().textContent = value; });
      });
    });

    if (sources.some(Boolean)) {
      const row = table.createTFoot().insertRow();
      addHeading(row, 'Source', 'row');
      sources.forEach((source) => row.insertCell().append(source?.cloneNode(true) || '—'));
    }
    scroll.scrollLeft = scrollOffset;
  }

  function addTrimHeaders(table, trims) {
    const header = table.createTHead().insertRow();
    addHeading(header, 'Specs', 'col');
    trims.forEach((trim) => addHeading(header, trim.querySelector('a').cloneNode(true), 'col'));
  }

  function addHeading(row, content, scope) {
    const heading = document.createElement('th');
    heading.scope = scope;
    heading.append(content);
    row.append(heading);
    return heading;
  }

  document.querySelectorAll('[data-compare-control]').forEach((control) => { control.hidden = false; });
  toggles.forEach((button) => {
    button.addEventListener('click', () => toggleCar(button));
  });

  if (page) {
    document.addEventListener('click', (event) => {
      page.querySelectorAll('.compare-trim-picker[open]').forEach((picker) => {
        if (!picker.contains(event.target)) picker.open = false;
      });
    });
    page.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      const picker = event.target.closest('.compare-trim-picker[open]');
      if (!picker) return;
      picker.open = false;
      picker.querySelector('summary').focus();
    });
    if (sharedTrimsMissing) {
      const notice = document.createElement('p');
      notice.textContent = 'Some trims in this link are no longer available.';
      page.querySelector('h1').after(notice);
    }
    page.querySelector('[data-compare-differences]').addEventListener('change', renderTable);
    page.querySelector('[data-compare-full-specs]').addEventListener('toggle', renderFullSpecs);
    const copy = page.querySelector('[data-compare-copy]');
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(comparisonUrl());
        status.textContent = 'Comparison link copied.';
        copy.textContent = 'Link copied';
        setTimeout(() => { copy.textContent = 'Copy link'; }, 2000);
      } catch {
        const fallback = page.querySelector('[data-compare-copy-fallback]');
        const input = fallback.querySelector('input');
        fallback.hidden = false;
        input.value = comparisonUrl();
        input.select();
        input.focus();
      }
    });
  }

  if (!page) {
    bar.querySelector('[data-compare-clear]').addEventListener('click', () => {
      const returnFocus = toggles.find((button) => button.getClientRects().length
        && button.getAttribute('aria-pressed') === 'true');
      selected = [];
      saveSelection('Comparison cleared.');
      (returnFocus || document.querySelector('#main-content'))?.focus();
    });

    const restoreSelection = () => {
      selected = storedSelection();
      renderSelection();
    };
    window.addEventListener('pageshow', (event) => {
      if (event.persisted) restoreSelection();
    });
    window.addEventListener('storage', (event) => {
      if (event.key === storageKey) restoreSelection();
    });
  }

  renderSelection();
})();
