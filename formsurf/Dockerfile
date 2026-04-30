FROM node:24-slim

RUN corepack enable && corepack prepare pnpm@10.28.2 --activate

WORKDIR /app

# Install dependencies first (layer caching)
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

# Copy source and build
COPY . .
RUN pnpm build

EXPOSE 3000

HEALTHCHECK --interval=5s --timeout=3s --start-period=15s --retries=10 \
  CMD wget --spider -q http://localhost:3000/ || exit 1

CMD ["pnpm", "start", "-p", "3000"]
