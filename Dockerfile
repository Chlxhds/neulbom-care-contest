FROM node:24-bookworm-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates openssl \
    && rm -rf /var/lib/apt/lists/* \
    && npm install --global pnpm@11.25.0 \
    && install -d -o node -g node /app

WORKDIR /app
USER node
COPY --chown=node:node package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY --chown=node:node . .
ENV APP_MODE=public-test NEXT_TELEMETRY_DISABLED=1
RUN pnpm db:generate && pnpm exec next build --webpack
ENV NODE_ENV=production

CMD ["pnpm", "cloud:web"]
