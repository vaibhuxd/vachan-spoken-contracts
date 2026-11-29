# Stage 1: Build TypeScript + Webpack production bundle
FROM node:20-alpine AS builder

WORKDIR /app

COPY package*.json ./
RUN npm ci --ignore-scripts

COPY tsconfig.json webpack.config.js index.html ./
COPY public ./public
COPY src ./src

RUN npm run build

# Stage 2: Minimal production server on port 3000 (zero secret keys required)
FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts

COPY --from=builder /app/dist ./dist
COPY server ./server

EXPOSE 3000

CMD ["node", "server/index.js"]
