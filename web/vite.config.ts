import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
    plugins: [react()],
    server: {
        // Run the Go server separately; API calls are passed through to it.
        proxy: { "/api": "http://localhost:8988" },
    },
    test: { include: ["src/**/*.test.ts"] },
});
