import React, { useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Card } from '../game/types';
import { CardView } from './CardView';
import {
  Sparkles,
  CheckCircle2,
  AlertCircle,
  X,
  ShieldAlert,
  RotateCcw,
  Loader2,
} from 'lucide-react';

import { RANK_VALUE_MAP, isPrintedJoker } from '../game/rules';

interface SelectRummyModalProps {
  cards: Card[];
  wildJokerCard?: Card | null;
  onClose: () => void;
  onConfirm: (selectedCardIds: string[]) => void;
}

export const SelectRummyModal: React.FC<SelectRummyModalProps> = ({
  cards,
  wildJokerCard,
  onClose,
  onConfirm,
}) => {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [localError, setLocalError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Group and sort player cards by suit then rank for effortless sequence selection
  const sortedCards = useMemo(() => {
    const suitOrder: Record<string, number> = { S: 0, H: 1, C: 2, D: 3, JOKER: 4 };
    return [...cards].sort((a, b) => {
      const suitDiff = (suitOrder[a.suit] ?? 99) - (suitOrder[b.suit] ?? 99);
      if (suitDiff !== 0) return suitDiff;
      return (RANK_VALUE_MAP[a.rank] ?? 0) - (RANK_VALUE_MAP[b.rank] ?? 0);
    });
  }, [cards]);

  const toggleCard = (cardId: string) => {
    if (isSubmitting) return;
    setLocalError(null);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(cardId)) {
        next.delete(cardId);
      } else {
        if (next.size >= 3) {
          setLocalError('You can select a maximum of 3 cards for the natural Rummy.');
          return prev;
        }
        next.add(cardId);
      }
      return next;
    });
  };

  const handleClearSelection = () => {
    if (isSubmitting) return;
    setSelectedIds(new Set());
    setLocalError(null);
  };

  // Client-side structural validation only.
  // The secret Wild Joker remains server-authoritative.
  // A Wild Joker IS allowed in Natural Rummy.
  // Only a printed Joker is forbidden.
  const clientValidation = useMemo(() => {
    if (selectedIds.size !== 3) return null;

    const selectedCards = Array.from(selectedIds)
      .map((id) => cards.find((card) => card.id === id))
      .filter((card): card is Card => Boolean(card));

    if (selectedCards.length !== 3) {
      return {
        valid: false,
        error: 'The selected cards could not be verified.',
      };
    }

    // Printed Jokers cannot be part of a Natural Rummy.
    // Wild Jokers ARE allowed.
    if (selectedCards.some((card) => isPrintedJoker(card))) {
      return {
        valid: false,
        error: 'A printed Joker cannot be part of a Natural Rummy.',
      };
    }

    // All selected cards must have the same suit.
    // A Wild Joker keeps its physical suit and may participate in the sequence.
    const sameSuit = selectedCards.every(
      (card) => card.suit === selectedCards[0].suit
    );

    if (!sameSuit) {
      return {
        valid: false,
        error: 'The selected cards must all have the same suit.',
      };
    }

    // The client only checks the visible card structure.
    // The server performs the authoritative Wild Joker substitution check.
    const naturalCards = selectedCards.filter(
      (card) => !card.isPrintedJoker
    );

    const values = naturalCards
      .map((card) => RANK_VALUE_MAP[card.rank] ?? 0)
      .sort((a, b) => a - b);

    // Three natural cards: normal consecutive sequence.
    if (values.length === 3) {
      const isLowAceSequence =
        values[0] === 1 &&
        values[1] === 2 &&
        values[2] === 3;

      const isHighAceSequence =
        values[0] === 1 &&
        values[1] === 12 &&
        values[2] === 13;

      const isNormalSequence =
        values[1] === values[0] + 1 &&
        values[2] === values[1] + 1;

      if (!isLowAceSequence && !isHighAceSequence && !isNormalSequence) {
        return {
          valid: false,
          error:
            'The selected cards do not form a consecutive sequence (e.g. 2-3-4, A-2-3, or Q-K-A).',
        };
      }

      return {
        valid: true,
        cards: selectedCards,
      };
    }

    // A Wild Joker may fill the missing position.
    // With two natural cards, the client cannot know whether a selected
    // card is secretly Wild, so the server performs the final verification.
    if (values.length === 2) {
      const [a, b] = values;

      const normalGap = b === a + 2;

      const lowAceGap =
        (a === 1 && b === 3);

      const highAceGap =
        (a === 12 && b === 14);

      if (normalGap || lowAceGap || highAceGap) {
        return {
          valid: true,
          cards: selectedCards,
        };
      }

      // If the two natural cards are already consecutive, the Wild Joker
      // may itself occupy one of the sequence positions.
      if (b === a + 1) {
        return {
          valid: true,
          cards: selectedCards,
        };
      }

      return {
        valid: false,
        error:
          'The selected cards cannot form a valid 3-card sequence, even with a Wild Joker.',
      };
    }

    return {
      valid: false,
      error: 'A valid Natural Rummy requires at least 2 natural cards.',
    };
  }, [selectedIds, cards]);

  // Button rules: Enabled ONLY when exactly 3 valid natural Rummy cards are selected
  const canSubmit = selectedIds.size === 3 && clientValidation?.valid === true;

  const handleConfirm = () => {
    if (isSubmitting) return;
    if (selectedIds.size !== 3) {
      setLocalError('Please select exactly 3 cards that form your natural Rummy.');
      return;
    }
    if (!clientValidation || !clientValidation.valid) {
      setLocalError(
        clientValidation?.error || 'The selected cards do not form a valid natural Rummy.'
      );
      return;
    }

    setIsSubmitting(true);
    const cardIdArray = Array.from(selectedIds);
    onConfirm(cardIdArray);
  };

  const modalContent = (
    <div
      id="modal-select-rummy-backdrop"
      className="fixed inset-0 z-[100] flex items-center justify-center p-2 sm:p-3 bg-black/85 backdrop-blur-md overflow-hidden animate-in fade-in duration-200"
    >
      <div
        id="modal-select-rummy"
        style={{
          width: 'min(92vw, 680px)',
          height: 'min(calc(100dvh - 24px), 700px)',
          maxHeight: 'calc(100dvh - 24px)',
        }}
        className="bg-[#0E1713] border-2 border-[#D4AF37]/70 rounded-2xl shadow-2xl text-[#EAECEB] relative flex flex-col overflow-hidden"
      >
        {/* HEADER: shrink-0 */}
        <div className="shrink-0 px-4 py-2.5 sm:px-6 sm:py-3.5 border-b border-[#1C2C23] relative bg-[#0E1713]">
          {/* Close Button */}
          <button
            id="btn-cancel-select-rummy"
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="absolute top-2.5 sm:top-3.5 right-3 sm:right-4 p-1.5 text-[#8FA399] hover:text-white rounded-lg transition cursor-pointer disabled:opacity-50"
            title="Cancel"
          >
            <X className="w-5 h-5" />
          </button>

          {/* Ambient Top Glow */}
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-72 h-14 bg-[#D4AF37]/15 rounded-full blur-3xl pointer-events-none" />

          <div className="text-center px-6">
            <div className="inline-flex items-center gap-1.5 px-3 py-0.5 bg-[#1A2820] text-[#D4AF37] border border-[#D4AF37]/30 rounded-full text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider mb-1">
              <Sparkles className="w-3 h-3" />
              <span>Pure Sequence Verification</span>
            </div>

            <h2 className="text-base sm:text-xl font-black font-display text-[#FAFBFB] tracking-wide">
              SELECT YOUR 3-CARD NATURAL RUMMY
            </h2>
          </div>
        </div>

        {/* CONTENT AREA: flex-1, min-height: 0, overflow-y-auto, overflow-x-hidden */}
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-3 sm:p-5 space-y-3">
          {/* Instructions */}
          <p className="text-xs sm:text-sm text-[#8FA399] text-center leading-relaxed">
            Select exactly 3 cards that form a valid Natural Rummy (same suit, consecutive ranks; a Wild Joker may be used, but a printed Joker cannot).
          </p>

          {/* Selected Count */}
          <div className="flex items-center justify-between px-3.5 py-2 bg-[#131F1A] border border-[#23352B] rounded-xl">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-[#8FA399] uppercase tracking-wide">
                Selected:
              </span>
              <span
                id="selected-cards-counter"
                className={`text-xs font-mono font-black px-2.5 py-0.5 rounded-md transition-colors ${
                  selectedIds.size === 3
                    ? 'bg-[#2D6A4F] text-[#74C69D] ring-1 ring-[#52B788]'
                    : 'bg-[#1C2C23] text-[#D4AF37]'
                }`}
              >
                SELECTED: {selectedIds.size} / 3
              </span>
            </div>

            <span className="text-[11px] text-[#7A8A82]">
              {selectedIds.size === 3
                ? 'Ready to verify'
                : `${3 - selectedIds.size} more card${3 - selectedIds.size === 1 ? '' : 's'} needed`}
            </span>
          </div>

          {/* Error Message */}
          {localError && (
            <div className="p-2.5 bg-[#2D1616] border border-[#782828] rounded-xl flex items-center gap-2 text-xs text-[#F2B8B8] animate-in fade-in">
              <AlertCircle className="w-4 h-4 text-[#E07A7A] shrink-0" />
              <span>{localError}</span>
            </div>
          )}

          {/* Validation Message Box */}
          {selectedIds.size === 3 && clientValidation && (
            <div
              id="validation-status-box"
              className={`p-2.5 rounded-xl border flex items-center gap-2 text-xs transition-colors shadow-sm ${
                clientValidation.valid
                  ? 'bg-[#14281E] border-[#2D6A4F] text-[#74C69D]'
                  : 'bg-[#2B2113] border-[#705321] text-[#E5C158]'
              }`}
            >
              {clientValidation.valid ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-[#52B788] shrink-0" />
                  <span className="font-semibold text-xs sm:text-sm">
                    Sequence structure is valid. The server will perform the final natural Rummy verification.
                  </span>
                </>
              ) : (
                <>
                  <ShieldAlert className="w-4 h-4 text-[#D4AF37] shrink-0" />
                  <span className="font-medium text-xs">
                    {clientValidation.error ||
                      'Selection does not form a valid Natural Rummy sequence.'}
                  </span>
                </>
              )}
            </div>
          )}

          {/* Card Selection Area */}
          <div className="bg-[#0B120E] border border-[#1B2B22] rounded-xl p-2.5 sm:p-3">
            <div className="text-[10px] font-bold text-[#6D8277] uppercase tracking-wider px-1 mb-2">
              Tap cards to select (exactly 3):
            </div>
            <div className="flex flex-wrap justify-center gap-2 sm:gap-2.5 p-1">
              {sortedCards.map((card) => {
                const isSelected = selectedIds.has(card.id);
                const isJoker = isPrintedJoker(card);

                return (
                  <div
                    key={card.id}
                    id={`select-card-${card.id}`}
                    onClick={() => toggleCard(card.id)}
                    className={`relative cursor-pointer transition-all duration-150 select-none touch-manipulation ${
                      isSelected
                        ? '-translate-y-2 ring-2 ring-[#D4AF37] rounded-lg shadow-lg shadow-[#D4AF37]/30 scale-105'
                        : isJoker
                        ? 'opacity-40 hover:opacity-75'
                        : 'hover:-translate-y-1 hover:opacity-100 opacity-90'
                    }`}
                  >
                    <CardView card={card} size="sm" isSelected={isSelected} />
                    {isSelected && (
                      <div className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-[#D4AF37] text-[#0A0F0D] rounded-full flex items-center justify-center shadow-md font-black text-[10px]">
                        ✓
                      </div>
                    )}
                    {isJoker && !isSelected && (
                      <span className="absolute bottom-0.5 left-1/2 -translate-x-1/2 text-[7px] font-black uppercase text-[#E07A7A] bg-black/85 px-1 rounded whitespace-nowrap">
                        Joker
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* FOOTER: shrink-0 (flex-shrink: 0), sticky bottom-0 z-20 */}
        <div className="shrink-0 sticky bottom-0 z-20 px-4 py-2.5 sm:px-6 sm:py-3.5 border-t border-[#1C2C23] bg-[#0A100D] flex items-center justify-between gap-3 pb-[max(0.6rem,env(safe-area-inset-bottom))]">
          {/* CLEAR button */}
          <button
            id="btn-clear-rummy-selection"
            type="button"
            onClick={handleClearSelection}
            disabled={selectedIds.size === 0 || isSubmitting}
            className={`min-h-[42px] px-3.5 sm:px-4 py-2 text-xs font-bold rounded-xl transition flex items-center gap-1.5 select-none ${
              selectedIds.size > 0 && !isSubmitting
                ? 'bg-[#15201A] hover:bg-[#1E2E25] text-[#DCE2DF] border border-[#23352B] cursor-pointer active:scale-95'
                : 'bg-[#101713] text-[#44524B] border border-[#19241E] cursor-not-allowed opacity-50'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>CLEAR</span>
          </button>

          {/* SHOW RUMMY TO PLAYERS button */}
          <button
            id="btn-confirm-show-rummy"
            type="button"
            disabled={!canSubmit || isSubmitting}
            onClick={handleConfirm}
            className={`min-h-[44px] px-5 sm:px-7 py-2 rounded-xl font-display font-black text-xs sm:text-sm tracking-wider uppercase transition select-none flex items-center justify-center gap-2 shadow-xl ${
              canSubmit && !isSubmitting
                ? 'bg-gradient-to-r from-[#D4AF37] via-[#E5C158] to-[#D4AF37] hover:from-[#E5C158] hover:to-[#D4AF37] active:scale-[0.98] text-[#0A0F0D] shadow-[#D4AF37]/30 cursor-pointer ring-2 ring-[#D4AF37]'
                : 'bg-[#18231D] text-[#55695F] border border-[#23352B] cursor-not-allowed opacity-60'
            }`}
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-[#0A0F0D]" />
                <span>SHOWING RUMMY...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4 text-[#0A0F0D]" />
                <span>SHOW RUMMY TO PLAYERS</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(modalContent, document.body);
  }

  return modalContent;
};

