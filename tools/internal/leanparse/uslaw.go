package leanparse

import (
	"bufio"
	"encoding/csv"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"
)

type rawFault struct {
	ID             string `json:"id"`
	State          string `json:"state"`
	Family         string `json:"family"`
	Kind           string `json:"kind"`
	Basis          string `json:"basis"`
	Citation       string `json:"citation"`
	ProvisionID    string `json:"provision_id"`
	OfficialURL    string `json:"official_url"`
	Words          string `json:"words"`
	TargetCitation string `json:"target_citation"`
	TargetID       string `json:"target_id"`
	Explanation    string `json:"explanation"`
	Severity       string `json:"severity"`
	Source         string `json:"source"`
	Where          string `json:"where"`
	Cause          string `json:"cause"`
	Shape          string `json:"shape"`
	InForce        any    `json:"in_force"`
	LeanDecl       string `json:"lean_decl"`
	LeanFile       string `json:"lean_file"`
	ScreenNote     string `json:"screen_note"`
	Featured       bool   `json:"featured"`
}

var reTitleNum = regexp.MustCompile(`/t(\d+[a-z]?)(?:/|$)`)

func normalizeLawFamily(f string) string {
	switch strings.ToLower(strings.TrimSpace(f)) {
	case "reference":
		return "Reference"
	case "wording", "text":
		return "Wording"
	case "outdated", "currency":
		return "Outdated"
	case "logic":
		return "Logic"
	case "numbering", "structure":
		return "Numbering"
	default:
		if f == "" {
			return "Other"
		}
		return strings.ToUpper(f[:1]) + f[1:]
	}
}

func federalCorpusAndSubarea(provisionID, citation string) (corpus, subarea, groupTitle string) {
	pid := strings.ToLower(strings.TrimSpace(provisionID))
	switch {
	case strings.HasPrefix(pid, "/us/const"):
		return "Federal: Constitution", "U.S. Constitution", "Constitution of the United States"
	case strings.HasPrefix(pid, "/us/usc"):
		sub := "U.S. Code"
		if m := reTitleNum.FindStringSubmatch(pid); len(m) == 2 {
			sub = "Title " + strings.ToUpper(m[1]) + " U.S.C."
		}
		return "Federal: US Code", sub, sub + " — United States Code"
	case strings.HasPrefix(pid, "/us/cfr"):
		sub := "CFR"
		if m := reTitleNum.FindStringSubmatch(pid); len(m) == 2 {
			sub = "Title " + strings.ToUpper(m[1]) + " CFR"
		}
		return "Federal: CFR", sub, sub + " — Code of Federal Regulations"
	case strings.HasPrefix(pid, "/us/stat"), strings.HasPrefix(pid, "/us/pl"):
		return "Federal: Statutes", "Statutes & Public Laws", "Federal Statutes Outside the Code"
	case strings.HasPrefix(pid, "/us/pres"), strings.HasPrefix(pid, "/us/fr"):
		return "Federal: Presidential", "Presidential Instruments", "Presidential Executive Orders & Proclamations"
	case strings.HasPrefix(pid, "/us/scotus"):
		return "Federal: SCOTUS", "Supreme Court Holdings", "Supreme Court of the United States Holdings"
	case strings.HasPrefix(pid, "/us/guid"):
		return "Federal: Agency Guidance", "Agency Guidance", "Federal Agency Guidance & Policy Statements"
	default:
		cit := strings.ToUpper(citation)
		switch {
		case strings.Contains(cit, "CFR"):
			return "Federal: CFR", "CFR", "Code of Federal Regulations"
		case strings.Contains(cit, "U.S.C."):
			return "Federal: US Code", "U.S. Code", "United States Code"
		case strings.Contains(cit, "CONST"):
			return "Federal: Constitution", "U.S. Constitution", "Constitution of the United States"
		default:
			return "Federal: Other", "Federal Law", "United States Federal Law"
		}
	}
}

func faultToDecl(f *rawFault, repo, stateNames map[string]string, isState bool) Decl {
	family := normalizeLawFamily(f.Family)
	var lab, subarea, groupTitle string
	if isState {
		stCode := strings.ToLower(strings.TrimSpace(f.State))
		stName := stateNames[stCode]
		if stName == "" {
			stName = strings.ToUpper(stCode)
		}
		lab = "State Law"
		subarea = stName
		groupTitle = stName + " State Law"
	} else {
		lab, subarea, groupTitle = federalCorpusAndSubarea(f.ProvisionID, f.Citation)
	}

	citation := strings.TrimSpace(f.Citation)
	if citation == "" {
		citation = strings.TrimSpace(f.ProvisionID)
	}
	if citation == "" {
		citation = f.ID
	}

	name := citation
	if f.ID != "" {
		name = citation + " [" + f.ID + "]"
	}

	// Build concise signature: quoted statutory words + target citation if any.
	var sigParts []string
	if w := strings.TrimSpace(f.Words); w != "" {
		sigParts = append(sigParts, "“"+truncateUTF8(w, 180)+"”")
	}
	if tc := strings.TrimSpace(f.TargetCitation); tc != "" {
		sigParts = append(sigParts, "→ "+tc)
	}
	sig := strings.Join(sigParts, " ")

	// Build concise doc: explanation + structured metadata tags.
	var docParts []string
	if exp := strings.TrimSpace(f.Explanation); exp != "" {
		docParts = append(docParts, truncateUTF8(exp, 260))
	}
	var meta []string
	if f.Basis != "" {
		meta = append(meta, "basis:"+f.Basis)
	}
	if f.Severity != "" {
		meta = append(meta, "severity:"+f.Severity)
	}
	if f.Cause != "" {
		meta = append(meta, "cause:"+f.Cause)
	}
	if f.Shape != "" {
		meta = append(meta, "shape:"+f.Shape)
	}
	if f.Where != "" {
		meta = append(meta, "where:"+f.Where)
	}
	if len(meta) > 0 {
		docParts = append(docParts, "["+strings.Join(meta, " · ")+"]")
	}
	doc := strings.Join(docParts, " ")

	corrNote := strings.TrimSpace(f.ScreenNote)
	if f.Featured {
		if corrNote != "" {
			corrNote = "Featured in Logical Errors in US Law · " + corrNote
		} else {
			corrNote = "Featured in Logical Errors in US Law"
		}
	}

	kind := strings.TrimSpace(f.Kind)
	if kind == "" {
		kind = "fault"
	}

	module := strings.TrimSpace(f.LeanDecl)
	if module == "" {
		module = f.ProvisionID
	}
	file := strings.TrimSpace(f.LeanFile)
	if file == "" {
		file = "results/faults.jsonl"
	}

	return Decl{
		Name:           name,
		Short:          citation,
		Kind:           kind,
		Area:           family,
		Subarea:        subarea,
		Module:         module,
		File:           file,
		Line:           1,
		Sig:            sig,
		Doc:            doc,
		Mega:           strings.EqualFold(f.Basis, "proved"),
		HasCorrection:  family == "Logic" || f.Featured,
		CorrectionNote: corrNote,
		Lab:            lab,
		Repo:           repo["repo"],
		URL:            strings.TrimSpace(f.OfficialURL),
		Refs: []Ref{{
			Title: groupTitle,
			URL:   strings.TrimSpace(f.OfficialURL),
		}},
	}
}

func loadStateNames(repoDir string) map[string]string {
	out := make(map[string]string, 32)
	f, err := os.Open(filepath.Join(repoDir, "results", "states", "summary.csv"))
	if err != nil {
		return out
	}
	defer f.Close()
	r := csv.NewReader(f)
	rows, err := r.ReadAll()
	if err != nil || len(rows) < 2 {
		return out
	}
	for _, row := range rows[1:] {
		if len(row) >= 2 {
			out[strings.ToLower(strings.TrimSpace(row[0]))] = strings.TrimSpace(row[1])
		}
	}
	return out
}

func parseFaultsJSONL(path, repoName string, stateNames map[string]string, isState bool, stateFallback string) ([]Decl, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()

	var decls []Decl
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 64*1024), 4*1024*1024)
	repoMap := map[string]string{"repo": repoName}
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if line == "" {
			continue
		}
		var rf rawFault
		if err := json.Unmarshal([]byte(line), &rf); err != nil {
			continue
		}
		if isState && rf.State == "" {
			rf.State = stateFallback
		}
		decls = append(decls, faultToDecl(&rf, repoMap, stateNames, isState))
	}
	if err := sc.Err(); err != nil {
		return nil, err
	}
	return decls, nil
}

// ParseLeanUSLaw parses federal and state faults from lexifina/lean-us-law.
func ParseLeanUSLaw(repoDir, repoName string) ([]Decl, error) {
	stateNames := loadStateNames(repoDir)
	var all []Decl

	// 1. Federal faults (results/faults.jsonl).
	fedPath := filepath.Join(repoDir, "results", "faults.jsonl")
	if _, err := os.Stat(fedPath); err == nil {
		fed, err := parseFaultsJSONL(fedPath, repoName, stateNames, false, "")
		if err != nil {
			return nil, fmt.Errorf("parse federal faults: %w", err)
		}
		all = append(all, fed...)
	}

	// 2. State faults (results/states/<st>/faults.jsonl).
	statesDir := filepath.Join(repoDir, "results", "states")
	entries, err := os.ReadDir(statesDir)
	if err == nil {
		for _, e := range entries {
			if !e.IsDir() || strings.HasPrefix(e.Name(), ".") {
				continue
			}
			stPath := filepath.Join(statesDir, e.Name(), "faults.jsonl")
			if _, err := os.Stat(stPath); err != nil {
				continue
			}
			stDecls, err := parseFaultsJSONL(stPath, repoName, stateNames, true, e.Name())
			if err != nil {
				return nil, fmt.Errorf("parse state %s faults: %w", e.Name(), err)
			}
			all = append(all, stDecls...)
		}
	}

	return all, nil
}
