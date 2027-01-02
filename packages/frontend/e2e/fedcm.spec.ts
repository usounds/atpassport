import { expect, test } from "@playwright/test";

test.describe("FedCM handle input assist", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "FedCM is tested in Chromium");

  test("skips FedCM checks without a web cookie", async ({ page }) => {
    const requests: string[] = [];
    page.on("request", req => {
      if (/\/api\/fedcm\/(status|migrate)$/.test(req.url())) requests.push(req.url());
    });
    await page.goto("/ja/handles");
    await page.waitForLoadState("networkidle");
    expect(requests).toEqual([]);
  });

  test("syncs FedCM login status without showing a badge on the handle list", async ({ page }) => {
    await page.context().addCookies([{
      name: "atpassport_session_v2", value: "mock", url: "http://localhost:3111", httpOnly: true,
    }]);
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "login", {
        configurable: true,
        value: { setStatus: (status: string) => { document.body.dataset.loginStatus = status; } },
      });
    });
    let migrated = false;
    await page.route("**/api/fedcm/migrate", async (route) => {
      migrated = true;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ready: true }),
      });
    });
    await page.route("**/api/fedcm/status", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ready: migrated }),
      });
    });

    await page.goto("/ja/handles");

    await expect(page.locator("body")).toHaveAttribute("data-login-status", "logged-in");
    await expect(page.getByText(/FedCM/)).toHaveCount(0);
  });

  test("fills the handle selected by the browser without authenticating the RP", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, "IdentityCredential", { value: class IdentityCredential {} });
      Object.defineProperty(navigator, "credentials", {
        configurable: true,
        value: {
          get: async () => ({
            token: JSON.stringify({
              v: 1,
              did: "did:plc:fedcm-test",
              username: "selected.bsky.social",
            }),
          }),
        },
      });
    });

    await page.goto("/en/example");
    await page.getByRole("button", { name: "Choose with atpassport" }).click();
    await expect(page.getByLabel("Handle", { exact: true })).toHaveValue("selected.bsky.social");
    await expect(page).toHaveURL(/\/en\/example$/);
  });

  test("keeps the form and page intact when the user dismisses the chooser", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, "IdentityCredential", { value: class IdentityCredential {} });
      Object.defineProperty(navigator, "credentials", {
        configurable: true,
        value: {
          get: async () => {
            throw new DOMException("Dismissed", "AbortError");
          },
        },
      });
    });

    await page.goto("/en/example");
    const input = page.getByLabel("Handle", { exact: true });
    await input.fill("unchanged.example");
    await page.getByRole("button", { name: "Choose with atpassport" }).click();
    await expect(input).toHaveValue("unchanged.example");
    await expect(page).toHaveURL(/\/en\/example$/);
  });

  test("uses the existing redirect flow after a browser network failure", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, "IdentityCredential", { value: class IdentityCredential {} });
      Object.defineProperty(navigator, "credentials", {
        configurable: true,
        value: {
          get: async () => {
            throw new DOMException("Network failed", "NetworkError");
          },
        },
      });
    });

    await page.goto("/en/example");
    await page.getByRole("button", { name: "Choose with atpassport" }).click();
    await expect(page).toHaveURL(/\/en\/authentication\?callback=/);
  });
});
