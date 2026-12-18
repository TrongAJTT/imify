//go:build windows

package main

import (
	"fmt"
	"runtime"
	"strings"
	"syscall"
	"unsafe"
)

type windowsCodecBackend struct {
	dll          *syscall.LazyDLL
	procSupp     *syscall.LazyProc
	procEncode   *syscall.LazyProc
	procFree     *syscall.LazyProc
	supported    []string
	supportedMap map[string]bool
}

func cStringToGo(ptr uintptr) string {
	if ptr == 0 {
		return ""
	}
	var bytes []byte
	for i := uintptr(0); i < 256; i++ {
		b := *(*byte)(unsafe.Pointer(ptr + i))
		if b == 0 {
			break
		}
		bytes = append(bytes, b)
	}
	return string(bytes)
}

func loadNativeCodecBackendFromPath(libPath string) (NativeCodecBackend, error) {
	if strings.TrimSpace(libPath) == "" {
		return nil, fmt.Errorf("empty native codec path")
	}

	dll := syscall.NewLazyDLL(libPath)
	if err := dll.Load(); err != nil {
		return nil, err
	}

	procSupp := dll.NewProc("imify_codec_supported")
	procEncode := dll.NewProc("imify_codec_encode_rgba")
	procFree := dll.NewProc("imify_codec_free")

	r1, _, _ := procSupp.Call()
	supported := parseSupportedCodecList(cStringToGo(r1))
	suppMap := make(map[string]bool, len(supported))
	for _, c := range supported {
		suppMap[c] = true
	}

	return &windowsCodecBackend{
		dll:          dll,
		procSupp:     procSupp,
		procEncode:   procEncode,
		procFree:     procFree,
		supported:    supported,
		supportedMap: suppMap,
	}, nil
}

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

func (b *windowsCodecBackend) SupportedCodecs() []string {
	return append([]string(nil), b.supported...)
}

func (b *windowsCodecBackend) EncodeRGBA(rgba []byte, params NativeEncodeParams) ([]byte, string, error) {
	format := strings.ToLower(strings.TrimSpace(params.Format))
	if !b.supportedMap[format] {
		return nil, "", ErrNativeCodecUnsupported
	}
	if len(rgba) == 0 || params.Width <= 0 || params.Height <= 0 {
		return nil, "", fmt.Errorf("invalid image buffer or dimensions")
	}

	cFmt, err := syscall.BytePtrFromString(format)
	if err != nil {
		return nil, "", err
	}

	var outPtr uintptr
	var outLen uintptr
	flags := buildCodecFlags(params)

	rc, _, _ := b.procEncode.Call(
		uintptr(unsafe.Pointer(&rgba[0])),
		uintptr(len(rgba)),
		uintptr(uint32(params.Width)),
		uintptr(uint32(params.Height)),
		uintptr(unsafe.Pointer(cFmt)),
		uintptr(int32(params.Quality)),
		uintptr(int32(params.Effort)),
		uintptr(flags),
		uintptr(unsafe.Pointer(&outPtr)),
		uintptr(unsafe.Pointer(&outLen)),
	)
	runtime.KeepAlive(rgba)
	runtime.KeepAlive(cFmt)

	if rc != 0 || outPtr == 0 || outLen == 0 {
		return nil, "", fmt.Errorf("native codec returned status %d", rc)
	}

	encodedSlice := unsafe.Slice((*byte)(unsafe.Pointer(outPtr)), int(outLen))
	copied := make([]byte, len(encodedSlice))
	copy(copied, encodedSlice)
	_, _, _ = b.procFree.Call(outPtr, outLen)

	return copied, mimeForNativeFormat(format), nil
}
