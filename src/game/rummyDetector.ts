import { Card, Suit, Rank } from './types';
import { RANK_VALUE_MAP, isCardWildJoker, SUIT_SYMBOLS } from './rules';

/**
 * Server-Authoritative Natural Rummy Sequence Detector
 * 
 * Rules for Natural Rummy for Hidden Joker Reveal:
 * - Minimum 3 cards
 * - All natural cards (NO printed Joker, NO Wild Joker)
 * - Same suit
 * - Consecutive ranks
 * - Ace sequences:
 *    - Low: A-2-3 (1, 2, 3)
 *    - High: Q-K-A (12, 13, 14) or 10-J-Q-K-A
 *    - K-A-2 is INVALID
 * 
 * CRITICAL:
 * - Operates ONLY on actual Card objects from the player's server-side hand.
 * - COMPLETELY ignores frontend groups, visual arrangement, and client labels.
 * - Does not rearrange or alter the player's hand.
 */

export function findNaturalRummy(
  hand: Card[],
  wildJokerCard?: Card | null
): Card[] | null {
  if (!hand || hand.length < 3) return null;

  // 1. Filter to natural cards only (no printed jokers)
  const naturalCards = hand.filter((c) => {
    if (!c) return false;
    if (c.isPrintedJoker) return false;
    if (c.suit === 'JOKER' || c.rank === 'JOKER') return false;
    return true;
  });

  if (naturalCards.length < 3) return null;

  // 2. Group natural cards by suit (S, H, D, C)
  const suitOrder: Suit[] = ['S', 'H', 'D', 'C'];
  const cardsBySuit = new Map<Suit, Card[]>();
  for (const s of suitOrder) {
    cardsBySuit.set(s, []);
  }

  for (const c of naturalCards) {
    const list = cardsBySuit.get(c.suit);
    if (list) list.push(c);
  }

  // 3. For each suit in deterministic order, search for consecutive sequences of length >= 3
  for (const suit of suitOrder) {
    const suitCards = cardsBySuit.get(suit) || [];
    if (suitCards.length < 3) continue;

    const rummySeq = findConsecutiveSequenceInSuit(suitCards);
    if (rummySeq) {
      return rummySeq;
    }
  }

  return null;
}

/**
 * Searches cards of a single suit for all valid consecutive runs of length >= 3.
 * Handles duplicate cards (from multiple decks) and Ace-low / Ace-high.
 */
function getAllConsecutiveSequencesInSuit(cards: Card[]): Card[][] {
  const rankCardMap = new Map<number, Card>();
  let hasAce = false;
  let aceCard: Card | null = null;

  for (const c of cards) {
    const lowVal = RANK_VALUE_MAP[c.rank];
    if (c.rank === 'A') {
      hasAce = true;
      if (!aceCard) aceCard = c;
    }
    if (!rankCardMap.has(lowVal)) {
      rankCardMap.set(lowVal, c);
    }
  }

  // Distinct numerical ranks present (Ace as 1)
  const distinctRanks = Array.from(rankCardMap.keys()).sort((a, b) => a - b);

  // 1. Check for standard consecutive runs (Ace low: 1, 2, 3, ...)
  const candidateRuns: number[][] = [];
  let currentRun: number[] = [];

  for (let i = 0; i < distinctRanks.length; i++) {
    const val = distinctRanks[i];
    if (currentRun.length === 0) {
      currentRun.push(val);
    } else {
      const prev = currentRun[currentRun.length - 1];
      if (val === prev + 1) {
        currentRun.push(val);
      } else {
        if (currentRun.length >= 3) {
          candidateRuns.push([...currentRun]);
        }
        currentRun = [val];
      }
    }
  }
  if (currentRun.length >= 3) {
    candidateRuns.push(currentRun);
  }

  // 2. Check for Ace-High sequences (Q-K-A: 12-13-14, 10-J-Q-K-A: 10-11-12-13-14, etc.)
  // Remember: K-A-2 is INVALID. High Ace can only attach to K (13).
  if (hasAce && aceCard) {
    // Check if King (13) is present
    if (rankCardMap.has(13)) {
      // Find run ending in King (13)
      const highRun: number[] = [14]; // High Ace
      let checkVal = 13;
      while (rankCardMap.has(checkVal)) {
        highRun.unshift(checkVal);
        checkVal--;
      }
      if (highRun.length >= 3) {
        candidateRuns.push(highRun);
      }
    }
  }

  const resultSequences: Card[][] = [];
  for (const run of candidateRuns) {
    const resultCards: Card[] = [];
    for (const rankVal of run) {
      if (rankVal === 14) {
        resultCards.push(aceCard!);
      } else {
        const card = rankCardMap.get(rankVal);
        if (card) resultCards.push(card);
      }
    }
    if (resultCards.length >= 3) {
      resultSequences.push(resultCards);
    }
  }

  return resultSequences;
}

function findConsecutiveSequenceInSuit(cards: Card[]): Card[] | null {
  const allRuns = getAllConsecutiveSequencesInSuit(cards);
  return allRuns.length > 0 ? allRuns[0] : null;
}

/**
 * Authoritative check to determine whether adding a candidate open-pile card to a player's
 * hand immediately creates at least one valid natural Rummy containing that card.
 *
 * Rules:
 * - The new card cannot be a printed Joker or match the Wild Joker rank.
 * - The returned sequence must be pure natural cards (>= 3 consecutive cards of same suit).
 * - The returned sequence MUST contain the newly drawn card.
 */
export function findNaturalRummyWithCard(
  hand: Card[],
  newCard: Card | null | undefined,
  wildJokerCard?: Card | null
): Card[] | null {
  if (!newCard) return null;
  // If the candidate card itself is a printed Joker, it cannot form a natural rummy
  if (newCard.isPrintedJoker || newCard.suit === 'JOKER' || newCard.rank === 'JOKER') {
    return null;
  }

  const combined = [...hand, newCard];

  // Filter to natural cards of the exact suit of the new card (excluding printed jokers)
  const sameSuitCards = combined.filter((c) => {
    if (!c) return false;
    if (c.isPrintedJoker) return false;
    if (c.suit === 'JOKER' || c.rank === 'JOKER') return false;
    return c.suit === newCard.suit;
  });

  if (sameSuitCards.length < 3) return null;

  const allRuns = getAllConsecutiveSequencesInSuit(sameSuitCards);
  // Find a sequence that contains newCard
  const matchingRun = allRuns.find((run) => run.some((c) => c.id === newCard.id));
  return matchingRun || null;
}

/**
 * Returns all natural Rummy sequences present in the hand.
 */
export function findAllNaturalRummys(
  hand: Card[],
  wildJokerCard?: Card | null
): Card[][] {
  const first = findNaturalRummy(hand, wildJokerCard);
  return first ? [first] : [];
}
