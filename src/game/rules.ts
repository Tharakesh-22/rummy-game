import { Card, Rank, Suit } from './types';

export const SUIT_SYMBOLS: Record<Suit, string> = {
  S: '♠',
  H: '♥',
  D: '♦',
  C: '♣',
  JOKER: '★',
};

export const SUIT_NAMES: Record<Suit, string> = {
  S: 'Spades',
  H: 'Hearts',
  D: 'Diamonds',
  C: 'Clubs',
  JOKER: 'Joker',
};

export const SUIT_COLORS: Record<Suit, 'red' | 'black' | 'gold'> = {
  S: 'black',
  H: 'red',
  D: 'red',
  C: 'black',
  JOKER: 'gold',
};

export const STANDARD_SUITS: Suit[] = ['S', 'H', 'D', 'C'];

export const STANDARD_RANKS: Rank[] = [
  'A',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  'J',
  'Q',
  'K',
];

/**
 * Rank value mappings for sequences:
 * Ace can be Low (1) or High (14).
 * Consecutive sequences:
 * A-2-3 (1, 2, 3)
 * Q-K-A (12, 13, 14)
 * K-A-2 is INVALID.
 */
export const RANK_VALUE_MAP: Record<Rank, number> = {
  'A': 1,
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  '8': 8,
  '9': 9,
  '10': 10,
  'J': 11,
  'Q': 12,
  'K': 13,
  'JOKER': 0,
};

/**
 * Point values for scoring according to section 8:
 * A = 10, K = 10, Q = 10, J = 10, 10 = 10
 * 9 = 9, 8 = 8, 7 = 7, 6 = 6, 5 = 5, 4 = 4, 3 = 3, 2 = 2
 * Joker = 0
 */
export function getCardPointValue(card: Card, wildJokerCard?: Card | null): number {
  if (card.isPrintedJoker) return 0;
  if (wildJokerCard && isCardWildJoker(card, wildJokerCard)) return 0;
  switch (card.rank) {
    case 'A':
    case 'K':
    case 'Q':
    case 'J':
    case '10':
      return 10;
    case '9':
      return 9;
    case '8':
      return 8;
    case '7':
      return 7;
    case '6':
      return 6;
    case '5':
      return 5;
    case '4':
      return 4;
    case '3':
      return 3;
    case '2':
      return 2;
    default:
      return 0;
  }
}

/**
 * Determines whether a card acts as a Joker (either printed joker or matching wild rank).
 * If the selected wild joker is itself a printed joker, standard Indian Rummy rules dictate
 * that Aces of all suits act as wild jokers.
 */
export function isCardWildJoker(card: Card, wildJokerCard: Card | null | undefined): boolean {
  if (card.isPrintedJoker) return true;
  if (!wildJokerCard) return false;
  if (wildJokerCard.isPrintedJoker) {
    // If wild joker drawn is a printed joker, all Aces are wild jokers
    return card.rank === 'A';
  }
  return card.rank === wildJokerCard.rank;
}

export const GAME_RULES_CONFIG = {
  MIN_PLAYERS: 2,
  MAX_PLAYERS: 6,
  HAND_SIZE: 13,
  PENALTY_NO_RUMMY_OR_SECONDS: 80,
  PENALTY_WRONG_DECLARE: 80,
  DEFAULT_MAX_POINTS: 101,
  AVAILABLE_MAX_POINTS: [80, 101, 150, 201],
  DEFAULT_TURN_TIMEOUT: 45, // seconds
};
