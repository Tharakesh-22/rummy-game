import React from 'react';
import { Card, RummyRevealEvent } from '../game/types';
import { CardView } from './CardView';
import { Sparkles, Eye, CheckCircle2, Lock, Unlock, X } from 'lucide-react';

interface RummyRevealModalProps {
  revealData?: RummyRevealEvent;
  event?: RummyRevealEvent;
  currentUserId?: string;
  myPlayerId?: string;
  onClose: () => void;
}

export const RummyRevealModal: React.FC<RummyRevealModalProps> = ({
  revealData,
  event,
  currentUserId,
  myPlayerId,
  onClose,
}) => {
  const data = (revealData || event)!;
  const userId = currentUserId || myPlayerId || '';
  const isMe = data.playerId === userId;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/85 backdrop-blur-md animate-in fade-in duration-200">
      <div
        id="rummy-reveal-modal"
        className="w-full max-w-lg bg-[#0E1713] border-2 border-[#D4AF37]/60 rounded-2xl shadow-2xl p-4 sm:p-6 text-[#EAECEB] relative overflow-hidden"
      >
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-3 right-3 p-1.5 text-[#8FA399] hover:text-white rounded-lg transition cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Ambient Top Glow */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-64 h-24 bg-[#D4AF37]/15 rounded-full blur-3xl pointer-events-none" />

        {/* Header */}
        <div className="text-center mb-4">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#1A2820] text-[#D4AF37] border border-[#D4AF37]/30 rounded-full text-xs font-bold uppercase tracking-wider mb-2">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Natural Rummy Verified & Revealed</span>
          </div>

          <h2 className="text-xl sm:text-2xl font-black font-display text-[#FAFBFB]">
            {data.wildJoker
              ? isMe
                ? 'You Revealed the Wild Joker!'
                : `${data.playerName} Revealed the Wild Joker!`
              : isMe
              ? 'You Established a Natural Rummy!'
              : `${data.playerName} Established a Natural Rummy!`}
          </h2>
          <p className="text-xs sm:text-sm text-[#8FA399] mt-1">
            {data.wildJoker
              ? 'Valid natural sequence confirmed by server without using any Wild Joker.'
              : 'Valid natural sequence formed with the open discard card. The Wild Joker remains hidden.'}
          </p>
        </div>

        {/* Revealed Rummy Cards */}
        <div className="p-3 bg-[#121E19] border border-[#23352B] rounded-xl mb-4 text-center">
          <span className="text-[11px] font-bold text-[#8FA399] uppercase tracking-wider block mb-2">
            Natural Pure Sequence (RUMMY)
          </span>

          <div className="flex items-center justify-center gap-2 flex-wrap">
            {data.rummyCards.map((c) => (
              <div key={c.id} className="scale-95 sm:scale-100">
                <CardView card={c} size="md" />
              </div>
            ))}
          </div>
        </div>

        {/* Revealed Wild Joker Card (if revealed) or Hidden Notice */}
        {data.wildJoker ? (
          <div className="p-3.5 bg-gradient-to-r from-[#1A1F13] via-[#242A16] to-[#1A1F13] border-2 border-[#D4AF37]/60 rounded-xl mb-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="scale-90">
                <CardView card={data.wildJoker} isWildJokerCard size="md" />
              </div>

              <div>
                <div className="text-xs sm:text-sm font-black text-[#D4AF37] uppercase tracking-wide flex items-center gap-1">
                  <Eye className="w-4 h-4 text-[#D4AF37]" />
                  <span>Wild Joker Revealed</span>
                </div>
                <div className="text-xs text-[#EAECEB] font-semibold mt-0.5">
                  Rank <span className="text-[#D4AF37] font-bold font-mono">{data.wildJoker.rank}</span> is Wild Joker for all suits
                </div>
                <div className="text-[10px] text-[#8FA399] mt-0.5">
                  Now publicly visible on the table surface for all players.
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-3 bg-[#111A15] border border-[#23352B] rounded-xl mb-4 flex items-center gap-3">
            <div className="p-2 bg-[#18261E] rounded-lg text-[#D4AF37]">
              <Lock className="w-5 h-5 text-[#D4AF37]" />
            </div>
            <div>
              <div className="text-xs sm:text-sm font-bold text-[#FAFBFB] flex items-center gap-1.5">
                <span>Wild Joker Remains Hidden</span>
              </div>
              <p className="text-[11px] text-[#8FA399] mt-0.5">
                Natural Rummy was established via open pile. The Wild Joker is still secret and can be revealed on an eligible turn before drawing.
              </p>
            </div>
          </div>
        )}

        {/* Status Notice Banner */}
        <div className="p-3 bg-[#131F1A] border border-[#243B30] rounded-xl flex items-start gap-2.5 mb-4">
          <Unlock className="w-4 h-4 text-[#52B788] shrink-0 mt-0.5" />
          <div className="text-xs text-[#C8D6CF]">
            {isMe ? (
              data.alreadyDrawnThisTurn ? (
                <span>
                  <strong>Open Discard Pile Unlocked!</strong> You have already drawn a card this turn, so you can draw from the open discard pile starting from your <strong>next turn</strong>.
                </span>
              ) : (
                <span>
                  <strong>Open Discard Pile Unlocked!</strong> You may now immediately draw from the open discard pile during your turn.
                </span>
              )
            ) : (
              <span>
                <strong>{data.playerName}</strong> has unlocked access to the open discard pile. Other players must reveal their own natural Rummy to unlock the open pile.
              </span>
            )}
          </div>
        </div>

        {/* Action Button */}
        <div className="flex justify-end pt-2 border-t border-[#1C2C23]">
          <button
            id="btn-close-rummy-reveal"
            onClick={onClose}
            className="w-full sm:w-auto min-h-[38px] px-6 py-1.5 bg-[#D4AF37] hover:bg-[#E5C158] active:scale-95 text-[#0A0F0D] font-black font-display text-xs sm:text-sm rounded-xl shadow-lg shadow-[#D4AF37]/25 transition cursor-pointer select-none"
          >
            Continue Playing
          </button>
        </div>
      </div>
    </div>
  );
};
