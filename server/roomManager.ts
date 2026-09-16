import { Server as SocketIOServer, Socket } from 'socket.io';
import {
  Card,
  GamePhase,
  GameRoomState,
  GameSettings,
  Player,
  ChatMessage,
  CombinationGroup,
  HiddenJokerState,
  TurnOrderResult,
  RummyRevealEvent,
  FinalReviewState,
  FinalReviewPlayerDecision,
  RoundScoreRecord,
} from '../src/game/types';
import {
  dealCards,
  getDeckCountForPlayerCount,
  shuffleDeck,
} from '../src/game/deck';
import { evaluate13CardHand } from '../src/game/handEvaluator';
import { classifyCombination } from '../src/game/combinationValidator';
import {
  calculateRoundScoring,
  calculateInvalidDeclarationScoring,
  PlayerSubmissionData,
} from '../src/game/scoring';
import { validateSubmittedHand, SubmittedGroupInput } from '../src/game/submittedHandValidator';
import { getCardPointValue, isCardWildJoker, isPrintedJoker, getEffectiveWildJokerRank, SUIT_SYMBOLS } from '../src/game/rules';
import {
  findNaturalRummy,
  findNaturalRummyWithCard,
  find3CardNaturalRummyWithCard,
  findAll3CardOpenPileRummysWithCard,
  validateNaturalRummy3Cards,
  validateOpenPileRummy3Cards,
} from '../src/game/rummyDetector';
import { runTurnOrderMiniGame, calculateRotatedTurnOrder } from '../src/game/turnOrder';

interface ServerRoom {
  roomCode: string;
  phase: GamePhase;
  settings: GameSettings;
  deckCount: number;
  players: Player[];
  activePlayerIndex: number;
  turnPhase: 'DRAW' | 'DISCARD';
  turnStartedAt: number;
  reshuffleWindowOpen: boolean;
  drawPile: Card[];
  discardPile: Card[];
  secretWildJoker: Card; // Authoritative Wild Joker on server
  roundNumber: number;
  openingPlayerId: string | null;
  baseTurnOrder: string[];
  roundTurnOrder: string[];
  hiddenJokerState: HiddenJokerState;
  turnOrderSelection?: TurnOrderResult | null;
  turnOrderTimer?: NodeJS.Timeout;
  isProcessingReveal?: boolean;
  lastAction?: GameRoomState['lastAction'];
  lastDrawAction?: GameRoomState['lastDrawAction'];
  lastDiscardAction?: GameRoomState['lastDiscardAction'];
  roundResult: GameRoomState['roundResult'];
  chatMessages: ChatMessage[];
  turnTimer?: NodeJS.Timeout;
  graceTimer?: NodeJS.Timeout;
  gracePeriodPlayerId?: string | null;
  gracePeriodExpiresAt?: number | null;
  isProcessingDeclaration?: boolean;
  roundTransitionInProgress?: boolean;
  finalHandSubmissions?: Map<
    string,
    { groups: (string[] | Card[] | SubmittedGroupInput)[]; ungroupedCardIds?: string[]; couldNotGroup?: boolean }
  >;
  submittedPlayerIds?: string[];
  awaitingFinalReview?: boolean;
  finalReviewState?: FinalReviewState | null;
  roundHistory: RoundScoreRecord[];
}

export class RoomManager {
  private rooms: Map<string, ServerRoom> = new Map();
  private socketToPlayer: Map<string, { roomCode: string; playerId: string }> = new Map();
  private io: SocketIOServer;

  constructor(io: SocketIOServer) {
    this.io = io;
  }

  public createRoom(
    hostPlayerName: string,
    hostPlayerId: string,
    settings: GameSettings
  ): { roomCode: string; player: Player } {
    const roomCode = this.generateRoomCode();

    const hostPlayer: Player = {
      id: hostPlayerId,
      socketId: '',
      name: hostPlayerName,
      isHost: true,
      isBot: false,
      connected: true,
      cards: [],
      cardCount: 0,
      totalPoints: 0,
      status: 'ACTIVE',
      hasDrawn: false,
      turnsTakenThisRound: 0,
      hasDroppedThisRound: false,
    };

    const room: ServerRoom = {
      roomCode,
      phase: 'LOBBY',
      settings: { ...settings, maxPointLimit: 201 },
      deckCount: getDeckCountForPlayerCount(settings.maxPlayers),
      players: [hostPlayer],
      activePlayerIndex: 0,
      turnPhase: 'DRAW',
      turnStartedAt: Date.now(),
      reshuffleWindowOpen: false,
      drawPile: [],
      discardPile: [],
      secretWildJoker: {
        id: 'initial',
        suit: 'JOKER',
        rank: 'JOKER',
        deckIndex: 0,
        isPrintedJoker: true,
      },
      roundNumber: 1,
      openingPlayerId: null,
      baseTurnOrder: [],
      roundTurnOrder: [],
      hiddenJokerState: {
        openingPlayerId: null,
        wildJokerPublic: false,
        revealedByPlayerId: null,
        revealedByName: null,
        revealedCards: [],
        players: {},
      },
      roundHistory: [],
      turnOrderSelection: null,
      roundResult: null,
      chatMessages: [
        {
          id: `sys-${Date.now()}`,
          senderId: 'system',
          senderName: 'Dealer',
          text: `Welcome to 13-Card Rummy Room ${roomCode}! Share the room code or link with friends.`,
          timestamp: Date.now(),
          isSystem: true,
        },
      ],
    };

    this.rooms.set(roomCode, room);
    return { roomCode, player: hostPlayer };
  }

  public joinRoom(
  roomCode: string,
  playerName: string,
  playerId: string,
  socketId: string
): { success: boolean; error?: string; player?: Player } {
  const room = this.rooms.get(roomCode.toUpperCase());

  if (!room) {
    return {
      success: false,
      error: 'Room not found. Please check the room code.',
    };
  }

  // Check if player is reconnecting by exact playerId
  let existingPlayer = room.players.find(
    (p) => p.id === playerId
  );

  // If not found by playerId, compare with player details stored on the server:
  // Match by player name (case-insensitive) for any player in this room
  const trimmedName = playerName.trim();
  if (!existingPlayer && trimmedName) {
    const nameMatch = room.players.find(
      (p) => p.name.trim().toLowerCase() === trimmedName.toLowerCase()
    );
    if (nameMatch) {
      console.log(
        `[joinRoom] Reconnecting player matched by stored name: "${trimmedName}" -> existing player ${nameMatch.id}`
      );
      existingPlayer = nameMatch;
    }
  }

  if (existingPlayer) {
    // If the player disconnected and is reconnecting (e.g. accidentally closed browser on mobile),
    // restore their active status so they can resume playing.
    if (existingPlayer.disconnectedForGame) {
      existingPlayer.disconnectedForGame = false;
      this.addSystemMessage(
        room,
        `🔄 ${existingPlayer.name} reconnected to the room.`
      );
    }

    // Clean up previous socket if different
    if (
      existingPlayer.socketId &&
      existingPlayer.socketId !== socketId
    ) {
      const oldSocket = this.io.sockets.sockets.get(existingPlayer.socketId);
      if (oldSocket && oldSocket.connected) {
        oldSocket.leave(room.roomCode);
      }
      this.socketToPlayer.delete(
        existingPlayer.socketId
      );
    }

    existingPlayer.socketId = socketId;
    existingPlayer.connected = true;

    // If no other connected player is currently host, this returning player becomes host.
    // Otherwise, the newly promoted host remains host.
    if (!room.players.some((p) => p.id !== existingPlayer.id && p.isHost && p.connected)) {
      if (!room.players.some((p) => p.isHost && p.connected)) {
        existingPlayer.isHost = true;
      }
    } else {
      existingPlayer.isHost = false;
    }

    // CRITICAL: Map socketId to existingPlayer.id so server authentication uses the authoritative player ID
    this.socketToPlayer.set(
      socketId,
      {
        roomCode: room.roomCode,
        playerId: existingPlayer.id,
      }
    );

    // Cancel active reconnection grace period if this player returned in time
    if (room.gracePeriodPlayerId === existingPlayer.id) {
      if (room.graceTimer) {
        clearTimeout(room.graceTimer);
        room.graceTimer = undefined;
      }
      room.gracePeriodPlayerId = null;
      room.gracePeriodExpiresAt = null;

      this.addSystemMessage(
        room,
        `✅ ${existingPlayer.name} reconnected in time.`
      );
    }

    if (room.isProcessingDeclaration) {
      room.isProcessingDeclaration = false;
    }

    // Send authoritative state directly to the reconnecting socket
    const directState = this.getSanitizedRoomStateForPlayer(room, existingPlayer.id);
    this.io.to(socketId).emit('room:state', directState);

    this.broadcastRoomState(room.roomCode);

    return {
      success: true,
      player: existingPlayer,
    };
  }

  // New player joining
  if (room.phase !== 'LOBBY') {
    return {
      success: false,
      error: 'Game is already in progress.',
    };
  }

  if (
    room.players.length >=
    room.settings.maxPlayers
  ) {
    return {
      success: false,
      error: 'Room is already full.',
    };
  }

  const newPlayer: Player = {
    id: playerId,
    socketId,
    name:
      playerName.trim() ||
      `Player ${room.players.length + 1}`,
    isHost: room.players.length === 0,
    isBot: false,
    connected: true,
    cards: [],
    cardCount: 0,
    totalPoints: 0,
    status: 'ACTIVE',
    hasDrawn: false,
    turnsTakenThisRound: 0,
    hasDroppedThisRound: false,
  };

  room.players.push(newPlayer);

  this.socketToPlayer.set(
    socketId,
    {
      roomCode: room.roomCode,
      playerId,
    }
  );

  this.addSystemMessage(
    room,
    `${newPlayer.name} joined the room.`
  );

  this.broadcastRoomState(room.roomCode);

  return {
    success: true,
    player: newPlayer,
  };
}

  public addBot(
  roomCode: string,
  requestingPlayerId: string
): { success: boolean; error?: string } {
  const room = this.rooms.get(roomCode.toUpperCase());

  if (!room) {
    return {
      success: false,
      error: 'Room not found',
    };
  }

    const requester = room.players.find(
  (p) => p.id === requestingPlayerId
);

if (!requester || !requester.isHost) {
  return {
    success: false,
    error: 'Only the room host can add AI players.'
  };
}

  if (room.phase !== 'LOBBY') {
    return {
      success: false,
      error: 'Cannot add bots during game',
    };
  }

  if (
    room.players.length >=
    room.settings.maxPlayers
  ) {
    return {
      success: false,
      error: 'Room is full',
    };
  }

  const botNames = [
    'Arun AI',
    'Karthik AI',
    'Rahul AI',
    'Priya AI',
    'Vikram AI',
  ];

  const usedNames = new Set(
    room.players.map((p) => p.name)
  );

  const availableName =
    botNames.find(
      (n) => !usedNames.has(n)
    ) ||
    `Bot ${room.players.length + 1}`;

  const botId =
    `bot-${Date.now()}-${Math.random()
      .toString(36)
      .substring(2, 6)}`;

  const botPlayer: Player = {
    id: botId,
    socketId: '',
    name: availableName,
    isHost: false,
    isBot: true,
    connected: true,
    cards: [],
    cardCount: 0,
    totalPoints: 0,
    status: 'ACTIVE',
    hasDrawn: false,
    turnsTakenThisRound: 0,
    hasDroppedThisRound: false,
  };

  room.players.push(botPlayer);

  this.addSystemMessage(
    room,
    `${botPlayer.name} joined the table.`
  );

  this.broadcastRoomState(
    room.roomCode
  );

  return {
    success: true,
  };
}

  private transferHostToNextEligiblePlayer(
    room: ServerRoom,
    previousHostId: string
  ): void {
    const prevHostIndex = room.players.findIndex(
      (p) => p.id === previousHostId
    );

    // Clear isHost from all players to ensure exclusive host status
    for (const p of room.players) {
      p.isHost = false;
    }

    const n = room.players.length;
    if (n === 0) return;

    const startIndex = prevHostIndex >= 0 ? prevHostIndex : 0;

    // Search forward from previous host index + 1 with wrap-around.
    // Eligible candidate must be: connected, ACTIVE, and (during PLAYING) not dropped this round.
    let selectedPlayer: Player | undefined;

    for (let i = 1; i < n; i++) {
      const idx = (startIndex + i) % n;
      const candidate = room.players[idx];
      if (
        candidate &&
        candidate.id !== previousHostId &&
        candidate.connected &&
        candidate.status === 'ACTIVE' &&
        !candidate.disconnectedForGame &&
        (room.phase !== 'PLAYING' || !candidate.hasDroppedThisRound)
      ) {
        selectedPlayer = candidate;
        break;
      }
    }

    if (selectedPlayer) {
      selectedPlayer.isHost = true;
      this.addSystemMessage(
        room,
        `👑 ${selectedPlayer.name} is now the room host.`
      );
      console.log(
        `[host-transfer] Transferred host from ${previousHostId} to ${selectedPlayer.id} (${selectedPlayer.name}) in room ${room.roomCode}`
      );
    }
  }

  public removePlayer(roomCode: string, playerId: string): boolean {
    const room = this.rooms.get(roomCode);
    if (!room) return false;

    const player = room.players.find((p) => p.id === playerId);
    if (!player) return false;

    if (player.socketId) {
      this.socketToPlayer.delete(player.socketId);
    }

    if (room.phase === 'LOBBY') {
      const idx = room.players.findIndex((p) => p.id === playerId);
      if (idx !== -1) {
        const removed = room.players[idx];
        const wasHost = removed.isHost;
        if (wasHost) {
          this.transferHostToNextEligiblePlayer(room, removed.id);
        }
        const updatedIdx = room.players.findIndex((p) => p.id === playerId);
        if (updatedIdx !== -1) {
          room.players.splice(updatedIdx, 1);
        }
        this.addSystemMessage(room, `${removed.name} left the room.`);
        this.broadcastRoomState(room.roomCode);
        return true;
      }
    } else {
      const wasHost = player.isHost;
      player.connected = false;
      this.addSystemMessage(room, `${player.name} left the game.`);

      if (wasHost) {
        this.transferHostToNextEligiblePlayer(room, player.id);
      }

      if (room.gracePeriodPlayerId === player.id) {
        if (room.graceTimer) {
          clearTimeout(room.graceTimer);
          room.graceTimer = undefined;
        }
        room.gracePeriodPlayerId = null;
        room.gracePeriodExpiresAt = null;
      }

      if (room.awaitingFinalReview && this.finalizeForConnectedSurvivor(room)) {
        this.broadcastRoomState(room.roomCode);
        return true;
      }

      const currentPlayer = room.players[room.activePlayerIndex];
      if (currentPlayer?.id === player.id) {
        this.advanceTurn(room);
        this.checkTriggerBotTurn(room);
      }

      this.broadcastRoomState(room.roomCode);
      return true;
    }
    return false;
  }

  public getAuthenticatedPlayerId(
  socketId: string,
  roomCode: string
): string | null {
  const info = this.socketToPlayer.get(socketId);

  if (
    !info ||
    info.roomCode !== roomCode.toUpperCase()
  ) {
    return null;
  }

  const room = this.rooms.get(info.roomCode);

  if (!room) {
    return null;
  }

  const player = room.players.find(
    (p) => p.id === info.playerId
  );

  if (
    !player ||
    player.socketId !== socketId ||
    !player.connected
  ) {
    return null;
  }

  return player.id;
}

public unbindSocket(socketId: string): void {
  this.socketToPlayer.delete(socketId);
}

private markPlayerAsDisconnectedForFinalReview(
  room: ServerRoom,
  player: Player
): void {
  if (!room.finalReviewState) {
    return;
  }

  const reviewState = room.finalReviewState;

  if (
    !reviewState.reviewingPlayerIds.includes(player.id)
  ) {
    return;
  }

  if (
    reviewState.completedPlayerIds.includes(player.id)
  ) {
    return;
  }

  reviewState.playerDecisions[player.id] = {
    playerId: player.id,
    playerName: player.name,
    canGroup: false,
    submittedGroups: [],
    ungroupedCards: [...player.cards],
    combinations: [],
    hasRummy: false,
    hasSeconds: false,
    calculatedPoints: 80,
    reason:
      'Disconnected during final review — 80 points',
    status: 'DECLINED',
  };

  if (!room.finalHandSubmissions) {
    room.finalHandSubmissions = new Map();
  }

  room.finalHandSubmissions.set(player.id, {
    groups: [],
    ungroupedCardIds: player.cards.map(
      (c) => c.id
    ),
    couldNotGroup: true,
  });

  reviewState.completedPlayerIds.push(player.id);
}

private getConnectedEligiblePlayers(
  room: ServerRoom
): Player[] {
  return room.players.filter(
    (p) =>
      p.status === 'ACTIVE' &&
      p.connected &&
      !p.hasDroppedThisRound
  );
}

private finalizeForConnectedSurvivor(
  room: ServerRoom
): boolean {
  const survivors =
    this.getConnectedEligiblePlayers(room);

  if (survivors.length !== 1) {
    return false;
  }

  const survivor = survivors[0];

  if (!room.finalHandSubmissions) {
    room.finalHandSubmissions = new Map();
  }

  // Disconnected active players that are not dropped
  // receive the authoritative 80-point penalty.
  for (const player of room.players) {
    if (
      player.id !== survivor.id &&
      player.status === 'ACTIVE' &&
      !player.connected &&
      !player.hasDroppedThisRound
    ) {
      room.finalHandSubmissions.set(
        player.id,
        {
          groups: [],
          ungroupedCardIds:
            player.cards.map((c) => c.id),
          couldNotGroup: true,
        }
      );
    }
  }

  if (room.finalReviewState) {
    for (
      const playerId of
      room.finalReviewState.reviewingPlayerIds
    ) {
      const player = room.players.find(
        (p) => p.id === playerId
      );

      if (
        player &&
        player.id !== survivor.id &&
        !player.connected
      ) {
        this.markPlayerAsDisconnectedForFinalReview(
          room,
          player
        );
      }
    }
  }

  this.finalizeRoundScoring(
    room,
    survivor.id,
    room.finalReviewState?.closingCard
  );

  // One connected, non-dropped survivor means the
  // match is finished.
  if (room.roundResult) {
    room.roundResult.finalWinnerId =
      survivor.id;

    room.phase = 'MATCH_OVER';
  }

  return true;
}

  public handleDisconnect(socketId: string) {
  const info = this.socketToPlayer.get(socketId);

  if (!info) {
    return;
  }

  const { roomCode, playerId } = info;

  const room = this.rooms.get(roomCode);

  if (!room) {
    this.socketToPlayer.delete(socketId);
    return;
  }

  const player = room.players.find(
    (p) => p.id === playerId
  );

  // Ignore stale disconnect events from an older socket.
  // This is important when the player reconnects quickly and
  // receives a new Socket.IO connection.
  if (
    !player ||
    player.socketId !== socketId
  ) {
    this.socketToPlayer.delete(socketId);
    return;
  }

  player.connected = false;
  this.socketToPlayer.delete(socketId);

  this.addSystemMessage(
    room,
    `${player.name} got disconnected.`
  );

  // ---------------------------------------------------------
  // HOST TRANSFER
  // ---------------------------------------------------------
  //
  // Host authority must never disappear just because the
  // current host lost their connection.
  //
  // The next eligible connected player receives host control.
  //
  const wasHost = player.isHost;

  if (wasHost) {
    this.transferHostToNextEligiblePlayer(
      room,
      player.id
    );
  }

  // ---------------------------------------------------------
  // NORMAL PLAY
  // ---------------------------------------------------------
  if (room.phase === 'PLAYING') {
    const currentPlayer =
      room.players[room.activePlayerIndex];

    // IMPORTANT:
    //
    // A disconnected player who is NOT currently taking
    // their turn does NOT get a grace timer.
    //
    // Their disconnect must not interrupt the current player.
    //
    // They remain eligible to reconnect at any time while
    // the match is still in progress.
    //
    // Only when their actual turn arrives do we start the
    // 30-second grace period.
    if (
      currentPlayer?.id === player.id &&
      player.status === 'ACTIVE' &&
      !player.disconnectedForGame &&
      !player.hasDroppedThisRound
    ) {
      this.startReconnectionGracePeriod(
        room,
        player
      );
    }

    // Never end the match merely because somebody disconnected.
    // Never change the turn for a non-current disconnected player.
    this.broadcastRoomState(roomCode);
    return;
  }

  // ---------------------------------------------------------
  // FINAL REVIEW
  // ---------------------------------------------------------
  if (
    room.awaitingFinalReview &&
    room.finalReviewState
  ) {
    this.markPlayerAsDisconnectedForFinalReview(
      room,
      player
    );

    if (
      !this.finalizeForConnectedSurvivor(room)
    ) {
      this.processReviewQueue(room);
    }
  }

  this.broadcastRoomState(roomCode);
}

  private startReconnectionGracePeriod(
    room: ServerRoom,
    player: Player
  ) {
    if (room.phase !== 'PLAYING') {
      return;
    }

    // A permanently disconnected player can never receive
    // another grace period.
    if (player.disconnectedForGame) {
      return;
    }

    // Grace is only valid for the player whose turn it is.
    const currentPlayer = room.players[room.activePlayerIndex];
    if (currentPlayer?.id !== player.id) {
      return;
    }

    // A dropped player cannot receive a turn.
    if (player.status !== 'ACTIVE' || player.hasDroppedThisRound) {
      return;
    }

    // There should only ever be one active turn/grace period.
    if (room.graceTimer) {
      clearTimeout(room.graceTimer);
      room.graceTimer = undefined;
    }

    room.gracePeriodPlayerId = player.id;
    room.gracePeriodExpiresAt = Date.now() + 30000;

    this.addSystemMessage(
      room,
      `⏳ Waiting for disconnected player ${player.name} to reconnect (30s grace period).`
    );

    room.graceTimer = setTimeout(() => {
      this.handleGracePeriodExpired(room.roomCode, player.id);
    }, 30000);

    // Immediately tell all connected players that
    // the current turn is waiting for this player.
    this.broadcastRoomState(room.roomCode);
  }

  private handleGracePeriodExpired(roomCode: string, playerId: string) {
    const room = this.rooms.get(roomCode);
    if (!room) {
      return;
    }

    // Ignore an old timer if another grace period has already replaced it.
    if (room.gracePeriodPlayerId !== playerId) {
      return;
    }

    const player = room.players.find((p) => p.id === playerId);
    if (!player) {
      room.gracePeriodPlayerId = null;
      room.gracePeriodExpiresAt = null;
      room.graceTimer = undefined;
      return;
    }

    // Player reconnected before the timer expired.
    if (player.connected) {
      room.gracePeriodPlayerId = null;
      room.gracePeriodExpiresAt = null;
      room.graceTimer = undefined;
      this.broadcastRoomState(roomCode);
      return;
    }

    // ---------------------------------------------------------
    // 30 SECONDS EXPIRED
    // ---------------------------------------------------------
    //
    // From this point onward the player is permanently
    // disconnected for THIS GAME.
    player.disconnectedForGame = true;
    player.connected = false;

    room.gracePeriodPlayerId = null;
    room.gracePeriodExpiresAt = null;
    room.graceTimer = undefined;

    this.addSystemMessage(
      room,
      `⛔ ${player.name}'s 30-second reconnection grace period expired. They are disconnected for the rest of this game and cannot rejoin this room.`
    );

    // A permanently disconnected player cannot remain host.
    if (player.isHost) {
      this.transferHostToNextEligiblePlayer(room, player.id);
    }

    // If only one eligible player remains in this round, they immediately win the round
    const remainingEligible = room.players.filter(
      (p) => p.status === 'ACTIVE' && !p.hasDroppedThisRound && !p.disconnectedForGame
    );

    if (remainingEligible.length === 1) {
      this.finalizeRoundScoring(room, remainingEligible[0].id);
      this.broadcastRoomState(roomCode);
      return;
    }

    // ---------------------------------------------------------
    // SKIP THE EXPIRED PLAYER'S TURN
    // ---------------------------------------------------------
    const currentPlayer = room.players[room.activePlayerIndex];
    if (currentPlayer?.id === playerId) {
      this.advanceTurn(room);
      this.checkTriggerBotTurn(room);
    }

    this.broadcastRoomState(roomCode);
  }

  public startGame(roomCode: string, requestingPlayerId: string): { success: boolean; error?: string } {
    const room = this.rooms.get(roomCode);
    if (!room) return { success: false, error: 'Room not found' };

    const host = room.players.find((p) => p.id === requestingPlayerId);
    if (!host || !host.isHost) {
      return { success: false, error: 'Only the host can start the game.' };
    }

    if (room.players.length < 2) {
      return { success: false, error: 'Need at least 2 players to start.' };
    }

    // If more than 2 players, run the Turn-Order Mini-Game for Round 1
    if (room.players.length > 2) {
      const miniGameResult = runTurnOrderMiniGame(
        room.players.map((p) => ({ id: p.id, name: p.name }))
      );
      room.phase = 'TURN_ORDER';
      room.turnOrderSelection = miniGameResult;
      room.baseTurnOrder = miniGameResult.determinedOrder;
      room.roundTurnOrder = miniGameResult.determinedOrder;
      room.openingPlayerId = miniGameResult.starterPlayerId;

      this.addSystemMessage(
        room,
        `🃏 Turn-Order Mini-Game: ${miniGameResult.starterPlayerName} drew ${miniGameResult.entries[0].card.rank} of ${miniGameResult.entries[0].card.suit} (Value: ${miniGameResult.entries[0].rankValue}) and earned 1st turn for Round 1!`
      );
      this.broadcastRoomState(roomCode);

      // Auto-start Round 1 after 5.5 seconds if host does not click immediately
      room.turnOrderTimer = setTimeout(() => {
        if (room.phase === 'TURN_ORDER') {
          this.startRound(room, 1);
        }
      }, 5500);

      return { success: true };
    } else {
      room.baseTurnOrder = room.players.map((p) => p.id);
      this.startRound(room, 1);
      return { success: true };
    }
  }

  public continueFromTurnOrder(roomCode: string, requestingPlayerId: string): { success: boolean; error?: string } {
    const room = this.rooms.get(roomCode.toUpperCase());
    if (!room) return { success: false, error: 'Room not found' };
    if (room.phase !== 'TURN_ORDER') return { success: false, error: 'Not in turn order selection' };
    let host = room.players.find((p) => p.isHost);
    if (host && (host.status === 'ELIMINATED' || !host.connected)) {
      this.transferHostToNextEligiblePlayer(room, host.id);
      host = room.players.find((p) => p.isHost);
    }

    if (!host || host.id !== requestingPlayerId) {
      return {
        success: false,
        error: 'Only the room host can continue from turn order.',
      };
    }

    if (room.turnOrderTimer) {
      clearTimeout(room.turnOrderTimer);
      room.turnOrderTimer = undefined;
    }

    this.startRound(room, 1);
    return { success: true };
  }

  public startNextRound(roomCode: string, requestingPlayerId: string): { success: boolean; error?: string } {
    console.log(`[NextRound] Request received for room ${roomCode} from player ${requestingPlayerId}`);
    const room = this.rooms.get(roomCode.toUpperCase());
    if (!room) {
      console.error(`[NextRound] Room ${roomCode} not found`);
      return { success: false, error: 'Room not found' };
    }

    // 1. If round was still awaiting final review when host starts next round, finalize all remaining pending players now
    if (room.awaitingFinalReview || room.finalReviewState) {
      if (room.finalReviewState) {
        const remainingPending = room.finalReviewState.pendingPlayerIds.filter(
          (id) => !room.finalReviewState!.completedPlayerIds.includes(id)
        );
        for (const pId of remainingPending) {
          const player = room.players.find((p) => p.id === pId);
          if (player) {
            room.finalReviewState.playerDecisions[pId] = {
              playerId: pId,
              playerName: player.name,
              canGroup: false,
              submittedGroups: [],
              ungroupedCards: [...player.cards],
              combinations: [],
              hasRummy: false,
              hasSeconds: false,
              calculatedPoints: 80,
              reason: 'Could not group — 80 points',
              status: 'DECLINED',
            };
            if (!room.finalHandSubmissions) room.finalHandSubmissions = new Map();
            room.finalHandSubmissions.set(pId, {
              groups: [],
              ungroupedCardIds: player.cards.map((c) => c.id),
              couldNotGroup: true,
            });
          }
        }
        room.finalReviewState.completedPlayerIds = [...room.finalReviewState.pendingPlayerIds];
        room.finalReviewState.currentReviewPlayerId = null;
        const declarerId = room.finalReviewState.declarerId;
        const closingCard = room.finalReviewState.closingCard;
        this.finalizeRoundScoring(room, declarerId, closingCard);
      }
    }

    // 2. Check if match has already ended
    if (room.phase === 'MATCH_OVER') {
      const champ = room.players.find((p) => p.status === 'ACTIVE') || room.players[0];
      return { success: false, error: `Match has ended. ${champ?.name || 'Player'} is the champion!` };
    }

    // 3. Ensure phase is synchronized: if roundResult exists, room phase is accurately marked as ROUND_END
    if (room.roundResult) {
      room.phase = 'ROUND_END';
    }

    // Verify current game phase is ROUND_END
    if (room.phase !== 'ROUND_END') {
      console.warn(`[NextRound] Invalid phase: ${room.phase}. Expected ROUND_END.`);
      return { success: false, error: 'Cannot start next round: current round is not finished.' };
    }

    // 4. Prevent concurrent / duplicate next-round transitions
    if (room.roundTransitionInProgress) {
      console.warn(`[NextRound] Transition already in progress for room ${roomCode}`);
      return { success: false, error: 'Next round is already being prepared. Please wait.' };
    }

    // 5. Verify requester is authorized (Host, or if host is eliminated or disconnected, transfer to next eligible active player)
    let host = room.players.find((p) => p.isHost);
    if (host && (host.status === 'ELIMINATED' || !host.connected)) {
      this.transferHostToNextEligiblePlayer(room, host.id);
      host = room.players.find((p) => p.isHost);
    }

    if (!host || requestingPlayerId !== host.id) {
      console.warn(`[NextRound] Unauthorized player ${requestingPlayerId}. Current host is ${host?.id}`);
      return { success: false, error: 'Only the room host can start the next round.' };
    }

    // 6. Verify at least 2 active players remain
    const activePlayers = room.players.filter(
      (p) => p.status === 'ACTIVE' && !p.disconnectedForGame
    );
    if (activePlayers.length <= 1) {
      const finalWinner = activePlayers[0] || room.players[0];
      room.phase = 'MATCH_OVER';
      if (room.roundResult) {
        room.roundResult.finalWinnerId = finalWinner.id;
      }
      this.addSystemMessage(room, `Match has concluded! ${finalWinner.name} is the final winner!`);
      this.broadcastRoomState(room.roomCode);
      return { success: false, error: `Match has ended. ${finalWinner.name} is the champion!` };
    }

    // 7. Lock transition and deal next round
    room.roundTransitionInProgress = true;
    try {
      this.startRound(room, room.roundNumber + 1);
      console.log(`[NextRound] Successfully started Round ${room.roundNumber} for room ${roomCode}`);
      return { success: true };
    } catch (err: any) {
      console.error(`[NextRound] Error starting next round for room ${roomCode}:`, err);
      return { success: false, error: err?.message || 'Failed to start next round.' };
    } finally {
      room.roundTransitionInProgress = false;
    }
  }

  private startRound(room: ServerRoom, roundNumber: number) {
    if (room.turnOrderTimer) {
      clearTimeout(room.turnOrderTimer);
      room.turnOrderTimer = undefined;
    }
    if (room.graceTimer) {
      clearTimeout(room.graceTimer);
      room.graceTimer = undefined;
    }
    room.gracePeriodPlayerId = null;
    room.gracePeriodExpiresAt = null;
    room.turnOrderSelection = null;
    room.roundNumber = roundNumber;
    room.phase = 'PLAYING';
    room.roundResult = null;
    room.finalReviewState = null;
    room.lastAction = undefined;
    room.lastDrawAction = undefined;
    room.lastDiscardAction = undefined;
    room.isProcessingDeclaration = false;
    room.isProcessingReveal = false;
    room.finalHandSubmissions = new Map();
    room.submittedPlayerIds = [];
    room.awaitingFinalReview = false;

    const activePlayers = room.players.filter(
      (p) => p.status === 'ACTIVE' && !p.disconnectedForGame
    );
    const activeIds = activePlayers.map((p) => p.id);

    // If baseTurnOrder is empty, populate from players
    if (!room.baseTurnOrder || room.baseTurnOrder.length === 0) {
      room.baseTurnOrder = room.players.map((p) => p.id);
    }

    // Determine rotated turn order for this round (active players only)
    const turnOrder = calculateRotatedTurnOrder(room.baseTurnOrder, activeIds, roundNumber);
    room.roundTurnOrder = turnOrder;
    room.openingPlayerId = turnOrder[0] || activeIds[0];

    const openingIndex = room.players.findIndex((p) => p.id === room.openingPlayerId);
    room.activePlayerIndex = openingIndex !== -1 ? openingIndex : 0;
    room.turnPhase = 'DRAW';
    room.turnStartedAt = Date.now();
    room.reshuffleWindowOpen = true;
    // Initialize round-specific Hidden Joker state
    room.hiddenJokerState = {
      openingPlayerId: room.openingPlayerId,
      wildJokerPublic: false,
      revealedByPlayerId: null,
      revealedByName: null,
      revealedCards: [],
      players: {},
    };

    for (const p of room.players) {
      room.hiddenJokerState.players[p.id] = {
        rummyRevealed: false,
        rummyCardIds: [],
        rummyCards: [],
        canDrawFromOpenPile: p.id === room.openingPlayerId, // Opening player gets initial open pile permission!
        wildJokerRevealedToPlayer: false,
        wildJokerVisibleToSelf: false,
        hasDrawnThisTurn: false,
        openingTurnOpenPilePrivilegeUsed: false,
        hasViewedHiddenJokerThisRound: false,
      };
    }

    // Deck sizing: 2 players -> 1 deck, 3-6 -> 2 decks, 7-9 -> 3 decks.
    room.deckCount = getDeckCountForPlayerCount(activePlayers.length);

    // Deal 13 fresh cards to each active player using the new round number for unique IDs
    const deal = dealCards(activeIds, activePlayers.length, roundNumber);
    room.drawPile = deal.drawPile;
    room.discardPile = deal.discardPile;
    room.secretWildJoker = deal.wildJokerCard;

    for (const p of room.players) {
      p.groups = undefined;
      p.turnsTakenThisRound = 0;
      p.hasDroppedThisRound = false;
      if (p.status === 'ACTIVE' && !p.disconnectedForGame) {
        p.cards = deal.hands[p.id] || [];
        p.cardCount = p.cards.length;
        p.hasDrawn = false;
      } else {
        p.cards = [];
        p.cardCount = 0;
        p.hasDrawn = false;
      }
    }

    const firstPlayer = room.players[room.activePlayerIndex];
    this.addSystemMessage(
      room,
      `Round ${roundNumber} started! Active players: ${activePlayers.length}. Wild Joker is ${
        room.settings.jokerMode === 'OPEN'
          ? isPrintedJoker(deal.wildJokerCard)
            ? 'PRINTED JOKER (Effective Wild Joker: ACE)'
            : `${deal.wildJokerCard.rank} of ${deal.wildJokerCard.suit}`
          : 'HIDDEN'
      }. It is ${firstPlayer.name}'s turn (Opening Player).`
    );

    this.broadcastRoomState(room.roomCode);

    if (
      firstPlayer &&
      !firstPlayer.connected &&
      firstPlayer.status === 'ACTIVE' &&
      !firstPlayer.disconnectedForGame
    ) {
      this.startReconnectionGracePeriod(room, firstPlayer);
    }

    // Check if first player is bot
    this.checkTriggerBotTurn(room);
  }

  /**
  * Authoritative check: Determines whether a player is permitted to draw from the open discard pile.
  * In Hidden Joker mode:
  * 1. If player has already revealed a valid natural Rummy: PERMITTED.
  * 2. If it is the opening player during their initial opening turn: PERMITTED.
  * 3. Condition B: If the player has no Rummy, but the top open-pile card immediately creates
  *    at least one valid natural Rummy with the player's authoritative server cards: PERMITTED.
  *    (And the Rummy + Wild Joker will be revealed publicly to all players upon draw).
  * 4. Otherwise: REJECTED.
  */
  public canPlayerDrawFromOpenPile(
    room: ServerRoom,
    playerId: string
  ): { allowed: boolean; reason?: string; completesRummy?: Card[] | null } {
    if (room.settings.jokerMode !== 'HIDDEN') {
      return { allowed: true };
    }

    const currentPlayer = room.players.find((p) => p.id === playerId);
    if (!currentPlayer) return { allowed: false, reason: 'Player not found' };

    const pState = room.hiddenJokerState?.players[playerId];
    const isOpeningPlayer = playerId === room.openingPlayerId;
    const isOpeningFirstTurn = isOpeningPlayer && pState?.openingTurnOpenPilePrivilegeUsed !== true;
    const hasRummyRevealed = pState?.rummyRevealed === true;

    // 1. If player already revealed a Rummy this round
    if (hasRummyRevealed) {
      return { allowed: true };
    }

    // 2. Opening player special privilege on their initial opening turn only
    // In Hidden Joker mode, the opening player has the special privilege to draw from the open pile.
    // However, this privilege applies purely as an opening draw option; it MUST NOT cause automatic Rummy reveal,
    // does not force completesRummy, and does not reveal the Wild Joker.
    if (isOpeningFirstTurn) {
      return { allowed: true };
    }

    // 3. Condition B: Player has NO Rummy, but the top open card completes a valid natural Rummy
    const topDiscard = room.discardPile[room.discardPile.length - 1];
    if (topDiscard) {
      const completesRummy = findNaturalRummyWithCard(
        currentPlayer.cards,
        topDiscard,
        room.secretWildJoker
      );
      if (completesRummy) {
        return { allowed: true, completesRummy };
      }
    }

    return {
      allowed: false,
      reason:
        'In Hidden Joker mode, you can only draw from the open discard pile if you have revealed a Rummy, or if this card immediately completes a natural Rummy.',
    };
  }

  public playerDrawCard(
    roomCode: string,
    playerId: string,
    pile: 'closed' | 'open',
    handCardIds?: string[]
  ): { success: boolean; error?: string } {
    const room = this.rooms.get(roomCode);
    if (!room) return { success: false, error: 'Room not found' };
    if (room.phase !== 'PLAYING') return { success: false, error: 'Game not currently active' };
    
    const currentPlayer = room.players[room.activePlayerIndex];
    if (!currentPlayer || currentPlayer.id !== playerId) {
      return { success: false, error: 'Not your turn' };
    }

    if (currentPlayer.hasDroppedThisRound || currentPlayer.status === 'ELIMINATED') {
      return { success: false, error: 'Dropped or eliminated players cannot draw.' };
    }

    if (room.turnPhase !== 'DRAW') {
      return { success: false, error: 'You have already drawn a card this turn' };
    }

    let drawnCard: Card | undefined;
    let completedRummyViaOpenCard: Card[] | null = null;

    if (pile === 'closed') {
if (room.drawPile.length === 0) {
  // The closed pile is empty.
  // Preserve the current top discard card and recycle all
  // remaining discard cards into a freshly shuffled draw pile.

  if (room.discardPile.length <= 1) {
    return {
      success: false,
      error: 'No cards available to draw',
    };
  }

  // The last card is always the current visible discard card.
  const topDiscard = room.discardPile[room.discardPile.length - 1];

  // Everything before the top discard is eligible for recycling.
  const cardsToRecycle = room.discardPile.slice(
    0,
    room.discardPile.length - 1
  );

  // Shuffle the recycled cards before rebuilding the closed pile.
  room.drawPile = shuffleDeck(cardsToRecycle);

  // Keep the original top discard card untouched and visible.
  room.discardPile = [topDiscard];
}
      drawnCard = room.drawPile.pop();
    } else {
      if (room.discardPile.length === 0) {
        return { success: false, error: 'Discard pile is empty' };
      }

      // Authoritative Hidden Joker Check:
      if (room.settings.jokerMode === 'HIDDEN') {
        const pState = room.hiddenJokerState?.players[playerId];
        const isOpeningPlayer = playerId === room.openingPlayerId;
        const isOpeningFirstTurn = isOpeningPlayer && pState?.openingTurnOpenPilePrivilegeUsed !== true;
        const hasRummyRevealed = pState?.rummyRevealed === true;

        if (hasRummyRevealed || isOpeningFirstTurn) {
          // Permitted to draw directly without completing a Rummy
        } else {
          // Condition B: Drawing from open pile requires completing a natural Rummy!
          const topDiscard = room.discardPile[room.discardPile.length - 1];
          if (!topDiscard) {
            return { success: false, error: 'Discard pile is empty' };
          }

          let candidateIds: string[] | undefined = undefined;
          if (handCardIds && Array.isArray(handCardIds)) {
            // Filter out topDiscard in case client passed all 3 cards
            candidateIds = handCardIds.filter((id) => id !== topDiscard.id);
          }

          // For bot player, if no handCardIds provided, auto-detect 3-card natural rummy with topDiscard
          if ((!candidateIds || candidateIds.length !== 2) && currentPlayer.isBot) {
            const botRummy3 = findAll3CardOpenPileRummysWithCard(
              currentPlayer.cards,
              topDiscard
            )[0];
            if (botRummy3) {
              candidateIds = botRummy3.filter((c) => c.id !== topDiscard.id).map((c) => c.id);
            }
          }

          if (!candidateIds || candidateIds.length !== 2) {
            return {
              success: false,
              error: 'In Hidden Joker mode, you must select exactly 2 cards from your hand to form a 3-card natural Rummy with the open card.',
            };
          }

          // Authoritative Open-Pile Rummy validation.
          // IMPORTANT: this path must NOT use the Hidden-Joker natural-Rummy validator.
          // A card matching the secret Wild Joker rank is allowed in Open-Pile Rummy
          // as long as the selected 3 cards are a continuous same-suit sequence.
          const valResult = validateOpenPileRummy3Cards(
            [topDiscard.id, ...candidateIds],
            [topDiscard, ...currentPlayer.cards]
          );

          if (!valResult.valid || !valResult.cards) {
            return {
              success: false,
              error: valResult.error || 'The selected cards do not form a valid natural Rummy with the open discard card.',
            };
          }

          completedRummyViaOpenCard = valResult.cards;
        }
      }

      drawnCard = room.discardPile.pop();
    }

    if (!drawnCard) {
      return { success: false, error: 'Failed to draw card' };
    }
    room.reshuffleWindowOpen = false;

    // Add drawn card to authoritative hand
    currentPlayer.cards.push(drawnCard);
    currentPlayer.cardCount = currentPlayer.cards.length;
    currentPlayer.hasDrawn = true;

    // Track round and turn permissions in Hidden Joker mode
    if (room.hiddenJokerState?.players[playerId]) {
      const pState = room.hiddenJokerState.players[playerId];
      pState.hasDrawnThisTurn = true;

      // Opening player's initial privilege is consumed as soon as they complete their first draw
      if (playerId === room.openingPlayerId) {
        pState.openingTurnOpenPilePrivilegeUsed = true;
        // If they haven't revealed a Rummy, open pile is locked for subsequent turns
        if (!pState.rummyRevealed && !completedRummyViaOpenCard) {
          pState.canDrawFromOpenPile = false;
        }
      }

      // If drawing this card completed a natural Rummy, establish Rummy publicly but DO NOT reveal Wild Joker
      if (completedRummyViaOpenCard) {
        pState.rummyRevealed = true;
        pState.canDrawFromOpenPile = true;
        pState.wildJokerRevealedToPlayer = false;
        pState.wildJokerVisibleToSelf = false;
        pState.rummyCardIds = completedRummyViaOpenCard.map((c) => c.id);
        pState.rummyCards = completedRummyViaOpenCard;
        pState.openPileRummyUsedThisRound = true;

        // The Wild Joker remains HIDDEN!
        // room.hiddenJokerState.wildJokerPublic remains false
        room.hiddenJokerState.revealedCards = completedRummyViaOpenCard;

        const suitSymbols: Record<string, string> = { S: '♠', H: '♥', D: '♦', C: '♣', JOKER: '★' };
        const rummyText = completedRummyViaOpenCard
          .map((c) => `${c.rank}${suitSymbols[c.suit] || c.suit}`)
          .join(' ');

        this.addSystemMessage(
          room,
          `🃏 ${currentPlayer.name} picked ${drawnCard.rank}${suitSymbols[drawnCard.suit] || drawnCard.suit} from the open pile to establish a valid Rummy [${rummyText}]! The Wild Joker remains hidden.`
        );

        const openRevealPayload: RummyRevealEvent = {
          eventId: `rummy-open-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
          playerId: currentPlayer.id,
          playerName: currentPlayer.name,
          rummyCardIds: completedRummyViaOpenCard.map((c) => c.id),
          rummyCards: completedRummyViaOpenCard,
          wildJoker: null,
          alreadyDrawnThisTurn: true,
          timestamp: Date.now(),
          message: `${currentPlayer.name} established a natural Rummy [${rummyText}] by drawing from the open discard pile! The Wild Joker remains hidden.`,
        };

        // Broadcast the reveal event to all players in the room with wildJoker: null
        this.io.to(room.roomCode).emit('hiddenJoker:rummyRevealed', openRevealPayload);
        for (const p of room.players) {
          if (p.socketId && p.connected) {
            this.io.to(p.socketId).emit('hiddenJoker:rummyRevealed', openRevealPayload);
          }
        }
      }
    }

    room.turnPhase = 'DISCARD';

    room.lastAction = {
      type: pile === 'closed' ? 'DRAW_CLOSED' : 'DRAW_OPEN',
      playerId: currentPlayer.id,
      playerName: currentPlayer.name,
      card: pile === 'open' ? drawnCard : undefined, // only open card is publicly known
      timestamp: Date.now(),
    };

    room.lastDrawAction = {
      type: pile === 'closed' ? 'DRAW_CLOSED' : 'DRAW_OPEN',
      playerId: currentPlayer.id,
      playerName: currentPlayer.name,
      card: pile === 'open' ? drawnCard : undefined,
      timestamp: Date.now(),
    };

    this.broadcastRoomState(roomCode);
    return { success: true };
  }

  public playerDiscardCard(
    roomCode: string,
    playerId: string,
    cardId: string
  ): { success: boolean; error?: string } {
    const room = this.rooms.get(roomCode);
    if (!room) return { success: false, error: 'Room not found' };
    if (room.phase !== 'PLAYING') return { success: false, error: 'Game not currently active' };

    const currentPlayer = room.players[room.activePlayerIndex];
    if (!currentPlayer || currentPlayer.id !== playerId) {
      return { success: false, error: 'Not your turn' };
    }

    if (currentPlayer.hasDroppedThisRound || currentPlayer.status === 'ELIMINATED') {
      return { success: false, error: 'Dropped or eliminated players cannot discard.' };
    }

    if (room.turnPhase !== 'DISCARD') {
      return { success: false, error: 'You must draw a card before discarding' };
    }

    const cardIndex = currentPlayer.cards.findIndex((c) => c.id === cardId);
    if (cardIndex === -1) {
      return { success: false, error: 'Card not in your hand' };
    }
    room.reshuffleWindowOpen = false;
    const [discardedCard] = currentPlayer.cards.splice(cardIndex, 1);
    currentPlayer.cardCount = currentPlayer.cards.length;
    currentPlayer.hasDrawn = false;
    currentPlayer.turnsTakenThisRound =(currentPlayer.turnsTakenThisRound || 0) + 1;
    room.discardPile.push(discardedCard);

    room.lastAction = {
      type: 'DISCARD',
      playerId: currentPlayer.id,
      playerName: currentPlayer.name,
      card: discardedCard,
      timestamp: Date.now(),
    };

    room.lastDiscardAction = {
      type: 'DISCARD',
      playerId: currentPlayer.id,
      playerName: currentPlayer.name,
      card: discardedCard,
      timestamp: Date.now(),
    };

    // Advance turn to next active player
    this.advanceTurn(room);
    this.broadcastRoomState(roomCode);

    // Check if next player is bot
    this.checkTriggerBotTurn(room);

    return { success: true };
  }

  /**
 * Determines whether a card qualifies as the Joker for
 * the start-of-round reshuffle rule.
 *
 * OPEN:
 *   Printed Joker OR current Wild Joker.
 *
 * HIDDEN:
 *   Printed Joker ONLY.
 *
 * The server uses the secret Wild Joker directly, so the
 * hidden Joker is never exposed to the client.
 */
private isReshuffleQualifyingJoker(
  room: ServerRoom,
  card: Card
): boolean {
  if (room.settings.jokerMode === 'HIDDEN') {
    return isPrintedJoker(card);
  }

  return (
    isPrintedJoker(card) ||
    isCardWildJoker(card, room.secretWildJoker)
  );
}

/**
 * Checks whether the player's current 13-card hand contains:
 *
 *   - 3 doubles
 *   - 1 qualifying Joker
 *
 * A double means two physical cards with the same rank AND suit.
 */
private hasReshufflePattern(
  room: ServerRoom,
  player: Player
): boolean {
  if (player.status !== 'ACTIVE') {
    return false;
  }

  if (player.cards.length !== 13) {
    return false;
  }

  const qualifyingJokers = player.cards.filter((card) =>
    this.isReshuffleQualifyingJoker(room, card)
  );

  if (qualifyingJokers.length === 0) {
    return false;
  }

  /*
   * Do not allow Joker cards to be counted as doubles.
   * This uses the authoritative server Wild Joker even in
   * Hidden Joker mode.
   */
  const normalCards = player.cards.filter(
    (card) => !isCardWildJoker(card, room.secretWildJoker)
  );

  const counts = new Map<string, number>();

  for (const card of normalCards) {
    const key = `${card.suit}-${card.rank}`;
    counts.set(key, (counts.get(key) || 0) + 1);
  }

  let doubleCount = 0;

  for (const count of counts.values()) {
    doubleCount += Math.floor(count / 2);
  }

  return doubleCount >= 3;
}

/**
 * Start-of-round 3-Doubles + Joker reshuffle.
 *
 * This action is intentionally NOT turn-based.
 * An eligible player may use it before anybody has
 * performed the first action of the round.
 */
public playerReshuffleRound(
  roomCode: string,
  playerId: string,
  selectedCardIds: string[]
): { success: boolean; error?: string } {
  const room = this.rooms.get(roomCode.toUpperCase());

  if (!room) {
    return {
      success: false,
      error: 'Room not found',
    };
  }

  if (room.phase !== 'PLAYING') {
    return {
      success: false,
      error: 'The game is not currently active.',
    };
  }

  if (!room.reshuffleWindowOpen) {
    return {
      success: false,
      error: 'The reshuffle opportunity has already ended for this round.',
    };
  }

  const player = room.players.find(
    (p) => p.id === playerId
  );

  if (!player) {
    return {
      success: false,
      error: 'Player not found.',
    };
  }

  if (player.status !== 'ACTIVE') {
    return {
      success: false,
      error: 'Only active players can request a reshuffle.',
    };
  }

  if (player.cards.length !== 13) {
    return {
      success: false,
      error: 'You must have exactly 13 cards.',
    };
  }

  if (!this.hasReshufflePattern(room, player)) {
    return {
      success: false,
      error:
        room.settings.jokerMode === 'HIDDEN'
          ? 'You need 3 doubles and a Printed Joker.'
          : 'You need 3 doubles and a Joker or Wild Joker.',
    };
  }

  /*
   * Exactly 7 cards must be submitted:
   *
   * 6 cards = 3 doubles
   * 1 card  = qualifying Joker
   */
  if (
    !Array.isArray(selectedCardIds) ||
    selectedCardIds.length !== 7
  ) {
    return {
      success: false,
      error:
        'Submit exactly 7 cards: three doubles and one Joker.',
    };
  }

  const uniqueIds = new Set(selectedCardIds);

  if (uniqueIds.size !== 7) {
    return {
      success: false,
      error: 'The submitted cards must be unique.',
    };
  }

  const handCardMap = new Map(
    player.cards.map((card) => [card.id, card])
  );

  const selectedCards: Card[] = [];

  for (const cardId of selectedCardIds) {
    const card = handCardMap.get(cardId);

    if (!card) {
      return {
        success: false,
        error: 'One or more submitted cards are not in your hand.',
      };
    }

    selectedCards.push(card);
  }

  const qualifyingJokers = selectedCards.filter((card) =>
    this.isReshuffleQualifyingJoker(room, card)
  );

  if (qualifyingJokers.length !== 1) {
    return {
      success: false,
      error:
        room.settings.jokerMode === 'HIDDEN'
          ? 'Submit exactly one Printed Joker.'
          : 'Submit exactly one Joker or Wild Joker.',
    };
  }

  /*
   * The remaining six cards must form exactly three doubles.
   */
  const doubleCards = selectedCards.filter(
    (card) =>
      !this.isReshuffleQualifyingJoker(room, card)
  );

  if (doubleCards.length !== 6) {
    return {
      success: false,
      error: 'Six submitted cards must form three doubles.',
    };
  }

  const pairCounts = new Map<string, number>();

  for (const card of doubleCards) {
    /*
     * A Wild Joker must never be accepted as a double.
     */
    if (isCardWildJoker(card, room.secretWildJoker)) {
      return {
        success: false,
        error: 'Wild Joker cards cannot be used as doubles.',
      };
    }

    const key = `${card.suit}-${card.rank}`;
    pairCounts.set(
      key,
      (pairCounts.get(key) || 0) + 1
    );
  }

  if (pairCounts.size !== 3) {
    return {
      success: false,
      error:
        'The six cards must contain exactly three different doubles.',
    };
  }

  for (const count of pairCounts.values()) {
    if (count !== 2) {
      return {
        success: false,
        error:
          'Each double must contain exactly two identical cards.',
      };
    }
  }

  /*
   * Everything has now been validated by the server.
   *
   * Record the request before restarting the round.
   */
  this.addSystemMessage(
    room,
    `🔄 ${player.name} submitted three doubles and a qualifying Joker. The round is being reshuffled and redealt.`
  );

  /*
   * This immediately closes the old window.
   * startRound() will reopen a fresh opportunity for the
   * newly dealt cards.
   */
  room.reshuffleWindowOpen = false;

  /*
   * IMPORTANT:
   * Keep the same round number.
   *
   * This means:
   * Round 1 → reshuffle → still Round 1
   * Round 2 → reshuffle → still Round 2
   *
   * But the entire physical deck is freshly created,
   * shuffled and dealt again.
   */
  this.startRound(room, room.roundNumber);

  return {
    success: true,
  };
}

  public playerDrop(
  roomCode: string,
  playerId: string
): { success: boolean; error?: string } {
  const room = this.rooms.get(roomCode);
  if (!room) return { success: false, error: 'Room not found' };

  if (room.phase !== 'PLAYING') {
    return { success: false, error: 'Game not currently active' };
  }

  if (room.awaitingFinalReview || room.finalReviewState) {
    return {
      success: false,
      error: 'You cannot drop after a player has declared.',
    };
  }

  const currentPlayer = room.players[room.activePlayerIndex];

  if (!currentPlayer || currentPlayer.id !== playerId) {
    return {
      success: false,
      error: 'You can only drop on your own turn.',
    };
  }

  if (currentPlayer.status !== 'ACTIVE') {
    return {
      success: false,
      error: 'Player is not active.',
    };
  }

  if (currentPlayer.hasDroppedThisRound) {
    return {
      success: false,
      error: 'You have already dropped this round.',
    };
  }

  // Drop is available only before drawing.
  if (room.turnPhase !== 'DRAW') {
    return {
      success: false,
      error: 'Drop is only available before drawing on your turn.',
    };
  }

  // Player must be below the 201 limit.
  if (currentPlayer.totalPoints >= room.settings.maxPointLimit) {
    return {
      success: false,
      error:
        'Drop is not available when your score is at or above the maximum limit.',
    };
  }
  room.reshuffleWindowOpen = false;
  const penalty =
    (currentPlayer.turnsTakenThisRound || 0) === 0 ? 20 : 40;

  currentPlayer.hasDroppedThisRound = true;
  currentPlayer.hasDrawn = false;

  this.addSystemMessage(
    room,
    `↩️ ${currentPlayer.name} dropped this round and will receive ${penalty} points.`
  );

  room.lastAction = {
    type: 'DROP',
    playerId: currentPlayer.id,
    playerName: currentPlayer.name,
    timestamp: Date.now(),
  };

  const remainingRoundPlayers = room.players.filter(
    (p) => p.status === 'ACTIVE' && !p.hasDroppedThisRound && !p.disconnectedForGame
  );

  const connectedActiveRemaining = remainingRoundPlayers.filter((p) => p.connected);

  // If everyone else has dropped or is permanently disconnected, the last remaining player wins the round.
  if (remainingRoundPlayers.length === 1) {
    this.finalizeRoundScoring(room, remainingRoundPlayers[0].id);
    this.broadcastRoomState(roomCode);
    return { success: true };
  }

  // If another player dropped and only one connected active player remains (while the other is disconnected),
  // that remaining active player is declared winner of this round, and the disconnected player is permanently skipped.
  if (connectedActiveRemaining.length === 1) {
    const disconnectedPlayers = remainingRoundPlayers.filter((p) => !p.connected);
    for (const dp of disconnectedPlayers) {
      dp.disconnectedForGame = true;
      this.addSystemMessage(
        room,
        `⛔ ${dp.name} was disconnected and is skipped for the rest of this game.`
      );
    }
    this.finalizeRoundScoring(room, connectedActiveRemaining[0].id);
    this.broadcastRoomState(roomCode);
    return { success: true };
  }

  this.advanceTurn(room);
  this.broadcastRoomState(roomCode);

  this.checkTriggerBotTurn(room);

  return { success: true };
}

  public playerDeclare(
    roomCode: string,
    playerId: string,
    finishCardId: string,
    customGroups?: string[][]
  ): { success: boolean; error?: string; isValid?: boolean } {
    const room = this.rooms.get(roomCode);
    if (!room) return { success: false, error: 'Room not found' };
    if (room.phase !== 'PLAYING') return { success: false, error: 'Game not currently active' };

    // Atomic transaction lock: prevent concurrent or double declarations
    if (room.isProcessingDeclaration) {
      return { success: false, error: 'Declaration is already being processed' };
    }

    const currentPlayer = room.players[room.activePlayerIndex];
    if (!currentPlayer || currentPlayer.id !== playerId) {
      return { success: false, error: 'Not your turn to declare' };
    }

    if (currentPlayer.status !== 'ACTIVE' || currentPlayer.hasDroppedThisRound) {
      return { success: false, error: 'Player is not active or has dropped this round' };
    }

    if (room.turnPhase !== 'DISCARD') {
      return { success: false, error: 'You must draw before declaring' };
    }
    room.reshuffleWindowOpen = false;
    room.isProcessingDeclaration = true;

    try {
      // 1. Ownership of Closing Card
      const finishIndex = currentPlayer.cards.findIndex((c) => c.id === finishCardId);
      if (finishIndex === -1) {
        room.isProcessingDeclaration = false;
        return { success: false, error: 'Selected closing card does not exist in your hand' };
      }

      // Separate finish card and 13 remaining cards
      const finishCard = currentPlayer.cards[finishIndex];
      const hand13 = currentPlayer.cards.filter((_, idx) => idx !== finishIndex);

      if (hand13.length !== 13) {
        room.isProcessingDeclaration = false;
        return { success: false, error: 'Hand must contain exactly 13 cards after closing card' };
      }

      // Check card integrity (no duplicates in remaining hand)
      const hand13Ids = new Set(hand13.map((c) => c.id));
      if (hand13Ids.size !== 13) {
        room.isProcessingDeclaration = false;
        return { success: false, error: 'Invalid hand: duplicate card detected' };
      }

      // Validate declaration:
      let isValidDeclaration = false;
      let failureReason = '';
      let declaredCombinations: CombinationGroup[] = [];

      // Check if player submitted custom groups
      if (customGroups && Array.isArray(customGroups) && customGroups.length > 0) {
        const valRes = validateSubmittedHand(hand13, customGroups, room.secretWildJoker);
        if (!valRes.isValidSubmission) {
          isValidDeclaration = false;
          failureReason = valRes.failureReason || 'Invalid hand';
        } else if (valRes.ungroupedCards.length > 0) {
          isValidDeclaration = false;
          failureReason = `All 13 cards must be grouped into valid combinations (${valRes.ungroupedCards.length} cards ungrouped)`;
        } else if (!valRes.hasRummy) {
          isValidDeclaration = false;
          failureReason = 'Missing first sequence (RUMMY)';
        } else if (!valRes.hasSeconds) {
          isValidDeclaration = false;
          failureReason = 'Missing second sequence (SECONDS or second RUMMY)';
        } else {
          isValidDeclaration = true;
          declaredCombinations = valRes.combinations;
        }
      } else {
        // Evaluate with engine if no custom groups passed
        const evalResult = evaluate13CardHand(hand13, room.secretWildJoker);
        isValidDeclaration = evalResult.isValid13;
        failureReason = evalResult.failureReason || 'Invalid combination arrangement';
        declaredCombinations = evalResult.combinations;
      }

      if (isValidDeclaration) {
        // CASE A: VALID DECLARATION
        currentPlayer.cards = hand13;
        currentPlayer.cardCount = 13;
        room.discardPile.push(finishCard);

        // Publicly reveal Wild Joker immediately to all players
        if (room.hiddenJokerState) {
          room.hiddenJokerState.wildJokerPublic = true;
          for (const p of room.players) {
            if (room.hiddenJokerState.players[p.id]) {
              room.hiddenJokerState.players[p.id].wildJokerRevealedToPlayer = true;
              room.hiddenJokerState.players[p.id].wildJokerVisibleToSelf = true;
            }
          }
        }

        this.addSystemMessage(
          room,
          `🎉 ${currentPlayer.name} successfully declared! Closing card: ${finishCard.rank} of ${finishCard.suit}. Wild Joker is now revealed!`
        );

        const cardMap13 = new Map<string, Card>();
        for (const c of hand13) {
          cardMap13.set(c.id, c);
        }

        const winnerCardGroups: Card[][] =
          customGroups && customGroups.length > 0
            ? customGroups.map((grp) => grp.map((id) => cardMap13.get(id)!).filter(Boolean))
            : declaredCombinations.map((c) => c.cards);

        // Record winner submission atomically
        room.finalHandSubmissions = new Map();
        room.finalHandSubmissions.set(currentPlayer.id, {
          groups: winnerCardGroups,
          ungroupedCardIds: [],
        });

const remainingPlayers = room.players.filter(
  (p) =>
    p.status === 'ACTIVE' &&
    p.id !== currentPlayer.id
);

const remainingActivePlayers = remainingPlayers.filter(
  (p) => !p.hasDroppedThisRound
);

const droppedPlayers = remainingPlayers.filter(
  (p) => p.hasDroppedThisRound
);

const declarerDecision: FinalReviewPlayerDecision = {
  playerId: currentPlayer.id,
  playerName: currentPlayer.name,
  canGroup: true,
  submittedGroups: winnerCardGroups,
  ungroupedCards: [],
  combinations: declaredCombinations,
  hasRummy: true,
  hasSeconds: true,
  calculatedPoints: 0,
  reason: 'Declared Winner (0 pts)',
  status: 'SUBMITTED',
};

// If nobody else is active, finalize immediately.
if (remainingActivePlayers.length === 0) {
  this.finalizeRoundScoring(
    room,
    currentPlayer.id,
    finishCard
  );
} else {
  room.awaitingFinalReview = true;

  /*
   * All players who were active at declaration time
   * are displayed in the review table.
   *
   * Dropped players are included for visibility,
   * but they are already completed and do NOT need
   * to submit a hand.
   */
  const droppedDecisions: Record<
    string,
    FinalReviewPlayerDecision
  > = {};

  for (const droppedPlayer of droppedPlayers) {
    const penalty =
      (droppedPlayer.turnsTakenThisRound || 0) === 0
        ? 20
        : 40;

    droppedDecisions[droppedPlayer.id] = {
      playerId: droppedPlayer.id,
      playerName: droppedPlayer.name,
      canGroup: false,
      submittedGroups: [],
      ungroupedCards: [...droppedPlayer.cards],
      combinations: [],
      hasRummy: false,
      hasSeconds: false,
      calculatedPoints: penalty,
      reason:
        penalty === 20
          ? 'Dropped before first draw (20 pts)'
          : 'Dropped after playing (40 pts)',
      status: 'DECLINED',
    };

    if (!room.finalHandSubmissions) {
      room.finalHandSubmissions = new Map();
    }

    room.finalHandSubmissions.set(
      droppedPlayer.id,
      {
        groups: [],
        ungroupedCardIds:
          droppedPlayer.cards.map((c) => c.id),
        couldNotGroup: true,
      }
    );
  }

  room.finalReviewState = {
    declarerId: currentPlayer.id,
    declarerName: currentPlayer.name,
    closingCard: finishCard,

    declarerGroups: winnerCardGroups,

    // Compatibility field only.
    currentReviewPlayerId:
      remainingActivePlayers.length > 0
        ? remainingActivePlayers[0].id
        : null,

    /*
     * ONLY active non-dropped players need to submit.
     * They can all review simultaneously.
     */
    reviewingPlayerIds:
      remainingActivePlayers.map((p) => p.id),

    /*
     * ALL remaining players are shown in the UI,
     * including players who dropped.
     */
    pendingPlayerIds:
      remainingPlayers.map((p) => p.id),

    /*
     * Winner is already completed.
     * Dropped players are also already completed.
     */
    completedPlayerIds: [
      currentPlayer.id,
      ...droppedPlayers.map((p) => p.id),
    ],

    playerDecisions: {
      [currentPlayer.id]: declarerDecision,
      ...droppedDecisions,
    },
  };

  this.processReviewQueue(room);
}
        room.turnStartedAt = Date.now();
        room.lastAction = {
          type: 'DECLARE',
          playerId: currentPlayer.id,
          playerName: currentPlayer.name,
          card: finishCard,
          timestamp: Date.now(),
        };

        room.isProcessingDeclaration = false;
        this.broadcastRoomState(roomCode);
        return { success: true, isValid: true };
      } else {
        // CASE B: INVALID DECLARATION
        // Rules:
        // 1. The round IMMEDIATELY ENDS.
        // 2. Declaring player receives: 80 POINTS penalty.
        // 3. All other players: ROUND POINTS = 0. Cumulative scores remain UNCHANGED.
        // 4. Other players' hands are NOT scored or evaluated.
        // 5. Check elimination (> maxPointLimit).
        // 6. If only 1 active player remains => declared FINAL WINNER.
        currentPlayer.cards = hand13;
        currentPlayer.cardCount = 13;
        room.discardPile.push(finishCard);

        this.addSystemMessage(
          room,
          `❌ ${currentPlayer.name} made an INVALID DECLARATION (${failureReason || 'Hand invalid'})! 80-point penalty applied. Round ended.`
        );

        const roundResult = calculateInvalidDeclarationScoring(
          room.players,
          currentPlayer.id,
          failureReason || 'Hand does not satisfy Rummy/Seconds requirements',
          room.secretWildJoker,
          room.roundNumber,
          room.settings.maxPointLimit,
          finishCard
        );

        // Update total points and statuses on players
        for (const summary of roundResult.playerScores) {
          const player = room.players.find((p) => p.id === summary.playerId);
          if (player) {
            player.totalPoints = summary.totalPoints;
            player.status = summary.status;
          }
        }

        // Record this round exactly once.
        // Store only points earned in this round, never cumulative totals.
        if (!room.roundHistory) {
          room.roundHistory = [];
        }

        const alreadyRecorded = room.roundHistory.some(
          (record) => record.roundNumber === roundResult.roundNumber
        );

        if (!alreadyRecorded) {
          const roundScores: Record<string, number> = {};

          for (const summary of roundResult.playerScores) {
            roundScores[summary.playerId] = summary.roundPoints;
          }

          room.roundHistory.push({
            roundNumber: roundResult.roundNumber,
            scores: roundScores,
          });
        }

        room.roundResult = roundResult;
        room.phase = roundResult.finalWinnerId ? 'MATCH_OVER' : 'ROUND_END';

        room.lastAction = {
          type: 'DECLARE',
          playerId: currentPlayer.id,
          playerName: currentPlayer.name,
          card: finishCard,
          timestamp: Date.now(),
        };

        room.isProcessingDeclaration = false;
        this.broadcastRoomState(roomCode);
        return {
          success: true,
          isValid: false,
          error: `Invalid Declaration: ${failureReason}. 80-point penalty applied.`,
        };
      }
    } catch (err: any) {
      room.isProcessingDeclaration = false;
      return { success: false, error: err?.message || 'Server error during declaration' };
    }
  }

private processReviewQueue(room: ServerRoom) {
  if (!room.finalReviewState) return;

  const reviewState = room.finalReviewState;

  // Process bots immediately because they do not need a UI interaction.
  for (const playerId of reviewState.reviewingPlayerIds) {
    const player = room.players.find((p) => p.id === playerId);

    if (!player) {
      reviewState.playerDecisions[playerId] = {
        playerId,
        playerName: playerId,
        canGroup: false,
        submittedGroups: [],
        ungroupedCards: [],
        combinations: [],
        hasRummy: false,
        hasSeconds: false,
        calculatedPoints: 80,
        reason: 'Player not found — 80 points',
        status: 'DECLINED',
      };

      if (!reviewState.completedPlayerIds.includes(playerId)) {
        reviewState.completedPlayerIds.push(playerId);
      }

      continue;
    }

    // Disconnected/inactive players are automatically assigned 80 points.
    if (
      player.status !== 'ACTIVE' ||
      (!player.isBot && !player.connected)
    ) {
      reviewState.playerDecisions[playerId] = {
        playerId,
        playerName: player.name,
        canGroup: false,
        submittedGroups: [],
        ungroupedCards: [...player.cards],
        combinations: [],
        hasRummy: false,
        hasSeconds: false,
        calculatedPoints: 80,
        reason: player.connected
          ? 'Inactive player — 80 points'
          : 'Disconnected — 80 points',
        status: 'DECLINED',
      };

      if (!room.finalHandSubmissions) {
        room.finalHandSubmissions = new Map();
      }

      room.finalHandSubmissions.set(playerId, {
        groups: [],
        ungroupedCardIds: player.cards.map((c) => c.id),
        couldNotGroup: true,
      });

      if (!reviewState.completedPlayerIds.includes(playerId)) {
        reviewState.completedPlayerIds.push(playerId);
      }

      continue;
    }

    // Bots can be evaluated immediately.
    if (player.isBot) {
      const evalRes = evaluate13CardHand(
        player.cards,
        room.secretWildJoker
      );

      if (evalRes.hasRummy && evalRes.hasSeconds) {
        const botGroups = evalRes.combinations.map((c) => c.cards);

        const ungrouped = evalRes.ungroupedCards;

        const score = ungrouped.reduce(
          (sum, c) =>
            sum + getCardPointValue(c, room.secretWildJoker),
          0
        );

        reviewState.playerDecisions[player.id] = {
          playerId: player.id,
          playerName: player.name,
          canGroup: true,
          submittedGroups: botGroups,
          ungroupedCards: ungrouped,
          combinations: evalRes.combinations,
          hasRummy: true,
          hasSeconds: true,
          calculatedPoints: score,
          reason:
            score === 0
              ? 'All cards validly grouped (0 pts)'
              : `Valid grouping (${score} pts)`,
          status: 'SUBMITTED',
        };

        if (!room.finalHandSubmissions) {
          room.finalHandSubmissions = new Map();
        }

        room.finalHandSubmissions.set(player.id, {
          groups: botGroups,
          ungroupedCardIds: ungrouped.map((c) => c.id),
        });
      } else {
        reviewState.playerDecisions[player.id] = {
          playerId: player.id,
          playerName: player.name,
          canGroup: false,
          submittedGroups: [],
          ungroupedCards: [...player.cards],
          combinations: [],
          hasRummy: false,
          hasSeconds: false,
          calculatedPoints: 80,
          reason: 'Could not group — 80 points',
          status: 'DECLINED',
        };

        if (!room.finalHandSubmissions) {
          room.finalHandSubmissions = new Map();
        }

        room.finalHandSubmissions.set(player.id, {
          groups: [],
          ungroupedCardIds: player.cards.map((c) => c.id),
          couldNotGroup: true,
        });
      }

      if (!reviewState.completedPlayerIds.includes(player.id)) {
        reviewState.completedPlayerIds.push(player.id);
      }
    }
  }

  // Every remaining HUMAN player is allowed to review simultaneously.
  // Do not advance currentReviewPlayerId one player at a time.
  const humanReviewers = reviewState.reviewingPlayerIds.filter(
    (playerId) => {
      const player = room.players.find((p) => p.id === playerId);

      return (
        player &&
        player.status === 'ACTIVE' &&
        !player.isBot &&
        player.connected &&
        !reviewState.completedPlayerIds.includes(playerId)
      );
    }
  );

  if (humanReviewers.length > 0) {
    // Keep this populated for compatibility with the existing UI.
    reviewState.currentReviewPlayerId = humanReviewers[0];
  } else {
    reviewState.currentReviewPlayerId = null;
  }

  // If all players have completed their review, score immediately.
  const allCompleted = reviewState.reviewingPlayerIds.every(
    (playerId) =>
      reviewState.completedPlayerIds.includes(playerId)
  );

  if (allCompleted) {
    const declarerId = reviewState.declarerId;
    const closingCard = reviewState.closingCard;

    reviewState.currentReviewPlayerId = null;

    this.finalizeRoundScoring(
      room,
      declarerId,
      closingCard
    );
  }
}

private advanceReviewQueue(room: ServerRoom) {
  if (!room.finalReviewState) return;

  const reviewState = room.finalReviewState;

  const completed = new Set(
    reviewState.completedPlayerIds
  );

  const remaining = reviewState.reviewingPlayerIds.filter(
    (playerId) => !completed.has(playerId)
  );

  if (remaining.length > 0) {
    // Several players may still be reviewing simultaneously.
    reviewState.currentReviewPlayerId = remaining[0];

    return;
  }

  // Everybody has completed the final review.
  reviewState.currentReviewPlayerId = null;

  const declarerId = reviewState.declarerId;
  const closingCard = reviewState.closingCard;

  this.finalizeRoundScoring(
    room,
    declarerId,
    closingCard
  );
}

  private finalizeRoundScoring(room: ServerRoom, winnerId: string, closingCard?: Card) {
    if (room.graceTimer) {
      clearTimeout(room.graceTimer);
      room.graceTimer = undefined;
    }
    room.gracePeriodPlayerId = null;
    room.gracePeriodExpiresAt = null;

    // A round may reach finalization through more than one server lifecycle path
    // (for example, final-review completion and Start Next Round).
    // Once roundResult exists for this round, scoring has already been committed.
    // Never calculate or apply the same round's score twice.
    if (room.roundResult && room.roundResult.roundNumber === room.roundNumber) {
      console.warn(
        `[Scoring] Round ${room.roundNumber} has already been finalized. Skipping duplicate scoring.`
      );
      return;
    }
    const submissions: Record<string, PlayerSubmissionData> = {};
    if (room.finalHandSubmissions) {
      for (const [pId, sub] of room.finalHandSubmissions.entries()) {
        submissions[pId] = sub;
      }
    }

    for (const player of room.players) {
      if (player.status === 'ACTIVE' && !submissions[player.id]) {
        if (room.finalReviewState?.playerDecisions[player.id]) {
          const dec = room.finalReviewState.playerDecisions[player.id];
          submissions[player.id] = {
            groups: dec.submittedGroups || [],
            ungroupedCardIds: (dec.ungroupedCards || []).map((c) => c.id),
            couldNotGroup: !dec.canGroup,
          };
        } else {
          submissions[player.id] = { groups: [], ungroupedCardIds: player.cards.map((c) => c.id), couldNotGroup: true };
        }
      }
    }

    const roundResult = calculateRoundScoring(
      room.players,
      winnerId,
      room.secretWildJoker,
      room.roundNumber,
      room.settings.maxPointLimit,
      closingCard,
      submissions
    );

    // Update total points on players
    for (const summary of roundResult.playerScores) {
      const player = room.players.find((p) => p.id === summary.playerId);
      if (player) {
        player.totalPoints = summary.totalPoints;
        player.status = summary.status;
      }
    }

    // Store exactly one authoritative round-history record.
    // These are points earned THIS ROUND, not cumulative totals.
    if (!room.roundHistory) {
      room.roundHistory = [];
    }

    const alreadyRecorded = room.roundHistory.some(
      (record) => record.roundNumber === roundResult.roundNumber
    );

    if (!alreadyRecorded) {
      const roundScores: Record<string, number> = {};

      for (const summary of roundResult.playerScores) {
        roundScores[summary.playerId] = summary.roundPoints;
      }

      room.roundHistory.push({
        roundNumber: roundResult.roundNumber,
        scores: roundScores,
      });
    }

    room.roundResult = roundResult;
    room.phase = roundResult.finalWinnerId ? 'MATCH_OVER' : 'ROUND_END';
    room.awaitingFinalReview = false;
    room.submittedPlayerIds = room.players.map((p) => p.id);
  }

  public playerSubmitFinalHand(
    roomCode: string,
    playerId: string,
    canGroup: boolean,
    groups?: (string[] | Card[] | SubmittedGroupInput)[],
    ungroupedCardIds?: string[]
  ): { success: boolean; error?: string } {
    const room = this.rooms.get(roomCode.toUpperCase());
    if (!room) return { success: false, error: 'Room not found' };

    const player = room.players.find((p) => p.id === playerId);
    if (!player) return { success: false, error: 'Player not found' };
    if (player.status === 'ELIMINATED') {
      return { success: false, error: 'Player is eliminated' };
    }

    if (!room.finalReviewState) {
      return { success: false, error: 'No active final review session' };
    }

const reviewState = room.finalReviewState;

const isAllowedReviewer =
  reviewState.reviewingPlayerIds.includes(playerId) &&
  !reviewState.completedPlayerIds.includes(playerId);

if (!isAllowedReviewer) {
  return {
    success: false,
    error: 'You are not currently allowed to submit your final review.',
  };
}
    if (!room.finalHandSubmissions) {
      room.finalHandSubmissions = new Map();
    }

    if (!canGroup) {
      room.finalHandSubmissions.set(playerId, {
  groups: [],
  ungroupedCardIds: player.cards.map((c) => c.id),
  couldNotGroup: true,
});

/*
 * CRITICAL:
 * Mark this player as completed immediately.
 *
 * Without this, the server keeps waiting for this
 * player forever even though they already submitted.
 */
if (
  !room.finalReviewState.completedPlayerIds.includes(
    playerId
  )
) {
  room.finalReviewState.completedPlayerIds.push(
    playerId
  );
}

this.addSystemMessage(
  room,
  `📋 ${player.name} could not group their hand (80 points).`
);

this.advanceReviewQueue(room);
this.processReviewQueue(room);
this.broadcastRoomState(roomCode);

return { success: true };
    }

    // Player chose "YES — GROUP MY CARDS"
    const submittedGroups = groups || [];
    const valRes = validateSubmittedHand(
      player.cards,
      submittedGroups,
      room.secretWildJoker,
      ungroupedCardIds
    );

    if (!valRes.isValidSubmission) {
      return { success: false, error: valRes.failureReason || 'Invalid hand submission' };
    }

    const isValidGrouping = valRes.hasRummy && valRes.hasSeconds;
    const calculatedPoints = valRes.calculatedPoints;
    const reason = isValidGrouping
      ? calculatedPoints === 0
        ? 'All 13 cards validly grouped (0 pts)'
        : `Valid grouping (${calculatedPoints} pts)`
      : 'Invalid grouping — 80 points';

    const cardMap = new Map<string, Card>();
    for (const c of player.cards) {
      cardMap.set(c.id, c);
    }
    const resolvedGroups: Card[][] = submittedGroups.map((grp) => {
      if (Array.isArray(grp)) {
        return grp.map((item: any) => (typeof item === 'string' ? cardMap.get(item)! : item)).filter(Boolean);
      }
      return [];
    });

room.finalReviewState.playerDecisions[playerId] = {
  playerId,
  playerName: player.name,
  canGroup: true,
  submittedGroups: resolvedGroups,
  ungroupedCards: valRes.ungroupedCards,
  combinations: valRes.combinations,
  hasRummy: valRes.hasRummy,
  hasSeconds: valRes.hasSeconds,
  calculatedPoints,
  reason,
  status: 'SUBMITTED',
};

room.finalHandSubmissions.set(playerId, {
  groups: submittedGroups,
  ungroupedCardIds,
  couldNotGroup: false,
});

/*
 * CRITICAL:
 * The player has now finished their review.
 *
 * Add them to completedPlayerIds so the server
 * knows it can finalize once every remaining
 * active player has submitted.
 */
if (
  !room.finalReviewState.completedPlayerIds.includes(
    playerId
  )
) {
  room.finalReviewState.completedPlayerIds.push(
    playerId
  );
}

this.addSystemMessage(
  room,
  `📋 ${player.name} submitted grouping: ${reason}.`
);

this.advanceReviewQueue(room);
this.processReviewQueue(room);
this.broadcastRoomState(roomCode);

return { success: true };
  }

  public playerUpdateGroups(roomCode: string, playerId: string, groups: string[][]): void {
    const room = this.rooms.get(roomCode.toUpperCase());
    if (!room) return;
    const player = room.players.find((p) => p.id === playerId);
    if (!player) return;
    if (player.hasDroppedThisRound || player.status === 'ELIMINATED') return;

    const cardMap = new Map<string, Card>();
    for (const c of player.cards) {
      cardMap.set(c.id, c);
    }

    player.groups = groups.map((grp) => grp.map((id) => cardMap.get(id)!).filter(Boolean));
  }

  public addChatMessage(roomCode: string, senderId: string, text: string) {
    const room = this.rooms.get(roomCode);
    if (!room) return;

    const sender = room.players.find((p) => p.id === senderId);
    if (!sender) return;
    if ((sender.hasDroppedThisRound || sender.status === 'ELIMINATED') && room.phase === 'PLAYING') return;

    const msg: ChatMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      senderId: sender.id,
      senderName: sender.name,
      text: text.trim().slice(0, 200),
      timestamp: Date.now(),
    };

    room.chatMessages.push(msg);
    if (room.chatMessages.length > 50) {
      room.chatMessages.shift();
    }

    this.broadcastRoomState(roomCode);
  }

  public revealHiddenJoker(
    roomCode: string,
    playerId: string,
    cardIds?: string[]
  ): {
    success: boolean;
    error?: string;
    rummyCards?: Card[];
    alreadyDrawnThisTurn?: boolean;
  } {
    const room = this.rooms.get(roomCode.toUpperCase());
    if (!room) return { success: false, error: 'Room not found' };
    if (room.phase !== 'PLAYING') return { success: false, error: 'Game not currently playing' };
    if (room.settings.jokerMode !== 'HIDDEN') {
      return { success: false, error: 'Wild Joker is already public in Open Joker mode' };
    }

    if (room.isProcessingReveal) {
      return { success: false, error: 'Reveal request is currently being processed' };
    }

    const player = room.players.find((p) => p.id === playerId);
    if (!player || player.status !== 'ACTIVE') {
      return { success: false, error: 'Player is not an active participant' };
    }

    const pState = room.hiddenJokerState?.players[playerId];

    // Check if player has already revealed Wild Joker to themselves
    if (pState?.wildJokerRevealedToPlayer || pState?.wildJokerVisibleToSelf) {
      console.warn(`[revealHiddenJoker] Rejected: Wild Joker already revealed to player ${playerId}.`);
      return { success: false, error: 'Wild Joker is already visible to you.' };
    }

    // Rule: Hidden Wild Joker / Rummy may ONLY be viewed/revealed on player's turn BEFORE drawing a card
    const isCurrentPlayerTurn = room.players[room.activePlayerIndex]?.id === playerId;
    if (!isCurrentPlayerTurn) {
      console.warn(
        `[revealHiddenJoker] Rejected: Not player's turn (playerId=${playerId}, activeIndex=${room.activePlayerIndex}, activePlayerId=${room.players[room.activePlayerIndex]?.id})`
      );
      return {
        success: false,
        error: 'You can only reveal the Wild Joker on your turn before drawing.',
      };
    }
    if (player.hasDrawn || pState?.hasDrawnThisTurn || room.turnPhase !== 'DRAW') {
      console.warn(
        `[revealHiddenJoker] Rejected: Player ${playerId} already drawn or turnPhase !== DRAW (player.hasDrawn=${player.hasDrawn}, hasDrawnThisTurn=${pState?.hasDrawnThisTurn}, turnPhase=${room.turnPhase})`
      );
      return {
        success: false,
        error: 'You cannot reveal the Wild Joker after drawing a card. You must wait until your next turn before drawing.',
      };
    }

    // If player already established natural Rummy on a previous turn (e.g. from open-pile draw),
    // they are eligible to view the secret Wild Joker on their turn before drawing without re-selecting cards.
    if (pState?.rummyRevealed) {
      pState.wildJokerRevealedToPlayer = true;
      pState.wildJokerVisibleToSelf = true;
      pState.hasViewedHiddenJokerThisRound = true;

      this.addSystemMessage(
        room,
        `👁️ ${player.name} viewed the secret Wild Joker on their turn. It remains hidden from other players.`
      );

      this.broadcastRoomState(room.roomCode);

      return {
        success: true,
        rummyCards: pState.rummyCards || [],
        alreadyDrawnThisTurn: false,
      };
    }

    room.isProcessingReveal = true;

    try {
      // 3-Card Selection Validation: Must be exactly 3 card IDs
      if (!cardIds || !Array.isArray(cardIds) || cardIds.length !== 3) {
        console.warn(`[revealHiddenJoker] Rejected: cardIds length is ${cardIds?.length} (expected 3)`);
        return {
          success: false,
          error: 'You must select exactly 3 natural cards that form a valid Rummy.',
        };
      }

// Authoritative check on actual server cards (COMPLETELY ignoring frontend groups)
const validation = validateNaturalRummy3Cards(
  cardIds,
  player.cards,
  room.secretWildJoker
);

if (!validation.valid || !validation.cards) {
  console.warn(
    `[revealHiddenJoker] Rejected by validateNaturalRummy3Cards: ${validation.error}`
  );

  return {
    success: false,
    error: validation.error || 'The selected cards do not form a valid natural Rummy.',
  };
}

      const valid3Cards = validation.cards;

      if (!room.hiddenJokerState) {
        room.hiddenJokerState = {
          openingPlayerId: room.openingPlayerId,
          wildJokerPublic: false,
          revealedByPlayerId: null,
          revealedByName: null,
          revealedCards: [],
          players: {},
        };
      }

      if (!room.hiddenJokerState.players[playerId]) {
        room.hiddenJokerState.players[playerId] = {
          rummyRevealed: false,
          rummyCardIds: [],
          rummyCards: [],
          canDrawFromOpenPile: false,
          wildJokerRevealedToPlayer: false,
          wildJokerVisibleToSelf: false,
          hasDrawnThisTurn: false,
          openingTurnOpenPilePrivilegeUsed: false,
          hasViewedHiddenJokerThisRound: false,
        };
      }

      const playerStatus = room.hiddenJokerState.players[playerId];
      playerStatus.rummyRevealed = true;
      playerStatus.rummyCardIds = valid3Cards.map((c) => c.id);
      playerStatus.rummyCards = valid3Cards;
      playerStatus.canDrawFromOpenPile = true;
      playerStatus.wildJokerRevealedToPlayer = true; // Visible ONLY to this player!
      playerStatus.wildJokerVisibleToSelf = true;
      playerStatus.hasViewedHiddenJokerThisRound = true;

      // DO NOT set room.hiddenJokerState.wildJokerPublic = true!
      // The Wild Joker remains hidden to all other players!
      room.hiddenJokerState.revealedByPlayerId = player.id;
      room.hiddenJokerState.revealedByName = player.name;
      room.hiddenJokerState.revealedCards = valid3Cards;

      const suitSymbols: Record<string, string> = { S: '♠', H: '♥', D: '♦', C: '♣', JOKER: '★' };
      const rummyText = valid3Cards.map((c) => `${c.rank}${suitSymbols[c.suit] || c.suit}`).join(' ');

      this.addSystemMessage(
        room,
        `🃏 ${player.name} showed a 3-card natural Rummy [${rummyText}]! The Wild Joker remains hidden from other players.`
      );

      const revealEventPayload: RummyRevealEvent = {
        eventId: `rummy-rev-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        playerId: player.id,
        playerName: player.name,
        rummyCardIds: valid3Cards.map((c) => c.id),
        rummyCards: valid3Cards,
        wildJoker: null, // CRITICAL: NEVER leak Wild Joker to the room!
        alreadyDrawnThisTurn: false,
        timestamp: Date.now(),
        message: `${player.name} showed a 3-card natural Rummy [${rummyText}]! The Wild Joker remains hidden.`,
      };

      console.log(
        `[revealHiddenJoker] SUCCESS: ${player.name} (${player.id}) revealed cards ${valid3Cards.map((c) => c.id).join(', ')}. Broadcasting event ${revealEventPayload.eventId}`
      );

      // Broadcast the Rummy reveal event to all players in the room WITHOUT Wild Joker!
      this.io.to(room.roomCode).emit('hiddenJoker:rummyRevealed', revealEventPayload);
      for (const p of room.players) {
        if (p.socketId && p.connected) {
          this.io.to(p.socketId).emit('hiddenJoker:rummyRevealed', revealEventPayload);
        }
      }

      // Broadcast personalized state to all players
      this.broadcastRoomState(room.roomCode);

      return {
        success: true,
        rummyCards: valid3Cards,
        alreadyDrawnThisTurn: false,
      };
    } finally {
      room.isProcessingReveal = false;
    }
  }

  private advanceTurn(room: ServerRoom) {
    // If the finishing player was the opening player, mark opening privilege consumed
    const currentActiveId = room.players[room.activePlayerIndex]?.id;
    if (currentActiveId === room.openingPlayerId && room.hiddenJokerState?.players[currentActiveId]) {
      room.hiddenJokerState.players[currentActiveId].openingTurnOpenPilePrivilegeUsed = true;
      if (!room.hiddenJokerState.players[currentActiveId].rummyRevealed) {
        room.hiddenJokerState.players[currentActiveId].canDrawFromOpenPile = false;
      }
    }

    if (!room.roundTurnOrder || room.roundTurnOrder.length === 0) {
      room.roundTurnOrder = room.players
        .filter(
          (p) =>
            p.status === 'ACTIVE' &&
            !p.disconnectedForGame
        )
        .map((p) => p.id);
    }

    let orderIndex = room.roundTurnOrder.indexOf(currentActiveId);
    if (orderIndex === -1) orderIndex = 0;

    let nextPlayerId = '';
    let attempts = 0;
    while (attempts < room.roundTurnOrder.length) {
      orderIndex = (orderIndex + 1) % room.roundTurnOrder.length;
      const candidateId = room.roundTurnOrder[orderIndex];
      const p = room.players.find((pl) => pl.id === candidateId);
      if (
        p &&
        p.status === 'ACTIVE' &&
        !p.disconnectedForGame &&
        !p.hasDroppedThisRound
      ) {
        nextPlayerId = candidateId;
        break;
      }
      attempts++;
    }

   if (nextPlayerId) {
  const pIndex = room.players.findIndex(
    (p) => p.id === nextPlayerId
  );

  if (pIndex !== -1) {
    room.activePlayerIndex = pIndex;
  }
} else {
  // There is no eligible player who can take another turn.
  const activeNonDropped = room.players.filter(
    (p) => p.status === 'ACTIVE' && !p.hasDroppedThisRound && !p.disconnectedForGame
  );
  if (activeNonDropped.length === 1) {
    this.finalizeRoundScoring(room, activeNonDropped[0].id);
    this.broadcastRoomState(room.roomCode);
    return;
  }
  return;
}

    const nextPlayer = room.players[room.activePlayerIndex];

    room.turnPhase = 'DRAW';

    // Reset the turn stopwatch for the NEW active player.
    // This is only an informational timer.
    // There is NO time limit and NO automatic action.
    room.turnStartedAt = Date.now();

    // If the next player is disconnected, trigger their 30s reconnection grace period
    if (
      nextPlayer &&
      !nextPlayer.connected &&
      nextPlayer.status === 'ACTIVE' &&
      !nextPlayer.disconnectedForGame &&
      !nextPlayer.hasDroppedThisRound
    ) {
      this.startReconnectionGracePeriod(room, nextPlayer);
    } else {
      if (room.graceTimer) {
        clearTimeout(room.graceTimer);
        room.graceTimer = undefined;
      }
      room.gracePeriodPlayerId = null;
      room.gracePeriodExpiresAt = null;
    }

for (const p of room.players) {
  p.hasDrawn = false;

  if (room.hiddenJokerState?.players[p.id]) {
    const pStatus = room.hiddenJokerState.players[p.id];

    pStatus.hasDrawnThisTurn = false;

    // Authoritative re-evaluation of canDrawFromOpenPile
    pStatus.canDrawFromOpenPile =
      pStatus.rummyRevealed ||
      (
        p.id === room.openingPlayerId &&
        pStatus.openingTurnOpenPilePrivilegeUsed !== true
      );
  }
}
  }

  private checkTriggerBotTurn(room: ServerRoom) {
    if (room.phase !== 'PLAYING') return;

    const current = room.players[room.activePlayerIndex];
    if (!current || !current.isBot || current.status !== 'ACTIVE') return;

    // Simulate realistic bot thinking delay
    setTimeout(() => {
      this.executeBotTurn(room.roomCode, current.id);
    }, 1500);
  }

  private executeBotTurn(roomCode: string, botId: string) {
    const room = this.rooms.get(roomCode);
    if (!room || room.phase !== 'PLAYING') return;

    const bot = room.players[room.activePlayerIndex];
    if (!bot || bot.id !== botId) return;

    // In Hidden Joker mode, if bot has a natural rummy and hasn't revealed yet, reveal before drawing!
    if (room.settings.jokerMode === 'HIDDEN' && !room.hiddenJokerState?.players[botId]?.rummyRevealed) {
      const naturalRummy = findNaturalRummy(bot.cards, room.secretWildJoker);
      if (naturalRummy && naturalRummy.length >= 3) {
        this.revealHiddenJoker(roomCode, botId, naturalRummy.slice(0, 3).map((c) => c.id));
      }
    }

    // 1. Draw card: check if open discard pile card helps or draw from closed pile
    let pileToDraw: 'closed' | 'open' = 'closed';
    if (room.discardPile.length > 0) {
      const topDiscard = room.discardPile[room.discardPile.length - 1];
      const openCheck = this.canPlayerDrawFromOpenPile(room, botId);

      if (openCheck.allowed) {
        if (openCheck.completesRummy) {
          pileToDraw = 'open';
        } else if (isCardWildJoker(topDiscard, room.secretWildJoker)) {
          if (room.settings.jokerMode === 'OPEN' || room.hiddenJokerState?.players[botId]?.rummyRevealed) {
            pileToDraw = 'open';
          }
        } else {
          const matchingSuit = bot.cards.filter((c) => c.suit === topDiscard.suit);
          if (matchingSuit.length >= 2) {
            pileToDraw = 'open';
          }
        }
      }
    }

    this.playerDrawCard(roomCode, botId, pileToDraw);

    // After draw, short pause before discarding or declaring
    setTimeout(() => {
      const refreshedRoom = this.rooms.get(roomCode);
      if (!refreshedRoom || refreshedRoom.phase !== 'PLAYING') return;
      const refreshedBot = refreshedRoom.players[refreshedRoom.activePlayerIndex];
      if (!refreshedBot || refreshedBot.id !== botId) return;

      // Check if bot can declare with any card as finish card
      for (let i = 0; i < refreshedBot.cards.length; i++) {
        const finishCard = refreshedBot.cards[i];
        const remaining = refreshedBot.cards.filter((_, idx) => idx !== i);
        const evalRes = evaluate13CardHand(remaining, refreshedRoom.secretWildJoker);
        if (evalRes.isValid13) {
          this.playerDeclare(roomCode, botId, finishCard.id);
          return;
        }
      }

      // Otherwise discard the highest value card that is not a joker
      let discardCard = refreshedBot.cards[0];
      let maxPoints = -1;

      for (const c of refreshedBot.cards) {
        if (!isCardWildJoker(c, refreshedRoom.secretWildJoker)) {
          const pts = getCardPointValue(c, refreshedRoom.secretWildJoker);
          if (pts > maxPoints) {
            maxPoints = pts;
            discardCard = c;
          }
        }
      }

      this.playerDiscardCard(roomCode, botId, discardCard.id);
    }, 1200);
  }

  private addSystemMessage(room: ServerRoom, text: string) {
    room.chatMessages.push({
      id: `sys-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      senderId: 'system',
      senderName: 'Dealer',
      text,
      timestamp: Date.now(),
      isSystem: true,
    });
    if (room.chatMessages.length > 50) {
      room.chatMessages.shift();
    }
  }

  public getSanitizedRoomStateForPlayer(
    room: ServerRoom,
    recipientPlayerId: string
  ): GameRoomState {
    const isRoundOver = room.phase === 'ROUND_END' || room.phase === 'MATCH_OVER';

    // In Hidden Joker mode, the Wild Joker becomes globally public ONLY after a successful declaration.
    // Invalid declarations, intermediate gameplay, and normal play keep the Wild Joker hidden from the room.
    const isSuccessfulDeclarationEnd =
      isRoundOver &&
      room.roundResult != null &&
      !room.roundResult.isInvalidDeclaration;

    const isGloballyPublic =
      room.settings.jokerMode === 'OPEN' ||
      room.hiddenJokerState?.wildJokerPublic === true ||
      room.awaitingFinalReview === true ||
      isSuccessfulDeclarationEnd;

    const recipientStatus = room.hiddenJokerState?.players[recipientPlayerId];
    const isVisibleToRecipient =
      isGloballyPublic || recipientStatus?.wildJokerRevealedToPlayer === true;

    // Anti-Cheat: In Hidden Joker mode, NEVER send wild joker card to client until authorized or round ends!
    let visibleWildJoker: Card | null = null;
    if (isVisibleToRecipient) {
      visibleWildJoker = room.secretWildJoker;
    }

    const activePlayer = room.players[room.activePlayerIndex];
    const recipientPlayer = room.players.find(
      (p) => p.id === recipientPlayerId
    );

    const isRecipientSpectator =
      recipientPlayer != null &&
      (recipientPlayer.hasDroppedThisRound === true ||
        recipientPlayer.status === 'ELIMINATED');

    // Anti-Cheat: Redact other players' private cards unless round is over
    const sanitizedPlayers: Player[] = room.players.map((p) => {
      if (p.id === recipientPlayerId || isRoundOver) {
        return {
          ...p,
          cards: [...p.cards],
          groups: p.groups ? [...p.groups] : undefined,
        };
      }

      // Dropped or eliminated player spectator mode: can view opponent hands/groups during active round
      if (isRecipientSpectator && room.phase === 'PLAYING') {
        let specGroups: Card[][] | undefined = undefined;
        if (p.groups && p.groups.length > 0) {
          specGroups = p.groups.map((g) => [...g]);
        } else if (p.cards && p.cards.length > 0) {
          specGroups = [[...p.cards]];
        }
        return {
          ...p,
          cards: [],
          spectatorGroups: specGroups,
          groups: undefined,
        };
      }

      return {
        ...p,
        cards: [], // Redacted for anti-cheat
        groups: undefined,
      };
    });

const reshuffleAvailableForPlayer =
  room.reshuffleWindowOpen &&
  recipientPlayer != null &&
  this.hasReshufflePattern(room, recipientPlayer);
    return {
      roomCode: room.roomCode,
      phase: room.phase,
      settings: room.settings,
      deckCount: room.deckCount,
      players: sanitizedPlayers,
      activePlayerIndex: room.activePlayerIndex,
      currentTurnPlayerId: activePlayer ? activePlayer.id : null,
      turnPhase: room.turnPhase,
      turnStartedAt: room.turnStartedAt,
      gracePeriodPlayerId: room.gracePeriodPlayerId || null,
      gracePeriodExpiresAt: room.gracePeriodExpiresAt || null,
      reshuffleAvailableForPlayer,
      drawPileCount: room.drawPile.length,
      discardPile: room.discardPile,
      wildJokerCard: visibleWildJoker,
      isWildJokerHidden: room.settings.jokerMode === 'HIDDEN' && !isVisibleToRecipient,
      roundNumber: room.roundNumber,
      openingPlayerId: room.openingPlayerId,
      baseTurnOrder: room.baseTurnOrder,
      roundTurnOrder: room.roundTurnOrder,
      hiddenJokerState: room.hiddenJokerState,
      turnOrderSelection: room.turnOrderSelection,
      lastAction: room.lastAction,
      lastDrawAction: room.lastDrawAction,
      lastDiscardAction: room.lastDiscardAction,
      roundResult: room.roundResult,
      chatMessages: room.chatMessages,
      submittedPlayerIds: room.submittedPlayerIds || [],
      awaitingFinalReview: room.awaitingFinalReview || false,
      finalReviewState: room.finalReviewState || null,
      roundHistory: room.roundHistory || [],
    };
  }

  public broadcastRoomState(roomCode: string) {
    const room = this.rooms.get(roomCode);
    if (!room) return;

    for (const player of room.players) {
      if (player.socketId && player.connected) {
        const state = this.getSanitizedRoomStateForPlayer(room, player.id);
        this.io.to(player.socketId).emit('room:state', state);
      }
    }
  }

  private generateRoomCode(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return this.rooms.has(code) ? this.generateRoomCode() : code;
  }
}
