"""Build parcel forecasts from the public annual panel. Run with numpy and scikit-learn."""
import json
import subprocess
from pathlib import Path

import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.metrics import brier_score_loss, roc_auc_score
from threadpoolctl import threadpool_limits

DATA = Path(__file__).resolve().parents[1] / "public/data"


def read(name):
    return json.loads((DATA / (name + ".json")).read_text())


def top_cells(counts, scores):
    eligible = np.flatnonzero(counts)
    # Stable tie break by cell index. Exclude cells without scored parcels.
    return eligible[np.argsort(-scores[eligible], kind="stable")[:int(np.ceil(len(eligible) / 10))]]


def validate(pred, actual, cell_ids, mapped, counts, top):
    # Fixed selection budget, tied probabilities are ordered by anonymous parcel ID.
    selected = np.argsort(-pred, kind="stable")[:int(np.ceil(len(pred) / 10))]
    hits = int(actual[selected].sum())
    actual_cells = np.bincount(cell_ids, weights=actual[mapped], minlength=len(counts))
    observed_top = top_cells(counts, actual_cells)
    return dict(selected=len(selected), actual=int(actual.sum()), hits=hits,
                precision=hits/len(selected), recall=hits/actual.sum(),
                gridHits=len(np.intersect1d(observed_top, top)), gridSelected=len(top),
                topCapture=actual_cells[top].sum()/actual_cells.sum(),
                brier=brier_score_loss(actual, pred))


def build():
    points = read("points")["points"]
    parcels = read("parcels")["records"]
    n, cells = len(parcels), len(read("map")["cells"])
    links = [(p, b) for p, parcel in enumerate(parcels) for b in parcel[7]]
    pid, bid = np.array(links).T
    assert len(np.unique(bid)) == len(bid)
    features = np.array([p[:12] for p in points], dtype=float)[bid]
    kind, built, units = features[:, 2], features[:, 3], features[:, 10]
    # Assign each parcel once, by its first linked building with a mapped grid cell.
    grid = np.full(n, -1, dtype=int)
    for p, b in reversed(links):
        cell = points[b][11]
        if cell is not None and 0 <= cell < cells:
            grid[p] = cell

    def sums(values):
        return np.bincount(pid, weights=values, minlength=n)

    def mean(values, mask):
        valid = mask & np.isfinite(values)
        denom = sums(valid)
        return np.divide(sums(np.where(valid, values, 0)), denom,
                         out=np.full(n, np.nan), where=denom > 0)

    samples, outcomes, event_years, eligible_years = {}, {}, [], []
    for year in range(2015, 2026):
        rows = np.array(read(f"years/{year}"), dtype=float)[bid]
        seen = rows[:, 0] > 0
        eligible = sums(seen) > 0
        event = sums(seen & (rows[:, 2] > 0)) > 0
        outcomes[year] = np.where(eligible, event, np.nan)
        event_years.append(event)
        eligible_years.append(eligible)
        # Only dated legal designations/releases. "Before designation" reveals future information.
        columns = [sums(seen), sums(np.where(seen, units, 0)), mean(year-built, seen),
                   mean(features[:, 4], seen), mean(rows[:, 7], seen), mean(rows[:, 8], seen),
                   mean(rows[:, 5] == 1, seen), mean(rows[:, 5] == 2, seen),
                   mean(kind == 0, seen), mean(kind == 1, seen), event]
        for window in [3, 5]:
            exposure = np.sum(eligible_years[-window:], axis=0)
            columns.append(np.sum(event_years[-window:], axis=0) / np.maximum(exposure, 1))
            columns.append(exposure)
        samples[year+1] = (np.column_stack(columns), eligible)

    gis_script = Path(__file__).with_name("designation-years.mjs")
    designated = json.loads(subprocess.check_output(["node", gis_script]))
    validations = []
    for target in range(2017, 2027):
        train_x, train_y = [], []
        for y in range(2016, target):
            x, eligible = samples[y]
            mask = eligible & np.isfinite(outcomes[y])
            train_x.append(x[mask])
            train_y.append(outcomes[y][mask])
        model = HistGradientBoostingClassifier(max_iter=90, max_leaf_nodes=12, min_samples_leaf=100,
                                               early_stopping=False, random_state=42)
        model.fit(np.vstack(train_x), np.concatenate(train_y))
        x, mask = samples[target]
        if target in outcomes:
            mask = mask & np.isfinite(outcomes[target])
        ids = np.flatnonzero(mask)
        pred = model.predict_proba(x[ids])[:, 1]
        # Assume newly designated buildings have the active status learned from past years.
        # Use only the PRIOR year's observed building membership and other covariates.
        prior = np.asarray(read(f"years/{target-1}"), dtype=float)[bid]
        new = np.isin(bid, designated.get(str(target), []))
        seen = prior[:, 0] > 0
        affected = sums(new & seen)[ids] > 0
        def designation_inputs(designations):
            scenario_x = x[ids].copy()
            scenario_x[:, 6] = mean((prior[:, 5] == 1) | designations, seen)[ids]
            scenario_x[:, 7] = mean((prior[:, 5] == 2) & ~designations, seen)[ids]
            return scenario_x

        conditional = model.predict_proba(designation_inputs(new))[:, 1]
        mapped = grid[ids] >= 0
        cell_ids = grid[ids][mapped]
        counts = np.bincount(cell_ids, minlength=cells)
        scores = np.bincount(cell_ids, weights=pred[mapped], minlength=cells)
        top = top_cells(counts, scores)
        conditional_scores = np.bincount(cell_ids, weights=conditional[mapped], minlength=cells)
        conditional_top = top_cells(counts, conditional_scores)
        if target in outcomes:
            actual = outcomes[target][ids]
            previous = outcomes[target-1]
            baseline = np.full(len(ids), np.nanmean(previous))
            validations.append(dict(year=target, n=len(ids), observed=actual.mean(), mean=pred.mean(),
                                    auc=roc_auc_score(actual, pred), brier=brier_score_loss(actual, pred),
                                    baselineBrier=brier_score_loss(actual, baseline),
                                    prior=validate(pred, actual, cell_ids, mapped, counts, top),
                                    scenario=validate(conditional, actual, cell_ids, mapped, counts, conditional_top),
                                    affected=int(affected.sum()), affectedHits=int(actual[affected].sum()),
                                    affectedBase=float(pred[affected].mean()) if affected.any() else None,
                                    affectedScenario=float(conditional[affected].mean()) if affected.any() else None,
                                    topCapture=actual[mapped][np.isin(cell_ids, top)].sum()/actual[mapped].sum()))
    areas = read("service-areas")
    parcel_dongs = np.asarray(areas["parcelDongs"])[ids][mapped]
    def district(i):
        dongs = parcel_dongs[cell_ids == i]
        known = dongs[dongs >= 0]
        return areas["dongs"][np.bincount(known).argmax()]["name"] if len(known) else "경계 확인 필요"

    probability = [None] * n
    for i, value in zip(ids, pred):
        probability[i] = round(value, 6)
    hotspots = set(top)
    cell_rows = [dict(parcels=int(counts[i]), expected=round(scores[i], 4), hotspot=i in hotspots, dong=district(i))
                 if counts[i] else None for i in range(cells)]
    conditional_probs = [None] * n
    for i, value in zip(ids, conditional):
        conditional_probs[i] = round(value, 6)
    districts = {}
    for d, area in enumerate(areas["dongs"]):
        in_dong = np.asarray(areas["parcelDongs"])[ids] == d
        if in_dong.any():
            districts[d] = dict(name=area["name"], n=int(in_dong.sum()), mean=float(pred[in_dong].mean()))
    conditional_hot = set(conditional_top)
    scenario_cells = [dict(row, expected=round(conditional_scores[i], 4), hotspot=i in conditional_hot)
                      if row else None for i, row in enumerate(cell_rows)]
    sillim = np.isin(bid, designated["sillim10"])
    sillim_ids = sums(sillim & seen)[ids] > 0
    expanded = model.predict_proba(designation_inputs(new | sillim))[:, 1]
    expanded_scores = np.bincount(cell_ids, weights=expanded[mapped], minlength=cells)
    expanded_hot = set(top_cells(counts, expanded_scores))
    sillim_cells = [dict(row, expected=round(expanded_scores[i], 4), hotspot=i in expanded_hot)
                    if row else None for i, row in enumerate(cell_rows)]
    sillim_probs = {int(i):round(v, 6) for i, v in zip(ids[sillim_ids], expanded[sillim_ids])}
    # Perturb one group at a time. Differences need not add up in a nonlinear model.
    groups = {"이전·관측 이력": [10, 11, 12, 13, 14], "공시지가": [4],
              "건축연령·연면적": [2, 3], "주택 유형·동수·호수": [0, 1, 8, 9],
              "역 보행거리": [5], "정비상태": [6, 7]}
    reference = np.nanmedian(x[ids], axis=0)
    for inputs, predictions, rows in [(x[ids], pred, cell_rows),
                                      (designation_inputs(new), conditional, scenario_cells),
                                      (designation_inputs(new | sillim), expanded, sillim_cells)]:
        active_counts = np.bincount(cell_ids, weights=(inputs[mapped, 6] > 0), minlength=cells)
        past_events = np.bincount(cell_ids, weights=inputs[mapped, 10], minlength=cells)
        for i, row in enumerate(rows):
            if row:
                row.update(active=int(active_counts[i]), priorEvents=int(past_events[i]), sensitivity={})
        for name, cols in groups.items():
            comparison = inputs.copy()
            comparison[:, cols] = 0 if name == "정비상태" else reference[cols]
            difference = predictions - model.predict_proba(comparison)[:, 1]
            totals = np.bincount(cell_ids, weights=difference[mapped], minlength=cells)
            for i, row in enumerate(rows):
                if row:
                    row["sensitivity"][name] = round(totals[i], 4)
    # Describe the same observed housing stock used in the forecast; mix is context only.
    house_cells = grid[pid]
    observed = seen & (house_cells >= 0)
    price = x[ids, 4]
    mix = prior[:, 9]  # mix50, uses within walking-independent 50 m radius
    def median(values):
        valid = values[np.isfinite(values)]
        return float(np.median(valid)) if len(valid) else None

    ref = dict(price=median(price[mapped]), oldShare=float(np.mean(built[observed & np.isfinite(built)] <= 1995)),
               mixUpper=float(np.nanquantile(mix[observed], .75)))
    context = []
    for i in range(cells):
        houses = observed & (house_cells == i)
        local = grid[ids] == i
        known = houses & np.isfinite(built)
        context.append(dict(price=median(price[local]), mix=median(mix[houses]),
                            old=int(np.sum(known & (built <= 1995))), ageKnown=int(known.sum()),
                            sillim=int(sillim_ids[local].sum()), new=int(affected[local].sum())))
    result = dict(cellContext=context, contextReference=ref, sillimCells=sillim_cells, sillimProbabilities=sillim_probs, scenarioCells=scenario_cells, scenarioProbabilities=conditional_probs,
                  affectedParcels=ids[affected].tolist(), districtReference=districts, year=target, through=target-1, probabilities=probability, cells=cell_rows,
                  unmapped=int(sum(~mapped)), validation=validations)
    (DATA / "forecast-2026.json").write_text(json.dumps(result, separators=(",", ":"), allow_nan=False)+"\n")
    manifest = read("manifest")
    manifest["parcelService"].update(probability2026="forecast-2026.json",
                                    probabilityStatus="2025년 말 기준 필지별 이전 발생 확률")
    (DATA / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, separators=(",", ":")))
    print(f"{len(ids)} parcels, {sum(counts > 0)} cells, {len(top)} hotspots")
    print(json.dumps(validations, indent=2))


if __name__ == "__main__":
    with threadpool_limits(limits=2):
        build()
