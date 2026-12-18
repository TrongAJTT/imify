package main

import (
	"embed"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"runtime"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

//go:embed all:dist
var assets embed.FS

func portableWindowsWebviewPathFor(goos string, exePath string) string {
	if goos != "windows" || exePath == "" {
		return ""
	}
	return filepath.Join(filepath.Dir(exePath), "data", "webview")
}

// resolvePortableWindowsWebviewPath keeps WebView2 profile data (localStorage,
// IndexedDB, cache) inside ./data/webview adjacent to Imify.exe on Windows.
func resolvePortableWindowsWebviewPath() string {
	exePath, err := os.Executable()
	if err != nil {
		return ""
	}
	webviewDir := portableWindowsWebviewPathFor(runtime.GOOS, exePath)
	if webviewDir == "" {
		return ""
	}
	if err := os.MkdirAll(webviewDir, 0o755); err != nil {
		return ""
	}
	return webviewDir
}

// withCrossOriginIsolation attaches COOP/COEP headers so WebViews expose SharedArrayBuffer
// for multi-threaded WASM codecs (AVIF/JXL MT) and multi-threaded ONNX Runtime inference.
func withCrossOriginIsolation(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cross-Origin-Opener-Policy", "same-origin")
		w.Header().Set("Cross-Origin-Embedder-Policy", "credentialless")
		next.ServeHTTP(w, r)
	})
}

func main() {
	bridge := &BridgeService{}
	nativeServer := NewNativeServer()
	if backend := loadNativeCodecBackend(); backend != nil {
		nativeServer.SetCodecBackend(backend)
	}
	if _, providers := detectLocalAiProvidersInBaseDir(resolvePortableBaseDir()); len(providers) > 0 {
		nativeServer.SetAIProviders(providers)
	}
	bridge.setNativeServer(nativeServer)

	app := application.New(application.Options{
		Name:        "Imify",
		Description: "Imify — Privacy-First Image Toolkit",
		Services: []application.Service{
			application.NewService(bridge),
		},
		Assets: application.AssetOptions{
			Handler:    application.AssetFileServerFS(assets),
			Middleware: application.ChainMiddleware(withCrossOriginIsolation, nativeServer.Middleware),
		},
		Windows: application.WindowsOptions{
			WebviewUserDataPath: resolvePortableWindowsWebviewPath(),
		},
		Linux: application.LinuxOptions{
			ApplicationID: "com.imify.desktop",
			ProgramName:   "Imify",
		},
	})

	bridge.setApp(app)

	win := app.Window.NewWithOptions(application.WebviewWindowOptions{
		Title:            "Imify — Powerful Image Toolkit",
		Width:            1280,
		Height:           820,
		MinWidth:         960,
		MinHeight:        640,
		URL:              "/",
		BackgroundColour: application.NewRGB(255, 255, 255),
		EnableFileDrop:   true,
	})

	win.OnWindowEvent(events.Common.WindowFilesDropped, func(event *application.WindowEvent) {
		ctx := event.Context()
		files := ctx.DroppedFiles()
		if len(files) == 0 {
			return
		}
		x, y := 0, 0
		if details := ctx.DropTargetDetails(); details != nil {
			x = details.X
			y = details.Y
		}
		app.Event.Emit("imify:files-dropped", map[string]any{
			"files": files,
			"x":     x,
			"y":     y,
		})
	})

	if err := app.Run(); err != nil {
		log.Fatal(err)
	}
}
