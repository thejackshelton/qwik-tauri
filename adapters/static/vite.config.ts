import { staticAdapter } from "@builder.io/qwik-city/adapters/static/vite";
import { extendConfig } from "@builder.io/qwik-city/vite";
import baseConfig from "../../vite.config";

// Ensure origin is always set
// Use http://localhost for build (static adapter requires http/https protocol)
// At runtime in Tauri, the origin will be tauri://localhost
const ORIGIN = process.env.ORIGIN || "http://localhost";

export default extendConfig(baseConfig, () => {
  return {
    build: {
      ssr: true,
      rollupOptions: {
        input: ["@qwik-city-plan"],
      },
    },
    plugins: [
      staticAdapter({
        origin: ORIGIN,
      }),
    ],
  };
});
