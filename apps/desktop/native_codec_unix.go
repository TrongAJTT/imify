//go:build unix

package main

import (
	"fmt"
	"runtime"
	"strings"
	"sync"
	"unsafe"

	"github.com/ebitengine/purego"
)

type puregoCodecBackend struct {
	handle       uintptr
	supported    []string
	supportedMap map[string]bool
	mu           sync.Mutex
	fnSupported  func() string
	fnEncodeRGBA func(rgba *byte, rgbaLen uintptr, width uint32, height uint32, format string, quality int32, effort int32, flags uint32, outPtr **byte, outLen *uintptr) int32
	fnFree       func(ptr *byte, len uintptr)
}

func loadNativeCodecBackendFromPath(libPath string) (NativeCodecBackend, error) {
	if strings.TrimSpace(libPath) == "" {
		return nil, fmt.Errorf("empty native codec path")
	}

	handle, err := purego.Dlopen(libPath, purego.RTLD_NOW|purego.RTLD_LOCAL)
	if err != nil {
		return nil, err
	}

	backend := &puregoCodecBackend{
		handle:       handle,
		supportedMap: make(map[string]bool),
	}

	purego.RegisterLibFunc(&backend.fnSupported, handle, "imify_codec_supported")
	purego.RegisterLibFunc(&backend.fnEncodeRGBA, handle, "imify_codec_encode_rgba")
	purego.RegisterLibFunc(&backend.fnFree, handle, "imify_codec_free")

	supported := parseSupportedCodecList(backend.fnSupported())
	backend.supported = supported
	for _, c := range supported {
		backend.supportedMap[c] = true
	}

	return backend, nil
}

// loadNativeCodecBackend dynamically opens libimify_codec via purego if present on disk.
func loadNativeCodecBackend() NativeCodecBackend {
	libPath := resolveNativeCodecLibraryPath()
	if libPath == "" {
		return nil
	}
	backend, err := loadNativeCodecBackendFromPath(libPath)
	if err != nil {
		return nil
	}
	return backend
}

func (b *puregoCodecBackend) SupportedCodecs() []string {
	return append([]string(nil), b.supported...)
}

func (b *puregoCodecBackend) EncodeRGBA(rgba []byte, params NativeEncodeParams) ([]byte, string, error) {
	format := strings.ToLower(strings.TrimSpace(params.Format))
	if !b.supportedMap[format] {
		return nil, "", ErrNativeCodecUnsupported
	}
	if len(rgba) == 0 || params.Width <= 0 || params.Height <= 0 {
		return nil, "", fmt.Errorf("invalid image buffer or dimensions")
	}

	var outPtr *byte
	var outLen uintptr
	flags := buildCodecFlags(params)

	rc := b.fnEncodeRGBA(
		&rgba[0],
		uintptr(len(rgba)),
		uint32(params.Width),
		uint32(params.Height),
		format,
		int32(params.Quality),
		int32(params.Effort),
		flags,
		&outPtr,
		&outLen,
	)
	runtime.KeepAlive(rgba)

	if rc != 0 || outPtr == nil || outLen == 0 {
		return nil, "", fmt.Errorf("native codec returned status %d", rc)
	}

	encodedSlice := unsafe.Slice(outPtr, int(outLen))
	copied := make([]byte, len(encodedSlice))
	copy(copied, encodedSlice)
	b.fnFree(outPtr, outLen)

	return copied, mimeForNativeFormat(format), nil
}
