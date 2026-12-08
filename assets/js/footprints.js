(() => {
  const root = document.querySelector("[data-footprints-root]");
  if (!root) return;

  const gridEl = root.querySelector("[data-footprints-grid]");
  const groupsEl = root.querySelector("[data-footprints-groups]");
  const controlsEl = root.querySelector("[data-footprints-controls]");
  const countEl = root.querySelector("[data-footprints-count]");
  const resetBtn = root.querySelector("[data-footprints-reset]");
  const resetInlineBtn = root.querySelector("[data-footprints-reset-inline]");
  const noResultsEl = root.querySelector("[data-footprints-no-results]");
  const yearRowEl = root.querySelector("[data-footprints-year-row]");
  const yearChipsEl = root.querySelector("[data-footprints-year-chips]");
  const placeRowEl = root.querySelector("[data-footprints-place-row]");
  const placeChipsEl = root.querySelector("[data-footprints-place-chips]");
  const chapterBannerEl = root.querySelector("[data-footprints-chapter-banner]");
  const chapterTitleEl = root.querySelector("[data-chapter-title]");
  const chapterMetaEl = root.querySelector("[data-chapter-meta]");
  const chapterAtlasBtn = root.querySelector("[data-chapter-atlas]");
  const chapterClearBtn = root.querySelector("[data-chapter-clear]");
  const viewBtns = Array.from(root.querySelectorAll("[data-footprints-view]"));

  const lightboxEl = root.querySelector("[data-footprints-lightbox]");
  const lbImage = root.querySelector("[data-lightbox-image]");
  const lbPlace = root.querySelector("[data-lightbox-place]");
  const lbCaption = root.querySelector("[data-lightbox-caption]");
  const lbCounter = root.querySelector("[data-lightbox-counter]");
  const lbPrev = root.querySelector("[data-lightbox-prev]");
  const lbNext = root.querySelector("[data-lightbox-next]");
  const lbCloseEls = Array.from(root.querySelectorAll("[data-lightbox-close]"));

  if (!gridEl) return;

  const rawTiles = Array.from(gridEl.querySelectorAll("[data-footprint-tile]"));
  if (rawTiles.length === 0) return;

  const readPlacesMeta = () => {
    const script = root.querySelector("[data-footprints-places]");
    if (!script) return {};
    try {
      const parsed = JSON.parse(script.textContent || "{}");
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (_err) {
      return {};
    }
  };
  const placesMeta = readPlacesMeta();

  const extractYear = (dateStr) => {
    const match = String(dateStr || "").match(/\b(\d{4})\b/);
    return match ? match[1] : "";
  };

  const formatCoords = (place) => {
    const meta = placesMeta[place];
    if (!meta) return "";
    const lat = Number(meta.lat);
    const lng = Number(meta.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return "";
    return `${Math.abs(lat).toFixed(2)}\u00b0 ${lat >= 0 ? "N" : "S"}, ${Math.abs(lng).toFixed(2)}\u00b0 ${lng >= 0 ? "E" : "W"}`;
  };

  const formatDateRange = (dates) => {
    const clean = Array.from(new Set(dates.filter(Boolean)))
      .map((d) => String(d).replace(/-/g, "."))
      .sort();
    if (clean.length === 0) return "";
    if (clean.length === 1) return clean[0];
    return `${clean[0]} \u2013 ${clean[clean.length - 1]}`;
  };

  const shortPlaceLabel = (place) => String(place || "").split(",")[0].trim() || place;

  const layoutBucket = (n) => {
    if (n <= 1) return "1";
    if (n === 2) return "2";
    if (n === 3) return "3";
    if (n === 4) return "4";
    return "many";
  };

  const items = rawTiles.map((tile, idx) => {
    const place = (tile.dataset.footprintPlace || "").trim();
    const date = (tile.dataset.footprintDate || "").trim();
    const caption = (tile.dataset.footprintCaption || "").trim();
    const alt = (tile.dataset.footprintAlt || "").trim() || caption || place || "Travel photo";
    const src = tile.dataset.footprintSrc || "";
    const year = extractYear(date);
    return { idx, tile, src, place, date, year, caption, alt };
  });

  const uniqueYears = Array.from(new Set(items.map((it) => it.year).filter(Boolean))).sort((a, b) =>
    b.localeCompare(a)
  );
  const uniquePlaces = [];
  items.forEach((it) => {
    if (it.place && !uniquePlaces.includes(it.place)) {
      uniquePlaces.push(it.place);
    }
  });

  const state = {
    view: "grid", // "grid" | "year" | "place"
    year: "all",
    place: "all",
    visibleItems: items.slice(),
    lightboxPos: -1,
    lastFocused: null,
  };

  let atlas = null;

  const formatCount = (n, total) => {
    const unit = n === 1 ? "frame" : "frames";
    if (n === total) return `${total} ${unit}`;
    return `${n} of ${total}`;
  };

  const buildChips = (container, values, allLabel, getCurrent, onSelect, labelFn) => {
    container.innerHTML = "";
    const makeBtn = (value, label, title) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "footprints-chip" + (getCurrent() === value ? " is-active" : "");
      btn.textContent = label;
      if (title && title !== label) btn.title = title;
      btn.dataset.value = value;
      btn.addEventListener("click", () => onSelect(value));
      return btn;
    };
    container.appendChild(makeBtn("all", allLabel, allLabel));
    values.forEach((val) => {
      const display = labelFn ? labelFn(val) : val;
      container.appendChild(makeBtn(val, display, val));
    });
  };

  const updateChipStates = (container, activeVal) => {
    container.querySelectorAll(".footprints-chip").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.value === activeVal);
    });
  };

  const openLightboxAt = (visiblePos, triggerEl) => {
    if (!lightboxEl || state.visibleItems.length === 0) return;
    const total = state.visibleItems.length;
    state.lightboxPos = ((visiblePos % total) + total) % total;
    state.lastFocused = triggerEl || document.activeElement;
    renderLightbox();
    lightboxEl.hidden = false;
    document.body.classList.add("footprints-lightbox-open");
    const closeBtn = lightboxEl.querySelector(".footprints-lightbox-close");
    if (closeBtn) closeBtn.focus();
  };

  const closeLightbox = () => {
    if (!lightboxEl || lightboxEl.hidden) return;
    lightboxEl.hidden = true;
    document.body.classList.remove("footprints-lightbox-open");
    state.lightboxPos = -1;
    if (state.lastFocused && typeof state.lastFocused.focus === "function") {
      state.lastFocused.focus();
    }
    state.lastFocused = null;
  };

  const stepLightbox = (delta) => {
    if (state.lightboxPos < 0 || state.visibleItems.length <= 1) return;
    const total = state.visibleItems.length;
    state.lightboxPos = (((state.lightboxPos + delta) % total) + total) % total;
    renderLightbox();
  };

  const renderLightbox = () => {
    const item = state.visibleItems[state.lightboxPos];
    if (!item) return;

    lbImage.src = item.src;
    lbImage.alt = item.alt;

    const metaParts = [item.place, item.date ? item.date.replace(/-/g, ".") : ""].filter(Boolean);
    lbPlace.textContent = metaParts.join(" \u00b7 ");
    lbPlace.hidden = metaParts.length === 0;

    lbCaption.textContent = item.caption;
    lbCaption.hidden = !item.caption;

    const total = state.visibleItems.length;
    lbCounter.textContent = `${state.lightboxPos + 1} / ${total}`;
    lbPrev.hidden = total <= 1;
    lbNext.hidden = total <= 1;
  };

  const bindTileInteraction = (tileEl, itemIdx) => {
    const open = () => {
      const pos = state.visibleItems.findIndex((it) => it.idx === itemIdx);
      if (pos !== -1) openLightboxAt(pos, tileEl);
    };
    tileEl.addEventListener("click", open);
    tileEl.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        open();
      }
    });
  };

  items.forEach((item) => bindTileInteraction(item.tile, item.idx));

  const renderGrouped = (filtered, mode) => {
    groupsEl.innerHTML = "";
    const groupMap = new Map();

    filtered.forEach((item) => {
      const key = mode === "year" ? item.year || "Undated" : item.place || "Unspecified";
      if (!groupMap.has(key)) groupMap.set(key, []);
      groupMap.get(key).push(item);
    });

    const entries = Array.from(groupMap.entries());
    if (mode === "year") {
      entries.sort(([a], [b]) => {
        if (a === "Undated") return 1;
        if (b === "Undated") return -1;
        return b.localeCompare(a);
      });
    }

    const orderedVisible = [];

    entries.forEach(([label, groupItems]) => {
      const section = document.createElement("section");
      section.className = "footprints-group";

      const header = document.createElement("div");
      header.className = "footprints-group-header";

      const headingWrap = document.createElement("div");
      headingWrap.className = "footprints-group-heading";

      const title = document.createElement("h2");
      title.className = "footprints-group-title";
      title.textContent = label;

      const metaParts = [];
      if (mode === "place") {
        const dr = formatDateRange(groupItems.map((it) => it.date));
        if (dr) metaParts.push(dr);
        const coords = formatCoords(label);
        if (coords) metaParts.push(coords);
      }
      metaParts.push(`${groupItems.length} ${groupItems.length === 1 ? "frame" : "frames"}`);

      const sub = document.createElement("span");
      sub.className = "footprints-group-count";
      sub.textContent = metaParts.join(" \u00b7 ");

      headingWrap.appendChild(title);
      headingWrap.appendChild(sub);
      header.appendChild(headingWrap);

      if (mode === "place" && atlas && placesMeta[label]) {
        const locateBtn = document.createElement("button");
        locateBtn.type = "button";
        locateBtn.className = "footprints-chapter-action";
        locateBtn.textContent = "Atlas \u2197";
        locateBtn.addEventListener("click", () => {
          atlas.focusPlace(label, true);
          atlas.setExplore(true);
        });
        header.appendChild(locateBtn);
      }

      const groupGrid = document.createElement("div");
      groupGrid.className = "footprints-group-grid" + (mode === "place" ? " is-single-place" : "");
      groupGrid.dataset.layoutCount = layoutBucket(groupItems.length);

      groupItems.forEach((item) => {
        orderedVisible.push(item);
        const clone = item.tile.cloneNode(true);
        clone.classList.remove("is-hidden");
        bindTileInteraction(clone, item.idx);
        groupGrid.appendChild(clone);
      });

      section.appendChild(header);
      section.appendChild(groupGrid);
      groupsEl.appendChild(section);
    });

    state.visibleItems = orderedVisible;
  };

  const render = () => {
    const filtered = items.filter((item) => {
      if (state.year !== "all" && item.year !== state.year) return false;
      if (state.place !== "all" && item.place !== state.place) return false;
      return true;
    });

    const isFiltered = state.year !== "all" || state.place !== "all";

    viewBtns.forEach((btn) => {
      const active = btn.dataset.footprintsView === state.view;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });

    if (yearChipsEl) updateChipStates(yearChipsEl, state.year);
    if (placeChipsEl) updateChipStates(placeChipsEl, state.place);

    if (countEl) countEl.textContent = formatCount(filtered.length, items.length);
    if (resetBtn) resetBtn.hidden = !isFiltered;
    if (atlas) atlas.setFilterState(state.year, state.place, true);

    if (filtered.length === 0) {
      gridEl.hidden = true;
      groupsEl.hidden = true;
      if (chapterBannerEl) chapterBannerEl.hidden = true;
      noResultsEl.hidden = false;
      state.visibleItems = [];
      return;
    }

    noResultsEl.hidden = true;

    if (state.view === "grid") {
      groupsEl.hidden = true;
      gridEl.hidden = false;
      const singlePlace = state.place !== "all";
      gridEl.classList.toggle("is-filtered", isFiltered);
      gridEl.classList.toggle("is-single-place", singlePlace);
      gridEl.dataset.layoutCount = layoutBucket(filtered.length);

      if (chapterBannerEl) {
        if (singlePlace) {
          chapterBannerEl.hidden = false;
          if (chapterTitleEl) chapterTitleEl.textContent = state.place;
          if (chapterMetaEl) {
            const parts = [];
            const dr = formatDateRange(filtered.map((it) => it.date));
            if (dr) parts.push(dr);
            const coords = formatCoords(state.place);
            if (coords) parts.push(coords);
            parts.push(`${filtered.length} ${filtered.length === 1 ? "frame" : "frames"}`);
            chapterMetaEl.textContent = parts.join(" \u00b7 ");
          }
          if (chapterAtlasBtn) {
            chapterAtlasBtn.hidden = !(atlas && placesMeta[state.place]);
          }
        } else {
          chapterBannerEl.hidden = true;
        }
      }

      const visibleSet = new Set(filtered.map((it) => it.idx));
      items.forEach((item) => {
        item.tile.classList.toggle("is-hidden", !visibleSet.has(item.idx));
      });
      state.visibleItems = filtered;
    } else {
      gridEl.hidden = true;
      if (chapterBannerEl) chapterBannerEl.hidden = true;
      groupsEl.hidden = false;
      renderGrouped(filtered, state.view);
    }
  };

  // Initialize controls
  const hasAnyGrouping = uniqueYears.length > 1 || uniquePlaces.length > 1;
  if (controlsEl && (items.length > 1 || hasAnyGrouping)) {
    controlsEl.hidden = false;

    if (uniqueYears.length > 1 && yearRowEl && yearChipsEl) {
      yearRowEl.hidden = false;
      buildChips(
        yearChipsEl,
        uniqueYears,
        "All",
        () => state.year,
        (val) => {
          state.year = val;
          render();
        }
      );
    }

    if (uniquePlaces.length > 1 && placeRowEl && placeChipsEl) {
      placeRowEl.hidden = false;
      buildChips(
        placeChipsEl,
        uniquePlaces,
        "All",
        () => state.place,
        (val) => {
          state.place = val;
          render();
        },
        shortPlaceLabel
      );
    }

    // Hide grouping tabs if metadata doesn't vary for that dimension
    viewBtns.forEach((btn) => {
      const mode = btn.dataset.footprintsView;
      if (mode === "year" && uniqueYears.length <= 1) btn.hidden = true;
      if (mode === "place" && uniquePlaces.length <= 1) btn.hidden = true;
      btn.addEventListener("click", () => {
        state.view = mode;
        render();
      });
    });

    const resetFilters = () => {
      state.year = "all";
      state.place = "all";
      render();
    };
    if (resetBtn) resetBtn.addEventListener("click", resetFilters);
    if (resetInlineBtn) resetInlineBtn.addEventListener("click", resetFilters);
    if (chapterClearBtn) chapterClearBtn.addEventListener("click", resetFilters);
    if (chapterAtlasBtn) {
      chapterAtlasBtn.addEventListener("click", () => {
        if (atlas && state.place !== "all") {
          atlas.focusPlace(state.place, true);
          atlas.setExplore(true);
        }
      });
    }
  }

  // Lightbox controls
  if (lightboxEl) {
    lbCloseEls.forEach((el) => el.addEventListener("click", closeLightbox));
    if (lbPrev) lbPrev.addEventListener("click", () => stepLightbox(-1));
    if (lbNext) lbNext.addEventListener("click", () => stepLightbox(1));

    document.addEventListener("keydown", (event) => {
      if (lightboxEl.hidden) return;
      if (event.key === "Escape") {
        event.preventDefault();
        closeLightbox();
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        stepLightbox(-1);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        stepLightbox(1);
      }
    });

    // Touch swipe support
    let touchStartX = 0;
    let touchStartY = 0;
    lightboxEl.addEventListener(
      "touchstart",
      (event) => {
        if (event.touches.length !== 1) return;
        touchStartX = event.touches[0].clientX;
        touchStartY = event.touches[0].clientY;
      },
      { passive: true }
    );
    lightboxEl.addEventListener(
      "touchend",
      (event) => {
        if (event.changedTouches.length !== 1) return;
        const dx = event.changedTouches[0].clientX - touchStartX;
        const dy = event.changedTouches[0].clientY - touchStartY;
        if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.4) {
          stepLightbox(dx < 0 ? 1 : -1);
        }
      },
      { passive: true }
    );
  }

  // Initialize interactive Atlas once
  const atlasEl = root.querySelector("[data-footprints-atlas]");
  if (atlasEl && typeof window.FootprintsAtlas === "function") {
    atlas = new window.FootprintsAtlas(atlasEl, items, {
      onSelectPlace: (place) => {
        state.place = place || "all";
        render();
      },
    });
  }

  render();
})();
