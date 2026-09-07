import { Card, CombinationGroup, HandEvaluationResult } from './types';
import {
  classifyCombination,
  isRummy,
  isSeconds,
  isDuplicateSet,
} from './combinationValidator';
import { getCardPointValue } from './rules';

interface CandidateCombination {
  mask: number;
  type: 'RUMMY' | 'SECONDS' | 'DUPLICATE SETS';
  cards: Card[];
  size: number;
}

/**
 * Finds all valid combinations (subsets of cards) among the given cards.
 */
function findAllCandidateCombinations(
  cards: Card[],
  wildJokerCard?: Card | null
): CandidateCombination[] {
  const n = cards.length;
  const candidates: CandidateCombination[] = [];

  // Combinations must be size >= 3. Max size can be 6 or 7.
  // We can iterate sizes 3, 4, 5, 6
  for (let size = 3; size <= Math.min(n, 6); size++) {
    generateCombinationsOfSize(n, size, (indices) => {
      let mask = 0;
      const subset: Card[] = [];
      for (const idx of indices) {
        mask |= 1 << idx;
        subset.push(cards[idx]);
      }

      const type = classifyCombination(subset, wildJokerCard);
      if (type) {
        candidates.push({
          mask,
          type,
          cards: subset,
          size,
        });
      }
    });
  }

  return candidates;
}

/**
 * Helper to generate all combinations of size k from n elements.
 */
function generateCombinationsOfSize(
  n: number,
  k: number,
  callback: (indices: number[]) => void
) {
  const indices: number[] = [];

  function backtrack(start: number, depth: number) {
    if (depth === k) {
      callback([...indices]);
      return;
    }
    for (let i = start; i < n; i++) {
      indices.push(i);
      backtrack(i + 1, depth + 1);
      indices.pop();
    }
  }

  backtrack(0, 0);
}

/**
 * Evaluates whether a 13-card hand is a valid winning declaration.
 *
 * Requirements for valid declaration:
 * 1. Exactly 13 cards.
 * 2. All 13 cards partitioned into disjoint valid combinations (RUMMY, SECONDS, DUPLICATE SETS).
 * 3. Must contain at least one valid RUMMY.
 * 4. Must contain at least one valid SECONDS (or at least two sequences where at least one is RUMMY).
 */
export function evaluate13CardHand(
  cards: Card[],
  wildJokerCard?: Card | null
): HandEvaluationResult {
  if (cards.length !== 13) {
    return {
      isValid13: false,
      combinations: [],
      hasRummy: false,
      hasSeconds: false,
      ungroupedCards: cards,
      calculatedPoints: calculateCardsTotalPoints(cards, wildJokerCard),
      failureReason: `Hand must contain exactly 13 cards to declare (has ${cards.length})`,
    };
  }

  const candidates = findAllCandidateCombinations(cards, wildJokerCard);
  const targetMask = (1 << 13) - 1; // All 13 cards covered

  let winningPartition: CandidateCombination[] | null = null;

  // Search for a valid disjoint partition that covers all 13 cards (mask === targetMask)
  function search(startIndex: number, currentMask: number, chosen: CandidateCombination[]): boolean {
    if (currentMask === targetMask) {
const hasRummy = chosen.some((c) => c.type === 'RUMMY');
const rummyCount = chosen.filter(
  (c) => c.type === 'RUMMY'
).length;

const hasActualSeconds = chosen.some(
  (c) => c.type === 'SECONDS'
);

// Requirement:
// - at least one RUMMY
// - and either one SECONDS OR a second RUMMY
const hasRequiredSecondSequence =
  hasActualSeconds || rummyCount >= 2;

if (hasRummy && hasRequiredSecondSequence) {
        winningPartition = [...chosen];
        return true;
      }
      return false;
    }

    for (let i = startIndex; i < candidates.length; i++) {
      const cand = candidates[i];
      if ((currentMask & cand.mask) === 0) {
        // Disjoint
        chosen.push(cand);
        if (search(i + 1, currentMask | cand.mask, chosen)) {
          return true;
        }
        chosen.pop();
      }
    }
    return false;
  }

  search(0, 0, []);

  if (winningPartition) {
    const partition = winningPartition as CandidateCombination[];
    const hasRummy = partition.some(
  (c) => c.type === 'RUMMY'
);

const rummyCount = partition.filter(
  (c) => c.type === 'RUMMY'
).length;

const hasSeconds =
  partition.some((c) => c.type === 'SECONDS') ||
  rummyCount >= 2;

    return {
      isValid13: true,
      combinations: partition.map((c) => ({
        type: c.type,
        cards: c.cards,
        description: `${c.type} (${c.cards.length} cards)`,
      })),
      hasRummy,
      hasSeconds,
      ungroupedCards: [],
      calculatedPoints: 0,
    };
  }

  // If not valid 13-card winning hand, evaluate according to scoring rules
  return evaluateLosingHand(cards, wildJokerCard);
}

/**
 * Evaluates a player's hand for round scoring according to section 8:
 *
 * 1. Check if the hand can contain BOTH:
 *    - At least one valid RUMMY
 *    - At least one valid SECONDS
 * 2. CASE 1: If missing either/both RUMMY or SECONDS:
 *    Penalty = 80 points.
 * 3. CASE 2: Has both RUMMY and SECONDS:
 *    Find the partition of disjoint valid combinations that MINIMIZES
 *    the point value of remaining ungrouped cards.
 */
export function evaluateLosingHand(
  cards: Card[],
  wildJokerCard?: Card | null
): HandEvaluationResult {
  const n = cards.length;
  const candidates = findAllCandidateCombinations(cards, wildJokerCard);

  // Check whether any disjoint selection of combinations can have both RUMMY and SECONDS
  let bestPartition: CandidateCombination[] = [];
  let minUngroupedPoints = Infinity;
  let hasValidRummyAndSeconds = false;

  function searchBest(
    startIndex: number,
    currentMask: number,
    chosen: CandidateCombination[]
  ) {
    const hasRummy = chosen.some(
  (c) => c.type === 'RUMMY'
);

const rummyCount = chosen.filter(
  (c) => c.type === 'RUMMY'
).length;

const hasSeconds =
  chosen.some((c) => c.type === 'SECONDS') ||
  rummyCount >= 2;

if (hasRummy && hasSeconds) {
      hasValidRummyAndSeconds = true;
      // Calculate points of cards NOT covered in currentMask
      let ungroupedPoints = 0;
      for (let i = 0; i < n; i++) {
        if ((currentMask & (1 << i)) === 0) {
          ungroupedPoints += getCardPointValue(cards[i], wildJokerCard);
        }
      }

      if (ungroupedPoints < minUngroupedPoints) {
        minUngroupedPoints = ungroupedPoints;
        bestPartition = [...chosen];
      }
    }

    for (let i = startIndex; i < candidates.length; i++) {
      const cand = candidates[i];
      if ((currentMask & cand.mask) === 0) {
        chosen.push(cand);
        searchBest(i + 1, currentMask | cand.mask, chosen);
        chosen.pop();
      }
    }
  }

  searchBest(0, 0, []);

  // Check individual presence of RUMMY and SECONDS across candidate sets
  const hasRummyIndividual = candidates.some(
  (c) => c.type === 'RUMMY'
);

let hasTwoDisjointRummys = false;

const rummyCandidates = candidates.filter(
  (c) => c.type === 'RUMMY'
);

for (
  let i = 0;
  i < rummyCandidates.length && !hasTwoDisjointRummys;
  i++
) {
  for (let j = i + 1; j < rummyCandidates.length; j++) {
    if (
      (rummyCandidates[i].mask &
        rummyCandidates[j].mask) === 0
    ) {
      hasTwoDisjointRummys = true;
      break;
    }
  }
}

const hasSecondsIndividual =
  candidates.some((c) => c.type === 'SECONDS') ||
  hasTwoDisjointRummys;

  if (!hasValidRummyAndSeconds) {
    // CASE 1: Missing RUMMY or SECONDS => 80 points penalty
    let reason = 'Missing both RUMMY and SECONDS';
    if (!hasRummyIndividual && hasSecondsIndividual) reason = 'Missing valid RUMMY';
    else if (hasRummyIndividual && !hasSecondsIndividual) reason = 'Missing valid SECONDS';
    else if (hasRummyIndividual && hasSecondsIndividual) {
      reason = 'RUMMY and SECONDS overlap or cannot be held simultaneously';
    }

    return {
      isValid13: false,
      combinations: [],
      hasRummy: hasRummyIndividual,
      hasSeconds: hasSecondsIndividual,
      ungroupedCards: cards,
      calculatedPoints: 80, // Section 8: Missing either/both -> 80 points
      failureReason: reason,
    };
  }

  // CASE 2: Has both RUMMY and SECONDS
  let usedMask = 0;
  for (const group of bestPartition) {
    usedMask |= group.mask;
  }

  const ungroupedCards: Card[] = [];
  for (let i = 0; i < n; i++) {
    if ((usedMask & (1 << i)) === 0) {
      ungroupedCards.push(cards[i]);
    }
  }

  // Points is sum of ungrouped cards, capped at 80
  const finalPoints = Math.min(80, minUngroupedPoints);

  return {
    isValid13: false,
    combinations: bestPartition.map((c) => ({
      type: c.type,
      cards: c.cards,
      description: `${c.type} (${c.cards.length} cards)`,
    })),
    hasRummy: true,
    hasSeconds: true,
    ungroupedCards,
    calculatedPoints: finalPoints,
  };
}

function calculateCardsTotalPoints(cards: Card[], wildJokerCard?: Card | null): number {
  return cards.reduce(
    (sum, card) => sum + getCardPointValue(card, wildJokerCard),
    0
  );
}
