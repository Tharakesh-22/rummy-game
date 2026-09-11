import React from 'react';
import { Card, Suit } from '../game/types';
import { SUIT_SYMBOLS, SUIT_COLORS, isCardWildJoker } from '../game/rules';

interface CardViewProps {
  card?: Card;
  isFaceDown?: boolean;
  isSelected?: boolean;
  isWildJokerCard?: boolean; // If this card itself was chosen as the wild joker card
  wildJokerCard?: Card | null; // The round's wild joker card reference to check if this card acts as wild
  onClick?: () => void;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  compact?: boolean;
}

export const CardView: React.FC<CardViewProps> = ({
  card,
  isFaceDown = false,
  isSelected = false,
  isWildJokerCard = false,
  wildJokerCard,
  onClick,
  className = '',
  size = 'md',
  compact = false,
}) => {
  // Dimension styles
  const sizeStyles = {
    sm: 'w-10 h-14 text-xs rounded-md',
    md: 'w-14 h-20 sm:w-16 sm:h-24 text-sm sm:text-base rounded-lg',
    lg: 'w-20 h-28 sm:w-24 sm:h-34 text-base sm:text-lg rounded-xl',
  }[size];

  if (isFaceDown || !card) {
    return (
      <div
        id={card ? `card-back-${card.id}` : 'card-back'}
        onClick={onClick}
        className={`relative ${sizeStyles} bg-gradient-to-br from-[#16201B] via-[#0E1512] to-[#080D0B] border border-[#D4AF37]/50 shadow-lg shadow-black/60 flex items-center justify-center cursor-pointer select-none transition-transform hover:-translate-y-1 active:scale-95 ${className}`}
      >
        {/* Art deco pattern inside card back */}
        <div className="w-[84%] h-[88%] border border-[#D4AF37]/35 rounded-xs flex items-center justify-center bg-[#0A0F0D]/80 p-0.5">
          <div className="w-full h-full border border-dashed border-[#D4AF37]/25 rounded-xs flex flex-col items-center justify-center gap-0.5">
            <span className="text-[#D4AF37]/70 font-display font-bold text-xs tracking-widest">
              13R
            </span>
            <div className="w-2 h-2 rotate-45 border border-[#D4AF37]/40" />
          </div>
        </div>
      </div>
    );
  }

  const isPrinted = card.isPrintedJoker;
  const actsAsWild = isCardWildJoker(card, wildJokerCard);
  const color = isPrinted ? 'gold' : SUIT_COLORS[card.suit];
  const suitSymbol = SUIT_SYMBOLS[card.suit];

  const textColor = {
    red: 'text-[#B91C1C]',
    black: 'text-[#141A17]',
    gold: 'text-[#B8860B]',
  }[color];

  return (
    <div
      id={`card-${card.id}`}
      onClick={onClick}
      className={`relative ${sizeStyles} bg-[#FAFBFB] border border-[#CDD5D1] shadow-md shadow-black/30 select-none transition-all duration-150 flex flex-col justify-between p-1 cursor-pointer font-sans ${
        isSelected
          ? '-translate-y-3.5 ring-2 ring-[#D4AF37] ring-offset-1 ring-offset-[#0A0F0D] shadow-xl shadow-[#D4AF37]/25 z-20 scale-105'
          : 'hover:-translate-y-1.5 active:scale-95'
      } ${className}`}
    >
      {/* Wild Joker or Printed Joker Badge */}
      {actsAsWild && (
        <div className="absolute -top-2 -right-1.5 bg-[#D4AF37] text-[#0A0F0D] font-extrabold text-[9px] px-1 py-0.5 rounded-full shadow-md border border-[#F3E5AB] flex items-center gap-0.5 z-30 uppercase tracking-tighter">
          <span>★</span>
          <span>Joker</span>
        </div>
      )}

      {isWildJokerCard && (
        <div className="absolute -bottom-2 -left-1.5 bg-[#1B4D3E] text-[#EAECEB] font-extrabold text-[9px] px-1.5 py-0.5 rounded-full shadow-md border border-[#2D6A4F] z-30 uppercase tracking-tighter">
          Wild
        </div>
      )}

      {isPrinted ? (
        <div className="w-full h-full flex flex-col items-center justify-center text-[#B8860B]">
          <span className="text-xl sm:text-2xl leading-none">🃏</span>
          <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider mt-0.5 text-[#B8860B]">
            Joker
          </span>
        </div>
      ) : (
        <>
          {/* Top Left Index */}
          <div className={`flex flex-col items-center leading-none ${textColor}`}>
            <span className="font-extrabold tracking-tighter">{card.rank}</span>
            <span className="text-xs sm:text-sm -mt-0.5">{suitSymbol}</span>
          </div>

          {/* Center Suit Symbol */}
          <div
            className={`self-center text-xl sm:text-2xl font-normal leading-none ${textColor} opacity-90`}
          >
            {suitSymbol}
          </div>

          {/* Bottom Right Index (Inverted) */}
          <div
            className={`flex flex-col items-center leading-none ${textColor} rotate-180`}
          >
            <span className="font-extrabold tracking-tighter">{card.rank}</span>
            <span className="text-xs sm:text-sm -mt-0.5">{suitSymbol}</span>
          </div>
        </>
      )}
    </div>
  );
};
