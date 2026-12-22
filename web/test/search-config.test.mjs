import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const configSource = readFileSync(new URL("../search.config.json", import.meta.url), "utf8");
const config = JSON.parse(configSource);
const appSource = readFileSync(new URL("../app.js", import.meta.url), "utf8");
const builtInDefaultConfig = {
  ...config,
  urls: {
    ...config.urls,
    manifest: "./release/v1/manifest.json",
  },
};

function makeClassList() {
  const set = new Set();
  return {
    add: (...names) => names.forEach(n => set.add(n)),
    remove: (...names) => names.forEach(n => set.delete(n)),
    toggle: (name, force) => {
      if (force === undefined) {
        if (set.has(name)) { set.delete(name); return false; }
        set.add(name); return true;
      }
      if (force) set.add(name); else set.delete(name);
      return !!force;
    },
    contains: name => set.has(name),
  };
}

function makeElement(id = "") {
  const attrs = new Map();
  const listeners = new Map();
  return {
    id,
    href: "",
    hidden: false,
    disabled: false,
    checked: false,
    value: "",
    textContent: "",
    innerHTML: "",
    className: "",
    dataset: {},
    options: [],
    style: { setProperty() {}, removeProperty() {} },
    classList: makeClassList(),
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      if (!listeners.has(type)) return;
      listeners.set(type, listeners.get(type).filter(f => f !== fn));
    },
    dispatchEvent(type) {
      for (const fn of listeners.get(type) || []) fn();
    },
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
    removeAttribute(k) { attrs.delete(k); },
    appendChild() {},
    append() {},
    prepend() {},
    remove() {},
    replaceChildren() {},
    replaceWith() {},
    insertBefore() {},
    contains() { return false; },
    closest() { return null; },
    focus() {},
    blur() {},
    getContext() {
      return {
        clearRect() {}, fillRect() {}, strokeRect() {}, beginPath() {},
        moveTo() {}, lineTo() {}, stroke() {}, fill() {}, save() {}, restore() {}, scale() {},
      };
    },
    getBoundingClientRect() { return { width: 100, height: 20, top: 0, left: 0, right: 100, bottom: 20 }; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
  };
}

function flushMicrotasks(ticks = 20) {
  let p = Promise.resolve();
  for (let i = 0; i < ticks; i++) p = p.then(() => {});
  return p;
}

function okManifestResp() {
  return {
    ok: true,
    status: 200,
    headers: { get: () => null },
    json: async () => ({
      snapshot_id: "snap-1",
      total_decls: 10,
      pack_file: "lean-us-law.tar.gz",
      pack_sha256: "abc",
    }),
  };
}

function loadAppForConfig(fetchImpl, { href = "https://law.treedb.dev/" } = {}) {
  const elements = new Map();
  const selectorMap = new Map();
  const getEl = id => {
    if (!elements.has(id)) elements.set(id, makeElement(id));
    return elements.get(id);
  };
  const registerSelector = (selector, el) => {
    selectorMap.set(selector, el);
    return el;
  };
  const metaDesc = registerSelector('meta[name="description"]', makeElement("meta-desc"));
  const skillLink = registerSelector('a[href="./SKILL.md"]', makeElement("skill-link"));
  const facetLabels = {
    searchMode: registerSelector("#semantic-facet-group .facet-group-label", makeElement("lbl-search-mode")),
    lab: registerSelector("#lab-facet-group .facet-group-label", makeElement("lbl-lab")),
    repo: registerSelector("#repo-facet-group .facet-group-label", makeElement("lbl-repo")),
    corrections: registerSelector("#corrections-facet-group .facet-group-label", makeElement("lbl-corrections")),
    author: registerSelector("#author-facet-group .facet-group-label", makeElement("lbl-author")),
    sort: registerSelector('label[for="sort-select"]', makeElement("lbl-sort")),
    area: makeElement("lbl-area"),
    kind: makeElement("lbl-kind"),
  };
  getEl("area-facets").closest = (sel) => sel === ".facet-group"
    ? { querySelector: (inner) => inner === ".facet-group-label" ? facetLabels.area : null }
    : null;
  getEl("kind-facets").closest = (sel) => sel === ".facet-group"
    ? { querySelector: (inner) => inner === ".facet-group-label" ? facetLabels.kind : null }
    : null;

  const workerMessages = [];
  class FakeWorker {
    constructor() {
      this.onmessage = null;
      this.onerror = null;
    }
    postMessage(msg) {
      workerMessages.push(msg);
      queueMicrotask(() => {
        if (!this.onmessage) return;
        if (msg.op === "hydrate") {
          this.onmessage({
            data: {
              id: msg.id,
              value: {
                snapshot: "snap-1",
                cached: true,
                mode: "lazy-range",
                manifest: { snapshot_id: "snap-1", total_decls: 10 },
              },
            },
          });
          return;
        }
        if (msg.op === "stats") {
          this.onmessage({
            data: {
              id: msg.id,
              value: { manifest: { snapshot_id: "snap-1", total_decls: 10 }, labs: [], areas: [], kinds: [] },
            },
          });
          return;
        }
        this.onmessage({ data: { id: msg.id, value: { items: [], total: 0, areas: [], labs: [], repos: [] } } });
      });
    }
    terminate() {}
  }

  const documentObj = {
    title: "",
    visibilityState: "visible",
    activeElement: null,
    documentElement: makeElement("html"),
    body: makeElement("body"),
    getElementById: getEl,
    createElement: tag => makeElement(tag),
    createTextNode: text => ({ textContent: text }),
    createDocumentFragment: () => makeElement("fragment"),
    querySelector: (selector) => selectorMap.get(selector) || null,
    querySelectorAll: () => [],
    addEventListener() {},
  };

  const urlObj = new URL(href);
  const locationObj = {
    href: urlObj.href,
    search: urlObj.search,
    pathname: urlObj.pathname,
    reload() {},
  };
  const windowObj = {
    location: locationObj,
    history: { replaceState() {}, pushState() {} },
    addEventListener() {},
    removeEventListener() {},
    matchMedia: null,
    getComputedStyle: () => ({ getPropertyValue: () => "" }),
    innerWidth: 1280,
    devicePixelRatio: 1,
    scrollTo() {},
    navigator: { clipboard: { writeText: async () => {} } },
    fetch: fetchImpl,
  };

  const context = vm.createContext({
    window: windowObj,
    getComputedStyle: windowObj.getComputedStyle,
    document: documentObj,
    location: locationObj,
    navigator: windowObj.navigator,
    history: windowObj.history,
    Worker: FakeWorker,
    URL,
    URLSearchParams,
    fetch: fetchImpl,
    performance: { now: () => 0 },
    Date,
    console: { log() {}, warn() {}, error() {} },
    setTimeout: () => 0,
    clearTimeout() {},
    requestAnimationFrame: fn => { fn(); return 0; },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    CustomEvent: class CustomEvent { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } },
    AbortController,
  });

  vm.runInContext(appSource, context);
  return {
    loadSearchConfig: windowObj.loadSearchConfig,
    applySearchConfig: windowObj.applySearchConfig,
    resolveManifestUrl: windowObj.resolveManifestUrl,
    isPluginEnabled: windowObj.isPluginEnabled,
    documentObj,
    metaDesc,
    skillLink,
    facetLabels,
    getEl,
    workerMessages,
  };
}

test("search.config.json has valid schema and required lean-us-law keys", () => {
  assert.equal(config.schemaVersion, 1);
  assert.equal(config.id, "lean-us-law");
  assert.equal(config.storeName, "formal-papers-v1");

  assert.ok(config.branding && typeof config.branding === "object");
  for (const key of ["title", "shortName", "ariaLabel", "poweredBy", "description"]) {
    assert.equal(typeof config.branding[key], "string", `branding.${key} must be a string`);
    assert.ok(config.branding[key].length > 0, `branding.${key} must be non-empty`);
  }

  assert.ok(config.urls && typeof config.urls === "object");
  assert.equal(config.urls.site, "https://law.treedb.dev");
  assert.equal(config.urls.parent, "https://treedb.dev");
  assert.equal(config.urls.repo, "https://github.com/lexifina/lean-us-law");
  assert.equal(config.urls.manifest, "./release/v1/manifest.json");
  assert.equal(config.urls.skill, "https://law.treedb.dev/SKILL.md");

  assert.ok(config.facets && typeof config.facets === "object");
  for (const key of ["searchMode", "lab", "repo", "corrections", "area", "author", "kind", "sort"]) {
    assert.equal(typeof config.facets[key], "string", `facets.${key} must be a string`);
    assert.ok(config.facets[key].length > 0, `facets.${key} must be non-empty`);
  }

  assert.ok(config.tabs && typeof config.tabs === "object");
  for (const key of ["areas", "authors", "repos", "corrections", "search", "dirAreas", "dirRepos", "dirAuthors", "dirCorrections"]) {
    assert.equal(typeof config.tabs[key], "string", `tabs.${key} must be a string`);
    assert.ok(config.tabs[key].length > 0, `tabs.${key} must be non-empty`);
  }

  assert.ok(config.emptyState && typeof config.emptyState === "object");
  for (const key of ["title", "description", "actionLabel"]) {
    assert.equal(typeof config.emptyState[key], "string", `emptyState.${key} must be a string`);
    assert.ok(config.emptyState[key].length > 0, `emptyState.${key} must be non-empty`);
  }

  assert.deepEqual(config.plugins, []);
});

test("loadSearchConfig fetches and merges search.config.json over defaults", async () => {
  const calls = [];
  const { loadSearchConfig } = loadAppForConfig(async (url, init) => {
    calls.push({ url: String(url), cache: init?.cache });
    if (String(url).includes("search.config.json")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          id: "custom-law",
          branding: { shortName: "Custom Law" },
          urls: { manifest: "/custom/manifest.json" },
          plugins: ["extra-plugin"],
        }),
      };
    }
    if (String(url).includes("manifest.json")) return okManifestResp();
    return { ok: false, status: 404, headers: { get: () => null }, json: async () => ({}) };
  });

  const loaded = await loadSearchConfig("./search.config.json");
  assert.equal(loaded.id, "custom-law");
  assert.equal(loaded.branding.shortName, "Custom Law");
  assert.equal(loaded.branding.title, config.branding.title);
  assert.equal(loaded.urls.manifest, "/custom/manifest.json");
  assert.equal(loaded.urls.site, config.urls.site);
  assert.deepEqual(JSON.parse(JSON.stringify(loaded.facets)), config.facets);
  assert.deepEqual(JSON.parse(JSON.stringify(loaded.plugins)), ["extra-plugin"]);
  assert.ok(calls.some(c => c.url === "./search.config.json"));
});

test("startup awaits search.config.json and applies branding, facets, store, and manifest before hydrate", async () => {
  const customCfg = {
    schemaVersion: 1,
    id: "law-custom",
    storeName: "law-store-v9",
    branding: {
      title: "Custom Law — Powered by TreeDB",
      shortName: "Custom Law",
      ariaLabel: "Custom Law home",
      description: "Searchable statutory faults.",
    },
    urls: {
      repo: "https://github.com/example/law-custom",
      releaseTag: "https://github.com/example/law-custom/releases/tag/latest",
      releaseApi: "https://api.github.com/repos/example/law-custom/releases/tags/latest",
      manifest: "./data/manifest.json",
      skill: "https://example.com/law/SKILL.md",
    },
    facets: {
      searchMode: "Mode",
      lab: "Jurisdiction",
      repo: "Source repo",
      corrections: "Audit notes",
      area: "Families",
      author: "Authors",
      kind: "Entry type",
      sort: "Order",
    },
  };

  const env = loadAppForConfig(async (url) => {
    if (String(url).includes("search.config.json")) {
      return { ok: true, status: 200, headers: { get: () => null }, json: async () => customCfg };
    }
    if (String(url).includes("manifest.json")) return okManifestResp();
    return { ok: false, status: 404, headers: { get: () => null }, json: async () => ({}) };
  }, { href: "https://example.com/law/" });

  await flushMicrotasks(25);

  const hydrateMsg = env.workerMessages.find(m => m.op === "hydrate");
  assert.ok(hydrateMsg, "expected worker hydrate RPC");
  assert.equal(hydrateMsg.store, "law-store-v9");
  assert.equal(hydrateMsg.manifestUrl, "https://example.com/law/data/manifest.json");

  assert.equal(env.documentObj.title, "Custom Law — Powered by TreeDB");
  assert.equal(env.metaDesc.getAttribute("content"), "Searchable statutory faults.");
  assert.equal(env.getEl("brand-reset").textContent, "Custom Law");
  assert.equal(env.getEl("brand-reset").getAttribute("aria-label"), "Custom Law home");
  assert.equal(env.getEl("header-repo-link").href, "https://github.com/example/law-custom");
  assert.equal(env.getEl("header-release-link").href, "https://github.com/example/law-custom/releases/tag/latest");
  assert.equal(env.skillLink.href, "https://example.com/law/SKILL.md");
  assert.equal(env.getEl("copy-skill-btn").dataset.skillUrl, "https://example.com/law/SKILL.md");

  assert.equal(env.facetLabels.searchMode.textContent, "Mode");
  assert.equal(env.facetLabels.lab.textContent, "Jurisdiction");
  assert.equal(env.facetLabels.repo.textContent, "Source repo");
  assert.equal(env.facetLabels.corrections.textContent, "Audit notes");
  assert.equal(env.facetLabels.area.textContent, "Families");
  assert.equal(env.facetLabels.author.textContent, "Authors");
  assert.equal(env.facetLabels.kind.textContent, "Entry type");
  assert.equal(env.facetLabels.sort.textContent, "Order");
});

test("applySearchConfig propagates repo/parent links, tab labels, empty states, and plugin gating", () => {
  const env = loadAppForConfig(async () => ({ ok: false, status: 404, headers: { get: () => null }, json: async () => ({}) }));

  env.applySearchConfig({
    id: "law-app",
    urls: {
      repo: "https://github.com/lexifina/lean-us-law",
      parent: "https://treedb.dev",
      skill: "https://law.treedb.dev/SKILL.md",
    },
    tabs: {
      areas: "Families",
      authors: "Authors",
      repos: "Corpora",
      corrections: "Logic",
      search: "Search All",
      dirAreas: "All Families",
      dirRepos: "All Corpora",
      dirAuthors: "All Authors",
      dirCorrections: "All Logic",
    },
    emptyState: {
      title: "No faults found",
      description: "Try a different keyword.",
      actionLabel: "Reset filters",
    },
    plugins: [],
  });

  assert.equal(env.getEl("header-repo-link").href, "https://github.com/lexifina/lean-us-law");
  assert.equal(env.getEl("header-parent-link").href, "https://treedb.dev");
  assert.equal(env.getEl("ws-nav-areas").textContent, "Families");
  assert.equal(env.getEl("ws-nav-authors").textContent, "Authors");
  assert.equal(env.getEl("ws-nav-repos").textContent, "Corpora");
  assert.equal(env.getEl("ws-nav-corrections").textContent, "Logic");
  assert.equal(env.getEl("ws-nav-search").textContent, "Search All");
  assert.equal(env.getEl("dir-label-areas").textContent, "All Families");
  assert.equal(env.getEl("dir-label-repos").textContent, "All Corpora");
  assert.equal(env.getEl("dir-label-authors").textContent, "All Authors");
  assert.equal(env.getEl("dir-label-corrections").textContent, "All Logic");
  assert.equal(env.getEl("empty-state-title").textContent, "No faults found");
  assert.equal(env.getEl("empty-state-desc").textContent, "Try a different keyword.");
  assert.equal(env.getEl("empty-clear-btn").textContent, "Reset filters");

  assert.equal(env.isPluginEnabled("lean-proof-graph"), false);
  env.applySearchConfig({ id: "law-proof", plugins: ["lean-proof-graph"] });
  assert.equal(env.isPluginEnabled("lean-proof-graph"), true);
});

test("resolveManifestUrl preserves relative default for subdirectory deployments and allows root-relative override", () => {
  const { resolveManifestUrl } = loadAppForConfig(
    async () => ({ ok: false, status: 404, headers: { get: () => null }, json: async () => ({}) }),
    { href: "https://example.com/search/" }
  );

  assert.equal(
    resolveManifestUrl(builtInDefaultConfig.urls.manifest, "https://example.com/search/"),
    "https://example.com/search/release/v1/manifest.json"
  );
  assert.equal(
    resolveManifestUrl("/release/v1/manifest.json", "https://example.com/search/"),
    "https://example.com/release/v1/manifest.json"
  );
});

test("loadSearchConfig falls back to built-in relative defaults on offline/error/malformed JSON", async () => {
  const cases = [
    ["network error", async () => { throw new Error("offline"); }],
    ["http 404", async () => ({ ok: false, status: 404, headers: { get: () => null }, json: async () => ({}) })],
    ["invalid json", async () => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => { throw new SyntaxError("bad json"); } })],
    ["array payload", async () => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => [] })],
  ];

  for (const [label, fn] of cases) {
    const { loadSearchConfig } = loadAppForConfig(fn);
    const loaded = await loadSearchConfig("./search.config.json");
    assert.deepEqual(JSON.parse(JSON.stringify(loaded)), builtInDefaultConfig, `fallback mismatch for case: ${label}`);
  }
});

test("resync is disabled and ignored until search.config.json has loaded", async () => {
  let resolveConfig;
  const configPromise = new Promise(resolve => { resolveConfig = resolve; });

  const env = loadAppForConfig(async (url) => {
    if (String(url).includes("search.config.json")) return configPromise;
    if (String(url).includes("manifest.json")) return okManifestResp();
    return { ok: false, status: 404, headers: { get: () => null }, json: async () => ({}) };
  }, { href: "https://example.com/app/" });

  assert.equal(env.getEl("resync-btn").disabled, true);
  env.getEl("resync-btn").dispatchEvent("click");
  await flushMicrotasks(10);
  assert.equal(env.workerMessages.length, 0);

  resolveConfig({
    ok: true,
    status: 200,
    headers: { get: () => null },
    json: async () => ({
      id: "deferred-law",
      storeName: "deferred-store-v3",
      urls: { manifest: "./custom/manifest.json" },
    }),
  });
  await flushMicrotasks(30);

  const hydrateMsg = env.workerMessages.find(m => m.op === "hydrate");
  assert.ok(hydrateMsg, "expected hydrate after config resolves");
  assert.equal(hydrateMsg.store, "deferred-store-v3");
  assert.equal(hydrateMsg.manifestUrl, "https://example.com/app/custom/manifest.json");
  assert.equal(env.getEl("resync-btn").disabled, false);
});
