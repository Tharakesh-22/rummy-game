import { Card, CombinationType, Suit, Rank } from './types';
import { RANK_VALUE_MAP, isCardWildJoker } from './rules';

/**
 * Checks if a group of cards is a valid RUMMY.
 *
 * RUMMY Requirements:
 * 1. At least 3 natural cards.
 * 2. All cards must be of the same suit.
 * 3. All cards must be consecutive in rank.
 * 4. Must NOT contain any Joker (neither printed Joker nor wild Joker card).
 * 5. Ace sequences:
 *    - Low: A-2-3 (1, 2, 3)
 *    - High: Q-K-A (12, 13, 14)
 *    - K-A-2 is INVALID.
 */
export function isRummy(cards: Card[], wildJokerCard?: Card | null): boolean {
  if (cards.length < 3) return false;

  // Must NOT contain any Joker
  for (const card of cards) {
    if (isCardWildJoker(card, wildJokerCard)) {
      return false;
    }
  }

  // All cards must have the same suit
  const targetSuit = cards[0].suit;
  if (targetSuit === 'JOKER') return false;

  for (const card of cards) {
    if (card.suit !== targetSuit) {
      return false;
    }
  }

  // Check consecutive ranks for either Ace-Low or Ace-High
  return isValidConsecutiveSequence(cards);
}

/**
 * Checks if a group of natural cards forms a consecutive rank sequence.
 * Handles A-2-3... as Ace-low (1, 2, 3) and ...10-J-Q-K-A as Ace-high (10, 11, 12, 13, 14).
 * Enforces that K-A-2 is INVALID.
 */
function isValidConsecutiveSequence(cards: Card[]): boolean {
  const n = cards.length;
  if (n < 3) return false;

  // Try Ace-Low (A = 1)
  const lowRanks = cards.map((c) => RANK_VALUE_MAP[c.rank]).sort((a, b) => a - b);
  if (isConsecutiveList(lowRanks)) {
    return true;
  }

  // Try Ace-High (A = 14, if Ace is present)
  const hasAce = cards.some((c) => c.rank === 'A');
  if (hasAce) {
    const highRanks = cards
      .map((c) => (c.rank === 'A' ? 14 : RANK_VALUE_MAP[c.rank]))
      .sort((a, b) => a - b);
    if (isConsecutiveList(highRanks)) {
      return true;
    }
  }

  return false;
}

function isConsecutiveList(sortedNumbers: number[]): boolean {
  for (let i = 1; i < sortedNumbers.length; i++) {
    if (sortedNumbers[i] !== sortedNumbers[i - 1] + 1) {
      return false;
    }
  }
  return true;
}

/**
 * Checks if a group of cards is a valid SECONDS combination.
 *
 * SECONDS Requirements:
 * 1. At least 3 cards total.
 * 2. Contains at least one Joker (printed or wild) that substitutes for a missing card.
 * 3. Contains at least TWO natural cards establishing the sequence.
 * 4. All natural cards must have the same suit.
 * 5. Natural cards cannot have duplicate ranks.
 * 6. The Jokers must represent the appropriate missing cards needed to maintain the sequence.
 *    (i.e., natural cards + jokers can form a consecutive run of length L within valid Ace bounds).
 * 7. Classified as SECONDS, not RUMMY.
 */
export function isSeconds(cards: Card[], wildJokerCard?: Card | null): boolean {
  if (cards.length < 3) return false;

  const jokers: Card[] = [];
  const naturals: Card[] = [];

  for (const card of cards) {
    if (isCardWildJoker(card, wildJokerCard)) {
      jokers.push(card);
    } else {
      naturals.push(card);
    }
  }

  // Must contain at least one Joker
  if (jokers.length === 0) return false;

  // Must contain at least two natural cards establishing the sequence
  if (naturals.length < 2) return false;

  // All natural cards must share the same suit
  const suit = naturals[0].suit;
  if (suit === 'JOKER') return false;
  for (const card of naturals) {
    if (card.suit !== suit) return false;
  }

  // Natural cards cannot have duplicate ranks
  const rankSet = new Set(naturals.map((c) => c.rank));
  if (rankSet.size !== naturals.length) return false;

  const totalLength = cards.length;

  // Try matching sequence in Ace-Low representation (A = 1 .. K = 13)
  const lowValues = naturals.map((c) => RANK_VALUE_MAP[c.rank]).sort((a, b) => a - b);
  if (canFitInConsecutiveWindow(lowValues, totalLength, 1, 13)) {
    return true;
  }

  // Try matching sequence in Ace-High representation (2 = 2 .. K = 13, A = 14)
  // Only valid if Ace is involved or sequence reaches 14
  const highValues = naturals
    .map((c) => (c.rank === 'A' ? 14 : RANK_VALUE_MAP[c.rank]))
    .sort((a, b) => a - b);
  if (canFitInConsecutiveWindow(highValues, totalLength, 2, 14)) {
    return true;
  }

  return false;
}

/**
 * Checks if a sorted list of unique integer values can all be contained
 * within some consecutive window of length `targetLength` [wStart, wStart + targetLength - 1]
 * where the window stays within [minBound, maxBound].
 */
function canFitInConsecutiveWindow(
  sortedValues: number[],
  targetLength: number,
  minBound: number,
  maxBound: number
): boolean {
  const minVal = sortedValues[0];
  const maxVal = sortedValues[sortedValues.length - 1];

  // The span of natural values must not exceed targetLength
  if (maxVal - minVal + 1 > targetLength) {
    return false;
  }

  // Possible starting positions for a window of length targetLength that includes all values:
  // windowStart + targetLength - 1 >= maxVal  =>  windowStart >= maxVal - targetLength + 1
  // windowStart <= minVal
  const earliestStart = Math.max(minBound, maxVal - targetLength + 1);
  const latestStart = Math.min(minVal, maxBound - targetLength + 1);

  return earliestStart <= latestStart;
}

/**
 * Checks if a group of cards is a valid DUPLICATE SET.
 *
 * DUPLICATE SETS Requirements:
 * 1. Contains 3 or 4 cards.
 * 2. Contains cards of the same rank but different suits.
 * 3. The same suit cannot appear twice in one set (even if multiple decks are used).
 * 4. At least one natural card to establish the rank (and typically at least 2 natural cards).
 * 5. Jokers (printed or wild) may be used to complete a set.
 */
export function isDuplicateSet(cards: Card[], wildJokerCard?: Card | null): boolean {
  if (cards.length < 3 || cards.length > 4) return false;

  const jokers: Card[] = [];
  const naturals: Card[] = [];

  for (const card of cards) {
    if (isCardWildJoker(card, wildJokerCard)) {
      jokers.push(card);
    } else {
      naturals.push(card);
    }
  }

  // Must have at least 1 natural card establishing the set rank
  if (naturals.length === 0) return false;

  // All natural cards must have the SAME rank
  const targetRank = naturals[0].rank;
  for (const card of naturals) {
    if (card.rank !== targetRank) {
      return false;
    }
  }

  // The same suit cannot appear twice in one set
  const naturalSuits = new Set<Suit>();
  for (const card of naturals) {
    if (naturalSuits.has(card.suit)) {
      return false; // Duplicate suit forbidden
    }
    naturalSuits.add(card.suit);
  }

  // Total cards cannot exceed 4 (there are only 4 suits in a deck)
  return cards.length <= 4;
}

/**
 * Classifies a group of cards into:
 * 'RUMMY' | 'SECONDS' | 'DUPLICATE SETS' | null
 */
export function classifyCombination(
  cards: Card[],
  wildJokerCard?: Card | null
): CombinationType | null {
  if (cards.length < 3) return null;

  if (isRummy(cards, wildJokerCard)) {
    return 'RUMMY';
  }

  if (isSeconds(cards, wildJokerCard)) {
    return 'SECONDS';
  }

  if (isDuplicateSet(cards, wildJokerCard)) {
    return 'DUPLICATE SETS';
  }

  return null;
}
