"""Fetch and verify public inputs for notebooks 02–03 and the map exporter."""
import csv
import hashlib
import json
import shutil
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urlencode
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
MANIFEST = ROOT / "outputs/tables/journey_weight_validation/snapshot_manifest.csv"
PORTAL = "https://data.cityofnewyork.us"
BOUNDARY_SHA = "0dd368551cf8f05d5106829a642bf8ffc2a736a54c0f1f301196148925f33d57"


def csv_url(dataset, columns=None, limit=50000, offset=0):
    query = {"$order": ":id", "$limit": limit, "$offset": offset}
    if columns:
        query["$select"] = columns
    return f"{PORTAL}/resource/{dataset}.csv?{urlencode(query)}"


SOURCES = {
    **{f"trip-{offset}.csv": csv_url("wgnh-qwsg", limit=40000, offset=offset)
       for offset in (0, 40000, 80000)},
    "person.csv": csv_url("i2im-iqtt"),
    "household-diary.csv": csv_url("5mb3-padx", "hh_id,diary_platform,num_days_complete"),
    "day-weights.csv": csv_url("naav-ygga", "hh_id,person_id,day_id,day_num,travel_date,"
                               "day_weight_citywide,day_weight_zonal"),
    "cms-zones.geojson": f"{PORTAL}/resource/sx7h-iavd.geojson",
    "cms-zones-meta.json": f"{PORTAL}/api/views/sx7h-iavd.json",
    "cms-zone-map-meta.json": f"{PORTAL}/api/views/4xfb-z29j.json",
}


def verify(path, manifest):
    if path.suffix == ".json":
        metadata = json.loads(path.read_bytes())
        if path.name == "cms-zone-map-meta.json":
            if metadata["id"] != "4xfb-z29j" or metadata["modifyingViewUid"] != "sx7h-iavd":
                raise ValueError("survey map references a different boundary dataset")
        elif metadata["id"] != "sx7h-iavd":
            raise ValueError("unexpected boundary dataset")
        return

    if path.suffix == ".csv":
        record = manifest[path.name]
        with path.open(encoding="utf-8-sig", newline="") as source:
            rows = csv.reader(source)
            fields = set(next(rows, []))
            required = {"hh_id"}
            if path.name.startswith("trip-"):
                required.update(["trip_id", "person_id", "trip_weight_citywide", "mode_type"])
            elif path.name == "person.csv":
                required.update(["person_id", "employment"])
            elif path.name == "day-weights.csv":
                required.update(["person_id", "day_num", "day_weight_citywide"])
            if not required <= fields:
                raise ValueError(f"missing fields {sorted(required - fields)}")
            count = sum(1 for _ in rows)
        if count != int(float(record["data_rows"])):
            raise ValueError(f"expected {record['data_rows']} rows, found {count}")
        expected = record["sha256"]
    else:
        expected = BOUNDARY_SHA
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    if digest != expected:
        raise ValueError(f"SHA-256 differs from the study snapshot ({digest})")


def main():
    with MANIFEST.open(encoding="utf-8-sig") as source:
        manifest = {row["file"]: row for row in csv.DictReader(source)}
    RAW.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=RAW) as temp:
        for name, url in SOURCES.items():
            target = RAW / name
            try:
                if target.exists():
                    verify(target, manifest)
                else:
                    staged = Path(temp) / name
                    request = Request(url, headers={"User-Agent": "Beyond-the-9-to-5/1.0"})
                    with urlopen(request, timeout=120) as response, staged.open("wb") as output:
                        shutil.copyfileobj(response, output)
                    verify(staged, manifest)
                    # A concurrent run may already have installed this file.
                    try:
                        target.hardlink_to(staged)
                    except FileExistsError:
                        verify(target, manifest)
            except (OSError, ValueError, KeyError, EOFError) as error:
                sys.exit(f"{name}: {error}. Existing inputs were preserved. "
                         "Check the source or restore the matching snapshot. See docs/development.md.")
            print(f"Verified {name}", flush=True)


if __name__ == "__main__":
    main()
