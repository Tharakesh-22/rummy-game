import React, { useEffect, useState } from 'react';
import { TurnOrderResult, Card } from '../game/types';
import { CardView } from './CardView';
import { Trophy, ArrowRight, Dices, Clock } from 'lucide-react';

interface TurnOrderModalProps {
  turnOrderResult: TurnOrderResult;
  isHost: boolean;
  onContinue: () => void;
}

export const TurnOrderModal: React.FC<TurnOrderModalProps> = ({
  turnOrderResult,
  isHost,
  onContinue,
}) => {
  const [countdown, setCountdown] = useState<number>(5);

  useEffect(() => {
    const timer = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/85 backdrop-blur-md animate-in fade-in duration-200">
      <div
        id="turn-order-modal"
        className="w-full max-w-lg bg-[#0E1713] border-2 border-[#D4AF37]/60 rounded-2xl shadow-2xl p-4 sm:p-6 text-[#EAECEB] relative overflow-hidden"
      >
        {/* Ambient Top Glow */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-64 h-24 bg-[#D4AF37]/10 rounded-full blur-3xl pointer-events-none" />

        {/* Header */}
        <div className="text-center mb-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-[#1A2820] text-[#D4AF37] border border-[#D4AF37]/30 rounded-full text-xs font-bold uppercase tracking-wider mb-2">
            <Dices className="w-3.5 h-3.5" />
            <span>Turn-Order Mini-Game</span>
          </div>

          <h2 className="text-xl sm:text-2xl font-black font-display text-[#FAFBFB]">
            Determining Turn Order
          </h2>
          <p className="text-xs sm:text-sm text-[#8FA399] mt-1">
            Each player drew a temporary card. Highest rank starts Round 1 (Ace = 14, K = 13... 2 = 2).
          </p>
        </div>

        {/* Drawn Cards Display */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3 my-4">
          {turnOrderResult.entries.map((entry) => {
            const isWinner = entry.orderIndex === 1;
            return (
              <div
                key={entry.playerId}
                className={`flex flex-col items-center p-2.5 rounded-xl border transition-all ${
                  isWinner
                    ? 'bg-[#1F1908] border-[#D4AF37] shadow-lg shadow-[#D4AF37]/20 scale-102 ring-1 ring-[#D4AF37]'
                    : 'bg-[#121D18] border-[#22332A]'
                }`}
              >
                <div className="flex items-center gap-1 text-[10px] sm:text-xs font-bold uppercase tracking-wider mb-1.5">
                  <span className={isWinner ? 'text-[#D4AF37]' : 'text-[#8FA399]'}>
                    #{entry.orderIndex}
                  </span>
                  {isWinner && <Trophy className="w-3 h-3 text-[#D4AF37]" />}
                  <span className="truncate max-w-[85px] text-[#FAFBFB]">{entry.playerName}</span>
                </div>

                <div className="my-1 scale-90 sm:scale-100">
                  <CardView card={entry.card} size="sm" />
                </div>

                <div className="mt-1 flex items-center gap-1 text-[10px] text-[#A2B5AC]">
                  <span>Rank {entry.card.rank}</span>
                  <span>•</span>
                  <span className="font-mono text-[#D4AF37] font-bold">Val: {entry.rankValue}</span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Starter Announcement Banner */}
        <div className="p-3 bg-[#17251E] border border-[#2D4537] rounded-xl flex items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-[#D4AF37]/15 rounded-lg border border-[#D4AF37]/40">
              <Trophy className="w-4 h-4 text-[#D4AF37]" />
            </div>
            <div>
              <div className="text-xs sm:text-sm font-black text-[#FAFBFB]">
                <span className="text-[#D4AF37]">{turnOrderResult.starterPlayerName}</span> starts Round 1
              </div>
              <div className="text-[10px] text-[#8FA399]">
                Turn order: {turnOrderResult.entries.map((e) => e.playerName).join(' → ')}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 text-xs text-[#8FA399] font-mono shrink-0">
            <Clock className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span>{countdown}s</span>
          </div>
        </div>

        {/* Controls */}
        <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#1C2C23]">
          <span className="text-[11px] text-[#7A8A82]">
            Auto-starting Round 1 in {countdown}s...
          </span>

          <button
            id="btn-confirm-turn-order"
            onClick={onContinue}
            className="min-h-[40px] px-5 py-1.5 bg-[#D4AF37] hover:bg-[#E5C158] active:scale-95 text-[#0A0F0D] font-black font-display text-xs sm:text-sm rounded-xl shadow-lg shadow-[#D4AF37]/25 transition flex items-center gap-1.5 cursor-pointer select-none"
          >
            <span>{isHost ? 'Start Round 1 Now' : 'Got It'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
