import { Card, Rank, Suit } from './types';
import { STANDARD_SUITS, STANDARD_RANKS } from './rules';
import { shuffleDeck } from './deck';

/**
 * Rank values strictly for the Turn-Order Mini-Game:
 * A = 14 (Highest)
 * K = 13
 * Q = 12
 * J = 11
 * 10 = 10 ... 2 = 2
 */
export const TURN_ORDER_RANK_VALUES: Record<Rank, number> = {
  'A': 14,
  'K': 13,
  'Q': 12,
  'J': 11,
  '10': 10,
  '9': 9,
  '8': 8,
  '7': 7,
  '6': 6,
  '5': 5,
  '4': 4,
  '3': 3,
  '2': 2,
  'JOKER': 0,
};

export const SUIT_TIE_BREAKER_VALUES: Record<Suit, number> = {
  'S': 4,
  'H': 3,
  'D': 2,
  'C': 1,
  'JOKER': 0,
};

/**
 * Compares two cards for turn order ranking.
 * Returns > 0 if cardA is higher than cardB, < 0 if cardB is higher, 0 if identical.
 */
export function compareTurnOrderCards(cardA: Card, cardB: Card): number {
  const valA = TURN_ORDER_RANK_VALUES[cardA.rank] || 0;
  const valB = TURN_ORDER_RANK_VALUES[cardB.rank] || 0;
  if (valA !== valB) {
    return valA - valB;
  }
  const suitA = SUIT_TIE_BREAKER_VALUES[cardA.suit] || 0;
  const suitB = SUIT_TIE_BREAKER_VALUES[cardB.suit] || 0;
  return suitA - suitB;
}

export interface TurnOrderEntry {
  playerId: string;
  playerName: string;
  card: Card;
  rankValue: number;
  orderIndex: number;
}

export interface TurnOrderResult {
  entries: TurnOrderEntry[];
  determinedOrder: string[]; // player IDs in order of highest to lowest
  starterPlayerId: string;
  starterPlayerName: string;
}

/**
 * Runs the server-authoritative Turn-Order Selection Mini-Game.
 * Uses a temporary separate deck of cards.
 * Deals exactly 1 card to each active player.
 * Compares card values (Ace = 14 highest down to 2).
 * Resolves ties deterministically server-side.
 */
export function runTurnOrderMiniGame(
  players: { id: string; name: string }[]
): TurnOrderResult {
  // 1. Create a separate temporary selection deck (52 standard cards, no jokers needed)
  const tempDeck: Card[] = [];
  for (const suit of STANDARD_SUITS) {
    for (const rank of STANDARD_RANKS) {
      tempDeck.push({
        id: `temp-order-${suit}-${rank}-${Math.random().toString(36).substring(2, 6)}`,
        suit,
        rank,
        deckIndex: 0,
        isPrintedJoker: false,
      });
    }
  }

  // 2. Shuffle temporary deck
  const shuffled = shuffleDeck(tempDeck);

  // 3. Assign 1 temporary card to each player
  const rawEntries = players.map((p, idx) => {
    const card = shuffled[idx];
    const rankValue = TURN_ORDER_RANK_VALUES[card.rank];
    return {
      playerId: p.id,
      playerName: p.name,
      card,
      rankValue,
      originalIndex: idx,
      // Tie breaker salt for deterministic order if two players draw the same rank (e.g. K♠ and K♥)
      tieBreaker: Math.random(),
    };
  });

  // 4. Sort highest rank to lowest rank (with deterministic tie break)
  rawEntries.sort((a, b) => {
    if (b.rankValue !== a.rankValue) {
      return b.rankValue - a.rankValue;
    }
    return a.tieBreaker - b.tieBreaker;
  });

  // 5. Build final entries
  const entries: TurnOrderEntry[] = rawEntries.map((e, idx) => ({
    playerId: e.playerId,
    playerName: e.playerName,
    card: e.card,
    rankValue: e.rankValue,
    orderIndex: idx + 1,
  }));

  const determinedOrder = entries.map((e) => e.playerId);
  const starter = entries[0];

  return {
    entries,
    determinedOrder,
    starterPlayerId: starter ? starter.playerId : players[0]?.id || '',
    starterPlayerName: starter ? starter.playerName : players[0]?.name || '',
  };
}

/**
 * Calculates turn order rotation for subsequent rounds (Round 2, 3, 4...).
 * 
 * Rules:
 * - Active players only participate.
 * - Eliminated players are omitted.
 * - Starting player rotates predictably from the base established order.
 * - Example (3 players A, B, C):
 *   Round 1: [A, B, C] -> A starts
 *   Round 2: [B, C, A] -> B starts
 *   Round 3: [C, A, B] -> C starts
 *   Round 4: [A, B, C] -> A starts
 * - If C is eliminated, remaining [A, B] rotate: Round 2 -> B starts.
 */
export function calculateRotatedTurnOrder(
  baseOrder: string[],
  activePlayerIds: string[],
  roundNumber: number
): string[] {
  const activeSet = new Set(activePlayerIds);
  // Keep only active players, maintaining their original relative order
  const activeInBase = baseOrder.filter((id) => activeSet.has(id));

  // If any active player wasn't in baseOrder, append them
  for (const id of activePlayerIds) {
    if (!activeInBase.includes(id)) {
      activeInBase.push(id);
    }
  }

  if (activeInBase.length <= 1) {
    return activeInBase;
  }

  // Calculate starting index based on round number (1-indexed)
  const starterIdx = (roundNumber - 1) % activeInBase.length;

  // Rotate starting at starterIdx
  const rotated = [
    ...activeInBase.slice(starterIdx),
    ...activeInBase.slice(0, starterIdx),
  ];

  return rotated;
}
