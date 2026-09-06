import { Card, CombinationGroup, CombinationType } from './types';
import {
  isValidSameSuitSequence,
  isDuplicateSet,
  isRummy,
} from './combinationValidator';
import { getCardPointValue, isCardWildJoker } from './rules';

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

      return {
        cardIds: (grp as Card[]).map((c) => c.id),
      };
    }

    if (typeof grp === 'object' && 'cardIds' in grp) {
      return grp as SubmittedGroupInput;
    }

    return { cardIds: [] };
  });
}

/**
 * Special 3-card Seconds:
 *
 * One natural card + two Wild Jokers is a valid Seconds group.
 *
 * Example:
 * K♥ + Wild Joker + Wild Joker
 *
 * The two Wild Jokers can represent the other two cards of the set.
 */
function isSpecialSecondsGroup(
  cards: Card[],
  wildJokerCard?: Card | null
): boolean {
  if (cards.length !== 3) return false;

  const wildCards = cards.filter((card) =>
    isCardWildJoker(card, wildJokerCard)
  );

  const naturalCards = cards.filter(
    (card) => !isCardWildJoker(card, wildJokerCard)
  );

  return wildCards.length === 2 && naturalCards.length === 1;
}

/**
 * Validates a player's authoritative submitted grouping for round scoring.
 *
 * The server evaluates the player's EXACT submitted groups.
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

  // Any cards not explicitly grouped are treated as ungrouped
  const ungroupedCards: Card[] = [];

  for (const c of playerCards) {
    if (!seenCardIds.has(c.id) || explicitUngroupedIds.has(c.id)) {
      ungroupedCards.push(c);
    }
  }

  // 2. Evaluate each submitted group
  const combinations: CombinationGroup[] = [];

  for (const grp of normalizedGroups) {
    const grpCards = grp.cardIds
      .map((id) => cardMap.get(id)!)
      .filter(Boolean);

    if (grpCards.length === 0) continue;

    if (grpCards.length < 3) {
      ungroupedCards.push(...grpCards);
      continue;
    }

    /*
     * IMPORTANT:
     *
     * Check this BEFORE Duplicate Sets.
     *
     * Example:
     * K♥ + Wild Joker + Wild Joker
     *
     * must be SECONDS, not DUPLICATE SETS.
     */
    const isSpecialSeconds = isSpecialSecondsGroup(
      grpCards,
      wildJokerCard
    );

    if (isSpecialSeconds) {
      combinations.push({
        type: 'SECONDS',
        cards: grpCards,
        description: `SECONDS (${grpCards.length} cards)`,
      });

      continue;
    }

    const isSeq = isValidSameSuitSequence(
      grpCards,
      wildJokerCard
    );

    const isSet = isDuplicateSet(
      grpCards,
      wildJokerCard
    );

    if (!isSeq && !isSet) {
      ungroupedCards.push(...grpCards);
      continue;
    }

    // Sequence
    if (isSeq) {
      const isRummySeq = isRummy(
        grpCards,
        wildJokerCard
      );

      if (isRummySeq) {
        const alreadyHasRummy = combinations.some(
          (c) => c.type === 'RUMMY'
        );

        const finalType: CombinationType =
          alreadyHasRummy ? 'SECONDS' : 'RUMMY';

        combinations.push({
          type: finalType,
          cards: grpCards,
          description: `${finalType} (${grpCards.length} cards)`,
        });
      } else {
        combinations.push({
          type: 'SECONDS',
          cards: grpCards,
          description: `SECONDS (${grpCards.length} cards)`,
        });
      }

      continue;
    }

    // Duplicate set
    if (isSet) {
      combinations.push({
        type: 'DUPLICATE SETS',
        cards: grpCards,
        description: `DUPLICATE SETS (${grpCards.length} cards)`,
      });

      continue;
    }
  }

  // 3. Determine RUMMY and SECONDS status
  const hasRummy = combinations.some(
    (c) => c.type === 'RUMMY'
  );

  const rummyCount = combinations.filter(
    (c) => c.type === 'RUMMY'
  ).length;

  const hasSeconds =
    combinations.some((c) => c.type === 'SECONDS') ||
    rummyCount >= 2;

  // 4. Calculate round points
  //
  // If either RUMMY or SECONDS is missing:
  // exactly 80 points.
  //
  // If both are present:
  // score only ungrouped cards, maximum 80.
  let calculatedPoints = 80;

  if (hasRummy && hasSeconds) {
    const rawScore = ungroupedCards.reduce(
      (sum, c) =>
        sum + getCardPointValue(c, wildJokerCard),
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