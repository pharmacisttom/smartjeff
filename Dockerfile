# SmartOP production image and one-shot tool targets.

FROM node:22-alpine AS base
RUN apk add --no-cache libc6-compat openssl
WORKDIR /app

FROM base AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY prisma ./prisma/
RUN npm ci

# Read-only production configuration gate (no database connection required).
FROM deps AS envcheck
COPY scripts/check-production-env.ts ./scripts/check-production-env.ts
COPY src/lib/production-env.ts ./src/lib/production-env.ts
CMD ["node", "--import", "tsx", "scripts/check-production-env.ts"]

# One-shot first-admin bootstrap. Used interactively through the tools profile.
FROM deps AS admin
COPY scripts/create-admin.ts ./scripts/create-admin.ts
COPY scripts/seed-roles.ts ./scripts/seed-roles.ts
COPY src/lib/password.ts ./src/lib/password.ts
CMD ["node", "--import", "tsx", "scripts/create-admin.ts"]

# Database release job includes the read-only history and schema gates.
FROM deps AS migrate
COPY scripts/check-database-readiness.ts ./scripts/check-database-readiness.ts
COPY src/server/domain/deployment/database-preflight.ts ./src/server/domain/deployment/database-preflight.ts
CMD ["sh", "-c", "node --import tsx scripts/check-database-readiness.ts --history-only && node node_modules/prisma/build/index.js migrate deploy && node --import tsx scripts/check-database-readiness.ts"]

FROM base AS builder
WORKDIR /app
ARG NEXT_PUBLIC_TURNSTILE_SITE_KEY=
ARG NEXT_PUBLIC_LONGDO_MAP_KEY=
ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_ENV=production
ENV DEMO_MODE=false
ENV DEMO_SHOW_CREDENTIALS=false
ENV DEMO_SHOW_PASSWORD_HINT=false
ENV NEXT_PUBLIC_TURNSTILE_SITE_KEY=$NEXT_PUBLIC_TURNSTILE_SITE_KEY
ENV NEXT_PUBLIC_LONGDO_MAP_KEY=$NEXT_PUBLIC_LONGDO_MAP_KEY
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx prisma generate
RUN npm run build

FROM base AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 nextjs

COPY --from=builder /app/public ./public
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/package.json ./package.json
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
# Attendance photos are written at runtime; keep the directory owned by the app.
RUN mkdir -p public/uploads && chown -R nextjs:nodejs public/uploads

USER nextjs
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://127.0.0.1:3000/api/ready || exit 1
CMD ["node", "server.js"]
