# Build stage
FROM node:20-alpine AS builder

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . .
# The Turnstile site key is public and is built into the browser code, so vite build needs it.
# App Platform passes build time variables in as build arguments. Empty means the check stays off.
ARG VITE_TURNSTILE_SITE_KEY=""
ENV VITE_TURNSTILE_SITE_KEY=$VITE_TURNSTILE_SITE_KEY
RUN npm run build

# Production stage
FROM node:20-alpine

WORKDIR /app

COPY package*.json ./
RUN npm install --omit=dev

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/package.json ./package.json

EXPOSE 5000

ENV NODE_ENV=production
ENV PORT=5000
# The same site key the page was built with, so the server checks tokens exactly when the page shows
# the person check (server/turnstile.ts needs this and TURNSTILE_SECRET_KEY, set at run time).
ARG VITE_TURNSTILE_SITE_KEY=""
ENV VITE_TURNSTILE_SITE_KEY=$VITE_TURNSTILE_SITE_KEY

CMD ["npm", "start"]
