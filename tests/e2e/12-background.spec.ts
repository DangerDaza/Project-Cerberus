import { expect, test } from "@playwright/test";
import type { ServicesView } from "../../src/shared/services.ts";
import { ensureConnected, json } from "./helpers.ts";

// What runs in the background, as Settings lists it. These tests reach
// Cerberus the older way, through a browser; the app window has its own tests
// in tests/app.

test("Settings lists every hidden part and how it is doing", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/services");
  const section = page.locator("section", { has: page.getByRole("heading", { name: "Running in the background" }) });

  // Started from a console, it says so, and names the way that is one window.
  await expect(section).toContainText("Cerberus was started the older way");
  await expect(section).toContainText("Cerberus.bat");

  const server = section.locator('[data-service="server"]');
  await expect(server).toContainText("The story server");
  await expect(server).toContainText("running");
  await expect(server).toContainText("http://localhost:42171");
  await expect(section.locator('[data-service="outside-door"]')).toHaveAttribute("data-state", "off");
  await expect(section.locator('[data-service="tunnel"]')).toHaveAttribute("data-state", "off");

  // What closing the window does is only asked where there is a window to close.
  await expect(section.getByRole("checkbox")).toHaveCount(0);
});

test("the list follows a part that starts by itself", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/services");
  const section = page.locator("section", { has: page.getByRole("heading", { name: "Running in the background" }) });
  await expect(section.locator('[data-service="tunnel"]')).toHaveAttribute("data-state", "off");

  // Switched on somewhere else than this part of the page: by the request, not by a click here.
  await json(await request.put("/api/remote/password", { data: { password: "five made up words here" } }));
  await json(await request.post("/api/remote/on", { data: {} }));
  try {
    await expect(section.locator('[data-service="outside-door"]')).toHaveAttribute("data-state", "on");
    await expect(section.locator('[data-service="tunnel"]')).toHaveAttribute("data-state", "on");
    await expect(section.locator('[data-service="tunnel"]')).toContainText("trycloudflare.com");
  } finally {
    await request.post("/api/remote/off", { data: {} });
  }

  const view = await json<ServicesView>(await request.get("/api/services"));
  expect(view.shell).toBe("console");
});
