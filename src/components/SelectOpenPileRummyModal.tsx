import React, { useState, useMemo, useEffect } from 'react';
import { Card } from '../game/types';
import { CardView } from './CardView';
import { validateNaturalRummy3Cards } from '../game/rummyDetector';
import { CheckCircle2, AlertCircle, Sparkles, X, ChevronRight, Layers } from 'lucide-react';

interface SelectOpenPileRummyModalProps {
  isOpen: boolean;
  onClose: () => void;
  topDiscardCard: Card | null;
  myCards: Card[];
  wildJokerCard: Card | null;
  onConfirm: (selectedHandCardIds: string[]) => void;
  serverError?: string | null;
  isSubmitting?: boolean;
}

export const SelectOpenPileRummyModal: React.FC<SelectOpenPileRummyModalProps> = ({
  isOpen,
  onClose,
  topDiscardCard,
  myCards,
  wildJokerCard,
  onConfirm,
  serverError,
  isSubmitting = false,
}) => {
  const [selectedHandCardIds, setSelectedHandCardIds] = useState<Set<string>>(new Set());
  const [localError, setLocalError] = useState<string | null>(null);

  // Reset state when modal opens or discard card changes
  useEffect(() => {
    if (isOpen) {
      setSelectedHandCardIds(new Set());
      setLocalError(null);
    }
  }, [isOpen, topDiscardCard?.id]);

  // Sync external server errors
  useEffect(() => {
    if (serverError) {
      setLocalError(serverError);
    }
  }, [serverError]);

  if (!isOpen || !topDiscardCard) return null;

  const handleCardToggle = (cardId: string) => {
    if (isSubmitting) return;
    setLocalError(null);

    setSelectedHandCardIds((prev) => {
      const next = new Set(prev);
      if (next.has(cardId)) {
        next.delete(cardId);
      } else {
        if (next.size >= 2) {
          setLocalError('You must select exactly 2 cards from your hand (to make 3 cards with the open card).');
          return prev;
        }
        next.add(cardId);
      }
      return next;
    });
  };

  // Combine top discard card + 2 hand cards for validation
  const all3Cards = useMemo(() => {
    const handCards = myCards.filter((c) => selectedHandCardIds.has(c.id));
    return [topDiscardCard, ...handCards];
  }, [topDiscardCard, myCards, selectedHandCardIds]);

  const all3CardIds = useMemo(() => {
    return [topDiscardCard.id, ...Array.from(selectedHandCardIds)];
  }, [topDiscardCard, selectedHandCardIds]);

  // Real-time authoritative Natural Rummy validation
  const validation = useMemo(() => {
    if (selectedHandCardIds.size !== 2) return null;
    return validateNaturalRummy3Cards(
      all3CardIds,
      [topDiscardCard, ...myCards],
      wildJokerCard
    );
  }, [all3CardIds, topDiscardCard, myCards, wildJokerCard, selectedHandCardIds.size]);

  const canSubmit = selectedHandCardIds.size === 2 && validation?.valid === true && !isSubmitting;

  const handleConfirm = () => {
    if (!canSubmit) return;
    onConfirm(Array.from(selectedHandCardIds));
  };

  const suitSymbols: Record<string, string> = { S: '♠', H: '♥', D: '♦', C: '♣', JOKER: '★' };
  const suitColors: Record<string, string> = {
    S: 'text-gray-100',
    H: 'text-red-400',
    D: 'text-red-400',
    C: 'text-gray-100',
    JOKER: 'text-yellow-400',
  };

  return (
    <div
      id="modal-select-open-rummy-backdrop"
      className="fixed inset-0 z-[100] flex items-center justify-center p-2 sm:p-4 bg-black/85 backdrop-blur-md overflow-hidden animate-in fade-in duration-200"
    >
      <div
        id="modal-select-open-rummy"
        className="w-full max-w-xl bg-[#0D1411] border border-[#23332A] rounded-3xl p-4 sm:p-6 text-[#FAFBFB] shadow-2xl ring-1 ring-[#D4AF37]/30 my-auto max-h-[95vh] flex flex-col"
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-[#1E2B23]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#14231B] border border-[#2A4837] flex items-center justify-center text-[#52B788]">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-display font-extrabold text-[#FAFBFB]">
                Draw from Open Discard Pile
              </h2>
              <p className="text-xs text-[#8FA399]">
                Select 2 cards from your hand to form a 3-card natural Rummy
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={isSubmitting}
            className="w-8 h-8 rounded-full bg-[#121B16] hover:bg-[#1A2820] text-[#8FA399] hover:text-[#FAFBFB] flex items-center justify-center transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto py-3 space-y-4 pr-1 scrollbar-thin">
          {/* Top Discard Card Banner */}
          <div className="p-3.5 bg-[#121B16] border border-[#1E2B23] rounded-2xl flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="scale-90 origin-left">
                <CardView card={topDiscardCard} wildJokerCard={wildJokerCard} size="sm" />
              </div>
              <div>
                <div className="text-[10px] uppercase font-bold text-[#8FA399] tracking-wider">
                  Open Discard Card to Draw
                </div>
                <div className="text-base font-display font-black text-[#FAFBFB] flex items-center gap-1.5">
                  <span>{topDiscardCard.rank} of {topDiscardCard.suit}</span>
                  <span className={`text-lg leading-none ${suitColors[topDiscardCard.suit] || 'text-white'}`}>
                    {suitSymbols[topDiscardCard.suit]}
                  </span>
                </div>
              </div>
            </div>
            <div className="text-right">
              <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#14231B] border border-[#2A4837] text-[#52B788]">
                Required Card #1
              </span>
            </div>
          </div>

          {/* Sequence Preview Box */}
          <div className="p-3 bg-[#080D0A] border border-[#1C2822] rounded-2xl">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-[#8FA399] uppercase tracking-wider">
                Proposed Sequence ({selectedHandCardIds.size + 1} / 3 cards):
              </span>
              <span className="text-xs text-[#D4AF37]">
                {selectedHandCardIds.size === 2 ? 'Complete' : `Select ${2 - selectedHandCardIds.size} more card${selectedHandCardIds.size === 1 ? '' : 's'}`}
              </span>
            </div>

            <div className="flex items-center justify-center gap-2 py-2">
              <div className="relative">
                <div className="scale-90 origin-center">
                  <CardView card={topDiscardCard} wildJokerCard={wildJokerCard} size="sm" />
                </div>
                <div className="absolute -top-1.5 -right-1.5 px-1.5 py-0.5 bg-[#D4AF37] text-[#0A0F0D] text-[9px] font-black rounded-full">
                  OPEN
                </div>
              </div>

              <ChevronRight className="w-4 h-4 text-[#8FA399]" />

              {Array.from(selectedHandCardIds).map((id) => {
                const c = myCards.find((card) => card.id === id);
                if (!c) return null;
                return (
                  <div key={id} className="relative">
                    <div className="scale-90 origin-center">
                      <CardView card={c} wildJokerCard={wildJokerCard} size="sm" />
                    </div>
                  </div>
                );
              })}

              {Array.from({ length: 2 - selectedHandCardIds.size }).map((_, i) => (
                <div
                  key={`empty-${i}`}
                  className="w-[54px] h-[78px] border-2 border-dashed border-[#23332A] rounded-xl flex items-center justify-center text-[#55695E] text-xs font-medium"
                >
                  Card {i + 2}
                </div>
              ))}
            </div>

            {/* Validation Feedback */}
            {selectedHandCardIds.size === 2 && (
              <div className="mt-2 pt-2 border-t border-[#1C2822]">
                {validation?.valid ? (
                  <div className="p-2 bg-[#14261C] border border-[#234A35] rounded-xl flex items-center gap-2 text-xs text-[#7EE7A6]">
                    <CheckCircle2 className="w-4 h-4 text-[#52B788] shrink-0" />
                    <span className="font-semibold">
                      Valid 3-card natural Rummy sequence ready to show!
                    </span>
                  </div>
                ) : (
                  <div className="p-2 bg-[#261414] border border-[#4A2323] rounded-xl flex items-center gap-2 text-xs text-[#F87171]">
                    <AlertCircle className="w-4 h-4 text-[#EF4444] shrink-0" />
                    <span>{validation?.error || 'Cards do not form a valid natural sequence with the open card.'}</span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Local / Server Error Banner */}
          {localError && (
            <div className="p-3 bg-[#261414] border border-[#4A2323] rounded-xl flex items-center gap-2 text-xs text-[#F87171] animate-in fade-in">
              <AlertCircle className="w-4 h-4 text-[#EF4444] shrink-0" />
              <span>{localError}</span>
            </div>
          )}

          {/* Selectable Hand Cards */}
          <div>
            <div className="text-xs font-bold text-[#8FA399] uppercase tracking-wider mb-2">
              Select 2 matching cards from your hand:
            </div>
            <div className="grid grid-cols-4 sm:grid-cols-7 gap-2 p-2 bg-[#080D0A] border border-[#1C2822] rounded-2xl max-h-[180px] overflow-y-auto scrollbar-thin">
              {myCards.map((card) => {
                const isSelected = selectedHandCardIds.has(card.id);
                return (
                  <div
                    key={card.id}
                    onClick={() => handleCardToggle(card.id)}
                    className={`relative cursor-pointer transition-all duration-150 rounded-xl overflow-hidden flex flex-col items-center justify-center p-1 ${
                      isSelected
                        ? 'ring-2 ring-[#52B788] bg-[#14231B] -translate-y-1'
                        : 'hover:bg-[#121B16] hover:-translate-y-0.5 opacity-90 hover:opacity-100'
                    }`}
                  >
                    <div className="scale-80 origin-center pointer-events-none">
                      <CardView card={card} wildJokerCard={wildJokerCard} size="sm" />
                    </div>
                    {isSelected && (
                      <div className="absolute top-1 right-1 w-4 h-4 rounded-full bg-[#52B788] text-[#0A0F0D] flex items-center justify-center text-[10px] font-black">
                        ✓
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="pt-3 border-t border-[#1E2B23] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="px-4 py-2.5 rounded-xl bg-[#121B16] hover:bg-[#1A2820] text-[#8FA399] hover:text-[#FAFBFB] text-xs font-bold transition cursor-pointer"
          >
            Cancel
          </button>

          <button
            type="button"
            id="btn-confirm-open-rummy"
            onClick={handleConfirm}
            disabled={!canSubmit}
            className={`px-5 py-2.5 rounded-xl font-display font-black text-xs sm:text-sm flex items-center gap-1.5 transition cursor-pointer ${
              canSubmit
                ? 'bg-[#52B788] hover:bg-[#68C597] text-[#0A0F0D] shadow-lg shadow-[#52B788]/20'
                : 'bg-[#1C2822] text-[#4D6357] cursor-not-allowed border border-[#23332A]'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            <span>{isSubmitting ? 'DRAWING & REVEALING...' : 'DRAW & SHOW RUMMY'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
