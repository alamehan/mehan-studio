import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 60_000,
  fullyParallel: false,
  // One worker, locally as in CI: several gates time cold boots and renders, and two workers
  // rendering at once steal each other's CPU and GPU.
  workers: 1,
  retries: 0,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:4321",
    trace: "retain-on-failure",
    launchOptions: {
      // CI runners have no GPU: WebGL runs on SwiftShader, which recent Chrome only enables on request.
      args: process.env.CI
        ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
        : process.platform === "win32"
          ? ["--use-angle=d3d11"]
          : [],
    },
  },
  projects: [
    {
      name: "desktop-chromium",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1366, height: 900 },
      },
    },
    {
      name: "mobile-chromium",
      use: {
        ...devices["Pixel 7"],
        viewport: { width: 375, height: 812 },
      },
    },
  ],
});
