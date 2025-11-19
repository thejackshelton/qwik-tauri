import { component$, useStore, $ } from "@builder.io/qwik";
import {
    checkPermissions,
    requestPermissions,
    getCurrentPosition
} from "@tauri-apps/plugin-geolocation";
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
            console.warn(`${source} geolocation failed`, error.message || String(error));
            state.errorDetails = errorMessage;
            state.status = `Error from ${source}. Check details below. ${state.errorDetails}`;
            state.isError = true;
            state.latitude = null;
            state.longitude = null;
        };

        try {
            let permissions = await checkPermissions()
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
            }
        } catch (tauriError) {
            console.error("Tauri failed:", tauriError);
            console.error("Error details", {
                message: tauriError instanceof Error ? tauriError.message : String(tauriError),
                name: tauriError instanceof Error ? tauriError.name : 'Unknown',
                stack: tauriError instanceof Error ? tauriError.stack : undefined,
            })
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
