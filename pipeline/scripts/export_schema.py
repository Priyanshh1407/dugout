"""Write the MatchTimeline JSON schema for the frontend's generated TS types.

    python -m scripts.export_schema   (then `npm run types:gen` in web/)
"""

import json

from app.data.models import MatchTimeline
from scripts.build_match import ROOT

OUT = ROOT / "web" / "src" / "types" / "match.schema.json"


def main() -> None:
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(MatchTimeline.model_json_schema(), indent=1), encoding="utf-8", newline="\n")
    print(f"wrote {OUT}")


if __name__ == "__main__":
    main()
