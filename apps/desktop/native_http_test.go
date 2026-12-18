package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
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

func (s *stubCodecBackend) SupportedResizers() []string {
	return []string{"lanczos3", "catrom"}
}

func (s *stubCodecBackend) ResizeRGBA(rgba []byte, params NativeResizeParams) ([]byte, error) {
	if _, ok := parseNativeResizeAlgorithm(params.Algorithm); !ok {
		return nil, ErrNativeCodecUnsupported
	}
	return make([]byte, params.DstWidth*params.DstHeight*4), nil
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
	var healthPayload NativeCapabilities
	if err := json.Unmarshal(healthRec.Body.Bytes(), &healthPayload); err != nil {
		t.Fatalf("failed to parse health payload: %v", err)
	}
	if healthPayload.TotalMemoryMb <= 0 {
		t.Fatalf("expected totalMemoryMb > 0 in health payload, got %d", healthPayload.TotalMemoryMb)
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

	// Native resize endpoint roundtrip
	resizeReq := httptest.NewRequest(
		http.MethodPost,
		"/imify-native/resize?srcWidth=4&srcHeight=4&dstWidth=2&dstHeight=2&algorithm=lanczos3",
		bytes.NewReader(make([]byte, 4*4*4)),
	)
	resizeReq.Header.Set(nativeAuthHeader, srv.authToken)
	resizeRec := httptest.NewRecorder()
	handler.ServeHTTP(resizeRec, resizeReq)
	if resizeRec.Code != http.StatusOK || len(resizeRec.Body.Bytes()) != 2*2*4 {
		t.Fatalf("unexpected resize response: code=%d len=%d", resizeRec.Code, len(resizeRec.Body.Bytes()))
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

	// Directory write protection & deduplication
	outDir := t.TempDir()
	forbiddenWrite := httptest.NewRequest(
		http.MethodPost,
		"/imify-native/write-file?dir="+url.QueryEscape(outDir)+"&name=shot.webp",
		bytes.NewReader([]byte("WEBPDATA")),
	)
	forbiddenWrite.Header.Set(nativeAuthHeader, srv.authToken)
	forbiddenRec := httptest.NewRecorder()
	handler.ServeHTTP(forbiddenRec, forbiddenWrite)
	if forbiddenRec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for unauthorized directory, got %d", forbiddenRec.Code)
	}

	srv.AllowOutputDirectory(outDir)

	traversalWrite := httptest.NewRequest(
		http.MethodPost,
		"/imify-native/write-file?dir="+url.QueryEscape(outDir)+"&name="+url.QueryEscape("../escape.webp"),
		bytes.NewReader([]byte("BAD")),
	)
	traversalWrite.Header.Set(nativeAuthHeader, srv.authToken)
	traversalRec := httptest.NewRecorder()
	handler.ServeHTTP(traversalRec, traversalWrite)
	if traversalRec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for traversal filename, got %d", traversalRec.Code)
	}

	writeFirst := httptest.NewRequest(
		http.MethodPost,
		"/imify-native/write-file?dir="+url.QueryEscape(outDir)+"&name=shot.webp",
		bytes.NewReader([]byte("FIRST")),
	)
	writeFirst.Header.Set(nativeAuthHeader, srv.authToken)
	recFirst := httptest.NewRecorder()
	handler.ServeHTTP(recFirst, writeFirst)
	if recFirst.Code != http.StatusOK {
		t.Fatalf("expected 200 on first authorized write, got %d: %s", recFirst.Code, recFirst.Body.String())
	}

	writeSecond := httptest.NewRequest(
		http.MethodPost,
		"/imify-native/write-file?dir="+url.QueryEscape(outDir)+"&name=shot.webp",
		bytes.NewReader([]byte("SECOND")),
	)
	writeSecond.Header.Set(nativeAuthHeader, srv.authToken)
	recSecond := httptest.NewRecorder()
	handler.ServeHTTP(recSecond, writeSecond)
	if recSecond.Code != http.StatusOK {
		t.Fatalf("expected 200 on duplicate write, got %d", recSecond.Code)
	}
	var secondPayload struct {
		Path     string `json:"path"`
		FileName string `json:"fileName"`
	}
	if err := json.Unmarshal(recSecond.Body.Bytes(), &secondPayload); err != nil {
		t.Fatalf("failed to parse write-file response: %v", err)
	}
	if secondPayload.FileName != "shot_2.webp" {
		t.Fatalf("expected deduplicated filename shot_2.webp, got %q", secondPayload.FileName)
	}
	writtenBytes, err := os.ReadFile(secondPayload.Path)
	if err != nil || string(writtenBytes) != "SECOND" {
		t.Fatalf("deduplicated file mismatch: bytes=%q err=%v", writtenBytes, err)
	}
}
