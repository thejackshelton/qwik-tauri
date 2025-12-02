import { component$, useStore, $ } from "@builder.io/qwik";
import {
    checkPermissions,
    requestPermissions,
    getCurrentPosition
} from "@tauri-apps/plugin-geolocation";
import { invoke } from "@tauri-apps/api/core";
import "./location.css";

export const Location = component$(() => {
    const state = useStore({
        latitude: null as number | null,
        longitude: null as number | null,
        status: 'No location data yet.',
        isError: false,
        errorDetails: ''
    });

    const fetchLocation = $(async () => {
        state.status = 'Fetching location...';
        state.isError = false;

        const handlePositionSuccess = (position: GeolocationPosition | { coords: { latitude: number, longitude: number } }) => {
            const { latitude, longitude } = position.coords;
            state.latitude = latitude;
            state.longitude = longitude;
            state.status = 'Location found!';
            state.isError = false;
        };

        const handlePositionError = async (error: any, source: string) => {
            const errorMessage = error.message || String(error);
            console.warn(`❌ ${source} geolocation failed:`, {
                message: error.message || String(error),
                code: error.code,
                name: error.name,
                fullError: error
            });
            state.errorDetails = errorMessage;
            state.status = `Error from ${source}. Check details below. ${state.errorDetails}`;
            state.isError = true;
            state.latitude = null;
            state.longitude = null;
        };

        // Check platform
        const platform = navigator.platform || 'unknown';
        const isMac = platform.includes('Mac');

        // Try to detect Tauri - in v2, window.__TAURI__ might not exist
        // We'll try calling invoke and catch if it fails
        const isTauri = typeof window !== 'undefined' && (
            (window as any).__TAURI__ !== undefined ||
            (window as any).__TAURI_INTERNALS__ !== undefined
        );

        console.log('🔍 Location Debug Info:', {
            isTauri,
            platform,
            isMac,
            hasNavigatorGeolocation: !!navigator.geolocation,
            userAgent: navigator.userAgent,
            hasInvoke: typeof invoke !== 'undefined'
        });

        // For macOS, ALWAYS try native Core Location command first (if in Tauri)
        // Then fallback (faile gracefully) to navigator.geolocation
        // For iOS/Android, use Tauri plugin
        // For browsers, use navigator.geolocation
        if (isMac) {
            try {
                console.log('📍 Trying native Core Location command (macOS)...');
                const nativeLocation = await invoke('get_location_macos');
                console.log('✅ Native location success:', nativeLocation);
                // Native command returns { latitude, longitude }
                handlePositionSuccess({ coords: nativeLocation } as any);
                return;
            } catch (nativeError: any) {
                const errorMsg = nativeError?.message || nativeError?.toString() || String(nativeError);
                console.error('❌ Native Core Location failed:', errorMsg);
                console.error('Full error:', nativeError);

                // If it's a permission error, show it and don't fallback
                if (errorMsg.toLowerCase().includes('permission') ||
                    errorMsg.toLowerCase().includes('denied') ||
                    errorMsg.toLowerCase().includes('authorization')) {
                    state.status = `Native Core Location Error: ${errorMsg}\n\nPlease check System Settings → Privacy & Security → Location Services and enable location access for "tauri-project".`;
                    state.isError = true;
                    state.errorDetails = errorMsg;
                    return;
                }

                // If invoke itself failed (not in Tauri), that's OK, fall through
                if (errorMsg.includes('invoke') || errorMsg.includes('not available')) {
                    console.warn('⚠️ Not in Tauri environment, falling back to navigator.geolocation');
                } else {
                    console.warn('⚠️ Native Core Location failed, falling back to navigator.geolocation');
                }
            }
            // Fallback to navigator.geolocation on macOS
            console.log('📍 Using navigator.geolocation (macOS fallback)');
            if (navigator.geolocation) {
                // Check permission state first if Permissions API is available
                if ('permissions' in navigator) {
                    try {
                        const permissionStatus = await navigator.permissions.query({ name: 'geolocation' });
                        console.log('🔐 Permission status:', permissionStatus.state);

                        if (permissionStatus.state === 'denied') {
                            state.status = 'Location permission was denied. Please enable it in System Settings → Privacy & Security → Location Services.';
                            state.isError = true;
                            return;
                        }

                        // Listen for permission changes
                        permissionStatus.onchange = () => {
                            console.log('🔐 Permission changed to:', permissionStatus.state);
                        };
                    } catch (permError) {
                        console.warn('⚠️ Could not check permission status:', permError);
                    }
                }

                console.log('✅ navigator.geolocation available, requesting position...');
                navigator.geolocation.getCurrentPosition(
                    (position) => {
                        console.log('✅ Location success:', position);
                        handlePositionSuccess(position);
                    },
                    (error) => {
                        console.error('❌ navigator.geolocation error:', {
                            code: error.code,
                            message: error.message,
                            PERMISSION_DENIED: error.PERMISSION_DENIED,
                            POSITION_UNAVAILABLE: error.POSITION_UNAVAILABLE,
                            TIMEOUT: error.TIMEOUT
                        });

                        if (error.code === error.PERMISSION_DENIED) {
                            // macOS WebView limitation: permission prompt may not appear
                            // User needs to manually grant permission in System Settings
                            state.status = 'Location permission denied. On macOS, you may need to manually grant permission:\n\n1. Open System Settings → Privacy & Security → Location Services\n2. Find "tauri-project" in the list\n3. Toggle it ON\n4. Restart the app and try again\n\nIf the app doesn\'t appear in the list, this is a known macOS WebView limitation.';
                            state.errorDetails = 'macOS WebView may not show permission prompts. Please grant permission manually in System Settings.';
                        }
                        handlePositionError(error, 'Browser');
                    },
                    { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 }
                );
            } else {
                console.error('❌ navigator.geolocation not available');
                await handlePositionError(new Error("Geolocation API not available"), 'Browser');
            }
            return;
        }

        // iOS/Android - use Tauri plugin (only if not macOS and in Tauri)
        if (!isMac && isTauri) {
            try {
                let permissions = await checkPermissions()
                console.log('Permissions:', permissions);
                if (
                    permissions.location === 'prompt'
                    || permissions.location === 'prompt-with-rationale'
                ) {
                    permissions = await requestPermissions(['location'])
                }

                if (permissions.location === 'granted') {
                    const tauriPosition = await getCurrentPosition({
                        enableHighAccuracy: true,
                        timeout: 5000,
                        maximumAge: 0
                    });
                    handlePositionSuccess(tauriPosition);
                } else {
                    // Permission denied, fallback to navigator.geolocation
                    console.log("navigator.geolocation", navigator.geolocation);

                    if (navigator.geolocation) {
                        navigator.geolocation.getCurrentPosition(
                            handlePositionSuccess,
                            (error) => handlePositionError(error, 'Browser'),
                            { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 }
                        );
                    } else {
                        await handlePositionError(new Error(`Permission denied ${JSON.stringify(permissions)}`), 'Tauri Plugin');
                    }
                }
            } catch (tauriError) {
                console.error("Tauri failed:", tauriError);
                if (navigator.geolocation) {
                    navigator.geolocation.getCurrentPosition(
                        handlePositionSuccess,
                        (error) => handlePositionError(error, 'Browser'),
                        { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 }
                    );
                }
                else {
                    await handlePositionError(tauriError, 'Tauri Plugin');
                }
            }
        }
    });

    return (
        <div class="location-container">
            <div class="location-header">
                <h1>Find Your Location</h1>
                <p>Get your current latitude and longitude</p>
            </div>

            <div class="location-card">
                <div class="location-card-content">
                    <p class={`location-status ${state.isError ? 'error' : ''}`}>
                        {state.status}
                    </p>

                    {state.latitude !== null && state.longitude !== null && !state.isError && (
                        <>
                            <p class="location-data location-latitude">
                                Latitude: {state.latitude.toFixed(6)}
                            </p>
                            <p class="location-data location-longitude">
                                Longitude: {state.longitude.toFixed(6)}
                            </p>
                        </>
                    )}
                </div>
            </div>

            <div class="button-container">
                <button
                    onClick$={fetchLocation}
                    class="btn btn-primary"
                >
                    Get Location
                </button>

                <button
                    onClick$={() => {
                        state.latitude = null;
                        state.longitude = null;
                        state.status = 'No location data yet.';
                        state.isError = false;
                    }}
                    class="btn btn-secondary"
                >
                    Clear
                </button>
            </div>
        </div>
    );
});
