#!/usr/bin/env python3
"""Validate all student Gomoku strategies under submissions/gomoku/*.py."""

import importlib.util
import inspect
import pathlib
import sys
import time

REPO_ROOT = pathlib.Path(__file__).resolve().parent.parent
ENGINE_DIR = REPO_ROOT / "public/curriculum/projects/12-gomoku-arena"
SUBMISSIONS_DIR = REPO_ROOT / "submissions/gomoku"

sys.path.insert(0, str(ENGINE_DIR))

from gomoku.board import BLACK, WHITE, Board  # noqa: E402
from gomoku.bots import CenterStrategy, GreedyLineStrategy, RandomStrategy  # noqa: E402
from gomoku.strategy import BaseStrategy  # noqa: E402

BUILTIN_CLASSES = {BaseStrategy, RandomStrategy, CenterStrategy, GreedyLineStrategy}


def validate_file(filepath: pathlib.Path) -> tuple[bool, str]:
    mod_name = f"_submission_{filepath.stem}"
    spec = importlib.util.spec_from_file_location(mod_name, filepath)
    if spec is None or spec.loader is None:
        return False, "Could not load module spec"
    mod = importlib.util.module_from_spec(spec)
    try:
        spec.loader.exec_module(mod)
    except Exception as exc:
        return False, f"Import/syntax error: {type(exc).__name__}: {exc}"

    subclasses = [
        obj
        for obj in vars(mod).values()
        if inspect.isclass(obj)
        and issubclass(obj, BaseStrategy)
        and obj not in BUILTIN_CLASSES
        and obj.__module__ == mod.__name__
    ]
    if not subclasses:
        return False, "No BaseStrategy subclass found"

    cls = subclasses[-1]
    inst = cls()
    student_name = inst.get_student_name()
    if not isinstance(student_name, str) or not student_name.strip():
        return False, "get_student_name() must return a non-empty string"
    if student_name.strip().lower() in ("your name here", "unnamed", "student"):
        return False, "Replace placeholder get_student_name() with your real name"

    board = Board(size=9)
    board.place(4, 4, BLACK)
    board.place(4, 5, WHITE)
    t0 = time.perf_counter()
    move, scores = inst.choose_move_with_scores(board, BLACK)
    dt_ms = (time.perf_counter() - t0) * 1000.0
    if not board.in_bounds(*move) or board.get(*move) != 0:
        return False, f"Invalid move returned: {move}"
    if board.move_count != 2:
        return False, "Board was mutated inside score_board()"

    return (
        True,
        f"{student_name.strip()} ({cls.__name__}) -> move={move}, scored {len(scores)} cells in {dt_ms:.1f}ms",
    )


def main() -> int:
    files = sorted(
        p for p in SUBMISSIONS_DIR.glob("*.py") if not p.name.startswith("_")
    )
    if not files:
        print("No student strategies in submissions/gomoku/ yet. Ready for your first submission!")
        return 0

    all_ok = True
    for fp in files:
        ok, msg = validate_file(fp)
        status = "PASS" if ok else "FAIL"
        print(f"[{status}] {fp.name}: {msg}")
        if not ok:
            all_ok = False
    return 0 if all_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
