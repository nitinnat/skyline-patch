FROM node:22-slim AS dev

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

CMD ["npx", "vite", "--host", "0.0.0.0"]

FROM dev AS build

RUN npx vite build && npm run build:compress && npm run build:server

# The default image: Node, the built game and the server for it. No source tree and no node_modules.
FROM node:22-slim

ENV NODE_ENV=production

WORKDIR /srv

COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-server/main.js ./server.mjs

CMD ["node", "server.mjs"]
