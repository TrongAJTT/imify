package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

type stubCodecBackend struct {
	codecs []string
}

func (s *stubCodecBackend) SupportedCodecs() []string {
	return s.codecs
}

func (s *stubCodecBackend) EncodeRGBA(rgba []byte, params NativeEncodeParams) ([]byte, string, error) {
	if params.Format != "webp" {
		return nil, "", ErrNativeCodecUnsupported
	}
	return append([]byte("RIFF\x00\x00\x00\x00WEBP"), rgba[:min(4, len(rgba))]...), "image/webp", nil
}

func TestNativeServerAuthAndEndpoints(t *testing.T) {
	srv := NewNativeServer()
	handler := srv.Middleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusNotFound)
	}))

	// Rejects unauthorized access
	unauthReq := httptest.NewRequest(http.MethodGet, "/imify-native/health", nil)
	unauthRec := httptest.NewRecorder()
	handler.ServeHTTP(unauthRec, unauthReq)
	if unauthRec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 for missing token, got %d", unauthRec.Code)
	}

	// Authorized health check without codec backend
	healthReq := httptest.NewRequest(http.MethodGet, "/imify-native/health", nil)
	healthReq.Header.Set(nativeAuthHeader, srv.authToken)
	healthRec := httptest.NewRecorder()
	handler.ServeHTTP(healthRec, healthReq)
	if healthRec.Code != http.StatusOK {
		t.Fatalf("expected 200 on health, got %d", healthRec.Code)
	}

	// Returns 501 when no native codec backend is loaded
	encodeReq := httptest.NewRequest(http.MethodPost, "/imify-native/encode?format=webp&width=2&height=2&quality=88", bytes.NewReader(make([]byte, 16)))
	encodeReq.Header.Set(nativeAuthHeader, srv.authToken)
	encodeRec := httptest.NewRecorder()
	handler.ServeHTTP(encodeRec, encodeReq)
	if encodeRec.Code != http.StatusNotImplemented {
		t.Fatalf("expected 501 when backend missing, got %d", encodeRec.Code)
	}

	// With codec backend registered, returns encoded binary bytes
	srv.SetCodecBackend(&stubCodecBackend{codecs: []string{"webp"}})
	encodeReq2 := httptest.NewRequest(http.MethodPost, "/imify-native/encode?format=webp&width=2&height=2&quality=88", bytes.NewReader(make([]byte, 16)))
	encodeReq2.Header.Set(nativeAuthHeader, srv.authToken)
	encodeRec2 := httptest.NewRecorder()
	handler.ServeHTTP(encodeRec2, encodeReq2)
	if encodeRec2.Code != http.StatusOK {
		t.Fatalf("expected 200 with stub backend, got %d", encodeRec2.Code)
	}
	if !bytes.HasPrefix(encodeRec2.Body.Bytes(), []byte("RIFF")) {
		t.Fatalf("unexpected encoded body: %v", encodeRec2.Body.Bytes())
	}

	// Preview store + fetch roundtrip
	prevPost := httptest.NewRequest(http.MethodPost, "/imify-native/preview", bytes.NewReader([]byte("PNGDATA")))
	prevPost.Header.Set(nativeAuthHeader, srv.authToken)
	prevPost.Header.Set("Content-Type", "image/png")
	prevPostRec := httptest.NewRecorder()
	handler.ServeHTTP(prevPostRec, prevPost)
	if prevPostRec.Code != http.StatusOK {
		t.Fatalf("expected 200 storing preview, got %d", prevPostRec.Code)
	}
	var prevResp map[string]string
	if err := json.Unmarshal(prevPostRec.Body.Bytes(), &prevResp); err != nil {
		t.Fatalf("failed to parse preview response: %v", err)
	}
	prevGet := httptest.NewRequest(http.MethodGet, prevResp["url"], nil)
	prevGetRec := httptest.NewRecorder()
	handler.ServeHTTP(prevGetRec, prevGet)
	if prevGetRec.Code != http.StatusOK || prevGetRec.Body.String() != "PNGDATA" {
		t.Fatalf("preview roundtrip failed: code=%d body=%q", prevGetRec.Code, prevGetRec.Body.String())
	}
}
