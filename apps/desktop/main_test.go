package main

import (
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
)

func TestPortableWindowsWebviewPathFor(t *testing.T) {
	exePath := filepath.Join("C:", "Portable", "Imify", "Imify.exe")
	want := filepath.Join(filepath.Dir(exePath), "data", "webview")

	if got := portableWindowsWebviewPathFor("windows", exePath); got != want {
		t.Fatalf("portableWindowsWebviewPathFor(windows) = %q, want %q", got, want)
	}
	if got := portableWindowsWebviewPathFor("linux", "/usr/bin/imify"); got != "" {
		t.Fatalf("portableWindowsWebviewPathFor(linux) = %q, want empty", got)
	}
	if got := portableWindowsWebviewPathFor("windows", ""); got != "" {
		t.Fatalf("portableWindowsWebviewPathFor(empty) = %q, want empty", got)
	}
}

func TestWithCrossOriginIsolation(t *testing.T) {
	called := false
	handler := withCrossOriginIsolation(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		called = true
		w.WriteHeader(http.StatusOK)
	}))

	req := httptest.NewRequest(http.MethodGet, "/", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if !called {
		t.Fatal("expected inner handler to be called")
	}
	if got := rec.Header().Get("Cross-Origin-Opener-Policy"); got != "same-origin" {
		t.Fatalf("Cross-Origin-Opener-Policy = %q, want %q", got, "same-origin")
	}
	if got := rec.Header().Get("Cross-Origin-Embedder-Policy"); got != "credentialless" {
		t.Fatalf("Cross-Origin-Embedder-Policy = %q, want %q", got, "credentialless")
	}
}
