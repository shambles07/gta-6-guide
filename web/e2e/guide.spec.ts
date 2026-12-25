import { expect, test, type Page } from "@playwright/test";

const headerWidth = async (page: Page, name: string) => {
    const box = await page.getByRole("columnheader", { name }).boundingBox();
    return box?.width ?? 0;
};

/** A one-pixel picture, used in place of downloaded photos and for screenshot uploads. */
const PIXEL = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "base64",
);

test.beforeEach(({ page }) =>
    page.route("**/api/photos/*", (route) => route.fulfill({ contentType: "image/png", body: PIXEL })),
);

test("best cars follow the chapter and unlocks", async ({ page }) => {
    await page.goto("/");
    const ready = page.getByRole("region", { name: "Steal and sell now" });
    await expect(ready).toContainText("Nobody buys stolen cars yet");

    await page.getByRole("button", { name: /^Chapter III:/ }).click();
    const keyCloner = page.getByRole("group", { name: "Key cloner" });
    await expect(keyCloner.getByRole("button", { name: "Not yet" })).toHaveAttribute("aria-pressed", "true");
    await keyCloner.getByRole("button", { name: "Unlocked" }).click();
    await expect(page.getByRole("listitem").filter({ hasText: "Key cloner: Unlocked" })).toBeVisible();

    await page.getByRole("button", { name: /^Chapter IV:/ }).click();
    await expect(keyCloner).toBeHidden();
    await expect(ready).toContainText("Tracker: likely standard");
    await ready.getByRole("button", { name: /^Show all/ }).click();
    await expect(ready).toContainText("Coquette '64");
    await expect(ready).not.toContainText("Zorrusso");

    await page
        .getByRole("group", { name: "Sell advanced-tracker cars" })
        .getByRole("button", { name: "Unlocked" })
        .click();
    await expect(ready).toContainText("Tsunami Zorrusso");
    await page.reload();
    await expect(ready).toContainText("Tsunami Zorrusso");
});

test("table sorts, combines column filters, and restores them from the URL", async ({ page }) => {
    await page.goto("/?view=table");
    const firstVehicle = page.getByRole("rowheader").first();
    await expect(firstVehicle).toHaveText("Bottcher 015A");
    await page.getByRole("button", { name: "Speed", exact: true }).click();
    await expect(firstVehicle).toHaveText("Andrew Node's Thrax");
    await expect(page.getByRole("columnheader", { name: "Speed" })).toHaveAttribute("aria-sort", "descending");

    const panel = page.locator(".popover:popover-open");
    await page.getByRole("button", { name: "Filter Drive type" }).click();
    await panel.getByRole("checkbox", { name: /^RWD/ }).check();
    await panel.getByRole("button", { name: /^Show \d+ vehicles/ }).click();
    await expect(panel).toHaveCount(0);
    await page.getByRole("button", { name: "Filter Sell value" }).click();
    await panel.getByLabel("Sell value minimum").fill("17000");
    await expect(page.getByRole("status")).toContainText("6 of");
    await page.reload();
    await expect(page.getByRole("status")).toContainText("6 of");
    await expect(firstVehicle).toHaveText("Progen Emerus");

    await page.getByRole("button", { name: "Clear all" }).click();
    await page.getByRole("button", { name: "Filter Acceleration" }).click();
    await panel.getByRole("button", { name: "8+" }).click();
    await expect(page.getByRole("button", { name: /Acceleration: 8 or more/ })).toBeVisible();
    await expect(page.getByRole("status")).toContainText("36 of");
});

test("hovering over a photo enlarges it", async ({ page }) => {
    await page.goto("/?view=table&q=bison");
    const zoomed = page.locator(".zoomed-photo");
    await expect(zoomed).toHaveCount(0);
    await page.locator(".zoom-photo").first().hover();
    await expect(zoomed).toBeVisible();
    await page.getByRole("heading", { level: 1 }).hover();
    await expect(zoomed).toHaveCount(0);
});

test("modifications by vehicle type lead to the matching vehicles", async ({ page }) => {
    await page.goto("/?view=mods");
    await page.getByRole("button", { name: /^SUVs/ }).click();
    await page.getByRole("button", { name: /^Winch/ }).click();
    await expect(page.getByRole("button", { name: "Remove filter: Class: SUVs" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Remove filter: Winch: Yes" })).toBeVisible();
    await expect(page.getByRole("rowheader").first()).toBeVisible();
});

test("columns resize by dragging and fit on double-click", async ({ page }) => {
    await page.goto("/?view=table");
    const divider = page.getByRole("separator", { name: "Resize Vehicle" });
    const original = await headerWidth(page, "Vehicle");
    const box = await divider.boundingBox();
    if (!box) {
        throw new Error("The column divider is not visible.");
    }
    await page.mouse.move(box.x + 4, box.y + 10);
    await page.mouse.down();
    await page.mouse.move(box.x - 116, box.y + 10, { steps: 5 });
    await page.mouse.up();
    expect(await headerWidth(page, "Vehicle")).toBeCloseTo(original - 120, -1);

    await divider.dblclick();
    const clipped = await page.locator("tbody th").evaluateAll(
        (cells) => cells.filter((cell) => cell.scrollWidth > cell.clientWidth).length,
    );
    expect(clipped).toBe(0);
    const fitted = await headerWidth(page, "Vehicle");
    await page.reload();
    expect(await headerWidth(page, "Vehicle")).toBeCloseTo(fitted, 0);
});

test("a field note updates modifications, stats, and filters", async ({ page }) => {
    await page.goto("/?view=notes");
    await page.getByLabel("Vehicle", { exact: true }).fill("Bravado Bison");
    await page.getByRole("group", { name: "Winch" }).getByText("Yes", { exact: true }).click();
    await page.getByLabel("Winch price").fill("1595");
    await page.getByText("Bodywork", { exact: true }).click();
    await page.getByRole("group", { name: "Spoiler" }).getByText("No", { exact: true }).click();
    await page.getByText("Fully upgraded stats").click();
    await page.getByLabel("Speed (0–10)").last().fill("6.4");
    await page.getByLabel("Screenshot").setInputFiles({
        name: "shop.png",
        mimeType: "image/png",
        buffer: PIXEL,
    });
    await page.getByRole("button", { name: "Save note" }).click();
    await expect(page.getByText("Saved your note about Bravado Bison.")).toBeVisible();
    await expect(page.getByRole("link", { name: "View screenshot" })).toBeVisible();

    await page.goto("/?view=table&is.mod%3Awinch=yes&stats=upgraded");
    const bison = page.getByRole("button", { name: "Bravado Bison", exact: true });
    const row = page.getByRole("row").filter({ has: bison });
    await expect(row).toContainText("6.4");
    await bison.click();
    const details = page.getByRole("dialog");
    await expect(details).toContainText("Winch Yes, $1,595");
    await expect(details).toContainText("Spoiler No");
    await expect(details).toContainText(/\d+ of 53 types checked/);
});

test("details show conflicting sources and map links", async ({ page }) => {
    await page.goto("/?view=table&q=cheetah");
    await page.getByRole("button", { name: "Grotti Cheetah '95" }).click();
    await expect(page.getByRole("dialog")).toContainText("Sources disagree");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();

    await page.getByLabel("Search vehicles").fill("tsunami");
    await page.getByRole("button", { name: "Tsunami Zorrusso" }).click();
    await expect(page.getByRole("link", { name: "GTABase marker" })).toHaveAttribute("href", /standout-vehicle-068/);
});

test("details summarise parts, prices, and spawn areas", async ({ page }) => {
    await page.goto("/?view=table&q=akane");
    await page.getByRole("button", { name: "Declasse Akane", exact: true }).click();
    const details = page.getByRole("dialog");
    await expect(details).toContainText("Spoiler Yes, $230 to $245 (2 options)");
    await expect(details).toContainText("Winch No");
    await expect(details).toContainText("Hamlet");
    await expect(details).toContainText("Game files, decoded by LeonidaPedia");
});

test("pages fit a phone screen", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const view of ["best", "table", "mods", "notes"]) {
        await page.goto(`/?view=${view}`);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await page.waitForLoadState("networkidle");
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        expect(overflow, view).toBeLessThanOrEqual(0);
    }
});
