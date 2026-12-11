package main

import (
	"embed"
	"log"
	"os"
	"path/filepath"
	"runtime"

	"github.com/wailsapp/wails/v3/pkg/application"
)

//go:embed all:dist
var assets embed.FS

// resolvePortableWindowsWebviewPath keeps WebView2 profile data (localStorage,
// IndexedDB, cache) inside ./data/webview adjacent to Imify.exe on Windows.
func resolvePortableWindowsWebviewPath() string {
	if runtime.GOOS != "windows" {
		return ""
	}
	exePath, err := os.Executable()
	if err != nil {
		return ""
	}
	webviewDir := filepath.Join(filepath.Dir(exePath), "data", "webview")
	if err := os.MkdirAll(webviewDir, 0o755); err != nil {
		return ""
	}
	return webviewDir
}

func main() {
	bridge := &BridgeService{}

	app := application.New(application.Options{
		Name:        "Imify",
		Description: "Imify — Privacy-First Image Toolkit",
		Services: []application.Service{
			application.NewService(bridge),
		},
		Assets: application.AssetOptions{
			Handler: application.AssetFileServerFS(assets),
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

	app.Window.NewWithOptions(application.WebviewWindowOptions{
		Title:            "Imify — Powerful Image Toolkit",
		Width:            1280,
		Height:           820,
		MinWidth:         960,
		MinHeight:        640,
		URL:              "/",
		BackgroundColour: application.NewRGB(255, 255, 255),
	})

	if err := app.Run(); err != nil {
		log.Fatal(err)
	}
}
