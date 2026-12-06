"""The 9 things that can happen on a delivery, and how real deliveries map onto them."""

import numpy as np
import pandas as pd

OUTCOMES = ["0", "1", "2", "3", "4", "6", "W", "WD", "NB"]
DOT, ONE, TWO, THREE, FOUR, SIX, WKT, WIDE, NOBALL = range(9)
K = len(OUTCOMES)

RUNS = np.array([0, 1, 2, 3, 4, 6, 0, 0, 0])  # WD / NB runs are sampled from their own distributions
IS_LEGAL = np.array([1, 1, 1, 1, 1, 1, 1, 0, 0], dtype=bool)
ODD_RUN = np.array([0, 1, 0, 1, 0, 0, 0, 0, 0], dtype=bool)  # batters cross: strike changes

# Outcome groups used for player multipliers (pooling keeps small samples stable).
GROUPS = {"dot": [DOT], "run": [ONE, TWO, THREE], "four": [FOUR], "six": [SIX], "wkt": [WKT], "extra": [WIDE, NOBALL]}
BAT_GROUPS = ["dot", "run", "four", "six", "wkt"]  # extras are the bowler's doing
PRESSURE_OUTCOMES = [FOUR, SIX, WKT]  # chase pressure: more risk, more boundaries and more wickets

PHASES = ["powerplay", "middle", "death"]


def phase_index(over0: np.ndarray) -> np.ndarray:
    """0-based over -> 0 powerplay (1-6), 1 middle (7-15), 2 death (16-20)."""
    return np.where(over0 < 6, 0, np.where(over0 < 15, 1, 2))


def classify(df: pd.DataFrame) -> np.ndarray:
    """Map corpus deliveries to outcome indices."""
    rt = df["runs_total"].to_numpy()
    legal_runs = np.select([rt == 0, rt == 1, rt == 2, rt == 3, rt <= 5], [DOT, ONE, TWO, THREE, FOUR], SIX)
    out = np.where(df["wicket"].to_numpy(dtype=bool), WKT, legal_runs)
    out = np.where(df["extra_type"].to_numpy() == "noballs", NOBALL, out)
    out = np.where(df["extra_type"].to_numpy() == "wides", WIDE, out)
    return out.astype(np.int64)
