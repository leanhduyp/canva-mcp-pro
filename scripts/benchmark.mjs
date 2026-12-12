#!/usr/bin/env node
import { execFileSync, spawnSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const PY_BIN = process.env.PYTHON_BIN || "python";

function runPyInline(code) {
  const env = {
    ...process.env,
    PYTHONPATH: path.join(ROOT, "python"),
    PYTHONIOENCODING: "utf-8",
  };
  const out = execFileSync(PY_BIN, ["-c", code], { env, encoding: "utf-8" });
  return JSON.parse(out.trim());
}

function makeSlidesSpec(count) {
  return Array.from({ length: count }, (_, idx) => {
    const n = idx + 1;
    if (n === 1) return { layoutType: "cover", slideNumber: n, title: `Benchmark Deck (${count} slides)` };
    if (n % 3 === 0) {
      return {
        layoutType: "quote",
        slideNumber: n,
        quote: `Measured slide ${n} of ${count}`,
        author: "Benchmark",
      };
    }
    return {
      layoutType: "kpi_dashboard",
      slideNumber: n,
      title: `Slide ${n} KPI`,
      kpiMetrics: [
        { label: "Index", value: n },
        { label: "Zero", value: 0 },
      ],
    };
  });
}

function measureMcpColdStartup() {
  const t0 = performance.now();
  const r = spawnSync("node", [path.join(ROOT, "dist", "index.js"), "--config"], {
    cwd: ROOT,
    encoding: "utf-8",
  });
  const elapsedMs = performance.now() - t0;
  if (r.status !== 0) throw new Error(`MCP startup failed: ${r.stderr}`);
  return { coldCliConfigMs: Number(elapsedMs.toFixed(1)) };
}

function main() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "canva-mcp-bench-"));
  try {
    const startup = measureMcpColdStartup();

    // 1. After-optimization font scan & 1-slide / batch timings + memory in Python
    const fontBench = runPyInline(`
import time, json
from canva_mcp_engine.core.typography import get_installed_fonts
t0 = time.perf_counter()
fonts = get_installed_fonts()
t1 = time.perf_counter()
t2 = time.perf_counter()
fonts_cached = get_installed_fonts()
t3 = time.perf_counter()
print(json.dumps({
  "fontScanColdMs": round((t1 - t0) * 1000, 2),
  "fontScanCachedMs": round((t3 - t2) * 1000, 4),
  "fontsFound": len(fonts)
}))
`);

    // 2. Single slide build
    const oneSlidePath = path.join(tmpDir, "one.pptx");
    const t1Start = performance.now();
    spawnSync(PY_BIN, ["-m", "canva_mcp_engine.cli", "--command", "build_slide"], {
      env: { ...process.env, PYTHONPATH: path.join(ROOT, "python") },
      input: JSON.stringify({
        layoutType: "kpi_dashboard",
        presentationPath: oneSlidePath,
        slideNumber: 1,
        title: "Single Slide",
        kpiMetrics: [{ label: "A", value: 0 }, { label: "B", value: 42 }],
      }),
      encoding: "utf-8",
    });
    const oneSlideMs = Number((performance.now() - t1Start).toFixed(1));

    // 3. Naive multi-process (10 slides via 10 CLI spawns) vs Single-open build_batch (10, 20, 50)
    const naive10Path = path.join(tmpDir, "naive10.pptx");
    const naiveSpec = makeSlidesSpec(10);
    const tNaive0 = performance.now();
    for (const s of naiveSpec) {
      const r = spawnSync(PY_BIN, ["-m", "canva_mcp_engine.cli", "--command", "build_slide"], {
        env: { ...process.env, PYTHONPATH: path.join(ROOT, "python") },
        input: JSON.stringify({ ...s, presentationPath: naive10Path }),
        encoding: "utf-8",
      });
      if (r.status !== 0) throw new Error(r.stderr);
    }
    const naive10Ms = Number((performance.now() - tNaive0).toFixed(1));

    const batchResults = {};
    for (const n of [10, 20, 50]) {
      const batchPath = path.join(tmpDir, `batch_${n}.pptx`);
      const spec = makeSlidesSpec(n);
      const tB0 = performance.now();
      const memInfo = runPyInline(`
import json, time, tracemalloc
from pathlib import Path
from canva_mcp_engine.cli import handle_build_batch
spec = ${JSON.stringify({ presentationPath: batchPath, slides: spec })}
tracemalloc.start()
c0 = time.process_time()
t0 = time.perf_counter()
handle_build_batch(spec)
wall = (time.perf_counter() - t0) * 1000
cpu = (time.process_time() - c0) * 1000
cur_b, peak_b = tracemalloc.get_traced_memory()
tracemalloc.stop()
print(json.dumps({
  "slides": ${n},
  "inProcessBuildMs": round(wall, 1),
  "cpuMs": round(cpu, 1),
  "peakTracedMb": round(peak_b / (1024 * 1024), 2),
  "pptxBytes": Path(spec["presentationPath"]).stat().st_size,
  "perSlideMs": round(wall / ${n}, 2)
}))
`);
      // Measure real CLI spawn batch too for 10 slides end-to-end
      const batchCliPath = path.join(tmpDir, `batch_cli_${n}.pptx`);
      const tc0 = performance.now();
      const rCli = spawnSync(PY_BIN, ["-m", "canva_mcp_engine.cli", "--command", "build_batch"], {
        env: { ...process.env, PYTHONPATH: path.join(ROOT, "python") },
        input: JSON.stringify({ presentationPath: batchCliPath, slides: spec }),
        encoding: "utf-8",
      });
      if (rCli.status !== 0) throw new Error(rCli.stderr);
      const cliMs = Number((performance.now() - tc0).toFixed(1));
      batchResults[n] = { ...memInfo, cliEndToEndMs: cliMs, pythonSpawns: 1 };
    }

    // 4. Thumbnail & 10-slide render timing
    const png1Out = path.join(tmpDir, "one_slide.png");
    const tr1 = performance.now();
    runPyInline(`
import json
from canva_mcp_engine.render.renderer import render_slide_to_png
res = render_slide_to_png(${JSON.stringify(oneSlidePath)}, 1, ${JSON.stringify(png1Out)}, width=1280, height=720)
print(json.dumps({"renderer": res["renderer"]}))
`);
    const render1Ms = Number((performance.now() - tr1).toFixed(1));

    const outAllDir = path.join(tmpDir, "all10_pngs");
    const tr10 = performance.now();
    runPyInline(`
import json
from canva_mcp_engine.render.renderer import render_all_slides
res = render_all_slides(${JSON.stringify(path.join(tmpDir, "batch_10.pptx"))}, ${JSON.stringify(outAllDir)}, width=1280, height=720)
print(json.dumps({"slideCount": res["slideCount"]}))
`);
    const render10AllMs = Number((performance.now() - tr10).toFixed(1));

    const summary = {
      timestamp: new Date().toISOString(),
      platform: `${process.platform} (${os.arch()}), Node ${process.version}`,
      startup,
      fontDiscovery: fontBench,
      singleSlideCliMs: oneSlideMs,
      naive10SlidesMs: { wallMs: naive10Ms, pythonSpawns: 10 },
      batchSingleOpen: batchResults,
      rendering: {
        singleSlide1280x720Ms: render1Ms,
        batch10SlidesSingleLibreOfficePassMs: render10AllMs,
        perSlideAmortizedMs: Number((render10AllMs / 10).toFixed(1)),
      },
      speedup10SlidesNaiveVsBatch: Number((naive10Ms / batchResults[10].cliEndToEndMs).toFixed(2)),
    };

    console.log(JSON.stringify(summary, null, 2));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main();
