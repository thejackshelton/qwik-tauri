fn main() {
    tauri_build::build();

    // Compile Objective-C helper for macOS only
    // Check TARGET environment variable set by cargo, not host OS
    let target = std::env::var("TARGET").unwrap_or_default();
    if target.contains("apple-darwin") {
        compile_location_helper();
    }
}

fn compile_location_helper() {
    // Only import and use cc on macOS
    use cc::Build;

    Build::new()
        .file("src/location_helper.m")
        .flag("-fobjc-arc")
        .flag("-framework")
        .flag("CoreLocation")
        .flag("-framework")
        .flag("Foundation")
        .compile("location_helper");
}
