"""Make the public source download from an explicit allowlist."""
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

root = Path(__file__).resolve().parents[2]
web = root / "web"
files = [
    root / "LICENSE", root / "README.md", root / "requirements.txt",
    root / "docs" / "findings.md", root / "docs" / "journey_weight_validation.md",
    web / "package.json", web / "pnpm-lock.yaml", web / "pnpm-workspace.yaml",
    web / "index.html", web / "tsconfig.json", web / "vite.config.js",
    web / "public" / "data" / "mobility.json",
    web / "public" / "data" / "mode-analysis.json",
    web / "public" / "data" / "cms-zones.geojson",
    web / "public" / "data" / "geography-published.json",
    web / "public" / "data" / "geography-linked.json",
]
for name, extension in {"src": ("*.ts", "*.tsx", "*.css"), "scripts": ("*.py",), "tests": ("*.mjs",)}.items():
    for pattern in extension:
        files.extend((web / name).glob(pattern))
target = web / "public" / "source.zip"
with ZipFile(target, "w", ZIP_DEFLATED, compresslevel=9) as archive:
    for path in sorted(files):
        archive.write(path, path.relative_to(root).as_posix())
print(f"Wrote {target.relative_to(root)} with frontend source and aggregate data.")
