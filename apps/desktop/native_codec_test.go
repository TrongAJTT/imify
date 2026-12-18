package main

import (
	"bytes"
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

func TestPuregoNativeCodecLibrary(t *testing.T) {
	libName := nativeCodecFileNameFor(runtime.GOOS)
	libPath := filepath.Join("..", "..", "native", "imify-codec-native", "target", "release", libName)
	if _, err := os.Stat(libPath); err != nil {
		t.Skipf("native cdylib not built at %s (%v); skipping live purego encode test", libPath, err)
	}

	backend, err := loadNativeCodecBackendFromPath(libPath)
	if err != nil {
		t.Fatalf("loadNativeCodecBackendFromPath failed: %v", err)
	}

	codecs := backend.SupportedCodecs()
	if len(codecs) < 3 {
		t.Fatalf("expected >= 3 supported codecs, got %v", codecs)
	}

	rgba := make([]byte, 8*8*4)
	for i := 0; i < len(rgba); i += 4 {
		rgba[i] = 14
		rgba[i+1] = 165
		rgba[i+2] = 233
		rgba[i+3] = 255
	}

	webpOut, webpMime, err := backend.EncodeRGBA(rgba, NativeEncodeParams{
		Format:             "webp",
		Width:              8,
		Height:             8,
		Quality:            80,
		Effort:             7,
		SharpYuv:           true,
		PreserveExactAlpha: true,
	})
	if err != nil {
		t.Fatalf("native webp encode failed: %v", err)
	}
	if webpMime != "image/webp" || !bytes.HasPrefix(webpOut, []byte("RIFF")) {
		t.Fatalf("invalid native webp output: mime=%q len=%d", webpMime, len(webpOut))
	}

	resizer, ok := backend.(NativeResizeBackend)
	if !ok || len(resizer.SupportedResizers()) == 0 {
		t.Fatalf("expected live cdylib to expose NativeResizeBackend")
	}
	resized, err := resizer.ResizeRGBA(rgba, NativeResizeParams{
		SrcWidth:  8,
		SrcHeight: 8,
		DstWidth:  4,
		DstHeight: 4,
		Algorithm: "lanczos3",
	})
	if err != nil {
		t.Fatalf("native lanczos3 resize failed: %v", err)
	}
	if len(resized) != 4*4*4 {
		t.Fatalf("unexpected resized byte length: got %d, want %d", len(resized), 4*4*4)
	}

	pngOut, pngMime, err := backend.EncodeRGBA(rgba, NativeEncodeParams{
		Format:            "png",
		Width:             8,
		Height:            8,
		OxipngCompression: true,
	})
	if err != nil {
		t.Fatalf("native png+oxipng encode failed: %v", err)
	}
	if pngMime != "image/png" || !bytes.HasPrefix(pngOut, []byte{0x89, 0x50, 0x4e, 0x47}) {
		t.Fatalf("invalid native png output: mime=%q len=%d", pngMime, len(pngOut))
	}
}

func TestBuildCodecFlagsUsesOxipngCompressionFlag(t *testing.T) {
	if flags := buildCodecFlags(NativeEncodeParams{Effort: 9, OxipngCompression: false}); flags&codecFlagOxipngStrong != 0 {
		t.Fatalf("expected oxipng flag off when OxipngCompression=false even with high Effort, got %d", flags)
	}
	if flags := buildCodecFlags(NativeEncodeParams{Lossless: true, OxipngCompression: true}); flags != (codecFlagLossless | codecFlagOxipngStrong) {
		t.Fatalf("expected lossless|oxipng flags, got %d", flags)
	}
}

func TestBuildCodecFlagsPacksWebpAdvancedOptions(t *testing.T) {
	flags := buildCodecFlags(NativeEncodeParams{
		Lossless:           true,
		SharpYuv:           true,
		PreserveExactAlpha: true,
		HasNearLossless:    true,
		NearLossless:       60,
	})
	want := codecFlagLossless | codecFlagSharpYuv | codecFlagExactAlpha | codecFlagNearLossless | (60 << 8)
	if flags != want {
		t.Fatalf("unexpected packed flags: got 0x%x, want 0x%x", flags, want)
	}
	zeroNl := buildCodecFlags(NativeEncodeParams{
		HasNearLossless: true,
		NearLossless:    0,
	})
	if zeroNl&codecFlagNearLossless == 0 || ((zeroNl>>8)&0xff) != 0 {
		t.Fatalf("expected nearLossless=0 to stay flagged, got 0x%x", zeroNl)
	}
}
