# JobSense web: the Express API plus the built React frontend, served from one port.
# Build from the repository root: docker build -f node-backend/Dockerfile .

# ---- 1. Build the frontend ----
FROM node:22-slim AS frontend
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# ---- 2. Run the API ----
FROM node:22-slim
ENV NODE_ENV=production
WORKDIR /app/node-backend
COPY node-backend/package.json node-backend/package-lock.json ./
RUN npm ci --omit=dev
COPY node-backend/ ./
# Express looks for the build at ../frontend/dist (see src/app.js).
COPY --from=frontend /app/frontend/dist /app/frontend/dist

USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.js"]
