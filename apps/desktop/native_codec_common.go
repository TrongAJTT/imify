package main

import (
	"os"
	"path/filepath"
	"runtime"
	"strings"
)

const (
	codecFlagLossless     uint32 = 1 << 0
	codecFlagOxipngStrong uint32 = 1 << 2
	codecFlagSharpYuv     uint32 = 1 << 3
	codecFlagExactAlpha   uint32 = 1 << 4
	codecFlagNearLossless uint32 = 1 << 5

	resizeAlgLanczos3 uint32 = 0
	resizeAlgCatrom   uint32 = 1
)

var defaultNativeResizers = []string{"lanczos3", "catrom"}

func parseNativeResizeAlgorithm(raw string) (uint32, bool) {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "lanczos3":
		return resizeAlgLanczos3, true
	case "catrom":
		return resizeAlgCatrom, true
	default:
		return 0, false
	}
}

var nativeMimeByFormat = map[string]string{
	"webp": "image/webp",
	"png":  "image/png",
	"jpg":  "image/jpeg",
	"jpeg": "image/jpeg",
	"bmp":  "image/bmp",
	"tiff": "image/tiff",
}

func nativeCodecFileNameFor(goos string) string {
	switch goos {
	case "windows":
		return "imify_codec.dll"
	case "darwin":
		return "libimify_codec.dylib"
	default:
		return "libimify_codec.so"
	}
}

func resolveNativeCodecLibraryPath() string {
	libName := nativeCodecFileNameFor(runtime.GOOS)
	candidates := []string{}

	if exePath, err := os.Executable(); err == nil && exePath != "" {
		exeDir := filepath.Dir(exePath)
		candidates = append(candidates,
			filepath.Join(exeDir, "runtime", libName),
			filepath.Join(exeDir, libName),
		)
	}

	if cwd, err := os.Getwd(); err == nil && cwd != "" {
		candidates = append(candidates,
			filepath.Join(cwd, "runtime", libName),
			filepath.Join(cwd, "bin", "runtime", libName),
			filepath.Join(cwd, "native", "imify-codec-native", "target", "release", libName),
			filepath.Join(cwd, "..", "..", "native", "imify-codec-native", "target", "release", libName),
		)
	}

	for _, candidate := range candidates {
		if info, err := os.Stat(candidate); err == nil && !info.IsDir() {
			return candidate
		}
	}
	return ""
}

func buildCodecFlags(params NativeEncodeParams) uint32 {
	var flags uint32
	if params.Lossless {
		flags |= codecFlagLossless
	}
	if params.OxipngCompression {
		flags |= codecFlagOxipngStrong
	}
	if params.SharpYuv {
		flags |= codecFlagSharpYuv
	}
	if params.PreserveExactAlpha {
		flags |= codecFlagExactAlpha
	}
	if params.HasNearLossless {
		nl := params.NearLossless
		if nl < 0 {
			nl = 0
		} else if nl > 100 {
			nl = 100
		}
		flags |= codecFlagNearLossless | (uint32(nl) << 8)
	}
	return flags
}

func mimeForNativeFormat(format string) string {
	if m, ok := nativeMimeByFormat[strings.ToLower(format)]; ok {
		return m
	}
	return "application/octet-stream"
}

func parseSupportedCodecList(raw string) []string {
	parts := strings.Split(strings.TrimSpace(raw), ",")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		trimmed := strings.ToLower(strings.TrimSpace(p))
		if trimmed != "" {
			out = append(out, trimmed)
		}
	}
	return out
}
