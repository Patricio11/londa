# Londa as it runs on the box (infra/prod/README.md): one image, four commands (the screens, the
# worker, the migrations, the backup). Built on the box from `git archive` of the commit being
# deployed, so what runs is always a commit, never a tree.
FROM node:24-bookworm-slim

# pg_dump and pg_restore of the database's own version (17), for the backup and the restore drill.
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl \
  && install -d /usr/share/postgresql-common/pgdg \
  && curl -fsSL -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc https://www.postgresql.org/media/keys/ACCC4CF8.asc \
  && echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt bookworm-pgdg main" > /etc/apt/sources.list.d/pgdg.list \
  && apt-get update && apt-get install -y --no-install-recommends postgresql-client-17 \
  && rm -rf /var/lib/apt/lists/*

ENV NEXT_TELEMETRY_DISABLED=1 PLAYWRIGHT_BROWSERS_PATH=/ms-playwright TZ=Africa/Johannesburg
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund && npm cache clean --force
# The browser that prints the PDFs (lib/export/pdf.ts), with the system libraries it needs.
RUN npx playwright-core install --with-deps --only-shell chromium && rm -rf /var/lib/apt/lists/*

COPY . .
# Building reads no database and bakes in no secret: these are stand-ins for the build alone.
RUN DATABASE_APP_URL=postgres://londa_app:build@127.0.0.1:5432/londa BETTER_AUTH_SECRET=only-for-the-build-0000000000000000 \
    BETTER_AUTH_URL=http://localhost:3000 npm run build

# Where uploads wait and exit exports are written (a volume), and where backups go (a folder of the box).
RUN mkdir -p /app/data /app/backups && chown -R node:node /app/data /app/backups /app/.next
ENV NODE_ENV=production
USER node
CMD ["node_modules/.bin/next", "start", "-p", "3000", "-H", "0.0.0.0"]
