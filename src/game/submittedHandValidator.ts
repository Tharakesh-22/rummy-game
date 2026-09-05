import { Card, CombinationGroup, CombinationType } from './types';
import { isValidSameSuitSequence, isDuplicateSet, isNaturalRummy, isRummy } from './combinationValidator';
import { getCardPointValue } from './rules';

export interface SubmittedGroupInput {
  type?: CombinationType;
  cardIds: string[];
}

export interface SubmittedHandValidationResult {
  isValidSubmission: boolean;
  failureReason?: string;
  combinations: CombinationGroup[];
  ungroupedCards: Card[];
  hasRummy: boolean;
  hasSeconds: boolean;
  calculatedPoints: number;
}

/**
 * Normalizes input groups into uniform SubmittedGroupInput format.
 */
function normalizeSubmittedGroups(
  groups: (string[] | Card[] | SubmittedGroupInput)[]
): SubmittedGroupInput[] {
  return groups.map((grp) => {
    if (!grp) return { cardIds: [] };

    if (Array.isArray(grp)) {
      if (grp.length === 0) return { cardIds: [] };
      if (typeof grp[0] === 'string') {
        return { cardIds: grp as string[] };
      }
      return { cardIds: (grp as Card[]).map((c) => c.id) };
    }

    if (typeof grp === 'object' && 'cardIds' in grp) {
      return grp as SubmittedGroupInput;
    }

    return { cardIds: [] };
  });
}

/**
 * Validates a player's authoritative submitted grouping for round scoring.
 *
 * Guarantees:
 * - The server evaluates the player's EXACT submitted groups (no re-optimization).
 * - A Wild Joker can complete a continuous same-suit sequence (classified as RUMMY).
 * - If both RUMMY and SECONDS are valid, score is sum of ungrouped cards (max 80).
 * - If either RUMMY or SECONDS is missing, score is exactly 80 points.
 * - Cards in invalid groups become ungrouped cards.
 * - Validated against player's actual hand cards to prevent card injection.
 */
export function validateSubmittedHand(
  playerCards: Card[],
  submittedGroups: (string[] | Card[] | SubmittedGroupInput)[],
  wildJokerCard?: Card | null,
  ungroupedCardIds?: string[]
): SubmittedHandValidationResult {
  const cardMap = new Map<string, Card>();
  for (const c of playerCards) {
    cardMap.set(c.id, c);
  }

  const normalizedGroups = normalizeSubmittedGroups(submittedGroups);
  const seenCardIds = new Set<string>();
  const explicitUngroupedIds = new Set<string>(ungroupedCardIds || []);

  // 1. Verify card ownership and uniqueness
  for (const grp of normalizedGroups) {
    for (const id of grp.cardIds) {
      if (seenCardIds.has(id)) {
        return {
          isValidSubmission: false,
          failureReason: `Duplicate card ${id} found in multiple groups`,
          combinations: [],
          ungroupedCards: [...playerCards],
          hasRummy: false,
          hasSeconds: false,
          calculatedPoints: 80,
        };
      }
      if (!cardMap.has(id)) {
        return {
          isValidSubmission: false,
          failureReason: `Card ${id} does not belong to player hand`,
          combinations: [],
          ungroupedCards: [...playerCards],
          hasRummy: false,
          hasSeconds: false,
          calculatedPoints: 80,
        };
      }
      seenCardIds.add(id);
    }
  }

  for (const id of explicitUngroupedIds) {
    if (seenCardIds.has(id)) {
      return {
        isValidSubmission: false,
        failureReason: `Card ${id} declared both grouped and ungrouped`,
        combinations: [],
        ungroupedCards: [...playerCards],
        hasRummy: false,
        hasSeconds: false,
        calculatedPoints: 80,
      };
    }
    if (!cardMap.has(id)) {
      return {
        isValidSubmission: false,
        failureReason: `Ungrouped card ${id} does not belong to player hand`,
        combinations: [],
        ungroupedCards: [...playerCards],
        hasRummy: false,
        hasSeconds: false,
        calculatedPoints: 80,
      };
    }
    seenCardIds.add(id);
  }

  // Any cards from player's hand that were not explicitly grouped or ungrouped are treated as ungrouped
  const ungroupedCards: Card[] = [];
  for (const c of playerCards) {
    if (!seenCardIds.has(c.id) || explicitUngroupedIds.has(c.id)) {
      ungroupedCards.push(c);
    }
  }

  // 2. Evaluate each submitted group strictly as submitted
  const combinations: CombinationGroup[] = [];

  for (const grp of normalizedGroups) {
    const grpCards = grp.cardIds.map((id) => cardMap.get(id)!).filter(Boolean);
    if (grpCards.length === 0) continue;

    if (grpCards.length < 3) {
      // Groups with less than 3 cards cannot form combinations
      ungroupedCards.push(...grpCards);
      continue;
    }

    const isSeq = isValidSameSuitSequence(grpCards, wildJokerCard);
    const isSet = isDuplicateSet(grpCards, wildJokerCard);

    if (!isSeq && !isSet) {
      // Invalid group: all cards are ungrouped
      ungroupedCards.push(...grpCards);
      continue;
    }

    if (isSet) {
      combinations.push({
        type: 'DUPLICATE SETS',
        cards: grpCards,
        description: `DUPLICATE SETS (${grpCards.length} cards)`,
      });
      continue;
    }

    if (isSeq) {
      // Sequence: under final hand scoring rules, a continuous same-suit sequence (including
      // pure sequences and continuous same-suit Joker-Rummy sequences) qualifies as RUMMY or SECONDS;
      // sequences containing printed Jokers or cross-suit wild Jokers are SECONDS.
      const isRummySeq = isRummy(grpCards, wildJokerCard);
      if (isRummySeq) {
        const alreadyHasRummy = combinations.some((c) => c.type === 'RUMMY');
        const finalType: CombinationType = alreadyHasRummy ? 'SECONDS' : 'RUMMY';
        combinations.push({
          type: finalType,
          cards: grpCards,
          description: `${finalType} (${grpCards.length} cards)`,
        });
      } else {
        // Contains wild or printed joker -> valid sequence classified as SECONDS
        combinations.push({
          type: 'SECONDS',
          cards: grpCards,
          description: `SECONDS (${grpCards.length} cards)`,
        });
      }
    }
  }

  // 3. Determine RUMMY and SECONDS status
  const hasRummy = combinations.some((c) => c.type === 'RUMMY');
  const rummyCount = combinations.filter((c) => c.type === 'RUMMY').length;
  const hasSeconds =
    combinations.some((c) => c.type === 'SECONDS') || rummyCount >= 2;

  // 4. Calculate round points according to Section 13:
  // - If either requirement is missing: ROUND SCORE = exactly 80 points
  // - If both requirements are present: sum of points of cards that are NOT part of a valid combination (max 80)
  let calculatedPoints = 80;
  if (hasRummy && hasSeconds) {
    const rawScore = ungroupedCards.reduce(
      (sum, c) => sum + getCardPointValue(c, wildJokerCard),
      0
    );
    calculatedPoints = Math.min(80, rawScore);
  }

  return {
    isValidSubmission: true,
    combinations,
    ungroupedCards,
    hasRummy,
    hasSeconds,
    calculatedPoints,
  };
}
