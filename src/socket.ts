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

export interface StoredRoomSession {
  roomCode: string;
  playerId: string;
  playerName: string;
  timestamp: number;
}

export function getOrCreatePlayerId(): string {
  // Check sessionStorage first (maintains tab identity)
  let id = sessionStorage.getItem('rummy_player_id');

  // If closed tab or reopened browser on mobile, check localStorage so player identity is preserved!
  if (!id) {
    id = localStorage.getItem('rummy_player_id');
  }

  if (!id) {
    id = `p-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
    localStorage.setItem('rummy_player_id', id);
  }

  sessionStorage.setItem('rummy_player_id', id);
  return id;
}

export function setAuthoritativePlayerId(newId: string): void {
  if (!newId) return;
  sessionStorage.setItem('rummy_player_id', newId);
  localStorage.setItem('rummy_player_id', newId);
}

export function saveRoomSession(roomCode: string, playerId: string, playerName: string): void {
  try {
    const cleanCode = roomCode.trim().toUpperCase();
    if (!cleanCode) return;
    const session: StoredRoomSession = {
      roomCode: cleanCode,
      playerId,
      playerName: playerName.trim(),
      timestamp: Date.now(),
    };
    localStorage.setItem(`rummy_room_${cleanCode}`, JSON.stringify(session));
    localStorage.setItem('rummy_last_room', cleanCode);
    localStorage.setItem('rummy_player_id', playerId);
    if (playerName.trim()) {
      localStorage.setItem('rummy_player_name', playerName.trim());
    }
    sessionStorage.setItem('rummy_player_id', playerId);
    sessionStorage.setItem('rummy_current_room', cleanCode);
  } catch (err) {
    console.error('Failed to save room session:', err);
  }
}

export function getSavedRoomSession(roomCode: string): StoredRoomSession | null {
  try {
    const cleanCode = roomCode.trim().toUpperCase();
    const raw = localStorage.getItem(`rummy_room_${cleanCode}`);
    if (raw) {
      return JSON.parse(raw);
    }
  } catch (err) {
    console.error('Failed to get saved room session:', err);
  }
  return null;
}

export function getLastRoomSession(): StoredRoomSession | null {
  try {
    const lastRoom = localStorage.getItem('rummy_last_room') || sessionStorage.getItem('rummy_current_room');
    if (lastRoom) {
      const session = getSavedRoomSession(lastRoom);
      if (session) {
        return session;
      }
      const savedPlayerId = localStorage.getItem('rummy_player_id') || sessionStorage.getItem('rummy_player_id');
      const savedPlayerName = localStorage.getItem('rummy_player_name') || '';
      if (savedPlayerId) {
        return {
          roomCode: lastRoom.toUpperCase(),
          playerId: savedPlayerId,
          playerName: savedPlayerName,
          timestamp: Date.now(),
        };
      }
    }
  } catch (err) {
    console.error('Failed to get last room session:', err);
  }
  return null;
}

export function clearRoomSession(roomCode: string): void {
  try {
    const cleanCode = roomCode.trim().toUpperCase();
    localStorage.removeItem(`rummy_room_${cleanCode}`);
    if (localStorage.getItem('rummy_last_room') === cleanCode) {
      localStorage.removeItem('rummy_last_room');
    }
    sessionStorage.removeItem('rummy_current_room');
  } catch (err) {
    console.error('Failed to clear room session:', err);
  }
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
  setStoredPlayerName(hostName);
  s.emit('room:create', { hostName, playerId, settings });
}

export function joinRoomViaSocket(roomCode: string, playerName: string, playerId: string) {
  const s = getSocket();
  const cleanCode = roomCode.trim().toUpperCase();
  // Check if we already have saved details for this specific room
  const saved = getSavedRoomSession(cleanCode);
  const effectivePlayerId = saved?.playerId || playerId;
  const effectivePlayerName = playerName.trim() || saved?.playerName || getStoredPlayerName();

  if (effectivePlayerName) {
    setStoredPlayerName(effectivePlayerName);
  }
  saveRoomSession(cleanCode, effectivePlayerId, effectivePlayerName);

  s.emit('room:join', { roomCode: cleanCode, playerName: effectivePlayerName, playerId: effectivePlayerId });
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
