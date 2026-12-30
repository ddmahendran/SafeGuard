"""
Packages the complete SafeGuard project into a single clean ZIP archive
at dist_export/SafeGuard.zip, excluding generated/secret/dependency folders.
"""

from pathlib import Path
import zipfile

EXCLUDE_DIRS = {
    "node_modules",
    "dist",
    "dist_export",
    ".git",
    "data",
    "__pycache__",
    ".pytest_cache",
    ".venv",
    "venv",
}

EXCLUDE_FILES = {
    ".env",
    "safeguard.sqlite",
    "safeguard.sqlite-shm",
    "safeguard.sqlite-wal",
}


def main() -> None:
    root = Path(__file__).resolve().parent.parent
    out_dir = root / "dist_export"
    out_dir.mkdir(parents=True, exist_ok=True)
    zip_path = out_dir / "SafeGuard.zip"

    file_count = 0
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for item in sorted(root.rglob("*")):
            rel = item.relative_to(root)
            if any(part in EXCLUDE_DIRS for part in rel.parts):
                continue
            if item.is_dir():
                continue
            if item.name in EXCLUDE_FILES or item.suffix in {".sqlite", ".sqlite-wal", ".sqlite-shm"}:
                continue
            zf.write(item, arcname=str(Path("SafeGuard") / rel))
            file_count += 1

    size_kb = zip_path.stat().st_size / 1024
    print(f"Created {zip_path} ({file_count} files, {size_kb:.1f} KB)")


if __name__ == "__main__":
    main()
