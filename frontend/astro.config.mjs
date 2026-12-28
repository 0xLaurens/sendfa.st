import {defineConfig} from 'astro/config';
import tailwind from "@tailwindcss/vite";
import cloudflare from "@astrojs/cloudflare";
import sitemap from "@astrojs/sitemap";
import {guides} from "./src/guides.mjs";

import svelte from "@astrojs/svelte";
import react from "@astrojs/react";

// Astro embeds the signaling URL in browser code before Wrangler deploys it.
const isPreview = process.env.WORKERS_CI_BRANCH && process.env.WORKERS_CI_BRANCH !== "main";
let session;
if (isPreview) {
    // Previews don't need a KV namespace.
    session = {driver: {entrypoint: "unstorage/drivers/memory"}};
    process.env.PUBLIC_WS_PROTOCOL = "wss";
    process.env.PUBLIC_WS_HOST = "api-staging.sendfa.st";
}

// https://astro.build/config
export default defineConfig({
    site: "https://sendfa.st",
    output: "server",
    session,
    integrations: [sitemap({
        filter: url => !/^\/send\/?$/.test(new URL(url).pathname),
        customPages: guides.map(({slug}) => `https://sendfa.st/${slug}/`),
    }), svelte(), react()],
    adapter: cloudflare({
        imageService: "cloudflare"
    }),
    vite: {
        plugins: [tailwind()]
    },
    security: {
        checkOrigin: true
    }
});
