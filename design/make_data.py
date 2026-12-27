"""Copy public/data/lap58.json into design/lap58.js so the pages open from disk."""
from pathlib import Path

here = Path(__file__).parent
lap = (here.parent / "public/data/lap58.json").read_text()
(here / "lap58.js").write_text("window.LAP58=" + lap.strip() + ";\n")
