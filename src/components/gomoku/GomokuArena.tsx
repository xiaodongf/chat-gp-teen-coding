import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  Square,
  RotateCcw,
  Undo2,
  Upload,
  Flame,
  Trophy,
  Swords,
  User,
  SkipBack,
  SkipForward,
  ChevronLeft,
  ChevronRight,
  Code2,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Trash2,
} from 'lucide-react';
import type { KernelAdapter } from '../../core/kernel/KernelAdapter';
import type {
  StudentProfile,
  StudentWorkspace,
  UploadedGomokuStrategy,
} from '../../core/types';
import { GomokuBoard } from './GomokuBoard';
import {
  BUILTIN_STRATEGY_SPECS,
  SLOW_MOVE_WARN_MS,
  checkWinnerTS,
  computeGomokuMove,
  validateGomokuStrategy,
  type StrategySourceSpec,
} from './gomokuBridge';
import { REPO_STRATEGY_SPECS } from './repoStrategies';

type ArenaMode = 'human' | 'watch' | 'tournament';

interface MoveEntry {
  turn: number;
  player: 1 | 2;
  row: number;
  col: number;
  durationMs?: number;
  scores?: Record<string, number>;
}

interface CompletedMatchRecord {
  id: string;
  boardSize: number;
  blackLabel: string;
  whiteLabel: string;
  winner: number; // 0=draw, 1=black, 2=white
  moves: MoveEntry[];
  winningLine: [number, number][];
  forfeitReason?: string;
}

interface StandingRow {
  id: string;
  studentName: string;
  strategyLabel: string;
  version?: number;
  wins: number;
  draws: number;
  losses: number;
  points: number;
  totalMoveMs: number;
  moveCount: number;
  forfeits: number;
}

function makeEmptyGrid(size: number): number[][] {
  return Array.from({ length: size }, () => Array(size).fill(0));
}

function buildGridAtStep(size: number, moves: MoveEntry[], step: number): number[][] {
  const g = makeEmptyGrid(size);
  for (let i = 0; i < Math.min(step, moves.length); i++) {
    const m = moves[i];
    g[m.row][m.col] = m.player;
  }
  return g;
}

function coordLabel(row: number, col: number): string {
  return `${String.fromCharCode(65 + col)}${row + 1}`;
}

interface GomokuArenaProps {
  kernel: KernelAdapter;
  workspace: StudentWorkspace;
  activeProfile: StudentProfile;
  uploadedStrategies: UploadedGomokuStrategy[];
  onUploadStrategy: (input: {
    studentName: string;
    strategyName: string;
    sourceCode: string;
  }) => Promise<UploadedGomokuStrategy>;
  onDeleteStrategy: (studentKey: string) => Promise<void>;
  onOpenStrategyFile: (path: string) => void;
  onNotify: (msg: string) => void;
}

export const GomokuArena: React.FC<GomokuArenaProps> = ({
  kernel,
  workspace,
  uploadedStrategies,
  onUploadStrategy,
  onDeleteStrategy,
  onOpenStrategyFile,
  onNotify,
}) => {
  const [mode, setMode] = useState<ArenaMode>('human');
  const [boardSize, setBoardSize] = useState<number>(15);
  const [showHeatmap, setShowHeatmap] = useState<boolean>(false);
  const [hoverScore, setHoverScore] = useState<{
    row: number;
    col: number;
    score: number;
  } | null>(null);

  // Strategy files in current workspace (e.g. strategies/my_strategy.py)
  const workspaceStrategyPaths = useMemo(() => {
    const paths = Object.keys(workspace.files).filter(
      (p) =>
        p.endsWith('.py') &&
        !p.startsWith('gomoku/') &&
        !p.startsWith('tests/') &&
        !p.endsWith('__init__.py')
    );
    return paths.sort((a, b) =>
      a === 'strategies/my_strategy.py' ? -1 : b === 'strategies/my_strategy.py' ? 1 : a.localeCompare(b)
    );
  }, [workspace.files]);

  const [selectedSourcePath, setSelectedSourcePath] = useState<string>(
    workspaceStrategyPaths[0] ?? 'strategies/my_strategy.py'
  );
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  useEffect(() => {
    if (
      workspaceStrategyPaths.length > 0 &&
      !workspaceStrategyPaths.includes(selectedSourcePath)
    ) {
      setSelectedSourcePath(workspaceStrategyPaths[0]);
    }
  }, [workspaceStrategyPaths, selectedSourcePath]);

  // All selectable strategies: Workspace Drafts + Uploaded Student Strategies + Built-in Bots
  const allStrategies: StrategySourceSpec[] = useMemo(() => {
    const draftSpecs: StrategySourceSpec[] = workspaceStrategyPaths.map((p) => ({
      id: `workspace:${p}`,
      label: `Workspace Draft (${p})`,
      studentName: 'Workspace Draft',
      strategyName: p,
      kind: 'workspace',
      sourceCode: workspace.files[p]?.content ?? '',
    }));

    const uploadedSpecs: StrategySourceSpec[] = uploadedStrategies.map((u) => ({
      id: `uploaded:${u.studentKey}`,
      label: `${u.studentName} — ${u.strategyName} (v${u.version})`,
      studentName: u.studentName,
      strategyName: u.strategyName,
      kind: 'uploaded',
      version: u.version,
      sourceCode: u.sourceCode,
    }));

    return [
      ...draftSpecs,
      ...uploadedSpecs,
      ...REPO_STRATEGY_SPECS,
      ...BUILTIN_STRATEGY_SPECS,
    ];
  }, [workspaceStrategyPaths, workspace.files, uploadedStrategies]);

  const findStrategy = useCallback(
    (id: string): StrategySourceSpec =>
      allStrategies.find((s) => s.id === id) ?? BUILTIN_STRATEGY_SPECS[0],
    [allStrategies]
  );

  // ==================== MODE 1: HUMAN VS AI STATE ====================
  const [humanColor, setHumanColor] = useState<1 | 2>(1);
  const [humanAiId, setHumanAiId] = useState<string>(
    workspaceStrategyPaths[0]
      ? `workspace:${workspaceStrategyPaths[0]}`
      : BUILTIN_STRATEGY_SPECS[2].id
  );
  const [humanMoves, setHumanMoves] = useState<MoveEntry[]>([]);
  const [humanWinner, setHumanWinner] = useState<number>(0);
  const [humanWinningLine, setHumanWinningLine] = useState<[number, number][]>([]);
  const [humanDraw, setHumanDraw] = useState<boolean>(false);
  const [humanThinking, setHumanThinking] = useState<boolean>(false);
  const [humanLastScores, setHumanLastScores] = useState<Record<string, number> | null>(
    null
  );
  const [humanLastMs, setHumanLastMs] = useState<number | null>(null);
  const [humanError, setHumanError] = useState<string | null>(null);
  const humanSessionRef = useRef(0);

  const humanGrid = useMemo(
    () => buildGridAtStep(boardSize, humanMoves, humanMoves.length),
    [boardSize, humanMoves]
  );
  const humanTurn: 1 | 2 = humanMoves.length % 2 === 0 ? 1 : 2;
  const humanGameOver = humanWinner !== 0 || humanDraw;

  const triggerAiTurn = useCallback(
    async (
      currentMoves: MoveEntry[],
      aiPlayer: 1 | 2,
      size: number,
      stratId: string,
      sessionToken: number
    ) => {
      setHumanThinking(true);
      setHumanError(null);
      const grid = buildGridAtStep(size, currentMoves, currentMoves.length);
      const strat = findStrategy(stratId);

      // Ensure latest /workspace gomoku engine files are synced
      await kernel.syncWorkspaceFiles(workspace.files);
      const res = await computeGomokuMove(kernel, {
        size,
        grid,
        player: aiPlayer,
        strategy: strat,
        includeScores: true,
      });

      if (humanSessionRef.current !== sessionToken) return;
      setHumanThinking(false);

      if (!res.ok || res.row === undefined || res.col === undefined) {
        setHumanError(res.error ?? 'AI move failed');
        return;
      }

      const nextMove: MoveEntry = {
        turn: currentMoves.length + 1,
        player: aiPlayer,
        row: res.row,
        col: res.col,
        durationMs: res.durationMs,
        scores: res.scores,
      };
      const updated = [...currentMoves, nextMove];
      setHumanMoves(updated);
      setHumanLastScores(res.scores ?? null);
      setHumanLastMs(res.durationMs);
      if (res.winner && res.winner !== 0) {
        setHumanWinner(res.winner);
        setHumanWinningLine(res.winningLine ?? []);
      } else if (res.isFull) {
        setHumanDraw(true);
      }
    },
    [findStrategy, kernel, workspace.files]
  );

  const startNewHumanGame = useCallback(
    (nextColor = humanColor, nextSize = boardSize, nextAiId = humanAiId) => {
      humanSessionRef.current += 1;
      const token = humanSessionRef.current;
      setHumanMoves([]);
      setHumanWinner(0);
      setHumanWinningLine([]);
      setHumanDraw(false);
      setHumanLastScores(null);
      setHumanLastMs(null);
      setHumanError(null);
      setHumanThinking(false);

      if (nextColor === 2) {
        // AI plays Black (first)
        void triggerAiTurn([], 1, nextSize, nextAiId, token);
      }
    },
    [boardSize, humanAiId, humanColor, triggerAiTurn]
  );

  const handleHumanCellClick = (row: number, col: number) => {
    if (humanGameOver || humanThinking || humanTurn !== humanColor) return;
    if (humanGrid[row][col] !== 0) return;

    const nextMove: MoveEntry = {
      turn: humanMoves.length + 1,
      player: humanColor,
      row,
      col,
    };
    const updated = [...humanMoves, nextMove];
    const nextGrid = buildGridAtStep(boardSize, updated, updated.length);
    const { winner, winningLine } = checkWinnerTS(nextGrid, row, col);

    setHumanMoves(updated);
    setHumanError(null);

    if (winner !== 0) {
      setHumanWinner(winner);
      setHumanWinningLine(winningLine);
      return;
    }
    if (updated.length >= boardSize * boardSize) {
      setHumanDraw(true);
      return;
    }

    const aiPlayer: 1 | 2 = humanColor === 1 ? 2 : 1;
    void triggerAiTurn(
      updated,
      aiPlayer,
      boardSize,
      humanAiId,
      humanSessionRef.current
    );
  };

  const handleUndoHuman = () => {
    if (humanThinking || humanMoves.length === 0) return;
    // Undo back to human's turn
    const popCount =
      humanMoves.length >= 2 && humanMoves[humanMoves.length - 1].player !== humanColor
        ? 2
        : 1;
    const trimmed = humanMoves.slice(0, Math.max(0, humanMoves.length - popCount));
    setHumanMoves(trimmed);
    setHumanWinner(0);
    setHumanWinningLine([]);
    setHumanDraw(false);
    setHumanError(null);
    const lastAi = [...trimmed].reverse().find((m) => m.scores);
    setHumanLastScores(lastAi?.scores ?? null);
  };

  // ==================== MODE 2: STRATEGY VS STRATEGY (WATCH + REPLAY) ====================
  const [watchBlackId, setWatchBlackId] = useState<string>(
    workspaceStrategyPaths[0]
      ? `workspace:${workspaceStrategyPaths[0]}`
      : BUILTIN_STRATEGY_SPECS[2].id
  );
  const [watchWhiteId, setWatchWhiteId] = useState<string>(
    BUILTIN_STRATEGY_SPECS[2].id
  );
  const [watchMoves, setWatchMoves] = useState<MoveEntry[]>([]);
  const [watchStep, setWatchStep] = useState<number>(0);
  const [watchSize, setWatchSize] = useState<number>(15);
  const [watchWinner, setWatchWinner] = useState<number>(0);
  const [watchWinningLine, setWatchWinningLine] = useState<[number, number][]>([]);
  const [watchForfeit, setWatchForfeit] = useState<string | null>(null);
  const [watchRunning, setWatchRunning] = useState<boolean>(false);
  const [watchPaused, setWatchPaused] = useState<boolean>(false);
  const [watchSpeedMs, setWatchSpeedMs] = useState<number>(350);
  const [watchTitle, setWatchTitle] = useState<string>('');
  const watchCancelRef = useRef(false);
  const watchPausedRef = useRef(false);
  const watchSpeedRef = useRef(350);
  watchPausedRef.current = watchPaused;
  watchSpeedRef.current = watchSpeedMs;

  const watchGrid = useMemo(
    () => buildGridAtStep(watchSize, watchMoves, watchStep),
    [watchSize, watchMoves, watchStep]
  );
  const watchCurrentMove = watchStep > 0 ? watchMoves[watchStep - 1] : null;
  const watchIsAtEnd = watchStep === watchMoves.length;

  const stopWatchMatch = () => {
    watchCancelRef.current = true;
    setWatchRunning(false);
    setWatchPaused(false);
  };

  const runWatchMatch = async () => {
    watchCancelRef.current = false;
    setWatchPaused(false);
    setWatchRunning(true);
    setWatchSize(boardSize);
    setWatchMoves([]);
    setWatchStep(0);
    setWatchWinner(0);
    setWatchWinningLine([]);
    setWatchForfeit(null);

    const blackStrat = findStrategy(watchBlackId);
    const whiteStrat = findStrategy(watchWhiteId);
    setWatchTitle(`${blackStrat.label} (Black) vs. ${whiteStrat.label} (White)`);

    await kernel.syncWorkspaceFiles(workspace.files);

    const moves: MoveEntry[] = [];
    const maxTurns = boardSize * boardSize;

    for (let turn = 1; turn <= maxTurns; turn++) {
      while (watchPausedRef.current && !watchCancelRef.current) {
        await new Promise((r) => setTimeout(r, 120));
      }
      if (watchCancelRef.current) break;

      const player: 1 | 2 = turn % 2 === 1 ? 1 : 2;
      const strat = player === 1 ? blackStrat : whiteStrat;
      const grid = buildGridAtStep(boardSize, moves, moves.length);

      const res = await computeGomokuMove(kernel, {
        size: boardSize,
        grid,
        player,
        strategy: strat,
        includeScores: true,
      });

      if (watchCancelRef.current) break;

      if (!res.ok || res.row === undefined || res.col === undefined) {
        const opp = player === 1 ? 2 : 1;
        setWatchWinner(opp);
        setWatchForfeit(
          `${player === 1 ? 'Black' : 'White'} forfeited: ${res.error ?? 'Error'}`
        );
        break;
      }

      moves.push({
        turn,
        player,
        row: res.row,
        col: res.col,
        durationMs: res.durationMs,
        scores: res.scores,
      });
      setWatchMoves([...moves]);
      setWatchStep(moves.length);

      if (res.winner && res.winner !== 0) {
        setWatchWinner(res.winner);
        setWatchWinningLine(res.winningLine ?? []);
        break;
      }
      if (res.isFull) {
        setWatchWinner(0);
        break;
      }

      if (watchSpeedRef.current > 0) {
        await new Promise((r) => setTimeout(r, watchSpeedRef.current));
      }
    }

    setWatchRunning(false);
  };

  const loadReplayIntoWatch = (match: CompletedMatchRecord) => {
    stopWatchMatch();
    setWatchSize(match.boardSize);
    setWatchMoves(match.moves);
    setWatchStep(match.moves.length);
    setWatchWinner(match.winner);
    setWatchWinningLine(match.winningLine);
    setWatchForfeit(match.forfeitReason ?? null);
    setWatchTitle(`${match.blackLabel} (Black) vs. ${match.whiteLabel} (White)`);
    setMode('watch');
  };

  // ==================== MODE 3: CLASS TOURNAMENT STATE ====================
  const [selectedTourneyIds, setSelectedTourneyIds] = useState<Set<string>>(() => {
    const defaults = new Set<string>([
      ...REPO_STRATEGY_SPECS.map((r) => r.id),
      ...BUILTIN_STRATEGY_SPECS.map((b) => b.id),
    ]);
    if (workspaceStrategyPaths[0]) defaults.add(`workspace:${workspaceStrategyPaths[0]}`);
    for (const u of uploadedStrategies) defaults.add(`uploaded:${u.studentKey}`);
    return defaults;
  });
  const [gamesPerPair, setGamesPerPair] = useState<1 | 2>(2);
  const [tourneyRunning, setTourneyRunning] = useState(false);
  const [tourneyProgress, setTourneyProgress] = useState<{
    done: number;
    total: number;
    label: string;
  } | null>(null);
  const [standings, setStandings] = useState<StandingRow[]>([]);
  const [tourneyMatches, setTourneyMatches] = useState<CompletedMatchRecord[]>([]);
  const tourneyCancelRef = useRef(false);

  // Auto-select newly uploaded student strategies in Tournament checklist
  useEffect(() => {
    setSelectedTourneyIds((prev) => {
      const next = new Set(prev);
      for (const u of uploadedStrategies) next.add(`uploaded:${u.studentKey}`);
      return next;
    });
  }, [uploadedStrategies]);

  const toggleTourneyParticipant = (id: string) => {
    setSelectedTourneyIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const runClassTournament = async () => {
    const participants = allStrategies.filter((s) => selectedTourneyIds.has(s.id));
    if (participants.length < 2) {
      onNotify('Select at least 2 strategies to run a tournament.');
      return;
    }

    tourneyCancelRef.current = false;
    setTourneyRunning(true);
    setTourneyMatches([]);

    const table = new Map<string, StandingRow>();
    for (const p of participants) {
      table.set(p.id, {
        id: p.id,
        studentName: p.studentName,
        strategyLabel: p.strategyName,
        version: p.version,
        wins: 0,
        draws: 0,
        losses: 0,
        points: 0,
        totalMoveMs: 0,
        moveCount: 0,
        forfeits: 0,
      });
    }

    const sortStandings = () =>
      Array.from(table.values()).sort(
        (a, b) =>
          b.points - a.points ||
          b.wins - a.wins ||
          a.studentName.localeCompare(b.studentName)
      );

    setStandings(sortStandings());
    await kernel.syncWorkspaceFiles(workspace.files);

    const pairs: [StrategySourceSpec, StrategySourceSpec][] = [];
    for (let i = 0; i < participants.length; i++) {
      for (let j = i + 1; j < participants.length; j++) {
        pairs.push([participants[i], participants[j]]);
        if (gamesPerPair === 2) {
          pairs.push([participants[j], participants[i]]);
        }
      }
    }

    const completed: CompletedMatchRecord[] = [];

    for (let idx = 0; idx < pairs.length; idx++) {
      if (tourneyCancelRef.current) break;
      const [blackSpec, whiteSpec] = pairs[idx];
      setTourneyProgress({
        done: idx,
        total: pairs.length,
        label: `${blackSpec.studentName} (B) vs ${whiteSpec.studentName} (W)`,
      });

      const moves: MoveEntry[] = [];
      let winner = 0;
      let winningLine: [number, number][] = [];
      let forfeitReason: string | undefined;

      for (let turn = 1; turn <= boardSize * boardSize; turn++) {
        if (tourneyCancelRef.current) break;
        const player: 1 | 2 = turn % 2 === 1 ? 1 : 2;
        const spec = player === 1 ? blackSpec : whiteSpec;
        const grid = buildGridAtStep(boardSize, moves, moves.length);

        const res = await computeGomokuMove(kernel, {
          size: boardSize,
          grid,
          player,
          strategy: spec,
          includeScores: false,
        });

        const rowStats = table.get(spec.id)!;
        rowStats.totalMoveMs += res.durationMs;
        rowStats.moveCount += 1;

        if (!res.ok || res.row === undefined || res.col === undefined) {
          winner = player === 1 ? 2 : 1;
          rowStats.forfeits += 1;
          forfeitReason = `${spec.studentName} error: ${res.error ?? 'Unknown error'}`;
          break;
        }

        moves.push({
          turn,
          player,
          row: res.row,
          col: res.col,
          durationMs: res.durationMs,
        });

        if (res.winner && res.winner !== 0) {
          winner = res.winner;
          winningLine = res.winningLine ?? [];
          break;
        }
        if (res.isFull) {
          winner = 0;
          break;
        }
      }

      if (tourneyCancelRef.current) break;

      const bRow = table.get(blackSpec.id)!;
      const wRow = table.get(whiteSpec.id)!;
      if (winner === 1) {
        bRow.wins += 1;
        bRow.points += 3;
        wRow.losses += 1;
      } else if (winner === 2) {
        wRow.wins += 1;
        wRow.points += 3;
        bRow.losses += 1;
      } else {
        bRow.draws += 1;
        bRow.points += 1;
        wRow.draws += 1;
        wRow.points += 1;
      }

      completed.push({
        id: `match_${idx}_${Date.now()}`,
        boardSize,
        blackLabel: blackSpec.label,
        whiteLabel: whiteSpec.label,
        winner,
        moves,
        winningLine,
        forfeitReason,
      });

      setStandings(sortStandings());
      setTourneyMatches([...completed]);
    }

    setTourneyProgress({
      done: completed.length,
      total: pairs.length,
      label: tourneyCancelRef.current ? 'Tournament stopped' : 'Tournament complete!',
    });
    setTourneyRunning(false);
  };

  // ==================== UPLOAD STRATEGY FROM WORKSPACE ====================
  const handleUploadFromWorkspace = async () => {
    const file = workspace.files[selectedSourcePath];
    if (!file) {
      setUploadStatus({
        ok: false,
        message: `File ${selectedSourcePath} not found in workspace.`,
      });
      return;
    }

    setUploading(true);
    setUploadStatus(null);
    try {
      await kernel.syncWorkspaceFiles(workspace.files);
      const validation = await validateGomokuStrategy(kernel, file.content);
      if (!validation.ok || !validation.studentName) {
        setUploadStatus({
          ok: false,
          message: validation.error ?? 'Strategy validation failed.',
        });
        return;
      }

      const saved = await onUploadStrategy({
        studentName: validation.studentName,
        strategyName: validation.strategyName ?? 'MyStrategy',
        sourceCode: file.content,
      });

      setUploadStatus({
        ok: true,
        message: `Uploaded ${saved.studentName} (${saved.strategyName} v${saved.version}) — smoke test passed in ${validation.sampleMs}ms!`,
      });
      onNotify(
        `Uploaded ${saved.studentName}'s strategy (v${saved.version}) to the Gomoku Arena!`
      );
    } finally {
      setUploading(false);
    }
  };

  const handleBoardSizeChange = (nextSize: number) => {
    setBoardSize(nextSize);
    startNewHumanGame(humanColor, nextSize, humanAiId);
  };

  return (
    <div className="max-w-7xl mx-auto p-4 space-y-4">
      {/* Arena Header & Upload Strip */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {/* Mode Tabs */}
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden text-xs">
            <button
              type="button"
              onClick={() => setMode('human')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold cursor-pointer ${
                mode === 'human'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <User className="w-3.5 h-3.5" /> Human vs. AI
            </button>
            <button
              type="button"
              onClick={() => setMode('watch')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold cursor-pointer ${
                mode === 'watch'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Swords className="w-3.5 h-3.5" /> Strategy vs. Strategy
            </button>
            <button
              type="button"
              onClick={() => setMode('tournament')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold cursor-pointer ${
                mode === 'tournament'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Trophy className="w-3.5 h-3.5" /> Class Tournament
            </button>
          </div>

          {/* Board Size Toggle */}
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden text-xs">
            <button
              type="button"
              onClick={() => handleBoardSizeChange(15)}
              className={`px-2.5 py-1.5 font-medium cursor-pointer ${
                boardSize === 15
                  ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              15×15
            </button>
            <button
              type="button"
              onClick={() => handleBoardSizeChange(9)}
              className={`px-2.5 py-1.5 font-medium cursor-pointer ${
                boardSize === 9
                  ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              9×9 Quick
            </button>
          </div>
        </div>

        {/* Upload Strategy from Workspace */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={selectedSourcePath}
            onChange={(e) => setSelectedSourcePath(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 font-mono text-xs"
            title="Select workspace strategy file to upload"
          >
            {workspaceStrategyPaths.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => onOpenStrategyFile(selectedSourcePath)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium cursor-pointer"
          >
            <Code2 className="w-3.5 h-3.5" /> Edit Code
          </button>
          <button
            type="button"
            onClick={() => void handleUploadFromWorkspace()}
            disabled={uploading || workspaceStrategyPaths.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-50 cursor-pointer"
          >
            {uploading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Upload className="w-3.5 h-3.5" />
            )}
            Upload Strategy to Arena
          </button>
        </div>
      </div>

      {/* Upload Validation Banner */}
      {uploadStatus && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs flex items-center justify-between gap-2 ${
            uploadStatus.ok
              ? 'border-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
              : 'border-rose-300 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {uploadStatus.ok ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{uploadStatus.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setUploadStatus(null)}
            className="underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* ==================== MODE 1: HUMAN VS AI ==================== */}
      {mode === 'human' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <GomokuBoard
              size={boardSize}
              grid={humanGrid}
              lastMove={
                humanMoves.length > 0
                  ? [
                      humanMoves[humanMoves.length - 1].row,
                      humanMoves[humanMoves.length - 1].col,
                    ]
                  : null
              }
              winningLine={humanWinningLine}
              interactive={!humanGameOver && !humanThinking && humanTurn === humanColor}
              hoverPlayer={humanColor}
              onCellClick={handleHumanCellClick}
              showHeatmap={showHeatmap}
              scores={humanLastScores}
              onHoverScore={setHoverScore}
            />
          </div>

          <div className="lg:col-span-5 space-y-3 text-xs">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-bold text-sm">Human vs. AI Match</span>
                {humanThinking ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-medium">
                    <Loader2 className="w-3 h-3 animate-spin" /> AI Thinking...
                  </span>
                ) : humanWinner !== 0 ? (
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-bold">
                    {humanWinner === humanColor ? 'You Win!' : 'AI Wins!'}
                  </span>
                ) : humanDraw ? (
                  <span className="px-2.5 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 font-bold">
                    Draw
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 font-medium">
                    {humanTurn === 1 ? 'Black' : 'White'} to play
                  </span>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="font-medium block text-slate-500">AI Opponent</label>
                <select
                  value={humanAiId}
                  onChange={(e) => {
                    setHumanAiId(e.target.value);
                    startNewHumanGame(humanColor, boardSize, e.target.value);
                  }}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
                >
                  {allStrategies.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 font-medium">Play as:</span>
                <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => {
                      setHumanColor(1);
                      startNewHumanGame(1, boardSize, humanAiId);
                    }}
                    className={`px-3 py-1 font-medium cursor-pointer ${
                      humanColor === 1
                        ? 'bg-slate-900 text-white'
                        : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    Black (First)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setHumanColor(2);
                      startNewHumanGame(2, boardSize, humanAiId);
                    }}
                    className={`px-3 py-1 font-medium cursor-pointer ${
                      humanColor === 2
                        ? 'bg-slate-900 text-white'
                        : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    White (Second)
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => startNewHumanGame()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> New Game
                </button>
                <button
                  type="button"
                  onClick={handleUndoHuman}
                  disabled={humanThinking || humanMoves.length === 0}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                >
                  <Undo2 className="w-3.5 h-3.5" /> Undo
                </button>
                <button
                  type="button"
                  onClick={() => setShowHeatmap((v) => !v)}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border font-medium cursor-pointer ${
                    showHeatmap
                      ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                      : 'border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Flame className="w-3.5 h-3.5" /> Show AI Scores
                </button>
              </div>

              {humanLastMs !== null && (
                <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-slate-500">
                  <span>Last AI move time:</span>
                  <span
                    className={`font-mono font-semibold ${
                      humanLastMs > SLOW_MOVE_WARN_MS
                        ? 'text-amber-600'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {humanLastMs.toFixed(1)} ms
                    {humanLastMs > SLOW_MOVE_WARN_MS ? ' (Slow >2s)' : ''}
                  </span>
                </div>
              )}

              {showHeatmap && hoverScore && (
                <div className="rounded-lg bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 px-3 py-2 font-mono">
                  Cell {coordLabel(hoverScore.row, hoverScore.col)} → score_board() ={' '}
                  <strong>{hoverScore.score}</strong>
                </div>
              )}

              {humanError && (
                <div className="rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 p-2.5 text-rose-700 dark:text-rose-300 font-mono">
                  {humanError}
                </div>
              )}
            </div>

            {/* Move History */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
              <div className="font-semibold text-slate-600 dark:text-slate-300">
                Move Log ({humanMoves.length})
              </div>
              <div className="max-h-52 overflow-y-auto space-y-1 font-mono text-[11px]">
                {humanMoves.length === 0 ? (
                  <div className="text-slate-400">
                    Click any intersection on the board to place your first stone.
                  </div>
                ) : (
                  [...humanMoves].reverse().map((m) => (
                    <div
                      key={m.turn}
                      className="flex items-center justify-between px-2 py-1 rounded bg-slate-50 dark:bg-slate-950/60"
                    >
                      <span>
                        #{m.turn} {m.player === 1 ? '● Black' : '○ White'} →{' '}
                        <strong>{coordLabel(m.row, m.col)}</strong>
                      </span>
                      {m.durationMs !== undefined && (
                        <span className="text-slate-400">{m.durationMs}ms</span>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODE 2: STRATEGY VS STRATEGY ==================== */}
      {mode === 'watch' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            {watchTitle && (
              <div className="text-xs font-semibold text-center text-slate-600 dark:text-slate-300">
                {watchTitle}
              </div>
            )}
            <GomokuBoard
              size={watchSize}
              grid={watchGrid}
              lastMove={
                watchCurrentMove
                  ? [watchCurrentMove.row, watchCurrentMove.col]
                  : null
              }
              winningLine={watchIsAtEnd ? watchWinningLine : []}
              interactive={false}
              showHeatmap={showHeatmap}
              scores={watchCurrentMove?.scores ?? null}
              onHoverScore={setHoverScore}
            />

            {/* Replay Scrubber Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setWatchStep(0)}
                  disabled={watchStep === 0}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-30 cursor-pointer"
                  title="Jump to start"
                >
                  <SkipBack className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setWatchStep((s) => Math.max(0, s - 1))}
                  disabled={watchStep === 0}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-30 cursor-pointer"
                  title="Previous move"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="px-2 font-mono">
                  Move {watchStep} / {watchMoves.length}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setWatchStep((s) => Math.min(watchMoves.length, s + 1))
                  }
                  disabled={watchStep >= watchMoves.length}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-30 cursor-pointer"
                  title="Next move"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setWatchStep(watchMoves.length)}
                  disabled={watchStep >= watchMoves.length}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-30 cursor-pointer"
                  title="Jump to end"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => setShowHeatmap((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-medium cursor-pointer ${
                  showHeatmap
                    ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-300 dark:border-slate-700'
                }`}
              >
                <Flame className="w-3.5 h-3.5" /> Scores
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 space-y-3 text-xs">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
              <div className="font-bold text-sm">Head-to-Head AI Match</div>

              <div className="space-y-1">
                <label className="font-medium text-slate-500 block">
                  ● Black (Moves First)
                </label>
                <select
                  value={watchBlackId}
                  onChange={(e) => setWatchBlackId(e.target.value)}
                  disabled={watchRunning}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2"
                >
                  {allStrategies.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="font-medium text-slate-500 block">
                  ○ White (Moves Second)
                </label>
                <select
                  value={watchWhiteId}
                  onChange={(e) => setWatchWhiteId(e.target.value)}
                  disabled={watchRunning}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2"
                >
                  {allStrategies.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 font-medium">Speed:</span>
                <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
                  {[
                    { label: 'Fast', ms: 60 },
                    { label: 'Normal', ms: 350 },
                    { label: 'Slow', ms: 900 },
                  ].map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => setWatchSpeedMs(opt.ms)}
                      className={`px-2.5 py-1 cursor-pointer ${
                        watchSpeedMs === opt.ms
                          ? 'bg-indigo-600 text-white font-semibold'
                          : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                {!watchRunning ? (
                  <button
                    type="button"
                    onClick={() => void runWatchMatch()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" /> Start Match
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setWatchPaused((p) => !p)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer"
                    >
                      {watchPaused ? (
                        <>
                          <Play className="w-3.5 h-3.5" /> Resume
                        </>
                      ) : (
                        <>
                          <Pause className="w-3.5 h-3.5" /> Pause
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={stopWatchMatch}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-rose-600 text-white font-semibold cursor-pointer"
                    >
                      <Square className="w-3.5 h-3.5 fill-current" /> Stop
                    </button>
                  </>
                )}
              </div>

              {!watchRunning && watchMoves.length > 0 && (
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3 font-semibold">
                  Result:{' '}
                  {watchWinner === 1
                    ? '● Black Wins!'
                    : watchWinner === 2
                      ? '○ White Wins!'
                      : 'Draw'}{' '}
                  ({watchMoves.length} moves)
                  {watchForfeit && (
                    <div className="text-rose-600 dark:text-rose-400 font-normal mt-1">
                      {watchForfeit}
                    </div>
                  )}
                </div>
              )}

              {showHeatmap && hoverScore && (
                <div className="rounded-lg bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 px-3 py-2 font-mono">
                  Cell {coordLabel(hoverScore.row, hoverScore.col)} → score_board() ={' '}
                  <strong>{hoverScore.score}</strong>
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
              <div className="font-semibold">Click any move to inspect</div>
              <div className="max-h-56 overflow-y-auto space-y-1 font-mono text-[11px]">
                {watchMoves.map((m) => (
                  <button
                    key={m.turn}
                    type="button"
                    onClick={() => setWatchStep(m.turn)}
                    className={`w-full flex items-center justify-between px-2 py-1 rounded text-left cursor-pointer ${
                      watchStep === m.turn
                        ? 'bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-200 font-semibold'
                        : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span>
                      #{m.turn} {m.player === 1 ? '● Black' : '○ White'} →{' '}
                      {coordLabel(m.row, m.col)}
                    </span>
                    <span
                      className={
                        (m.durationMs ?? 0) > SLOW_MOVE_WARN_MS
                          ? 'text-amber-600'
                          : 'text-slate-400'
                      }
                    >
                      {m.durationMs ?? 0}ms
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODE 3: CLASS TOURNAMENT ==================== */}
      {mode === 'tournament' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start text-xs">
          {/* Participants Checklist */}
          <div className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-sm">Arena Strategy Pool</span>
              <span className="text-slate-500">
                {REPO_STRATEGY_SPECS.length} repo · {uploadedStrategies.length} local
              </span>
            </div>

            <div className="space-y-1.5 max-h-72 overflow-y-auto">
              {allStrategies.map((s) => {
                const checked = selectedTourneyIds.has(s.id);
                return (
                  <div
                    key={s.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 px-2.5 py-2"
                  >
                    <label className="flex items-center gap-2 cursor-pointer min-w-0 flex-1">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={tourneyRunning}
                        onChange={() => toggleTourneyParticipant(s.id)}
                        className="accent-indigo-600"
                      />
                      <div className="min-w-0">
                        <div className="font-semibold truncate">
                          {s.studentName}
                          {s.version ? ` (v${s.version})` : ''}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {s.strategyName} · {s.kind}
                        </div>
                      </div>
                    </label>
                    {s.kind === 'uploaded' && !tourneyRunning && (
                      <button
                        type="button"
                        onClick={() =>
                          void onDeleteStrategy(s.id.replace('uploaded:', ''))
                        }
                        className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                        title="Remove uploaded strategy"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
              <span className="text-slate-500">Games per pair:</span>
              <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
                <button
                  type="button"
                  disabled={tourneyRunning}
                  onClick={() => setGamesPerPair(2)}
                  className={`px-2.5 py-1 cursor-pointer ${
                    gamesPerPair === 2
                      ? 'bg-indigo-600 text-white font-semibold'
                      : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  2 (Swap Colors)
                </button>
                <button
                  type="button"
                  disabled={tourneyRunning}
                  onClick={() => setGamesPerPair(1)}
                  className={`px-2.5 py-1 cursor-pointer ${
                    gamesPerPair === 1
                      ? 'bg-indigo-600 text-white font-semibold'
                      : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  1
                </button>
              </div>
            </div>

            <div className="flex gap-2">
              {!tourneyRunning ? (
                <button
                  type="button"
                  onClick={() => void runClassTournament()}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer"
                >
                  <Trophy className="w-3.5 h-3.5" /> Run Round-Robin ({boardSize}×
                  {boardSize})
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    tourneyCancelRef.current = true;
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-rose-600 text-white font-semibold cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5 fill-current" /> Stop Tournament
                </button>
              )}
            </div>

            {tourneyProgress && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-slate-500">
                  <span className="truncate">{tourneyProgress.label}</span>
                  <span className="font-mono">
                    {tourneyProgress.done}/{tourneyProgress.total}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-indigo-600 transition-all"
                    style={{
                      width: `${
                        tourneyProgress.total > 0
                          ? (tourneyProgress.done / tourneyProgress.total) * 100
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Leaderboard + Replays */}
          <div className="lg:col-span-8 space-y-4">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
              <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <span className="font-bold text-sm">Tournament Leaderboard</span>
                <span className="text-slate-500">Win = 3 pts · Draw = 1 pt</span>
              </div>
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="px-3 py-2 font-semibold">#</th>
                    <th className="px-3 py-2 font-semibold">Student</th>
                    <th className="px-3 py-2 font-semibold">Strategy</th>
                    <th className="px-3 py-2 font-semibold">W-D-L</th>
                    <th className="px-3 py-2 font-semibold">Pts</th>
                    <th className="px-3 py-2 font-semibold">Avg ms</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {standings.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-4 py-6 text-center text-slate-400"
                      >
                        Upload student strategies above, select participants on the left, and click{' '}
                        <strong>Run Round-Robin</strong>. (Tip: 9×9 Quick runs tournaments super fast!)
                      </td>
                    </tr>
                  ) : (
                    standings.map((row, idx) => (
                      <tr key={row.id}>
                        <td className="px-3 py-2 font-bold">{idx + 1}</td>
                        <td className="px-3 py-2 font-semibold">
                          {row.studentName}
                          {row.version ? (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-[10px]">
                              v{row.version}
                            </span>
                          ) : null}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-500">
                          {row.strategyLabel}
                        </td>
                        <td className="px-3 py-2 font-mono">
                          {row.wins}-{row.draws}-{row.losses}
                          {row.forfeits > 0 && (
                            <span className="ml-1 text-rose-500">
                              ({row.forfeits} err)
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 font-bold text-indigo-600 dark:text-indigo-400">
                          {row.points}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-500">
                          {row.moveCount > 0
                            ? `${(row.totalMoveMs / row.moveCount).toFixed(1)}`
                            : '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {tourneyMatches.length > 0 && (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
                <div className="font-bold text-sm">
                  Completed Matches ({tourneyMatches.length})
                </div>
                <div className="max-h-60 overflow-y-auto space-y-1.5">
                  {tourneyMatches.map((m, i) => (
                    <div
                      key={m.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2"
                    >
                      <div>
                        <span className="font-semibold">Game {i + 1}:</span>{' '}
                        ● {m.blackLabel} vs ○ {m.whiteLabel}
                        <span className="ml-2 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 font-medium">
                          {m.winner === 1
                            ? 'Black Won'
                            : m.winner === 2
                              ? 'White Won'
                              : 'Draw'}{' '}
                          ({m.moves.length} moves)
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => loadReplayIntoWatch(m)}
                        className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline cursor-pointer"
                      >
                        Replay →
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
