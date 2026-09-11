import React from 'react';
import { createPortal } from 'react-dom';
import { Card, RummyRevealEvent } from '../game/types';
import { CardView } from './CardView';
import { isPrintedJoker, getEffectiveWildJokerRank } from '../game/rules';
import { Sparkles, Eye, Lock, Unlock, X } from 'lucide-react';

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

  const modalContent = (
    <div
      id="rummy-reveal-backdrop"
      className="fixed inset-0 z-[110] flex items-center justify-center p-3 bg-black/85 backdrop-blur-md animate-in fade-in duration-200"
    >
      <div
        id="rummy-reveal-modal"
        style={{
          width: 'min(92vw, 540px)',
          maxHeight: 'calc(100dvh - 24px)',
        }}
        className="flex flex-col bg-[#0E1713] border-2 border-[#D4AF37]/70 rounded-2xl shadow-2xl text-[#EAECEB] relative overflow-hidden"
      >
        {/* Close Button */}
        <button
          id="btn-close-rummy-reveal-x"
          onClick={onClose}
          className="absolute top-3 right-3 z-10 p-1.5 text-[#8FA399] hover:text-white hover:bg-white/10 rounded-lg transition cursor-pointer"
          aria-label="Close"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Ambient Top Glow */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-64 h-24 bg-[#D4AF37]/15 rounded-full blur-3xl pointer-events-none" />

        {/* Scrollable Content Container */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-4">
          {/* Header */}
          <div className="text-center pt-1">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#1A2820] text-[#D4AF37] border border-[#D4AF37]/40 rounded-full text-xs font-bold uppercase tracking-wider mb-2.5">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Natural Rummy Verified</span>
            </div>

            <h2 className="text-xl sm:text-2xl font-black font-display text-[#FAFBFB] uppercase tracking-wide">
              {isMe
                ? 'YOU SHOWED A NATURAL RUMMY'
                : `${data.playerName.toUpperCase()} SHOWED A NATURAL RUMMY`}
            </h2>
            <p className="text-xs sm:text-sm text-[#8FA399] mt-1 font-medium">
              {isMe
                ? 'Your 3-card pure sequence was validated! The Wild Joker is visible on your table only.'
                : `${data.playerName} showed a 3-card pure sequence. The Wild Joker remains hidden from you.`}
            </p>
          </div>

          {/* Revealed 3-Card Rummy Sequence */}
          <div className="p-3.5 bg-[#121E19] border border-[#23352B] rounded-xl text-center shadow-inner">
            <span className="text-[11px] font-bold text-[#8FA399] uppercase tracking-wider block mb-2.5">
              Verified 3-Card Natural Sequence
            </span>

            <div className="flex items-center justify-center gap-2 sm:gap-3 flex-wrap">
              {data.rummyCards.map((c) => (
                <div key={c.id} className="scale-95 sm:scale-100 transition-transform">
                  <CardView card={c} size="md" />
                </div>
              ))}
            </div>
          </div>

          {/* Wild Joker Status Notice */}
          {data.wildJoker ? (
            <div className="p-3 bg-gradient-to-r from-[#1A1F13] via-[#242A16] to-[#1A1F13] border-2 border-[#D4AF37]/60 rounded-xl flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="scale-90">
                  <CardView card={data.wildJoker} isWildJokerCard size="md" />
                </div>
                <div>
                  <div className="text-xs sm:text-sm font-black text-[#D4AF37] uppercase tracking-wide flex items-center gap-1">
                    <Eye className="w-4 h-4 text-[#D4AF37]" />
                    <span>Wild Joker Revealed</span>
                  </div>
                  {isPrintedJoker(data.wildJoker) ? (
                    <div className="text-xs text-[#EAECEB] font-semibold mt-0.5">
                      Printed Joker selected! <span className="text-[#D4AF37] font-bold font-mono">ACE</span> is Wild Joker for all suits (A♠ A♥ A♦ A♣)
                    </div>
                  ) : (
                    <div className="text-xs text-[#EAECEB] font-semibold mt-0.5">
                      Rank <span className="text-[#D4AF37] font-bold font-mono">{getEffectiveWildJokerRank(data.wildJoker)}</span> is Wild Joker for all suits
                    </div>
                  )}
                  <div className="text-[10px] text-[#8FA399] mt-0.5">
                    Now visible on your table surface.
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-3 bg-[#111A15] border border-[#23352B] rounded-xl flex items-center gap-3">
              <div className="p-2 bg-[#18261E] rounded-lg text-[#D4AF37] shrink-0">
                <Lock className="w-5 h-5 text-[#D4AF37]" />
              </div>
              <div>
                <div className="text-xs sm:text-sm font-bold text-[#FAFBFB] flex items-center gap-1.5">
                  <span>Wild Joker Remains Hidden</span>
                </div>
                <p className="text-[11px] text-[#8FA399] mt-0.5 leading-relaxed">
                  {isMe
                    ? 'Your Wild Joker is now visible on your table! It remains secret and hidden from all other players.'
                    : 'The Wild Joker remains secret from other players. You must show your own 3-card natural Rummy on your turn before drawing to view it.'}
                </p>
              </div>
            </div>
          )}

          {/* Open Pile Privilege Status Banner */}
          <div className="p-3 bg-[#131F1A] border border-[#243B30] rounded-xl flex items-start gap-2.5">
            <Unlock className="w-4 h-4 text-[#52B788] shrink-0 mt-0.5" />
            <div className="text-xs text-[#C8D6CF] leading-relaxed">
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
        </div>

        {/* Footer with Action Button */}
        <div className="p-3 sm:px-6 sm:py-3.5 bg-[#0B130F] border-t border-[#1C2C23] shrink-0 flex justify-end">
          <button
            id="btn-close-rummy-reveal"
            onClick={onClose}
            className="w-full sm:w-auto min-h-[40px] px-6 py-2 bg-[#D4AF37] hover:bg-[#E5C158] active:scale-95 text-[#0A0F0D] font-black font-display text-xs sm:text-sm rounded-xl shadow-lg shadow-[#D4AF37]/25 transition cursor-pointer select-none"
          >
            Continue Playing
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined'
    ? createPortal(modalContent, document.body)
    : modalContent;
};
