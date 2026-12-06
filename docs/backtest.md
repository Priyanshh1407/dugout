# Backtest

Fit on 2022-2023 (`scripts/fit.py`), tested on **634 chases from 2024** the model never saw (men's T20Is + IPL; DLS, ties, no-results and reduced-overs matches excluded; the demo match excluded from both). n = 1,000 simulations per start point, seed 0. Runtime 3.7 min.

## Win probability (chasing side)

| Start point | Chases | Brier: sim | Brier: logistic baseline | Brier: coin flip | Log loss: sim | Log loss: logistic |
|---|---|---|---|---|---|---|
| start of chase | 634 | **0.1664** | 0.1824 | 0.2500 | 0.5198 | 0.5376 |
| after 10 overs | 583 | **0.1147** | 0.1116 | 0.2500 | 0.3770 | 0.3484 |
| after 15 overs | 491 | **0.0906** | 0.0871 | 0.2500 | 0.2826 | 0.2791 |

## Final score of the chase

| Start point | MAE: sim median | MAE: run-rate projection | 80% interval coverage |
|---|---|---|---|
| start of chase | **19.2** | n/a (no run rate yet) | 80.1% |
| after 10 overs | **13.6** | 13.4 | 76.3% |
| after 15 overs | **8.6** | 9.3 | 82.1% |

## Calibration (all start points)

![calibration](backtest_calibration.svg)

| Predicted | Chases | Mean predicted | Actual win rate |
|---|---|---|---|
| 0%-10% | 545 | 2.1% | 6.8% |
| 10%-20% | 146 | 14.8% | 24.0% |
| 20%-30% | 93 | 25.4% | 26.9% |
| 30%-40% | 73 | 35.6% | 42.5% |
| 40%-50% | 98 | 45.1% | 28.6% |
| 50%-60% | 90 | 54.7% | 56.7% |
| 60%-70% | 94 | 65.2% | 62.8% |
| 70%-80% | 134 | 74.7% | 73.9% |
| 80%-90% | 152 | 85.3% | 86.2% |
| 90%-100% | 283 | 96.7% | 96.8% |

## Verdict against the exit criteria

- start of chase: Brier pass, coverage pass, score MAE n/a
- after 10 overs: Brier pass, coverage pass, score MAE **does not beat run rate**
- after 15 overs: Brier pass, coverage pass, score MAE beats run rate

Known limits: the sim slightly overrates chasers who are behind the rate (40-50% bucket) and overestimates chase totals by a few runs on average (tail-enders are shrunk toward an average batter). See docs/debug-log.md for what was tried.

Ties count as half a win for the predicted probability. The 80% interval is the sim's 10th to 90th percentile of the final chase total, inclusive.
