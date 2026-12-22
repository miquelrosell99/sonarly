### v2.0.0-rc1 — Removed

- `packages/server` (TypeScript/Fastify backend), `packages/shared`, `docker/Dockerfile.server`, `docker/Dockerfile.dev`, and the old compose examples. CI builds/tests the web client; the Go suite covers the server.
- The `server/testparity` request-parity harness (it compared against the retired TypeScript server and was removed with it).
