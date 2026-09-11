import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Card } from '../game/types';
import {
  isCardWildJoker,
  isPrintedJoker,
  SUIT_SYMBOLS,
} from '../game/rules';
import { CardView } from './CardView';
import {
  RotateCcw,
  X,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';

interface ReshuffleModalProps {
  cards: Card[];
  wildJokerCard: Card | null;
  hiddenJokerMode: boolean;
  onClose: () => void;
  onConfirm: (cardIds: string[]) => void;
}

export const ReshuffleModal: React.FC<
  ReshuffleModalProps
> = ({
  cards,
  wildJokerCard,
  hiddenJokerMode,
  onClose,
  onConfirm,
}) => {
  const [selectedCardIds, setSelectedCardIds] =
    useState<Set<string>>(new Set());

  const selectedCards = useMemo(
    () =>
      cards.filter((card) =>
        selectedCardIds.has(card.id)
      ),
    [cards, selectedCardIds]
  );

  const isQualifyingJoker = (card: Card) => {
    if (hiddenJokerMode) {
      return isPrintedJoker(card);
    }

    return (
      isPrintedJoker(card) ||
      isCardWildJoker(card, wildJokerCard)
    );
  };

  const selectedJokers = selectedCards.filter(
    isQualifyingJoker
  );

  const selectedDoubleCards = selectedCards.filter(
    (card) => !isQualifyingJoker(card)
  );

  const pairCounts = useMemo(() => {
    const counts = new Map<string, number>();

    for (const card of selectedDoubleCards) {
      const key = `${card.suit}-${card.rank}`;
      counts.set(key, (counts.get(key) || 0) + 1);
    }

    return counts;
  }, [selectedDoubleCards]);

  const validDoubleCount = Array.from(
    pairCounts.values()
  ).filter((count) => count === 2).length;

  const isValid =
    selectedCards.length === 7 &&
    selectedJokers.length === 1 &&
    selectedDoubleCards.length === 6 &&
    pairCounts.size === 3 &&
    validDoubleCount === 3;

  const toggleCard = (cardId: string) => {
    setSelectedCardIds((previous) => {
      const next = new Set(previous);

      if (next.has(cardId)) {
        next.delete(cardId);
      } else {
        if (next.size >= 7) {
          return next;
        }

        next.add(cardId);
      }

      return next;
    });
  };

  const handleConfirm = () => {
    if (!isValid) {
      return;
    }

    onConfirm(Array.from(selectedCardIds));
  };

  return createPortal(
    <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">

      <div className="w-full max-w-4xl max-h-[92vh] overflow-hidden bg-[#0B120F] border border-[#D4AF37]/60 rounded-2xl shadow-2xl shadow-black/70">

        {/* Header */}
        <div className="px-5 py-4 border-b border-[#1C2922] flex items-center justify-between">

          <div>
            <div className="flex items-center gap-2 text-[#D4AF37] text-xs font-black uppercase tracking-widest">
              <RotateCcw className="w-4 h-4" />
              Start-of-Round Reshuffle
            </div>

            <h2 className="mt-1 text-xl sm:text-2xl font-black text-[#F2F4F3]">
              Submit 3 Doubles + 1 Joker
            </h2>

            <p className="mt-1 text-xs sm:text-sm text-[#8FA399]">
              This opportunity is available before the first
              action of the round and does not depend on turn order.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full border border-[#26352E] text-[#8FA399] hover:text-white hover:bg-[#18221D] transition cursor-pointer flex items-center justify-center"
            aria-label="Close reshuffle"
          >
            <X className="w-4 h-4" />
          </button>

        </div>

        {/* Instructions */}
        <div className="px-5 py-3 border-b border-[#1C2922] bg-[#0E1813]">

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">

            <div className="rounded-lg border border-[#24352C] bg-[#111B16] px-3 py-2">
              <span className="text-[#D4AF37] font-black">
                1.
              </span>{' '}
              Select <b className="text-white">6 cards</b> forming
              exactly 3 doubles.
            </div>

            <div className="rounded-lg border border-[#24352C] bg-[#111B16] px-3 py-2">
              <span className="text-[#D4AF37] font-black">
                2.
              </span>{' '}
              Select exactly <b className="text-white">1 Joker</b>.
            </div>

            <div className="rounded-lg border border-[#24352C] bg-[#111B16] px-3 py-2">
              <span className="text-[#D4AF37] font-black">
                3.
              </span>{' '}
              Submit all <b className="text-white">7 cards</b>.
            </div>

          </div>

          <div className="mt-2 text-[11px] text-[#8FA399]">
            {hiddenJokerMode
              ? 'Hidden Joker mode: only the Printed Joker can be submitted as the Joker.'
              : 'Open Joker mode: the Printed Joker or the current Wild Joker can be submitted.'}
          </div>

        </div>

        {/* Selection status */}
        <div className="px-5 py-3 flex flex-wrap items-center gap-2 border-b border-[#1C2922]">

          <span className="px-3 py-1.5 rounded-lg bg-[#151F1A] border border-[#293A31] text-xs font-bold text-[#DCE2DF]">
            Selected: {selectedCards.length}/7
          </span>

          <span
            className={`px-3 py-1.5 rounded-lg border text-xs font-bold ${
              validDoubleCount === 3
                ? 'bg-[#12241A] border-[#2D6A4F] text-[#52B788]'
                : 'bg-[#1A1710] border-[#5A4920] text-[#D4AF37]'
            }`}
          >
            Doubles: {validDoubleCount}/3
          </span>

          <span
            className={`px-3 py-1.5 rounded-lg border text-xs font-bold ${
              selectedJokers.length === 1
                ? 'bg-[#12241A] border-[#2D6A4F] text-[#52B788]'
                : 'bg-[#1A1710] border-[#5A4920] text-[#D4AF37]'
            }`}
          >
            Joker: {selectedJokers.length}/1
          </span>

          {!isValid && selectedCards.length === 7 && (
            <span className="flex items-center gap-1 text-[11px] text-[#F87171]">
              <AlertCircle className="w-3.5 h-3.5" />
              Selection is not valid.
            </span>
          )}

        </div>

        {/* Cards */}
        <div className="p-5 overflow-y-auto max-h-[48vh]">

          <div className="flex flex-wrap justify-center gap-3 sm:gap-4">

            {cards.map((card) => {
              const selected = selectedCardIds.has(card.id);

              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => toggleCard(card.id)}
                  className={`relative rounded-xl p-1 transition ${
                    selected
                      ? 'ring-2 ring-[#D4AF37] bg-[#D4AF37]/10'
                      : 'hover:bg-white/5'
                  }`}
                >
                  <CardView
                    card={card}
                    wildJokerCard={wildJokerCard}
                    isSelected={selected}
                    size="md"
                  />

                  {selected && (
                    <span className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-[#D4AF37] text-[#0A0F0D] flex items-center justify-center text-xs font-black z-50">
                      ✓
                    </span>
                  )}
                </button>
              );
            })}

          </div>

        </div>

        {/* Footer */}
        <div className="px-5 py-4 border-t border-[#1C2922] flex flex-col sm:flex-row gap-3 justify-between">

          <div className="text-[11px] text-[#718078]">
            A successful submission completely reshuffles the deck
            and redeals 13 cards to every active player.
          </div>

          <div className="flex gap-2">

            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-5 rounded-xl border border-[#2A3831] bg-[#111A16] hover:bg-[#19231E] text-[#B7C0BB] text-sm font-bold transition cursor-pointer"
            >
              CANCEL
            </button>

            <button
              type="button"
              disabled={!isValid}
              onClick={handleConfirm}
              className={`min-h-[44px] px-5 rounded-xl text-sm font-black transition flex items-center gap-2 ${
                isValid
                  ? 'bg-gradient-to-r from-[#D4AF37] to-[#C99C25] hover:from-[#E5C158] hover:to-[#D4AF37] text-[#0A0F0D] shadow-lg cursor-pointer'
                  : 'bg-[#18201C] text-[#536158] border border-[#26332C] cursor-not-allowed'
              }`}
            >
              <CheckCircle2 className="w-4 h-4" />
              RESHUFFLE & REDEAL
            </button>

          </div>

        </div>

      </div>
    </div>,
    document.body
  );
};