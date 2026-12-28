# Sendfa.st

[Sendfa.st](https://sendfa.st) shares files directly between browsers over WebRTC. Choose files, share a link or QR code, and keep the sending tab open until the download finishes.

![Sendfa.st landing page showing how to choose files, share a link, and download on another device](docs/landing.png)

## Repository

- [`frontend/`](frontend/) — Astro website, file transfer app, and tests.
- [`worker/`](worker/) — Cloudflare Worker that connects peers over WebSockets.
- [`docs/`](docs/) — Architecture and [operations](docs/operations.md).

## Local development

Install Bun 1.4.3+ and Node.js 22.23.4+. From the repository root, start the signaling Worker:

```sh
cd frontend
bun install --frozen-lockfile
cp -n .env.example .env
bun run wrangler dev --local --config ../worker/wrangler.toml --port 8787
```

If you already have a `frontend/.env`, check that `PUBLIC_WS_PROTOCOL=ws` and `PUBLIC_WS_HOST=localhost:8787`.

In a second terminal, start the frontend from the repository root:

```sh
cd frontend
bun run dev
```

Open [localhost:4321](http://localhost:4321). To try a transfer, open the sharing link in another browser tab.

## Checks

Run `bun run lint`, `bun run test:frontend`, `bun run test:worker`, and `bun run build` from `frontend/`.

## License

[GNU GPL v3.0](LICENSE)
