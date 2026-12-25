import type {APIRoute} from "astro";

export const prerender = false;

export const GET: APIRoute = ({url}) => new Response(
    url.hostname === "app.sendfa.st"
        ? "User-agent: *\nDisallow: /\n"
        : "User-agent: *\nAllow: /\nDisallow: /r/\n\nSitemap: https://sendfa.st/sitemap-index.xml\n",
    {headers: {"Content-Type": "text/plain; charset=utf-8"}}
);
