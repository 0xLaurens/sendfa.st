import {defineConfig} from 'astro/config';
import tailwind from "@tailwindcss/vite";
import cloudflare from "@astrojs/cloudflare";
import sitemap from "@astrojs/sitemap";
import {guides} from "./src/guides.mjs";

import svelte from "@astrojs/svelte";
import react from "@astrojs/react";

// https://astro.build/config
export default defineConfig({
    site: "https://sendfa.st",
    output: "server",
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
