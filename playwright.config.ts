import {defineConfig} from "@playwright/test";

export default defineConfig({
    testDir: "./tests",
    workers: 2,
    timeout: 60_000,
    use: {
        baseURL: "http://127.0.0.1:36202",
    },
    projects: [
        {name: "desktop", use: {viewport: {width: 1440, height: 900}}},
        {name: "desktop-2x", use: {viewport: {width: 1440, height: 900}, deviceScaleFactor: 2}},
        {name: "phone", use: {viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true}},
    ],
    webServer: {
        command: "npm run start -- --hostname 127.0.0.1 --port 36202",
        url: "http://127.0.0.1:36202",
    },
});
