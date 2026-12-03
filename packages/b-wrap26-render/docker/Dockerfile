# SPDX-License-Identifier: GPL-3.0-or-later
# The renderer: headless Chromium draws the cards, ffmpeg makes the video.
# Build with scripts/build-image.sh, which prepares the context.
FROM node:22-bookworm-slim AS node

FROM ubuntu:24.04
ARG http_proxy
ARG https_proxy
ENV DEBIAN_FRONTEND=noninteractive PLAYWRIGHT_BROWSERS_PATH=/ms-playwright HOME=/tmp
COPY --from=node /usr/local /usr/local
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg ca-certificates fonts-noto-core fonts-noto-cjk fonts-noto-color-emoji \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json ./
RUN npm install --no-audit --no-fund \
 && npx playwright-core install --with-deps chromium \
 && rm -rf /var/lib/apt/lists/*
COPY cli.mjs ./
USER 1000
ENTRYPOINT ["node", "/app/cli.mjs"]
