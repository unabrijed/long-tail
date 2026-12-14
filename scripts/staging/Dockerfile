# Build from an export of the tracked tree. Configure Railway to use this
# Dockerfile and omit the production railway.toml in the staging export.
FROM node:24-bookworm-slim
WORKDIR /opt/bonsai
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates postgresql-15 \
    && rm -rf /var/lib/apt/lists/* && chown node:node /opt/bonsai
USER node
COPY --chown=node:node package.json yarn.lock ./
COPY --chown=node:node apps/api/package.json ./apps/api/
COPY --chown=node:node apps/web/package.json ./apps/web/
COPY --chown=node:node packages/core/package.json ./packages/core/
COPY --chown=node:node packages/mcp/package.json ./packages/mcp/
RUN yarn install --frozen-lockfile --non-interactive --network-timeout 120000
COPY --chown=node:node apps ./apps
COPY --chown=node:node packages ./packages
COPY --chown=node:node scripts ./scripts
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_API_URL=/api BONSAI_REVIEW_BUILD=1 PG_BINDIR=/usr/lib/postgresql/15/bin
RUN yarn build
CMD ["node","scripts/preview-workspaces.mjs","--staging"]
