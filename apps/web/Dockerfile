# MailZeno web app (apps/web) — build context is the repo root:
#   docker build -f apps/web/Dockerfile .
# ARM64 + x86_64 compatible (node:22-alpine is multi-arch).

FROM node:22-alpine AS deps
WORKDIR /app
COPY apps/web/package.json apps/web/package-lock.json ./
RUN npm ci

FROM node:22-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY apps/web ./
# NEXT_PUBLIC_* values are inlined at build time, so they must be build args.
ARG NEXT_PUBLIC_APP_URL=https://mailzeno.dev
ARG NEXT_PUBLIC_FORMS_SDK_CDN_URL
# Managed backend deployments set these two so the browser client can
# reach the managed authentication service; self-hosted builds omit them.
ARG NEXT_PUBLIC_AMPLIFY_BACKEND_URL
ARG NEXT_PUBLIC_AMPLIFY_BACKEND_PUBLISHABLE_KEY
ENV NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL \
    NEXT_PUBLIC_FORMS_SDK_CDN_URL=$NEXT_PUBLIC_FORMS_SDK_CDN_URL \
    NEXT_PUBLIC_AMPLIFY_BACKEND_URL=$NEXT_PUBLIC_AMPLIFY_BACKEND_URL \
    NEXT_PUBLIC_AMPLIFY_BACKEND_PUBLISHABLE_KEY=$NEXT_PUBLIC_AMPLIFY_BACKEND_PUBLISHABLE_KEY \
    NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
RUN addgroup -S nodejs && adduser -S nextjs -G nodejs
COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
USER nextjs
EXPOSE 3000
CMD ["node", "server.js"]
