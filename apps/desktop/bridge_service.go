package main

import (
	"encoding/base64"
	"errors"
	"mime"
	"net/http"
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
	app          *application.App
	nativeServer *NativeServer
}

// setApp attaches the Wails application instance to the service.
func (s *BridgeService) setApp(app *application.App) {
	s.app = app
}

// setNativeServer attaches the binary IPC server used for adaptive native encoding and AI.
func (s *BridgeService) setNativeServer(server *NativeServer) {
	s.nativeServer = server
}

// GetNativeCapabilities reports available Go native codecs, AI providers, and authenticated HTTP IPC info.
func (s *BridgeService) GetNativeCapabilities() NativeCapabilities {
	if s.nativeServer == nil {
		return NativeCapabilities{Available: false}
	}
	return s.nativeServer.Capabilities()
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

// SelectDirectory prompts the user with a native OS folder picker and authorizes it for direct batch output writes.
// Returns an empty string without error when the user cancels the dialog.
func (s *BridgeService) SelectDirectory() (string, error) {
	if s.app == nil {
		return "", errors.New("desktop application is not initialized")
	}

	dialog := s.app.Dialog.OpenFile().
		CanChooseDirectories(true).
		CanChooseFiles(false).
		CanCreateDirectories(true)

	selectedDir, err := dialog.PromptForSingleSelection()
	if err != nil {
		return "", err
	}
	if selectedDir == "" {
		return "", nil
	}

	cleaned := filepath.Clean(selectedDir)
	if s.nativeServer != nil {
		s.nativeServer.AllowOutputDirectory(cleaned)
	}
	return cleaned, nil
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

const maxDroppedFileBytes int64 = 256 << 20 // 256 MiB per dropped file

// DroppedFilePayload represents a local file read on behalf of the desktop drag-and-drop bridge.
type DroppedFilePayload struct {
	Name       string `json:"name"`
	MimeType   string `json:"mimeType"`
	DataBase64 string `json:"dataBase64"`
}

var droppedMimeOverrides = map[string]string{
	".png":  "image/png",
	".jpg":  "image/jpeg",
	".jpeg": "image/jpeg",
	".webp": "image/webp",
	".avif": "image/avif",
	".jxl":  "image/jxl",
	".gif":  "image/gif",
	".bmp":  "image/bmp",
	".ico":  "image/x-icon",
	".tif":  "image/tiff",
	".tiff": "image/tiff",
	".svg":  "image/svg+xml",
	".heic": "image/heic",
	".heif": "image/heif",
	".psd":  "image/vnd.adobe.photoshop",
	".pdf":  "application/pdf",
	".json": "application/json",
}

func detectDroppedMimeType(filePath string, data []byte) string {
	ext := strings.ToLower(filepath.Ext(filePath))
	if mimeType, ok := droppedMimeOverrides[ext]; ok {
		return mimeType
	}
	if ext != "" {
		if mimeType := mime.TypeByExtension(ext); mimeType != "" {
			return mimeType
		}
	}
	if len(data) > 0 {
		return http.DetectContentType(data)
	}
	return "application/octet-stream"
}

func readDroppedFilePayload(filePath string) (DroppedFilePayload, bool, error) {
	trimmed := strings.TrimSpace(filePath)
	if trimmed == "" {
		return DroppedFilePayload{}, false, nil
	}
	info, err := os.Stat(trimmed)
	if err != nil {
		return DroppedFilePayload{}, false, err
	}
	if info.IsDir() {
		return DroppedFilePayload{}, false, nil
	}
	if info.Size() > maxDroppedFileBytes {
		return DroppedFilePayload{}, false, errors.New("dropped file exceeds maximum supported size (256 MiB)")
	}
	data, err := os.ReadFile(trimmed)
	if err != nil {
		return DroppedFilePayload{}, false, err
	}
	return DroppedFilePayload{
		Name:       filepath.Base(trimmed),
		MimeType:   detectDroppedMimeType(trimmed, data),
		DataBase64: base64.StdEncoding.EncodeToString(data),
	}, true, nil
}

// ReadFilesBase64 reads OS-dropped files from disk and returns base64-encoded payloads for the React UI.
func (s *BridgeService) ReadFilesBase64(paths []string) ([]DroppedFilePayload, error) {
	results := make([]DroppedFilePayload, 0, len(paths))
	for _, p := range paths {
		payload, ok, err := readDroppedFilePayload(p)
		if err != nil {
			return nil, err
		}
		if ok {
			results = append(results, payload)
		}
	}
	return results, nil
}
