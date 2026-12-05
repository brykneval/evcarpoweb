(() => {
  const FAV_KEY = 'evcarpo_favourites';
  const formatNpr = new Intl.NumberFormat('en-IN');
  const formatLakh = new Intl.NumberFormat('en-NP', { maximumFractionDigits: 2 });
  const els = {
    workspace: document.getElementById('listing-workspace'),
    listingHeading: document.querySelector('#listing-workspace .listing-heading'),
    grid: document.getElementById('vehicle-grid'),
    emptyState: document.getElementById('empty-state'),
    vehicleCountLabel: document.getElementById('vehicle-count-label'),
    vehicleCount: document.getElementById('vehicle-count'),
    favNavCount: document.getElementById('fav-nav-count'),
    favPageCount: document.getElementById('fav-page-count'),
    favBrowseAll: document.getElementById('fav-browse-all'),
    sortControl: document.getElementById('listing-sort'),
    filterPanel: document.getElementById('filter-panel'),
    closeFiltersBtn: document.getElementById('close-filters-btn'),
    activeFilterCount: document.getElementById('active-filter-count'),
    toggleFiltersBtn: document.getElementById('toggle-filters-btn'),
    resetFiltersBtn: document.getElementById('reset-filters-btn'),
    emptyResetBtn: document.getElementById('empty-reset-btn'),
    filterForm: document.getElementById('filter-form'),
  };

  const vehicleIds = new Set(els.favNavCount.dataset.vehicleIds.split(','));
  const specSliders = Array.from(document.querySelectorAll('[data-slider-spec]'), (input) => ({
    input,
    readout: document.getElementById(`${input.dataset.sliderSpec}-readout`),
  }));
  const priceSlider = document.getElementById('price-slider');
  const minimumSliders = specSliders.filter(({ input }) => input !== priceSlider).map(({ input }) => {
    const spec = input.dataset.sliderSpec;
    return { input, key: spec === 'min_price' ? spec : `min_${spec}` };
  });
  const params = new URLSearchParams(window.location.search);
  const defaultHeading = els.listingHeading?.textContent;
  const defaultTitle = document.title;
  const cards = els.grid ? Array.from(els.grid.querySelectorAll('.vehicle-card')) : [];
  const isFavPage = els.grid?.dataset.favouritesOnly === 'true';
  const filterSpecs = new WeakMap();
  let sortedDirection;
  let searchQuery = els.filterForm ? params.get('q') || '' : '';

  const getFavourites = () => {
    try {
      const raw = localStorage.getItem(FAV_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((id) => vehicleIds.has(id)) : [];
    } catch {
      return [];
    }
  };

  const saveFavourites = (ids) => {
    try {
      localStorage.setItem(FAV_KEY, JSON.stringify(ids));
    } catch {
      // Ignore storage errors in restricted environments
    }
  };

  const syncFavouritesUI = () => {
    const favs = new Set(getFavourites());
    if (els.favNavCount) {
      els.favNavCount.hidden = favs.size === 0;
      els.favNavCount.textContent = favs.size ? String(favs.size) : '';
    }
    if (els.favPageCount) els.favPageCount.textContent = String(favs.size);
    if (els.favBrowseAll) els.favBrowseAll.hidden = favs.size === 0;

    document.querySelectorAll('button[data-fav-id]').forEach((btn) => {
      const id = btn.dataset.favId;
      const isFav = favs.has(id);
      btn.setAttribute('aria-pressed', String(isFav));
      btn.classList.toggle('is-active', isFav);
    });
  };

  const toggleFavourite = (id) => {
    if (!id) return;
    const favs = getFavourites();
    const idx = favs.indexOf(id);
    if (idx === -1) {
      favs.push(id);
    } else {
      favs.splice(idx, 1);
    }
    saveFavourites(favs);
    syncFavouritesUI();
    applyFiltersAndSort();
  };

  const getCheckedValues = (name) => {
    if (!els.filterForm) return [];
    return Array.from(
      els.filterForm.querySelectorAll(`input[name="${name}"]:checked`)
    ).map((el) => el.value);
  };

  const searchWords = (value) => value.normalize('NFKD')
    .toLowerCase()
    .replace(/\p{M}/gu, '')
    .match(/\p{L}+|\p{N}+/gu) || [];

  const isOneEditAway = (query, word) => {
    if (Math.abs(query.length - word.length) > 1) return false;

    let index = 0;
    while (index < query.length && query[index] === word[index]) index += 1;
    if (query.length < word.length) return query.slice(index) === word.slice(index + 1);
    if (query.length > word.length) return query.slice(index + 1) === word.slice(index);

    return query.slice(index + 1) === word.slice(index + 1)
      || (query[index] === word[index + 1] && query[index + 1] === word[index]
        && query.slice(index + 2) === word.slice(index + 2));
  };

  const matchesVehicleSearch = (query, vehicle) => {
    const fields = [vehicle.name, vehicle.brand, vehicle.model, vehicle.spec, vehicle.variants]
      .map((field) => searchWords(field || ''));
    if (fields.some((words) => words.join('').includes(query.join('')))) return true;

    const words = fields.flat();
    return query.every((term) => words.some((word) => {
      if (/^\p{N}+$/u.test(term)) return term === word;
      return word.startsWith(term) || (term.length >= 4 && isOneEditAway(term, word));
    }));
  };

  const initSearchSuggestions = () => {
    const input = document.getElementById('vehicle-search');
    const list = document.getElementById('vehicle-search-suggestions');
    if (!input || !list) return;

    const form = input.form;
    const options = Array.from(list.querySelectorAll('[role="option"]'));
    let matches = [];
    let activeIndex = -1;

    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-controls', list.id);
    input.setAttribute('aria-expanded', 'false');

    const selectOption = (index) => {
      matches[activeIndex]?.setAttribute('aria-selected', 'false');
      activeIndex = index;
      const active = matches[activeIndex];
      if (active) {
        active.setAttribute('aria-selected', 'true');
        input.setAttribute('aria-activedescendant', active.id);
      } else {
        input.removeAttribute('aria-activedescendant');
      }
    };

    const setOpen = (open) => {
      list.hidden = !open;
      input.setAttribute('aria-expanded', String(open));
      if (!open) selectOption(-1);
    };

    const showMatches = () => {
      selectOption(-1);
      const query = searchWords(input.value);
      if (!query.length) {
        setOpen(false);
        return;
      }

      const compactQuery = query.join('');
      const startsWithQuery = (option) => Object.values(option.dataset)
        .some((field) => searchWords(field).join('').startsWith(compactQuery));

      matches = options.filter((option) => matchesVehicleSearch(query, option.dataset))
        .sort((first, second) => Number(startsWithQuery(second)) - Number(startsWithQuery(first))
          || first.dataset.name.localeCompare(second.dataset.name))
        .slice(0, 5);

      options.forEach((option) => { option.parentElement.hidden = true; });
      matches.forEach((option) => {
        option.parentElement.hidden = false;
        list.appendChild(option.parentElement);
      });
      setOpen(matches.length > 0);
    };

    input.addEventListener('input', showMatches);
    input.addEventListener('focus', showMatches);
    form.addEventListener('focusout', (event) => {
      if (!form.contains(event.relatedTarget)) setOpen(false);
    });
    document.addEventListener('pointerdown', (event) => {
      if (!form.contains(event.target)) setOpen(false);
    });
    list.addEventListener('mousedown', (event) => event.preventDefault());

    input.addEventListener('keydown', (event) => {
      if (event.isComposing) return;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        if (list.hidden) showMatches();
        if (list.hidden) return;
        event.preventDefault();
        const last = matches.length - 1;
        const next = event.key === 'ArrowDown' ? activeIndex + 1 : activeIndex - 1;
        selectOption(next > last ? 0 : next < 0 ? last : next);
      } else if (event.key === 'Escape' && !list.hidden) {
        event.preventDefault();
        setOpen(false);
      } else if (event.key === 'Enter' && activeIndex >= 0) {
        event.preventDefault();
        matches[activeIndex].click();
      }
    });
  };

  const applyFiltersAndSort = () => {
    if (!els.grid) return;

    const favs = isFavPage ? new Set(getFavourites()) : null;
    const query = searchWords(searchQuery);
    const brands = getCheckedValues('brand');
    const driveTypes = getCheckedValues('drive_type');
    const limits = { clearance: 0, range: 0, torque: 0, min_price: 0, price: Infinity };

    specSliders.forEach(({ input, readout }) => {
      const { sliderSpec, unit } = input.dataset;
      const value = Number(input.value);
      const active = value !== Number(input.defaultValue);
      let label = 'Any';
      let accessibleValue = 'Any';
      if (active) {
        limits[sliderSpec] = value;
        if (unit === 'NPR') {
          label = `${formatLakh.format(value / 100000)} lakh`;
          accessibleValue = `NPR ${formatNpr.format(value)}`;
        } else {
          label = `${value} ${unit}`;
          accessibleValue = label;
        }
      }
      readout.textContent = label;
      if (unit === 'NPR') readout.title = accessibleValue;
      input.setAttribute('aria-valuetext', accessibleValue);
    });
    const specFilterCount = driveTypes.length + Number(limits.clearance > 0)
      + Number(limits.range > 0) + Number(limits.torque > 0) + Number(limits.min_price > 0 || limits.price < Infinity);

    if (els.listingHeading) {
      const isRwd = driveTypes.length === 1 && driveTypes[0] === 'RWD';
      const minPrice = formatLakh.format(limits.min_price / 100000);
      const maxPrice = formatLakh.format(limits.price / 100000);
      let priceLabel = '';
      if (limits.min_price > 0 && limits.price < Infinity) {
        priceLabel = ` priced between ${minPrice}–${maxPrice} lakh`;
      } else if (limits.price < Infinity) {
        priceLabel = ` below ${maxPrice} lakh`;
      } else if (limits.min_price > 0) {
        priceLabel = ` priced from ${minPrice} lakh`;
      }
      const specs = [];
      if (limits.range > 0) specs.push(`range above ${limits.range - 1} km`);
      if (limits.torque > 0) specs.push(`torque above ${limits.torque - 1} Nm`);
      if (limits.clearance > 0) specs.push(`ground clearance above ${limits.clearance - 1} mm`);
      const specLabel = specs.length ? ` with ${specs.join(' and ')}` : '';
      const heading = isRwd || priceLabel || specLabel
        ? `${isRwd ? 'RWD electric' : 'Electric'} cars${priceLabel}${specLabel}`
        : defaultHeading;
      els.listingHeading.textContent = heading;
      document.title = heading === defaultHeading ? defaultTitle : defaultTitle.replace(defaultHeading, heading);
    }

    if (els.activeFilterCount) {
      const count = brands.length + specFilterCount;
      els.activeFilterCount.textContent = String(count);
      els.activeFilterCount.hidden = count === 0;
    }

    let visibleCount = 0;

    cards.forEach((card) => {
      const d = card.dataset;
      let match = true;

      if (isFavPage && !favs.has(d.id)) match = false;
      if (match && brands.length && !brands.includes(d.brand)) match = false;
      if (match && specFilterCount) {
        if (!filterSpecs.has(card)) filterSpecs.set(card, JSON.parse(d.filterSpecs));
        match = filterSpecs.get(card).some((variant) =>
          (!driveTypes.length || driveTypes.includes(variant.drive))
          && (variant.clearance ?? 0) >= limits.clearance
          && (variant.range ?? 0) >= limits.range
          && (variant.torque ?? 0) >= limits.torque
          && (variant.price ?? 0) >= limits.min_price
          && (variant.price ?? Infinity) <= limits.price
        );
      }
      if (match && query.length) match = matchesVehicleSearch(query, d);

      if (card.hidden === match) card.hidden = !match;
      if (match) visibleCount += 1;
    });

    if (els.sortControl) {
      const direction = els.sortControl.querySelector('[aria-pressed="true"]').dataset.sort === 'price-desc' ? -1 : 1;
      if (direction !== sortedDirection) {
        const sortedCards = [...cards].sort((a, b) => {
          const priceA = Number(a.dataset.price);
          const priceB = Number(b.dataset.price);
          return Number(!priceA) - Number(!priceB) || direction * (priceA - priceB);
        });
        if (sortedCards.some((card, index) => card !== cards[index])) {
          els.grid.append(...sortedCards);
          cards.splice(0, cards.length, ...sortedCards);
        }
        sortedDirection = direction;
      }
    }

    if (els.vehicleCount) els.vehicleCount.textContent = String(visibleCount);
    if (els.vehicleCountLabel) els.vehicleCountLabel.textContent = visibleCount === 1 ? 'vehicle' : 'vehicles';
    if (els.emptyState) els.emptyState.hidden = visibleCount > 0;
  };

  const updateCatalogueUrl = () => {
    const url = new URL(window.location.href);
    if (!searchQuery) url.searchParams.delete('q');
    if (priceSlider && priceSlider.value !== priceSlider.defaultValue) {
      url.searchParams.set('max_price', priceSlider.value);
    } else {
      url.searchParams.delete('max_price');
    }
    minimumSliders.forEach(({ input, key }) => {
      if (input.value !== input.defaultValue) {
        url.searchParams.set(key, input.value);
      } else {
        url.searchParams.delete(key);
      }
    });
    url.searchParams.delete('drive_type');
    getCheckedValues('drive_type').forEach((drive) => url.searchParams.append('drive_type', drive));
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url);
  };

  const resetFilters = () => {
    if (els.filterForm) els.filterForm.reset();
    searchQuery = '';
    updateCatalogueUrl();
    applyFiltersAndSort();
  };

  const initVariantPicker = () => {
    const options = document.querySelector('[data-variant-options]');
    if (!options) return;

    const overview = options.closest('.detail-overview');
    const detail = overview.closest('.vehicle-detail');
    const variantContent = detail.querySelectorAll('[data-variant-index]');
    const limitedColours = detail.querySelectorAll('[data-colour-variants]');
    const showSelectedVariant = () => {
      const selected = options.querySelector('input:checked');
      variantContent.forEach((item) => {
        item.hidden = item.dataset.variantIndex !== selected.value;
      });
      limitedColours.forEach((colour) => {
        colour.hidden = !colour.dataset.colourVariants.split(' ').includes(selected.value);
      });
    };

    showSelectedVariant();
    overview.querySelector('[data-default-variant]').hidden = true;
    options.hidden = false;
    options.addEventListener('change', showSelectedVariant);
    window.addEventListener('pageshow', showSelectedVariant);
  };

  const initEvents = () => {
    const galleryImage = document.getElementById('detail-gallery-image');
    const galleryVideo = document.getElementById('detail-gallery-video');
    const videoCredit = document.getElementById('detail-video-credit');
    const videoButton = document.querySelector('[data-gallery-video]');
    const thumbnails = Array.from(document.querySelectorAll('.detail-gallery button[data-gallery-src]'));

    thumbnails.forEach((thumbnail) => {
      thumbnail.addEventListener('click', () => {
        if (galleryVideo) {
          galleryVideo.replaceChildren();
          galleryVideo.hidden = true;
          videoCredit.hidden = true;
          videoButton.setAttribute('aria-pressed', 'false');
        }
        galleryImage.hidden = false;
        galleryImage.src = thumbnail.dataset.gallerySrc;
        galleryImage.alt = thumbnail.dataset.galleryAlt;
        thumbnails.forEach((button) => {
          button.setAttribute('aria-pressed', String(button === thumbnail));
        });
      });
    });

    if (videoButton) {
      videoCredit.hidden = true;
      videoButton.hidden = false;
      videoButton.addEventListener('click', () => {
        if (!galleryVideo.hidden) return;

        const player = document.createElement('iframe');
        player.src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(videoButton.dataset.galleryVideo);
        player.title = document.querySelector('.detail-header h1').textContent.trim() + ' video';
        player.referrerPolicy = 'strict-origin-when-cross-origin';
        player.allowFullscreen = true;
        galleryVideo.append(player);
        galleryVideo.hidden = false;
        videoCredit.hidden = false;
        galleryImage.hidden = true;
        videoButton.setAttribute('aria-pressed', 'true');
        thumbnails.forEach((thumbnail) => thumbnail.setAttribute('aria-pressed', 'false'));
      });
    }

    document.addEventListener('click', (e) => {
      const favBtn = e.target.closest('button[data-fav-id]');
      if (favBtn) toggleFavourite(favBtn.dataset.favId);
    });

    if (els.sortControl) {
      const summary = els.sortControl.querySelector('summary');
      const current = document.getElementById('sort-current');
      const options = els.sortControl.querySelectorAll('[data-sort]');
      const closeSort = () => {
        els.sortControl.open = false;
        summary.focus();
      };

      options.forEach((option) => {
        option.addEventListener('click', () => {
          options.forEach((item) => item.setAttribute('aria-pressed', String(item === option)));
          current.textContent = option.textContent;
          closeSort();
          applyFiltersAndSort();
        });
      });
      els.sortControl.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape' || !els.sortControl.open) return;
        event.preventDefault();
        closeSort();
      });
      document.addEventListener('click', (event) => {
        if (!els.sortControl.contains(event.target)) els.sortControl.open = false;
      });
      els.sortControl.addEventListener('focusout', (event) => {
        if (!els.sortControl.contains(event.relatedTarget)) els.sortControl.open = false;
      });
    }

    if (els.filterForm) {
      els.filterForm.addEventListener('change', updateCatalogueUrl);
      els.filterForm.addEventListener('input', applyFiltersAndSort);
    }

    if (els.resetFiltersBtn) {
      els.resetFiltersBtn.addEventListener('click', resetFilters);
    }

    if (els.emptyResetBtn) {
      els.emptyResetBtn.addEventListener('click', resetFilters);
    }

    if (els.toggleFiltersBtn && els.workspace) {
      const setFiltersOpen = (open) => {
        els.workspace.classList.toggle('is-filters-collapsed', !open);
        els.toggleFiltersBtn.setAttribute('aria-expanded', String(open));
        const target = open ? els.closeFiltersBtn : els.toggleFiltersBtn;
        target?.focus();
      };

      els.toggleFiltersBtn.addEventListener('click', () => {
        setFiltersOpen(els.workspace.classList.contains('is-filters-collapsed'));
      });
      els.closeFiltersBtn?.addEventListener('click', () => setFiltersOpen(false));
      els.filterPanel?.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') setFiltersOpen(false);
      });
    }
  };

  const initialPrice = params.get('max_price');
  if (priceSlider && initialPrice && /^\d+$/.test(initialPrice)) priceSlider.value = initialPrice;
  minimumSliders.forEach(({ input, key }) => {
    const minimum = params.get(key);
    if (minimum && /^\d+$/.test(minimum)) input.value = minimum;
  });
  const initialDriveTypes = params.getAll('drive_type');
  els.filterForm?.querySelectorAll('input[name="drive_type"]').forEach((input) => {
    input.checked = initialDriveTypes.includes(input.value);
  });
  syncFavouritesUI();
  applyFiltersAndSort();
  initEvents();
  initSearchSuggestions();
  initVariantPicker();
  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    syncFavouritesUI();
    applyFiltersAndSort();
  });
})();
