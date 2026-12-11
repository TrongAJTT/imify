package main

import (
	"encoding/base64"
	"errors"
	"os"
	"path/filepath"
	"strings"

	"github.com/wailsapp/wails/v3/pkg/application"
)

type fileFilterSpec struct {
	name    string
	pattern string
}

var extensionFilterMap = map[string]fileFilterSpec{
	"png":  {name: "PNG Image", pattern: "*.png"},
	"jpg":  {name: "JPEG Image", pattern: "*.jpg;*.jpeg"},
	"jpeg": {name: "JPEG Image", pattern: "*.jpg;*.jpeg"},
	"webp": {name: "WebP Image", pattern: "*.webp"},
	"avif": {name: "AVIF Image", pattern: "*.avif"},
	"jxl":  {name: "JPEG XL Image", pattern: "*.jxl"},
	"ico":  {name: "ICO Icon", pattern: "*.ico"},
	"bmp":  {name: "BMP Image", pattern: "*.bmp"},
	"tiff": {name: "TIFF Image", pattern: "*.tiff;*.tif"},
	"tif":  {name: "TIFF Image", pattern: "*.tiff;*.tif"},
	"pdf":  {name: "PDF Document", pattern: "*.pdf"},
	"zip":  {name: "ZIP Archive", pattern: "*.zip"},
	"psd":  {name: "PSD Document", pattern: "*.psd"},
	"svg":  {name: "SVG Image", pattern: "*.svg"},
	"json": {name: "JSON File", pattern: "*.json"},
	"ics":  {name: "Calendar File", pattern: "*.ics"},
	"log":  {name: "Log File", pattern: "*.log"},
}

// BridgeService exposes minimal native OS capabilities (save dialogs, external URL opener)
// to the Imify React frontend via Wails v3 bindings.
type BridgeService struct {
	app *application.App
}

// setApp attaches the Wails application instance to the service.
func (s *BridgeService) setApp(app *application.App) {
	s.app = app
}

func filterForFilename(filename string) (fileFilterSpec, bool) {
	ext := strings.TrimPrefix(strings.ToLower(filepath.Ext(filename)), ".")
	filter, ok := extensionFilterMap[ext]
	return filter, ok
}

func decodeBase64Payload(dataBase64 string) ([]byte, error) {
	return base64.StdEncoding.DecodeString(dataBase64)
}

func validateExternalURL(rawURL string) (string, error) {
	trimmed := strings.TrimSpace(rawURL)
	if trimmed == "" {
		return "", errors.New("empty url")
	}
	lower := strings.ToLower(trimmed)
	if !strings.HasPrefix(lower, "http://") &&
		!strings.HasPrefix(lower, "https://") &&
		!strings.HasPrefix(lower, "mailto:") &&
		!strings.HasPrefix(lower, "tel:") {
		return "", errors.New("unsupported url scheme")
	}
	return trimmed, nil
}

// SaveFileBase64 prompts the user with a native Save As dialog and writes the decoded payload to disk.
// Returns an empty string without error when the user cancels the dialog.
func (s *BridgeService) SaveFileBase64(defaultName string, dataBase64 string) (string, error) {
	if s.app == nil {
		return "", errors.New("desktop application is not initialized")
	}

	raw, err := decodeBase64Payload(dataBase64)
	if err != nil {
		return "", err
	}

	dialog := s.app.Dialog.SaveFile().
		SetFilename(defaultName).
		CanCreateDirectories(true)

	if filter, ok := filterForFilename(defaultName); ok {
		dialog.AddFilter(filter.name, filter.pattern)
	}
	dialog.AddFilter("All Files", "*.*")

	selectedPath, err := dialog.PromptForSingleSelection()
	if err != nil {
		return "", err
	}
	if selectedPath == "" {
		return "", nil
	}

	if err := os.WriteFile(selectedPath, raw, 0o644); err != nil {
		return "", err
	}
	return selectedPath, nil
}

// OpenExternalURL opens an external link in the user's default OS browser/handler.
func (s *BridgeService) OpenExternalURL(rawURL string) error {
	if s.app == nil {
		return errors.New("desktop application is not initialized")
	}
	validated, err := validateExternalURL(rawURL)
	if err != nil {
		return err
	}
	return s.app.Browser.OpenURL(validated)
}
