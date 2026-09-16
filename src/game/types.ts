export type Suit = 'S' | 'H' | 'D' | 'C' | 'JOKER';

export type Rank =
  | 'A'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | '10'
  | 'J'
  | 'Q'
  | 'K'
  | 'JOKER';

export interface Card {
  id: string; // Globally unique ID, e.g., "d0-H-7"
  suit: Suit;
  rank: Rank;
  deckIndex: number;
  isPrintedJoker: boolean;
}

export type JokerMode = 'HIDDEN' | 'OPEN';

export type CombinationType = 'RUMMY' | 'SECONDS' | 'DUPLICATE SETS';

export interface CombinationGroup {
  type: CombinationType;
  cards: Card[];
  description?: string;
}

export interface HandEvaluationResult {
  isValid13: boolean;
  combinations: CombinationGroup[];
  hasRummy: boolean;
  hasSeconds: boolean;
  ungroupedCards: Card[];
  calculatedPoints: number;
  failureReason?: string;
}

export interface PlayerScoreSummary {
  playerId: string;
  playerName: string;
  hasRummy: boolean;
  hasSeconds: boolean;
  roundPoints: number;
  totalPoints: number;
  status: 'ACTIVE' | 'ELIMINATED';
  hand: Card[];
  combinations: CombinationGroup[];
  ungroupedCards: Card[];
  isWinner: boolean;
  closingCard?: Card;
  couldNotGroup?: boolean;
  statusReason?: string;
}

export interface RoundResult {
  roundNumber: number;
  winnerId: string | null;
  winnerName: string;
  isInvalidDeclaration?: boolean;
  invalidDeclarerId?: string;
  invalidDeclarerName?: string;
  invalidReason?: string;
  closingCard?: Card | null;
  revealedWildJoker: Card | null;
  playerScores: PlayerScoreSummary[];
  eliminatedPlayerIds: string[];
  finalWinnerId: string | null;
}

export type DeclarationUIState =
  | 'NORMAL_PLAY'
  | 'PLAYER_SELECTING_CLOSE_CARD'
  | 'PLAYER_REVIEWING_DECLARATION'
  | 'SERVER_VALIDATING_DECLARATION'
  | 'VALID_DECLARATION'
  | 'INVALID_DECLARATION'
  | 'FINAL_HAND_REVIEW'
  | 'ROUND_COMPLETE'
  | 'MATCH_OVER';

export interface GameSettings {
  maxPlayers: number; // 2 to 9
  jokerMode: JokerMode;
  maxPointLimit: number; // e.g., 101, 201, 80
  turnTimeoutSeconds: number; // e.g. 45 seconds (or 0 for untimed)
}

export type PlayerStatus = 'ACTIVE' | 'ELIMINATED';

export interface Player {
  id: string; // persistent player identifier
  socketId: string;
  name: string;
  isHost: boolean;
  isBot: boolean;
  connected: boolean;

  /**
   * True only after this player disconnects while it is their turn,
   * receives the full 30-second reconnection grace period, and
   * fails to reconnect within that period.
   *
   * This is match-scoped:
   * - they remain in the room/history
   * - they no longer receive future turns
   * - they are not dealt cards in future rounds
   * - they cannot reconnect to this room again
   */
  disconnectedForGame?: boolean;

  cards: Card[]; // Only populated for the requesting player or during round end!
  cardCount: number;
  totalPoints: number;
  status: PlayerStatus;
  hasDrawn: boolean;
  turnsTakenThisRound?: number;
  hasDroppedThisRound?: boolean;
  groups?: Card[][]; // User's custom arranged groups for UI display
  spectatorGroups?: Card[][]; // Opponents' grouped cards visible only to dropped/eliminated spectators
}

export type GamePhase =
  | 'LOBBY'
  | 'TURN_ORDER'
  | 'DEALING'
  | 'PLAYING'
  | 'ROUND_END'
  | 'MATCH_OVER';

export interface HiddenJokerPlayerStatus {
  rummyRevealed: boolean;
  rummyCardIds?: string[];
  rummyCards?: Card[];
  canDrawFromOpenPile: boolean;
  wildJokerRevealedToPlayer: boolean;
  wildJokerVisibleToSelf?: boolean;
  hasDrawnThisTurn: boolean;
  openingTurnOpenPilePrivilegeUsed?: boolean;
  hasViewedHiddenJokerThisRound?: boolean;
  openPileRummyUsedThisRound?: boolean;
}

export interface HiddenJokerState {
  openingPlayerId: string | null;
  wildJokerPublic: boolean;
  revealedByPlayerId?: string | null;
  revealedByName?: string | null;
  revealedCards?: Card[];
  players: Record<string, HiddenJokerPlayerStatus>;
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
  determinedOrder: string[]; // player IDs in order of play
  starterPlayerId: string;
  starterPlayerName: string;
}

export interface RummyRevealEvent {
  eventId?: string;
  playerId: string;
  playerName: string;
  rummyCardIds: string[];
  rummyCards: Card[];
  wildJoker: Card | null;
  alreadyDrawnThisTurn: boolean;
  timestamp?: number;
  message?: string;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  timestamp: number;
  isSystem?: boolean;
}

export interface FinalReviewPlayerDecision {
  playerId: string;
  playerName: string;
  canGroup: boolean;
  submittedGroups?: Card[][];
  ungroupedCards?: Card[];
  combinations?: CombinationGroup[];
  hasRummy?: boolean;
  hasSeconds?: boolean;
  calculatedPoints: number;
  reason?: string;
  status: 'PENDING' | 'GROUPING' | 'SUBMITTED' | 'DECLINED';
}

export interface FinalReviewState {
  declarerId: string;
  declarerName: string;
  closingCard: Card;
  declarerGroups: Card[][];
  currentReviewPlayerId: string | null;
  reviewingPlayerIds: string[];
  pendingPlayerIds: string[];
  completedPlayerIds: string[];
  playerDecisions: Record<string, FinalReviewPlayerDecision>;
}

export interface GameRoomState {
  roomCode: string;
  phase: GamePhase;
  settings: GameSettings;
  deckCount: number;
  players: Player[];
  activePlayerIndex: number;
  currentTurnPlayerId: string | null;
  turnPhase: 'DRAW' | 'DISCARD'; // player must DRAW first, then DISCARD
  turnStartedAt: number | null;
  gracePeriodPlayerId?: string | null;
  gracePeriodExpiresAt?: number | null;
  reshuffleAvailableForPlayer?: boolean;
  drawPileCount: number;
  discardPile: Card[];
  wildJokerCard: Card | null; // null if HIDDEN until revealed!
  isWildJokerHidden: boolean;
  roundNumber: number;
  openingPlayerId?: string | null;
  baseTurnOrder?: string[];
  roundTurnOrder?: string[];
  hiddenJokerState?: HiddenJokerState;
  turnOrderSelection?: TurnOrderResult | null;
  lastAction?: {
    type: 'DRAW_CLOSED' | 'DRAW_OPEN' | 'DISCARD' | 'DROP' | 'DECLARE' | 'TIMEOUT';
    playerId: string;
    playerName: string;
    card?: Card;
    timestamp: number;
  };
  lastDrawAction?: {
    type: 'DRAW_CLOSED' | 'DRAW_OPEN';
    playerId: string;
    playerName: string;
    card?: Card;
    timestamp: number;
  };
  lastDiscardAction?: {
    type: 'DISCARD';
    playerId: string;
    playerName: string;
    card: Card;
    timestamp: number;
  };
  roundResult: RoundResult | null;
  chatMessages: ChatMessage[];
  submittedPlayerIds?: string[];
  awaitingFinalReview?: boolean;
  finalReviewState?: FinalReviewState | null;
  roundHistory?: RoundScoreRecord[];
}

export interface RoundScoreRecord {
  roundNumber: number;
  scores: Record<string, number>; // playerId -> points earned in this round
}
