import { defineConfig, devices } from "@playwright/test";
import {
  e2eBaseUrl,
  publishableKey,
  secretKey,
  supabaseUrl,
} from "./e2e/environment";

const app = new URL(e2eBaseUrl);

// QA-01: fixtures and signed-in tests use a disposable EOS-SOFT Supabase stack.
export default defineConfig({
  testDir: "e2e",
  workers: 1,
  fullyParallel: false,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: e2eBaseUrl,
    locale: "vi-VN",
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        channel: process.env.PLAYWRIGHT_CHANNEL,
      },
    },
  ],
  webServer: {
    command:
      "pnpm start --hostname " + app.hostname + " --port " + (app.port || "80"),
    url: e2eBaseUrl + "/login",
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      DASHBOARD_URL: e2eBaseUrl,
      SUPABASE_URL: supabaseUrl,
      NEXT_PUBLIC_SUPABASE_URL: supabaseUrl,
      SUPABASE_PUBLISHABLE_KEY: publishableKey,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publishableKey,
      SUPABASE_SECRET_KEY: secretKey,
    },
  },
});
