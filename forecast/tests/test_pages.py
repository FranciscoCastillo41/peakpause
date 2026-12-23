import json
from pathlib import Path

import pandas as pd

from peakcall import backtest, load_model, pages
from peakcall.forecasts import predict_months, to_forecasts
from peakcall.load_model import Inputs


def test_writes_every_replayed_evening_for_the_page(grid_with_ercot: Inputs, tmp_path: Path) -> None:
    february, june = pd.Period("2023-02", "M"), pd.Period("2023-06", "M")
    forecasts = to_forecasts(predict_months(load_model.build_rows(grid_with_ercot), february, june))
    replayed = backtest.replay(forecasts, grid_with_ercot.load, june, june)
    scored = backtest.add_ercot_forecast(replayed, grid_with_ercot.ercot[: pd.Timestamp("2023-06-29")])
    months = tmp_path / "public" / "data" / "months"
    stale = months / "1999-01.json"
    months.mkdir(parents=True)
    stale.touch()

    pages.write(tmp_path, scored, forecasts, grid_with_ercot.load)

    assert [path.name for path in months.iterdir()] == ["2023-06.json"]
    evenings = json.loads((months / "2023-06.json").read_text())
    record = json.loads((months.parent / "record.json").read_text())
    assert record["date"] == list(evenings)
    assert record["ercot_forecast_mw"][-1] is None
    for peak, evening in zip(record["peak_mw"], evenings.values(), strict=True):
        assert max(evening["actual"]) == round(peak / 1000, 1)
    assert (len(evenings["2023-06-01"]["ahead"]), evenings["2023-06-30"]["later"]) == (6, None)
    policy = json.loads((tmp_path / "src" / "data" / "policy.json").read_text())
    assert 0.5 < policy["share_inside_range"] <= 1
