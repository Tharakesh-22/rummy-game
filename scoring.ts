import { Card, Player, PlayerScoreSummary, RoundResult } from './types';
import { evaluate13CardHand } from './handEvaluator';
import { validateSubmittedHand, SubmittedGroupInput } from './submittedHandValidator';

export interface PlayerSubmissionData {
  groups: (string[] | Card[] | SubmittedGroupInput)[];
  ungroupedCardIds?: string[];
  couldNotGroup?: boolean;
}

/**
 * Calculates scores for all players at the end of a round.
 * The winner receives 0 points.
 * All other active players are scored using their authoritative submitted grouping:
 * - Missing RUMMY or SECONDS => 80 points
 * - Has both RUMMY and SECONDS => sum of remaining ungrouped card points (max 80)
 * Server evaluates the exact submitted grouping and does not re-optimize or re-group.
 */
export function calculateRoundScoring(
  players: Player[],
  winnerId: string,
  wildJokerCard: Card,
  roundNumber: number,
  maxPointLimit: number,
  closingCard?: Card,
  submittedHands?: Record<string, PlayerSubmissionData>
): RoundResult {
  const winner = players.find((p) => p.id === winnerId);
  const playerScores: PlayerScoreSummary[] = [];
  const newlyEliminatedIds: string[] = [];

  for (const player of players) {
    // If player was already eliminated in prior rounds, they don't play or change score
    if (player.status === 'ELIMINATED') {
      playerScores.push({
        playerId: player.id,
        playerName: player.name,
        hasRummy: false,
        hasSeconds: false,
        roundPoints: 0,
        totalPoints: player.totalPoints,
        status: 'ELIMINATED',
        hand: [],
        combinations: [],
        ungroupedCards: [],
        isWinner: false,
      });
      continue;
    }

    const submission = submittedHands ? submittedHands[player.id] : undefined;

    if (player.hasDroppedThisRound) {
  const roundPoints = (player.turnsTakenThisRound || 0) === 0 ? 20 : 40;
  const newTotal = player.totalPoints + roundPoints;
  const isEliminated = newTotal > maxPointLimit;

  if (isEliminated) {
    newlyEliminatedIds.push(player.id);
  }

  playerScores.push({
    playerId: player.id,
    playerName: player.name,
    hasRummy: false,
    hasSeconds: false,
    roundPoints,
    totalPoints: newTotal,
    status: isEliminated ? 'ELIMINATED' : 'ACTIVE',
    hand: player.cards,
    combinations: [],
    ungroupedCards: player.cards,
    isWinner: false,
    statusReason:
      roundPoints === 20
        ? 'First-turn drop (20 pts)'
        : 'Drop (40 pts)',
  });

  continue;
}

    if (player.id === winnerId) {
      // Winner receives 0 points and preserves declared grouping
      let combinations = [];
      let ungroupedCards: Card[] = [];
      let hasSeconds = false;

      

      if (submission && submission.groups.length > 0) {
        const valRes = validateSubmittedHand(
          player.cards,
          submission.groups,
          wildJokerCard,
          submission.ungroupedCardIds
        );
        combinations = valRes.combinations;
        ungroupedCards = valRes.ungroupedCards;
        hasSeconds = valRes.hasSeconds;
      } else if (player.groups && player.groups.length > 0) {
        const valRes = validateSubmittedHand(player.cards, player.groups, wildJokerCard);
        combinations = valRes.combinations;
        ungroupedCards = valRes.ungroupedCards;
        hasSeconds = valRes.hasSeconds;
      } else {
        const evalResult = evaluate13CardHand(player.cards, wildJokerCard);
        combinations = evalResult.combinations;
        ungroupedCards = evalResult.ungroupedCards;
        hasSeconds = evalResult.hasSeconds;
      }

      playerScores.push({
        playerId: player.id,
        playerName: player.name,
        hasRummy: true,
        hasSeconds: true,
        roundPoints: 0,
        totalPoints: player.totalPoints,
        status: 'ACTIVE',
        hand: player.cards,
        combinations,
        ungroupedCards,
        isWinner: true,
        closingCard,
        statusReason: 'Winner (0 pts)',
      });
    } else {
      // Losing player evaluation: strictly score the player's submitted grouping without re-optimizing
      let evalResult;
      if (submission?.couldNotGroup) {
        evalResult = {
          isValidSubmission: true,
          hasRummy: false,
          hasSeconds: false,
          combinations: [],
          ungroupedCards: [...player.cards],
          calculatedPoints: 80,
          failureReason: 'Could not group — 80 points',
        };
      } else if (submission) {
        evalResult = validateSubmittedHand(
          player.cards,
          submission.groups,
          wildJokerCard,
          submission.ungroupedCardIds
        );
      } else if (player.groups && player.groups.length > 0) {
        evalResult = validateSubmittedHand(player.cards, player.groups, wildJokerCard);
      } else {
        // Fallback: no custom grouping submitted, all cards ungrouped -> 80 points penalty
        evalResult = validateSubmittedHand(player.cards, [], wildJokerCard);
      }

// Special scoring rule:
// A non-winning player who has all 13 cards perfectly grouped into
// valid Rummy/Seconds combinations receives exactly 2 points.
// This applies only when both requirements are satisfied and
// there are zero ungrouped cards.
const roundPoints =
  evalResult.hasRummy &&
  evalResult.hasSeconds &&
  evalResult.ungroupedCards.length === 0
    ? 2
    : evalResult.calculatedPoints;

const newTotal = player.totalPoints + roundPoints;
      const isEliminated = newTotal > maxPointLimit;

      if (isEliminated) {
        newlyEliminatedIds.push(player.id);
      }

const statusReason = submission?.couldNotGroup
  ? 'Could not group — 80 points'
  : (!evalResult.hasRummy || !evalResult.hasSeconds)
  ? 'Invalid grouping — 80 points'
  : evalResult.ungroupedCards.length === 0
  ? 'All 13 cards validly grouped (2 pts)'
  : `Valid grouping (${roundPoints} pts)`;

      playerScores.push({
        playerId: player.id,
        playerName: player.name,
        hasRummy: evalResult.hasRummy,
        hasSeconds: evalResult.hasSeconds,
        roundPoints,
        totalPoints: newTotal,
        status: isEliminated ? 'ELIMINATED' : 'ACTIVE',
        hand: player.cards,
        combinations: evalResult.combinations,
        ungroupedCards: evalResult.ungroupedCards,
        isWinner: false,
        couldNotGroup: submission?.couldNotGroup,
        statusReason,
      });
    }
  }

// Check remaining active players.
// Dropped players are not eligible to become the final winner.
const activePlayers = playerScores.filter(
  (p) => p.status === 'ACTIVE'
);

let finalWinnerId: string | null = null;

if (activePlayers.length === 1) {
  finalWinnerId = activePlayers[0].playerId;
}

  return {
    roundNumber,
    winnerId,
    winnerName: winner ? winner.name : 'Unknown',
    isInvalidDeclaration: false,
    closingCard: closingCard || null,
    revealedWildJoker: wildJokerCard,
    playerScores,
    eliminatedPlayerIds: newlyEliminatedIds,
    finalWinnerId,
  };
}

/**
 * Calculates scores when an INVALID DECLARATION occurs.
 * Strict rules:
 * - The round immediately ends.
 * - Declaring player immediately receives 80 POINTS penalty.
 * - All other players receive 0 POINTS for this round (cumulative scores unchanged).
 * - Other players' hands are NOT evaluated or scored.
 * - If declaring player's cumulative score > maxPointLimit => ELIMINATED.
 * - If only 1 active player remains => declared FINAL WINNER.
 */
export function calculateInvalidDeclarationScoring(
  players: Player[],
  invalidDeclarerId: string,
  failureReason: string,
  wildJokerCard: Card,
  roundNumber: number,
  maxPointLimit: number,
  closingCard?: Card
): RoundResult {
  const declarer = players.find((p) => p.id === invalidDeclarerId);
  const playerScores: PlayerScoreSummary[] = [];
  const newlyEliminatedIds: string[] = [];

  for (const player of players) {
    if (player.status === 'ELIMINATED') {
      playerScores.push({
        playerId: player.id,
        playerName: player.name,
        hasRummy: false,
        hasSeconds: false,
        roundPoints: 0,
        totalPoints: player.totalPoints,
        status: 'ELIMINATED',
        hand: [],
        combinations: [],
        ungroupedCards: [],
        isWinner: false,
      });
      continue;
    }

    if (player.id === invalidDeclarerId) {
      // Declaring player receives 80 points penalty
      const newTotal = player.totalPoints + 80;
      const isEliminated = newTotal > maxPointLimit;

      if (isEliminated) {
        newlyEliminatedIds.push(player.id);
      }

      // Evaluate their hand using their groups solely to display Rummy / Seconds status and reason
      const evalResult = validateSubmittedHand(player.cards, player.groups || [], wildJokerCard);

      playerScores.push({
        playerId: player.id,
        playerName: player.name,
        hasRummy: evalResult.hasRummy,
        hasSeconds: evalResult.hasSeconds,
        roundPoints: 80,
        totalPoints: newTotal,
        status: isEliminated ? 'ELIMINATED' : 'ACTIVE',
        hand: player.cards,
        combinations: evalResult.combinations,
        ungroupedCards: evalResult.ungroupedCards,
        isWinner: false,
        closingCard,
      });
    } else {
      // All other players: 0 points for this round, cumulative scores unchanged!
      playerScores.push({
        playerId: player.id,
        playerName: player.name,
        hasRummy: false,
        hasSeconds: false,
        roundPoints: 0,
        totalPoints: player.totalPoints, // UNCHANGED
        status: 'ACTIVE',
        hand: player.cards,
        combinations: [],
        ungroupedCards: player.cards,
        isWinner: false,
      });
    }
  }

  // Check remaining active players
  const activePlayers = playerScores.filter((p) => p.status === 'ACTIVE');
  let finalWinnerId: string | null = null;
  if (activePlayers.length === 1) {
    finalWinnerId = activePlayers[0].playerId;
  }

  return {
    roundNumber,
    winnerId: null,
    winnerName: '',
    isInvalidDeclaration: true,
    invalidDeclarerId,
    invalidDeclarerName: declarer ? declarer.name : 'Unknown',
    invalidReason: failureReason,
    closingCard: closingCard || null,
    revealedWildJoker: wildJokerCard,
    playerScores,
    eliminatedPlayerIds: newlyEliminatedIds,
    finalWinnerId,
  };
}
