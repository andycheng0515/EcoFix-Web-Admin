
(() => {
  "use strict";

  const ENDPOINT = "/api/admin/facilities";
  const CENTRE = [2.29, 111.83];

  const types = {
    recycling_center: ["Recycling Centre", "Recycling Centre", "#247548", "R", "category-recycling"],
    recycling_point: ["Recycling Point", "Recycling Centre", "#247548", "R", "category-recycling"],
    waste_disposal: ["Waste Disposal", "Waste Disposal", "#3b82c4", "W", "category-waste"],
    waste_collection: ["Waste Collection", "Waste Disposal", "#3b82c4", "W", "category-waste"],
    public_dustbin: ["Public Dustbin", "Public Dustbin", "#d19a30", "B", "category-dustbin"]
  };

  // ==========================================
  // DOM Elements
  // ==========================================

  const $ = id => document.getElementById(id);

  const form = $("facilityForm");
  const section = $("facilityFormSection");
  const name = $("facilityName");
  const type = $("facilityCategory");
  const address = $("facilityAddress");
  const lat = $("latitude");
  const lng = $("longitude");
  const search = $("searchFacility");
  const filter = $("facilityFilter");
  const tbody = $("facilityTableBody");
  const dialog = $("deleteDialog");
  const add = $("addFacility");
  const save = form.querySelector('[type="submit"]');
  const cancel = $("cancelFacility");
  const confirmDelete = $("confirmDelete");
  const cancelDelete = $("cancelDelete");

  const directory = tbody.closest(".dashboard-card");
  const connection = directory.querySelector(".demo-label");
  const notice = document.querySelector(".map-notice");

  let facilities = [];
  let auth, apiRequest, user;
  let ready = false, busy = false, leaving = false;
  let editingId = null, deletingId = null;
  let map, layer, selection, toastTimer;

  const markers = new Map();

  // ==========================================
  // Live Data Controls
  // ==========================================

  const refresh = document.createElement("button");

  refresh.type = "button";
  refresh.className = "secondary-button";
  refresh.textContent = "Refresh";

  connection.before(refresh);
  connection.classList.remove("demo-label");
  connection.style.fontSize = "12px";
  connection.style.color = "var(--text-secondary)";

  const message = document.createElement("p");

  message.className = "map-notice";
  message.setAttribute("role", "status");
  message.style.whiteSpace = "pre-wrap";
  message.hidden = true;

  directory.querySelector(".facility-filters")
    .before(message);

  // ==========================================
  // Demo Facility Checkbox
  // ==========================================

  const demo = document.createElement("input");

  demo.type = "checkbox";
  demo.id = "facilityIsDemo";
  demo.checked = demo.defaultChecked = true;
  demo.style.width = "auto";

  const demoLabel = document.createElement("label");

  demoLabel.className = "full-width";
  demoLabel.style.display = "flex";
  demoLabel.style.alignItems = "center";
  demoLabel.style.gap = "8px";

  demoLabel.append(
    demo,
    "Demo facility (test location only)"
  );

  form.querySelector(".facility-form-grid")
    .append(demoLabel);

  name.maxLength = 120;
  address.maxLength = 500;
  address.required = false;
  address.placeholder = "Address or description (optional)";

  form.querySelector('label[for="facilityAddress"]')
    .textContent = "Address / Description";

  type.replaceChildren(
    ...Object.entries(types).map(
      ([key, info]) => new Option(info[0], key)
    )
  );

  const mapHeading = notice.parentElement
    .querySelector(".card-heading p");

  if (mapHeading) {
    mapHeading.textContent =
      "Facility locations from EcoFix Backend.";
  }

  notice.textContent =
    "Demo locations are not verified public facilities. " +
    "Confirm real locations before publishing.";

  document.querySelector('[data-category="All"] small')
    .textContent = "All active facilities";

  // ==========================================
  // Feedback
  // ==========================================

  function tell(text) {
    message.textContent = text;
    message.hidden = !text;
  }

  function toast(text) {
    const el = $("toast");

    el.textContent = text;
    el.classList.add("show");

    clearTimeout(toastTimer);

    toastTimer = setTimeout(
      () => el.classList.remove("show"),
      4000
    );
  }

  // ==========================================
  // Session and Control Protection
  // ==========================================

  function current() {
    return !leaving &&
      !!user &&
      auth?.auth?.currentUser?.uid === user.uid;
  }

  function canWrite() {
    return current() && ready && !busy;
  }

  function canOpen() {
    return canWrite() &&
      section.classList.contains("hidden") &&
      !dialog.open;
  }

  function controls() {

    add.disabled = !canOpen();

    refresh.disabled =
      busy ||
      !current() ||
      !section.classList.contains("hidden") ||
      dialog.open;

    for (const el of [
      name,
      type,
      address,
      lat,
      lng,
      demo,
      save,
      cancel,
      confirmDelete,
      cancelDelete
    ]) {
      el.disabled = busy || !ready;
    }

    tbody.querySelectorAll("button").forEach(el => {
      el.disabled = !canOpen();
    });
  }

  // ==========================================
  // Validation
  // ==========================================

  function validId(id) {
    return typeof id === "string" &&
      /^[A-Za-z0-9_-]{1,128}$/.test(id) &&
      !/^__.*__$/.test(id);
  }

  function validCoords(a, b) {
    return Number.isFinite(a) &&
      Number.isFinite(b) &&
      Math.abs(a) <= 90 &&
      Math.abs(b) <= 180;
  }

  function normalize(f) {

    if (
      !f ||
      !validId(f.id) ||
      typeof f.name !== "string" ||
      !f.name.trim() ||
      !Object.hasOwn(types, f.type) ||
      typeof f.description !== "string" ||
      !validCoords(f.latitude, f.longitude) ||
      f.isActive !== true ||
      typeof f.isDemo !== "boolean"
    ) {
      throw new Error(
        "Invalid facility data returned by the server."
      );
    }

    return f;
  }

  // ==========================================
  // Search and Filter
  // ==========================================

  function filtered() {

    const q = search.value.trim().toLowerCase();

    return facilities.filter(f =>

      (
        filter.value === "All" ||
        types[f.type][1] === filter.value
      ) &&

      [
        f.id,
        f.name,
        f.description,
        types[f.type][0],
        f.isDemo ? "demo" : ""
      ].join(" ").toLowerCase().includes(q)

    );
  }

  // ==========================================
  // Table Action Buttons
  // ==========================================

  function action(label, handler, extra = "") {

    const button = document.createElement("button");

    button.type = "button";
    button.className = "action-button " + extra;
    button.textContent = label;
    button.disabled = !canOpen();

    button.addEventListener("click", () => {
      if (canOpen()) handler();
    });

    return button;
  }

  // ==========================================
  // Map Popup
  // ==========================================

  function popup(f) {

    const el = document.createElement("div");

    el.className = "facility-popup";

    for (const [tag, text] of [
      ["strong", f.name],
      ["p", types[f.type][0]],
      ["p", f.description],
      ["small", f.isDemo
        ? "Demo facility — test location only"
        : "Not marked as demo"]
    ]) {

      const child = document.createElement(tag);

      child.textContent = text;
      el.append(child);
    }

    return el;
  }

  // ==========================================
  // Render Statistics, Table and Map
  // ==========================================

  function render() {

    $("totalFacilities").textContent =
      ready ? facilities.length : "—";

    for (const [id, group] of [
      ["recyclingCount", "Recycling Centre"],
      ["wasteCount", "Waste Disposal"],
      ["dustbinCount", "Public Dustbin"]
    ]) {

      $(id).textContent = ready

        ? facilities.filter(
            f => types[f.type][1] === group
          ).length

        : "—";
    }

    const items = ready ? filtered() : [];

    $("facilityCount").textContent = ready

      ? `${items.length} of ${facilities.length} facilities`

      : "Facilities not loaded";

    tbody.replaceChildren();

    if (layer) layer.clearLayers();

    markers.clear();

    if (!items.length) {

      const cell = tbody.insertRow().insertCell();

      cell.colSpan = 6;

      cell.textContent = ready

        ? "No matching facilities."

        : "No live data available.";
    }

    for (const f of items) {

      const row = tbody.insertRow();

      row.insertCell().textContent = f.id;

      const title = row.insertCell();

      title.textContent = f.name;

      // Clearly identify test facilities.

      if (f.isDemo) {

        const tag = document.createElement("small");

        tag.textContent = "Demo facility";
        tag.style.display = "block";
        tag.style.color = "var(--text-secondary)";

        title.append(tag);
      }

      // Facility category.

      const badge = document.createElement("span");

      badge.className =
        "facility-category " + types[f.type][4];

      badge.textContent = types[f.type][0];

      row.insertCell().append(badge);

      // Address / description.

      row.insertCell().textContent =
        f.description || "—";

      // GPS coordinates.

      const coords = row.insertCell();

      coords.className = "coordinate-text";

      coords.textContent =
        `${f.latitude.toFixed(5)}, ` +
        `${f.longitude.toFixed(5)}`;

      // Action buttons.

      const actions = document.createElement("div");

      actions.className = "facility-actions";

      actions.append(
        action("Map", () => focus(f.id)),
        action("Edit", () => openForm(f)),
        action(
          "Delete",
          () => askDelete(f),
          "delete-action"
        )
      );

      row.insertCell().append(actions);

      // Map marker.

      if (layer) {

        const [, , colour, symbol] = types[f.type];

        const icon = L.divIcon({

          className: "facility-marker",

          html:
            `<div class="facility-pin"
                  style="background:${colour}">
                <span>${symbol}</span>
             </div>`,

          iconSize: [28, 28],
          iconAnchor: [14, 27],
          popupAnchor: [0, -25]

        });

        markers.set(
          f.id,

          L.marker(
            [f.latitude, f.longitude],
            { icon }
          )
          .addTo(layer)
          .bindPopup(popup(f))
        );
      }
    }

    document.querySelectorAll("[data-category]")
      .forEach(card => {

        const selected =
          card.dataset.category === filter.value;

        card.classList.toggle("selected", selected);

        card.setAttribute(
          "aria-pressed",
          String(selected)
        );
      });

    controls();
  }

  // ==========================================
  // Map Coordinate Selection
  // ==========================================

  function coords() {

    if (!lat.value.trim() || !lng.value.trim()) {
      return null;
    }

    const a = Number(lat.value);
    const b = Number(lng.value);

    return validCoords(a, b) ? [a, b] : null;
  }

  function clearSelection() {

    if (map && selection) {
      map.removeLayer(selection);
    }

    selection = null;
  }

  function selectLocation() {

    if (!map) return;

    clearSelection();

    const point = coords();

    if (point) {

      selection = L.circleMarker(point, {

        radius: 12,
        color: "white",
        weight: 3,
        fillColor: "#7c3aed",
        fillOpacity: 1,
        interactive: false

      }).addTo(map);
    }
  }

  function focus(id) {

    const marker = markers.get(id);

    if (!map || !marker) {
      return toast("Map unavailable.");
    }

    map.setView(marker.getLatLng(), 16);

    marker.openPopup();

    $("facilityMap").scrollIntoView({
      block: "center"
    });
  }

  // ==========================================
  // Initialise Leaflet Map
  // ==========================================

  function initMap() {

    if (typeof L === "undefined") {

      $("facilityMap").textContent =
        "Map unavailable. Enter GPS coordinates manually.";

      return;
    }

    map = L.map("facilityMap")
      .setView(CENTRE, 13);

    L.tileLayer(

      "https://tile.openstreetmap.org/{z}/{x}/{y}.png",

      {
        maxZoom: 19,

        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">' +
          'OpenStreetMap</a> contributors'
      }

    ).addTo(map).on("tileerror", () => {

      notice.textContent =
        "Some map tiles failed to load. " +
        "Demo locations are not verified public facilities.";
    });

    layer = L.layerGroup().addTo(map);

    map.on("click", e => {

      if (
        !canWrite() ||
        section.classList.contains("hidden")
      ) {
        return;
      }

      lat.value = e.latlng.lat.toFixed(5);
      lng.value = e.latlng.lng.toFixed(5);

      selectLocation();
    });
  }

  // ==========================================
  // Add and Edit Facility Form
  // ==========================================

  function closeForm() {

    section.classList.add("hidden");

    editingId = null;

    form.reset();

    clearSelection();

    controls();
  }

  function openForm(f = null) {

    form.reset();

    clearSelection();

    editingId = f?.id ?? null;

    $("formTitle").textContent =
      f ? "Edit facility" : "Add facility";

    if (f) {

      name.value = f.name;
      type.value = f.type;
      address.value = f.description;
      lat.value = f.latitude;
      lng.value = f.longitude;
      demo.checked = f.isDemo;

      if (map) {

        map.setView(
          [f.latitude, f.longitude],
          15
        );
      }
    }

    section.classList.remove("hidden");

    selectLocation();

    section.scrollIntoView({
      block: "start"
    });

    name.focus({
      preventScroll: true
    });

    controls();
  }

  // ==========================================
  // Delete Confirmation
  // ==========================================

  function askDelete(f) {

    deletingId = f.id;

    $("deleteMessage").textContent =
      `Deactivate "${f.name}"? ` +
      "It will disappear from the resident app after refresh. " +
      "Its database record will be retained.";

    dialog.showModal();

    controls();
  }

  // ==========================================
  // Session Error Handling
  // ==========================================

  async function sessionError(error) {

    if (leaving) return true;

    if (
      !current() ||
      error.status === 401 ||
      error.status === 403
    ) {

      leaving = true;
      ready = false;
      facilities = [];

      render();

      try {
        await auth.logoutAdmin();
      } catch (_) {}

      location.replace("../index.html");

      return true;
    }

    return false;
  }

  // ==========================================
  // GET Facilities API
  // ==========================================

  async function fetchFacilities() {

    const data = await apiRequest(
      ENDPOINT,
      { user }
    );

    if (!current()) {
      throw new Error("Session changed.");
    }

    if (
      !Array.isArray(data.facilities) ||
      data.count !== data.facilities.length
    ) {
      throw new Error(
        "Invalid facilities response."
      );
    }

    const items = data.facilities.map(normalize);

    if (
      new Set(items.map(f => f.id)).size !==
      items.length
    ) {
      throw new Error(
        "Duplicate facility IDs."
      );
    }

    facilities = items;

    ready = true;
  }

  async function load() {

    if (busy || !current()) return;

    busy = true;
    ready = false;
    facilities = [];

    connection.textContent = "Loading...";

    tell("");

    render();

    try {

      await fetchFacilities();

      connection.textContent = "Live Data";

    } catch (error) {

      if (!(await sessionError(error))) {

        connection.textContent = "Unavailable";

        tell(
          `${error.message} Click Refresh to retry.`
        );
      }

    } finally {

      busy = false;

      if (!leaving) render();
    }
  }

  // ==========================================
  // POST, PATCH and DELETE Facilities API
  // ==========================================

  async function mutate(method, id, body = null) {

    if (!canWrite()) return;

    busy = true;

    tell("");

    controls();

    let confirmed = false;

    try {

      const result = await apiRequest(

        id
          ? `${ENDPOINT}/${encodeURIComponent(id)}`
          : ENDPOINT,

        {
          user,
          method,
          body
        }

      );

      if (!current()) {
        throw new Error("Session changed.");
      }

      // Confirm the backend response.

      if (
        !validId(result.facilityId) ||
        (id && result.facilityId !== id) ||
        (
          method !== "POST" &&
          typeof result.changed !== "boolean"
        )
      ) {
        throw new Error(
          "Write response could not be confirmed."
        );
      }

      confirmed = true;

      closeForm();

      if (dialog.open) dialog.close();

      // Reload actual database data.

      ready = false;
      facilities = [];

      connection.textContent = "Loading...";

      render();

      await fetchFacilities();

      connection.textContent = "Live Data";

      search.value = "";
      filter.value = "All";

      toast(
        result.message || "Facility saved."
      );

    } catch (error) {

      if (!(await sessionError(error))) {

        ready = false;
        facilities = [];

        closeForm();

        if (dialog.open) dialog.close();

        connection.textContent = "Refresh required";

        tell(

          confirmed

            ? `Change saved, but reload failed: ${error.message}. Click Refresh.`

            : `Request failed or could not be confirmed: ${error.message}. Refresh and check the list before trying again.`

        );
      }

    } finally {

      busy = false;

      if (!leaving) render();
    }
  }

  // ==========================================
  // Save Facility
  // ==========================================

  form.addEventListener("submit", e => {

    e.preventDefault();

    if (!canWrite()) return;

    const point = coords();

    if (
      !name.value.trim() ||
      name.value.trim().length > 120 ||
      address.value.trim().length > 500 ||
      !Object.hasOwn(types, type.value) ||
      !point
    ) {
      return toast(
        "Please enter valid facility details."
      );
    }

    // Prevent accidental publication of demo data.

    if (
      !demo.checked &&
      !window.confirm(
        "Confirm that the real facility and its coordinates have been checked. Continue?"
      )
    ) {
      return;
    }

    mutate(

      editingId ? "PATCH" : "POST",

      editingId,

      {
        name: name.value.trim(),
        type: type.value,
        description: address.value.trim(),
        latitude: point[0],
        longitude: point[1],
        isDemo: demo.checked
      }

    );
  });

  // ==========================================
  // Facility Form Events
  // ==========================================

  add.addEventListener("click", () => {
    if (canOpen()) openForm();
  });

  cancel.addEventListener("click", () => {
    if (!busy) closeForm();
  });

  confirmDelete.addEventListener("click", () => {

    if (deletingId) {
      mutate("DELETE", deletingId);
    }
  });

  cancelDelete.addEventListener("click", () => {
    if (!busy) dialog.close();
  });

  dialog.addEventListener("cancel", e => {
    if (busy) e.preventDefault();
  });

  dialog.addEventListener("close", () => {

    deletingId = null;

    controls();
  });

  refresh.addEventListener("click", load);

  lat.addEventListener("input", selectLocation);

  lng.addEventListener("input", selectLocation);

  $("resetMap").addEventListener("click", () => {

    if (map) {

      map.setView(CENTRE, 13);

      map.closePopup();
    }
  });

  // ==========================================
  // Search and Filter Events
  // ==========================================

  search.addEventListener("input", render);

  filter.addEventListener("change", render);

  $("resetFacilityFilters")
    .addEventListener("click", () => {

      search.value = "";

      filter.value = "All";

      render();
    });

  document.querySelectorAll("[data-category]")
    .forEach(card => {

      card.addEventListener("click", () => {

        filter.value = card.dataset.category;

        render();
      });
    });

  // ==========================================
  // Responsive Sidebar
  // ==========================================

  const sidebar = $("sidebar");

  const menu = $("menuToggle");

  function closeSidebar() {

    sidebar.classList.remove("open");

    menu.setAttribute(
      "aria-expanded",
      "false"
    );
  }

  menu.addEventListener("click", () => {

    menu.setAttribute(

      "aria-expanded",

      String(
        sidebar.classList.toggle("open")
      )

    );
  });

  document.addEventListener("click", e => {

    if (
      !sidebar.contains(e.target) &&
      !menu.contains(e.target)
    ) {
      closeSidebar();
    }
  });

  document.addEventListener("keydown", e => {

    if (e.key === "Escape") {
      closeSidebar();
    }
  });

  // ==========================================
  // Page Lifecycle
  // ==========================================

  window.addEventListener("pagehide", () => {

    leaving = true;
    ready = false;
    facilities = [];

    render();

    clearTimeout(toastTimer);
  });

  window.addEventListener("pageshow", () => {

    if (map) map.invalidateSize();
  });

  // ==========================================
  // Initialise Real Backend Integration
  // ==========================================

  async function start() {

    connection.textContent = "Connecting...";

    render();

    try {

      initMap();

      [auth, { apiRequest }] = await Promise.all([

        import(
          new URL(
            "../js/auth.js",
            location.href
          ).href
        ),

        import(
          new URL(
            "../js/api.js",
            location.href
          ).href
        )

      ]);

      user = await auth.waitForAuthReady();

      if (leaving) return;

      if (!current()) {

        location.replace("../index.html");

        return;
      }

      await load();

    } catch (error) {

      if (!leaving) {

        connection.textContent = "Unavailable";

        tell(
          "Unable to initialize facilities. Reload this page. " +
          error.message
        );
      }
    }
  }

  start();

})();
