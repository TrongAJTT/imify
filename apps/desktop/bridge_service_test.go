package main

import (
	"bytes"
	"encoding/base64"
	"testing"
)

func TestFilterForFilename(t *testing.T) {
	tests := []struct {
		filename    string
		wantMatch   bool
		wantName    string
		wantPattern string
	}{
		{filename: "photo.PNG", wantMatch: true, wantName: "PNG Image", wantPattern: "*.png"},
		{filename: "photo.jpg", wantMatch: true, wantName: "JPEG Image", wantPattern: "*.jpg;*.jpeg"},
		{filename: "photo.jpeg", wantMatch: true, wantName: "JPEG Image", wantPattern: "*.jpg;*.jpeg"},
		{filename: "photo.webp", wantMatch: true, wantName: "WebP Image", wantPattern: "*.webp"},
		{filename: "photo.avif", wantMatch: true, wantName: "AVIF Image", wantPattern: "*.avif"},
		{filename: "photo.jxl", wantMatch: true, wantName: "JPEG XL Image", wantPattern: "*.jxl"},
		{filename: "doc.pdf", wantMatch: true, wantName: "PDF Document", wantPattern: "*.pdf"},
		{filename: "archive.zip", wantMatch: true, wantName: "ZIP Archive", wantPattern: "*.zip"},
		{filename: "layer.psd", wantMatch: true, wantName: "PSD Document", wantPattern: "*.psd"},
		{filename: "qr.svg", wantMatch: true, wantName: "SVG Image", wantPattern: "*.svg"},
		{filename: "backup.json", wantMatch: true, wantName: "JSON File", wantPattern: "*.json"},
		{filename: "event.ics", wantMatch: true, wantName: "Calendar File", wantPattern: "*.ics"},
		{filename: "runtime.log", wantMatch: true, wantName: "Log File", wantPattern: "*.log"},
		{filename: "unknown.xyz", wantMatch: false},
		{filename: "no-extension", wantMatch: false},
	}

	for _, tc := range tests {
		t.Run(tc.filename, func(t *testing.T) {
			got, ok := filterForFilename(tc.filename)
			if ok != tc.wantMatch {
				t.Fatalf("filterForFilename(%q) ok = %v, want %v", tc.filename, ok, tc.wantMatch)
			}
			if tc.wantMatch && (got.name != tc.wantName || got.pattern != tc.wantPattern) {
				t.Fatalf("filterForFilename(%q) = %+v, want {%q %q}", tc.filename, got, tc.wantName, tc.wantPattern)
			}
		})
	}
}

func TestValidateExternalURL(t *testing.T) {
	tests := []struct {
		name    string
		input   string
		want    string
		wantErr bool
	}{
		{name: "https", input: "  https://github.com/TrongAJTT/Imify  ", want: "https://github.com/TrongAJTT/Imify"},
		{name: "http", input: "http://localhost:9245", want: "http://localhost:9245"},
		{name: "mailto", input: "mailto:hello@example.com", want: "mailto:hello@example.com"},
		{name: "tel", input: "tel:+123456789", want: "tel:+123456789"},
		{name: "empty", input: "", wantErr: true},
		{name: "whitespace", input: "   ", wantErr: true},
		{name: "javascript", input: "javascript:alert(1)", wantErr: true},
		{name: "file", input: "file:///etc/passwd", wantErr: true},
		{name: "data", input: "data:text/html,<script>alert(1)</script>", wantErr: true},
		{name: "ftp", input: "ftp://example.com/file", wantErr: true},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got, err := validateExternalURL(tc.input)
			if (err != nil) != tc.wantErr {
				t.Fatalf("validateExternalURL(%q) err = %v, wantErr = %v", tc.input, err, tc.wantErr)
			}
			if !tc.wantErr && got != tc.want {
				t.Fatalf("validateExternalURL(%q) = %q, want %q", tc.input, got, tc.want)
			}
		})
	}
}

func TestDecodeBase64Payload(t *testing.T) {
	sample := []byte("imify-image-bytes")
	encoded := base64.StdEncoding.EncodeToString(sample)

	got, err := decodeBase64Payload(encoded)
	if err != nil {
		t.Fatalf("decodeBase64Payload(valid) unexpected error: %v", err)
	}
	if !bytes.Equal(got, sample) {
		t.Fatalf("decodeBase64Payload(valid) = %q, want %q", got, sample)
	}

	empty, err := decodeBase64Payload("")
	if err != nil || len(empty) != 0 {
		t.Fatalf("decodeBase64Payload(empty) = (%v, %v), want ([], nil)", empty, err)
	}

	if _, err := decodeBase64Payload("!!!not-base64!!!"); err == nil {
		t.Fatal("decodeBase64Payload(invalid) expected error, got nil")
	}
}

func TestBridgeServiceRequiresInitializedApp(t *testing.T) {
	svc := &BridgeService{}
	if _, err := svc.SaveFileBase64("out.png", ""); err == nil {
		t.Fatal("SaveFileBase64 with nil app expected error, got nil")
	}
	if err := svc.OpenExternalURL("https://example.com"); err == nil {
		t.Fatal("OpenExternalURL with nil app expected error, got nil")
	}
}
