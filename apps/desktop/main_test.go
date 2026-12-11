package main

import (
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
