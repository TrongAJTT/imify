package main

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"
)

const (
	nativeHttpBasePath     = "/imify-native"
	nativeAuthHeader       = "X-Imify-Native-Token"
	maxNativeRawUploadSize = 256 << 20 // 256 MiB raw RGBA payload limit
	maxPreviewCacheEntries = 48
)

// NativeCapabilities describes what local native accelerators are available to the Desktop UI.
type NativeCapabilities struct {
	Available         bool     `json:"available"`
	CpuCores          int      `json:"cpuCores"`
	TotalMemoryMb     int      `json:"totalMemoryMb"`
	AvailableMemoryMb int      `json:"availableMemoryMb"`
	NativeCodecs      []string `json:"nativeCodecs"`
	NativeResizers    []string `json:"nativeResizers"`
	NativeAiAvailable bool     `json:"nativeAiAvailable"`
	NativeAiProviders []string `json:"nativeAiProviders"`
	HttpBaseUrl       string   `json:"httpBaseUrl"`
	AuthToken         string   `json:"authToken"`
	PortableRoot      string   `json:"portableRoot"`
}

// NativeEncodeParams represents binary encoding parameters sent via HTTP headers/query.
type NativeEncodeParams struct {
	Format             string
	Width              int
	Height             int
	Quality            int
	Effort             int
	Lossless           bool
	SharpYuv           bool
	PreserveExactAlpha bool
	HasNearLossless    bool
	NearLossless       int
	Progressive        bool
	OxipngCompression  bool
}

// NativeResizeParams represents binary resize parameters sent via HTTP query.
type NativeResizeParams struct {
	SrcWidth  int
	SrcHeight int
	DstWidth  int
	DstHeight int
	Algorithm string
}

// NativeBatchRequest triggers zero-copy Go goroutine batch processing on local files.
type NativeBatchRequest struct {
	Inputs    []string `json:"inputs"`
	OutputDir string   `json:"outputDir"`
	Format    string   `json:"format"`
	Quality   int      `json:"quality"`
	Effort    int      `json:"effort"`
	Lossless  bool     `json:"lossless"`
}

// NativeBatchItemResult reports per-file status for batch native processing.
type NativeBatchItemResult struct {
	InputPath    string `json:"inputPath"`
	OutputPath   string `json:"outputPath,omitempty"`
	BytesWritten int    `json:"bytesWritten,omitempty"`
	Error        string `json:"error,omitempty"`
}

// NativeCodecBackend abstracts native image encoding (implemented by Rust cdylib via purego).
type NativeCodecBackend interface {
	SupportedCodecs() []string
	EncodeRGBA(rgba []byte, params NativeEncodeParams) (encoded []byte, mimeType string, err error)
}

// NativeResizeBackend is optionally implemented by codec backends exporting imify_codec_resize_rgba.
type NativeResizeBackend interface {
	SupportedResizers() []string
	ResizeRGBA(rgba []byte, params NativeResizeParams) (resized []byte, err error)
}

type previewCacheEntry struct {
	id       string
	mimeType string
	bytes    []byte
}

// NativeServer handles authenticated binary IPC routes inside Wails v3 AssetOptions.Middleware.
type NativeServer struct {
	authToken    string
	portableRoot string

	mu           sync.RWMutex
	writeMu      sync.Mutex
	codecBackend NativeCodecBackend
	aiProviders  []string
	previews     map[string]previewCacheEntry
	previewOrder []string
	allowedDirs  map[string]struct{}
}

func generateNativeSessionToken() string {
	buf := make([]byte, 24)
	if _, err := rand.Read(buf); err != nil {
		return "imify-fallback-local-session-token"
	}
	return hex.EncodeToString(buf)
}

func resolvePortableRootDir() string {
	exePath, err := os.Executable()
	if err != nil || exePath == "" {
		return ""
	}
	return filepath.Dir(exePath)
}

func NewNativeServer() *NativeServer {
	return &NativeServer{
		authToken:    generateNativeSessionToken(),
		portableRoot: resolvePortableRootDir(),
		previews:     make(map[string]previewCacheEntry),
		allowedDirs:  make(map[string]struct{}),
	}
}

func (s *NativeServer) AllowOutputDirectory(dir string) {
	cleaned := filepath.Clean(strings.TrimSpace(dir))
	if cleaned == "" || cleaned == "." {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.allowedDirs == nil {
		s.allowedDirs = make(map[string]struct{})
	}
	s.allowedDirs[cleaned] = struct{}{}
}

func (s *NativeServer) IsAllowedOutputDirectory(dir string) bool {
	cleaned := filepath.Clean(strings.TrimSpace(dir))
	s.mu.RLock()
	defer s.mu.RUnlock()
	_, ok := s.allowedDirs[cleaned]
	return ok
}

func (s *NativeServer) SetCodecBackend(backend NativeCodecBackend) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.codecBackend = backend
}

func (s *NativeServer) SetAIProviders(providers []string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.aiProviders = append([]string(nil), providers...)
}

func (s *NativeServer) Capabilities() NativeCapabilities {
	s.mu.RLock()
	backend := s.codecBackend
	providers := append([]string(nil), s.aiProviders...)
	s.mu.RUnlock()

	codecs := []string{}
	resizers := []string{}
	if backend != nil {
		codecs = append(codecs, backend.SupportedCodecs()...)
		if rb, ok := backend.(NativeResizeBackend); ok {
			resizers = append(resizers, rb.SupportedResizers()...)
		}
	}

	totalMemoryMb, availableMemoryMb := readSystemMemoryMb()

	return NativeCapabilities{
		Available:         true,
		CpuCores:          runtime.NumCPU(),
		TotalMemoryMb:     totalMemoryMb,
		AvailableMemoryMb: availableMemoryMb,
		NativeCodecs:      codecs,
		NativeResizers:    resizers,
		NativeAiAvailable: len(providers) > 0,
		NativeAiProviders: providers,
		HttpBaseUrl:       nativeHttpBasePath,
		AuthToken:         s.authToken,
		PortableRoot:      s.portableRoot,
	}
}

func (s *NativeServer) isAuthorized(r *http.Request) bool {
	candidate := r.Header.Get(nativeAuthHeader)
	if candidate == "" {
		candidate = r.URL.Query().Get("token")
	}
	if len(candidate) != len(s.authToken) {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(candidate), []byte(s.authToken)) == 1
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func (s *NativeServer) Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.URL.Path, nativeHttpBasePath+"/") {
			next.ServeHTTP(w, r)
			return
		}

		if !s.isAuthorized(r) {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "unauthorized native IPC request"})
			return
		}

		subPath := strings.TrimPrefix(r.URL.Path, nativeHttpBasePath)
		switch {
		case subPath == "/health" && r.Method == http.MethodGet:
			writeJSON(w, http.StatusOK, s.Capabilities())
		case subPath == "/encode" && r.Method == http.MethodPost:
			s.handleEncode(w, r)
		case subPath == "/resize" && r.Method == http.MethodPost:
			s.handleResize(w, r)
		case subPath == "/preview" && r.Method == http.MethodPost:
			s.handleStorePreview(w, r)
		case strings.HasPrefix(subPath, "/preview/") && r.Method == http.MethodGet:
			id := strings.TrimPrefix(subPath, "/preview/")
			s.handleGetPreview(w, id)
		case subPath == "/batch" && r.Method == http.MethodPost:
			s.handleBatch(w, r)
		case subPath == "/write-file" && r.Method == http.MethodPost:
			s.handleWriteFile(w, r)
		default:
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "unknown native endpoint"})
		}
	})
}

func parsePositiveInt(raw string, fallback int) int {
	val, err := strconv.Atoi(strings.TrimSpace(raw))
	if err != nil || val <= 0 {
		return fallback
	}
	return val
}

func parseBoolFlag(raw string) bool {
	return raw == "1" || strings.EqualFold(raw, "true")
}

func parseOptionalClampedInt(raw string, minVal int, maxVal int) (int, bool) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return 0, false
	}
	val, err := strconv.Atoi(trimmed)
	if err != nil {
		return 0, false
	}
	if val < minVal {
		val = minVal
	} else if val > maxVal {
		val = maxVal
	}
	return val, true
}

func (s *NativeServer) handleEncode(w http.ResponseWriter, r *http.Request) {
	s.mu.RLock()
	backend := s.codecBackend
	s.mu.RUnlock()

	if backend == nil {
		writeJSON(w, http.StatusNotImplemented, map[string]string{"error": "native codec library unavailable"})
		return
	}

	q := r.URL.Query()
	nearLossless, hasNearLossless := parseOptionalClampedInt(q.Get("nearLossless"), 0, 100)
	params := NativeEncodeParams{
		Format:             strings.ToLower(strings.TrimSpace(q.Get("format"))),
		Width:              parsePositiveInt(q.Get("width"), 0),
		Height:             parsePositiveInt(q.Get("height"), 0),
		Quality:            parsePositiveInt(q.Get("quality"), 88),
		Effort:             parsePositiveInt(q.Get("effort"), 5),
		Lossless:           parseBoolFlag(q.Get("lossless")),
		SharpYuv:           parseBoolFlag(q.Get("sharpYuv")),
		PreserveExactAlpha: parseBoolFlag(q.Get("preserveExactAlpha")),
		HasNearLossless:    hasNearLossless,
		NearLossless:       nearLossless,
		Progressive:        parseBoolFlag(q.Get("progressive")),
		OxipngCompression:  parseBoolFlag(q.Get("oxipngCompression")),
	}
	if params.Format == "" || params.Width <= 0 || params.Height <= 0 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "missing format, width, or height"})
		return
	}

	limited := io.LimitReader(r.Body, maxNativeRawUploadSize+1)
	rgba, err := io.ReadAll(limited)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	if int64(len(rgba)) > maxNativeRawUploadSize {
		writeJSON(w, http.StatusRequestEntityTooLarge, map[string]string{"error": "payload exceeds 256 MiB"})
		return
	}
	expectedLen := params.Width * params.Height * 4
	if len(rgba) != expectedLen {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid RGBA byte length"})
		return
	}

	encoded, mimeType, err := backend.EncodeRGBA(rgba, params)
	if err != nil {
		if errors.Is(err, ErrNativeCodecUnsupported) {
			writeJSON(w, http.StatusNotImplemented, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}

	if mimeType == "" {
		mimeType = "application/octet-stream"
	}
	w.Header().Set("Content-Type", mimeType)
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(encoded)
}

func (s *NativeServer) handleResize(w http.ResponseWriter, r *http.Request) {
	s.mu.RLock()
	backend := s.codecBackend
	s.mu.RUnlock()

	resizer, ok := backend.(NativeResizeBackend)
	if !ok || len(resizer.SupportedResizers()) == 0 {
		writeJSON(w, http.StatusNotImplemented, map[string]string{"error": "native resizer unavailable"})
		return
	}

	q := r.URL.Query()
	params := NativeResizeParams{
		SrcWidth:  parsePositiveInt(q.Get("srcWidth"), 0),
		SrcHeight: parsePositiveInt(q.Get("srcHeight"), 0),
		DstWidth:  parsePositiveInt(q.Get("dstWidth"), 0),
		DstHeight: parsePositiveInt(q.Get("dstHeight"), 0),
		Algorithm: strings.ToLower(strings.TrimSpace(q.Get("algorithm"))),
	}
	if params.SrcWidth <= 0 || params.SrcHeight <= 0 || params.DstWidth <= 0 || params.DstHeight <= 0 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "missing or invalid resize dimensions"})
		return
	}
	if _, validAlg := parseNativeResizeAlgorithm(params.Algorithm); !validAlg {
		writeJSON(w, http.StatusNotImplemented, map[string]string{"error": "unsupported native resize algorithm"})
		return
	}

	limited := io.LimitReader(r.Body, maxNativeRawUploadSize+1)
	rgba, err := io.ReadAll(limited)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	if int64(len(rgba)) > maxNativeRawUploadSize {
		writeJSON(w, http.StatusRequestEntityTooLarge, map[string]string{"error": "payload exceeds 256 MiB"})
		return
	}
	expectedLen := params.SrcWidth * params.SrcHeight * 4
	if len(rgba) != expectedLen {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid RGBA byte length"})
		return
	}

	resized, err := resizer.ResizeRGBA(rgba, params)
	if err != nil {
		if errors.Is(err, ErrNativeCodecUnsupported) {
			writeJSON(w, http.StatusNotImplemented, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}

	w.Header().Set("Content-Type", "application/octet-stream")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(resized)
}

func (s *NativeServer) handleStorePreview(w http.ResponseWriter, r *http.Request) {
	limited := io.LimitReader(r.Body, maxNativeRawUploadSize+1)
	payload, err := io.ReadAll(limited)
	if err != nil || int64(len(payload)) > maxNativeRawUploadSize || len(payload) == 0 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid preview payload"})
		return
	}

	mimeType := strings.TrimSpace(r.Header.Get("Content-Type"))
	if mimeType == "" {
		mimeType = http.DetectContentType(payload)
	}

	id := generateNativeSessionToken()[:16]
	s.mu.Lock()
	if len(s.previewOrder) >= maxPreviewCacheEntries {
		oldest := s.previewOrder[0]
		s.previewOrder = s.previewOrder[1:]
		delete(s.previews, oldest)
	}
	s.previews[id] = previewCacheEntry{id: id, mimeType: mimeType, bytes: payload}
	s.previewOrder = append(s.previewOrder, id)
	s.mu.Unlock()

	writeJSON(w, http.StatusOK, map[string]string{
		"id":  id,
		"url": nativeHttpBasePath + "/preview/" + id + "?token=" + s.authToken,
	})
}

func (s *NativeServer) handleGetPreview(w http.ResponseWriter, id string) {
	s.mu.RLock()
	entry, ok := s.previews[id]
	s.mu.RUnlock()
	if !ok {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "preview not found"})
		return
	}
	w.Header().Set("Content-Type", entry.mimeType)
	w.Header().Set("Cache-Control", "private, max-age=300")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(entry.bytes)
}

func (s *NativeServer) handleBatch(w http.ResponseWriter, r *http.Request) {
	s.mu.RLock()
	backend := s.codecBackend
	s.mu.RUnlock()
	if backend == nil {
		writeJSON(w, http.StatusNotImplemented, map[string]string{"error": "native codec library unavailable"})
		return
	}

	var req NativeBatchRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	if len(req.Inputs) == 0 {
		writeJSON(w, http.StatusOK, []NativeBatchItemResult{})
		return
	}

	results := make([]NativeBatchItemResult, len(req.Inputs))
	var wg sync.WaitGroup
	sem := make(chan struct{}, max(1, runtime.NumCPU()))

	for i, inputPath := range req.Inputs {
		wg.Add(1)
		go func(idx int, path string) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()

			results[idx] = processBatchPathWithBackend(path, req, backend)
		}(i, inputPath)
	}
	wg.Wait()

	writeJSON(w, http.StatusOK, results)
}

func sanitizeOutputLeafName(rawName string) (string, bool) {
	trimmed := strings.TrimSpace(rawName)
	if trimmed == "" || trimmed == "." || trimmed == ".." {
		return "", false
	}
	if strings.ContainsAny(trimmed, "/\\") {
		return "", false
	}
	cleaned := filepath.Base(trimmed)
	if cleaned == "" || cleaned == "." || cleaned == ".." {
		return "", false
	}
	return cleaned, true
}

func (s *NativeServer) openUniqueOutputFile(dir string, leafName string) (*os.File, string, error) {
	ext := filepath.Ext(leafName)
	stem := strings.TrimSuffix(leafName, ext)
	if stem == "" {
		stem = "output"
	}

	s.writeMu.Lock()
	defer s.writeMu.Unlock()

	for suffix := 1; suffix < 10000; suffix++ {
		candidate := leafName
		if suffix > 1 {
			candidate = fmt.Sprintf("%s_%d%s", stem, suffix, ext)
		}
		fullPath := filepath.Join(dir, candidate)
		f, err := os.OpenFile(fullPath, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o644)
		if err == nil {
			return f, fullPath, nil
		}
		if !errors.Is(err, os.ErrExist) {
			return nil, "", err
		}
	}

	return nil, "", errors.New("unable to allocate unique output filename")
}

func (s *NativeServer) handleWriteFile(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	dir := filepath.Clean(strings.TrimSpace(q.Get("dir")))
	if dir == "" || dir == "." || !s.IsAllowedOutputDirectory(dir) {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "output directory is not authorized"})
		return
	}

	leafName, ok := sanitizeOutputLeafName(q.Get("name"))
	if !ok {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid output file name"})
		return
	}

	limited := io.LimitReader(r.Body, maxNativeRawUploadSize+1)
	payload, err := io.ReadAll(limited)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	if int64(len(payload)) > maxNativeRawUploadSize {
		writeJSON(w, http.StatusRequestEntityTooLarge, map[string]string{"error": "payload exceeds 256 MiB"})
		return
	}

	f, fullPath, err := s.openUniqueOutputFile(dir, leafName)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	if _, writeErr := f.Write(payload); writeErr != nil {
		_ = f.Close()
		_ = os.Remove(fullPath)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": writeErr.Error()})
		return
	}
	if closeErr := f.Close(); closeErr != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": closeErr.Error()})
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"path":         fullPath,
		"fileName":     filepath.Base(fullPath),
		"bytesWritten": len(payload),
	})
}

var ErrNativeCodecUnsupported = errors.New("unsupported native codec format")
