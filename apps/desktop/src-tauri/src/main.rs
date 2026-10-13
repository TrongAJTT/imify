#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::env;
use std::fs;

fn setup_portable_environment() {
    #[cfg(target_os = "windows")]
    {
        // Determine the current executable's directory to set up a portable environment for WebView2
        if let Ok(current_exe) = env::current_exe() {
            if let Some(exe_dir) = current_exe.parent() {
                // Force all WebView2 User Data (cache, localStorage, IndexedDB) into the data/ folder right next to the exe
                let portable_data_dir = exe_dir.join("data");
                let webview_dir = portable_data_dir.join("webview");
                let _ = fs::create_dir_all(&webview_dir);

                env::set_var("WEBVIEW2_USER_DATA_FOLDER", webview_dir);
            }
        }
    }
}

fn main() {
    setup_portable_environment();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .run(tauri::generate_context!())
        .expect("error while running imify desktop application");
}
