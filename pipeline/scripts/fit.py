"""Fit the simulator on the 2022-2023 corpus (the demo match and all of 2024 held out).

    python -m scripts.fit          -> data/processed/params.json
"""

import pandas as pd

from app.sim.engine import PARAMS_PATH
from app.sim.fit import fit_params
from scripts.build_match import DEMO_MATCH_ID, PROCESSED

FIT_END = "2023-12-31"
FORM_SIGMA = 0.3  # chosen on 2023 validation with 2022-only params (scripts/tune.py)


def load_fit_deliveries() -> pd.DataFrame:
    d = pd.read_csv(PROCESSED / "corpus" / "deliveries.csv.gz")
    return d[(d.date <= FIT_END) & (d.match_id.astype(str) != DEMO_MATCH_ID)]


def main() -> None:
    df = load_fit_deliveries()
    params = fit_params(df)
    params.form_sigma = FORM_SIGMA
    params.save(PARAMS_PATH)
    m = params.meta
    print(f"fitted on {m['matches']} matches / {m['deliveries']} deliveries ({m['from']} to {m['to']})")
    print(f"beta (chase pressure) = {params.beta}, form sigma = {params.form_sigma}, chase log loss = {m['chase_logloss']}")
    for ph, row in params.base.items():
        print(f"  {ph:9} " + " ".join(f"{o}:{p:.3f}" for o, p in zip(m["outcomes"], row)))
    print(f"wrote {PARAMS_PATH} ({PARAMS_PATH.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
