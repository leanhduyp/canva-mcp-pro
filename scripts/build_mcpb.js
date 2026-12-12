import fs from 'fs/promises';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

async function buildMcpbBundle() {
  console.log('=================================================');
  console.log('BUILDING CANVA MCP PRO .mcpb EXTENSION PACKAGE');
  console.log('=================================================\n');

  const projectRoot = path.resolve('.');
  const bundleOutputDir = path.join(projectRoot, 'release');
  await fs.mkdir(bundleOutputDir, { recursive: true });

  const pkg = JSON.parse(await fs.readFile(path.join(projectRoot, 'package.json'), 'utf-8'));

  const manifest = {
    manifest_version: '1.0',
    name: 'canva-mcp-pro',
    display_name: 'Canva MCP Pro (Presentation Architect)',
    version: pkg.version,
    description: pkg.description,
    author: {
      name: 'Canva MCP Pro Contributors',
      url: 'https://github.com/leanhduyp/canva-mcp-pro',
    },
    homepage: 'https://github.com/leanhduyp/canva-mcp-pro',
    server: {
      type: 'node',
      entry_point: 'dist/index.js',
      mcp_version: '2026-07-28',
      env: {
        CANVA_ACCESS_TOKEN: {
          description: 'Canva Connect API OAuth Access Token (optional; local PPTX tools work offline)',
          required: false,
        },
        CANVA_MCP_ALLOWED_WORKSPACES: {
          description: 'Comma-separated allowed local workspace directories for PPTX read/write operations',
          required: false,
        },
      },
    },
    capabilities: {
      tools: true,
      resources: true,
      prompts: true,
    },
    categories: ['productivity', 'design', 'presentation', 'data-science'],
    tools_count: 37,
  };

  await fs.writeFile(path.join(projectRoot, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf-8');

  // Resolve exact production node_modules packages (excluding devDependencies)
  const isWin = process.platform === 'win32';
  const { stdout: lsOut } = await execFileAsync(
    isWin ? 'cmd.exe' : 'npm',
    isWin ? ['/c', 'npm.cmd', 'ls', '--omit=dev', '--parseable', '--all'] : ['ls', '--omit=dev', '--parseable', '--all'],
    { cwd: projectRoot }
  );
  const prodNodeModuleDirs = lsOut
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && line.includes('node_modules'));

  const outputMcpbPath = path.join(bundleOutputDir, 'canva-mcp-pro.mcpb');
  const pythonScript = [
    'import json, os, sys, zipfile',
    'payload = json.loads(sys.stdin.read())',
    'bundle_path = payload["bundle_path"]',
    'project_root = payload["project_root"]',
    'prod_dirs = payload["prod_dirs"]',
    'def add_tree(z, abs_dir):',
    '    if not os.path.exists(abs_dir): return',
    '    for root, dirs, files in os.walk(abs_dir):',
    '        dirs[:] = [d for d in dirs if d != "__pycache__"]',
    '        for file in files:',
    '            if file.endswith((".pyc", ".pyo")): continue',
    '            full_path = os.path.join(root, file)',
    '            rel_path = os.path.relpath(full_path, project_root).replace("\\\\", "/")',
    '            z.write(full_path, rel_path)',
    'with zipfile.ZipFile(bundle_path, "w", zipfile.ZIP_DEFLATED) as z:',
    '    for root_file in ["manifest.json", "package.json", "skills.json", "requirements.txt", "LICENSE", "README.md", "SECURITY.md"]:',
    '        fp = os.path.join(project_root, root_file)',
    '        if os.path.exists(fp): z.write(fp, root_file)',
    '    for rel_dir in ["dist", "python", "skills", ".well-known"]:',
    '        add_tree(z, os.path.join(project_root, rel_dir))',
    '    for pkg_dir in prod_dirs:',
    '        add_tree(z, pkg_dir)',
    'print(json.dumps({"bytes": os.path.getsize(bundle_path), "path": bundle_path}))',
  ].join('\n');

  const pyBin = process.env.PYTHON_BIN || 'python';
  const child = execFile(pyBin, ['-c', pythonScript], { cwd: projectRoot }, (err, stdout, stderr) => {
    if (err) {
      console.error('Failed to build .mcpb:', stderr || err.message);
      process.exit(1);
    }
    console.log(`Bundle created: ${stdout.trim()}`);
  });
  child.stdin.write(
    JSON.stringify({
      bundle_path: outputMcpbPath,
      project_root: projectRoot,
      prod_dirs: prodNodeModuleDirs,
    })
  );
  child.stdin.end();
}

buildMcpbBundle().catch((err) => {
  console.error('Failed to build .mcpb:', err);
  process.exit(1);
});
