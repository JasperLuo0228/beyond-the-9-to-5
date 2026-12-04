"""Attach 2024 CMS geography and publish privacy-screened map frames."""
import hashlib
import json

import numpy as np
import pandas as pd
from shapely import coverage_is_valid, coverage_simplify, orient_polygons
from shapely.geometry import mapping, shape

from export_data import DAYS, EMPLOYMENT, HOURS, MODES, ROOT, WINDOWS, prepare


RAW = ROOT / "data" / "raw"
DEST = ROOT / "web" / "public" / "data"
NAMES = ("Northern Bronx", "Southern Bronx", "Inner Brooklyn", "Outer Brooklyn", "Inner Queens",
         "Middle Queens", "Outer Queens", "Manhattan Core", "Upper Manhattan", "Staten Island", "JFK", "LGA")
SHORT = ("North Bronx", "South Bronx", "Inner Brooklyn", "Outer Brooklyn", "Inner Queens", "Middle Queens",
         "Outer Queens", "Manhattan Core", "Upper Manhattan", "Staten Island", "JFK", "LGA")
MAPPED = tuple(range(1, 13))
MIN_FLOW = 5
MIN_ZONE = 30
MORNING = WINDOWS["standard"][0]
AFTERNOON = WINDOWS["standard"][1]
MIDDAY = list(range(10, 16))
OFF = set(HOURS) - set(MORNING + AFTERNOON)
BOUNDARY_SHA = "0dd368551cf8f05d5106829a642bf8ffc2a736a54c0f1f301196148925f33d57"
GROUPS = ("All employment groups", *EMPLOYMENT, "Missing/unknown")
FIELDS = ["trip_id", "linked_trip_id", "leg_num", "n_legs", "o_cms_zone", "d_cms_zone", "o_in_region",
          "d_in_region", "o_purpose_category", "d_purpose_category", "transit_quality_flag"]


def serialize(name, value):
    target = DEST / name
    temporary = target.with_suffix(".tmp")
    temporary.write_text(json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":")),
                         encoding="utf-8")
    temporary.replace(target)


def boundary():
    source = (RAW / "cms-zones.geojson").read_bytes()
    assert hashlib.sha256(source).hexdigest() == BOUNDARY_SHA
    meta = json.loads((RAW / "cms-zones-meta.json").read_text(encoding="utf-8"))
    map_meta = json.loads((RAW / "cms-zone-map-meta.json").read_text(encoding="utf-8"))
    assert meta["id"] == "sx7h-iavd" and map_meta["id"] == "4xfb-z29j"
    assert map_meta["modifyingViewUid"] == meta["id"]
    assert meta["metadata"]["custom_fields"]["Update"]["Data Change Frequency"] == "The survey zones do not change"
    source_features = json.loads(source)["features"]
    by_name = {item["properties"]["cms_zone"]: shape(item["geometry"]) for item in source_features}
    assert len(source_features) == len(NAMES) and set(by_name) == set(NAMES)
    original = [by_name[name] for name in NAMES]
    assert all(g.is_valid and not g.is_empty for g in original)
    # Simplify common boundaries together where the source forms a valid coverage.
    if coverage_is_valid(original):
        simplified = list(coverage_simplify(original, .00034))
        method = "coverage-preserving simplification at 0.00034 degrees"
    else:
        # The source contains overlapping boundaries. Preserve each polygon's topology.
        simplified = []
        for geometry in original:
            candidate = geometry.simplify(.00018, preserve_topology=True)
            if geometry.symmetric_difference(candidate).area / geometry.area >= .01:
                candidate = geometry.simplify(.00009, preserve_topology=True)
            simplified.append(candidate)
        assert all(a.symmetric_difference(b).area / a.area < .01 for a, b in zip(original, simplified))
        method = "topology-preserving rendering simplification, up to 0.00018 degrees and less than 1% area difference per zone"
    features = []
    for code, name, short, geometry in zip(MAPPED, NAMES, SHORT, simplified):
        assert geometry.is_valid and not geometry.is_empty
        parts = geometry.geoms if geometry.geom_type == "MultiPolygon" else [geometry]
        point = max(parts, key=lambda part: part.area).representative_point()
        assert by_name[name].covers(point)
        features.append({"type": "Feature", "properties": {
            "id": code, "name": name, "short": short, "anchor": [point.x, point.y],
        }, "geometry": mapping(orient_polygons(geometry, exterior_cw=True))})
    return {"type": "FeatureCollection", "features": features, "source": {
        "dataset": meta["id"], "map": map_meta["id"], "sha256": BOUNDARY_SHA, "method": method,
    }}


def make_units():
    manifest = pd.read_csv(ROOT / "outputs/tables/journey_weight_validation/snapshot_manifest.csv").set_index("file")
    pages = []
    for name in ("trip-0.csv", "trip-40000.csv", "trip-80000.csv"):
        source = RAW / name
        assert hashlib.sha256(source.read_bytes()).hexdigest() == manifest.loc[name, "sha256"], name
        pages.append(pd.read_csv(source, usecols=FIELDS))
    trip = pd.concat(pages, ignore_index=True)
    assert trip.trip_id.is_unique and not trip.duplicated(["linked_trip_id", "leg_num"]).any()
    assert len(trip) == 115920
    for side in ("o", "d"):
        code, region = trip[f"{side}_cms_zone"], trip[f"{side}_in_region"]
        assert set(code.dropna().unique()) == set(MAPPED) | {13}, (side, code.unique())
        assert region[code.isin(MAPPED)].eq(1).all() and region[code.eq(13)].eq(0).all()
    published = prepare("published_records", "mode_type", 109464, 3349)
    linked = prepare("linked_journeys", "primary_mode_type", 75210, 3360)
    published = published.merge(trip[FIELDS].drop(columns=[
        "linked_trip_id", "leg_num", "n_legs", "transit_quality_flag", "o_purpose_category", "d_purpose_category",
    ]), on="trip_id", how="left", validate="one_to_one", indicator=True)
    assert published._merge.eq("both").all() and len(published) == 109464
    published = published.assign(
        origin=published.o_cms_zone, destination=published.d_cms_zone, weight=published.trip_weight_citywide,
        synthetic_origin=published.synthetic_component, synthetic_destination=published.synthetic_component,
        transfer_origin=published.o_purpose_category.eq(11), transfer_destination=published.d_purpose_category.eq(11),
    )
    ordered = trip.sort_values(["linked_trip_id", "leg_num"])
    first = ordered.drop_duplicates("linked_trip_id").set_index("linked_trip_id")
    last = ordered.drop_duplicates("linked_trip_id", keep="last").set_index("linked_trip_id")
    assert first.leg_num.eq(1).all() and last.leg_num.eq(last.n_legs).all()
    endpoints = pd.DataFrame({
        "origin": first.o_cms_zone, "destination": last.d_cms_zone,
        "synthetic_origin": first.transit_quality_flag.isin([1, 2]),
        "synthetic_destination": last.transit_quality_flag.isin([1, 2]),
        "transfer_origin": first.o_purpose_category.eq(11), "transfer_destination": last.d_purpose_category.eq(11),
    })
    linked = linked.merge(endpoints, on="linked_trip_id", how="left", validate="one_to_one", indicator=True)
    assert linked._merge.eq("both").all() and len(linked) == 75210
    assert linked.departure_leg_num.eq(1).all()
    assert linked.synthetic_departure.eq(linked.synthetic_origin).all()
    assert linked.terminal_purpose_is_transfer.eq(linked.transfer_destination).all()
    linked["weight"] = 1.0

    output = {"published": published, "linked": linked}
    original = json.loads((DEST / "mobility.json").read_text(encoding="utf-8"))
    for unit, frame in output.items():
        assert np.isfinite(frame.weight).all() and frame.weight.gt(0).all()
        frame["mapped"] = frame.origin.isin(MAPPED) & frame.destination.isin(MAPPED)
        frame["within"] = frame.mapped & frame.origin.eq(frame.destination)
        frame["cross"] = frame.mapped & frame.origin.ne(frame.destination)
        frame["outside"] = frame.origin.eq(13) | frame.destination.eq(13)
        frame["unknown"] = ~(frame.mapped | frame.outside)
        assert frame[["within", "cross", "outside", "unknown"]].sum(axis=1).eq(1).all()
        frame["synthetic"] = frame.synthetic_origin | frame.synthetic_destination
        frame["transfer"] = frame.transfer_origin | frame.transfer_destination
        for day in DAYS:
            base = frame if day == "All" else frame.loc[frame.day_type.eq(day)]
            expected = original[unit][day]["overall"]
            assert base.person_id.nunique() == expected["people"]
            np.testing.assert_array_equal(base.groupby("hour").size().reindex(HOURS, fill_value=0), expected["counts"])
            np.testing.assert_allclose(base.groupby("hour").weight.sum().reindex(HOURS, fill_value=0), expected["mass"])
    return output


def ledger(frame):
    names = ["within", "cross", "outside", "unknown"]
    counts = [int(frame[name].sum()) for name in names]
    masses = [float(frame.loc[frame[name], "weight"].sum()) for name in names]
    assert len(frame) == sum(counts) and np.isclose(frame.weight.sum(), sum(masses))
    return [len(frame), float(frame.weight.sum()), int(frame.person_id.nunique()), *counts, *masses,
            int(frame.synthetic.sum()), int(frame.transfer.sum())]


def released(frame, keys):
    mapped = frame.loc[frame.mapped]
    return mapped.groupby(keys, sort=True).agg(n=("weight", "size"), mass=("weight", "sum"),
                                               people=("person_id", "nunique")).query("people >= @MIN_FLOW")


def period(frame, hours):
    sample = frame.loc[frame.hour.isin(hours)]
    arcs = [[int(o), int(d), int(row.n), float(row.mass), int(row.people), int(row.people)]
            for (o, d), row in released(sample, ["origin", "destination"]).iterrows()]
    total = ledger(sample)
    assert sum(a[2] for a in arcs) <= total[3] + total[4]
    return [total, arcs]


def prepare_profile(frame, periods=False):
    cut = released(frame, ["hour", "origin", "destination"])
    visible = frame.merge(cut.reset_index()[["hour", "origin", "destination"]], validate="many_to_one",
                          on=["hour", "origin", "destination"], how="inner")
    # First appearance per pair makes cumulative people additive without counting repeat respondents twice.
    pair_first = visible.groupby(["origin", "destination", "person_id"]).hour.min().reset_index()
    new_pairs = pair_first.groupby(["hour", "origin", "destination"]).size()
    first_hours = frame.groupby("person_id").hour.min()
    cumulative_people = np.cumsum(np.bincount(first_hours, minlength=24)).tolist()
    assert cumulative_people[-1] == frame.person_id.nunique()
    empty = frame.iloc[:0]
    grouped = dict(tuple(frame.groupby("hour")))
    frames = []
    seen = {}
    by_hour = {}
    for (hour, origin, destination), row in cut.iterrows():
        connection = (origin, destination)
        seen[connection] = seen.get(connection, 0) + int(new_pairs.get((hour, origin, destination), 0))
        by_hour.setdefault(hour, []).append([int(origin), int(destination), int(row.n), float(row.mass),
                                             int(row.people), seen[connection]])
    for hour in HOURS:
        total = ledger(grouped.get(hour, empty))
        displayed = by_hour.get(hour, [])
        assert sum(arc[2] for arc in displayed) <= total[3] + total[4]
        assert sum(arc[3] for arc in displayed) <= total[7] + total[8] + 1e-6
        frames.append([total, displayed])
    last_pairs = visible.groupby(["origin", "destination"]).person_id.nunique().to_dict()
    assert seen == last_pairs and sum(row[0][0] for row in frames) == len(frame)
    zones = {}
    for region, sample in frame.loc[frame.origin.isin(MAPPED)].groupby("origin"):
        people = sample.person_id.nunique()
        if people < MIN_ZONE:
            continue
        zones[int(region)] = [len(sample), float(sample.weight.sum()), int(people), int(sample.mapped.sum()),
                              float(sample.loc[sample.hour.isin(OFF), "weight"].sum()),
                              float(sample.loc[sample.hour.isin(MORNING), "weight"].sum()),
                              float(sample.loc[sample.hour.isin(AFTERNOON), "weight"].sum())]
        assert np.isclose(sum(zones[int(region)][4:]), sample.weight.sum())
    result = {"hours": frames, "cumulativePeople": cumulative_people, "whole": ledger(frame), "zones": zones}
    if periods:
        result["periods"] = {"morning": period(frame, MORNING), "midday": period(frame, MIDDAY)}
    return result


def findings(units):
    p = units["published"]
    l = units["linked"]
    weekday = p.loc[p.day_type.eq("Weekday")]
    weekend = p.loc[p.day_type.eq("Weekend")]
    morning = p.loc[p.hour.isin(MORNING)]
    midday = p.loc[p.hour.isin(MIDDAY)]
    full = weekday.loc[weekday.employment.eq("Full-time")]
    non = weekday.loc[weekday.employment.eq("Not employed, not seeking")]
    contrast = [
        ("Weekday and weekend", "Cross-zone share", weekday, weekend, "Weekday", "Weekend", "cross"),
        ("Morning and midday", "Manhattan Core origin share", morning, midday, "Morning rush", "Midday", "core"),
        ("Weekday employment", "Cross-zone share", full, non, "Full-time", "Not employed, not seeking", "cross"),
    ]
    output = []
    for title, metric, left, right, a, b, kind in contrast:
        def summarize(frame, label):
            mask = frame.cross if kind == "cross" else frame.origin.eq(8)
            assert frame.loc[mask].person_id.nunique() >= MIN_ZONE
            return {"label": label, "pct": float(100 * frame.loc[mask, "weight"].sum() / frame.weight.sum()),
                    "people": int(frame.person_id.nunique()), "n": len(frame)}
        output.append({"title": title, "metric": metric, "groups": [summarize(left, a), summarize(right, b)]})
    print("Coverage", {name: ledger(frame) for name, frame in units.items()})
    print("Findings", output)
    print("Linked provenance", int(l.synthetic_origin.sum()), int(l.synthetic_destination.sum()),
          int(l.transfer_origin.sum()), int(l.transfer_destination.sum()))
    return output


def main():
    DEST.mkdir(parents=True, exist_ok=True)
    geo = boundary()
    units = make_units()
    geo["screen"] = {"flows": MIN_FLOW, "zones": MIN_ZONE}
    geo["findings"] = findings(units)
    serialize("cms-zones.geojson", geo)
    for name, frame in units.items():
        profiles = {}
        max_count = {"hour": 1, "cumulative": 1, "period": 1}
        for day in DAYS:
            current = frame if day == "All" else frame.loc[frame.day_type.eq(day)]
            profiles[day] = {}
            for mode in [-1, *range(len(MODES))]:
                selection = current if mode == -1 else current.loc[current.mode_index.eq(mode)]
                for idx, group in enumerate(GROUPS):
                    sample = selection if idx == 0 else selection.loc[selection.employment.eq(group)]
                    # Include true empty profiles so the frontend can distinguish empty samples from load errors.
                    result = prepare_profile(sample, periods=mode == -1 and idx == 0)
                    profiles[day][f"{mode}/{idx}"] = result
                    if mode == -1 and idx == 0:
                        connection_counts = {}
                        for _, rows in result["hours"]:
                            for origin, dest, n, *_ in rows:
                                max_count["hour"] = max(max_count["hour"], n)
                                connection_counts[origin, dest] = connection_counts.get((origin, dest), 0) + n
                        max_count["cumulative"] = max(max_count["cumulative"], max(connection_counts.values(), default=1))
                        for _, rows in result["periods"].values():
                            max_count["period"] = max(max_count["period"], max((r[2] for r in rows), default=1))
        serialize(f"geography-{name}.json", {"profiles": profiles, "employment": GROUPS, "scales": max_count})
    print("Verified boundary names, endpoint keys, sample/weight reconciliation, coverage and cumulative respondent unions.")


if __name__ == "__main__":
    main()
