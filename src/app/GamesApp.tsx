import React, { useState } from 'react';
import { VirtualOsState } from '../os/types';
import { Minesweeper } from './games/Minesweeper';
import { SnakeGame } from './games/SnakeGame';
import { BreakoutGame } from './games/BreakoutGame';
import { TetrisGame } from './games/TetrisGame';

interface GamesAppProps {
  initialGame?: 'minesweeper' | 'snake' | 'breakout' | 'tetris';
  highScores: VirtualOsState['highScores'];
  onUpdateHighScore: (patch: Partial<VirtualOsState['highScores']>) => void;
}

export function GamesApp({
  initialGame = 'minesweeper',
  highScores,
  onUpdateHighScore,
}: GamesAppProps) {
  const [active, setActive] = useState<'minesweeper' | 'snake' | 'breakout' | 'tetris'>(initialGame);

  const tabs: Array<{ id: typeof active; label: string }> = [
    { id: 'minesweeper', label: 'Démineur' },
    { id: 'snake', label: 'Serpent 98' },
    { id: 'breakout', label: 'Casse-Briques' },
    { id: 'tetris', label: 'Tétrablocs 95' },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#ece9d8] text-[12px]">
      <div className="flex flex-wrap gap-1 border-b border-[#b9b5aa] bg-[#e2dfd0] px-2 pt-1.5">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActive(t.id)}
            className={`rounded-t-[4px] border border-b-0 px-3 py-1.5 whitespace-nowrap ${
              active === t.id
                ? 'border-[#7f9db9] bg-white font-bold text-[#111827]'
                : 'border-transparent bg-[#d6d3c4] text-[#374151] hover:bg-[#e9e6d8]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        {active === 'minesweeper' && (
          <Minesweeper
            bestSec={highScores.minesweeperBestSec}
            onWinRecord={(sec) => {
              if (highScores.minesweeperBestSec === null || sec < highScores.minesweeperBestSec) {
                onUpdateHighScore({ minesweeperBestSec: sec });
              }
            }}
          />
        )}
        {active === 'snake' && (
          <SnakeGame
            highScore={highScores.snake}
            onScore={(s) => {
              if (s > highScores.snake) onUpdateHighScore({ snake: s });
            }}
          />
        )}
        {active === 'breakout' && (
          <BreakoutGame
            highScore={highScores.breakout}
            onScore={(s) => {
              if (s > highScores.breakout) onUpdateHighScore({ breakout: s });
            }}
          />
        )}
        {active === 'tetris' && (
          <TetrisGame
            highScore={highScores.tetris}
            onScore={(s) => {
              if (s > highScores.tetris) onUpdateHighScore({ tetris: s });
            }}
          />
        )}
      </div>
    </div>
  );
}
