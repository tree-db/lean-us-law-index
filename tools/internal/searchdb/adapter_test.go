package searchdb

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/snissn/lean-us-law-index/tools/internal/leanparse"
)

func TestLoadSearchConfig_CanonicalAndWebEnvelope(t *testing.T) {
	// 1. Canonical objsearch.SearchConfig JSON
	canonPath := filepath.Join(t.TempDir(), "canon.json")
	canonJSON := `{
		"id": "custom-law",
		"name": "Custom Law",
		"description": "Canonical objsearch config.",
		"site_url": "https://example.org",
		"repo_url": "https://github.com/example/law",
		"manifest_url": "https://example.org/release/v1/manifest.json",
		"facets": [{"id": "jurisdiction", "label": "Jurisdiction"}],
		"tabs": [{"id": "browse", "label": "Browse"}]
	}`
	if err := os.WriteFile(canonPath, []byte(canonJSON), 0o600); err != nil {
		t.Fatal(err)
	}
	cfg, err := LoadSearchConfig(canonPath)
	if err != nil {
		t.Fatalf("LoadSearchConfig canonical: %v", err)
	}
	if cfg.ID != "custom-law" || cfg.Name != "Custom Law" || cfg.ManifestURL != "https://example.org/release/v1/manifest.json" {
		t.Fatalf("unexpected canonical config: %+v", cfg)
	}

	// 2. Real web/search.config.json envelope
	webCfgPath := filepath.Join("..", "..", "..", "web", "search.config.json")
	webCfg, err := LoadSearchConfig(webCfgPath)
	if err != nil {
		t.Fatalf("LoadSearchConfig web/search.config.json: %v", err)
	}
	if webCfg.ID != "lean-us-law" || webCfg.Name != "US Law" {
		t.Fatalf("unexpected web config: %+v", webCfg)
	}
	if webCfg.SiteURL != "https://law.treedb.dev" || webCfg.RepoURL != "https://github.com/lexifina/lean-us-law" {
		t.Fatalf("unexpected web config URLs: %+v", webCfg)
	}
	// Relative ./release/v1/manifest.json is omitted from absolute ManifestURL.
	if webCfg.ManifestURL != "" {
		t.Fatalf("expected empty ManifestURL for relative web manifest, got %q", webCfg.ManifestURL)
	}
	if len(webCfg.Facets) == 0 || len(webCfg.Tabs) == 0 {
		t.Fatalf("expected facets and tabs from web config, got facets=%d tabs=%d", len(webCfg.Facets), len(webCfg.Tabs))
	}

	// 3. Invalid config fails loudly
	badPath := filepath.Join(t.TempDir(), "bad.json")
	if err := os.WriteFile(badPath, []byte(`{"unknown_field": true}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := LoadSearchConfig(badPath); err == nil {
		t.Fatal("expected error for invalid search config")
	}

	// 4. Malformed web urls.manifest fails loudly during CLI validation
	badManifestPath := filepath.Join(t.TempDir(), "bad-manifest.json")
	badManifestJSON := `{
		"schemaVersion": 1,
		"id": "custom-law",
		"branding": {"shortName": "Custom"},
		"urls": {"manifest": "https://[::1/manifest.json"}
	}`
	if err := os.WriteFile(badManifestPath, []byte(badManifestJSON), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := LoadSearchConfig(badManifestPath); err == nil {
		t.Fatal("expected error for malformed urls.manifest")
	} else if !strings.Contains(err.Error(), "urls.manifest") {
		t.Fatalf("expected error mentioning urls.manifest, got: %v", err)
	}
}

func TestDeclToDocument_IsolatesLeanparseRef(t *testing.T) {
	decl := DeclRecord{
		ID:             7,
		Name:           "UsLaw.Godel.Loophole",
		Short:          "Loophole",
		Kind:           "theorem",
		Area:           "Constitutional",
		Subarea:        "Amendment",
		Module:         "UsLaw.Godel.Loophole",
		File:           "Godel/Loophole.lean",
		Line:           42,
		Sig:            "theorem loophole : SelfAmendable constitution",
		Doc:            "Gödel's 1947 constitutional loophole.",
		Mega:           true,
		HasCorrection:  true,
		CorrectionNote: "Formalized self-amendment cycle.",
		Lab:            "Federal",
		Repo:           "lexifina/lean-us-law",
		URL:            "https://github.com/lexifina/lean-us-law/blob/main/Godel/Loophole.lean#L42",
		Refs: []leanparse.Ref{
			{
				URL:     "https://github.com/lexifina/lean-us-law",
				Authors: "Kurt Gödel",
			},
		},
	}

	doc := DeclToDocument(decl)
	if err := doc.Validate(); err != nil {
		t.Fatalf("doc.Validate(): %v", err)
	}
	if doc.ID != "7" || doc.Title != "Loophole" || doc.Kind != "theorem" {
		t.Fatalf("unexpected doc identity: %+v", doc)
	}
	if doc.Author != "Kurt Gödel" || len(doc.Links) != 1 {
		t.Fatalf("unexpected doc author/links: %+v", doc)
	}
	if doc.Facets["area"][0] != "Constitutional" || doc.Facets["lab"][0] != "Federal" {
		t.Fatalf("unexpected doc facets: %+v", doc.Facets)
	}
}
