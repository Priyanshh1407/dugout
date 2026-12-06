"""Fit the ball-outcome model from the corpus.

    p(outcome | phase, batter, bowler) ∝ base[phase] × bat[batter] × bowl[bowler] × pressure

- base: outcome frequencies per phase (powerplay / middle / death).
- bat, bowl: per-player multipliers per outcome group, shrunk toward 1 (empirical Bayes)
  so a player with 30 balls of data stays near average.
- pressure (chase only): boundary and wicket odds scale by exp(beta × x), where
  x = clip(required rate − current rate, −6, 6). One parameter, fitted by grid search
  on log loss.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pandas as pd

from .outcomes import BAT_GROUPS, GROUPS, K, NOBALL, OUTCOMES, PHASES, PRESSURE_OUTCOMES, WIDE, classify

GROUP_NAMES = list(GROUPS)


def shrink_multiplier(count: float, balls: float, prior: float, k: float) -> float:
    """Empirical-Bayes multiplier: observed vs expected, with k pseudo-balls of 'average'.
    With no data it is 1; with lots of data it tends to observed/expected."""
    expected = balls * prior
    return (count + k * prior) / (expected + k * prior)


def _group_matrix() -> np.ndarray:
    """(K outcomes × G groups) one-hot: which group each outcome belongs to."""
    m = np.zeros((K, len(GROUP_NAMES)))
    for g, name in enumerate(GROUP_NAMES):
        m[GROUPS[name], g] = 1
    return m


def _player_multipliers(df: pd.DataFrame, who: str, y: np.ndarray, base_rows: np.ndarray,
                        groups: list[str], k: float, tiers: tuple = ()) -> dict[str, list[float]]:
    """Per-player multipliers for each outcome, via group-level shrinkage."""
    G = _group_matrix()
    gidx = [GROUP_NAMES.index(g) for g in groups]
    obs = np.zeros((len(df), len(GROUP_NAMES)))
    obs[np.arange(len(df)), (G[y] @ np.arange(len(GROUP_NAMES))).astype(int)] = 1
    exp = base_rows @ G  # expected group rate for each ball, given its phase
    if who == "batter":  # batters are judged on non-extra balls, against extra-free base rates
        keep = (y != WIDE) & (y != NOBALL)
        obs, exp = obs[keep], exp[keep]
        exp = exp / exp[:, gidx].sum(1, keepdims=True)
        names = df[who].to_numpy()[keep]
    else:
        names = df[who].to_numpy()
    o = pd.DataFrame(obs[:, gidx], columns=groups).groupby(names).sum()
    e = pd.DataFrame(exp[:, gidx], columns=groups).groupby(names).sum()
    prior = e.sum() / e.to_numpy().sum()  # average share of each group
    if tiers:
        # Hierarchical shrinkage: pull each player toward players with similar experience,
        # not toward the global average. Tail-enders (few balls faced) are weaker than
        # average, so shrinking them to 1.0 overrates them.
        balls = o.sum(1)
        tier = np.digitize(balls, tiers)
        target = pd.DataFrame(index=o.index, columns=groups, dtype=float)
        for t in np.unique(tier):
            m = tier == t
            target.loc[m] = (o[m].sum() / e[m].sum()).to_numpy()
        mult_g = (o + k * prior * target) / (e + k * prior)
    else:
        mult_g = (o + k * prior) / (e + k * prior)
    out = {}
    for name, row in mult_g.iterrows():
        m = np.ones(K)
        for g in groups:
            m[GROUPS[g]] = row[g]
        out[name] = [round(float(v), 4) for v in m]
    return out


def _pressure_x(df: pd.DataFrame) -> np.ndarray:
    """Required rate minus current rate before each ball (2nd innings), clipped."""
    rn = df["runs_needed"].to_numpy() + df["runs_total"].to_numpy()
    bl = df["balls_left"].to_numpy() + df["is_legal"].to_numpy()
    lb = df["legal_balls"].to_numpy() - df["is_legal"].to_numpy()
    sc = df["score"].to_numpy() - df["runs_total"].to_numpy()
    rrr = np.where(bl > 0, rn * 6 / np.maximum(bl, 1), 0)
    crr = np.where(lb >= 6, sc * 6 / np.maximum(lb, 1), rrr)
    return np.clip(rrr - crr, -6, 6)


@dataclass
class Params:
    base: dict[str, list[float]]
    bat: dict[str, list[float]]
    bowl: dict[str, list[float]]
    beta: float
    wide_runs: dict[int, float]
    nb_runs: dict[int, float]
    meta: dict
    form_sigma: float = 0.0  # per-simulated-innings "form" spread (tuned on 2023 validation)

    def save(self, path: Path) -> None:
        path.write_text(json.dumps(self.__dict__, indent=0, sort_keys=True), encoding="utf-8", newline="\n")

    @classmethod
    def load(cls, path: Path) -> "Params":
        d = json.loads(path.read_text(encoding="utf-8"))
        d["wide_runs"] = {int(k): v for k, v in d["wide_runs"].items()}
        d["nb_runs"] = {int(k): v for k, v in d["nb_runs"].items()}
        return cls(**d)


BAT_TIERS = ()  # off: tiered prior (100, 500) cut score bias but worsened win odds on 2023 validation


def fit_params(df: pd.DataFrame, k_bat: float = 150, k_bowl: float = 150,
               betas: np.ndarray | None = None, bat_tiers: tuple = BAT_TIERS) -> Params:
    y = classify(df)
    ph = df["phase"].map({p: i for i, p in enumerate(PHASES)}).to_numpy()

    base = np.zeros((3, K))
    for i in range(3):
        base[i] = np.bincount(y[ph == i], minlength=K) / max((ph == i).sum(), 1)
    base_rows = base[ph]

    bat = _player_multipliers(df, "batter", y, base_rows, BAT_GROUPS, k_bat, bat_tiers)
    bowl = _player_multipliers(df, "bowler", y, base_rows, GROUP_NAMES, k_bowl)

    # Chase pressure: grid search on 2nd-innings log loss.
    c = (df["innings"] == 2).to_numpy()
    best = (np.nan, 0.0)
    grid = np.round(np.arange(0, 0.41, 0.02), 2) if betas is None else betas
    if c.any():
        q = base_rows[c].copy()
        q *= np.array([bat.get(b, [1] * K) for b in df["batter"].to_numpy()[c]])
        q *= np.array([bowl.get(b, [1] * K) for b in df["bowler"].to_numpy()[c]])
        x = _pressure_x(df[c])
        yc = y[c]
        best = (np.inf, 0.0)
    for beta in (grid if c.any() else []):
        q2 = q.copy()
        q2[:, PRESSURE_OUTCOMES] *= np.exp(beta * x)[:, None]
        ll = -np.mean(np.log(q2[np.arange(len(yc)), yc] / q2.sum(1)))
        best = min(best, (ll, float(beta)))

    def runs_dist(sel):
        v = df.loc[sel, "runs_total"].value_counts(normalize=True)
        return {int(r): round(float(p), 4) for r, p in v.sort_index().items()}

    return Params(
        base={p: [round(float(v), 6) for v in base[i]] for i, p in enumerate(PHASES)},
        bat=bat,
        bowl=bowl,
        beta=best[1],
        wide_runs=runs_dist(y == WIDE),
        nb_runs=runs_dist(y == NOBALL),
        meta={"outcomes": OUTCOMES, "k_bat": k_bat, "k_bowl": k_bowl, "bat_tiers": list(bat_tiers),
              "chase_logloss": round(best[0], 5), "deliveries": int(len(df)),
              "matches": int(df["match_id"].nunique()),
              "from": str(df["date"].min()), "to": str(df["date"].max()),
              # sample sizes behind each multiplier, so the app can always show them
              "balls_bat": {str(k): int(v) for k, v in df.loc[(y != WIDE) & (y != NOBALL), "batter"].value_counts().items()},
              "balls_bowl": {str(k): int(v) for k, v in df["bowler"].value_counts().items()}},
    )
