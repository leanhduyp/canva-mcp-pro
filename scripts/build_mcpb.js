import fs from 'fs/promises';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

async function buildMcpbBundle() {
  console.log("=================================================");
  console.log("📦 BUILDING 1-CLICK CLAUDE EXTENSION (.mcpb)");
  console.log("=================================================\n");

  const projectRoot = path.resolve('.');
  const bundleOutputDir = path.join(projectRoot, 'release');
  await fs.mkdir(bundleOutputDir, { recursive: true });

  const pkg = JSON.parse(await fs.readFile(path.join(projectRoot, 'package.json'), 'utf-8'));

  const manifest = {
    manifest_version: "1.0",
    name: "canva-mcp-pro",
    display_name: "Canva MCP Pro (Presentation Architect)",
    version: pkg.version,
    description: pkg.description,
    author: {
      name: "Canva MCP Pro Contributors",
      url: "https://github.com/leanhduyp/canva-mcp-pro"
    },
    homepage: "https://github.com/leanhduyp/canva-mcp-pro",
    server: {
      type: "node",
      entry_point: "dist/index.js",
      mcp_version: "2026-07-28",
      env: {
        CANVA_ACCESS_TOKEN: {
          description: "Canva Connect API OAuth Access Token (optional)",
          required: false
        }
      }
    },
    capabilities: {
      tools: true,
      resources: false,
      prompts: false
    },
    categories: ["productivity", "design", "presentation", "data-science"]
  };

  await fs.writeFile(path.join(projectRoot, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf-8');

  const outputMcpbPath = path.join(bundleOutputDir, 'canva-mcp-pro.mcpb');
  const pythonZipScript = `
import zipfile
import os

bundle_path = r"${outputMcpbPath.replace(/\\/g, '\\\\')}"
project_root = r"${projectRoot.replace(/\\/g, '\\\\')}"

def add_tree(z, rel_dir):
    full_dir = os.path.join(project_root, rel_dir)
    if not os.path.exists(full_dir):
        return
    for root, dirs, files in os.walk(full_dir):
        dirs[:] = [d for d in dirs if d != '__pycache__']
        for file in files:
            if file.endswith(('.pyc', '.pyo')):
                continue
            full_path = os.path.join(root, file)
            rel_path = os.path.relpath(full_path, project_root)
            z.write(full_path, rel_path)

with zipfile.ZipFile(bundle_path, 'w', zipfile.ZIP_DEFLATED) as z:
    for root_file in ['manifest.json', 'package.json', 'skills.json', 'LICENSE', 'README.md']:
        fp = os.path.join(project_root, root_file)
        if os.path.exists(fp):
            z.write(fp, root_file)
    add_tree(z, 'dist')
    add_tree(z, 'python')
    add_tree(z, 'skills')
    add_tree(z, '.well-known')

print(f"SUCCESS: {os.path.getsize(bundle_path)} bytes")
`;

  const { stdout } = await execFileAsync('python', ['-c', pythonZipScript]);
  console.log(`Bundle created: ${stdout.trim()}`);
}

buildMcpbBundle().catch((err) => {
  console.error("Failed to build .mcpb:", err);
  process.exit(1);
});
