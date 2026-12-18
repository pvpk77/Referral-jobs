# One build stage for the whole monorepo, then a small target per service.
FROM node:22-slim AS build
RUN corepack enable
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json turbo.json tsconfig.base.json ./
COPY apps ./apps
COPY packages ./packages
RUN pnpm install --frozen-lockfile
# Browser-side values are fixed at build time.
ARG API_URL=http://api:4000
ARG NEXT_PUBLIC_RAZORPAY_KEY_ID=
ENV API_URL=$API_URL NEXT_PUBLIC_RAZORPAY_KEY_ID=$NEXT_PUBLIC_RAZORPAY_KEY_ID NEXT_TELEMETRY_DISABLED=1
RUN pnpm build

FROM build AS migrate
ENV NODE_ENV=production
CMD ["node", "packages/db/dist/migrate.js"]

FROM build AS api
ENV NODE_ENV=production PORT=4000
WORKDIR /repo/apps/api
EXPOSE 4000
CMD ["node", "dist/main.js"]

FROM build AS tracker
ENV NODE_ENV=production PORT=4100
WORKDIR /repo/apps/tracker
EXPOSE 4100
CMD ["node", "dist/main.js"]

FROM build AS web
ENV NODE_ENV=production
WORKDIR /repo/apps/web
EXPOSE 3000
CMD ["pnpm", "exec", "next", "start", "-p", "3000"]
