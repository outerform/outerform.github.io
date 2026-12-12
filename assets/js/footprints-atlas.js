(() => {
  const DEG = Math.PI / 180;
  const TWO_PI = Math.PI * 2;
  const NE_HALF_W = 2.7354;
  const NE_HALF_H = 1.4224;

  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const wrapLon = (deg) => ((((deg + 180) % 360) + 360) % 360) - 180;
  const wrapPi = (rad) => {
    let r = rad;
    while (r > Math.PI) r -= TWO_PI;
    while (r < -Math.PI) r += TWO_PI;
    return r;
  };
  const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

  // Tom Patterson's Natural Earth I projection (radians -> projected x, y)
  const projectNaturalEarth = (lonRad, latRad) => {
    const phi2 = latRad * latRad;
    const phi4 = phi2 * phi2;
    const x =
      lonRad *
      (0.8707 + phi2 * (-0.131979 + phi2 * (-0.013791 + phi4 * (0.003971 + phi2 * -0.001529))));
    const y =
      latRad *
      (1.007226 + phi2 * (0.015085 + phi4 * (-0.044475 + phi2 * (0.028874 + phi2 * -0.005916))));
    return [x, y];
  };

  // Minimal zero-dependency TopoJSON decoder for world-atlas countries/land
  const decodeTopoJSON = (topology) => {
    if (!topology || !Array.isArray(topology.arcs)) {
      return { landRings: [], countryRings: [] };
    }
    const scale = (topology.transform && topology.transform.scale) || [1, 1];
    const translate = (topology.transform && topology.transform.translate) || [0, 0];

    const decodedArcs = topology.arcs.map((arc) => {
      let x = 0;
      let y = 0;
      const pts = new Array(arc.length);
      for (let i = 0; i < arc.length; i++) {
        x += arc[i][0];
        y += arc[i][1];
        pts[i] = [x * scale[0] + translate[0], y * scale[1] + translate[1]];
      }
      return pts;
    });

    const stitchRing = (arcIndices) => {
      const coords = [];
      for (let i = 0; i < arcIndices.length; i++) {
        const idx = arcIndices[i];
        const arc = idx >= 0 ? decodedArcs[idx] : decodedArcs[~idx].slice().reverse();
        for (let j = i === 0 ? 0 : 1; j < arc.length; j++) {
          coords.push(arc[j]);
        }
      }
      if (coords.length > 1) {
        const first = coords[0];
        const last = coords[coords.length - 1];
        if (Math.abs(first[0] - last[0]) < 1e-6 && Math.abs(first[1] - last[1]) < 1e-6) {
          coords.pop();
        }
      }
      return coords;
    };

    const extractRings = (geom, out) => {
      if (!geom) return;
      if (geom.type === "GeometryCollection" && Array.isArray(geom.geometries)) {
        geom.geometries.forEach((g) => extractRings(g, out));
      } else if (geom.type === "Polygon" && Array.isArray(geom.arcs)) {
        geom.arcs.forEach((arcRing) => {
          const ring = stitchRing(arcRing);
          if (ring.length >= 3) out.push(ring);
        });
      } else if (geom.type === "MultiPolygon" && Array.isArray(geom.arcs)) {
        geom.arcs.forEach((poly) => {
          poly.forEach((arcRing) => {
            const ring = stitchRing(arcRing);
            if (ring.length >= 3) out.push(ring);
          });
        });
      }
    };

    const prepareRing = (ring) =>
      ring.map(([lonDeg, latDeg]) => {
        const lon = lonDeg * DEG;
        const lat = latDeg * DEG;
        const [nx, ny] = projectNaturalEarth(lon, lat);
        return {
          lon,
          lat,
          cosLat: Math.cos(lat),
          sinLat: Math.sin(lat),
          nx,
          ny,
        };
      });

    const rawLand = [];
    const rawCountries = [];
    if (topology.objects) {
      if (topology.objects.land) extractRings(topology.objects.land, rawLand);
      if (topology.objects.countries) extractRings(topology.objects.countries, rawCountries);
    }

    const landRings = (rawLand.length > 0 ? rawLand : rawCountries).map(prepareRing);
    const countryRings = rawCountries.map(prepareRing);
    return { landRings, countryRings };
  };

  const buildGraticule = () => {
    const lines = [];
    // Meridians every 30 deg
    for (let lon = -180; lon <= 180; lon += 30) {
      const pts = [];
      for (let lat = -80; lat <= 80; lat += 4) {
        const lonR = lon * DEG;
        const latR = lat * DEG;
        const [nx, ny] = projectNaturalEarth(lonR, latR);
        pts.push({ lon: lonR, lat: latR, cosLat: Math.cos(latR), sinLat: Math.sin(latR), nx, ny });
      }
      lines.push(pts);
    }
    // Parallels every 30 deg
    for (let lat = -60; lat <= 60; lat += 30) {
      const pts = [];
      const latR = lat * DEG;
      const cosLat = Math.cos(latR);
      const sinLat = Math.sin(latR);
      for (let lon = -180; lon <= 180; lon += 4) {
        const lonR = lon * DEG;
        const [nx, ny] = projectNaturalEarth(lonR, latR);
        pts.push({ lon: lonR, lat: latR, cosLat, sinLat, nx, ny });
      }
      lines.push(pts);
    }
    return lines;
  };

  const buildNaturalEarthOutline = () => {
    const pts = [];
    for (let lat = -90; lat <= 90; lat += 3) pts.push(projectNaturalEarth(180 * DEG, lat * DEG));
    for (let lon = 180; lon >= -180; lon -= 6) pts.push(projectNaturalEarth(lon * DEG, 90 * DEG));
    for (let lat = 90; lat >= -90; lat -= 3) pts.push(projectNaturalEarth(-180 * DEG, lat * DEG));
    for (let lon = -180; lon <= 180; lon += 6) pts.push(projectNaturalEarth(lon * DEG, -90 * DEG));
    return pts;
  };

  const formatCoords = (lat, lng) => {
    const latStr = `${Math.abs(lat).toFixed(2)}\u00b0 ${lat >= 0 ? "N" : "S"}`;
    const lngStr = `${Math.abs(lng).toFixed(2)}\u00b0 ${lng >= 0 ? "E" : "W"}`;
    return `${latStr}, ${lngStr}`;
  };

  const formatDateRange = (dates) => {
    const clean = Array.from(new Set(dates.filter(Boolean))).sort();
    if (clean.length === 0) return "";
    if (clean.length === 1) return clean[0];
    return `${clean[0]} \u2013 ${clean[clean.length - 1]}`;
  };

  const getPalette = () => {
    const dark = document.documentElement.getAttribute("data-theme") === "dark";
    if (dark) {
      return {
        dark: true,
        canvasBg: "#171514",
        oceanCenter: "#221f1d",
        oceanEdge: "#141211",
        sphereRim: "rgba(243, 238, 231, 0.14)",
        landFill: "#2d2926",
        landStroke: "rgba(243, 238, 231, 0.22)",
        countryStroke: "rgba(243, 238, 231, 0.09)",
        graticule: "rgba(243, 238, 231, 0.055)",
        pinFill: "#e56b6f",
        pinStroke: "#171514",
        pinGlow: "rgba(229, 107, 111, 0.34)",
        pinDim: "rgba(187, 179, 168, 0.28)",
        labelBg: "rgba(24, 22, 21, 0.88)",
        labelBorder: "rgba(243, 238, 231, 0.16)",
        labelText: "#f3eee7",
      };
    }
    return {
      dark: false,
      canvasBg: "#f5f1ea",
      oceanCenter: "#ede7dc",
      oceanEdge: "#e2dacb",
      sphereRim: "rgba(28, 25, 23, 0.18)",
      landFill: "#fbf9f5",
      landStroke: "rgba(28, 25, 23, 0.25)",
      countryStroke: "rgba(28, 25, 23, 0.11)",
      graticule: "rgba(28, 25, 23, 0.065)",
      pinFill: "#9b1c1c",
      pinStroke: "#faf8f5",
      pinGlow: "rgba(155, 28, 28, 0.24)",
      pinDim: "rgba(120, 113, 108, 0.34)",
      labelBg: "rgba(255, 255, 255, 0.92)",
      labelBorder: "rgba(28, 25, 23, 0.14)",
      labelText: "#1c1917",
    };
  };

  class FootprintsAtlas {
    constructor(sectionEl, items, callbacks) {
      this.el = sectionEl;
      this.items = items || [];
      this.onSelectPlace = (callbacks && callbacks.onSelectPlace) || (() => {});

      this.stageEl = sectionEl.querySelector("[data-atlas-stage]");
      this.canvas = sectionEl.querySelector("[data-atlas-canvas]");
      this.hudEl = sectionEl.querySelector("[data-atlas-hud]");
      this.footerEl = sectionEl.querySelector("[data-atlas-footer]");
      this.statsEl = sectionEl.querySelector("[data-atlas-stats]");
      this.hintEl = sectionEl.querySelector("[data-atlas-hint]");
      this.activeEl = sectionEl.querySelector("[data-atlas-active]");
      this.activeLabelEl = sectionEl.querySelector("[data-atlas-active-label]");
      this.activeViewBtn = sectionEl.querySelector("[data-atlas-active-view]");
      this.activeClearBtn = sectionEl.querySelector("[data-atlas-active-clear]");
      this.modeBtns = Array.from(sectionEl.querySelectorAll("[data-atlas-mode]"));
      this.zoomInBtn = sectionEl.querySelector('[data-atlas-zoom="in"]');
      this.zoomOutBtn = sectionEl.querySelector('[data-atlas-zoom="out"]');
      this.resetBtn = sectionEl.querySelector("[data-atlas-reset]");
      this.exitBtn = sectionEl.querySelector("[data-atlas-exit]");
      this.openBtn = document.querySelector("[data-atlas-open]");

      this.popoverEl = sectionEl.querySelector("[data-atlas-popover]");
      this.popoverThumb = sectionEl.querySelector("[data-atlas-popover-thumb]");
      this.popoverPlace = sectionEl.querySelector("[data-atlas-popover-place]");
      this.popoverMeta = sectionEl.querySelector("[data-atlas-popover-meta]");
      this.popoverCoords = sectionEl.querySelector("[data-atlas-popover-coords]");

      this.worldUrl = sectionEl.dataset.worldUrl || "/assets/json/world-110m.json";
      this.placesMeta = this.readPlacesMetadata();
      this.pins = this.buildPins();

      if (!this.canvas || this.pins.length === 0) return;

      this.ctx = this.canvas.getContext("2d");
      this.reducedMotion =
        window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      this.palette = getPalette();
      this.graticule = buildGraticule();
      this.mapOutline = buildNaturalEarthOutline();
      this.world = { landRings: [], countryRings: [] };

      this.mode = "globe"; // "globe" | "map"
      this.explore = false;
      this.activePlace = "all";
      this.activeYear = "all";
      this.hoveredPin = null;
      this.screenPins = [];

      // Globe camera
      this.globe = {
        lon: 78,
        lat: 38,
        zoom: 1,
        autoRotate: !this.reducedMotion,
      };
      this.defaultGlobe = { lon: 78, lat: 38, zoom: 1 };

      // 2D Map camera (in Natural Earth projected units)
      this.mapCam = {
        cx: 0,
        cy: 0.24,
        zoom: 1.05,
      };
      this.defaultMap = { cx: 0, cy: 0.24, zoom: 1.05 };

      this.anim = null;
      this.drag = {
        active: false,
        moved: false,
        pointerId: null,
        startX: 0,
        startY: 0,
        lastX: 0,
        lastY: 0,
      };

      this.pulsePhase = 0;
      this.width = 0;
      this.height = 0;
      this.dpr = 1;
      this.rafId = 0;
      this.lastFrameTime = 0;

      this.el.hidden = false;
      document.body.classList.add("footprints-has-atlas");
      if (this.openBtn) this.openBtn.hidden = false;
      this.updateStats();
      this.updateHint();
      this.bindEvents();
      this.resize();
      this.loadWorld();
      this.startLoop();
    }

    setExplore(enabled) {
      const next = Boolean(enabled);
      if (this.explore === next) return;
      this.explore = next;
      this.hoveredPin = null;
      this.hidePopover();
      this.el.classList.toggle("is-explore", next);
      document.body.classList.toggle("footprints-atlas-explore", next);
      if (this.hudEl) this.hudEl.hidden = !next;
      if (this.footerEl) this.footerEl.hidden = !next;
      if (this.openBtn) this.openBtn.setAttribute("aria-expanded", next ? "true" : "false");
      if (next) {
        this.globe.autoRotate = false;
      } else if (this.activePlace === "all" && !this.reducedMotion) {
        this.globe.autoRotate = true;
      }
      this.updateHint();
      this.resize();
    }

    readPlacesMetadata() {
      const script = this.el.querySelector("[data-footprints-places]");
      if (!script) return {};
      try {
        const parsed = JSON.parse(script.textContent || "{}");
        return parsed && typeof parsed === "object" ? parsed : {};
      } catch (_err) {
        return {};
      }
    }

    buildPins() {
      const byPlace = new Map();
      this.items.forEach((item) => {
        if (!item.place) return;
        if (!byPlace.has(item.place)) byPlace.set(item.place, []);
        byPlace.get(item.place).push(item);
      });

      const pins = [];
      byPlace.forEach((photos, place) => {
        const meta = this.placesMeta[place];
        if (!meta) return;
        const lat = Number(meta.lat);
        const lng = Number(meta.lng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

        const lonRad = lng * DEG;
        const latRad = lat * DEG;
        const [nx, ny] = projectNaturalEarth(lonRad, latRad);
        const region = String(meta.region || "").trim() || this.inferRegion(place);

        pins.push({
          place,
          region,
          lat,
          lng,
          lon: lonRad,
          lonRad,
          latRad,
          cosLat: Math.cos(latRad),
          sinLat: Math.sin(latRad),
          nx,
          ny,
          photos,
        });
      });

      return pins;
    }

    inferRegion(place) {
      const parts = String(place)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      if (parts.length < 2) return "";
      const tail = parts[parts.length - 1];
      if (/^[A-Z]{2}$/.test(tail)) return "United States";
      return tail;
    }

    getPinPhotosForYear(pin) {
      if (this.activeYear === "all") return pin.photos;
      return pin.photos.filter((p) => p.year === this.activeYear);
    }

    updateStats() {
      if (!this.statsEl) return;
      const activePins = this.pins.filter((pin) => this.getPinPhotosForYear(pin).length > 0);
      const regions = new Set(activePins.map((p) => p.region).filter(Boolean));
      const totalPhotos = activePins.reduce((acc, p) => acc + this.getPinPhotosForYear(p).length, 0);
      const parts = [`${activePins.length} ${activePins.length === 1 ? "place" : "places"}`];
      if (regions.size > 0) {
        parts.push(`${regions.size} ${regions.size === 1 ? "country" : "countries"}`);
      }
      parts.push(`${totalPhotos} ${totalPhotos === 1 ? "photo" : "photos"}`);
      this.statsEl.textContent = parts.join(" \u00b7 ");
    }

    updateHint() {
      if (!this.hintEl || !this.activeEl) return;
      if (this.activePlace !== "all") {
        const pin = this.pins.find((p) => p.place === this.activePlace);
        const count = pin ? this.getPinPhotosForYear(pin).length : 0;
        this.hintEl.hidden = true;
        this.activeEl.hidden = false;
        if (this.activeLabelEl) {
          this.activeLabelEl.textContent = `${this.activePlace} \u00b7 ${count} ${count === 1 ? "photo" : "photos"}`;
        }
      } else {
        this.activeEl.hidden = true;
        this.hintEl.hidden = false;
        this.hintEl.textContent =
          this.mode === "globe"
            ? "Drag to rotate \u00b7 Scroll to zoom \u00b7 Click a pin to filter"
            : "Drag to pan \u00b7 Scroll to zoom \u00b7 Click a pin to filter";
      }
    }

    async loadWorld() {
      try {
        const res = await fetch(this.worldUrl);
        if (!res.ok) return;
        const topo = await res.json();
        this.world = decodeTopoJSON(topo);
        this.draw();
      } catch (_err) {
        // Graticule and pins still render gracefully if fetch fails.
      }
    }

    resize() {
      if (!this.stageEl || !this.canvas) return;
      const rect = this.stageEl.getBoundingClientRect();
      this.width = Math.max(280, Math.round(rect.width));
      this.height = Math.max(260, Math.round(rect.height));
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);
      this.draw();
    }

    setMode(mode) {
      if (mode !== "globe" && mode !== "map") return;
      if (this.mode === mode) return;
      this.mode = mode;
      this.anim = null;
      this.hoveredPin = null;
      this.hidePopover();

      this.modeBtns.forEach((btn) => {
        const active = btn.dataset.atlasMode === mode;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-selected", active ? "true" : "false");
      });

      if (this.activePlace !== "all") {
        this.focusPlace(this.activePlace, true);
      }
      this.updateHint();
      this.draw();
    }

    setFilterState(year, place, animate = true) {
      const placeChanged = this.activePlace !== place;
      this.activeYear = year || "all";
      this.activePlace = place || "all";
      this.updateStats();
      this.updateHint();

      if (placeChanged) {
        if (this.activePlace !== "all") {
          this.focusPlace(this.activePlace, animate);
        } else {
          this.resetView(animate, false);
        }
      }
      this.draw();
    }

    focusPlace(place, animate = true) {
      const pin = this.pins.find((p) => p.place === place);
      if (!pin) return;

      this.globe.autoRotate = false;
      const targetGlobe = {
        lon: pin.lng,
        lat: clamp(pin.lat, -68, 68),
        zoom: this.explore ? Math.max(this.globe.zoom, 1.55) : 1.08,
      };
      const targetMap = {
        cx: pin.nx,
        cy: pin.ny,
        zoom: this.explore ? Math.max(this.mapCam.zoom, 3.2) : 1.35,
      };

      if (!animate || this.reducedMotion) {
        Object.assign(this.globe, targetGlobe);
        Object.assign(this.mapCam, targetMap);
        this.draw();
        return;
      }

      if (this.mode === "globe") {
        const startLon = this.globe.lon;
        const deltaLon = wrapLon(targetGlobe.lon - startLon);
        this.anim = {
          mode: "globe",
          start: performance.now(),
          duration: 680,
          from: { lon: startLon, lat: this.globe.lat, zoom: this.globe.zoom },
          to: { lon: startLon + deltaLon, lat: targetGlobe.lat, zoom: targetGlobe.zoom },
        };
      } else {
        this.anim = {
          mode: "map",
          start: performance.now(),
          duration: 560,
          from: { cx: this.mapCam.cx, cy: this.mapCam.cy, zoom: this.mapCam.zoom },
          to: targetMap,
        };
      }
    }

    resetView(animate = true, clearSelection = true) {
      if (clearSelection && this.activePlace !== "all") {
        this.onSelectPlace("all");
      }
      this.hoveredPin = null;
      this.hidePopover();

      if (!animate || this.reducedMotion) {
        this.globe.lon = this.defaultGlobe.lon;
        this.globe.lat = this.defaultGlobe.lat;
        this.globe.zoom = this.defaultGlobe.zoom;
        this.globe.autoRotate = !this.reducedMotion;
        this.mapCam.cx = this.defaultMap.cx;
        this.mapCam.cy = this.defaultMap.cy;
        this.mapCam.zoom = this.defaultMap.zoom;
        this.draw();
        return;
      }

      if (this.mode === "globe") {
        const startLon = this.globe.lon;
        const deltaLon = wrapLon(this.defaultGlobe.lon - startLon);
        this.anim = {
          mode: "globe",
          start: performance.now(),
          duration: 620,
          from: { lon: startLon, lat: this.globe.lat, zoom: this.globe.zoom },
          to: { lon: startLon + deltaLon, lat: this.defaultGlobe.lat, zoom: this.defaultGlobe.zoom },
          resumeAutoRotate: this.activePlace === "all",
        };
      } else {
        this.anim = {
          mode: "map",
          start: performance.now(),
          duration: 480,
          from: { cx: this.mapCam.cx, cy: this.mapCam.cy, zoom: this.mapCam.zoom },
          to: { cx: this.defaultMap.cx, cy: this.defaultMap.cy, zoom: this.defaultMap.zoom },
        };
      }
    }

    zoomBy(factor) {
      this.anim = null;
      this.globe.autoRotate = false;
      if (this.mode === "globe") {
        this.globe.zoom = clamp(this.globe.zoom * factor, 0.85, 3.6);
      } else {
        this.mapCam.zoom = clamp(this.mapCam.zoom * factor, 1, 8.5);
        this.clampMapPan();
      }
      this.draw();
    }

    clampMapPan() {
      const maxX = Math.max(0, NE_HALF_W * (1 - 0.65 / this.mapCam.zoom));
      const maxY = Math.max(0, NE_HALF_H * (1 - 0.65 / this.mapCam.zoom));
      this.mapCam.cx = clamp(this.mapCam.cx, -maxX, maxX);
      this.mapCam.cy = clamp(this.mapCam.cy, -maxY, maxY);
    }

    bindEvents() {
      this.modeBtns.forEach((btn) => {
        btn.addEventListener("click", () => this.setMode(btn.dataset.atlasMode));
      });
      if (this.zoomInBtn) this.zoomInBtn.addEventListener("click", () => this.zoomBy(1.3));
      if (this.zoomOutBtn) this.zoomOutBtn.addEventListener("click", () => this.zoomBy(1 / 1.3));
      if (this.resetBtn) this.resetBtn.addEventListener("click", () => this.resetView(true, true));
      if (this.openBtn) this.openBtn.addEventListener("click", () => this.setExplore(true));
      if (this.exitBtn) this.exitBtn.addEventListener("click", () => this.setExplore(false));
      if (this.activeViewBtn) this.activeViewBtn.addEventListener("click", () => this.setExplore(false));
      if (this.activeClearBtn) {
        this.activeClearBtn.addEventListener("click", () => this.onSelectPlace("all"));
      }

      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && this.explore) {
          e.preventDefault();
          this.setExplore(false);
        }
      });

      // Pointer drag & click
      this.canvas.addEventListener("pointerdown", (e) => {
        if (e.button !== 0 && e.pointerType === "mouse") return;
        this.anim = null;
        this.globe.autoRotate = false;
        this.drag.active = true;
        this.drag.moved = false;
        this.drag.pointerId = e.pointerId;
        this.drag.startX = e.clientX;
        this.drag.startY = e.clientY;
        this.drag.lastX = e.clientX;
        this.drag.lastY = e.clientY;
        this.canvas.setPointerCapture(e.pointerId);
        this.canvas.classList.add("is-dragging");
      });

      this.canvas.addEventListener("pointermove", (e) => {
        const rect = this.canvas.getBoundingClientRect();
        const px = e.clientX - rect.left;
        const py = e.clientY - rect.top;

        if (this.drag.active && e.pointerId === this.drag.pointerId) {
          const dx = e.clientX - this.drag.lastX;
          const dy = e.clientY - this.drag.lastY;
          this.drag.lastX = e.clientX;
          this.drag.lastY = e.clientY;

          if (!this.drag.moved && Math.hypot(e.clientX - this.drag.startX, e.clientY - this.drag.startY) > 4) {
            this.drag.moved = true;
            this.hoveredPin = null;
            this.hidePopover();
          }

          if (this.mode === "globe") {
            const radius = this.getGlobeRadius();
            const degPerPx = 180 / (Math.PI * Math.max(radius, 80));
            this.globe.lon = wrapLon(this.globe.lon - dx * degPerPx);
            this.globe.lat = clamp(this.globe.lat + dy * degPerPx, -78, 78);
          } else {
            const scale = this.getMapScale();
            this.mapCam.cx -= dx / scale;
            this.mapCam.cy += dy / scale;
            this.clampMapPan();
          }
          this.draw();
          return;
        }

        const hit = this.hitTest(px, py);
        if (hit !== this.hoveredPin) {
          this.hoveredPin = hit;
          this.canvas.style.cursor = hit ? "pointer" : "grab";
          if (hit) {
            this.showPopover(hit);
          } else {
            this.hidePopover();
          }
          this.draw();
        } else if (hit) {
          this.positionPopover(hit);
        }
      });

      const endDrag = (e) => {
        if (!this.drag.active || e.pointerId !== this.drag.pointerId) return;
        const wasMoved = this.drag.moved;
        this.drag.active = false;
        this.drag.pointerId = null;
        this.canvas.classList.remove("is-dragging");

        if (!wasMoved) {
          const rect = this.canvas.getBoundingClientRect();
          const hit = this.hitTest(e.clientX - rect.left, e.clientY - rect.top);
          if (hit) {
            const nextPlace = this.activePlace === hit.pin.place ? "all" : hit.pin.place;
            this.onSelectPlace(nextPlace);
          }
        }
      };

      this.canvas.addEventListener("pointerup", endDrag);
      this.canvas.addEventListener("pointercancel", endDrag);

      this.canvas.addEventListener("pointerleave", () => {
        if (!this.drag.active) {
          this.hoveredPin = null;
          this.canvas.style.cursor = "grab";
          this.hidePopover();
          this.draw();
        }
      });

      // Wheel zoom (only in interactive Explore mode so normal page scroll is never hijacked)
      this.canvas.addEventListener(
        "wheel",
        (e) => {
          if (!this.explore) return;
          e.preventDefault();
          const factor = e.deltaY < 0 ? 1.14 : 1 / 1.14;
          this.zoomBy(factor);
        },
        { passive: false }
      );

      // Resize observer
      if (typeof ResizeObserver !== "undefined") {
        this.ro = new ResizeObserver(() => this.resize());
        this.ro.observe(this.stageEl);
      } else {
        window.addEventListener("resize", () => this.resize());
      }

      // Theme observer (instant light/dark switch)
      this.themeObserver = new MutationObserver(() => {
        this.palette = getPalette();
        this.draw();
      });
      this.themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-theme"],
      });
    }

    hitTest(px, py) {
      let best = null;
      let bestScore = Infinity;
      const threshold = 16;

      for (let i = 0; i < this.screenPins.length; i++) {
        const sp = this.screenPins[i];
        const dist = Math.hypot(sp.x - px, sp.y - py);
        if (dist <= threshold) {
          // Slightly prefer active-year or currently selected pins when overlapping
          const bias = sp.dimmed ? 4 : 0;
          const score = dist + bias;
          if (score < bestScore) {
            bestScore = score;
            best = sp;
          }
        }
      }
      return best;
    }

    showPopover(screenPin) {
      if (!this.popoverEl) return;
      const { pin } = screenPin;
      const photos = this.getPinPhotosForYear(pin);
      const displayPhotos = photos.length > 0 ? photos : pin.photos;
      const cover = displayPhotos[0];

      if (this.popoverThumb && cover) {
        this.popoverThumb.src = cover.thumbSrc || cover.src;
        this.popoverThumb.alt = cover.alt || pin.place;
      }
      if (this.popoverPlace) this.popoverPlace.textContent = pin.place;
      if (this.popoverMeta) {
        const dateRange = formatDateRange(displayPhotos.map((p) => p.date));
        const countLabel = `${photos.length} ${photos.length === 1 ? "photo" : "photos"}`;
        this.popoverMeta.textContent = dateRange ? `${dateRange} \u00b7 ${countLabel}` : countLabel;
      }
      if (this.popoverCoords) {
        this.popoverCoords.textContent = formatCoords(pin.lat, pin.lng);
      }

      this.popoverEl.hidden = false;
      this.popoverEl.setAttribute("aria-hidden", "false");
      this.positionPopover(screenPin);
    }

    positionPopover(screenPin) {
      if (!this.popoverEl || this.popoverEl.hidden) return;
      const popW = this.popoverEl.offsetWidth || 236;
      const popH = this.popoverEl.offsetHeight || 74;
      const pad = 12;

      let left = screenPin.x + 14;
      if (left + popW > this.width - pad) {
        left = screenPin.x - popW - 14;
      }
      left = clamp(left, pad, Math.max(pad, this.width - popW - pad));

      let top = screenPin.y - popH - 12;
      if (top < pad) {
        top = screenPin.y + 14;
      }
      top = clamp(top, pad, Math.max(pad, this.height - popH - pad));

      this.popoverEl.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
    }

    hidePopover() {
      if (!this.popoverEl) return;
      this.popoverEl.hidden = true;
      this.popoverEl.setAttribute("aria-hidden", "true");
    }

    getGlobeRadius() {
      const base = this.explore ? 0.37 : 0.44;
      return Math.min(this.width, this.height) * base * this.globe.zoom;
    }

    getGlobeCenter() {
      if (this.explore) {
        return { cx: this.width * 0.5, cy: this.height * 0.52 };
      }
      // Subtle editorial off-center composition in ambient background mode
      const xRatio = this.width >= 900 ? 0.68 : 0.56;
      return { cx: this.width * xRatio, cy: this.height * 0.47 };
    }

    getMapScale() {
      const padX = this.explore ? 36 : 24;
      const padY = this.explore ? 92 : 48;
      const baseX = (this.width - padX * 2) / (NE_HALF_W * 2);
      const baseY = (this.height - padY * 2) / (NE_HALF_H * 2);
      return Math.min(baseX, baseY) * this.mapCam.zoom;
    }

    startLoop() {
      const tick = (now) => {
        const dt = this.lastFrameTime ? Math.min(50, now - this.lastFrameTime) : 16;
        this.lastFrameTime = now;

        let needsDraw = false;

        if (this.anim) {
          const t = clamp((now - this.anim.start) / this.anim.duration, 0, 1);
          const e = easeOutCubic(t);
          if (this.anim.mode === "globe") {
            this.globe.lon = wrapLon(this.anim.from.lon + (this.anim.to.lon - this.anim.from.lon) * e);
            this.globe.lat = this.anim.from.lat + (this.anim.to.lat - this.anim.from.lat) * e;
            this.globe.zoom = this.anim.from.zoom + (this.anim.to.zoom - this.anim.from.zoom) * e;
          } else {
            this.mapCam.cx = this.anim.from.cx + (this.anim.to.cx - this.anim.from.cx) * e;
            this.mapCam.cy = this.anim.from.cy + (this.anim.to.cy - this.anim.from.cy) * e;
            this.mapCam.zoom = this.anim.from.zoom + (this.anim.to.zoom - this.anim.from.zoom) * e;
          }
          needsDraw = true;
          if (t >= 1) {
            if (this.anim.resumeAutoRotate && !this.reducedMotion) {
              this.globe.autoRotate = true;
            }
            this.anim = null;
          }
        } else if (
          this.mode === "globe" &&
          this.globe.autoRotate &&
          !this.drag.active &&
          !this.hoveredPin &&
          this.activePlace === "all"
        ) {
          this.globe.lon = wrapLon(this.globe.lon + dt * 0.0045);
          needsDraw = true;
        }

        if (!this.reducedMotion && (this.hoveredPin || this.activePlace !== "all")) {
          this.pulsePhase = (this.pulsePhase + dt * 0.0032) % TWO_PI;
          needsDraw = true;
        }

        if (needsDraw) {
          this.draw();
        }
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    }

    draw() {
      if (!this.ctx || this.width === 0 || this.height === 0) return;
      const ctx = this.ctx;
      const p = this.palette;

      ctx.save();
      ctx.scale(this.dpr, this.dpr);
      if (this.explore) {
        ctx.fillStyle = p.canvasBg;
        ctx.fillRect(0, 0, this.width, this.height);
      } else {
        ctx.clearRect(0, 0, this.width, this.height);
      }

      this.screenPins = [];
      // Render map/globe surface subtly in ambient background mode, full clarity in Explore mode
      ctx.save();
      ctx.globalAlpha = this.explore ? 1 : p.dark ? 0.32 : 0.4;
      if (this.mode === "globe") {
        this.drawGlobe(ctx, p);
      } else {
        this.drawMap(ctx, p);
      }
      ctx.restore();

      // Render footprint pins crisply so crimson markers stand out clearly on the globe & map
      ctx.save();
      ctx.globalAlpha = this.explore ? 1 : p.dark ? 0.88 : 0.84;
      this.drawPins(ctx, p);
      ctx.restore();
      ctx.restore();
    }

    drawGlobe(ctx, p) {
      const { cx, cy } = this.getGlobeCenter();
      const R = this.getGlobeRadius();
      const lon0 = this.globe.lon * DEG;
      const lat0 = this.globe.lat * DEG;
      const cosLat0 = Math.cos(lat0);
      const sinLat0 = Math.sin(lat0);

      // Subtle sphere drop shadow
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, TWO_PI);
      const oceanGrad = ctx.createRadialGradient(
        cx - R * 0.28,
        cy - R * 0.28,
        R * 0.08,
        cx,
        cy,
        R
      );
      oceanGrad.addColorStop(0, p.oceanCenter);
      oceanGrad.addColorStop(1, p.oceanEdge);
      ctx.fillStyle = oceanGrad;
      ctx.fill();
      ctx.clip();

      // Project helper
      const projectPt = (pt) => {
        const dlon = pt.lon - lon0;
        const cosDlon = Math.cos(dlon);
        const x = pt.cosLat * Math.sin(dlon);
        const y = cosLat0 * pt.sinLat - sinLat0 * pt.cosLat * cosDlon;
        const z = sinLat0 * pt.sinLat + cosLat0 * pt.cosLat * cosDlon;
        return { x, y, z };
      };

      // Graticule lines
      ctx.beginPath();
      ctx.strokeStyle = p.graticule;
      ctx.lineWidth = 0.85;
      for (let i = 0; i < this.graticule.length; i++) {
        this.traceVisiblePolyline(ctx, this.graticule[i], projectPt, cx, cy, R);
      }
      ctx.stroke();

      // Land fill (with exact spherical horizon clipping)
      if (this.world.landRings.length > 0) {
        ctx.beginPath();
        for (let i = 0; i < this.world.landRings.length; i++) {
          this.traceClippedGlobeRing(ctx, this.world.landRings[i], projectPt, cx, cy, R);
        }
        ctx.fillStyle = p.landFill;
        ctx.fill();
      }

      // Country hairline borders
      if (this.world.countryRings.length > 0) {
        ctx.beginPath();
        for (let i = 0; i < this.world.countryRings.length; i++) {
          this.traceVisibleClosedRing(ctx, this.world.countryRings[i], projectPt, cx, cy, R);
        }
        ctx.strokeStyle = p.countryStroke;
        ctx.lineWidth = 0.65;
        ctx.stroke();
      }

      // Crisp coastline outline
      if (this.world.landRings.length > 0) {
        ctx.beginPath();
        for (let i = 0; i < this.world.landRings.length; i++) {
          this.traceVisibleClosedRing(ctx, this.world.landRings[i], projectPt, cx, cy, R);
        }
        ctx.strokeStyle = p.landStroke;
        ctx.lineWidth = 0.9;
        ctx.stroke();
      }

      ctx.restore();

      // Crisp globe rim ring
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, TWO_PI);
      ctx.strokeStyle = p.sphereRim;
      ctx.lineWidth = 1.1;
      ctx.stroke();

      // Project visible pins on front hemisphere
      for (let i = 0; i < this.pins.length; i++) {
        const pin = this.pins[i];
        const pt = projectPt(pin);
        if (pt.z < 0.02) continue;
        const count = this.getPinPhotosForYear(pin).length;
        this.screenPins.push({
          pin,
          x: cx + pt.x * R,
          y: cy - pt.y * R,
          z: pt.z,
          count,
          dimmed: count === 0,
        });
      }
    }

    traceClippedGlobeRing(ctx, ring, projectPt, cx, cy, R) {
      const n = ring.length;
      if (n < 3) return;
      const pts = new Array(n);
      let firstVisible = -1;
      let visibleCount = 0;

      for (let i = 0; i < n; i++) {
        const p = projectPt(ring[i]);
        pts[i] = p;
        if (p.z >= 0) {
          visibleCount++;
          if (firstVisible === -1) firstVisible = i;
        }
      }

      if (visibleCount === 0) return;

      if (visibleCount === n) {
        ctx.moveTo(cx + pts[0].x * R, cy - pts[0].y * R);
        for (let i = 1; i < n; i++) {
          ctx.lineTo(cx + pts[i].x * R, cy - pts[i].y * R);
        }
        ctx.closePath();
        return;
      }

      const out = [];
      const pushHorizon = (a, b) => {
        const t = a.z / (a.z - b.z);
        const hx = a.x + (b.x - a.x) * t;
        const hy = a.y + (b.y - a.y) * t;
        const len = Math.hypot(hx, hy) || 1;
        return { x: hx / len, y: hy / len };
      };

      let hiddenStartTheta = 0;
      let hiddenPrevTheta = 0;
      let hiddenAccum = 0;

      out.push(pts[firstVisible]);
      for (let step = 0; step < n; step++) {
        const a = pts[(firstVisible + step) % n];
        const b = pts[(firstVisible + step + 1) % n];
        if (a.z >= 0 && b.z >= 0) {
          out.push(b);
        } else if (a.z >= 0 && b.z < 0) {
          const exitPt = pushHorizon(a, b);
          out.push(exitPt);
          hiddenStartTheta = Math.atan2(exitPt.y, exitPt.x);
          const tb = Math.atan2(b.y, b.x);
          hiddenAccum = wrapPi(tb - hiddenStartTheta);
          hiddenPrevTheta = tb;
        } else if (a.z < 0 && b.z < 0) {
          const tb = Math.atan2(b.y, b.x);
          hiddenAccum += wrapPi(tb - hiddenPrevTheta);
          hiddenPrevTheta = tb;
        } else {
          const enterPt = pushHorizon(a, b);
          const tEnter = Math.atan2(enterPt.y, enterPt.x);
          hiddenAccum += wrapPi(tEnter - hiddenPrevTheta);

          const arcSteps = Math.max(2, Math.ceil(Math.abs(hiddenAccum) / 0.09));
          for (let s = 1; s < arcSteps; s++) {
            const ang = hiddenStartTheta + (hiddenAccum * s) / arcSteps;
            out.push({ x: Math.cos(ang), y: Math.sin(ang) });
          }
          out.push(enterPt);
          out.push(b);
        }
      }

      if (out.length >= 3) {
        ctx.moveTo(cx + out[0].x * R, cy - out[0].y * R);
        for (let i = 1; i < out.length; i++) {
          ctx.lineTo(cx + out[i].x * R, cy - out[i].y * R);
        }
        ctx.closePath();
      }
    }

    traceVisibleClosedRing(ctx, ring, projectPt, cx, cy, R) {
      const n = ring.length;
      if (n < 2) return;
      let prev = projectPt(ring[0]);
      let drawing = false;

      for (let i = 1; i <= n; i++) {
        const curr = projectPt(ring[i % n]);
        if (prev.z >= 0 && curr.z >= 0) {
          if (!drawing) {
            ctx.moveTo(cx + prev.x * R, cy - prev.y * R);
            drawing = true;
          }
          ctx.lineTo(cx + curr.x * R, cy - curr.y * R);
        } else if (prev.z >= 0 && curr.z < 0) {
          const t = prev.z / (prev.z - curr.z);
          const hx = prev.x + (curr.x - prev.x) * t;
          const hy = prev.y + (curr.y - prev.y) * t;
          if (!drawing) ctx.moveTo(cx + prev.x * R, cy - prev.y * R);
          ctx.lineTo(cx + hx * R, cy - hy * R);
          drawing = false;
        } else if (prev.z < 0 && curr.z >= 0) {
          const t = prev.z / (prev.z - curr.z);
          const hx = prev.x + (curr.x - prev.x) * t;
          const hy = prev.y + (curr.y - prev.y) * t;
          ctx.moveTo(cx + hx * R, cy - hy * R);
          ctx.lineTo(cx + curr.x * R, cy - curr.y * R);
          drawing = true;
        } else {
          drawing = false;
        }
        prev = curr;
      }
    }

    traceVisiblePolyline(ctx, pts, projectPt, cx, cy, R) {
      let drawing = false;
      for (let i = 0; i < pts.length; i++) {
        const p = projectPt(pts[i]);
        if (p.z >= 0) {
          const sx = cx + p.x * R;
          const sy = cy - p.y * R;
          if (!drawing) {
            ctx.moveTo(sx, sy);
            drawing = true;
          } else {
            ctx.lineTo(sx, sy);
          }
        } else {
          drawing = false;
        }
      }
    }

    drawMap(ctx, p) {
      const cx = this.width * 0.5;
      const cy = this.height * 0.5;
      const scale = this.getMapScale();
      const ox = this.mapCam.cx;
      const oy = this.mapCam.cy;

      const toX = (nx) => cx + (nx - ox) * scale;
      const toY = (ny) => cy - (ny - oy) * scale;

      // Natural Earth ocean oval clip
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < this.mapOutline.length; i++) {
        const [nx, ny] = this.mapOutline[i];
        if (i === 0) ctx.moveTo(toX(nx), toY(ny));
        else ctx.lineTo(toX(nx), toY(ny));
      }
      ctx.closePath();
      ctx.fillStyle = p.oceanCenter;
      ctx.fill();
      ctx.clip();

      // Graticule
      ctx.beginPath();
      ctx.strokeStyle = p.graticule;
      ctx.lineWidth = 0.8;
      for (let i = 0; i < this.graticule.length; i++) {
        const line = this.graticule[i];
        for (let j = 0; j < line.length; j++) {
          const sx = toX(line[j].nx);
          const sy = toY(line[j].ny);
          if (j === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
      }
      ctx.stroke();

      // Landmass fill
      if (this.world.landRings.length > 0) {
        ctx.beginPath();
        for (let i = 0; i < this.world.landRings.length; i++) {
          const ring = this.world.landRings[i];
          ctx.moveTo(toX(ring[0].nx), toY(ring[0].ny));
          for (let j = 1; j < ring.length; j++) {
            ctx.lineTo(toX(ring[j].nx), toY(ring[j].ny));
          }
          ctx.closePath();
        }
        ctx.fillStyle = p.landFill;
        ctx.fill();
      }

      // Country borders
      if (this.world.countryRings.length > 0) {
        ctx.beginPath();
        for (let i = 0; i < this.world.countryRings.length; i++) {
          const ring = this.world.countryRings[i];
          ctx.moveTo(toX(ring[0].nx), toY(ring[0].ny));
          for (let j = 1; j < ring.length; j++) {
            ctx.lineTo(toX(ring[j].nx), toY(ring[j].ny));
          }
          ctx.closePath();
        }
        ctx.strokeStyle = p.countryStroke;
        ctx.lineWidth = 0.65;
        ctx.stroke();
      }

      // Coastline stroke
      if (this.world.landRings.length > 0) {
        ctx.beginPath();
        for (let i = 0; i < this.world.landRings.length; i++) {
          const ring = this.world.landRings[i];
          ctx.moveTo(toX(ring[0].nx), toY(ring[0].ny));
          for (let j = 1; j < ring.length; j++) {
            ctx.lineTo(toX(ring[j].nx), toY(ring[j].ny));
          }
          ctx.closePath();
        }
        ctx.strokeStyle = p.landStroke;
        ctx.lineWidth = 0.9;
        ctx.stroke();
      }

      ctx.restore();

      // Map outer neatline
      ctx.beginPath();
      for (let i = 0; i < this.mapOutline.length; i++) {
        const [nx, ny] = this.mapOutline[i];
        if (i === 0) ctx.moveTo(toX(nx), toY(ny));
        else ctx.lineTo(toX(nx), toY(ny));
      }
      ctx.closePath();
      ctx.strokeStyle = p.sphereRim;
      ctx.lineWidth = 1;
      ctx.stroke();

      // Project pins
      for (let i = 0; i < this.pins.length; i++) {
        const pin = this.pins[i];
        const sx = toX(pin.nx);
        const sy = toY(pin.ny);
        if (sx < -24 || sx > this.width + 24 || sy < -24 || sy > this.height + 24) continue;
        const count = this.getPinPhotosForYear(pin).length;
        this.screenPins.push({
          pin,
          x: sx,
          y: sy,
          z: 1,
          count,
          dimmed: count === 0,
        });
      }
    }

    drawPins(ctx, p) {
      // Draw dimmed first, then normal, then selected/hovered on top
      const sorted = this.screenPins.slice().sort((a, b) => {
        const rank = (sp) => {
          if (this.hoveredPin && this.hoveredPin.pin.place === sp.pin.place) return 3;
          if (this.activePlace === sp.pin.place) return 2;
          if (!sp.dimmed) return 1;
          return 0;
        };
        return rank(a) - rank(b);
      });

      const showZoomLabels =
        (this.mode === "map" && this.mapCam.zoom >= 2.3) ||
        (this.mode === "globe" && this.globe.zoom >= 1.9);
      const placedLabels = [];

      for (let i = 0; i < sorted.length; i++) {
        const sp = sorted[i];
        const isHovered = this.hoveredPin && this.hoveredPin.pin.place === sp.pin.place;
        const isSelected = this.activePlace === sp.pin.place;
        const baseR = 3.8 + Math.min(2.6, Math.sqrt(Math.max(1, sp.count)) * 0.9);
        const r = isHovered || isSelected ? baseR + 1.4 : baseR;

        // Animated pulse halo + delicate expanding ring on selected or hovered pin
        if ((isHovered || isSelected) && !sp.dimmed) {
          const pulse = 0.5 + 0.5 * Math.sin(this.pulsePhase);
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, r + 4.5 + pulse * 6, 0, TWO_PI);
          ctx.fillStyle = p.pinGlow;
          ctx.fill();

          ctx.beginPath();
          ctx.arc(sp.x, sp.y, r + 6.5 + pulse * 8.5, 0, TWO_PI);
          ctx.strokeStyle = p.pinFill;
          ctx.lineWidth = 1;
          ctx.globalAlpha = (1 - pulse * 0.65) * 0.55;
          ctx.stroke();
          ctx.globalAlpha = this.explore ? 1 : p.dark ? 0.88 : 0.84;
        } else if (!sp.dimmed) {
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, r + 3, 0, TWO_PI);
          ctx.fillStyle = p.pinGlow;
          ctx.fill();
        }

        // Core dot
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, r, 0, TWO_PI);
        ctx.fillStyle = sp.dimmed ? p.pinDim : p.pinFill;
        ctx.fill();
        ctx.lineWidth = isHovered || isSelected ? 2 : 1.4;
        ctx.strokeStyle = p.pinStroke;
        ctx.stroke();

        // City label pill only in interactive Explore mode (keeps ambient backdrop whisper-clean)
        if (this.explore && ((isSelected && !isHovered) || (showZoomLabels && !sp.dimmed && !isHovered))) {
          this.drawPinLabel(ctx, p, sp, placedLabels, isSelected);
        }
      }
    }

    drawPinLabel(ctx, p, sp, placedLabels, priority) {
      const label = sp.pin.place.split(",")[0];
      ctx.font = '500 11px "Inter", -apple-system, BlinkMacSystemFont, sans-serif';
      const textW = ctx.measureText(label).width;
      const boxW = textW + 12;
      const boxH = 20;
      const lx = sp.x + 10;
      const ly = sp.y - boxH / 2;

      if (lx + boxW > this.width - 8 || ly < 6 || ly + boxH > this.height - 6) return;

      const overlaps = placedLabels.some(
        (b) => lx < b.x + b.w + 4 && lx + boxW + 4 > b.x && ly < b.y + b.h + 2 && ly + boxH + 2 > b.y
      );
      if (overlaps && !priority) return;

      placedLabels.push({ x: lx, y: ly, w: boxW, h: boxH });

      ctx.save();
      ctx.beginPath();
      if (typeof ctx.roundRect === "function") {
        ctx.roundRect(lx, ly, boxW, boxH, 5);
      } else {
        ctx.rect(lx, ly, boxW, boxH);
      }
      ctx.fillStyle = p.labelBg;
      ctx.fill();
      ctx.strokeStyle = p.labelBorder;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = p.labelText;
      ctx.textBaseline = "middle";
      ctx.fillText(label, lx + 6, ly + boxH / 2 + 0.5);
      ctx.restore();
    }
  }

  window.FootprintsAtlas = FootprintsAtlas;
})();
