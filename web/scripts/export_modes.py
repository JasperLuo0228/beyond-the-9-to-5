"""Publish mode aggregates from the validated frames, without trip-level records."""
import json

import numpy as np

from export_data import DAYS, MODES
from export_geography import DEST, MAPPED, MIN_FLOW, MIN_ZONE, make_units, serialize

METRICS = {
    "duration": ("duration_seconds", "flag_duration", 60, [0, 5, 10, 20, 30, 45, 60, 90]),
    "distance": ("distance_miles", "flag_distance", 1, [0, .25, .5, 1, 2, 5, 10, 20]),
}


def snapshot(frame):
    return [len(frame), float(frame.weight.sum()), int(frame.person_id.nunique())]


def release_partition(mode_cells):
    """Hide positive cells below threshold and prevent a single residual disclosure."""
    hidden = [i for i, cell in enumerate(mode_cells) if 0 < cell[2] < MIN_FLOW]
    if len(hidden) == 1:
        eligible = [i for i, cell in enumerate(mode_cells) if cell[2] >= MIN_FLOW]
        if eligible:
            hidden.append(min(eligible, key=lambda i: mode_cells[i][0]))
    return [None if i in hidden else cell for i, cell in enumerate(mode_cells)]


def zone_modes(sample, by_hour):
    fields = ["origin", "hour"] if by_hour else ["origin"]
    output = {}
    for key, zone in sample.loc[sample.origin.isin(MAPPED)].groupby(fields[0] if len(fields) == 1 else fields):
        total = snapshot(zone)
        if total[2] < MIN_ZONE:
            continue
        modes = [snapshot(zone.loc[zone.mode_index.eq(i)]) for i in range(len(MODES))]
        assert int(sum(cell[0] for cell in modes)) == total[0]
        assert np.isclose(sum(cell[1] for cell in modes), total[1])
        code = "/".join(map(str, map(int, key))) if by_hour else str(int(key))
        output[code] = [total, release_partition(modes)]
    return output


def distributions(sample, metric):
    field, flag, divisor, breaks = METRICS[metric]
    results = []
    for i in range(len(MODES)):
        mode = sample.loc[sample.mode_index.eq(i)]
        measured = mode[field] / divisor
        missing = ~np.isfinite(measured) | measured.lt(0)
        flagged = ~missing & mode[flag].eq(1)
        kept = mode.loc[~(missing | flagged)]
        bins = np.searchsorted(breaks, measured.loc[kept.index], side="right") - 1
        totals = [snapshot(kept.loc[bins == k]) for k in range(len(breaks))]
        total = snapshot(kept)
        assert sum(cell[0] for cell in totals) == total[0]
        assert np.isclose(sum(cell[1] for cell in totals), total[1])
        assert total[0] + missing.sum() + flagged.sum() == len(mode)
        results.append({"all": snapshot(mode), "valid": total,
                        "missing": snapshot(mode.loc[missing]), "flagged": snapshot(mode.loc[flagged]),
                        "bins": release_partition(totals) if total[2] >= MIN_ZONE else [None] * len(breaks)})
    return results


def main():
    units = make_units()
    mobility = json.loads((DEST / "mobility.json").read_text(encoding="utf-8"))
    output = {"breaks": {name: settings[-1] for name, settings in METRICS.items()},
              "distribution": {}, "zones": {}, "storyZones": {}}
    for unit, frame in units.items():
        output["zones"][unit] = {}
        for day in DAYS:
            sample = frame if day == "All" else frame.loc[frame.day_type.eq(day)]
            output["zones"][unit][day] = zone_modes(sample, by_hour=False)
            if unit == "published":
                output["distribution"][day] = {name: distributions(sample, name) for name in METRICS}
                output["storyZones"][day] = [
                    zone_modes(sample if i == 0 else sample.loc[sample.employment.eq(group)], by_hour=True)
                    for i, group in enumerate(mobility["employment"])
                ]

    # The official report is a main-mode table for travel with both ends in NYC.
    # These are explicit public-release comparisons, not reconstructions of an unpublished DOT specification.
    for label, sample, mode in [
        ("Published rows, both ends mapped", units["published"].query("mapped"), "mode_type"),
        ("Linked starts, both ends mapped, unweighted", units["linked"].query("mapped"), "primary_mode_type"),
    ]:
        total = sample.weight.sum()
        buckets = {"Walk": [1], "Transit": [13], "Bike/micromobility": [2, 4],
                   "Car-family proxy": [5, 6, 8, 9], "Other known": [7, 10, 11, 12, 14], "Unknown": [995]}
        weights = {name: sample.loc[sample[mode].isin(codes), "weight"].sum()
                   for name, codes in buckets.items() if name != "Unknown"}
        weights["Unknown"] = sample.loc[sample.mode_index.eq(len(MODES) - 1), "weight"].sum()
        assert np.isclose(sum(weights.values()), total)
        result = {name: round(float(100 * mass / total), 3) for name, mass in weights.items()}
        print(label, len(sample), result)
    serialize("mode-analysis.json", output)


if __name__ == "__main__":
    main()
