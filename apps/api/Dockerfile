# ── Production Dockerfile (multi-stage) ─────────────────────
FROM node:20-alpine AS builder

RUN apk add --no-cache python3 make g++

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . .
RUN npm run build          # tsc → /app/dist

# ── Runtime image (nhỏ gọn) ─────────────────────────────────
FROM node:20-alpine AS runner

RUN apk add --no-cache dumb-init

WORKDIR /app

# Chỉ copy production deps
COPY package*.json ./
RUN npm install --omit=dev && npm cache clean --force

# Copy compiled output
COPY --from=builder /app/dist ./dist

# Non-root user
RUN addgroup -g 1001 -S nodejs && adduser -S nestjs -u 1001
USER nestjs

EXPOSE 3000

# dumb-init xử lý signals đúng cách (SIGTERM, etc.)
ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "dist/main"]
