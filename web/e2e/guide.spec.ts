import { expect, test, type Page } from "@playwright/test";

const headerWidth = async (page: Page, name: string) => {
    const box = await page.getByRole("columnheader", { name }).boundingBox();
    return box?.width ?? 0;
};

test("best cars follow the chapter and unlocks", async ({ page }) => {
    await page.goto("/");
    const ready = page.getByRole("region", { name: "Steal and sell now" });
    await expect(ready).toContainText("Nothing with a known price");

    await page.getByRole("combobox", { name: /^Chapter/ }).selectOption("4");
    await expect(page.getByRole("checkbox", { name: "Have the key cloner" })).toBeChecked();
    await expect(ready.getByRole("button").first()).toContainText("Tracker: likely standard");
    await expect(ready).toContainText("Coquette '64");
    await expect(ready).not.toContainText("Zorrusso");

    await page.getByRole("checkbox", { name: "Sell advanced-tracker cars" }).check();
    await expect(ready).toContainText("Tsunami Zorrusso");
    await page.reload();
    await expect(ready).toContainText("Tsunami Zorrusso");
});

test("table sorts, combines filters, and restores them from the URL", async ({ page }) => {
    await page.goto("/?view=table");
    const firstVehicle = page.getByRole("rowheader").first();
    await expect(firstVehicle).toHaveText("Bottcher 015A");
    await page.getByRole("button", { name: "Speed", exact: true }).click();
    await expect(firstVehicle).toHaveText("Andrew Node's Thrax");
    await expect(page.getByRole("columnheader", { name: "Speed" })).toHaveAttribute("aria-sort", "descending");

    await page.getByLabel("Add a filter").selectOption("drivetrain");
    await page.getByRole("group", { name: "Drive type" }).locator("summary").click();
    await page.getByRole("checkbox", { name: /^RWD/ }).check();
    await page.getByLabel("Add a filter").selectOption("sellValue");
    await page.getByLabel("Sell value minimum").fill("17000");
    await expect(page.getByRole("status")).toContainText("6 of");
    await page.reload();
    await expect(page.getByRole("status")).toContainText("6 of");
    await expect(firstVehicle).toHaveText("Progen Emerus");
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
    await page.getByRole("group", { name: "Spoiler" }).getByText("No", { exact: true }).click();
    await page.getByText("Fully upgraded stats").click();
    await page.getByLabel("Speed (0–10)").last().fill("6.4");
    await page.getByLabel("Screenshot").setInputFiles({
        name: "shop.png",
        mimeType: "image/png",
        buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"),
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
    await expect(details).toContainText(/\d+ of 39 types checked/);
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
    await expect(details).toContainText("Spoiler Yes, from $230 (2 options)");
    await expect(details).toContainText("Winch No");
    await expect(details).toContainText("Game files, decoded by LeonidaPedia");
});

test("pages fit a phone screen", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const view of ["best", "table", "notes"]) {
        await page.goto(`/?view=${view}`);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await page.waitForLoadState("networkidle");
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        expect(overflow, view).toBeLessThanOrEqual(0);
    }
});
