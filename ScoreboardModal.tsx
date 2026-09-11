import React from 'react';
import { GameRoomState } from '../game/types';
import { Trophy, X, Skull, CheckCircle } from 'lucide-react';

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
  // Authoritative round history supplied by the server.
  const roundHistory = (roomState.roundHistory || [])
    .slice()
    .sort((a, b) => a.roundNumber - b.roundNumber);

  // Sort players by status first, then cumulative total.
  // Lower total points is better in Rummy.
  const sortedPlayers = [...roomState.players].sort((a, b) => {
    if (a.status !== b.status) {
      return a.status === 'ACTIVE' ? -1 : 1;
    }

    return a.totalPoints - b.totalPoints;
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-5xl bg-[#0D1411]/98 border border-[#23332A] rounded-3xl p-5 sm:p-6 text-[#FAFBFB] shadow-2xl shadow-black/90 ring-1 ring-[#D4AF37]/20">
        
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
            Max Point Limit:{' '}
            <strong className="text-[#E05252] font-black">
              {roomState.settings.maxPointLimit} pts
            </strong>
          </span>

          <span className="text-[11px] text-[#7A8A82]">
            Points &gt; {roomState.settings.maxPointLimit} = ELIMINATED
          </span>
        </div>

        {/* Round-by-Round Score Table */}
        <div className="bg-[#070B09] border border-[#1C2822] rounded-2xl overflow-hidden mb-5">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[700px]">
              
              {/* Table Header */}
              <thead>
                <tr className="bg-[#121A16] text-[11px] font-bold uppercase tracking-wider text-[#8FA399] border-b border-[#1E2B23]">
                  <th className="p-3 text-center">
                    #
                  </th>

                  <th className="p-3 min-w-[160px]">
                    Player
                  </th>

                  {roundHistory.length > 0 ? (
                    roundHistory.map((round) => (
                      <th
                        key={round.roundNumber}
                        className="p-3 text-right whitespace-nowrap"
                      >
                        Round {round.roundNumber}
                      </th>
                    ))
                  ) : (
                    <th className="p-3 text-right whitespace-nowrap">
                      Round 1
                    </th>
                  )}

                  <th className="p-3 text-right font-black text-[#D4AF37]">
                    Total
                  </th>

                  <th className="p-3 text-right">
                    Status
                  </th>
                </tr>
              </thead>

              {/* Player Rows */}
              <tbody className="divide-y divide-[#18231D]">
                {sortedPlayers.map((player, idx) => {
                  const isMe = player.id === myPlayerId;
                  const isEliminated = player.status === 'ELIMINATED';

                  return (
                    <tr
                      key={player.id}
                      className={`text-xs ${
                        idx === 0 && !isEliminated
                          ? 'bg-[#D4AF37]/10'
                          : ''
                      } ${
                        isEliminated
                          ? 'opacity-50 bg-[#3B1516]/20'
                          : ''
                      }`}
                    >
                      {/* Rank */}
                      <td className="p-3 text-center font-mono font-bold text-[#8FA399]">
                        {idx + 1}
                      </td>

                      {/* Player */}
                      <td className="p-3">
                        <div className="flex items-center gap-1.5 truncate">
                          <span className="font-bold text-[#FAFBFB] truncate">
                            {player.name}
                          </span>

                          {isMe && (
                            <span className="text-[10px] text-[#7A8A82]">
                              (You)
                            </span>
                          )}

                          {player.isBot && (
                            <span className="text-[9px] bg-[#172238] text-[#8EA7E9] border border-[#2B3B5E] px-1 rounded uppercase">
                              AI
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Round Scores */}
                      {roundHistory.length > 0 ? (
                        roundHistory.map((round) => (
                          <td
                            key={round.roundNumber}
                            className="p-3 text-right font-mono font-bold text-[#DCE2DF]"
                          >
                            {round.scores[player.id] ?? 0}
                          </td>
                        ))
                      ) : (
                        <td className="p-3 text-right font-mono font-bold text-[#DCE2DF]">
                          0
                        </td>
                      )}

                      {/* Cumulative Total */}
                      <td className="p-3 text-right font-mono font-black text-sm text-[#D4AF37]">
                        {player.totalPoints}
                      </td>

                      {/* Status */}
                      <td className="p-3 text-right">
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
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Close Button */}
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