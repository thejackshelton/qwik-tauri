// macOS Core Location implementation using Rust + Objective-C runtime

#[cfg(target_os = "macos")]
use objc::runtime::{Class, Object};
use objc::{msg_send, sel, sel_impl};
use serde_json::json;
use std::time::Duration;

#[cfg(target_os = "macos")]
pub async fn get_location_native() -> Result<serde_json::Value, String> {
    // Check if we're in dev mode (debug build)
    let is_dev_mode = cfg!(debug_assertions);

    unsafe {
        // Get CLLocationManager class
        let location_manager_class =
            Class::get("CLLocationManager").ok_or("CLLocationManager class not found")?;

        // Create location manager instance
        let manager: *mut Object = msg_send![location_manager_class, alloc];
        let manager: *mut Object = msg_send![manager, init];

        // Check current authorization status (class method)
        let auth_status: i32 = msg_send![location_manager_class, authorizationStatus];
        log::info!(
            "🔐 Authorization status: {} (0=NotDetermined, 2=Denied, 3=WhenInUse, 4=Always)",
            auth_status
        );

        // In dev mode, macOS often can't properly handle permissions
        // because the app isn't bundled as a .app
        if is_dev_mode && auth_status == 0 {
            log::warn!("⚠️ Running in dev mode - macOS may not show permission prompts properly.");
            log::warn!("⚠️ For location features, use: pnpm tauri build --debug && open src-tauri/target/debug/bundle/macos/*.app");
        }

        // kCLAuthorizationStatusNotDetermined = 0
        // kCLAuthorizationStatusDenied = 2
        // kCLAuthorizationStatusAuthorizedWhenInUse = 3
        // kCLAuthorizationStatusAuthorizedAlways = 4

        // Handle authorization status
        // Note: In dev mode, authorizationStatus might return 0 even if permission is granted
        // because macOS may not recognize the dev build as the same app in Location Services
        let mut final_auth_status = auth_status;

        if auth_status == 0 {
            log::info!(
                "📍 Authorization status is NotDetermined (0) - app not in Location Services"
            );
            log::info!("📍 Requesting location authorization (this should show a prompt)...");

            // Request permission - this should trigger the macOS permission prompt
            let _: () = msg_send![manager, requestWhenInUseAuthorization];

            // Wait longer for user to see and respond to permission prompt
            // macOS prompt can take a moment to appear
            log::info!("⏳ Waiting for permission prompt (5 seconds)...");
            std::thread::sleep(Duration::from_secs(5));

            // Re-check authorization status after requesting
            final_auth_status = msg_send![location_manager_class, authorizationStatus];
            log::info!("📍 Auth status after request: {} (0=NotDetermined, 2=Denied, 3=WhenInUse, 4=Always)", final_auth_status);

            // If still 0, user may not have responded yet, or prompt didn't appear
            if final_auth_status == 0 {
                log::warn!("⚠️ Status still NotDetermined after 5 seconds.");
                if is_dev_mode {
                    log::error!("❌ Dev mode limitation: macOS cannot properly handle location permissions in 'tauri dev' mode.");
                    log::error!(
                        "❌ The app must be built as a .app bundle for permissions to work."
                    );
                    log::error!(
                        "❌ Solution: Run 'pnpm tauri build --debug' and use the built .app"
                    );
                    return Err("Location permissions don't work in 'tauri dev' mode. Please build the app with 'pnpm tauri build --debug' and run the .app from src-tauri/target/debug/bundle/macos/".to_string());
                } else {
                    log::warn!(
                        "⚠️ If you didn't see a permission prompt, the app may need to be rebuilt."
                    );
                    log::warn!(
                        "⚠️ Proceeding anyway - location may fail if permission not granted."
                    );
                }
            } else if final_auth_status == 3 || final_auth_status == 4 {
                log::info!("✅ Permission granted! App should now appear in Location Services.");
            }
        } else if auth_status == 2 {
            log::warn!(
                "⚠️ Permission denied according to status, but attempting anyway (app may be in Location Services)"
            );
        } else {
            log::info!(
                "✅ Authorization status indicates permission granted: {}",
                final_auth_status
            );
        }

        // Only fail if explicitly denied (status 2) after request
        // If status is 0, we'll try anyway since permission might be granted but not recognized
        if final_auth_status == 2 {
            return Err("Location permission was denied. Please grant permission in System Settings → Privacy & Security → Location Services.".to_string());
        }

        // Check if location services are enabled system-wide
        let location_services_enabled: bool =
            msg_send![location_manager_class, locationServicesEnabled];
        log::info!(
            "📍 Location services enabled system-wide: {}",
            location_services_enabled
        );

        if !location_services_enabled {
            return Err("Location Services are disabled system-wide. Please enable them in System Settings → Privacy & Security → Location Services.".to_string());
        }

        // Set desired accuracy (kCLLocationAccuracyBest = -1.0)
        let kCLLocationAccuracyBest: f64 = -1.0;
        let _: () = msg_send![manager, setDesiredAccuracy:kCLLocationAccuracyBest];
        log::info!("📍 Set desired accuracy to best");

        // Declare C helper functions once
        extern "C" {
            fn get_location_latitude(location_ptr: *mut std::ffi::c_void) -> f64;
            fn get_location_longitude(location_ptr: *mut std::ffi::c_void) -> f64;
        }

        // Start updating location
        log::info!("📍 Starting location updates...");
        let _: () = msg_send![manager, startUpdatingLocation];

        // Poll for location with timeout (simplified - in production use delegate)
        // Core Location may take time to acquire GPS fix, especially first time
        let mut location: *mut Object = std::ptr::null_mut();
        let max_attempts = 10;
        let wait_per_attempt = Duration::from_millis(500);

        for attempt in 1..=max_attempts {
            std::thread::sleep(wait_per_attempt);
            location = msg_send![manager, location];
            log::info!(
                "📍 Attempt {}: Location object pointer: {:?}",
                attempt,
                location
            );

            if !location.is_null() {
                // Check if coordinates are valid (not 0,0)
                let location_void_ptr = location as *mut std::ffi::c_void;
                let test_lat = unsafe { get_location_latitude(location_void_ptr) };
                let test_lon = unsafe { get_location_longitude(location_void_ptr) };

                if test_lat != 0.0 || test_lon != 0.0 {
                    log::info!(
                        "✅ Got valid location on attempt {}: lat={}, lon={}",
                        attempt,
                        test_lat,
                        test_lon
                    );
                    break;
                } else {
                    log::info!("⚠️ Location object exists but coordinates are (0,0), continuing to wait...");
                }
            }
        }

        if location.is_null() {
            let _: () = msg_send![manager, stopUpdatingLocation];
            return Err(format!("Failed to get location after {} attempts. Make sure Location Services is enabled, the app has permission in System Settings → Privacy & Security → Location Services, and you're in a location where GPS/WiFi location is available.", max_attempts));
        }

        log::info!("📍 Got location object, extracting coordinates...");

        // Convert Object pointer to void* for C function
        let location_void_ptr = location as *mut std::ffi::c_void;

        // Call C helper functions to safely extract coordinates
        let latitude = unsafe { get_location_latitude(location_void_ptr) };
        let longitude = unsafe { get_location_longitude(location_void_ptr) };

        log::info!(
            "📍 Extracted coordinates: lat={}, lon={}",
            latitude,
            longitude
        );

        // Validate coordinates
        if latitude == 0.0 && longitude == 0.0 {
            let _: () = msg_send![manager, stopUpdatingLocation];
            return Err(
                "Got invalid coordinates (0,0). Location may not be available yet.".to_string(),
            );
        }

        // Stop updating
        let _: () = msg_send![manager, stopUpdatingLocation];

        // Return the location data
        Ok(json!({
            "latitude": latitude,
            "longitude": longitude
        }))
    }
}

#[cfg(not(target_os = "macos"))]
pub async fn get_location_native() -> Result<serde_json::Value, String> {
    Err("This function is only available on macOS".to_string())
}
