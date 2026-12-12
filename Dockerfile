# ========================================================
# Canva MCP Pro (v4.0.0 Multi-stage Runtime Dockerfile)
# Non-root (UID 10001), LibreOffice + PyMuPDF + Data Science Engine
# ========================================================

# Stage 1: Build & Compile TypeScript
FROM node:20-slim AS builder
WORKDIR /app

COPY package*.json tsconfig.json ./
RUN npm ci

COPY src/ ./src/
RUN npm run build

# Stage 2: Production Runtime
FROM python:3.11-slim-bookworm AS runner

# Install Node.js 20, LibreOffice Impress, Poppler, and Vietnamese-capable fonts
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    gnupg \
    ca-certificates \
    libreoffice-impress \
    poppler-utils \
    fonts-roboto \
    fonts-noto-core \
    fonts-dejavu-core \
    fonts-liberation \
    && curl -fsSL https://deb.nodesource.com/setup_20.x | bash - \
    && apt-get install -y --no-install-recommends nodejs \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install pinned Python runtime dependencies
COPY requirements.txt ./
RUN python -m pip install --no-cache-dir --upgrade pip && \
    python -m pip install --no-cache-dir -r requirements.txt

# Create unprivileged application user & group
RUN groupadd -g 10001 appgroup && \
    useradd -u 10001 -g appgroup -m -s /bin/bash appuser

# Copy Node production dependencies & built assets + modular Python engine
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=builder /app/dist ./dist
COPY python/ ./python/
COPY manifest.json skills.json LICENSE README.md SECURITY.md ./
COPY skills/ ./skills/
COPY .well-known/ ./.well-known/

# Create safe temporary/output directory structure
RUN mkdir -p /tmp/canva-mcp-pro && \
    chown -R appuser:appgroup /app /tmp/canva-mcp-pro

USER appuser

# Security & Runtime Defaults
ENV NODE_ENV=production
ENV PYTHONPATH=/app/python
ENV MCP_OUTPUT_DIR=/tmp/canva-mcp-pro
ENV CANVA_MCP_ALLOWED_WORKSPACES=/tmp/canva-mcp-pro
ENV CANVA_MCP_EXECUTION_MODE=declarative_json_only
ENV CANVA_MCP_FORCE_COMMENT_PREVIEW=true
ENV CANVA_MCP_REDACT_PII=true
ENV CANVA_MCP_TMP_TTL_SECONDS=900
ENV CANVA_MCP_MAX_WORKSPACE_MB=50

ENTRYPOINT ["node", "dist/index.js"]
