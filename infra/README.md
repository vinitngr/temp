# Run KFlow with Docker

Run commands from the repository root. Pick one stack; the full production and
backend only stacks both use ports 80 and 443.

## Development

```bash
docker compose -f infra/docker-compose.yml up -d --build
docker compose -f infra/docker-compose.yml ps
docker compose -f infra/docker-compose.yml logs api  # first-run Owner link
```

Open `http://localhost:3000`. The API is at `http://localhost:8000`. If those
ports are in use, prefix the command with `KFLOW_DASHBOARD_PORT=13000 KFLOW_API_PORT=18000`.

## Production: API and dashboard on the VM

1. Point DNS A/AAAA records for `kflowf.orcn.dev` and `kflowb.orcn.dev` to the
   VM. Open inbound TCP 80 and 443. Caddy obtains and renews certificates.
2. Create `infra/.env` and fill in a real ACME email and random secret:

   ```bash
   cp infra/production.env.example infra/.env
   python3 -c 'import secrets; print(secrets.token_urlsafe(48))'
   # Paste that value after KFLOW_EMAIL_LINK_SECRET= in infra/.env
   ```

3. Start and inspect:

   ```bash
   docker compose --env-file infra/.env -f infra/docker-compose.prod.yml up -d --build
   docker compose --env-file infra/.env -f infra/docker-compose.prod.yml ps
   docker compose --env-file infra/.env -f infra/docker-compose.prod.yml logs api caddy
   ```

4. Open `https://kflowf.orcn.dev`, using the Owner link in the API log on first
   boot. The API is at `https://kflowb.orcn.dev` (health: `/health`, docs:
   `/api/docs`). HTTP on both domains also forwards to the services. Sign-in
   cookies require HTTPS in production.

## Production: API on the VM, dashboard on Vercel

Do steps 1 and 2 above for `kflowb.orcn.dev`, then run:

```bash
docker compose --env-file infra/.env -f infra/docker-compose.backend.yml up -d
docker compose --env-file infra/.env -f infra/docker-compose.backend.yml ps
docker compose --env-file infra/.env -f infra/docker-compose.backend.yml logs api caddy
```

Deploy `apps/dashboard` on Vercel with `KFLOW_API_URL` set to
`https://kflowb.orcn.dev` as a server-side environment variable. Point
`kflowf.orcn.dev` to that Vercel deployment. Keep
`KFLOW_PUBLIC_URL=https://kflowf.orcn.dev` for the API (the backend Compose file
sets it). The first-run Owner link then opens the Vercel dashboard.

## Data and updates

- SQLite, course banners, and branding live in `data/kflow.db` on the host.
  Caddy certificates live in `certs/`. Both survive `docker compose down`.
  Set absolute `KFLOW_DATA_DIR` and `KFLOW_CERTS_DIR` paths in `infra/.env` to
  move them outside the checkout. The API may change ownership of files in its
  data directory so its unprivileged user can write them.
- Add optional Kipps/email keys in `infra/.env`; see [`.env.example`](../.env.example).
  The API image is `vinitngr/kflow_api:latest` on Docker Hub. The full stack
  builds the dashboard locally; the backend only stack pulls just the API.
- Update a production stack with the same `up -d --build` command (or `up -d`
  for backend only). Back up the SQLite database with SQLite's backup API
  before upgrades. A host directory with an existing `kflow.db` is reused.
- For local development, `docker compose -f infra/docker-compose.yml down`
  stops the stack and retains `data/`. Use the matching Compose file to stop a
  production stack.
