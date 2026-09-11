import { io, Socket } from 'socket.io-client';
import { GameRoomState, GameSettings } from './game/types';

let socket: Socket | null = null;

export function getSocket(): Socket {
  if (!socket) {
    socket = io({
      transports: ['websocket', 'polling'],
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      timeout: 20000,
    });
  }
  return socket;
}

export function reshuffleRoundViaSocket(
  roomCode: string,
  playerId: string,
  selectedCardIds: string[]
) {
  const s = getSocket();

  s.emit('game:reshuffle', {
    roomCode,
    playerId,
    selectedCardIds,
  });
}

export function getOrCreatePlayerId(): string {
  // Use sessionStorage so every browser tab gets its own player identity.
  // The ID survives refreshes in the same tab, but a new tab gets a new ID.
  let id = sessionStorage.getItem('rummy_player_id');

  if (!id) {
    id = `p-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
    sessionStorage.setItem('rummy_player_id', id);
  }

  return id;
}

export function getStoredPlayerName(): string {
  return localStorage.getItem('rummy_player_name') || '';
}

export function setStoredPlayerName(name: string): void {
  localStorage.setItem('rummy_player_name', name.trim());
}

export function createRoomViaSocket(
  hostName: string,
  playerId: string,
  settings: GameSettings
) {
  const s = getSocket();
  s.emit('room:create', { hostName, playerId, settings });
}

export function joinRoomViaSocket(roomCode: string, playerName: string, playerId: string) {
  const s = getSocket();
  s.emit('room:join', { roomCode: roomCode.toUpperCase(), playerName, playerId });
}

export function addBotViaSocket(
  roomCode: string,
  playerId: string
) {
  const s = getSocket();

  s.emit('room:add-bot', {
    roomCode,
    playerId,
  });
}

export function startRoomViaSocket(roomCode: string, playerId: string) {
  const s = getSocket();
  s.emit('room:start', { roomCode, playerId });
}

export function startNextRoundViaSocket(roomCode: string, playerId: string) {
  const s = getSocket();
  s.emit('room:start-next-round', { roomCode, playerId });
}


export function drawCardViaSocket(
  roomCode: string,
  playerId: string,
  pile: 'closed' | 'open',
  handCardIds?: string[]
) {
  const s = getSocket();
  s.emit('game:draw', { roomCode, playerId, pile, handCardIds });
}

export function dropRoundViaSocket(
  roomCode: string,
  playerId: string
) {
  const s = getSocket();
  s.emit('game:drop', { roomCode, playerId });
}

export function discardCardViaSocket(roomCode: string, playerId: string, cardId: string) {
  const s = getSocket();
  s.emit('game:discard', { roomCode, playerId, cardId });
}

export function declareHandViaSocket(
  roomCode: string,
  playerId: string,
  closingCardId: string,
  customGroups?: string[][]
) {
  const s = getSocket();
  s.emit('game:declare', {
    roomCode,
    playerId,
    closingCardId,
    finishCardId: closingCardId,
    customGroups,
  });
}

export function submitFinalHandViaSocket(
  roomCode: string,
  playerId: string,
  groups?: any[],
  ungroupedCardIds?: string[],
  canGroup: boolean = true
) {
  const s = getSocket();
  s.emit('game:submitFinalHand', {
    roomCode,
    playerId,
    canGroup,
    groups,
    ungroupedCardIds,
  });
}

export function updatePlayerGroupsViaSocket(
  roomCode: string,
  playerId: string,
  groups: string[][]
) {
  const s = getSocket();
  s.emit('game:updateGroups', {
    roomCode,
    playerId,
    groups,
  });
}

export function sendChatViaSocket(roomCode: string, senderId: string, text: string) {
  const s = getSocket();
  s.emit('chat:send', { roomCode, senderId, text });
}

export function requestRevealHiddenJokerViaSocket(
  roomCode: string,
  playerId: string,
  cardIds?: string[]
) {
  const s = getSocket();
  s.emit('hiddenJoker:requestReveal', { roomCode, playerId, cardIds });
}

export function continueTurnOrderViaSocket(roomCode: string, playerId: string) {
  const s = getSocket();
  s.emit('turnOrder:continue', { roomCode, playerId });
}

export function leaveRoomViaSocket(roomCode: string, playerId: string) {
  const s = getSocket();
  s.emit('room:leave', { roomCode, playerId });
}
