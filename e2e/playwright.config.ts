import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  fullyParallel: true,
  outputDir: "node_modules/.playwright",
  testDir: "test",
  projects: [
    { name: "chromium", use: devices["Desktop Chrome"] },
    { name: "firefox", use: devices["Desktop Firefox"] },
    { name: "webkit", use: devices["Desktop Safari"] },
  ],
  use: { ignoreHTTPSErrors: true, locale: "en-GB", trace: "retain-on-failure" },
});
