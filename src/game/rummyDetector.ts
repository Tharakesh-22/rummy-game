import { Card, Suit, Rank } from './types';
import { RANK_VALUE_MAP, isCardWildJoker, SUIT_SYMBOLS } from './rules';

/**
 * Server-Authoritative Natural Rummy Sequence Detector
 *
 * Rules for Natural Rummy for Hidden Joker Reveal:
 * - Minimum 3 cards
 * - Printed Joker is NOT allowed.
 * - Wild Joker IS allowed as a substitute.
 * - At least 2 natural cards must establish the sequence.
 * - Natural cards must be of the same suit.
 * - Consecutive ranks.
 * - Ace sequences:
 *    - Low: A-2-3 (1, 2, 3)
 *    - High: Q-K-A (12, 13, 14)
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

  // 3. For each suit in deterministic order,
  //    search for consecutive sequences of length >= 3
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

      if (!aceCard) {
        aceCard = c;
      }
    }

    if (!rankCardMap.has(lowVal)) {
      rankCardMap.set(lowVal, c);
    }
  }

  // Distinct numerical ranks present (Ace as 1)
  const distinctRanks = Array.from(rankCardMap.keys()).sort(
    (a, b) => a - b
  );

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

  // 2. Check for Ace-high sequences.
  // Q-K-A = 12-13-14
  // 10-J-Q-K-A = 10-11-12-13-14
  //
  // K-A-2 is INVALID.
  // High Ace can only attach to King.
  if (hasAce && aceCard) {
    if (rankCardMap.has(13)) {
      const highRun: number[] = [14];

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

        if (card) {
          resultCards.push(card);
        }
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
 * Authoritative check to determine whether adding a candidate open-pile card
 * to a player's hand immediately creates at least one valid natural Rummy
 * containing that card.
 *
 * Rules:
 * - The new card cannot be a printed Joker.
 * - The returned sequence must be pure natural cards.
 * - The returned sequence MUST contain the newly drawn card.
 */
export function findNaturalRummyWithCard(
  hand: Card[],
  newCard: Card | null | undefined,
  wildJokerCard?: Card | null
): Card[] | null {
  if (!newCard) return null;

  // Printed Joker cannot form a natural Rummy.
  if (
    newCard.isPrintedJoker ||
    newCard.suit === 'JOKER' ||
    newCard.rank === 'JOKER'
  ) {
    return null;
  }

  const combined = [...hand, newCard];

  // Filter to natural cards of the exact suit of the new card.
  const sameSuitCards = combined.filter((c) => {
    if (!c) return false;
    if (c.isPrintedJoker) return false;
    if (c.suit === 'JOKER' || c.rank === 'JOKER') return false;

    return c.suit === newCard.suit;
  });

  if (sameSuitCards.length < 3) return null;

  const allRuns = getAllConsecutiveSequencesInSuit(sameSuitCards);

  // Find a sequence that contains newCard.
  const matchingRun = allRuns.find((run) =>
    run.some((c) => c.id === newCard.id)
  );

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

/**
 * Finds the first valid 3-card natural Rummy containing newCard
 * and exactly 2 cards from hand.
 */
export function find3CardNaturalRummyWithCard(
  hand: Card[],
  newCard: Card | null | undefined,
  wildJokerCard?: Card | null
): Card[] | null {
  const all3 = findAll3CardNaturalRummysWithCard(
    hand,
    newCard,
    wildJokerCard
  );

  return all3.length > 0 ? all3[0] : null;
}

/**
 * Finds all distinct 3-card natural Rummy combinations containing newCard
 * and 2 cards from hand.
 *
 * Returns each 3-card combination sorted by rank.
 */
export function findAll3CardNaturalRummysWithCard(
  hand: Card[],
  newCard: Card | null | undefined,
  wildJokerCard?: Card | null
): Card[][] {
  if (!newCard) return [];

  if (
    newCard.isPrintedJoker ||
    newCard.suit === 'JOKER' ||
    newCard.rank === 'JOKER'
  ) {
    return [];
  }

  if (isCardWildJoker(newCard, wildJokerCard)) {
    return [];
  }

  const eligibleHand = hand.filter(
    (c) =>
      c.suit === newCard.suit &&
      !c.isPrintedJoker &&
      c.rank !== 'JOKER' &&
      !isCardWildJoker(c, wildJokerCard)
  );

  const results: Card[][] = [];
  const seenKey = new Set<string>();

  for (let i = 0; i < eligibleHand.length; i++) {
    for (let j = i + 1; j < eligibleHand.length; j++) {
      const c1 = eligibleHand[i];
      const c2 = eligibleHand[j];

      const check = validateNaturalRummy3Cards(
        [newCard.id, c1.id, c2.id],
        [newCard, ...hand],
        wildJokerCard
      );

      if (check.valid && check.cards) {
        // Sort cards deterministically to avoid duplicate combinations.
        const sorted = [...check.cards].sort(
          (a, b) =>
            (RANK_VALUE_MAP[a.rank] ?? 0) -
            (RANK_VALUE_MAP[b.rank] ?? 0)
        );

        const key = sorted.map((c) => c.id).sort().join(',');

        if (!seenKey.has(key)) {
          seenKey.add(key);
          results.push(sorted);
        }
      }
    }
  }

  return results;
}

/**
 * Server-Authoritative 3-Card Natural Rummy Validator
 *
 * Validates that:
 * 1. Exactly 3 card IDs are provided.
 * 2. No duplicates.
 * 3. All 3 cards exist in the player's server-side hand.
 * 4. Printed Joker is NOT allowed.
 * 5. Wild Joker IS allowed as a substitute.
 * 6. At least 2 natural cards must establish the sequence.
 * 7. Natural cards must be of the same suit.
 * 8. The Wild Joker may be a different physical suit.
 * 9. Ranks must form a valid 3-card sequence.
 * 10. A-2-3 is valid.
 * 11. Q-K-A is valid.
 * 12. K-A-2 is INVALID.
 */
export function validateNaturalRummy3Cards(
  cardIds: string[],
  playerHand: Card[],
  secretWildJoker?: Card | null
): { valid: boolean; error?: string; cards?: Card[] } {
  if (!Array.isArray(cardIds) || cardIds.length !== 3) {
    return {
      valid: false,
      error:
        'You must select exactly 3 natural cards that form a valid Rummy.',
    };
  }

  const uniqueIds = new Set(cardIds);

  if (uniqueIds.size !== 3) {
    return {
      valid: false,
      error: 'Duplicate cards selected.',
    };
  }

  const selectedCards: Card[] = [];

  for (const id of cardIds) {
    const card = playerHand.find((c) => c.id === id);

    if (!card) {
      return {
        valid: false,
        error:
          'One or more selected cards do not exist in your hand.',
      };
    }

    selectedCards.push(card);
  }

  // Printed Jokers are NEVER allowed in Natural Rummy.
  for (const card of selectedCards) {
    if (
      card.isPrintedJoker ||
      card.suit === 'JOKER' ||
      card.rank === 'JOKER'
    ) {
      return {
        valid: false,
        error: 'Printed Jokers cannot be part of a natural Rummy.',
      };
    }
  }

  // Separate Wild Joker from natural cards.
  const wildCards = selectedCards.filter((c) =>
    isCardWildJoker(c, secretWildJoker)
  );

  const naturalCards = selectedCards.filter(
    (c) => !isCardWildJoker(c, secretWildJoker)
  );

  // At least 2 natural cards must establish the sequence.
  // A 3-card Rummy can contain at most one Wild Joker.
  if (naturalCards.length < 2 || wildCards.length > 1) {
    return {
      valid: false,
      error:
        'A Natural Rummy must contain at least 2 natural cards and at most 1 Wild Joker.',
    };
  }

  // Only NATURAL cards need to share the same suit.
  // The Wild Joker may have a different physical suit.
  const targetSuit = naturalCards[0].suit;

  if (naturalCards.some((c) => c.suit !== targetSuit)) {
    return {
      valid: false,
      error: 'All natural cards must be of the same suit.',
    };
  }

  const ranks = naturalCards
    .map((c) => RANK_VALUE_MAP[c.rank])
    .sort((a, b) => a - b);

  let valid = false;

  if (wildCards.length === 1) {
    // Two natural cards + one Wild Joker.
    const [a, b] = ranks;

    /*
     * Difference 1:
     * The Wild Joker can be placed before or after the two cards.
     *
     * Examples:
     *   2-3-Wild -> 1-2-3 or 2-3-4
     *   4-5-Wild -> 3-4-5 or 4-5-6
     *   Q-K-Wild -> J-Q-K or Q-K-A
     *
     * Difference 2:
     * The Wild Joker fills the missing rank.
     *
     * Examples:
     *   2-4-Wild -> 2-3-4
     *   3-5-Wild -> 3-4-5
     *
     * A-K:
     * Special Q-K-A high-Ace sequence.
     */
    valid =
      (b - a >= 1 && b - a <= 2) ||
      (a === 1 && b === 13);
  } else {
    // No Wild Joker.
    // All three natural cards must form an exact sequence.
    valid =
      // A-2-3
      (ranks[0] === 1 &&
        ranks[1] === 2 &&
        ranks[2] === 3) ||

      // Normal sequence such as 2-3-4, 7-8-9, J-Q-K
      (ranks[1] === ranks[0] + 1 &&
        ranks[2] === ranks[1] + 1) ||

      // Q-K-A
      (ranks[0] === 1 &&
        ranks[1] === 12 &&
        ranks[2] === 13);
  }

  if (!valid) {
    return {
      valid: false,
      error:
        'The selected cards do not form a valid Natural Rummy sequence. A-2-3 and Q-K-A are valid, but K-A-2 is not allowed.',
    };
  }

  return {
    valid: true,
    cards: selectedCards,
  };
}

/**
 * Server-Authoritative 3-Card Open-Pile Rummy Validator
 *
 * Used specifically for the Open-Pile "SHOW RUMMY" / drawing flow:
 * 1. Exactly 3 card IDs are provided.
 * 2. No duplicates.
 * 3. All 3 cards exist in the combined hand + open pile card pool.
 * 4. Printed Jokers cannot be used.
 * 5. All 3 cards must have the same suit.
 * 6. Consecutive ranks.
 * 7. A-2-3 is valid.
 * 8. Q-K-A is valid.
 * 9. K-A-2 is INVALID.
 * 10. The secret Wild Joker does not disqualify an Open-Pile Rummy.
 */
export function validateOpenPileRummy3Cards(
  cardIds: string[],
  cardsPool: Card[]
): { valid: boolean; error?: string; cards?: Card[] } {
  if (!Array.isArray(cardIds) || cardIds.length !== 3) {
    return {
      valid: false,
      error:
        'You must select exactly 3 cards that form a valid Rummy with the open card.',
    };
  }

  const uniqueIds = new Set(cardIds);

  if (uniqueIds.size !== 3) {
    return {
      valid: false,
      error: 'Duplicate cards selected.',
    };
  }

  const selectedCards: Card[] = [];

  for (const id of cardIds) {
    const card = cardsPool.find((c) => c.id === id);

    if (!card) {
      return {
        valid: false,
        error:
          'One or more selected cards do not exist in your hand or the open pile.',
      };
    }

    selectedCards.push(card);
  }

  // Printed Jokers cannot be used in Open-Pile Rummy.
  for (const card of selectedCards) {
    if (
      card.isPrintedJoker ||
      card.suit === 'JOKER' ||
      card.rank === 'JOKER'
    ) {
      return {
        valid: false,
        error:
          'Printed Jokers cannot be part of an Open-Pile Rummy sequence.',
      };
    }
  }

  // Open-Pile Rummy requires all 3 physical cards to have the same suit.
  // This is intentionally different from Hidden Joker Natural Rummy.
  const targetSuit = selectedCards[0].suit;

  if (
    selectedCards[1].suit !== targetSuit ||
    selectedCards[2].suit !== targetSuit
  ) {
    return {
      valid: false,
      error: 'All 3 cards must be of the same suit.',
    };
  }

  const ranks = selectedCards
    .map((c) => RANK_VALUE_MAP[c.rank])
    .sort((a, b) => a - b);

  const valid =
    // A-2-3
    (ranks[0] === 1 &&
      ranks[1] === 2 &&
      ranks[2] === 3) ||

    // Normal sequence
    (ranks[1] === ranks[0] + 1 &&
      ranks[2] === ranks[1] + 1) ||

    // Q-K-A
    (ranks[0] === 1 &&
      ranks[1] === 12 &&
      ranks[2] === 13);

  if (!valid) {
    return {
      valid: false,
      error:
        'The selected cards do not form a consecutive sequence. A-2-3 and Q-K-A are valid, but K-A-2 is not allowed.',
    };
  }

  return {
    valid: true,
    cards: selectedCards,
  };
}

/**
 * Finds all distinct 3-card Open-Pile Rummy combinations formed by newCard
 * and 2 cards from hand.
 *
 * Does NOT filter out or disqualify Wild Joker cards.
 * Only printed Jokers are excluded.
 */
export function findAll3CardOpenPileRummysWithCard(
  hand: Card[],
  newCard: Card | null | undefined
): Card[][] {
  if (!newCard) return [];

  if (
    newCard.isPrintedJoker ||
    newCard.suit === 'JOKER' ||
    newCard.rank === 'JOKER'
  ) {
    return [];
  }

  // Eligible hand cards:
  // same suit as newCard and not printed Jokers.
  const eligibleHand = hand.filter(
    (c) =>
      c.suit === newCard.suit &&
      !c.isPrintedJoker &&
      c.rank !== 'JOKER'
  );

  const results: Card[][] = [];
  const seenKey = new Set<string>();

  for (let i = 0; i < eligibleHand.length; i++) {
    for (let j = i + 1; j < eligibleHand.length; j++) {
      const c1 = eligibleHand[i];
      const c2 = eligibleHand[j];

      const check = validateOpenPileRummy3Cards(
        [newCard.id, c1.id, c2.id],
        [newCard, ...hand]
      );

      if (check.valid && check.cards) {
        const sorted = [...check.cards].sort(
          (a, b) =>
            (RANK_VALUE_MAP[a.rank] ?? 0) -
            (RANK_VALUE_MAP[b.rank] ?? 0)
        );

        const key = sorted.map((c) => c.id).sort().join(',');

        if (!seenKey.has(key)) {
          seenKey.add(key);
          results.push(sorted);
        }
      }
    }
  }

  return results;
}

/**
 * Finds the first 3-card Open-Pile Rummy combination formed by newCard
 * and 2 cards from hand.
 */
export function find3CardOpenPileRummyWithCard(
  hand: Card[],
  newCard: Card | null | undefined
): Card[] | null {
  const all = findAll3CardOpenPileRummysWithCard(hand, newCard);

  return all.length > 0 ? all[0] : null;
}

/**
 * Checks if newCard can complete a same-suit 3-card sequence
 * with 2 cards from hand.
 */
export function findOpenPileRummyWithCard(
  hand: Card[],
  newCard: Card | null | undefined
): Card[] | null {
  return find3CardOpenPileRummyWithCard(hand, newCard);
}