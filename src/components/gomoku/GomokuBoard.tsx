import React, { useMemo, useState } from 'react';

interface GomokuBoardProps {
  size: number;
  grid: number[][];
  lastMove: [number, number] | null;
  winningLine: [number, number][];
  interactive: boolean;
  hoverPlayer?: 1 | 2;
  onCellClick?: (row: number, col: number) => void;
  showHeatmap: boolean;
  scores?: Record<string, number> | null;
  onHoverScore?: (info: { row: number; col: number; score: number } | null) => void;
}

function formatCompactScore(v: number): string {
  const abs = Math.abs(v);
  if (abs >= 1_000_000) return `${(v / 1_000_000).toFixed(abs >= 10_000_000 ? 0 : 1)}M`;
  if (abs >= 1_000) return `${(v / 1_000).toFixed(abs >= 10_000 ? 0 : 1)}k`;
  if (Number.isInteger(v)) return String(v);
  return v.toFixed(1);
}

function getStarPoints(size: number): [number, number][] {
  if (size === 15) {
    return [
      [3, 3],
      [3, 11],
      [7, 7],
      [11, 3],
      [11, 11],
    ];
  }
  if (size === 9) {
    return [
      [2, 2],
      [2, 6],
      [4, 4],
      [6, 2],
      [6, 6],
    ];
  }
  const mid = Math.floor(size / 2);
  return [[mid, mid]];
}

export const GomokuBoard: React.FC<GomokuBoardProps> = ({
  size,
  grid,
  lastMove,
  winningLine,
  interactive,
  hoverPlayer = 1,
  onCellClick,
  showHeatmap,
  scores,
  onHoverScore,
}) => {
  const [hoverCell, setHoverCell] = useState<[number, number] | null>(null);

  const cellPx = size <= 9 ? 44 : 32;
  const pad = 30;
  const dim = pad * 2 + cellPx * (size - 1);

  const winSet = useMemo(() => {
    const s = new Set<string>();
    for (const [r, c] of winningLine) s.add(`${r},${c}`);
    return s;
  }, [winningLine]);

  const scoreBounds = useMemo(() => {
    if (!scores) return null;
    const vals = Object.values(scores).filter((v) => Number.isFinite(v));
    if (vals.length === 0) return null;
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    return { min, max };
  }, [scores]);

  const starPoints = useMemo(() => getStarPoints(size), [size]);

  const colLabel = (c: number) => String.fromCharCode(65 + c);

  return (
    <div className="w-full flex justify-center select-none">
      <svg
        viewBox={`0 0 ${dim} ${dim}`}
        className="w-full max-w-[540px] h-auto rounded-2xl shadow-md border-2 border-amber-800/40"
        role="grid"
        aria-label={`${size} by ${size} Gomoku board`}
      >
        <defs>
          <radialGradient id="gomoku-black-stone" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#52525b" />
            <stop offset="45%" stopColor="#18181b" />
            <stop offset="100%" stopColor="#09090b" />
          </radialGradient>
          <radialGradient id="gomoku-white-stone" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="70%" stopColor="#e2e8f0" />
            <stop offset="100%" stopColor="#cbd5e1" />
          </radialGradient>
        </defs>

        {/* Wood Board Surface */}
        <rect x="0" y="0" width={dim} height={dim} rx="14" fill="#e6ba73" />
        <rect
          x="6"
          y="6"
          width={dim - 12}
          height={dim - 12}
          rx="10"
          fill="none"
          stroke="#9a6b2f"
          strokeOpacity="0.45"
          strokeWidth="1.5"
        />

        {/* Grid Lines */}
        {Array.from({ length: size }).map((_, i) => {
          const pos = pad + i * cellPx;
          return (
            <g key={`grid-${i}`}>
              <line
                x1={pad}
                y1={pos}
                x2={dim - pad}
                y2={pos}
                stroke="#5c3d16"
                strokeWidth={i === 0 || i === size - 1 ? 1.5 : 1}
                strokeOpacity="0.85"
              />
              <line
                x1={pos}
                y1={pad}
                x2={pos}
                y2={dim - pad}
                stroke="#5c3d16"
                strokeWidth={i === 0 || i === size - 1 ? 1.5 : 1}
                strokeOpacity="0.85"
              />
              {/* Coordinate labels */}
              <text
                x={pos}
                y={16}
                textAnchor="middle"
                fontSize="10"
                fontWeight="600"
                fill="#5c3d16"
                opacity="0.75"
              >
                {colLabel(i)}
              </text>
              <text
                x={13}
                y={pos + 3.5}
                textAnchor="middle"
                fontSize="10"
                fontWeight="600"
                fill="#5c3d16"
                opacity="0.75"
              >
                {i + 1}
              </text>
            </g>
          );
        })}

        {/* Star Points */}
        {starPoints.map(([r, c]) => (
          <circle
            key={`star-${r}-${c}`}
            cx={pad + c * cellPx}
            cy={pad + r * cellPx}
            r="3.2"
            fill="#472d0d"
          />
        ))}

        {/* Winning Line Highlight */}
        {winningLine.length >= 2 && (
          <line
            x1={pad + winningLine[0][1] * cellPx}
            y1={pad + winningLine[0][0] * cellPx}
            x2={pad + winningLine[winningLine.length - 1][1] * cellPx}
            y2={pad + winningLine[winningLine.length - 1][0] * cellPx}
            stroke="#22c55e"
            strokeWidth="6"
            strokeLinecap="round"
            strokeOpacity="0.65"
          />
        )}

        {/* Intersections, Heatmap, Hover Ghost & Stones */}
        {Array.from({ length: size }).map((_, r) =>
          Array.from({ length: size }).map((__, c) => {
            const cx = pad + c * cellPx;
            const cy = pad + r * cellPx;
            const stone = grid[r]?.[c] ?? 0;
            const key = `${r},${c}`;
            const rawScore = scores && key in scores ? scores[key] : undefined;
            const isLast = lastMove && lastMove[0] === r && lastMove[1] === c;
            const isWin = winSet.has(key);
            const isHovered =
              hoverCell && hoverCell[0] === r && hoverCell[1] === c;

            // Compute heatmap styling for empty scored cells
            let heatFill: string | null = null;
            let isMaxScore = false;
            if (showHeatmap && stone === 0 && rawScore !== undefined && scoreBounds) {
              const span = scoreBounds.max - scoreBounds.min;
              const t = span > 0 ? (rawScore - scoreBounds.min) / span : 0.5;
              isMaxScore = rawScore === scoreBounds.max;
              if (isMaxScore) {
                heatFill = 'rgba(16, 185, 129, 0.72)';
              } else {
                const alpha = 0.16 + t * 0.52;
                heatFill = `rgba(79, 70, 229, ${alpha.toFixed(2)})`;
              }
            }

            return (
              <g
                key={key}
                className={interactive && stone === 0 ? 'cursor-pointer' : ''}
                onMouseEnter={() => {
                  setHoverCell([r, c]);
                  if (rawScore !== undefined) {
                    onHoverScore?.({ row: r, col: c, score: rawScore });
                  } else {
                    onHoverScore?.(null);
                  }
                }}
                onMouseLeave={() => {
                  setHoverCell(null);
                  onHoverScore?.(null);
                }}
                onClick={() => {
                  if (interactive && stone === 0) {
                    onCellClick?.(r, c);
                  }
                }}
              >
                {/* Invisible generous hit target */}
                <rect
                  x={cx - cellPx / 2}
                  y={cy - cellPx / 2}
                  width={cellPx}
                  height={cellPx}
                  fill="transparent"
                />

                {/* Score Heatmap Overlay */}
                {heatFill && (
                  <>
                    <rect
                      x={cx - cellPx * 0.43}
                      y={cy - cellPx * 0.43}
                      width={cellPx * 0.86}
                      height={cellPx * 0.86}
                      rx="5"
                      fill={heatFill}
                      stroke={isMaxScore ? '#047857' : 'none'}
                      strokeWidth={isMaxScore ? 1.5 : 0}
                    />
                    <text
                      x={cx}
                      y={cy + 3}
                      textAnchor="middle"
                      fontSize={size <= 9 ? '10' : '8'}
                      fontWeight="700"
                      fill="#ffffff"
                    >
                      {formatCompactScore(rawScore!)}
                    </text>
                  </>
                )}

                {/* Hover Ghost Stone */}
                {interactive && stone === 0 && isHovered && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={cellPx * 0.4}
                    fill={hoverPlayer === 1 ? '#18181b' : '#ffffff'}
                    fillOpacity="0.45"
                    stroke={hoverPlayer === 1 ? '#000000' : '#475569'}
                    strokeOpacity="0.5"
                    strokeWidth="1"
                  />
                )}

                {/* Placed Stone */}
                {stone !== 0 && (
                  <>
                    <circle
                      cx={cx + 1}
                      cy={cy + 1.5}
                      r={cellPx * 0.42}
                      fill="rgba(0,0,0,0.25)"
                    />
                    <circle
                      cx={cx}
                      cy={cy}
                      r={cellPx * 0.42}
                      fill={
                        stone === 1
                          ? 'url(#gomoku-black-stone)'
                          : 'url(#gomoku-white-stone)'
                      }
                      stroke={stone === 1 ? '#09090b' : '#64748b'}
                      strokeWidth="1"
                    />
                    {isWin && (
                      <circle
                        cx={cx}
                        cy={cy}
                        r={cellPx * 0.19}
                        fill="#22c55e"
                        stroke="#ffffff"
                        strokeWidth="1.5"
                      />
                    )}
                    {!isWin && isLast && (
                      <circle
                        cx={cx}
                        cy={cy}
                        r={cellPx * 0.16}
                        fill="#ef4444"
                      />
                    )}
                  </>
                )}
              </g>
            );
          })
        )}
      </svg>
    </div>
  );
};
