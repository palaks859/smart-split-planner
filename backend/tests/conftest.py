import shutil
from pathlib import Path
import pytest

import backend.app.engine.graph as graph_mod
import backend.app.main as main_mod
from backend.app.engine.router import SplitJourneyRouter


@pytest.fixture(autouse=True)
def isolate_sqlite_db(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    src_db = Path(__file__).resolve().parents[2] / "data" / "smart_split.db"
    test_db = tmp_path / "test_smart_split.db"
    shutil.copy2(src_db, test_db)

    monkeypatch.setattr(graph_mod, "DEFAULT_DB_PATH", test_db)
    monkeypatch.setattr(main_mod, "DEFAULT_DB_PATH", test_db)
    monkeypatch.setattr(main_mod, "router_engine", SplitJourneyRouter(db_path=test_db))