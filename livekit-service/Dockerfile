FROM node:24-slim

RUN corepack enable && corepack prepare pnpm@10.29.2 --activate

WORKDIR /app

# Install dependencies first (layer caching)
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

# Copy source and build
COPY . .
RUN pnpm build

# Download VAD model files (needs native bindings available)
RUN pnpm download-files

CMD ["pnpm", "start"]
