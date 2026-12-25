import { defineConfig } from "@playwright/test";

const port = 18988;

export default defineConfig({
    testDir: "e2e",
    fullyParallel: false,
    workers: 1,
    forbidOnly: Boolean(process.env.CI),
    use: { baseURL: `http://localhost:${port}`, trace: "retain-on-failure" },
    webServer: {
        command: `go run ./cmd/gta-6-guide serve -address :${port} -data-dir "$(mktemp -d)"`,
        cwd: "..",
        url: `http://localhost:${port}/healthz`,
        timeout: 120_000,
    },
});
