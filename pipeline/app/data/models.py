"""The ball-by-ball timeline shape. Defined once here; the TypeScript types are
generated from this model's JSON schema (scripts/export_schema.py)."""

from typing import Literal

from pydantic import BaseModel

Phase = Literal["powerplay", "middle", "death"]
ExtraType = Literal["wides", "noballs", "byes", "legbyes", "penalty"]

# Dismissals that do not count as a wicket on the scorecard.
NOT_A_WICKET = {"retired hurt", "retired not out"}


def phase_of(over: int) -> Phase:
    """`over` is 1-based (1..20)."""
    if over <= 6:
        return "powerplay"
    if over <= 15:
        return "middle"
    return "death"


class Wicket(BaseModel):
    player_out: str
    kind: str
    fielders: list[str] = []
    counts: bool  # False for retired hurt / retired not out


class BallSnapshot(BaseModel):
    """One delivery, plus the innings state *after* it."""

    innings: int  # 1 or 2
    over: int  # 1-based over number (1..20)
    ball_in_over: int  # legal balls bowled in this over after this delivery (0..6)
    legal_balls: int  # legal balls bowled in the innings after this delivery
    delivery: int  # 0-based index of this delivery within the innings

    batter: str
    non_striker: str
    bowler: str

    runs_batter: int
    runs_extras: int
    runs_total: int
    extras: dict[str, int] = {}
    extra_type: ExtraType | None = None  # the main extra, for quick filtering
    is_legal: bool  # False for wides and no-balls

    dismissals: list[Wicket] = []  # usually 0 or 1; Cricsheet allows more

    score: int
    wickets: int
    run_rate: float  # runs per 6 legal balls so far

    target: int | None = None  # 2nd innings only
    runs_needed: int | None = None
    balls_left: int | None = None
    required_rate: float | None = None

    phase: Phase
    free_hit: bool  # this delivery was a free hit
    next_free_hit: bool  # the next delivery is a free hit


class OverBowler(BaseModel):
    over: int  # 1-based
    bowler: str  # who bowled most of the over's legal balls
    split: bool = False  # True if more than one bowler bowled in the over (injury etc.)


class Innings(BaseModel):
    number: int
    batting_team: str
    bowling_team: str
    target: int | None = None
    target_overs: int | None = None
    balls: list[BallSnapshot]
    bowling_plan: list[OverBowler]
    batting_order: list[str]
    wickets: list[Wicket]
    final_score: int
    final_wickets: int
    legal_balls: int


class MatchInfo(BaseModel):
    id: str
    date: str
    event: str | None = None
    venue: str | None = None
    city: str | None = None
    teams: list[str]
    toss_winner: str | None = None
    toss_decision: str | None = None
    winner: str | None = None
    result: str  # human-readable, e.g. "India won by 4 wickets"
    overs: int
    players: dict[str, list[str]]


class MatchTimeline(BaseModel):
    match: MatchInfo
    innings: list[Innings]

    def innings_no(self, n: int) -> Innings:
        return next(i for i in self.innings if i.number == n)
