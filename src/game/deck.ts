import { Card, Suit, Rank } from './types';
import { STANDARD_SUITS, STANDARD_RANKS } from './rules';

/**
 * Returns number of standard decks needed for player count:
 * 2 or 3 players -> 1 deck
 * 4, 5, or 6 players -> 2 decks
 */
export function getDeckCountForPlayerCount(playerCount: number): number {
  if (playerCount <= 2) return 1;
  if (playerCount <= 6) return 2;
  if (playerCount <= 9) return 3;

  throw new Error('A maximum of 9 players is supported.');
}

/**
 * Creates full deck according to player count:
 * Each deck has 52 standard cards + 1 printed Jokers.
 * Each card receives a guaranteed globally unique ID.
 */
export function createDeck(playerCount: number, roundNumber: number = 1): Card[] {
   const dealInstanceId =
    `${Date.now()}-${Math.random()
      .toString(36)
      .substring(2, 10)}`;
  const deckCount = getDeckCountForPlayerCount(playerCount);
  const cards: Card[] = [];

  for (let d = 0; d < deckCount; d++) {
    // 52 standard cards
    for (const suit of STANDARD_SUITS) {
      for (const rank of STANDARD_RANKS) {
        cards.push({
          id: `r${roundNumber}-deal${dealInstanceId}-d${d}-${suit}-${rank}`,
          suit,
          rank,
          deckIndex: d,
          isPrintedJoker: false,
        });
      }
    }

    // 1 printed Joker per deck
    cards.push({
      id: `r${roundNumber}-deal${dealInstanceId}-d${d}-PJ-1`,
      suit: 'JOKER',
      rank: 'JOKER',
      deckIndex: d,
      isPrintedJoker: true,
    });
  }

  return cards;
}

/**
 * Robust Fisher-Yates shuffle using cryptographically random values
 * when available (Node or browser crypto), fallback to Math.random.
 */
export function shuffleDeck(cards: Card[]): Card[] {
  const shuffled = [...cards];
  for (let i = shuffled.length - 1; i > 0; i--) {
    let randIndex: number;
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      const arr = new Uint32Array(1);
      crypto.getRandomValues(arr);
      randIndex = Math.floor((arr[0] / (0xffffffff + 1)) * (i + 1));
    } else {
      randIndex = Math.floor(Math.random() * (i + 1));
    }
    const temp = shuffled[i];
    shuffled[i] = shuffled[randIndex];
    shuffled[randIndex] = temp;
  }
  return shuffled;
}

/**
 * Deals 13 cards to each player from the shuffled deck.
 * Returns dealt hands, wild joker card, remaining draw pile, and the initial discard card.
 */
export function dealCards(
  playerIds: string[],
  playerCount: number,
  roundNumber: number = 1
): {
  hands: Record<string, Card[]>;
  wildJokerCard: Card;
  drawPile: Card[];
  discardPile: Card[];
} {
  const fullDeck = createDeck(playerCount, roundNumber);
  const shuffled = shuffleDeck(fullDeck);

  const hands: Record<string, Card[]> = {};
  for (const id of playerIds) {
    hands[id] = [];
  }

  // Deal 13 cards round-robin to each player
  for (let round = 0; round < 13; round++) {
    for (const id of playerIds) {
      const card = shuffled.pop();
      if (!card) throw new Error('Deck unexpectedly exhausted during deal');
      hands[id].push(card);
    }
  }

  // Pick Wild Joker from the top of the remaining deck
  const wildJokerCard = shuffled.pop();
  if (!wildJokerCard) throw new Error('No card available for wild joker');

  // Pick 1 card to start the open discard pile
  const initialDiscard = shuffled.pop();
  if (!initialDiscard) throw new Error('No card available for initial discard');

  return {
    hands,
    wildJokerCard,
    drawPile: shuffled,
    discardPile: [initialDiscard],
  };
}
