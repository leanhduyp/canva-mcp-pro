"""Measure actual executed statement line coverage across python/canva_mcp_engine during pytest."""

from __future__ import annotations

import ast
import os
import sys
import trace
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PKG_DIR = (ROOT / "python" / "canva_mcp_engine").resolve()


def executable_lines(py_file: Path) -> set[int]:
    """Return non-docstring, non-blank statement line numbers in py_file."""
    src = py_file.read_text(encoding="utf-8")
    tree = ast.parse(src, filename=str(py_file))
    lines: set[int] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.stmt):
            if isinstance(node, ast.Expr) and isinstance(node.value, ast.Constant) and isinstance(node.value.value, str):
                continue
            lines.add(node.lineno)
    return lines


def _run_with_sys_monitoring(pytest_mod: object, test_dir: str) -> tuple[int, dict[Path, set[int]]]:
    mon = sys.monitoring
    tool_id = mon.COVERAGE_ID
    mon.use_tool_id(tool_id, "canva_mcp_coverage")
    executed_by_file: dict[Path, set[int]] = {}
    pkg_prefix = str(PKG_DIR).lower()

    def on_line(code, line_number):
        fname = code.co_filename
        if pkg_prefix in fname.lower():
            resolved = Path(fname).resolve()
            executed_by_file.setdefault(resolved, set()).add(line_number)
        return mon.DISABLE

    mon.register_callback(tool_id, mon.events.LINE, on_line)
    mon.set_events(tool_id, mon.events.LINE)
    try:
        exit_code = pytest_mod.main(["-q", test_dir])
    finally:
        mon.set_events(tool_id, 0)
        mon.register_callback(tool_id, mon.events.LINE, None)
        mon.free_tool_id(tool_id)
    return exit_code, executed_by_file


def _run_with_trace(pytest_mod: object, test_dir: str) -> tuple[int, dict[Path, set[int]]]:
    tracer = trace.Trace(count=1, trace=0, ignoredirs=[sys.prefix, sys.exec_prefix])
    exit_code = tracer.runfunc(pytest_mod.main, ["-q", test_dir])
    results = tracer.results()
    executed_by_file: dict[Path, set[int]] = {}
    for (fname, lineno), count in results.counts.items():
        if count <= 0:
            continue
        p = Path(fname).resolve()
        if PKG_DIR in p.parents:
            executed_by_file.setdefault(p, set()).add(lineno)
    return exit_code, executed_by_file


def main() -> int:
    os.environ["PYTHONPATH"] = str(ROOT / "python")
    sys.path.insert(0, str(ROOT / "python"))
    import pytest

    test_dir = str(ROOT / "tests" / "python")
    if hasattr(sys, "monitoring"):
        exit_code, executed_by_file = _run_with_sys_monitoring(pytest, test_dir)
    else:
        exit_code, executed_by_file = _run_with_trace(pytest, test_dir)

    total_stmt = 0
    total_hit = 0
    rows: list[tuple[str, int, int, float]] = []
    for py_file in sorted(PKG_DIR.rglob("*.py")):
        resolved = py_file.resolve()
        stmts = executable_lines(resolved)
        if not stmts:
            continue
        hits = stmts & executed_by_file.get(resolved, set())
        total_stmt += len(stmts)
        total_hit += len(hits)
        pct = (len(hits) / len(stmts)) * 100.0
        rel = str(resolved.relative_to(ROOT)).replace("\\", "/")
        rows.append((rel, len(hits), len(stmts), pct))

    print("\n=== Python Engine Statement Coverage Report ===")
    for rel, hit, tot, pct in rows:
        print(f"  {rel:58s} {hit:4d}/{tot:4d}  ({pct:5.1f}%)")
    overall = (total_hit / total_stmt * 100.0) if total_stmt else 0.0
    print("-------------------------------------------------------------------------")
    print(f"  TOTAL                                                      {total_hit:4d}/{total_stmt:4d}  ({overall:5.1f}%)")
    return exit_code


if __name__ == "__main__":
    raise SystemExit(main())
