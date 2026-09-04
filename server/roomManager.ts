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
} from '../src/game/types';
import { dealCards } from '../src/game/deck';
import { evaluate13CardHand } from '../src/game/handEvaluator';
import { classifyCombination } from '../src/game/combinationValidator';
import {
  calculateRoundScoring,
  calculateInvalidDeclarationScoring,
  PlayerSubmissionData,
} from '../src/game/scoring';
import { validateSubmittedHand, SubmittedGroupInput } from '../src/game/submittedHandValidator';
import { getCardPointValue, isCardWildJoker, isPrintedJoker, getEffectiveWildJokerRank, SUIT_SYMBOLS } from '../src/game/rules';
import { findNaturalRummy, findNaturalRummyWithCard, validateNaturalRummy3Cards } from '../src/game/rummyDetector';
import { runTurnOrderMiniGame, calculateRotatedTurnOrder } from '../src/game/turnOrder';

interface ServerRoom {
  roomCode: string;
  phase: GamePhase;
  settings: GameSettings;
  deckCount: number;
  players: Player[];
  activePlayerIndex: number;
  turnPhase: 'DRAW' | 'DISCARD';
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
  roundResult: GameRoomState['roundResult'];
  chatMessages: ChatMessage[];
  turnTimer?: NodeJS.Timeout;
  isProcessingDeclaration?: boolean;
  roundTransitionInProgress?: boolean;
  finalHandSubmissions?: Map<
    string,
    { groups: (string[] | Card[] | SubmittedGroupInput)[]; ungroupedCardIds?: string[] }
  >;
  submittedPlayerIds?: string[];
  awaitingFinalReview?: boolean;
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
    };

    const room: ServerRoom = {
      roomCode,
      phase: 'LOBBY',
      settings,
      deckCount: settings.maxPlayers <= 3 ? 1 : 2,
      players: [hostPlayer],
      activePlayerIndex: 0,
      turnPhase: 'DRAW',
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
      return { success: false, error: 'Room not found. Please check the room code.' };
    }

    // Check if player is reconnecting
    const existingPlayer = room.players.find((p) => p.id === playerId);
    if (existingPlayer) {
      existingPlayer.socketId = socketId;
      existingPlayer.connected = true;
      this.socketToPlayer.set(socketId, { roomCode: room.roomCode, playerId });
      this.broadcastRoomState(room.roomCode);
      return { success: true, player: existingPlayer };
    }

    // New player joining
    if (room.phase !== 'LOBBY') {
      return { success: false, error: 'Game is already in progress.' };
    }

    if (room.players.length >= room.settings.maxPlayers) {
      return { success: false, error: 'Room is already full.' };
    }

    const newPlayer: Player = {
      id: playerId,
      socketId,
      name: playerName.trim() || `Player ${room.players.length + 1}`,
      isHost: room.players.length === 0,
      isBot: false,
      connected: true,
      cards: [],
      cardCount: 0,
      totalPoints: 0,
      status: 'ACTIVE',
      hasDrawn: false,
    };

    room.players.push(newPlayer);
    this.socketToPlayer.set(socketId, { roomCode: room.roomCode, playerId });

    this.addSystemMessage(room, `${newPlayer.name} joined the room.`);
    this.broadcastRoomState(room.roomCode);

    return { success: true, player: newPlayer };
  }

  public addBot(roomCode: string): { success: boolean; error?: string } {
    const room = this.rooms.get(roomCode);
    if (!room) return { success: false, error: 'Room not found' };
    if (room.phase !== 'LOBBY') return { success: false, error: 'Cannot add bots during game' };
    if (room.players.length >= room.settings.maxPlayers) {
      return { success: false, error: 'Room is full' };
    }

    const botNames = ['Arun AI', 'Karthik AI', 'Rahul AI', 'Priya AI', 'Vikram AI'];
    const usedNames = new Set(room.players.map((p) => p.name));
    const availableName =
      botNames.find((n) => !usedNames.has(n)) || `Bot ${room.players.length + 1}`;

    const botId = `bot-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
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
    };

    room.players.push(botPlayer);
    this.addSystemMessage(room, `${botPlayer.name} joined the table.`);
    this.broadcastRoomState(room.roomCode);
    return { success: true };
  }

  public removePlayer(roomCode: string, playerId: string): boolean {
    const room = this.rooms.get(roomCode);
    if (!room) return false;

    if (room.phase === 'LOBBY') {
      const idx = room.players.findIndex((p) => p.id === playerId);
      if (idx !== -1) {
        const removed = room.players[idx];
        room.players.splice(idx, 1);
        if (removed.isHost && room.players.length > 0) {
          room.players[0].isHost = true;
        }
        this.addSystemMessage(room, `${removed.name} left the room.`);
        this.broadcastRoomState(room.roomCode);
        return true;
      }
    }
    return false;
  }

  public handleDisconnect(socketId: string) {
    const info = this.socketToPlayer.get(socketId);
    if (!info) return;

    const { roomCode, playerId } = info;
    const room = this.rooms.get(roomCode);
    if (!room) return;

    const player = room.players.find((p) => p.id === playerId);
    if (player) {
      player.connected = false;
      this.addSystemMessage(room, `${player.name} got disconnected.`);
      this.broadcastRoomState(roomCode);
    }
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

    // 1. Verify current game phase is ROUND_END
    if (room.phase !== 'ROUND_END') {
      console.warn(`[NextRound] Invalid phase: ${room.phase}. Expected ROUND_END.`);
      return { success: false, error: 'Cannot start next round: current round is not finished.' };
    }

    // 2. Prevent concurrent / duplicate next-round transitions
    if (room.roundTransitionInProgress) {
      console.warn(`[NextRound] Transition already in progress for room ${roomCode}`);
      return { success: false, error: 'Next round is already being prepared. Please wait.' };
    }

    // 3. Verify requester is authorized (Host, or if host is eliminated, first active player)
    let host = room.players.find((p) => p.isHost);
    if (host && host.status === 'ELIMINATED') {
      const nextActive = room.players.find((p) => p.status === 'ACTIVE');
      if (nextActive) {
        host.isHost = false;
        nextActive.isHost = true;
        host = nextActive;
        this.addSystemMessage(room, `${nextActive.name} is now the room host.`);
      }
    }

    if (!host || requestingPlayerId !== host.id) {
      console.warn(`[NextRound] Unauthorized player ${requestingPlayerId}. Current host is ${host?.id}`);
      return { success: false, error: 'Only the room host can start the next round.' };
    }

    // 4. Verify at least 2 active players remain
    const activePlayers = room.players.filter((p) => p.status === 'ACTIVE');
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

    // 5. If round was still awaiting final review when host starts next round, finalize scoring now
    if (room.awaitingFinalReview) {
      const winnerId = room.roundResult?.winnerId || room.openingPlayerId || activePlayers[0].id;
      const closingCard = room.discardPile[room.discardPile.length - 1];
      this.finalizeRoundScoring(room, winnerId, closingCard);
    }

    // 6. Lock transition and deal next round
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
    room.turnOrderSelection = null;
    room.roundNumber = roundNumber;
    room.phase = 'PLAYING';
    room.roundResult = null;
    room.lastAction = undefined;
    room.isProcessingDeclaration = false;
    room.isProcessingReveal = false;
    room.finalHandSubmissions = new Map();
    room.submittedPlayerIds = [];
    room.awaitingFinalReview = false;

    const activePlayers = room.players.filter((p) => p.status === 'ACTIVE');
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

    // Deck sizing: 2 or 3 active players -> 1 deck; 4-6 active players -> 2 decks
    room.deckCount = activePlayers.length <= 3 ? 1 : 2;

    // Deal 13 fresh cards to each active player using the new round number for unique IDs
    const deal = dealCards(activeIds, activePlayers.length, roundNumber);
    room.drawPile = deal.drawPile;
    room.discardPile = deal.discardPile;
    room.secretWildJoker = deal.wildJokerCard;

    for (const p of room.players) {
      if (p.status === 'ACTIVE') {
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
        topDiscard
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
    pile: 'closed' | 'open'
  ): { success: boolean; error?: string } {
    const room = this.rooms.get(roomCode);
    if (!room) return { success: false, error: 'Room not found' };
    if (room.phase !== 'PLAYING') return { success: false, error: 'Game not currently active' };

    const currentPlayer = room.players[room.activePlayerIndex];
    if (!currentPlayer || currentPlayer.id !== playerId) {
      return { success: false, error: 'Not your turn' };
    }

    if (room.turnPhase !== 'DRAW') {
      return { success: false, error: 'You have already drawn a card this turn' };
    }

    let drawnCard: Card | undefined;
    let completedRummyViaOpenCard: Card[] | null = null;

    if (pile === 'closed') {
      if (room.drawPile.length === 0) {
        // Recycle discard pile (leaving top card) if draw pile is empty
        if (room.discardPile.length <= 1) {
          return { success: false, error: 'No cards available to draw' };
        }
        const topDiscard = room.discardPile.pop()!;
        room.drawPile = room.discardPile.reverse();
        room.discardPile = [topDiscard];
      }
      drawnCard = room.drawPile.pop();
    } else {
      if (room.discardPile.length === 0) {
        return { success: false, error: 'Discard pile is empty' };
      }

      // Authoritative Hidden Joker Check:
      if (room.settings.jokerMode === 'HIDDEN') {
        const check = this.canPlayerDrawFromOpenPile(room, playerId);
        if (!check.allowed) {
          return {
            success: false,
            error: check.reason || 'In Hidden Joker mode, open pile is locked unless you have a Rummy or this card completes one.',
          };
        }
        completedRummyViaOpenCard = check.completesRummy || null;
      }

      drawnCard = room.discardPile.pop();
    }

    if (!drawnCard) {
      return { success: false, error: 'Failed to draw card' };
    }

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

        // The Wild Joker remains HIDDEN!
        // room.hiddenJokerState.wildJokerPublic remains false
        room.hiddenJokerState.revealedCards = completedRummyViaOpenCard;

        const suitSymbols: Record<string, string> = { S: '♠', H: '♥', D: '♦', C: '♣', JOKER: '★' };
        const rummyText = completedRummyViaOpenCard
          .map((c) => `${c.rank}${suitSymbols[c.suit] || c.suit}`)
          .join(' ');

        this.addSystemMessage(
          room,
          `🃏 ${currentPlayer.name} picked ${drawnCard.rank}${suitSymbols[drawnCard.suit] || drawnCard.suit} from the open pile to establish a valid natural Rummy [${rummyText}]! The Wild Joker remains hidden.`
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

    if (room.turnPhase !== 'DISCARD') {
      return { success: false, error: 'You must draw a card before discarding' };
    }

    const cardIndex = currentPlayer.cards.findIndex((c) => c.id === cardId);
    if (cardIndex === -1) {
      return { success: false, error: 'Card not in your hand' };
    }

    const [discardedCard] = currentPlayer.cards.splice(cardIndex, 1);
    currentPlayer.cardCount = currentPlayer.cards.length;
    currentPlayer.hasDrawn = false;
    room.discardPile.push(discardedCard);

    room.lastAction = {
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

    if (currentPlayer.status !== 'ACTIVE') {
      return { success: false, error: 'Player is not active' };
    }

    if (room.turnPhase !== 'DISCARD') {
      return { success: false, error: 'You must draw before declaring' };
    }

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

        this.addSystemMessage(
          room,
          `🎉 ${currentPlayer.name} successfully declared! ROUND WINNER! Closing card: ${finishCard.rank} of ${finishCard.suit}`
        );

        // Record winner submission atomically
        room.finalHandSubmissions = new Map();
        const winnerGroups =
          customGroups && customGroups.length > 0
            ? customGroups
            : declaredCombinations.map((c) => c.cards.map((card) => card.id));
        room.finalHandSubmissions.set(currentPlayer.id, {
          groups: winnerGroups,
          ungroupedCardIds: [],
        });

        // Auto-submit active bots with their current hand grouping
        for (const player of room.players) {
          if (player.status === 'ACTIVE' && player.isBot && player.id !== currentPlayer.id) {
            const botGroups =
              player.groups && player.groups.length > 0
                ? player.groups
                : [player.cards.map((c) => c.id)];
            room.finalHandSubmissions.set(player.id, {
              groups: botGroups,
              ungroupedCardIds: [],
            });
          }
        }

        // Check if all active players have submitted
        const activePlayers = room.players.filter((p) => p.status === 'ACTIVE');
        const allSubmitted = activePlayers.every((p) => room.finalHandSubmissions!.has(p.id));

        if (allSubmitted) {
          this.finalizeRoundScoring(room, currentPlayer.id, finishCard);
        } else {
          room.phase = 'ROUND_END';
          room.awaitingFinalReview = true;
          room.submittedPlayerIds = Array.from(room.finalHandSubmissions.keys());
        }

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

  private finalizeRoundScoring(room: ServerRoom, winnerId: string, closingCard?: Card) {
    const submissions: Record<string, PlayerSubmissionData> = {};
    if (room.finalHandSubmissions) {
      for (const [pId, sub] of room.finalHandSubmissions.entries()) {
        submissions[pId] = sub;
      }
    }

    // For any active player who has not submitted yet, use their current in-hand groups or mark all cards ungrouped
    for (const player of room.players) {
      if (player.status === 'ACTIVE' && !submissions[player.id]) {
        if (player.groups && player.groups.length > 0) {
          submissions[player.id] = { groups: player.groups, ungroupedCardIds: [] };
        } else {
          submissions[player.id] = { groups: [], ungroupedCardIds: player.cards.map((c) => c.id) };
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

    room.roundResult = roundResult;
    room.phase = roundResult.finalWinnerId ? 'MATCH_OVER' : 'ROUND_END';
    room.awaitingFinalReview = false;
    room.submittedPlayerIds = room.players.map((p) => p.id);
  }

  public playerSubmitFinalHand(
    roomCode: string,
    playerId: string,
    groups: (string[] | Card[] | SubmittedGroupInput)[],
    ungroupedCardIds?: string[]
  ): { success: boolean; error?: string } {
    const room = this.rooms.get(roomCode.toUpperCase());
    if (!room) return { success: false, error: 'Room not found' };

    // Atomic guard: if already submitted, ignore duplicates
    if (!room.finalHandSubmissions) {
      room.finalHandSubmissions = new Map();
    }
    if (room.finalHandSubmissions.has(playerId)) {
      return { success: true };
    }

    const player = room.players.find((p) => p.id === playerId);
    if (!player) return { success: false, error: 'Player not found' };
    if (player.status === 'ELIMINATED') {
      return { success: false, error: 'Player is eliminated' };
    }

    // Validate submission against player's hand
    const valRes = validateSubmittedHand(
      player.cards,
      groups,
      room.secretWildJoker,
      ungroupedCardIds
    );

    if (!valRes.isValidSubmission) {
      return { success: false, error: valRes.failureReason || 'Invalid hand submission' };
    }

    // Record submission atomically
    room.finalHandSubmissions.set(playerId, {
      groups,
      ungroupedCardIds,
    });
    room.submittedPlayerIds = Array.from(room.finalHandSubmissions.keys());

    // Check if all active players have submitted
    const activePlayers = room.players.filter((p) => p.status === 'ACTIVE');
    const allSubmitted = activePlayers.every((p) => room.finalHandSubmissions!.has(p.id));

    if (allSubmitted) {
      const winnerId = room.roundResult?.winnerId || room.openingPlayerId || activePlayers[0].id;
      const closingCard = room.discardPile[room.discardPile.length - 1];
      this.finalizeRoundScoring(room, winnerId, closingCard);
    }

    this.broadcastRoomState(roomCode);
    return { success: true };
  }

  public playerUpdateGroups(roomCode: string, playerId: string, groups: string[][]): void {
    const room = this.rooms.get(roomCode.toUpperCase());
    if (!room) return;
    const player = room.players.find((p) => p.id === playerId);
    if (!player) return;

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

    // Check if player has already revealed and Wild Joker is already visible to them
    if (pState?.wildJokerRevealedToPlayer || pState?.rummyRevealed) {
      console.warn(`[revealHiddenJoker] Rejected: Player ${playerId} has already revealed natural Rummy.`);
      return { success: false, error: 'You have already revealed your natural Rummy.' };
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
      const validation = validateNaturalRummy3Cards(cardIds, player.cards, room.secretWildJoker);
      if (!validation.valid || !validation.cards) {
        console.warn(`[revealHiddenJoker] Rejected by validateNaturalRummy3Cards: ${validation.error}`);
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
      room.roundTurnOrder = room.players.filter((p) => p.status === 'ACTIVE').map((p) => p.id);
    }

    let orderIndex = room.roundTurnOrder.indexOf(currentActiveId);
    if (orderIndex === -1) orderIndex = 0;

    let nextPlayerId = '';
    let attempts = 0;
    while (attempts < room.roundTurnOrder.length) {
      orderIndex = (orderIndex + 1) % room.roundTurnOrder.length;
      const candidateId = room.roundTurnOrder[orderIndex];
      const p = room.players.find((pl) => pl.id === candidateId);
      if (p && p.status === 'ACTIVE') {
        nextPlayerId = candidateId;
        break;
      }
      attempts++;
    }

    if (nextPlayerId) {
      const pIndex = room.players.findIndex((p) => p.id === nextPlayerId);
      if (pIndex !== -1) {
        room.activePlayerIndex = pIndex;
      }
    } else {
      room.activePlayerIndex = (room.activePlayerIndex + 1) % room.players.length;
    }

    room.turnPhase = 'DRAW';
    for (const p of room.players) {
      p.hasDrawn = false;
      if (room.hiddenJokerState?.players[p.id]) {
        const pStatus = room.hiddenJokerState.players[p.id];
        pStatus.hasDrawnThisTurn = false;
        // Authoritative re-evaluation of canDrawFromOpenPile
        pStatus.canDrawFromOpenPile =
          pStatus.rummyRevealed ||
          (p.id === room.openingPlayerId && pStatus.openingTurnOpenPilePrivilegeUsed !== true);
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
    const isGloballyPublic =
      room.settings.jokerMode === 'OPEN' ||
      isRoundOver ||
      room.hiddenJokerState?.wildJokerPublic === true;

    const recipientStatus = room.hiddenJokerState?.players[recipientPlayerId];
    const isVisibleToRecipient =
      isGloballyPublic || recipientStatus?.wildJokerRevealedToPlayer === true;

    // Anti-Cheat: In Hidden Joker mode, NEVER send wild joker card to client until authorized or round ends!
    let visibleWildJoker: Card | null = null;
    if (isVisibleToRecipient) {
      visibleWildJoker = room.secretWildJoker;
    }

    // Anti-Cheat: Redact other players' private cards unless round is over
    const sanitizedPlayers: Player[] = room.players.map((p) => {
      if (p.id === recipientPlayerId || isRoundOver) {
        return {
          ...p,
          cards: [...p.cards],
          groups: p.groups ? [...p.groups] : undefined,
        };
      }
      return {
        ...p,
        cards: [], // Redacted for anti-cheat
        groups: undefined,
      };
    });

    const activePlayer = room.players[room.activePlayerIndex];

    return {
      roomCode: room.roomCode,
      phase: room.phase,
      settings: room.settings,
      deckCount: room.deckCount,
      players: sanitizedPlayers,
      activePlayerIndex: room.activePlayerIndex,
      currentTurnPlayerId: activePlayer ? activePlayer.id : null,
      turnPhase: room.turnPhase,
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
      roundResult: room.roundResult,
      chatMessages: room.chatMessages,
      submittedPlayerIds: room.submittedPlayerIds || [],
      awaitingFinalReview: room.awaitingFinalReview || false,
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
