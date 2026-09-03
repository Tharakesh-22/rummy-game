import React from 'react';
import { GameRoomState } from '../game/types';
import { Trophy, X, ShieldAlert, Skull, CheckCircle } from 'lucide-react';

interface ScoreboardModalProps {
  roomState: GameRoomState;
  myPlayerId: string;
  onClose: () => void;
}

export const ScoreboardModal: React.FC<ScoreboardModalProps> = ({
  roomState,
  myPlayerId,
  onClose,
}) => {
  // Sort players by total points ascending (lowest points is winning)
  const sortedPlayers = [...roomState.players].sort((a, b) => {
    if (a.status !== b.status) {
      return a.status === 'ACTIVE' ? -1 : 1;
    }
    return a.totalPoints - b.totalPoints;
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-lg bg-[#0D1411]/98 border border-[#23332A] rounded-3xl p-5 sm:p-6 text-[#FAFBFB] shadow-2xl shadow-black/90 ring-1 ring-[#D4AF37]/20">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#1D2A23] pb-3 mb-4">
          <div className="flex items-center gap-2">
            <Trophy className="w-5 h-5 text-[#D4AF37]" />
            <h3 className="text-lg font-display font-black tracking-tight text-[#FAFBFB]">
              Match Cumulative Scoreboard
            </h3>
          </div>

          <button
            onClick={onClose}
            className="p-1 text-[#8FA399] hover:text-[#FAFBFB] rounded-lg transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Elimination Rule Alert */}
        <div className="p-3 bg-[#080D0B] rounded-xl border border-[#1C2822] text-xs text-[#8FA399] flex items-center justify-between mb-4">
          <span>
            Max Point Limit: <strong className="text-[#E05252] font-black">{roomState.settings.maxPointLimit} pts</strong>
          </span>
          <span className="text-[11px] text-[#7A8A82]">
            Points &gt; {roomState.settings.maxPointLimit} = ELIMINATED
          </span>
        </div>

        {/* Score Table */}
        <div className="bg-[#070B09] border border-[#1C2822] rounded-2xl overflow-hidden mb-5">
          <div className="grid grid-cols-12 gap-2 p-3 bg-[#121A16] text-[11px] font-bold uppercase tracking-wider text-[#8FA399] border-b border-[#1E2B23]">
            <div className="col-span-1">#</div>
            <div className="col-span-6">Player</div>
            <div className="col-span-2 text-right">Points</div>
            <div className="col-span-3 text-right">Status</div>
          </div>

          <div className="divide-y divide-[#18231D]">
            {sortedPlayers.map((player, idx) => {
              const isMe = player.id === myPlayerId;
              const isEliminated = player.status === 'ELIMINATED';

              return (
                <div
                  key={player.id}
                  className={`grid grid-cols-12 gap-2 p-3 text-xs items-center ${
                    idx === 0 && !isEliminated ? 'bg-[#D4AF37]/10' : ''
                  } ${isEliminated ? 'opacity-50 bg-[#3B1516]/20' : ''}`}
                >
                  <div className="col-span-1 font-mono font-bold text-[#8FA399]">
                    {idx + 1}
                  </div>

                  <div className="col-span-6 flex items-center gap-1.5 truncate">
                    <span className="font-bold text-[#FAFBFB] truncate">{player.name}</span>
                    {isMe && <span className="text-[10px] text-[#7A8A82]">(You)</span>}
                    {player.isBot && (
                      <span className="text-[9px] bg-[#172238] text-[#8EA7E9] border border-[#2B3B5E] px-1 rounded uppercase">
                        AI
                      </span>
                    )}
                  </div>

                  <div className="col-span-2 text-right font-mono font-black text-sm text-[#D4AF37]">
                    {player.totalPoints}
                  </div>

                  <div className="col-span-3 text-right">
                    {isEliminated ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase text-[#E05252] bg-[#3B1516]/60 px-2 py-0.5 rounded-full border border-[#661E20]/60">
                        <Skull className="w-2.5 h-2.5" />
                        <span>ELIMINATED</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-[#52B788] bg-[#143325]/60 px-2 py-0.5 rounded-full border border-[#2D6A4F]/60">
                        <CheckCircle className="w-2.5 h-2.5" />
                        <span>ACTIVE</span>
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <button
          onClick={onClose}
          className="w-full py-2.5 bg-[#141F1A] hover:bg-[#1E2B25] text-[#DCE2DF] border border-[#24362D] text-xs font-bold rounded-xl transition cursor-pointer"
        >
          Close Scoreboard
        </button>
      </div>
    </div>
  );
};
