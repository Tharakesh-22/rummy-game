import React, { useEffect, useState } from 'react';
import { RoundResult, Card } from '../game/types';
import { CardView } from './CardView';
import { isPrintedJoker, getEffectiveWildJokerRank } from '../game/rules';
import confetti from 'canvas-confetti';
import {
  Trophy,
  CheckCircle2,
  XCircle,
  ArrowRight,
  Skull,
  Crown,
  AlertOctagon,
  ChevronDown,
  ChevronUp,
  Layers,
  Loader2,
  Clock,
  Sparkles,
  Eye,
} from 'lucide-react';

interface RoundEndModalProps {
  roundResult: RoundResult;
  myPlayerId: string;
  isHost: boolean;
  isStartingNextRound?: boolean;
  onStartNextRound: () => void;
  onClose: () => void;
}

export const RoundEndModal: React.FC<RoundEndModalProps> = ({
  roundResult,
  myPlayerId,
  isHost,
  isStartingNextRound = false,
  onStartNextRound,
  onClose,
}) => {
  const isFinalWinner = !!roundResult.finalWinnerId;
  const finalWinnerName = roundResult.playerScores.find(
    (p) => p.playerId === roundResult.finalWinnerId
  )?.playerName;

  const [expandedPlayerId, setExpandedPlayerId] = useState<string | null>(
    roundResult.isInvalidDeclaration
      ? roundResult.invalidDeclarerId || null
      : roundResult.winnerId || null
  );

  const activePlayersCount = roundResult.playerScores.filter(
    (p) => p.status === 'ACTIVE'
  ).length;
  const totalPlayersCount = roundResult.playerScores.length;

  useEffect(() => {
    try {
      if (!roundResult.isInvalidDeclaration) {
        confetti({
          particleCount: isFinalWinner ? 120 : 60,
          spread: 80,
          origin: { y: 0.6 },
        });
      }
    } catch {
      // Confetti fallback
    }
  }, [isFinalWinner, roundResult.isInvalidDeclaration]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/90 backdrop-blur-md overflow-y-auto">
      <div className="w-full max-w-2xl bg-[#0D1411] border border-[#23332A] rounded-3xl p-4 sm:p-7 text-[#FAFBFB] shadow-2xl shadow-black/95 ring-1 ring-[#D4AF37]/25 my-auto max-h-[92vh] flex flex-col">
        {/* Modal Scrollable Content Container */}
        <div className="flex-1 overflow-y-auto pr-1 scrollbar-thin">
          {/* Header Title */}
          <div className="text-center mb-4">
            {isFinalWinner ? (
              <div className="inline-flex items-center gap-2 px-4 py-1.5 bg-[#D4AF37] text-[#0A0F0D] font-black text-xs sm:text-sm rounded-full uppercase tracking-wider mb-2 shadow-lg shadow-[#D4AF37]/30 animate-bounce">
                <Crown className="w-4 h-4" />
                <span>MATCH OVER • FINAL WINNER!</span>
              </div>
            ) : roundResult.isInvalidDeclaration ? (
              <div className="inline-flex items-center gap-2 px-3 py-1 bg-[#3B1516] border border-[#8C2526] text-[#FCA5A5] font-black text-xs rounded-full uppercase tracking-wider mb-2">
                <AlertOctagon className="w-3.5 h-3.5 text-[#EF4444]" />
                <span>ROUND ENDED • INVALID DECLARATION</span>
              </div>
            ) : (
              <div className="inline-flex items-center gap-2 px-3 py-1 bg-[#141F1A] border border-[#263D31] text-[#D4AF37] font-bold text-xs rounded-full uppercase tracking-wider mb-2">
                <Trophy className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>Round {roundResult.roundNumber} Concluded</span>
              </div>
            )}

            <h2 className="text-xl sm:text-3xl font-display font-black text-[#FAFBFB] px-2">
              {isFinalWinner
                ? `${finalWinnerName} IS THE FINAL CHAMPION!`
                : roundResult.isInvalidDeclaration
                ? `${roundResult.invalidDeclarerName} Made an Invalid Declaration`
                : `${roundResult.winnerName} Won the Round!`}
            </h2>

            {/* Invalid declaration alert banner */}
            {roundResult.isInvalidDeclaration && (
              <div className="mt-3 p-3 bg-[#261011] border border-[#6B1F21] rounded-xl text-left max-w-lg mx-auto shadow-inner">
                <div className="flex items-center justify-between text-xs font-bold text-[#FCA5A5] mb-1">
                  <span>DECLARATION RESULT: ✗ INVALID</span>
                  <span className="text-[#EF4444] font-black">PENALTY: +80 POINTS</span>
                </div>
                <div className="text-[11px] text-[#D8B4B6]">
                  <strong>Reason:</strong> {roundResult.invalidReason || 'Hand did not meet Rummy winning criteria'}
                </div>
                <div className="text-[10px] text-[#A67E80] mt-1">
                  All other active players receive 0 round points.
                </div>
              </div>
            )}

            {/* Round Summary Chips: Closing Card, Wild Joker, Active Players */}
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-xs text-[#8FA399]">
              {roundResult.closingCard && (
                <div className="flex items-center gap-1.5 px-2.5 py-1 bg-[#0A0F0D] border border-[#1E2B23] rounded-lg">
                  <span>Closing Card:</span>
                  <strong className="text-[#D4AF37] font-bold">
                    {roundResult.closingCard.rank} of {roundResult.closingCard.suit}
                  </strong>
                </div>
              )}

              {roundResult.revealedWildJoker && (
                <div className="flex items-center gap-1.5 px-2.5 py-1 bg-[#0A0F0D] border border-[#1E2B23] rounded-lg">
                  <span>Wild Joker:</span>
                  <strong className="text-[#D4AF37] font-bold">
                    {isPrintedJoker(roundResult.revealedWildJoker)
                      ? 'Printed Joker (Wild: ACE)'
                      : `${roundResult.revealedWildJoker.rank} of ${roundResult.revealedWildJoker.suit}`}
                  </strong>
                </div>
              )}

              <div className="flex items-center gap-1.5 px-2.5 py-1 bg-[#0A0F0D] border border-[#1E2B23] rounded-lg">
                <span>Active Players:</span>
                <strong className="text-[#52B788] font-bold">
                  {activePlayersCount} / {totalPlayersCount}
                </strong>
              </div>
            </div>
          </div>

          {/* Player Review Table / Cards Container */}
          <div className="bg-[#070B09] border border-[#1C2822] rounded-2xl overflow-hidden mb-4 shadow-inner">
            {/* Desktop Table Header */}
            <div className="hidden sm:grid grid-cols-12 gap-2 p-3 bg-[#121A16] text-[11px] font-bold uppercase tracking-wider text-[#8FA399] border-b border-[#1E2B23]">
              <div className="col-span-5">Player</div>
              <div className="col-span-2 text-center">RUMMY</div>
              <div className="col-span-2 text-center">SECONDS</div>
              <div className="col-span-1 text-right">Round</div>
              <div className="col-span-2 text-right">Total</div>
            </div>

            {/* Players List */}
            <div className="divide-y divide-[#18231D]">
              {roundResult.playerScores.map((score) => {
                const isMe = score.playerId === myPlayerId;
                const isEliminated = score.status === 'ELIMINATED';
                const isInvalidDeclarer =
                  roundResult.isInvalidDeclaration &&
                  score.playerId === roundResult.invalidDeclarerId;
                const isExpanded = expandedPlayerId === score.playerId;

                return (
                  <div key={score.playerId} className="transition">
                    {/* Desktop Row */}
                    <div
                      onClick={() => setExpandedPlayerId(isExpanded ? null : score.playerId)}
                      className={`hidden sm:grid grid-cols-12 gap-2 p-3 text-xs items-center cursor-pointer hover:bg-[#121B16] transition ${
                        score.isWinner ? 'bg-[#143325]/30 font-bold' : ''
                      } ${isInvalidDeclarer ? 'bg-[#3B1516]/30' : ''} ${
                        isEliminated ? 'opacity-70 bg-[#2B1213]/20' : ''
                      }`}
                    >
                      {/* Name & Winner / Eliminated tag */}
                      <div className="col-span-5 flex items-center gap-1.5 truncate">
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5 text-[#8FA399]" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5 text-[#8FA399]" />
                        )}
                        <span className="truncate text-[#FAFBFB] font-semibold">{score.playerName}</span>
                        {isMe && <span className="text-[10px] text-[#7A8A82]">(You)</span>}
                        {score.isWinner && (
                          <span className="text-[9px] bg-[#143325] text-[#52B788] font-black px-1.5 py-0.5 rounded border border-[#2D6A4F] uppercase">
                            Winner
                          </span>
                        )}
                        {isInvalidDeclarer && (
                          <span className="text-[9px] bg-[#3B1516] text-[#EF4444] font-black px-1.5 py-0.5 rounded border border-[#8C2526] uppercase">
                            Invalid
                          </span>
                        )}
                        {isEliminated && (
                          <span className="text-[9px] bg-[#3B1516] text-[#E05252] font-black px-1.5 py-0.5 rounded border border-[#661E20] uppercase flex items-center gap-0.5">
                            <Skull className="w-2.5 h-2.5" />
                            <span>OUT</span>
                          </span>
                        )}
                      </div>

                      {/* RUMMY status */}
                      <div className="col-span-2 flex items-center justify-center">
                        {score.hasRummy ? (
                          <span className="text-[#52B788] flex items-center gap-1 text-[11px] font-bold">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Valid</span>
                          </span>
                        ) : (
                          <span className="text-[#8FA399] flex items-center gap-1 text-[11px] font-medium">
                            <XCircle className="w-3.5 h-3.5 text-[#E05252]" />
                            <span>None</span>
                          </span>
                        )}
                      </div>

                      {/* SECONDS status */}
                      <div className="col-span-2 flex items-center justify-center">
                        {score.hasSeconds ? (
                          <span className="text-[#6BA4D9] flex items-center gap-1 text-[11px] font-bold">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Valid</span>
                          </span>
                        ) : (
                          <span className="text-[#8FA399] flex items-center gap-1 text-[11px] font-medium">
                            <XCircle className="w-3.5 h-3.5 text-[#E05252]" />
                            <span>None</span>
                          </span>
                        )}
                      </div>

                      {/* Round points */}
                      <div className="col-span-1 text-right font-mono font-bold">
                        {score.isWinner ? (
                          <span className="text-[#52B788]">0</span>
                        ) : isInvalidDeclarer ? (
                          <span className="text-[#EF4444] font-black">+80</span>
                        ) : (
                          <span className="text-[#D4AF37]">+{score.roundPoints}</span>
                        )}
                      </div>

                      {/* Cumulative Total */}
                      <div className="col-span-2 text-right font-mono font-black text-sm">
                        <span className={isEliminated ? 'text-[#E05252]' : 'text-[#FAFBFB]'}>
                          {score.totalPoints} pts
                        </span>
                      </div>
                    </div>

                    {/* Mobile Card Row */}
                    <div
                      onClick={() => setExpandedPlayerId(isExpanded ? null : score.playerId)}
                      className={`block sm:hidden p-3 cursor-pointer ${
                        score.isWinner ? 'bg-[#143325]/25' : ''
                      } ${isInvalidDeclarer ? 'bg-[#3B1516]/25' : ''} ${
                        isEliminated ? 'opacity-65 bg-[#2B1213]/20' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <div className="flex items-center gap-1.5 truncate">
                          {isExpanded ? (
                            <ChevronUp className="w-4 h-4 text-[#8FA399]" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-[#8FA399]" />
                          )}
                          <span className="font-bold text-sm text-[#FAFBFB] truncate">
                            {score.playerName}
                          </span>
                          {isMe && <span className="text-[10px] text-[#7A8A82]">(You)</span>}
                        </div>

                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[#D4AF37]">
                            {score.isWinner ? '0 pts' : `+${score.roundPoints}`}
                          </span>
                          <span className="font-mono text-sm font-black text-[#FAFBFB]">
                            {score.totalPoints} pts
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-[#8FA399]">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {score.isWinner && (
                            <span className="text-[9px] bg-[#143325] text-[#52B788] font-bold px-1.5 py-0.5 rounded">
                              Winner
                            </span>
                          )}
                          {isEliminated && (
                            <span className="text-[9px] bg-[#3B1516] text-[#E05252] font-bold px-1.5 py-0.5 rounded flex items-center gap-0.5">
                              <Skull className="w-2.5 h-2.5" />
                              OUT
                            </span>
                          )}
                          {isInvalidDeclarer && (
                            <span className="text-[9px] bg-[#3B1516] text-[#EF4444] font-bold px-1.5 py-0.5 rounded">
                              +80 Invalid
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2 text-[10px]">
                          <span className={score.hasRummy ? 'text-[#52B788] font-bold' : 'text-[#7A8A82]'}>
                            Rummy: {score.hasRummy ? '✓' : '✗'}
                          </span>
                          <span>•</span>
                          <span className={score.hasSeconds ? 'text-[#6BA4D9] font-bold' : 'text-[#7A8A82]'}>
                            Seconds: {score.hasSeconds ? '✓' : '✗'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Expanded Combination Breakdown */}
                    {isExpanded && (
                      <div className="p-3 bg-[#0A0E0C] border-t border-[#18231D] text-xs">
                        <div className="flex items-center justify-between font-semibold text-[#8FA399] text-[11px] mb-2">
                          <div className="flex items-center gap-1">
                            <Layers className="w-3.5 h-3.5 text-[#D4AF37]" />
                            <span>Final Hand Submission & Scoring:</span>
                          </div>
                          {score.statusReason && (
                            <span className="text-[10px] text-[#D4AF37] font-medium">
                              {score.statusReason}
                            </span>
                          )}
                        </div>

                        {score.couldNotGroup ? (
                          <div className="p-3 bg-[#261011] border border-[#521C1E] rounded-xl text-xs text-[#FCA5A5] mb-2 flex items-center justify-between">
                            <div>
                              <div className="font-bold">Player could not group hand</div>
                              <div className="text-[10px] text-[#D8B4B6]">
                                Full 80 points penalty assessed
                              </div>
                            </div>
                            <span className="px-2 py-0.5 bg-[#451416] text-[#EF4444] font-bold rounded">
                              +80 pts
                            </span>
                          </div>
                        ) : score.combinations.length > 0 ? (
                          <div className="space-y-2 mb-2">
                            {score.combinations.map((comb, cIdx) => (
                              <div
                                key={cIdx}
                                className="flex flex-col sm:flex-row sm:items-center justify-between p-2 bg-[#121A16] border border-[#1E2B23] rounded-xl gap-2"
                              >
                                <span className="font-bold text-[#D4AF37] text-xs">
                                  {comb.type} ({comb.cards.length} cards)
                                </span>
                                <div className="flex items-center -space-x-2 overflow-x-auto py-1">
                                  {comb.cards.map((c) => (
                                    <div key={c.id} className="scale-75 sm:scale-80 origin-left">
                                      <CardView
                                        card={c}
                                        wildJokerCard={roundResult.revealedWildJoker || null}
                                        size="sm"
                                      />
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="text-[#6B7E74] italic mb-2">No valid combinations formed</div>
                        )}

                        {score.ungroupedCards.length > 0 && (
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between p-2 bg-[#1C1414] border border-[#3B1C1D] rounded-xl gap-2">
                            <span className="font-bold text-[#EF4444] text-xs">
                              Ungrouped Cards ({score.ungroupedCards.length})
                            </span>
                            <div className="flex items-center -space-x-2 overflow-x-auto py-1">
                              {score.ungroupedCards.map((c) => (
                                <div key={c.id} className="scale-75 sm:scale-80 origin-left">
                                  <CardView
                                    card={c}
                                    wildJokerCard={roundResult.revealedWildJoker || null}
                                    size="sm"
                                  />
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Modal Action Buttons Footer */}
        <div className="pt-3 border-t border-[#1C2822] flex flex-col sm:flex-row items-center justify-between gap-3">
          <button
            onClick={onClose}
            className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 text-xs font-semibold text-[#8FA399] hover:text-[#FAFBFB] bg-[#141F1A] sm:bg-transparent rounded-xl transition cursor-pointer border border-[#23332B] sm:border-transparent flex items-center justify-center gap-1.5"
            title="Inspect table behind this review modal"
          >
            <Eye className="w-4 h-4" />
            <span>Review Table View</span>
          </button>

          <div className="w-full sm:w-auto flex items-center justify-end">
            {!isFinalWinner && isHost && (
              <button
                id="btn-next-round"
                disabled={isStartingNextRound}
                onClick={onStartNextRound}
                className={`w-full sm:w-auto min-h-[48px] px-6 py-2.5 rounded-xl font-display font-black text-xs sm:text-sm tracking-wider shadow-lg flex items-center justify-center gap-2 cursor-pointer transition select-none ${
                  isStartingNextRound
                    ? 'bg-[#8F7625] text-[#0A0F0D] cursor-not-allowed opacity-80'
                    : 'bg-[#D4AF37] hover:bg-[#E5C158] active:scale-95 text-[#0A0F0D] shadow-[#D4AF37]/25 ring-2 ring-[#D4AF37]/50'
                }`}
              >
                {isStartingNextRound ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-[#0A0F0D]" />
                    <span>STARTING NEXT ROUND...</span>
                  </>
                ) : (
                  <>
                    <span>Start Next Round</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            )}

            {!isFinalWinner && !isHost && (
              <div className="w-full sm:w-auto min-h-[44px] px-4 py-2 bg-[#121A16] border border-[#1E2B23] rounded-xl text-xs text-[#8FA399] font-medium flex items-center justify-center gap-2 italic">
                <Clock className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>Waiting for host to start next round...</span>
              </div>
            )}

            {isFinalWinner && (
              <button
                onClick={onClose}
                className="w-full sm:w-auto min-h-[48px] px-6 py-2.5 bg-[#D4AF37] hover:bg-[#E5C158] text-[#0A0F0D] font-black text-xs sm:text-sm rounded-xl transition shadow-lg cursor-pointer font-display tracking-wider flex items-center justify-center gap-2"
              >
                <Crown className="w-4 h-4" />
                <span>View Match Scoreboard</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
