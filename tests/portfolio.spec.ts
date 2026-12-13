import {expect, test} from "@playwright/test";
import path from "node:path";

const cdnPrefix = "https://cdn.jsdelivr.net/gh/dominicwild/portfolio-v4@master/resources/";
const images = [
    "friend-cards-coop.png", "friend-cards-quiz.png", "sky-site.png", "blog.png",
    "portfolio-v4.png", "portfolio-site.png", "social2.gif", "dht.png", "heart.gif",
    "nlp.png", "auction_system.gif", "microbit.jpg", "krooza-small.gif", "snooker3.gif",
];

test.beforeEach(async ({page}) => {
    await page.route("**/*", async route => {
        const url = route.request().url();
        if (url.startsWith(cdnPrefix)) {
            const filename = url.slice(cdnPrefix.length);
            expect(images).toContain(filename);
            await route.fulfill({
                path: path.join(process.cwd(), "resources", filename),
            });
        } else if (new URL(url).origin === "http://127.0.0.1:36202") {
            await route.continue();
        } else {
            await route.abort();
        }
    });
});

test("cards keep original media, full-quality enlargement and expandable descriptions", async ({page}) => {
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto("/");
    await expect(page.getByRole("heading", {name: "Dominic Wild", exact: true})).toBeVisible();
    const cards = page.locator('[data-slot="card"]');
    await expect(cards).toHaveCount(images.length);
    for (const [index, filename] of images.entries()) {
        const card = cards.nth(index);
        await card.scrollIntoViewIfNeeded();
        const image = card.locator("img");
        await image.scrollIntoViewIfNeeded();
        await expect(image).toHaveAttribute("src", cdnPrefix + filename);
        await expect(image).toHaveJSProperty("complete", true);
        const dimensions = await image.evaluate((img: HTMLImageElement) => ({width: img.naturalWidth, height: img.naturalHeight}));
        expect(dimensions.width).toBeGreaterThan(0);
        await card.getByText("View Content", {exact: true}).click();
        const enlarged = page.locator('img[class*="max-h-[80vh]"]');
        await expect(enlarged).toBeVisible();
        await expect(enlarged).toHaveAttribute("src", cdnPrefix + filename);
        await expect(enlarged).toHaveJSProperty("naturalWidth", dimensions.width);
        await expect(enlarged).toHaveJSProperty("naturalHeight", dimensions.height);
        await page.mouse.click(10, 10);
        await expect(enlarged).toHaveCount(0);
        await expect(image).toBeVisible();
        const expand = card.getByRole("button", {name: "Read More"});
        if (await expand.count() > 0) {
            await expand.click();
            const collapse = card.getByRole("button", {name: "Show Less"});
            await expect(collapse).toBeVisible();
            await collapse.click();
            await expect(expand).toBeVisible();
        }
    }
    await expect(page.locator("video")).toHaveCount(0);
    expect(errors).toEqual([]);
});

test("distant animations do not download before scrolling", async ({page}) => {
    const requested: string[] = [];
    page.on("request", request => requested.push(request.url()));
    await page.goto("/");
    await expect(page.getByRole("button", {name: "Read More"}).first()).toBeVisible();
    expect(requested).not.toContain(cdnPrefix + "heart.gif");
    expect(requested).not.toContain(cdnPrefix + "krooza-small.gif");
    await page.locator('[data-slot="card"]').nth(images.indexOf("heart.gif")).scrollIntoViewIfNeeded();
    const heart = page.locator(`img[src="${cdnPrefix}heart.gif"]`);
    await expect(heart).toHaveJSProperty("complete", true);
    expect(requested).toContain(cdnPrefix + "heart.gif");
});

test.describe("without JavaScript", () => {
    test.use({javaScriptEnabled: false});

    test("every original image remains available", async ({page}) => {
        await page.goto("/");
        const cards = page.locator('[data-slot="card"]');
        await expect(cards).toHaveCount(images.length);
        for (const [index, filename] of images.entries()) {
            const image = cards.nth(index).locator("img");
            await image.scrollIntoViewIfNeeded();
            await expect(image).toHaveAttribute("src", cdnPrefix + filename);
            await expect(image).toHaveJSProperty("complete", true);
            expect(await image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
        }
    });
});
