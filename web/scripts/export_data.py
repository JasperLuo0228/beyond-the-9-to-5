"""Export only aggregate, validated CMS results for the static frontend."""

import json
from pathlib import Path

import numpy as np
import pandas as pd


ROOT = Path(__file__).resolve().parents[2]
PUBLIC = ROOT / "web" / "public" / "data" / "mobility.json"
DAYS = ("All", "Weekday", "Weekend")
MODES = {
    "Walking": (1,),
    "Cycling / micromobility": (2, 4),
    "Public transit": (13,),
    "Private vehicle": (8, 9),
    "Ridehailing / taxi": (5, 6),
    "Other known modes": (7, 10, 11, 12, 14),
    "Unknown": (995,),
}
EMPLOYMENT = (
    "Full-time", "Part-time", "Self-employed", "Not employed, not seeking",
    "Unemployed, seeking", "Employed, currently on leave", "Unpaid volunteer or intern",
)
WINDOWS = {
    "standard": (list(range(7, 10)), list(range(16, 19))),
    "expanded": (list(range(6, 10)), list(range(15, 19))),
    "narrow": (list(range(7, 9)), list(range(16, 18))),
}
HOURS = np.arange(24)
MODE_NAMES = list(MODES)
MODE_LOOKUP = {code: i for i, codes in enumerate(MODES.values()) for code in codes}
ALL_MASK = (1 << len(MODES)) - 1


def prepare(name, mode_column, expected_rows, expected_people):
    frame = pd.read_parquet(ROOT / "data" / "processed" / f"{name}.parquet")
    assert len(frame) == expected_rows and frame.person_id.nunique() == expected_people
    assert frame.departure_hour.between(0, 23).all()
    assert frame.day_type.eq(np.where(frame.departure_et.dt.dayofweek < 5, "Weekday", "Weekend")).all()
    frame["hour"] = frame.departure_hour.astype(int)
    frame["mode_index"] = frame[mode_column].map(MODE_LOOKUP).fillna(len(MODES) - 1).astype(int)
    frame["employment"] = frame.employment_group.fillna("Missing/unknown")
    return frame


def profile(frame, weights):
    """Counts are computed on the complete selected frame, not added across modes."""
    return {
        "mass": np.bincount(frame.hour, weights=weights, minlength=24).tolist(),
        "counts": np.bincount(frame.hour, minlength=24).tolist(),
        "people": int(frame.person_id.nunique()),
        "hourlyPeople": frame.groupby("hour").person_id.nunique().reindex(HOURS, fill_value=0).tolist(),
    }


def filter_cube(frame, weight_column):
    key = frame.mode_index * 24 + frame.hour
    mass = np.bincount(key, weights=frame[weight_column], minlength=len(MODES) * 24)
    count = np.bincount(key, minlength=len(MODES) * 24)
    people_modes = frame[["person_id", "mode_index"]].drop_duplicates()
    person_masks = (2 ** people_modes.mode_index).groupby(people_modes.person_id).sum()
    mask_counts = np.bincount(person_masks, minlength=ALL_MASK + 1)
    masks = np.arange(ALL_MASK + 1)
    people = [int(mask_counts[(masks & chosen) != 0].sum()) for chosen in masks]
    assert people[ALL_MASK] == frame.person_id.nunique()
    for i in range(len(MODES)):
        assert people[1 << i] == frame.loc[frame.mode_index.eq(i), "person_id"].nunique()
    for combination in (0b0000101, 0b1010010, 0b1111110):
        selected = [i for i in range(len(MODES)) if combination & (1 << i)]
        assert people[combination] == frame.loc[frame.mode_index.isin(selected), "person_id"].nunique()
    return {"mass": mass.reshape(-1, 24).tolist(), "counts": count.reshape(-1, 24).tolist(),
            "peopleByMask": people}


def select_mode_profile(cube, mask):
    selected = [i for i in range(len(MODES)) if mask & (1 << i)]
    return {
        "mass": np.array(cube["mass"])[selected].sum(axis=0).tolist(),
        "counts": np.array(cube["counts"])[selected].sum(axis=0).tolist(),
        "people": cube["peopleByMask"][mask],
    }


def share(values, hours):
    values = np.asarray(values)
    denominator = values.sum()
    return 100 * float(values[hours].sum()) / denominator if denominator else None


def validate_profile(found, row, hours=None):
    mass = np.asarray(found["mass"])
    count = np.asarray(found["counts"])
    assert int(count.sum()) == row.denominator_observations
    assert found["people"] == row.denominator_respondents
    assert np.isclose(mass.sum(), row.denominator_mass, rtol=1e-11, atol=1e-8)
    if hours is not None:
        np.testing.assert_allclose(mass * 100 / mass.sum(), hours.share_pct, rtol=1e-11, atol=1e-9)
        np.testing.assert_array_equal(count, hours.numerator_observations)
        if "hourlyPeople" in found:
            np.testing.assert_array_equal(found["hourlyPeople"], hours.numerator_respondents)
    am, pm = WINDOWS["standard"]
    off = [h for h in HOURS if h not in am + pm]
    for field, selected in [("off_peak_pct", off), ("midday_share_pct", list(range(10, 16)))]:
        assert np.isclose(share(mass, selected), row[field], rtol=1e-11, atol=1e-9)


def scenario_keys(table, scenario):
    selected = table.loc[table.scenario.eq(scenario)].copy()
    columns = ["breakdown", "day_type", "mode_group", "employment_group"]
    period = selected.loc[selected.metric.eq("period_summary") & selected.window.eq("standard")]
    hourly = selected.loc[selected.metric.eq("hour_given_group")]
    return period.set_index(columns), hourly.sort_values("hour_et").groupby(columns)


def build_unit(frame, weight_column, employment, table, scenario):
    period_ref, hourly_ref = scenario_keys(table, scenario)
    days = {}
    for day in DAYS:
        sample = frame if day == "All" else frame.loc[frame.day_type.eq(day)]
        whole = profile(sample, sample[weight_column])
        modes = [profile(mode, mode[weight_column]) for i in range(len(MODES))
                 for mode in [sample.loc[sample.mode_index.eq(i)]]]
        filters = {}
        for group in employment:
            part = sample if group == "All employment groups" else sample.loc[sample.employment.eq(group)]
            filters[group] = filter_cube(part, weight_column)
        key = ("Overall" if day == "All" else "Day type", day, "All", "All")
        validate_profile(whole, period_ref.loc[key], hourly_ref.get_group(key))
        for i, (mode, mode_profile) in enumerate(zip(MODE_NAMES, modes)):
            key = ("Mode", day, mode, "All")
            validate_profile(mode_profile, period_ref.loc[key], hourly_ref.get_group(key))
            np.testing.assert_allclose(select_mode_profile(filters["All employment groups"], 1 << i)["mass"],
                                       mode_profile["mass"])
        for group in employment[1:]:
            key = ("Employment", day, "All", group)
            if key in period_ref.index:
                validate_profile(select_mode_profile(filters[group], ALL_MASK),
                                 period_ref.loc[key], hourly_ref.get_group(key))
            for mode in ("Walking", "Public transit", "Private vehicle"):
                key = ("Employment within major mode", day, mode, group)
                if key in period_ref.index:
                    validate_profile(select_mode_profile(filters[group], 1 << MODE_NAMES.index(mode)),
                                     period_ref.loc[key], hourly_ref.get_group(key))

        # Reconcile the second conditioning directly with the approved composition.
        reference = table.loc[table.scenario.eq(scenario) & table.metric.eq("mode_given_hour")
                              & table.day_type.eq(day)]
        denom = np.asarray(whole["mass"])
        for mode, mode_profile in zip(MODE_NAMES, modes):
            expected = reference.loc[reference.mode_group.eq(mode)].sort_values("hour_et")
            np.testing.assert_allclose(np.asarray(mode_profile["mass"]) * 100 / denom, expected.share_pct)
            np.testing.assert_array_equal(mode_profile["counts"], expected.numerator_observations)
            np.testing.assert_array_equal(mode_profile["hourlyPeople"], expected.numerator_respondents)
        days[day] = {"overall": whole, "modes": modes, "filters": filters}
    return days


def build_sensitivity(published, linked, table):
    weighted = "trip_weight_citywide"
    candidate = "sensitivity_first_component_trip_weight_citywide"
    scenarios = [
        ("Official Trip weights", "published_official", "standard", published, weighted),
        ("Exclude synthetic records", "published_no_synthetic", "standard",
         published.loc[~published.synthetic_component], weighted),
        ("Linked journeys · unweighted", "linked_sample", "standard", linked, "unit"),
        ("Linked journeys · candidate weight", "linked_first_weight", "standard",
         linked.loc[linked[candidate].gt(0)], candidate),
        ("Expanded rush windows", "published_official", "expanded", published, weighted),
        ("Narrow rush windows", "published_official", "narrow", published, weighted),
    ]
    definitions = [
        ("Weekend minus weekday", "Day type", "day_type", "Weekend", "Weekday"),
        ("Walking minus public transit", "Mode", "mode_group", "Walking", "Public transit"),
        ("Not employed, not seeking minus full-time", "Employment", "employment_group",
         "Not employed, not seeking", "Full-time"),
    ]
    output = []
    for label, scenario, window, frame, weights in scenarios:
        am, pm = WINDOWS[window]
        off = [h for h in HOURS if h not in am + pm]
        reference = table.loc[table.scenario.eq(scenario) & table.window.eq(window)
                              & table.metric.eq("period_summary")]
        gaps = []
        for _, breakdown, field, left, right in definitions:
            values = []
            for category in (left, right):
                match = frame.mode_index.eq(MODE_NAMES.index(category)) if field == "mode_group" else frame[
                    "employment" if field == "employment_group" else field].eq(category)
                subset = frame.loc[match]
                result = share(profile(subset, subset[weights])["mass"], off)
                expected = reference.loc[reference.breakdown.eq(breakdown) & reference[field].eq(category)]
                if field != "day_type":
                    expected = expected.loc[expected.day_type.eq("All")]
                assert len(expected) == 1 and np.isclose(result, expected.off_peak_pct.iloc[0])
                values.append(result)
            gaps.append(values[0] - values[1])
        output.append({"label": label, "scenario": scenario, "window": window, "gaps": gaps})
    return {"contrasts": [definition[0] for definition in definitions], "scenarios": output}


def main():
    published = prepare("published_records", "mode_type", 109464, 3349)
    linked = prepare("linked_journeys", "primary_mode_type", 75210, 3360)
    linked["unit"] = 1
    employment = ["All employment groups", *EMPLOYMENT]
    if set(published.employment).union(linked.employment) - set(EMPLOYMENT):
        employment.append("Missing/unknown")
    table = pd.read_csv(ROOT / "outputs" / "tables" / "final_results.csv", low_memory=False)
    data = {
        "modes": [{"label": label, "codes": list(codes)} for label, codes in MODES.items()],
        "employment": employment,
        "windows": {name: {"am": am, "pm": pm} for name, (am, pm) in WINDOWS.items()},
        "published": build_unit(published, "trip_weight_citywide", employment, table, "published_official"),
        "linked": build_unit(linked, "unit", employment, table, "linked_sample"),
        "sensitivity": build_sensitivity(published, linked, table),
    }
    PUBLIC.parent.mkdir(parents=True, exist_ok=True)
    staging = PUBLIC.with_suffix(".tmp")
    staging.write_text(json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(",", ":")),
                       encoding="utf-8")
    staging.replace(PUBLIC)
    print(f"Wrote {PUBLIC.relative_to(ROOT)} ({PUBLIC.stat().st_size:,} bytes). "
          "Checked hourly and period results, composition, subgroup bases and sensitivity against Phase 3.")


if __name__ == "__main__":
    main()
