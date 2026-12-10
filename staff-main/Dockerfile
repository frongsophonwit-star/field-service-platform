FROM oven/bun:1-slim AS builder
WORKDIR /app
COPY package.json bun.lock ./
COPY .vendor-packages ./.vendor-packages
RUN bun install
COPY . .
RUN bun run build

FROM oven/bun:1-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/package.json ./
COPY --from=builder /app/tsconfig.json ./
COPY --from=builder /app/.vendor-packages ./.vendor-packages
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/src ./src
COPY --from=builder /app/server.ts ./server.ts

EXPOSE 8080
CMD ["bun", "run", "server.ts"]
