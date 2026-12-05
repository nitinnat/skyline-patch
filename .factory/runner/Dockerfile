# One factory job: a fresh clone of the game, its backend and frontend dependencies, PostgreSQL 16 for tests and a throwaway
# app, browsers for playing it, and Claude Code. No Docker inside. Built by `bin/factory build` from a staged context.
FROM node:22-bookworm-slim AS node

FROM python:3.13-bookworm
ENV DEBIAN_FRONTEND=noninteractive
COPY --from=node /usr/local/bin/node /usr/local/bin/
COPY --from=node /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm && ln -s ../lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx

RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl gnupg \
 && curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc | gpg --dearmor -o /usr/share/keyrings/pgdg.gpg \
 && echo "deb [signed-by=/usr/share/keyrings/pgdg.gpg] http://apt.postgresql.org/pub/repos/apt bookworm-pgdg main" >/etc/apt/sources.list.d/pgdg.list \
 && apt-get update && apt-get install -y --no-install-recommends postgresql-16 git jq ffmpeg procps \
 && rm -rf /var/lib/apt/lists/*
# gh 2.106 or newer: --attach uploads PR and issue media to GitHub's own attachment storage.
ARG GH_VERSION=2.106.1
RUN curl -fsSL "https://github.com/cli/cli/releases/download/v${GH_VERSION}/gh_${GH_VERSION}_linux_$(dpkg --print-architecture).tar.gz" \
  | tar -xz -C /usr/local --strip-components=1 "gh_${GH_VERSION}_linux_$(dpkg --print-architecture)/bin/gh"

ENV PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers
COPY package.json /opt/factory/
RUN cd /opt/factory && npm install --no-audit --no-fund \
 && npx playwright install --with-deps chromium webkit \
 && npm install -g --no-audit --no-fund @anthropic-ai/claude-code@2.1.337 \
 && rm -rf /var/lib/apt/lists/* /root/.npm

RUN useradd -m -u 1000 factory && mkdir -p /work/repo/frontend /opt/backend /opt/frontend && chown -R factory /work /opt/backend /opt/frontend
RUN pip install --no-cache-dir poetry==2.5.1 && python -m venv /opt/venv && chown -R factory /opt/venv
ENV VIRTUAL_ENV=/opt/venv PATH=/opt/factory/bin:/opt/venv/bin:/usr/lib/postgresql/16/bin:$PATH

USER factory
COPY --chown=factory backend/pyproject.toml backend/poetry.lock /opt/backend/
RUN cd /opt/backend && poetry install --no-root --no-interaction && rm -rf /home/factory/.cache
# node_modules sits where the clone's frontend will be (git ignores it), so Vite serves its files without a symlink.
COPY --chown=factory frontend/package.json frontend/package-lock.json /work/repo/frontend/
RUN cd /work/repo/frontend && npm ci --no-audit --no-fund && mv package.json package-lock.json /opt/frontend/ && rm -rf /home/factory/.npm

COPY --chown=factory skills /home/factory/.claude/skills
COPY bin /opt/factory/bin
COPY agents /opt/factory/agents
COPY browser.mjs /opt/factory/

ENV DATABASE_URL=postgresql+asyncpg://garden:garden@localhost:5432/garden \
    TEST_DATABASE_URL=postgresql+asyncpg://garden:garden@localhost:5432/garden_test \
    MEDIA_DIR=/tmp/media \
    HTTPS_PROXY=http://factory-proxy:8888 HTTP_PROXY=http://factory-proxy:8888 \
    https_proxy=http://factory-proxy:8888 http_proxy=http://factory-proxy:8888 \
    NO_PROXY=localhost,127.0.0.1,backend no_proxy=localhost,127.0.0.1,backend \
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 DISABLE_AUTOUPDATER=1 \
    GIT_CONFIG_GLOBAL=/home/factory/.gitconfig
RUN git config --global user.name "Skyline factory" && git config --global user.email "factory@skyline-patch.invalid" \
 && git config --global core.hooksPath /opt/factory/bin/hooks && git config --global init.defaultBranch main
WORKDIR /work
ENTRYPOINT ["/opt/factory/bin/entry"]
