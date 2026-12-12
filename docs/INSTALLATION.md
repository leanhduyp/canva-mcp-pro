# Installation & Client Configuration (`canva-mcp-pro` v4.0.0)

## 1. Prerequisites

| Dependency | Version | Purpose |
| :--- | :--- | :--- |
| **Node.js** | `>= 22.12.0` (verified on `v24.20.0`; CI runs `22` & `24`) | MCP server runtime & Vitest/ESLint tooling |
| **Python** | `>= 3.10` (verified on `3.12.10`) | Modular `.pptx`, Data Science, Matplotlib, Visual QA engine |
| **Python packages** | See [`requirements.txt`](../requirements.txt) | `python-pptx`, `Pillow`, `PyMuPDF`, `pandas`, `numpy`, `scipy`, `matplotlib`, `openpyxl`, `pyarrow`, `scikit-learn` |
| **LibreOffice (`soffice`)** | `7.x+` or `24.x` (optional for PPTX-only build; **required** for PDF/PNG export & Visual QA) | Converts `.pptx` -> `.pdf` across Windows, Linux, macOS |

---

## 2. Local Source Installation

```bash
git clone https://github.com/leanhduyp/canva-mcp-pro.git
cd canva-mcp-pro

npm ci
python -m pip install -r requirements.txt
npm run build
npm run diagnose
```

### Environment Variables (`.env` or MCP client `env` block)
See [`.env.example`](../.env.example). Recommended security settings:
- `CANVA_MCP_ALLOWED_WORKSPACES`: Comma-separated directory allowlist for local `.pptx` / dataset read-writes.
- `CANVA_MCP_EXECUTION_MODE=declarative_json_only`: Default production mode.
- `CANVA_MCP_REDACT_PII=true`: Masks emails, phones, tokens, tax/ID numbers in logs and outputs.
- `CANVA_ACCESS_TOKEN` / `CANVA_CLIENT_ID` / `CANVA_CLIENT_SECRET`: Optional; required only for Canva Cloud endpoints.

---

## 3. MCP Client Configurations

> **Verification Note:** End-to-end stdio JSON-RPC handshake (`initialize`, `listTools`, `listResources`, `listPrompts`, `callTool`) has been executed and verified against `dist/index.js` using the official `@modelcontextprotocol/client` `StdioClientTransport`. External GUI client applications below use standard MCP stdio configuration syntax for each client.

### 3.1 Antigravity (`mcp_config.json`)
Config syntax for `%USERPROFILE%\.gemini\antigravity\mcp_config.json` (Windows) or `~/.gemini/antigravity/mcp_config.json` (macOS/Linux):
```json
{
  "mcpServers": {
    "canva-mcp-pro": {
      "command": "node",
      "args": ["/ABS/PATH/TO/canva-mcp-pro/dist/index.js"],
      "env": {
        "CANVA_MCP_ALLOWED_WORKSPACES": "/ABS/PATH/TO/YOUR/DECKS",
        "CANVA_MCP_EXECUTION_MODE": "declarative_json_only",
        "CANVA_MCP_REDACT_PII": "true"
      }
    }
  }
}
```

### 3.2 Claude Desktop (`claude_desktop_config.json` or 1-Click `.mcpb`)
- **Option A — 1-Click Extension Bundle:** Build with `npm run package:mcpb` to produce [`release/canva-mcp-pro.mcpb`](../release/canva-mcp-pro.mcpb) (bundles `dist/`, `python/`, `skills/`, `requirements.txt`, `manifest.json`, and production `node_modules/`). Note: Python >= 3.10 + `requirements.txt` packages must still be installed on the host.
- **Option B — JSON Config:**
```json
{
  "mcpServers": {
    "canva-mcp-pro": {
      "command": "node",
      "args": ["/ABS/PATH/TO/canva-mcp-pro/dist/index.js"],
      "env": {
        "CANVA_MCP_ALLOWED_WORKSPACES": "/ABS/PATH/TO/YOUR/DECKS"
      }
    }
  }
}
```

### 3.3 Cursor (`.cursor/mcp.json`)
```json
{
  "mcpServers": {
    "canva-mcp-pro": {
      "command": "node",
      "args": ["/ABS/PATH/TO/canva-mcp-pro/dist/index.js"],
      "env": {
        "CANVA_MCP_ALLOWED_WORKSPACES": "/ABS/PATH/TO/YOUR/DECKS"
      }
    }
  }
}
```

### 3.4 VS Code (`.vscode/mcp.json`)
```json
{
  "servers": {
    "canva-mcp-pro": {
      "type": "stdio",
      "command": "node",
      "args": ["${workspaceFolder}/dist/index.js"],
      "env": {
        "CANVA_MCP_ALLOWED_WORKSPACES": "${workspaceFolder}"
      }
    }
  }
}
```

### 3.5 Codex CLI (`~/.codex/config.toml`)
```toml
[mcp_servers.canva-mcp-pro]
command = "node"
args = ["/ABS/PATH/TO/canva-mcp-pro/dist/index.js"]

[mcp_servers.canva-mcp-pro.env]
CANVA_MCP_ALLOWED_WORKSPACES = "/ABS/PATH/TO/YOUR/DECKS"
CANVA_MCP_EXECUTION_MODE = "declarative_json_only"
```

---

## 4. Docker Deployment (Optional)

Validate configuration offline:
```bash
docker compose -f docker-compose.prod.yml config --quiet
```

Build and run interactively over stdio (requires running Docker daemon):
```bash
docker build -t canva-mcp-pro:4.0.0 .
docker run --rm -i \
  --read-only --tmpfs /tmp:rw,noexec,nosuid,size=512m \
  --security-opt no-new-privileges \
  -v /path/to/decks:/tmp/canva-mcp-pro \
  canva-mcp-pro:4.0.0
```
*Note: Live `docker build` / `docker run` was not executed on this Windows test host because the Docker Desktop daemon was not running.*
