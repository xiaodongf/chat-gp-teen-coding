import type { KernelAdapter } from '../../core/kernel/KernelAdapter';

export interface StrategyValidationResult {
  ok: boolean;
  studentName?: string;
  strategyName?: string;
  sampleMs?: number;
  error?: string;
}

export interface GomokuMoveResponse {
  ok: boolean;
  row?: number;
  col?: number;
  scores?: Record<string, number>;
  durationMs: number;
  winner?: number;
  winningLine?: [number, number][];
  isFull?: boolean;
  studentName?: string;
  strategyName?: string;
  error?: string;
}

export interface StrategySourceSpec {
  id: string;
  label: string;
  studentName: string;
  strategyName: string;
  kind: 'workspace' | 'uploaded' | 'repo' | 'builtin';
  version?: number;
  builtinClassName?: string;
  sourceCode?: string;
}

const VALIDATE_STRATEGY_PY = `
import inspect
import time
import types
from gomoku.board import BLACK, WHITE, Board
from gomoku.strategy import BaseStrategy
from gomoku.bots import RandomStrategy, CenterStrategy, GreedyLineStrategy

BUILTIN_CLASSES = {BaseStrategy, RandomStrategy, CenterStrategy, GreedyLineStrategy}

def _run():
    source = __rpc_payload__["sourceCode"]
    mod = types.ModuleType("_gomoku_validate_mod")
    try:
        exec(compile(source, "<student_strategy>", "exec"), mod.__dict__)
    except Exception as exc:
        return {"ok": False, "error": f"Syntax/Import error: {type(exc).__name__}: {exc}"}

    candidates = [
        obj for obj in mod.__dict__.values()
        if inspect.isclass(obj)
        and issubclass(obj, BaseStrategy)
        and obj not in BUILTIN_CLASSES
        and obj.__module__ == mod.__name__
    ]
    if not candidates:
        return {
            "ok": False,
            "error": "No subclass of BaseStrategy found. Define a class inheriting from BaseStrategy."
        }

    cls = candidates[-1]
    try:
        inst = cls()
    except Exception as exc:
        return {"ok": False, "error": f"Could not instantiate {cls.__name__}(): {exc}"}

    try:
        student_name = inst.get_student_name()
    except Exception as exc:
        return {"ok": False, "error": f"get_student_name() failed: {exc}"}

    if not isinstance(student_name, str) or not student_name.strip():
        return {"ok": False, "error": "get_student_name() must return a non-empty string."}

    if student_name.strip().lower() in ("your name here", "unnamed", "student"):
        return {
            "ok": False,
            "error": "Please change get_student_name() from 'Your Name Here' to your real name before uploading!"
        }

    strategy_name = inst.get_strategy_name() if hasattr(inst, "get_strategy_name") else cls.__name__

    # Smoke test on a 9x9 board with 2 stones
    test_board = Board(size=9)
    test_board.place(4, 4, BLACK)
    test_board.place(4, 5, WHITE)
    t0 = time.perf_counter()
    try:
        move, scores = inst.choose_move_with_scores(test_board, BLACK)
    except Exception as exc:
        return {"ok": False, "error": f"Smoke test failed in score_board(): {type(exc).__name__}: {exc}"}
    dt_ms = round((time.perf_counter() - t0) * 1000.0, 1)

    if not isinstance(move, tuple) or len(move) != 2 or not test_board.in_bounds(move[0], move[1]):
        return {"ok": False, "error": f"choose_move() returned invalid coordinates: {move}"}
    if test_board.get(move[0], move[1]) != 0:
        return {"ok": False, "error": f"choose_move() returned occupied cell: {move}"}
    if test_board.move_count != 2:
        return {"ok": False, "error": "Strategy mutated the board passed into score_board()!"}

    return {
        "ok": True,
        "studentName": student_name.strip(),
        "strategyName": str(strategy_name).strip() or cls.__name__,
        "sampleMs": dt_ms,
    }

__rpc_result__ = _run()
`;

const COMPUTE_MOVE_PY = `
import inspect
import time
import types
from gomoku.board import Board
from gomoku.strategy import BaseStrategy
from gomoku.bots import RandomStrategy, CenterStrategy, GreedyLineStrategy

BUILTIN_MAP = {
    "RandomStrategy": RandomStrategy,
    "CenterStrategy": CenterStrategy,
    "GreedyLineStrategy": GreedyLineStrategy,
}
BUILTIN_CLASSES = {BaseStrategy, RandomStrategy, CenterStrategy, GreedyLineStrategy}

def _load_strategy(payload):
    builtin_name = payload.get("builtinClassName")
    if builtin_name:
        cls = BUILTIN_MAP.get(builtin_name)
        if cls is None:
            raise ValueError(f"Unknown built-in bot: {builtin_name}")
        return cls()

    source = payload.get("sourceCode") or ""
    mod = types.ModuleType("_gomoku_isolated_strategy")
    exec(compile(source, "<strategy>", "exec"), mod.__dict__)
    candidates = [
        obj for obj in mod.__dict__.values()
        if inspect.isclass(obj)
        and issubclass(obj, BaseStrategy)
        and obj not in BUILTIN_CLASSES
        and obj.__module__ == mod.__name__
    ]
    if not candidates:
        raise ValueError("No BaseStrategy subclass found in strategy file.")
    return candidates[-1]()

def _run():
    p = __rpc_payload__
    size = int(p["size"])
    grid = p["grid"]
    player = int(p["player"])
    include_scores = bool(p.get("includeScores", True))

    board = Board(size=size, grid=grid)
    t0 = time.perf_counter()
    try:
        strat = _load_strategy(p)
        move, score_map = strat.choose_move_with_scores(board, player)
        r, c = int(move[0]), int(move[1])
        board.place(r, c, player)
        winner, win_coords = board.winning_line()
        dt_ms = round((time.perf_counter() - t0) * 1000.0, 1)

        out_scores = {}
        if include_scores:
            for (sr, sc), val in score_map.items():
                out_scores[f"{sr},{sc}"] = float(val)

        return {
            "ok": True,
            "row": r,
            "col": c,
            "scores": out_scores,
            "durationMs": dt_ms,
            "winner": int(winner),
            "winningLine": [[wr, wc] for (wr, wc) in win_coords],
            "isFull": bool(board.is_full()),
            "studentName": str(strat.get_student_name()),
            "strategyName": str(strat.get_strategy_name()),
        }
    except Exception as exc:
        dt_ms = round((time.perf_counter() - t0) * 1000.0, 1)
        return {
            "ok": False,
            "durationMs": dt_ms,
            "error": f"{type(exc).__name__}: {exc}",
        }

__rpc_result__ = _run()
`;

export const MOVE_TIMEOUT_MS = 5000;
export const SLOW_MOVE_WARN_MS = 2000;

export const BUILTIN_STRATEGY_SPECS: StrategySourceSpec[] = [
  {
    id: 'builtin:RandomStrategy',
    label: 'Built-in Bot (Easy) — RandomStrategy',
    studentName: 'Built-in Bot (Easy)',
    strategyName: 'RandomStrategy',
    kind: 'builtin',
    builtinClassName: 'RandomStrategy',
  },
  {
    id: 'builtin:CenterStrategy',
    label: 'Built-in Bot (Beginner) — CenterStrategy',
    studentName: 'Built-in Bot (Beginner)',
    strategyName: 'CenterStrategy',
    kind: 'builtin',
    builtinClassName: 'CenterStrategy',
  },
  {
    id: 'builtin:GreedyLineStrategy',
    label: 'Built-in Bot (Medium) — GreedyLineStrategy',
    studentName: 'Built-in Bot (Medium)',
    strategyName: 'GreedyLineStrategy',
    kind: 'builtin',
    builtinClassName: 'GreedyLineStrategy',
  },
];

export async function validateGomokuStrategy(
  kernel: KernelAdapter,
  sourceCode: string
): Promise<StrategyValidationResult> {
  try {
    return await kernel.runJsonRpc<StrategyValidationResult>(
      VALIDATE_STRATEGY_PY,
      { sourceCode },
      MOVE_TIMEOUT_MS
    );
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function computeGomokuMove(
  kernel: KernelAdapter,
  input: {
    size: number;
    grid: number[][];
    player: 1 | 2;
    strategy: StrategySourceSpec;
    includeScores?: boolean;
  }
): Promise<GomokuMoveResponse> {
  try {
    return await kernel.runJsonRpc<GomokuMoveResponse>(
      COMPUTE_MOVE_PY,
      {
        size: input.size,
        grid: input.grid,
        player: input.player,
        builtinClassName: input.strategy.builtinClassName,
        sourceCode: input.strategy.sourceCode,
        includeScores: input.includeScores ?? true,
      },
      MOVE_TIMEOUT_MS
    );
  } catch (err) {
    return {
      ok: false,
      durationMs: MOVE_TIMEOUT_MS,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/** Pure TypeScript Freestyle 5-in-a-row check for instant human click response */
export function checkWinnerTS(
  grid: number[][],
  lastRow: number,
  lastCol: number
): { winner: number; winningLine: [number, number][] } {
  const n = grid.length;
  const stone = grid[lastRow]?.[lastCol] ?? 0;
  if (stone === 0) return { winner: 0, winningLine: [] };

  const dirs: [number, number][] = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];

  for (const [dr, dc] of dirs) {
    const coords: [number, number][] = [[lastRow, lastCol]];
    let r = lastRow + dr;
    let c = lastCol + dc;
    while (r >= 0 && r < n && c >= 0 && c < n && grid[r][c] === stone) {
      coords.push([r, c]);
      r += dr;
      c += dc;
    }
    r = lastRow - dr;
    c = lastCol - dc;
    while (r >= 0 && r < n && c >= 0 && c < n && grid[r][c] === stone) {
      coords.unshift([r, c]);
      r -= dr;
      c -= dc;
    }
    if (coords.length >= 5) {
      return { winner: stone, winningLine: coords };
    }
  }
  return { winner: 0, winningLine: [] };
}
