import {defineMiddleware} from "astro:middleware";
import {guides} from "./guides.mjs";

export const onRequest = defineMiddleware(async ({url, redirect}, next) => {
    if (url.hostname === "sendfa.st" && /^\/send\/?$/.test(url.pathname)) {
        const app = new URL(url);
        app.hostname = "app.sendfa.st";
        app.pathname = "/";
        return redirect(app.href, 308);
    }
    if (url.hostname === "sendfa.st" && url.pathname.startsWith("/r/")) {
        return redirect(`https://app.sendfa.st${url.pathname}${url.search}`, 308);
    }
    if (url.hostname !== "app.sendfa.st") return next();

    const marketingPage = /^\/(donate|tos|privacy-policy)\/?$/.test(url.pathname)
        || guides.some(({slug}) => url.pathname === `/${slug}` || url.pathname === `/${slug}/`);
    const response = marketingPage
        ? redirect(`https://sendfa.st${url.pathname}${url.search}`, 308)
        : url.pathname === "/" ? await next(new URL(`/send${url.search}`, url)) : await next();
    response.headers.set("X-Robots-Tag", "noindex");
    return response;
});
