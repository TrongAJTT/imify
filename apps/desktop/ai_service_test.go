package main

import (
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

func TestLocalAiPortableManager(t *testing.T) {
	baseDir := t.TempDir()
	srcDir := t.TempDir()

	// Create a dummy .onnx file
	srcModel := filepath.Join(srcDir, "ormbg-custom.onnx")
	if err := os.WriteFile(srcModel, []byte("ONNX_DUMMY_WEIGHTS"), 0o644); err != nil {
		t.Fatalf("write dummy model: %v", err)
	}

	// Reject non-onnx imports
	if _, err := importLocalAiModelIntoBaseDir(baseDir, filepath.Join(srcDir, "bad.txt")); err == nil {
		t.Fatal("expected error importing non-onnx file")
	}

	imported, err := importLocalAiModelIntoBaseDir(baseDir, srcModel)
	if err != nil {
		t.Fatalf("importLocalAiModelIntoBaseDir failed: %v", err)
	}
	if imported.Name != "ormbg-custom.onnx" || imported.Sha256 == "" {
		t.Fatalf("unexpected imported model info: %+v", imported)
	}

	// Create dummy runtime shared lib
	rtDir := filepath.Join(baseDir, "runtime")
	if err := os.MkdirAll(rtDir, 0o755); err != nil {
		t.Fatalf("mkdir runtime: %v", err)
	}
	if err := os.WriteFile(filepath.Join(rtDir, onnxRuntimeFileName(runtime.GOOS)), []byte("rt"), 0o644); err != nil {
		t.Fatalf("write runtime lib: %v", err)
	}

	inv, err := listLocalAiAssetsInBaseDir(baseDir)
	if err != nil {
		t.Fatalf("listLocalAiAssetsInBaseDir failed: %v", err)
	}
	if !inv.OnnxRuntimeInstalled || len(inv.Models) != 1 || inv.Models[0].Name != "ormbg-custom.onnx" {
		t.Fatalf("unexpected inventory: %+v", inv)
	}

	if err := deleteLocalAiModelFromBaseDir(baseDir, "ormbg-custom.onnx"); err != nil {
		t.Fatalf("deleteLocalAiModelFromBaseDir failed: %v", err)
	}
	invAfter, _ := listLocalAiAssetsInBaseDir(baseDir)
	if len(invAfter.Models) != 0 {
		t.Fatalf("expected 0 models after deletion, got %d", len(invAfter.Models))
	}
}
