#[cfg(target_os = "macos")]
mod location_macos;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            Ok(())
        })
        .plugin(tauri_plugin_geolocation::init());

    // Conditionally add macOS-specific handler
    let builder = {
        #[cfg(target_os = "macos")]
        {
            builder.invoke_handler(tauri::generate_handler![get_location_macos])
        }
        #[cfg(not(target_os = "macos"))]
        {
            builder
        }
    };

    builder
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(target_os = "macos")]
#[tauri::command]
async fn get_location_macos() -> Result<serde_json::Value, String> {
    location_macos::get_location_native().await
}
