import {expect, Locator, Page, test} from "@playwright/test";
import path from "node:path";

const cdnPrefix = "https://cdn.jsdelivr.net/gh/dominicwild/portfolio-v4@master/resources/";
const images = [
    "friend-cards-coop.png", "friend-cards-quiz.png", "sky-site.png", "blog.png",
    "portfolio-v4.png", "portfolio-site.png", "social2.gif", "dht.png", "heart.gif",
    "nlp.png", "auction_system.gif", "microbit.jpg", "krooza-small.gif", "snooker3.gif",
];

async function attachLocalRoutes(page: Page, options: { delayFontMs?: number; blockScripts?: boolean } = {}) {
    const {delayFontMs = 0, blockScripts = false} = options;
    await page.route("**/*", async route => {
        const url = route.request().url();
        if (url.startsWith(cdnPrefix)) {
            const filename = url.slice(cdnPrefix.length);
            expect(images).toContain(filename);
            await route.fulfill({
                path: path.join(process.cwd(), "resources", filename),
            });
        } else if (new URL(url).origin === "http://127.0.0.1:36202") {
            if (blockScripts && url.endsWith(".js")) {
                await route.abort();
                return;
            }
            if (delayFontMs > 0 && url.endsWith(".woff2")) {
                await new Promise((resolve) => setTimeout(resolve, delayFontMs));
            }
            await route.continue();
        } else {
            await route.abort();
        }
    });
}

test.beforeEach(async ({page}) => {
    await attachLocalRoutes(page);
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

    test("project descriptions are not clipped when JavaScript is disabled", async ({page}) => {
        await page.goto("/");
        const contents = page.locator('[data-slot="card-content"]');
        await expect(contents).toHaveCount(images.length);
        const clipped = await contents.evaluateAll((elements) =>
            elements
                .map((el, index) => ({index, scrollHeight: el.scrollHeight, clientHeight: el.clientHeight}))
                .filter(({scrollHeight, clientHeight}) => scrollHeight > clientHeight + 2)
        );
        expect(clipped).toEqual([]);
    });
});

test("project descriptions start collapsed before hydration when JavaScript is enabled", async ({browser}) => {
    const context = await browser.newContext({viewport: {width: 1440, height: 900}});
    try {
        const page = await context.newPage();
        await attachLocalRoutes(page, {blockScripts: true});
        await page.goto("/", {waitUntil: "load"});
        const heights = await page.locator('[data-slot="card-content"]').evaluateAll((elements) =>
            elements.map((el) => el.clientHeight)
        );
        expect(heights).toHaveLength(images.length);
        for (const height of heights) {
            expect(height).toBeLessThanOrEqual(200);
        }
    } finally {
        await context.close();
    }
});

test("expanded project descriptions are not clipped after resize, rotation, or delayed font load", async ({browser}) => {
    const assertNotClipped = async (card: Locator) => {
        const content = card.locator('[data-slot="card-content"]');
        await expect.poll(async () => content.evaluate((el) => el.scrollHeight - el.clientHeight), {
            timeout: 5000,
        }).toBeLessThanOrEqual(2);
    };

    // Delayed webfont load (hydration runs before Montserrat arrives)
    {
        const context = await browser.newContext({viewport: {width: 1440, height: 900}});
        try {
            const page = await context.newPage();
            await attachLocalRoutes(page, {delayFontMs: 800});
            await page.goto("/", {waitUntil: "domcontentloaded"});
            await expect(page.getByRole("button", {name: "Read More"}).first()).toBeVisible();
            await page.evaluate(() => document.fonts.ready);

            const blogCard = page.locator('[data-slot="card"]', {hasText: "Blog Site"});
            await blogCard.getByRole("button", {name: "Read More"}).click();
            await assertNotClipped(blogCard);
        } finally {
            await context.close();
        }
    }

    // Desktop resize narrower (both before and after expanding)
    {
        const context = await browser.newContext({viewport: {width: 1440, height: 900}});
        try {
            const page = await context.newPage();
            await attachLocalRoutes(page);
            await page.goto("/", {waitUntil: "networkidle"});

            const cards = page.locator('[data-slot="card"]');
            const expandedBeforeResize = cards.nth(0);
            await expandedBeforeResize.getByRole("button", {name: "Read More"}).click();
            await assertNotClipped(expandedBeforeResize);

            await page.setViewportSize({width: 1024, height: 900});
            await assertNotClipped(expandedBeforeResize);

            const expandedAfterResize = page.locator('[data-slot="card"]', {hasText: "Enterprise Social Network"});
            await expandedAfterResize.getByRole("button", {name: "Read More"}).click();
            await assertNotClipped(expandedAfterResize);
        } finally {
            await context.close();
        }
    }

    // Phone rotation landscape -> portrait
    {
        const context = await browser.newContext({viewport: {width: 667, height: 375}});
        try {
            const page = await context.newPage();
            await attachLocalRoutes(page);
            await page.goto("/", {waitUntil: "networkidle"});
            await page.setViewportSize({width: 375, height: 667});

            const firstCard = page.locator('[data-slot="card"]').first();
            await firstCard.getByRole("button", {name: "Read More"}).click();
            await assertNotClipped(firstCard);
        } finally {
            await context.close();
        }
    }
});

test("keyboard users can open a project image and return to the same card", async ({page}) => {
    await page.goto("/");
    const opener = page.getByRole("button", {name: "View Content"}).first();
    await page.getByRole("link", {name: "LinkedIn"}).focus();
    await page.keyboard.press("Tab");
    await expect(opener).toBeFocused();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button", {name: "Close image"})).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(opener).toBeFocused();
});

test("pressing Escape closes the enlarged image overlay", async ({page}) => {
    await page.goto("/");
    const firstCard = page.locator('[data-slot="card"]').first();
    const cardImage = firstCard.locator("img");
    const enlarged = page.locator('img[class*="max-h-[80vh]"]');

    await firstCard.getByText("View Content", {exact: true}).click();
    await expect(enlarged).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(enlarged).toHaveCount(0);
    await expect(cardImage).toBeVisible();

    await firstCard.getByText("View Content", {exact: true}).click();
    await expect(enlarged).toBeVisible();
    await enlarged.click();
    await page.keyboard.press("Escape");
    await expect(enlarged).toHaveCount(0);
    await expect(cardImage).toBeVisible();
});

test("hero banner updates its height and keeps title and links unclipped after rotation or resize", async ({browser}) => {
    // Portrait phone rotated to landscape
    {
        const context = await browser.newContext({viewport: {width: 390, height: 844}});
        try {
            const page = await context.newPage();
            await attachLocalRoutes(page);
            await page.goto("/", {waitUntil: "networkidle"});
            await page.setViewportSize({width: 844, height: 390});

            await expect.poll(async () => page.evaluate(() => {
                const hero = document.querySelector("h1")?.closest("div.relative");
                const canvas = hero?.querySelector("canvas");
                return {
                    heroHeight: hero ? Math.round(hero.getBoundingClientRect().height) : 0,
                    canvasHeight: canvas ? canvas.height : 0,
                };
            })).toEqual({heroHeight: 195, canvasHeight: 195});
        } finally {
            await context.close();
        }
    }

    // Desktop vertical resize
    {
        const context = await browser.newContext({viewport: {width: 1440, height: 900}});
        try {
            const page = await context.newPage();
            await attachLocalRoutes(page);
            await page.goto("/", {waitUntil: "networkidle"});
            await page.setViewportSize({width: 1440, height: 450});

            await expect.poll(async () => page.evaluate(() => {
                const hero = document.querySelector("h1")?.closest("div.relative");
                return hero ? Math.round(hero.getBoundingClientRect().height) : 0;
            })).toBe(225);
        } finally {
            await context.close();
        }
    }

    // Compact phone rotated from landscape to portrait
    {
        const context = await browser.newContext({viewport: {width: 568, height: 320}});
        try {
            const page = await context.newPage();
            await attachLocalRoutes(page);
            await page.goto("/", {waitUntil: "networkidle"});
            await page.setViewportSize({width: 320, height: 568});

            await expect.poll(async () => page.evaluate(() => {
                const h1 = document.querySelector("h1");
                const hero = h1?.closest("div.relative");
                const link = hero?.querySelector("a");
                if (!h1 || !hero || !link) return null;
                const heroRect = hero.getBoundingClientRect();
                const h1Rect = h1.getBoundingClientRect();
                const linkRect = link.getBoundingClientRect();
                const bottomHit = document.elementFromPoint(
                    linkRect.left + linkRect.width / 2,
                    linkRect.bottom - 5
                );
                return {
                    heroHeight: Math.round(heroRect.height),
                    h1WithinHero: h1Rect.top >= heroRect.top && h1Rect.top >= 0,
                    linkWithinHero: linkRect.bottom <= heroRect.bottom,
                    bottomClickable: bottomHit !== null && link.contains(bottomHit),
                };
            })).toEqual({
                heroHeight: 284,
                h1WithinHero: true,
                linkWithinHero: true,
                bottomClickable: true,
            });
        } finally {
            await context.close();
        }
    }
});

test("project card action buttons stay within card borders across tablet, small-laptop, and narrow-phone widths", async ({browser}) => {
    for (const viewport of [
        {width: 1024, height: 768},
        {width: 768, height: 1024},
        {width: 320, height: 640},
    ]) {
        const context = await browser.newContext({viewport});
        try {
            const page = await context.newPage();
            await attachLocalRoutes(page);
            await page.goto("/", {waitUntil: "networkidle"});

            const overflows = await page.locator('[data-slot="card"]').evaluateAll((cards) =>
                cards.flatMap((card) => {
                    const cardRect = card.getBoundingClientRect();
                    const title = card.querySelector("h1")?.textContent ?? "";
                    const actionLinks = Array.from(card.querySelectorAll('a[data-slot="button"]'));
                    return actionLinks
                        .map((link) => {
                            const rect = link.getBoundingClientRect();
                            return {
                                title,
                                label: link.textContent?.trim() ?? "",
                                overflowRightPx: Number((rect.right - cardRect.right).toFixed(2)),
                            };
                        })
                        .filter((entry) => entry.overflowRightPx > 0);
                })
            );

            expect(overflows, `Overflow at ${viewport.width}x${viewport.height}`).toEqual([]);
        } finally {
            await context.close();
        }
    }
});

test("/_next/image does not proxy arbitrary cdn.jsdelivr.net URLs", async ({request}) => {
    const urls = [
        "https://cdn.jsdelivr.net/gh/arbitrary-user/any-repo@main/image.png",
        "https://cdn.jsdelivr.net/npm/any-package@1.0.0/image.png",
    ];

    for (const targetUrl of urls) {
        const response = await request.get(`/_next/image?url=${encodeURIComponent(targetUrl)}`);
        const body = await response.text();
        expect(response.status(), `Unexpected response body: ${body}`).toBe(404);
    }

    const localResponse = await request.get(`/_next/image?url=${encodeURIComponent("/light-wool.png")}&w=384&q=75`);
    expect(localResponse.status()).toBe(404);
});

test.describe("dark colour scheme", () => {
    test.use({colorScheme: "dark"});

    test("Read More and Show Less buttons remain readable under prefers-color-scheme: dark", async ({page}) => {
        await page.goto("/");
        const readMoreButtons = page.getByRole("button", {name: "Read More"});
        await expect(readMoreButtons).toHaveCount(images.length);

        const measureContrast = async (buttonLocator: ReturnType<typeof page.getByRole>) => {
            return buttonLocator.evaluateAll((buttons) => {
                const toRgb = (cssColor: string) => {
                    const canvas = document.createElement("canvas");
                    canvas.width = 1;
                    canvas.height = 1;
                    const ctx = canvas.getContext("2d");
                    if (!ctx) throw new Error("2D canvas context unavailable");
                    ctx.fillStyle = cssColor;
                    ctx.fillRect(0, 0, 1, 1);
                    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
                    return {r, g, b};
                };
                const luminance = ({r, g, b}: { r: number; g: number; b: number }) => {
                    const [rs, gs, bs] = [r, g, b].map((v) => {
                        const s = v / 255;
                        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
                    });
                    return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
                };
                return buttons.map((button) => {
                    const style = getComputedStyle(button);
                    const bg = toRgb(style.backgroundColor);
                    const fg = toRgb(style.color);
                    const lighter = Math.max(luminance(bg), luminance(fg));
                    const darker = Math.min(luminance(bg), luminance(fg));
                    return {
                        bg: `rgb(${bg.r}, ${bg.g}, ${bg.b})`,
                        fg: `rgb(${fg.r}, ${fg.g}, ${fg.b})`,
                        contrastRatio: Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2)),
                    };
                });
            });
        };

        const readMoreContrasts = await measureContrast(readMoreButtons);
        for (const entry of readMoreContrasts) {
            expect(entry.contrastRatio).toBeGreaterThanOrEqual(4.5);
        }

        await readMoreButtons.first().click();
        const showLessButton = page.getByRole("button", {name: "Show Less"});
        await expect(showLessButton).toBeVisible();
        const showLessContrasts = await measureContrast(showLessButton);
        expect(showLessContrasts[0].contrastRatio).toBeGreaterThanOrEqual(4.5);
    });
});
