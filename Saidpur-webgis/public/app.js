
"use strict";


/* =========================================
   1. APPLICATION STATE
========================================= */

const $ = id => document.getElementById(id);

let map;
let facilityLayer;
let activeBasemap;

let allFeatures = [];
let visibleFeatures = [];

let selectedId = null;
let navigationVersion = 0;
let requestVersion = 0;

let adminToken = "";
let editingId = null;
let pendingAdminId = null;
let adminBusy = false;

let userMarker = null;
let userAccuracy = null;

const markers = new Map();
const basemaps = {};

const reducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
).matches;


/* =========================================
   2. SVG ICONS
========================================= */

const icons = {

    restaurant: `
        <path d="M3 2v7a3 3 0 0 0 6 0V2"/>
        <path d="M6 2v20"/>
        <path d="M18 2c-4 4-5 8-5 12h5"/>
        <path d="M18 2v20"/>
    `,

    tourism: `
        <path d="M2 9 12 3l10 6"/>
        <path d="M3 10h18M5 10v9M10 10v9"/>
        <path d="M14 10v9M19 10v9M2 21h20"/>
    `,

    visitor: `
        <circle cx="12" cy="12" r="9"/>
        <path d="M12 11v6M12 7h.01"/>
    `,

    layers: `
        <path d="m12 3 10 6-10 6L2 9Z"/>
        <path d="m2 13 10 6 10-6"/>
        <path d="m2 17 10 6 10-6"/>
    `,

    pin: `
        <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/>
        <circle cx="12" cy="10" r="2.5"/>
    `,

    info: `
        <circle cx="12" cy="12" r="9"/>
        <path d="M12 11v6M12 7h.01"/>
    `,

    search: `
        <circle cx="10.5" cy="10.5" r="6.5"/>
        <path d="m16 16 5 5"/>
    `,

    locate: `
        <circle cx="12" cy="12" r="7"/>
        <circle cx="12" cy="12" r="2"/>
        <path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>
    `,

    fit: `
        <path d="M8 3H3v5M16 3h5v5"/>
        <path d="M3 16v5h5M21 16v5h-5"/>
    `,

    download: `
        <path d="M12 3v12m-5-5 5 5 5-5"/>
        <path d="M4 16v5h16v-5"/>
    `,

    arrow: `
        <path d="m9 5 7 7-7 7"/>
    `
};


function icon(name) {

    return `
        <svg xmlns="http://www.w3.org/2000/svg"
             viewBox="0 0 24 24"
             fill="none"
             stroke="currentColor"
             stroke-width="1.9"
             stroke-linecap="round"
             stroke-linejoin="round"
             aria-hidden="true">

            ${icons[name] || icons.info}

        </svg>
    `;
}


function initializeIcons() {

    document.querySelectorAll("[data-icon]").forEach(node => {

        node.innerHTML = icon(node.dataset.icon);

    });
}


/* =========================================
   3. DOM HELPERS
========================================= */

function element(tag, text, className) {

    const node = document.createElement(tag);

    if (text !== null && text !== undefined) {
        node.textContent = String(text);
    }

    if (className) {
        node.className = className;
    }

    return node;
}


function categoryStyle(category) {

    if (category === "Restaurant") {
        return "restaurant";
    }

    if (category === "Tourism") {
        return "tourism";
    }

    return "visitor";
}


function createSymbol(category, className) {

    const style = categoryStyle(category);

    const symbol = element(
        "span",
        null,
        `${className} ${style}`
    );

    symbol.innerHTML = icon(style);

    return symbol;
}


function setStatus(message) {

    $("map-status").textContent = message;
}


function setConnection(connected) {

    $("connection").classList.toggle(
        "connected", connected
    );

    $("connection").classList.toggle(
        "offline", !connected
    );

    $("connection-text").textContent = connected
        ? "Database connected"
        : "Database unavailable";
}


function featureById(id) {

    return allFeatures.find(feature =>
        Number(feature.properties.facility_id) === Number(id)
    );
}


function coordinatesOf(feature) {

    const [longitude, latitude] = feature.geometry.coordinates;

    return [latitude, longitude];
}


/* =========================================
   4. API COMMUNICATION
========================================= */

async function api(url, options = {}) {

    const response = await fetch(url, {

        ...options,

        cache: "no-store",

        headers: {

            Accept: "application/json",

            ...(options.headers || {})

        }

    });

    const data = await response.json();

    if (!response.ok) {

        throw new Error(
            data.error || `Request failed (${response.status})`
        );
    }

    return data;
}


function adminRequest(url, method, body, token = adminToken) {

    return api(url, {

        method,

        headers: {

            "Content-Type": "application/json",
            "x-token": token

        },

        body: body === undefined
            ? undefined
            : JSON.stringify(body)

    });
}


/* =========================================
   5. INITIALIZE LEAFLET MAP
========================================= */

function initializeMap() {

    map = L.map("map", {

        zoomControl: true,
        minZoom: 3,
        maxZoom: 20,

        zoomAnimation: !reducedMotion,
        fadeAnimation: !reducedMotion

    }).setView([33.7425, 73.068], 16);


    initializeBasemaps();


    // Cluster nearby markers without changing stored coordinates.

    facilityLayer = L.markerClusterGroup({

        maxClusterRadius: 34,

        spiderfyOnMaxZoom: true,

        spiderfyDistanceMultiplier: 1.5,

        showCoverageOnHover: false,

        zoomToBoundsOnClick: true,

        removeOutsideVisibleBounds: true,

        animate: !reducedMotion,

        iconCreateFunction(cluster) {

            const count = cluster.getChildCount();

            return L.divIcon({

                html: `<div class="cluster-bubble">${count}</div>`,

                className: "custom-cluster",

                iconSize: [29, 29]

            });
        }

    }).addTo(map);


    L.control.scale({

        position: "bottomleft",
        imperial: false

    }).addTo(map);


    if ("ResizeObserver" in window) {

        const observer = new ResizeObserver(() => {

            map.invalidateSize({ pan: false });

        });

        observer.observe($("map"));
    }


    window.addEventListener("resize", () => {

        map.invalidateSize({ pan: false });

    });
}


/* =========================================
   6. PUBLIC BASEMAPS — NO API KEYS
========================================= */

function initializeBasemaps() {

    const osmURL =
        "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

    const osmAttribution =
        '&copy; <a href="https://www.openstreetmap.org/copyright">' +
        "OpenStreetMap contributors</a>";


    // Standard street map

    basemaps.osm = L.tileLayer(osmURL, {

        maxZoom: 20,
        maxNativeZoom: 19,

        attribution: osmAttribution

    });


// Esri World Imagery satellite basemap

    basemaps.satellite = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        {
            maxZoom: 20,
            maxNativeZoom: 19,
        }
    );


    // Dark street map using public OSM tiles

    basemaps.dark = L.tileLayer(osmURL, {

        className: "dark-tiles",

        maxZoom: 20,

        maxNativeZoom: 19,

        attribution: osmAttribution

    });


    activeBasemap = basemaps.osm;

    activeBasemap.addTo(map);


    // Report unavailable tile services.

    Object.entries(basemaps).forEach(([name, layer]) => {

        layer.on("tileerror", () => {

            if (activeBasemap === layer) {

                setStatus(
                    `${name} tiles unavailable. Try another basemap.`
                );
            }

        });

    });
}


function changeBasemap(name) {

    const next = basemaps[name];

    if (!next || next === activeBasemap) {
        return;
    }

    if (activeBasemap) {
        map.removeLayer(activeBasemap);
    }

    next.addTo(map);

    activeBasemap = next;

    const names = {

        osm: "OpenStreetMap street view",

        satellite: "Sentinel-2 satellite imagery (2023)",

        dark: "Dark street view"

    };

    setStatus(names[name]);
}


/* =========================================
   7. CREATE SMALL FACILITY MARKERS
========================================= */

function createMarker(feature) {

    const p = feature.properties;

    const id = Number(p.facility_id);

    const style = categoryStyle(p.main_category);

    const markerIcon = L.divIcon({

        className: "custom-marker",

        html: `
            <div class="marker-symbol ${style}">
                ${icon(style)}
            </div>
        `,

        iconSize: [22, 25],

        iconAnchor: [11, 24],

        popupAnchor: [0, -24]

    });


    const marker = L.marker(

        coordinatesOf(feature),

        {

            icon: markerIcon,

            title: p.name,

            alt: p.name,

            keyboard: true

        }

    );


    marker.bindPopup(

        () => createPopup(feature),

        {

            className: "facility-popup",

            maxWidth: 280,

            minWidth: 200,

            autoPan: true,

            autoPanPadding: [12, 12],

            closeButton: true

        }

    );


    marker.on("click", () => {

        navigationVersion++;

        highlightFacility(id);

    });


    marker.on("popupopen", () => {

        highlightFacility(id);

    });


    markers.set(id, marker);

    return marker;
}


/* =========================================
   8. POPUP CONTENT
========================================= */

function safeWebsite(value) {

    if (!value) {
        return null;
    }

    try {

        const url = new URL(value);

        return ["http:", "https:"].includes(url.protocol)
            ? url.href
            : null;

    } catch {

        return null;
    }
}


function popupField(label, value, href = null) {

    if (
        value === null ||
        value === undefined ||
        String(value).trim() === ""
    ) {

        return null;
    }

    const row = element("div", null, "popup-field");

    const heading = element(
        "span",
        label,
        "popup-field-label"
    );

    const content = element(
        "span",
        null,
        "popup-value"
    );


    if (href) {

        const link = element("a", value);

        link.href = href;

        if (href.startsWith("http")) {

            link.target = "_blank";
            link.rel = "noopener noreferrer";

        }

        content.append(link);

    } else {

        content.textContent = value;
    }

    row.append(heading, content);

    return row;
}


function popupButton(text, action, primary = false) {

    const button = element(

        "button",

        text,

        primary
            ? "popup-action primary"
            : "popup-action"

    );

    button.type = "button";

    button.addEventListener("click", event => {

        event.stopPropagation();

        action(button);

    });

    return button;
}


function createPopup(feature) {

    const p = feature.properties;

    const id = Number(p.facility_id);

    const [latitude, longitude] = coordinatesOf(feature);

    const coordinateText =
        `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`;


    const popup = element("article", null, "popup-card");

    const header = element(

        "div",

        null,

        `popup-header ${categoryStyle(p.main_category)}`

    );

    header.append(

        element("span", p.main_category, "popup-category"),

        element("h3", p.name),

        element("p", p.subcategory || "Mapped facility")

    );


    // Attribute information in compact rows.

    const body = element("div", null, "popup-body");

    const phone = p.phone
        ? String(p.phone).replace(/[^\d+]/g, "")
        : "";

    const fields = [
        popupField(
            "Address",
            p.address
        ),
        popupField(
             "Contact",
             p.phone,
             phone ? `tel:${phone}` : null
        ),

        popupField(
            "Coordinates",
            coordinateText
        ),

        popupField(
             "Source",
             p.source
        )
    ];

    fields.filter(Boolean).forEach(field => {
         body.append(field);
    });


    // Four action buttons.

    const actions = element("div", null, "popup-actions");

    const directions = element(

        "a",

        "Get directions ↗",

        "popup-action primary"

    );

    directions.href =
        "https://www.google.com/maps/dir/?api=1&destination=" +
        encodeURIComponent(`${latitude},${longitude}`);

    directions.target = "_blank";
    directions.rel = "noopener noreferrer";


    const copy = popupButton(

        "Copy coordinates",

        async button => {

            try {

                await navigator.clipboard.writeText(
                    `${latitude}, ${longitude}`
                );

                button.textContent = "Copied ✓";

                setTimeout(() => {

                    button.textContent = "Copy coordinates";

                }, 1500);

            } catch {

                setStatus(
                    "Clipboard unavailable. Copy the displayed coordinates."
                );

            }

        }

    );


    const zoom = popupButton(

        "Zoom to facility",

        () => focusFacility(id)

    );


    const manage = popupButton(

        "Manage record",

        () => openAdmin(id)

    );


    actions.append(directions, copy, zoom, manage);

    const note = element(

        "div",

        "Facility information may need verification.",

        "popup-note"

    );

    popup.append(header, body, actions, note);

    return popup;
}


/* =========================================
   9. SIDEBAR NAVIGATION
========================================= */

function openTab(name) {

    document.querySelectorAll(".tab-button").forEach(button => {

        const active = button.dataset.tab === name;

        button.classList.toggle("active", active);

        button.setAttribute(
            "aria-pressed", String(active)
        );

    });


    ["tools", "places", "sources"].forEach(tab => {

        $(`panel-${tab}`).hidden = tab !== name;

    });
}


function initializeTabs() {

    document.querySelectorAll(".tab-button").forEach(button => {

        button.addEventListener("click", () => {

            openTab(button.dataset.tab);

        });

    });
}


/* =========================================
   10. RENDER COMPACT FACILITY CARDS
========================================= */

function renderList() {

    const list = $("facility-list");

    list.replaceChildren();

    if (!visibleFeatures.length) {

        list.append(

            element(
                "p",
                "No matching facilities.",
                "empty-state"
            )

        );

        return;
    }


    visibleFeatures.forEach(feature => {

        const p = feature.properties;

        const style = categoryStyle(p.main_category);

        const button = element(
            "button",
            null,
            "facility-card"
        );

        button.type = "button";

        button.dataset.id = p.facility_id;


        const content = element("div");

        content.append(

            element(
                "span",
                p.main_category,
                `category-label ${style}`
            ),

            element("strong", p.name),

            element(
                "small",
                p.subcategory || "Mapped facility"
            )

        );


        const arrow = element("span", null, "card-arrow");

        arrow.innerHTML = icon("arrow");

        button.append(

            createSymbol(p.main_category, "facility-symbol"),

            content,

            arrow

        );


        button.addEventListener("click", () => {

            focusFacility(Number(p.facility_id));

        });


        list.append(button);

    });
}


/* =========================================
   11. MAP SELECTION AND NAVIGATION
========================================= */

function highlightFacility(id) {

    selectedId = id;

    markers.forEach((marker, markerId) => {

        const selected = markerId === id;

        marker.setZIndexOffset(selected ? 1000 : 0);

        marker.getElement()?.classList.toggle(

            "marker-selected",

            selected

        );

    });


    document.querySelectorAll(".facility-card").forEach(card => {

        card.classList.toggle(

            "selected",

            Number(card.dataset.id) === id

        );

    });


    const feature = featureById(id);

    if (feature) {

        setStatus(`Selected: ${feature.properties.name}`);

    }
}


function focusFacility(id) {

    const feature = featureById(id);

    const marker = markers.get(id);

    if (!feature || !marker) {
        return;
    }


    const version = ++navigationVersion;

    map.stop();

    map.closePopup();

    highlightFacility(id);


    const revealMarker = () => {

        if (
            version !== navigationVersion ||
            markers.get(id) !== marker
        ) {

            return;
        }


        // Reveal markers hidden inside a cluster.
        // Identical or very close points are spiderfied.

        facilityLayer.zoomToShowLayer(marker, () => {

            if (
                version === navigationVersion &&
                markers.get(id) === marker
            ) {

                highlightFacility(id);

                marker.openPopup();

            }

        });

    };


    const target = L.latLng(coordinatesOf(feature));

    const zoom = Math.max(19, map.getZoom());


    if (
        map.getCenter().distanceTo(target) < 0.5 &&
        map.getZoom() === zoom
    ) {

        revealMarker();

        return;
    }


    map.once("moveend", revealMarker);


    if (reducedMotion) {

        map.setView(target, zoom, { animate: false });

    } else {

        map.flyTo(target, zoom, {

            animate: true,

            duration: 0.65

        });

    }
}


/* Fit map: cancel pending navigation and close every popup. */

function fitMap() {

    navigationVersion++;

    map.stop();

    map.closePopup();

    selectedId = null;


    markers.forEach(marker => {

        marker.setZIndexOffset(0);

        marker.getElement()?.classList.remove(
            "marker-selected"
        );

    });


    document.querySelectorAll(".facility-card").forEach(card => {

        card.classList.remove("selected");

    });


    if (!visibleFeatures.length) {

        setStatus("No visible facilities to display.");

        return;
    }


    // Use original database coordinates for map extent,
    // not temporarily displaced spiderfied markers.

    const bounds = L.latLngBounds(

        visibleFeatures.map(coordinatesOf)

    );

    map.fitBounds(bounds, {

        padding: [32, 32],

        maxZoom: 18,

        animate: !reducedMotion

    });


    setStatus(`${visibleFeatures.length} facilities displayed`);
}


/* =========================================
   12. CATEGORY AND SUBCATEGORY FILTERS
========================================= */

function updateSubcategories() {

    const category = $("category").value;

    const previous = $("subcategory").value;


    const types = [...new Set(

        allFeatures

            .filter(feature =>

                !category ||

                feature.properties.main_category === category

            )

            .map(feature => feature.properties.subcategory)

            .filter(Boolean)

    )].sort();


    $("subcategory").replaceChildren(

        new Option("All subcategories", "")

    );


    types.forEach(type => {

        $("subcategory").append(new Option(type, type));

    });


    if (types.includes(previous)) {

        $("subcategory").value = previous;

    }
}


function applyFilters() {

    navigationVersion++;

    map.stop();

    map.closePopup();

    selectedId = null;


    const category = $("category").value;

    const subcategory = $("subcategory").value;


    const enabled = new Set(

        [...document.querySelectorAll(
            "input[data-category]:checked"
        )].map(input => input.dataset.category)

    );


    visibleFeatures = allFeatures.filter(feature => {

        const p = feature.properties;

        return (

            enabled.has(p.main_category) &&

            (!category || p.main_category === category) &&

            (!subcategory || p.subcategory === subcategory)

        );

    });


    facilityLayer.clearLayers();

    markers.clear();


    facilityLayer.addLayers(

        visibleFeatures.map(createMarker)

    );


    renderList();


    $("result-count").textContent =
        `${visibleFeatures.length} of ${allFeatures.length} mapped places`;


    $("csv").disabled = !visibleFeatures.length;

    $("geojson").disabled = !visibleFeatures.length;


    setStatus(`${visibleFeatures.length} facilities displayed`);
}


function resetFilters() {

    $("category").value = "";

    $("subcategory").value = "";

    $("search").value = "";

    $("suggestions").hidden = true;


    document.querySelectorAll("input[data-category]")
        .forEach(input => {

            input.checked = true;

        });


    updateSubcategories();

    applyFilters();

    fitMap();
}


/* =========================================
   13. INSTANT SEARCH
========================================= */

function normalizeSearch(value) {

    return String(value || "")

        .normalize("NFKD")

        .replace(/[\u0300-\u036f]/g, "")

        .toLowerCase()

        .trim();
}


function searchScore(name, query) {

    const value = normalizeSearch(name);

    if (value === query) {
        return 0;
    }

    if (value.startsWith(query)) {
        return 1;
    }

    if (
        value.split(/\s+/)
            .some(word => word.startsWith(query))
    ) {

        return 2;
    }

    if (value.includes(query)) {
        return 3;
    }

    return Infinity;
}


function chooseSuggestion(id) {

    const feature = featureById(id);

    if (!feature) {
        return;
    }


    // Clear filters that could hide the requested record.

    $("category").value = "";

    $("subcategory").value = "";


    document.querySelectorAll("input[data-category]")
        .forEach(input => {

            if (
                input.dataset.category ===
                feature.properties.main_category
            ) {

                input.checked = true;

            }

        });


    $("search").value = "";

    $("suggestions").hidden = true;

    updateSubcategories();

    applyFilters();

    openTab("places");

    focusFacility(id);


    $("facility-list")

        .querySelector(`[data-id="${id}"]`)

        ?.scrollIntoView({

            block: "nearest",

            behavior: reducedMotion ? "auto" : "smooth"

        });
}


function showSuggestions() {

    const query = normalizeSearch($("search").value);

    const container = $("suggestions");

    container.replaceChildren();


    if (!query) {

        container.hidden = true;

        return;
    }


    const matches = allFeatures

        .map(feature => ({

            feature,

            score: searchScore(
                feature.properties.name, query
            )

        }))

        .filter(result => Number.isFinite(result.score))

        .sort((a, b) =>

            a.score - b.score ||

            a.feature.properties.name.localeCompare(
                b.feature.properties.name
            )

        )

        .slice(0, 8);


    container.hidden = false;


    if (!matches.length) {

        container.append(

            element("p", "No matching locations.", "empty-state")

        );

        return;
    }


    matches.forEach(({ feature }) => {

        const p = feature.properties;

        const button = element("button", null, "suggestion");

        button.type = "button";


        const content = element("div");

        content.append(

            element("strong", p.name),

            element(
                "small",
                p.subcategory || p.main_category
            )

        );


        button.append(

            createSymbol(p.main_category, "layer-symbol"),

            content

        );


        button.addEventListener("click", () => {

            chooseSuggestion(Number(p.facility_id));

        });


        container.append(button);

    });
}


function initializeSearch() {

    $("search").addEventListener("input", showSuggestions);


    $("search").addEventListener("keydown", event => {

        const first = $("suggestions").querySelector("button");

        if (event.key === "Enter" && first) {

            event.preventDefault();

            first.click();

        }

        if (event.key === "ArrowDown" && first) {

            event.preventDefault();

            first.focus();

        }

        if (event.key === "Escape") {

            $("suggestions").hidden = true;

        }

    });


    $("suggestions").addEventListener("keydown", event => {

        const buttons = [
            ...$("suggestions").querySelectorAll("button")
        ];

        const index = buttons.indexOf(document.activeElement);


        if (event.key === "ArrowDown" && buttons.length) {

            event.preventDefault();

            buttons[(index + 1) % buttons.length].focus();

        }


        if (event.key === "ArrowUp") {

            event.preventDefault();

            if (index <= 0) {

                $("search").focus();

            } else {

                buttons[index - 1].focus();

            }

        }


        if (event.key === "Escape") {

            $("suggestions").hidden = true;

            $("search").focus();

        }

    });
}


/* =========================================
   14. STATISTICS — ALL THREE CATEGORIES
========================================= */

function updateStatistics() {

    const counts = {

        Restaurant: 0,

        Tourism: 0,

        "Visitor Service": 0

    };


    allFeatures.forEach(feature => {

        const category = feature.properties.main_category;

        if (Object.hasOwn(counts, category)) {

            counts[category]++;

        }

    });


    $("total").textContent = allFeatures.length;

    $("restaurants").textContent = counts.Restaurant;

    $("tourism").textContent = counts.Tourism;

    $("services").textContent = counts["Visitor Service"];

}


/* =========================================
   15. FETCH FACILITIES FROM POSTGRESQL API
========================================= */

async function loadData(fit = false) {

    const currentRequest = ++requestVersion;

    setStatus("Loading facilities from PostgreSQL...");


    try {

        const data = await api("/api/facilities");


        if (currentRequest !== requestVersion) {
            return false;
        }


        if (
            data.type !== "FeatureCollection" ||
            !Array.isArray(data.features)
        ) {

            throw new Error("Invalid GeoJSON response");
        }


        allFeatures = data.features.filter(feature => {

            const coordinates = feature.geometry?.coordinates;

            return (

                feature.geometry?.type === "Point" &&

                Array.isArray(coordinates) &&

                Number.isFinite(coordinates[0]) &&

                Number.isFinite(coordinates[1]) &&

                feature.properties

            );

        });


        allFeatures.sort((a, b) =>

            a.properties.name.localeCompare(
                b.properties.name
            )

        );


        setConnection(true);

        updateStatistics();

        updateSubcategories();

        applyFilters();

        updateAdminOptions();

        showSuggestions();


        if (fit) {

            fitMap();

        }


        return true;

    } catch (error) {

        if (currentRequest === requestVersion) {

            setConnection(false);

            setStatus(error.message);

            console.error(error);

        }

        return false;
    }
}


/* =========================================
   16. DOWNLOAD CSV AND GEOJSON
========================================= */

function downloadFile(content, type, filename) {

    const blob = new Blob([content], { type });

    const url = URL.createObjectURL(blob);

    const link = element("a");

    link.href = url;

    link.download = filename;

    document.body.append(link);

    link.click();

    link.remove();


    setTimeout(() => {

        URL.revokeObjectURL(url);

    }, 1000);
}


function exportGeoJSON() {

    downloadFile(

        JSON.stringify({

            type: "FeatureCollection",

            features: visibleFeatures

        }, null, 2),

        "application/geo+json",

        "saidpur_facilities.geojson"

    );
}


function csvValue(value) {

    let text = String(value ?? "");

    // Protect spreadsheet users from formula injection.

    if (
        typeof value !== "number" &&
        /^[\s]*[=+\-@]/.test(text)
    ) {

        text = "'" + text;

    }

    return `"${text.replaceAll('"', '""')}"`;
}



function exportCSV() {

    const fields = [

        "facility_id",
        "name",
        "main_category",
        "subcategory",
        "latitude",
        "longitude",
        "address",
        "phone",
        "source"

    ];

    const rows = visibleFeatures.map(feature =>

        fields.map(field =>

            csvValue(feature.properties[field])

        ).join(",")

    );

    const content = "\uFEFF" +

        [fields.join(","), ...rows].join("\r\n");

    downloadFile(

        content,

        "text/csv;charset=utf-8",

        "saidpur_facilities.csv"

    );

}



/* =========================================
   17. USER GEOLOCATION
========================================= */

function initializeGeolocation() {

    $("locate").addEventListener("click", () => {

        navigationVersion++;

        map.stop();

        map.closePopup();

        setStatus("Finding your location...");


        map.locate({

            enableHighAccuracy: true,

            setView: false,

            timeout: 12000

        });

    });


    map.on("locationfound", event => {

        if (userMarker) {
            map.removeLayer(userMarker);
        }

        if (userAccuracy) {
            map.removeLayer(userAccuracy);
        }


        userAccuracy = L.circle(event.latlng, {

            radius: event.accuracy,

            color: "#2563EB",

            weight: 1,

            fillOpacity: 0.1

        }).addTo(map);


        userMarker = L.circleMarker(event.latlng, {

            radius: 6,

            color: "white",

            weight: 2,

            fillColor: "#2563EB",

            fillOpacity: 1

        }).addTo(map);


        userMarker.bindPopup("Your current location");


        map.setView(event.latlng, 16, {

            animate: !reducedMotion

        });


        userMarker.openPopup();


        setStatus(
            `Location found · Approximate accuracy ${Math.round(event.accuracy)} m`
        );

    });


    map.on("locationerror", () => {

        setStatus(
            "Location unavailable. Check browser permissions."
        );

    });
}


/* =========================================
   18. ADMIN FORM HELPERS
========================================= */

function setAdminMessage(message, error = false) {

    $("admin-message").textContent = message;

    $("admin-message").classList.toggle("error", error);
}


function setAdminBusy(busy) {

    adminBusy = busy;


    $("facility-form")

        .querySelector('button[type="submit"]')

        .disabled = busy;


    $("new-facility").disabled = busy;

    $("admin-facility").disabled = busy;

    $("close-admin").disabled = busy;

    $("logout").disabled = busy;

    $("delete-facility").disabled =
        busy || editingId === null;
}


function updateAdminOptions() {

    const select = $("admin-facility");

    select.replaceChildren(

        new Option("+ New facility", "")

    );


    allFeatures.forEach(feature => {

        const p = feature.properties;

        select.append(

            new Option(p.name, String(p.facility_id))

        );

    });


    if (editingId !== null && featureById(editingId)) {

        select.value = String(editingId);

    }
}


function populateAdminForm(id = null) {

    const form = $("facility-form");

    form.reset();

    setAdminMessage("");


    const feature = id === null ? null : featureById(id);

    editingId = feature
        ? Number(feature.properties.facility_id)
        : null;


    $("admin-facility").value = editingId === null

        ? ""

        : String(editingId);


    $("delete-facility").disabled = editingId === null;


    if (!feature) {
        return;
    }


    Object.entries(feature.properties).forEach(([key, value]) => {

        const field = form.elements.namedItem(key);

        if (!field) {
            return;
        }


        if (
            field.tagName === "SELECT" &&
            value &&
            ![...field.options].some(option =>
                option.value === String(value)
            )
        ) {

            field.append(new Option(value, value));

        }


        field.value = value ?? "";

    });


    const [latitude, longitude] = coordinatesOf(feature);


    form.elements.namedItem("latitude").value = latitude;

    form.elements.namedItem("longitude").value = longitude;
}


/* =========================================
   19. OPEN SEPARATE ADMIN PANEL
========================================= */

function openAdmin(id = null) {

    pendingAdminId = id;

    if (adminToken) {

        updateAdminOptions();

        populateAdminForm(id);

        if (!$("admin-dialog").open) {

            $("admin-dialog").showModal();

        }

    } else {

        $("admin-token").value = "";

        $("login-error").textContent = "";

        if (!$("login-dialog").open) {

            $("login-dialog").showModal();

        }

    }
}


/* =========================================
   20. ADMIN AUTHENTICATION
========================================= */

function initializeAdmin() {

    $("admin-login").addEventListener("click", () => {

        openAdmin(selectedId);

    });


    $("close-login").addEventListener("click", () => {

        $("login-dialog").close();

    });


    $("close-admin").addEventListener("click", () => {

        if (!adminBusy) {

            $("admin-dialog").close();

        }

    });


    $("admin-dialog").addEventListener("cancel", event => {

        if (adminBusy) {

            event.preventDefault();

        }

    });


    $("login-form").addEventListener("submit", async event => {

        event.preventDefault();

        const token = $("admin-token").value;

        const submit = event.target.querySelector(
            'button[type="submit"]'
        );

        submit.disabled = true;


        try {

            await adminRequest(

                "/api/admin/login",

                "POST",

                undefined,

                token

            );


            adminToken = token;

            $("admin-token").value = "";

            $("login-dialog").close();

            $("admin-login").textContent = "Admin panel";

            openAdmin(pendingAdminId);


        } catch (error) {

            $("login-error").textContent = error.message;

        } finally {

            submit.disabled = false;

        }

    });


    $("admin-facility").addEventListener("change", event => {

        populateAdminForm(

            event.target.value
                ? Number(event.target.value)
                : null

        );

    });


    $("new-facility").addEventListener("click", () => {

        populateAdminForm(null);

        $("facility-form")
            .elements.namedItem("name")
            .focus();

    });

    initializeAdminSave();

    initializeAdminDelete();


    $("logout").addEventListener("click", () => {

        adminToken = "";

        editingId = null;

        pendingAdminId = null;

        $("admin-login").textContent = "Admin login";

        populateAdminForm(null);

        $("admin-dialog").close();

    });
}


/* =========================================
   21. ADMIN SAVE / UPDATE
========================================= */

function initializeAdminSave() {

    $("facility-form").addEventListener("submit", async event => {

        event.preventDefault();

        if (adminBusy) {
            return;
        }


        const data = Object.fromEntries(
            new FormData(event.target)
        );

        data.latitude = Number(data.latitude);

        data.longitude = Number(data.longitude);


        const currentId = editingId;

        setAdminBusy(true);

        setAdminMessage("Saving facility...");


        try {

            const result = await adminRequest(

                currentId === null

                    ? "/api/facilities"

                    : `/api/facilities/${currentId}`,

                currentId === null ? "POST" : "PUT",

                data

            );


            editingId = Number(result.facility_id);


            const refreshed = await loadData(false);


            if (refreshed) {

                populateAdminForm(editingId);

                setAdminMessage(
                    "Facility saved successfully."
                );

            } else {

                setAdminMessage(
                    "Saved to PostgreSQL. Refresh the map to view changes."
                );

            }


        } catch (error) {

            setAdminMessage(error.message, true);

        } finally {

            setAdminBusy(false);

        }

    });
}


/* =========================================
   22. ADMIN DELETE
========================================= */

function initializeAdminDelete() {

    $("delete-facility").addEventListener("click", async () => {

        if (editingId === null || adminBusy) {
            return;
        }


        const id = editingId;

        const name = featureById(id)?.properties.name ||
            "this facility";


        if (!confirm(`Permanently delete "${name}"?`)) {

            return;
        }


        setAdminBusy(true);


        try {

            await adminRequest(

                `/api/facilities/${id}`,

                "DELETE"

            );


            const refreshed = await loadData(false);

            populateAdminForm(null);

            setAdminMessage(

                refreshed

                    ? "Facility deleted successfully."

                    : "Facility deleted. Refresh the map."

            );


        } catch (error) {

            setAdminMessage(error.message, true);

        } finally {

            setAdminBusy(false);

        }

    });
}


/* =========================================
   23. COLLAPSIBLE LEGEND
========================================= */

function initializeLegend() {

    $("legend-toggle").addEventListener("click", () => {

        const content = $("legend-content");

        content.hidden = !content.hidden;

        $("legend-indicator").textContent =
            content.hidden ? "+" : "−";

        $("legend-toggle").setAttribute(

            "aria-expanded",

            String(!content.hidden)

        );

    });
}


/* =========================================
   24. CONTROL EVENTS
========================================= */

function initializeControls() {

    $("category").addEventListener("change", () => {

        updateSubcategories();

        applyFilters();

    });


    $("subcategory").addEventListener(
        "change", applyFilters
    );


    document.querySelectorAll("input[data-category]")
        .forEach(input => {

            input.addEventListener("change", applyFilters);

        });


    document.querySelectorAll('input[name="basemap"]')
        .forEach(input => {

            input.addEventListener("change", () => {

                if (input.checked) {

                    changeBasemap(input.value);

                }

            });

        });


    $("reset").addEventListener("click", resetFilters);

    $("refresh").addEventListener("click", () => loadData(false));

    $("fit").addEventListener("click", fitMap);

    $("csv").addEventListener("click", exportCSV);

    $("geojson").addEventListener("click", exportGeoJSON);
}


/* =========================================
   25. START APPLICATION
========================================= */

async function initializeApplication() {

    initializeIcons();

    initializeTabs();

    initializeLegend();


    if (!window.L || !L.markerClusterGroup) {

        setConnection(false);

        setStatus(
            "Map libraries could not load. Check your internet connection."
        );

        return;
    }


    initializeMap();

    initializeControls();

    initializeSearch();

    initializeGeolocation();

    initializeAdmin();


    await loadData(true);
}


initializeApplication();
