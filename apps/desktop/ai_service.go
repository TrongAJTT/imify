package main

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
)

// LocalAiModelInfo describes a portable .onnx model file managed in ./models/.
type LocalAiModelInfo struct {
	Name      string `json:"name"`
	Path      string `json:"path"`
	SizeBytes int64  `json:"sizeBytes"`
	Sha256    string `json:"sha256"`
}

// LocalAiAssetsInventory summarizes portable Local AI runtime and model directories.
type LocalAiAssetsInventory struct {
	ModelsDir            string             `json:"modelsDir"`
	RuntimeDir           string             `json:"runtimeDir"`
	OnnxRuntimeInstalled bool               `json:"onnxRuntimeInstalled"`
	OnnxRuntimePath      string             `json:"onnxRuntimePath"`
	Providers            []string           `json:"providers"`
	Models               []LocalAiModelInfo `json:"models"`
}

func resolvePortableBaseDir() string {
	if exePath, err := os.Executable(); err == nil && exePath != "" {
		return filepath.Dir(exePath)
	}
	if cwd, err := os.Getwd(); err == nil && cwd != "" {
		return cwd
	}
	return "."
}

func onnxRuntimeFileName(goos string) string {
	switch goos {
	case "windows":
		return "onnxruntime.dll"
	case "darwin":
		return "libonnxruntime.dylib"
	default:
		return "libonnxruntime.so"
	}
}

func computeFileSha256(filePath string) (string, error) {
	f, err := os.Open(filePath)
	if err != nil {
		return "", err
	}
	defer f.Close()

	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil {
		return "", err
	}
	return hex.EncodeToString(h.Sum(nil)), nil
}

func detectLocalAiProvidersInBaseDir(baseDir string) (string, []string) {
	rtDir := filepath.Join(baseDir, "runtime")
	libPath := filepath.Join(rtDir, onnxRuntimeFileName(runtime.GOOS))
	if info, err := os.Stat(libPath); err == nil && !info.IsDir() {
		return libPath, []string{"cpu"}
	}
	return "", []string{}
}

func listLocalAiAssetsInBaseDir(baseDir string) (LocalAiAssetsInventory, error) {
	modelsDir := filepath.Join(baseDir, "models")
	runtimeDir := filepath.Join(baseDir, "runtime")
	onnxPath, providers := detectLocalAiProvidersInBaseDir(baseDir)

	inventory := LocalAiAssetsInventory{
		ModelsDir:            modelsDir,
		RuntimeDir:           runtimeDir,
		OnnxRuntimeInstalled: onnxPath != "",
		OnnxRuntimePath:      onnxPath,
		Providers:            providers,
		Models:               []LocalAiModelInfo{},
	}

	entries, err := os.ReadDir(modelsDir)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return inventory, nil
		}
		return inventory, err
	}

	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(strings.ToLower(entry.Name()), ".onnx") {
			continue
		}
		fullPath := filepath.Join(modelsDir, entry.Name())
		info, err := entry.Info()
		if err != nil {
			continue
		}
		checksum, err := computeFileSha256(fullPath)
		if err != nil {
			checksum = ""
		}
		inventory.Models = append(inventory.Models, LocalAiModelInfo{
			Name:      entry.Name(),
			Path:      fullPath,
			SizeBytes: info.Size(),
			Sha256:    checksum,
		})
	}

	sort.Slice(inventory.Models, func(i, j int) bool {
		return inventory.Models[i].Name < inventory.Models[j].Name
	})
	return inventory, nil
}

func importLocalAiModelIntoBaseDir(baseDir string, sourcePath string) (LocalAiModelInfo, error) {
	trimmed := strings.TrimSpace(sourcePath)
	if trimmed == "" || !strings.HasSuffix(strings.ToLower(trimmed), ".onnx") {
		return LocalAiModelInfo{}, errors.New("only .onnx model files are supported")
	}
	srcInfo, err := os.Stat(trimmed)
	if err != nil {
		return LocalAiModelInfo{}, err
	}
	if srcInfo.IsDir() || srcInfo.Size() == 0 {
		return LocalAiModelInfo{}, errors.New("invalid .onnx model file")
	}

	modelsDir := filepath.Join(baseDir, "models")
	if err := os.MkdirAll(modelsDir, 0o755); err != nil {
		return LocalAiModelInfo{}, err
	}

	safeName := filepath.Base(trimmed)
	destPath := filepath.Join(modelsDir, safeName)

	in, err := os.Open(trimmed)
	if err != nil {
		return LocalAiModelInfo{}, err
	}
	defer in.Close()

	out, err := os.Create(destPath)
	if err != nil {
		return LocalAiModelInfo{}, err
	}
	defer out.Close()

	h := sha256.New()
	if _, err := io.Copy(io.MultiWriter(out, h), in); err != nil {
		return LocalAiModelInfo{}, err
	}

	return LocalAiModelInfo{
		Name:      safeName,
		Path:      destPath,
		SizeBytes: srcInfo.Size(),
		Sha256:    hex.EncodeToString(h.Sum(nil)),
	}, nil
}

func deleteLocalAiModelFromBaseDir(baseDir string, fileName string) error {
	base := filepath.Base(strings.TrimSpace(fileName))
	if base == "" || base == "." || !strings.HasSuffix(strings.ToLower(base), ".onnx") {
		return errors.New("invalid model filename")
	}
	target := filepath.Join(baseDir, "models", base)
	err := os.Remove(target)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	return err
}

// ListLocalAiAssets inventories portable ./models/*.onnx files and ./runtime/ ONNX Runtime libs.
func (s *BridgeService) ListLocalAiAssets() (LocalAiAssetsInventory, error) {
	return listLocalAiAssetsInBaseDir(resolvePortableBaseDir())
}

// RegisterLocalAiModel imports a user-supplied .onnx file into portable ./models/ with SHA-256 verification.
func (s *BridgeService) RegisterLocalAiModel(sourcePath string) (LocalAiModelInfo, error) {
	return importLocalAiModelIntoBaseDir(resolvePortableBaseDir(), sourcePath)
}

// DeleteLocalAiModel deletes a cached/imported .onnx file from portable ./models/.
func (s *BridgeService) DeleteLocalAiModel(fileName string) error {
	return deleteLocalAiModelFromBaseDir(resolvePortableBaseDir(), fileName)
}
