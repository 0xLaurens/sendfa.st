import type {APIRoute} from "astro";

export const prerender = false;

export const GET: APIRoute = ({url}) => {
    let rules = "User-agent: *\nAllow: /\nDisallow: /r/\n\nSitemap: https://sendfa.st/sitemap-index.xml\n";
    if (url.hostname === "app.sendfa.st") rules = "User-agent: *\nDisallow: /\n";
    return new Response(rules, {headers: {"Content-Type": "text/plain; charset=utf-8"}});
};
