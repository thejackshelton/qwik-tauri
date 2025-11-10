// src/components/Location.tsx (assuming Qwik structure)

import { component$, useStore, $ } from "@builder.io/qwik";
import { getCurrentPosition } from "@tauri-apps/plugin-geolocation";

export const Location = component$(() => {
    const state = useStore({
        location: 'No location data yet.'
    });

	const fetchLocation = $(async () => {
        state.location = 'Fetching location...';
        const handlePositionSuccess = (position: GeolocationPosition | { coords: { latitude: number, longitude: number } }) => {
            const { latitude, longitude } = position.coords;
            state.location = `Latitude: ${latitude}, Longitude: ${longitude}`;
            console.log(`Location found: Latitude: ${latitude}, Longitude: ${longitude}`);
        };

        const handlePositionError = async (error: any, source: string) => {
            console.warn(`${source} geolocation failed`, error.message || String(error));
            state.location = `Error from ${source}: ${error.message || String(error)}. Trying Tauri fallback...`;
            
            // --- Fallback to Tauri Plugin ---
            try {
                const tauriPosition = await getCurrentPosition({
                    enableHighAccuracy: true,
                    timeout: 10000,
                    maximumAge: 0
                });
                handlePositionSuccess(tauriPosition); // Use the success handler for Tauri result
            } catch (tauriError) {
                console.error("Tauri fallback also failed:", tauriError);
                state.location = `Both methods failed. Error: ${tauriError instanceof Error ? tauriError.message : String(tauriError)}`;
            }
        };

        // --- Main Logic: Try Browser API First ---
        if (typeof navigator !== 'undefined' && navigator.geolocation) {
            navigator.geolocation.getCurrentPosition(
                handlePositionSuccess,
                (error) => handlePositionError(error, 'Browser'),
                {
                    enableHighAccuracy: true,
                    timeout: 5000, // Shorter timeout for browser attempt
                    maximumAge: 0
                }
            );
        } else {
            // If the browser API is explicitly unavailable (rare in modern browsers)
            // Call the error handler which triggers the Tauri fallback
            await handlePositionError(new Error("Browser Geolocation API not available"), 'Browser Check');
        }
    });

    return (
        <div>
            <button onClick$={fetchLocation}> Get Location</button> 
            <button onClick$={() => state.location = 'No location data yet.'}> Clear Location</button>
            
            {/* Display the location state */}
            <p>{state.location}</p>
        </div>
    );
});
