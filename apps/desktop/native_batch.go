package main

import (
	"fmt"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"os"
	"path/filepath"
	"strings"
)

func processBatchPathWithBackend(inputPath string, req NativeBatchRequest, backend NativeCodecBackend) NativeBatchItemResult {
	f, err := os.Open(inputPath)
	if err != nil {
		return NativeBatchItemResult{InputPath: inputPath, Error: err.Error()}
	}
	defer f.Close()

	img, _, err := image.Decode(f)
	if err != nil {
		return NativeBatchItemResult{InputPath: inputPath, Error: fmt.Sprintf("decode failed: %v", err)}
	}

	bounds := img.Bounds()
	w, h := bounds.Dx(), bounds.Dy()
	rgba := make([]byte, w*h*4)
	if nrgba, ok := img.(*image.NRGBA); ok && nrgba.Stride == w*4 && bounds.Min.X == 0 && bounds.Min.Y == 0 {
		copy(rgba, nrgba.Pix[:w*h*4])
	} else {
		for y := 0; y < h; y++ {
			for x := 0; x < w; x++ {
				r16, g16, b16, a16 := img.At(bounds.Min.X+x, bounds.Min.Y+y).RGBA()
				off := (y*w + x) * 4
				if a16 == 0 {
					continue
				}
				if a16 == 0xffff {
					rgba[off] = uint8(r16 >> 8)
					rgba[off+1] = uint8(g16 >> 8)
					rgba[off+2] = uint8(b16 >> 8)
					rgba[off+3] = 255
				} else {
					rgba[off] = uint8((r16 * 255) / a16)
					rgba[off+1] = uint8((g16 * 255) / a16)
					rgba[off+2] = uint8((b16 * 255) / a16)
					rgba[off+3] = uint8(a16 >> 8)
				}
			}
		}
	}

	encoded, _, err := backend.EncodeRGBA(rgba, NativeEncodeParams{
		Format:   req.Format,
		Width:    w,
		Height:   h,
		Quality:  req.Quality,
		Effort:   req.Effort,
		Lossless: req.Lossless,
	})
	if err != nil {
		return NativeBatchItemResult{InputPath: inputPath, Error: err.Error()}
	}

	outDir := req.OutputDir
	if strings.TrimSpace(outDir) == "" {
		outDir = filepath.Dir(inputPath)
	}
	if err := os.MkdirAll(outDir, 0o755); err != nil {
		return NativeBatchItemResult{InputPath: inputPath, Error: err.Error()}
	}
	base := strings.TrimSuffix(filepath.Base(inputPath), filepath.Ext(inputPath))
	ext := strings.TrimPrefix(strings.ToLower(req.Format), ".")
	if ext == "" {
		ext = "bin"
	}
	outPath := filepath.Join(outDir, base+"."+ext)
	if err := os.WriteFile(outPath, encoded, 0o644); err != nil {
		return NativeBatchItemResult{InputPath: inputPath, Error: err.Error()}
	}

	return NativeBatchItemResult{
		InputPath:    inputPath,
		OutputPath:   outPath,
		BytesWritten: len(encoded),
	}
}
