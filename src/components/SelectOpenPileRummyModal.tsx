import React, { useState, useMemo, useEffect } from 'react';
import { Card } from '../game/types';
import { CardView } from './CardView';
import {
  validateOpenPileRummy3Cards,
  findAll3CardOpenPileRummysWithCard,
} from '../game/rummyDetector';
import { RANK_VALUE_MAP } from '../game/rules';
import { CheckCircle2, AlertCircle, Sparkles, X, ChevronRight, Layers, Check } from 'lucide-react';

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

  // Discover all distinct 3-card Open-Pile Rummy combinations.
  // Wild-rank cards are allowed; only printed Jokers are excluded by the validator.
  const availableRummyOptions = useMemo(() => {
    if (!topDiscardCard) return [];
    return findAll3CardOpenPileRummysWithCard(myCards, topDiscardCard);
  }, [topDiscardCard, myCards]);

  // Reset or pre-select when modal opens or top discard card changes
  useEffect(() => {
    if (isOpen && topDiscardCard) {
      if (availableRummyOptions.length === 1) {
        // If there's exactly 1 valid combo, pre-select it
        const optionCards = availableRummyOptions[0];
        const handIds = optionCards.filter((c) => c.id !== topDiscardCard.id).map((c) => c.id);
        setSelectedHandCardIds(new Set(handIds));
      } else {
        setSelectedHandCardIds(new Set());
      }
      setLocalError(null);
    }
  }, [isOpen, topDiscardCard?.id]);

  // Sync external server errors
  useEffect(() => {
    if (serverError) {
      setLocalError(serverError);
    }
  }, [serverError]);

  // Sort hand cards neatly by suit then rank for intuitive scanning
  const sortedHandCards = useMemo(() => {
    const suitOrder: Record<string, number> = { S: 0, H: 1, D: 2, C: 3, JOKER: 4 };
    return [...myCards].sort((a, b) => {
      const suitDiff = (suitOrder[a.suit] ?? 9) - (suitOrder[b.suit] ?? 9);
      if (suitDiff !== 0) return suitDiff;
      return (RANK_VALUE_MAP[a.rank] ?? 0) - (RANK_VALUE_MAP[b.rank] ?? 0);
    });
  }, [myCards]);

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

  const handleSelectOption = (option: Card[]) => {
    if (isSubmitting) return;
    setLocalError(null);
    const handIds = option.filter((c) => c.id !== topDiscardCard.id).map((c) => c.id);
    setSelectedHandCardIds(new Set(handIds));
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
    return validateOpenPileRummy3Cards(
      all3CardIds,
      [topDiscardCard, ...myCards]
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

          {/* Quick Option Selection if multiple valid combinations exist */}
          {availableRummyOptions.length > 1 && (
            <div className="p-3 bg-[#0F1A14] border border-[#233B2E] rounded-2xl">
              <div className="text-[11px] font-bold text-[#8FA399] uppercase tracking-wider mb-2 flex items-center justify-between">
                <span>Multiple Rummy options detected with this card:</span>
                <span className="text-[10px] text-[#52B788] font-medium">Click to select sequence</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {availableRummyOptions.map((opt, idx) => {
                  const optHandIds = opt.filter((c) => c.id !== topDiscardCard.id).map((c) => c.id);
                  const isThisOptionSelected =
                    optHandIds.length === 2 &&
                    selectedHandCardIds.has(optHandIds[0]) &&
                    selectedHandCardIds.has(optHandIds[1]);

                  const label = opt.map((c) => `${c.rank}${suitSymbols[c.suit] || c.suit}`).join(' ');

                  return (
                    <button
                      key={`opt-${idx}`}
                      type="button"
                      onClick={() => handleSelectOption(opt)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer border ${
                        isThisOptionSelected
                          ? 'bg-[#52B788] text-[#0A0F0D] border-[#52B788] shadow-md shadow-[#52B788]/20 font-black'
                          : 'bg-[#14231B] text-[#D8E4DE] hover:bg-[#1C3227] border-[#2A4837]'
                      }`}
                    >
                      {isThisOptionSelected && <Check className="w-3.5 h-3.5" />}
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Selectable Hand Cards */}
          <div>
            <div className="text-xs font-bold text-[#8FA399] uppercase tracking-wider mb-2 flex items-center justify-between">
              <span>Select 2 matching cards from your hand:</span>
              <span className="text-[11px] text-[#8FA399]">
                {selectedHandCardIds.size} of 2 selected
              </span>
            </div>
            <div className="grid grid-cols-4 sm:grid-cols-7 gap-2 p-2 bg-[#080D0A] border border-[#1C2822] rounded-2xl max-h-[190px] overflow-y-auto scrollbar-thin">
              {sortedHandCards.map((card) => {
                const isSelected = selectedHandCardIds.has(card.id);
                // Check if this card belongs to any valid 3-card combination with topDiscardCard
                const isSuggested = availableRummyOptions.some((opt) => opt.some((c) => c.id === card.id));

                return (
                  <div
                    key={card.id}
                    onClick={() => handleCardToggle(card.id)}
                    className={`relative cursor-pointer transition-all duration-150 rounded-xl overflow-hidden flex flex-col items-center justify-center p-1 ${
                      isSelected
                        ? 'ring-2 ring-[#52B788] bg-[#14231B] -translate-y-1'
                        : isSuggested
                        ? 'border border-[#2A4837] bg-[#0E1712] hover:bg-[#14231B] hover:-translate-y-0.5'
                        : 'hover:bg-[#121B16] hover:-translate-y-0.5 opacity-80 hover:opacity-100'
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
                    {!isSelected && isSuggested && (
                      <div className="absolute top-1 right-1 w-2 h-2 rounded-full bg-[#52B788]" title="Matches open discard card" />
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
