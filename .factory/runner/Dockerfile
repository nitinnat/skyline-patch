# One image for the three phases of a factory job (see bin/entry): prepare and publish talk to GitHub and run no repository
# code; agent runs Claude Code as `agent` and every command Claude issues as `sandbox`, which holds no credentials and has no
# network beyond loopback. Built by `bin/factory build` from a staged context.
FROM node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb AS node

FROM python:3.13-bookworm@sha256:24350ce1cdf71fde4eb3d42047cb2e822b461d9ec32308138e0fec7d450c4135
ENV DEBIAN_FRONTEND=noninteractive
COPY --from=node /usr/local/bin/node /usr/local/bin/
COPY --from=node /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm && ln -s ../lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx

RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl gnupg \
 && curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc | gpg --dearmor -o /usr/share/keyrings/pgdg.gpg \
 && echo "deb [signed-by=/usr/share/keyrings/pgdg.gpg] http://apt.postgresql.org/pub/repos/apt bookworm-pgdg main" >/etc/apt/sources.list.d/pgdg.list \
 && apt-get update && apt-get install -y --no-install-recommends postgresql-16 git jq ffmpeg procps file sudo iptables \
 && rm -rf /var/lib/apt/lists/*
# gh 2.106 or newer: --attach uploads PR and issue media to GitHub's own attachment storage.
ARG GH_VERSION=2.106.1
ARG GH_SHA256_ARM64=b661012cb007e5bb27ddc95946c1a4280d266f93af0c99cae7623b7480b72024
ARG GH_SHA256_AMD64=1bbab1a7006c882dcfb729ea48dd592958b0a681b38da26692018f941955266d
RUN arch=$(dpkg --print-architecture) && sum=$([ "$arch" = arm64 ] && echo "$GH_SHA256_ARM64" || echo "$GH_SHA256_AMD64") \
 && curl -fsSLo /tmp/gh.tgz "https://github.com/cli/cli/releases/download/v${GH_VERSION}/gh_${GH_VERSION}_linux_${arch}.tar.gz" \
 && echo "$sum  /tmp/gh.tgz" | sha256sum -c - \
 && tar -xzf /tmp/gh.tgz -C /usr/local --strip-components=1 "gh_${GH_VERSION}_linux_${arch}/bin/gh" && rm /tmp/gh.tgz

ENV PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers
COPY package.json /opt/factory/
RUN cd /opt/factory && npm install --no-audit --no-fund \
 && npx playwright install --with-deps chromium webkit \
 && npm install -g --no-audit --no-fund @anthropic-ai/claude-code@2.1.337 \
 && rm -rf /var/lib/apt/lists/* /root/.npm

# agent runs Claude Code; sandbox runs everything Claude runs. Both share the group "work" for the checkout and the outbox.
RUN groupadd -g 1500 work && useradd -m -u 1000 -G work agent && useradd -m -u 1001 -g work sandbox \
 && chmod 700 /home/agent /home/sandbox \
 && echo 'agent ALL=(sandbox) NOPASSWD: ALL' >/etc/sudoers.d/sandbox && chmod 440 /etc/sudoers.d/sandbox \
 && mkdir -p /work/repo/frontend /work/io /opt/backend /opt/frontend && chown -R sandbox:work /work /opt/backend /opt/frontend \
 && chmod -R g+rwXs /work
RUN pip install --no-cache-dir poetry==2.5.1 && python -m venv /opt/venv && chown -R sandbox:work /opt/venv
ENV VIRTUAL_ENV=/opt/venv PATH=/opt/factory/bin:/opt/venv/bin:/usr/lib/postgresql/16/bin:$PATH

USER sandbox
COPY --chown=sandbox:work backend/pyproject.toml backend/poetry.lock /opt/backend/
RUN cd /opt/backend && poetry install --no-root --no-interaction && rm -rf /home/sandbox/.cache
# node_modules sits where the clone's frontend will be (git ignores it), so Vite serves its files without a symlink. A fresh
# job volume mounted at /work/repo starts as a copy of it.
COPY --chown=sandbox:work frontend/package.json frontend/package-lock.json /work/repo/frontend/
RUN cd /work/repo/frontend && npm ci --no-audit --no-fund && mv package.json package-lock.json /opt/frontend/ && rm -rf /home/sandbox/.npm

USER root
COPY skills /home/agent/.claude/skills
RUN chown -R agent /home/agent/.claude
COPY bin /opt/factory/bin
COPY agents /opt/factory/agents
COPY browser.mjs /opt/factory/
RUN printf '[user]\n\tname = Skyline factory\n\temail = factory@skyline-patch.invalid\n[core]\n\thooksPath = /opt/factory/bin/hooks\n[init]\n\tdefaultBranch = main\n[safe]\n\tdirectory = *\n' >/etc/gitconfig

ENV DATABASE_URL=postgresql+asyncpg://garden:garden@localhost:5432/garden \
    TEST_DATABASE_URL=postgresql+asyncpg://garden:garden@localhost:5432/garden_test \
    MEDIA_DIR=/tmp/media \
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 DISABLE_AUTOUPDATER=1
WORKDIR /work
ENTRYPOINT ["/opt/factory/bin/entry"]
