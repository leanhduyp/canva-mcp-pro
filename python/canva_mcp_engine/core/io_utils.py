"""Atomic file operations, advisory file locking, backups, and transaction safety for PPTX files."""

from __future__ import annotations

import hashlib
import os
import shutil
import time
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterator

import pptx
from pptx.util import Inches


DEFAULT_SLIDE_WIDTH_IN = 20.0
DEFAULT_SLIDE_HEIGHT_IN = 11.25
BACKUP_DIR_NAME = ".canva-mcp-backups"
MAX_BACKUPS_PER_FILE = 10
STALE_LOCK_SECONDS = 120.0


def file_sha256(file_path: str | os.PathLike[str]) -> str | None:
    """Compute SHA-256 hex digest of a file, or return None if it does not exist."""
    path = Path(file_path)
    if not path.is_file():
        return None
    digest = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            digest.update(chunk)
    return digest.hexdigest()


class FileLockTimeoutError(TimeoutError):
    """Raised when an advisory deck lock cannot be acquired within the timeout."""


@contextmanager
def deck_file_lock(
    ppt_path: str | os.PathLike[str],
    timeout_sec: float = 20.0,
    poll_interval: float = 0.05,
) -> Iterator[Path]:
    """Acquire an exclusive advisory lock file alongside the target presentation."""
    target = Path(ppt_path).resolve()
    target.parent.mkdir(parents=True, exist_ok=True)
    lock_path = target.with_name(f".{target.name}.lock")
    deadline = time.monotonic() + timeout_sec
    token = f"{os.getpid()}:{uuid.uuid4().hex}:{time.time()}"

    acquired = False
    while not acquired:
        try:
            fd = os.open(str(lock_path), os.O_CREAT | os.O_EXCL | os.O_RDWR, 0o600)
            try:
                os.write(fd, token.encode("utf-8"))
            finally:
                os.close(fd)
            acquired = True
        except FileExistsError:
            # Recover stale locks left behind by crashed processes.
            try:
                stat = lock_path.stat()
                if time.time() - stat.st_mtime > STALE_LOCK_SECONDS:
                    lock_path.unlink(missing_ok=True)
                    continue
            except FileNotFoundError:
                continue

            if time.monotonic() >= deadline:
                raise FileLockTimeoutError(
                    f"Timed out after {timeout_sec:.1f}s waiting for file lock on '{target}'."
                )
            time.sleep(poll_interval)

    try:
        yield lock_path
    finally:
        try:
            if lock_path.exists():
                content = lock_path.read_text(encoding="utf-8", errors="ignore")
                if content == token:
                    lock_path.unlink(missing_ok=True)
        except OSError:
            pass


def create_backup(
    ppt_path: str | os.PathLike[str],
    backup_dir: str | os.PathLike[str] | None = None,
) -> dict[str, str] | None:
    """Create a timestamped backup copy before modifying an existing presentation."""
    target = Path(ppt_path).resolve()
    if not target.is_file():
        return None

    dest_dir = Path(backup_dir).resolve() if backup_dir else target.parent / BACKUP_DIR_NAME
    dest_dir.mkdir(parents=True, exist_ok=True)

    ts = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    unique = uuid.uuid4().hex[:8]
    backup_name = f"{target.stem}.{ts}.{unique}.bak.pptx"
    backup_path = dest_dir / backup_name
    shutil.copy2(target, backup_path)

    # Prune oldest backups for this presentation stem beyond MAX_BACKUPS_PER_FILE.
    pattern = f"{target.stem}.*.bak.pptx"
    existing = sorted(dest_dir.glob(pattern), key=lambda p: p.stat().st_mtime, reverse=True)
    for old in existing[MAX_BACKUPS_PER_FILE:]:
        old.unlink(missing_ok=True)

    return {
        "backupPath": str(backup_path),
        "sha256": file_sha256(backup_path) or "",
    }


def restore_backup(backup_path: str | os.PathLike[str], ppt_path: str | os.PathLike[str]) -> None:
    """Atomically restore a presentation from a backup file."""
    src = Path(backup_path).resolve()
    dst = Path(ppt_path).resolve()
    if not src.is_file():
        raise FileNotFoundError(f"Backup file not found: '{src}'")

    # Validate backup can actually be parsed before restoring.
    pptx.Presentation(str(src))

    tmp_restore = dst.with_name(f".{dst.stem}.restore.{os.getpid()}.{uuid.uuid4().hex[:8]}.tmp.pptx")
    try:
        shutil.copy2(src, tmp_restore)
        os.replace(tmp_restore, dst)
    finally:
        tmp_restore.unlink(missing_ok=True)


def verify_pptx_readable(ppt_path: str | os.PathLike[str]) -> int:
    """Open a saved PPTX file with python-pptx to verify structural validity and return slide count."""
    prs = pptx.Presentation(str(ppt_path))
    return len(prs.slides)


def atomic_save_pptx(
    prs: pptx.presentation.Presentation,
    ppt_path: str | os.PathLike[str],
    backup: bool = True,
    backup_dir: str | os.PathLike[str] | None = None,
) -> dict[str, object]:
    """Save a Presentation via temp file + readability verification + atomic replace, with rollback."""
    target = Path(ppt_path).resolve()
    target.parent.mkdir(parents=True, exist_ok=True)

    backup_info = create_backup(target, backup_dir=backup_dir) if backup and target.is_file() else None
    tmp_path = target.with_name(f".{target.stem}.tmp.{os.getpid()}.{uuid.uuid4().hex[:8]}.pptx")

    try:
        prs.save(str(tmp_path))
        slide_count = verify_pptx_readable(tmp_path)
        os.replace(tmp_path, target)
        return {
            "presentationPath": str(target),
            "slideCount": slide_count,
            "sha256": file_sha256(target),
            "backup": backup_info,
        }
    except Exception:
        if backup_info and Path(backup_info["backupPath"]).is_file() and not target.is_file():
            shutil.copy2(backup_info["backupPath"], target)
        raise
    finally:
        tmp_path.unlink(missing_ok=True)


def open_or_create_presentation(
    ppt_path: str | os.PathLike[str],
    width_inches: float = DEFAULT_SLIDE_WIDTH_IN,
    height_inches: float = DEFAULT_SLIDE_HEIGHT_IN,
    must_exist: bool = False,
) -> pptx.presentation.Presentation:
    """Open an existing PPTX or initialize a blank widescreen Presentation."""
    target = Path(ppt_path)
    if target.is_file():
        return pptx.Presentation(str(target))
    if must_exist:
        raise FileNotFoundError(f"Presentation file not found: '{target}'")
    prs = pptx.Presentation()
    prs.slide_width = Inches(width_inches)
    prs.slide_height = Inches(height_inches)
    return prs


def get_blank_layout(prs: pptx.presentation.Presentation):
    """Select the blank slide layout safely regardless of template layout count."""
    for layout in prs.slide_layouts:
        if "blank" in (layout.name or "").lower():
            return layout
    if len(prs.slide_layouts) > 6:
        return prs.slide_layouts[6]
    return prs.slide_layouts[-1]


def ensure_slide(prs: pptx.presentation.Presentation, slide_number: int):
    """Ensure presentation has at least slide_number slides and return the 1-based target slide."""
    if slide_number < 1:
        raise ValueError(f"slideNumber must be >= 1, got {slide_number}")
    blank = get_blank_layout(prs)
    while len(prs.slides) < slide_number:
        prs.slides.add_slide(blank)
    return prs.slides[slide_number - 1]
