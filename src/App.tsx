import React, { useState, useEffect, useRef } from 'react';
import { GameRoomState, GameSettings, RummyRevealEvent } from './game/types';
import {
  getSocket,
  getOrCreatePlayerId,
  getStoredPlayerName,
  setStoredPlayerName,
  setAuthoritativePlayerId,
  saveRoomSession,
  getLastRoomSession,
  clearRoomSession,
  createRoomViaSocket,
  joinRoomViaSocket,
  addBotViaSocket,
  startRoomViaSocket,
  startNextRoundViaSocket,
  dropRoundViaSocket,
  reshuffleRoundViaSocket,
  drawCardViaSocket,
  discardCardViaSocket,
  declareHandViaSocket,
  sendChatViaSocket,
  requestRevealHiddenJokerViaSocket, 
  continueTurnOrderViaSocket,
  leaveRoomViaSocket,
} from './socket';
import { soundService } from './utils/sound';
import { Lobby } from './components/Lobby';
import { GameTable } from './components/GameTable';
import { HandView } from './components/HandView';
import { RoundEndModal } from './components/RoundEndModal';
import { ScoreboardModal } from './components/ScoreboardModal';
import { GameRulesModal } from './components/GameRulesModal';
import { TestRunnerModal } from './components/TestRunnerModal';
import { ChatPanel } from './components/ChatPanel';
import { DeclarationFlowModal } from './components/DeclarationFlowModal';
import { TurnOrderModal } from './components/TurnOrderModal';
import { RummyRevealModal } from './components/RummyRevealModal';
import { FinalReviewModal } from './components/FinalReviewModal';
import { SelectOpenPileRummyModal } from './components/SelectOpenPileRummyModal';
import { AlertCircle, WifiOff } from 'lucide-react';

export default function App() {
  const [myPlayerId, setMyPlayerId] = useState<string>(getOrCreatePlayerId);
  const [roomState, setRoomState] = useState<GameRoomState | null>(null);
  const [isConnected, setIsConnected] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Modals state
  const [showScoreboard, setShowScoreboard] = useState<boolean>(false);
  const [showRules, setShowRules] = useState<boolean>(false);
  const [showTests, setShowTests] = useState<boolean>(false);
  const [showChat, setShowChat] = useState<boolean>(false);
  const [showRoundEnd, setShowRoundEnd] = useState<boolean>(false);
  const [unreadChatCount, setUnreadChatCount] = useState<number>(0);
  const [rummyRevealEvent, setRummyRevealEvent] = useState<RummyRevealEvent | null>(null);
  const dismissedRummyEventIdsRef = useRef<Set<string>>(new Set());

  // Multi-step declaration modal state
  const [declarationModalOpen, setDeclarationModalOpen] = useState<boolean>(false);
  const [initialClosingCardId, setInitialClosingCardId] = useState<string | null>(null);
  const [isStartingNextRound, setIsStartingNextRound] = useState<boolean>(false);
  const [showLeaveConfirmModal, setShowLeaveConfirmModal] = useState<boolean>(false);

  // Open-Pile Rummy Selection Modal State (Priority 2)
  const [openPileRummyModalOpen, setOpenPileRummyModalOpen] = useState<boolean>(false);
  const [openPileRummyError, setOpenPileRummyError] = useState<string | null>(null);
  const [isOpenPileDrawing, setIsOpenPileDrawing] = useState<boolean>(false);

  // Initial room code from query params (e.g. ?room=A7K92P)
  const [urlRoomCode, setUrlRoomCode] = useState<string>('');
  const lastNotifiedTurnRef = useRef<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('room')?.trim().toUpperCase() || '';

    if (code) {
      setUrlRoomCode(code);
    }

    const socket = getSocket();

    const reconnectToExistingRoom = () => {
      const lastSession = getLastRoomSession();
      const currentCode =
        sessionStorage.getItem('rummy_current_room') ||
        lastSession?.roomCode ||
        '';

      const savedName = getStoredPlayerName() || lastSession?.playerName || '';
      const effectivePlayerId = lastSession?.playerId || myPlayerId;

      // If this page was opened from a shared room link,
      // only reconnect automatically if the code matches.
      if (code && currentCode !== code) {
        return;
      }

      if (currentCode && savedName) {
        joinRoomViaSocket(
          currentCode,
          savedName,
          effectivePlayerId
        );
      }
    };

    socket.on('connect', () => {
      setIsConnected(true);
      reconnectToExistingRoom();
    });

    socket.on('disconnect', () => {
      setIsConnected(false);
    });

    // Mobile background/wake and network restore listeners
    const handleVisibilityOrFocusChange = () => {
      if (document.visibilityState === 'visible') {
        if (!socket.connected) {
          socket.connect();
        } else {
          reconnectToExistingRoom();
        }
      }
    };

    const handleOnline = () => {
      if (!socket.connected) {
        socket.connect();
      } else {
        reconnectToExistingRoom();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocusChange);
    window.addEventListener('focus', handleVisibilityOrFocusChange);
    window.addEventListener('online', handleOnline);

    socket.on('room:joined', (data: { roomCode: string; playerId: string; player?: any }) => {
      if (data.playerId && data.playerId !== myPlayerId) {
        setMyPlayerId(data.playerId);
        setAuthoritativePlayerId(data.playerId);
      }
      if (data.player?.name) {
        setStoredPlayerName(data.player.name);
        saveRoomSession(data.roomCode, data.playerId, data.player.name);
      }
    });

    socket.on('room:state', (state: GameRoomState) => {
      setRoomState(state);

      setIsStartingNextRound(false);

      // Verify and sync player identity with server room state
      const currentSavedName = getStoredPlayerName().trim().toLowerCase();
      const matchedPlayer =
        state.players.find((p) => p.id === myPlayerId) ||
        (currentSavedName ? state.players.find((p) => p.name.trim().toLowerCase() === currentSavedName) : null);

      if (matchedPlayer) {
        if (matchedPlayer.id !== myPlayerId) {
          setMyPlayerId(matchedPlayer.id);
          setAuthoritativePlayerId(matchedPlayer.id);
        }
        saveRoomSession(state.roomCode, matchedPlayer.id, matchedPlayer.name);
      } else {
        sessionStorage.setItem('rummy_current_room', state.roomCode);
      }

      // Auto-close open pile rummy modal when draw phase ends or round shifts
      if (state.turnPhase === 'DISCARD' || state.phase !== 'PLAYING') {
        setOpenPileRummyModalOpen(false);
        setIsOpenPileDrawing(false);
        setOpenPileRummyError(null);
      }

      // Auto show round end modal when round concludes
      if (state.phase === 'ROUND_END' || state.phase === 'MATCH_OVER') {
        setShowRoundEnd(true);
        setDeclarationModalOpen(false);
      } else if (state.phase === 'PLAYING') {
        setShowRoundEnd(false);
      }

      if (state.awaitingFinalReview) {
        setDeclarationModalOpen(false);
      }
    });

    socket.on('room:error', (data: { message: string }) => {
      setIsStartingNextRound(false);
      setErrorMessage(data.message);

      setTimeout(() => setErrorMessage(null), 4000);
    });

    socket.on('game:error', (data: { message: string }) => {
      setIsStartingNextRound(false);
      setIsOpenPileDrawing(false);
      setOpenPileRummyError(data.message);
      setErrorMessage(data.message);

      setTimeout(() => setErrorMessage(null), 4000);
    });

    socket.on('hiddenJoker:rummyRevealed', (event: RummyRevealEvent) => {
      const eventKey =
        event.eventId ||
        `${event.playerId}-${(event.rummyCardIds || []).join('-')}`;

      if (dismissedRummyEventIdsRef.current.has(eventKey)) {
        return;
      }

      setRummyRevealEvent(event);
    });

    socket.on(
      'hiddenJoker:revealRejected',
      (data: { message: string }) => {
        setErrorMessage(data.message);

        setTimeout(() => setErrorMessage(null), 4000);
      }
    );

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityOrFocusChange);
      window.removeEventListener('focus', handleVisibilityOrFocusChange);
      window.removeEventListener('online', handleOnline);
      socket.off('connect');
      socket.off('disconnect');
      socket.off('room:state');
      socket.off('room:error');
      socket.off('game:error');
      socket.off('hiddenJoker:rummyRevealed');
      socket.off('hiddenJoker:revealRejected');
    };
  }, [myPlayerId]);

  // Private Turn Notification Sound: Plays Web Audio chime locally when it becomes our turn to draw
  useEffect(() => {
    if (!roomState || !myPlayerId) return;
    if (roomState.phase !== 'PLAYING') return;

    const currentTurnKey = `${roomState.roundNumber}-${roomState.currentTurnPlayerId}-${roomState.turnPhase}`;
    if (roomState.currentTurnPlayerId === myPlayerId && roomState.turnPhase === 'DRAW') {
      if (lastNotifiedTurnRef.current !== currentTurnKey) {
        lastNotifiedTurnRef.current = currentTurnKey;
        soundService.playTurnNotification();
      }
    } else if (roomState.currentTurnPlayerId !== myPlayerId) {
      lastNotifiedTurnRef.current = null;
    }
  }, [
    roomState?.roundNumber,
    roomState?.currentTurnPlayerId,
    roomState?.turnPhase,
    roomState?.phase,
    myPlayerId,
  ]);
  // Track unread chat messages when chat panel is closed
  useEffect(() => {
    if (roomState?.chatMessages) {
      if (!showChat && roomState.chatMessages.length > 0) {
        const lastMsg = roomState.chatMessages[roomState.chatMessages.length - 1];
        if (!lastMsg.isSystem && lastMsg.senderId !== myPlayerId) {
          setUnreadChatCount((prev) => prev + 1);
        }
      }
    }
  }, [roomState?.chatMessages?.length, showChat, myPlayerId]);

  const handleOpenChat = () => {
    setShowChat(!showChat);
    if (!showChat) {
      setUnreadChatCount(0);
    }
  };

  const handleCreateRoom = (hostName: string, settings: GameSettings) => {
    createRoomViaSocket(hostName, myPlayerId, settings);
  };

  const handleJoinRoom = (roomCode: string, playerName: string) => {
    joinRoomViaSocket(roomCode, playerName, myPlayerId);
  };

  const handleAddBot = () => {
    if (!roomState) return;
    addBotViaSocket(roomState.roomCode,myPlayerId);
  };

  const handleStartGame = () => {
    if (!roomState) return;
    startRoomViaSocket(roomState.roomCode, myPlayerId);
  };

  const handleStartNextRound = () => {
    if (!roomState || isStartingNextRound) return;
    setIsStartingNextRound(true);
    startNextRoundViaSocket(roomState.roomCode, myPlayerId);
    // Safety fallback timeout
    setTimeout(() => {
      setIsStartingNextRound(false);
    }, 6000);
  };

  const handleDropRound = () => {
  if (!roomState) return;

  dropRoundViaSocket(
    roomState.roomCode,
    myPlayerId
  );
};

  const handleReshuffleRound = (
  selectedCardIds: string[]
) => {
  if (!roomState) return;

  reshuffleRoundViaSocket(
    roomState.roomCode,
    myPlayerId,
    selectedCardIds
  );
};

  const handleDrawCard = (pile: 'closed' | 'open') => {
    if (!roomState) return;
    drawCardViaSocket(roomState.roomCode, myPlayerId, pile);
  };

  const handleDiscardCard = (cardId: string) => {
    if (!roomState) return;
    discardCardViaSocket(roomState.roomCode, myPlayerId, cardId);
  };

  const handleOpenDeclareFlow = (cardId?: string | null) => {
    setInitialClosingCardId(cardId || null);
    setDeclarationModalOpen(true);
  };

  const handleSubmitDeclaration = (closingCardId: string, customGroups: string[][]) => {
    if (!roomState) return;
    declareHandViaSocket(roomState.roomCode, myPlayerId, closingCardId, customGroups);
  };

  const handleSendMessage = (text: string) => {
    if (!roomState) return;
    sendChatViaSocket(roomState.roomCode, myPlayerId, text);
  };

  const handleCloseRummyReveal = () => {
    if (rummyRevealEvent) {
      const eventKey =
        rummyRevealEvent.eventId ||
        `${rummyRevealEvent.playerId}-${(rummyRevealEvent.rummyCardIds || []).join('-')}`;
      dismissedRummyEventIdsRef.current.add(eventKey);
    }
    setRummyRevealEvent(null);
  };

  const handleLeaveRoom = () => {
    setShowLeaveConfirmModal(true);
  };

  const handleConfirmLeaveRoom = () => {
    if (roomState) {
      if (myPlayerId) {
        leaveRoomViaSocket(roomState.roomCode, myPlayerId);
      }
      clearRoomSession(roomState.roomCode);
    }
    sessionStorage.removeItem('rummy_current_room');
    sessionStorage.removeItem('rummy_player_id');
    setRoomState(null);
    setShowLeaveConfirmModal(false);
    window.location.href = window.location.pathname;
  };

  const handleCancelLeaveRoom = () => {
    setShowLeaveConfirmModal(false);
  };

  const myPlayer = roomState?.players.find((p) => p.id === myPlayerId);
  const isHost = myPlayer?.isHost ?? false;
  const isMyTurn = roomState?.currentTurnPlayerId === myPlayerId;
  const isSpectator = Boolean(
    myPlayer &&
      (myPlayer.hasDroppedThisRound ||
        myPlayer.status === 'SPECTATING' ||
        myPlayer.status === 'ELIMINATED')
  );

  return (
    <div className="w-full min-h-[100dvh] flex flex-col bg-[#0A0F0D] text-[#EAECEB] font-sans select-none overflow-x-hidden overflow-y-auto">
      {/* Network Connection Warning */}
      {!isConnected && (
        <div className="bg-[#9E2A2B] text-white text-xs font-bold py-1.5 px-4 text-center flex items-center justify-center gap-2 z-50 animate-pulse border-b border-[#D4AF37]/30">
          <WifiOff className="w-4 h-4" />
          <span>Reconnecting to Rummy game server...</span>
        </div>
      )}

      {/* Global Error Toast */}
      {errorMessage && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 bg-[#8C2526]/95 text-white font-semibold text-xs sm:text-sm py-2 px-4 rounded-xl shadow-2xl flex items-center gap-2 border border-[#D4AF37]/40 backdrop-blur">
          <AlertCircle className="w-4 h-4 text-[#D4AF37]" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Main View: Lobby or Active Game Table */}
      {!roomState || roomState.phase === 'LOBBY' ? (
        <Lobby
          roomState={roomState}
          myPlayerId={myPlayerId}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onAddBot={handleAddBot}
          onStartGame={handleStartGame}
          onOpenRules={() => setShowRules(true)}
          onOpenTests={() => setShowTests(true)}
          initialRoomCode={urlRoomCode}
        />
      ) : (
        <div className="flex-none sm:flex-1 flex flex-col min-h-0 sm:h-full overflow-visible sm:overflow-hidden w-full min-w-0">
          {/* Virtual Card Table (Center) */}
          <GameTable
            roomState={roomState}
            myPlayerId={myPlayerId}
            onDrawCard={handleDrawCard}
            onOpenSelectOpenRummyModal={() => {
              setOpenPileRummyError(null);
              setOpenPileRummyModalOpen(true);
            }}
            onOpenScoreboard={() => setShowScoreboard(true)}
            onOpenRules={() => setShowRules(true)}
            onOpenTests={() => setShowTests(true)}
            onToggleChat={handleOpenChat}
            onLeaveRoom={handleLeaveRoom}
            onOpenReviewTable={() => setShowRoundEnd(true)}
            onStartNextRound={handleStartNextRound}
            isStartingNextRound={isStartingNextRound}
            unreadChatCount={unreadChatCount}
          />

          {/* Player Hand Tray (Bottom) */}
          {myPlayer && (
            <HandView
              cards={myPlayer.cards}
              wildJokerCard={roomState.wildJokerCard}
              roomCode={roomState.roomCode}
              playerId={myPlayerId}
              isMyTurn={isMyTurn}
              turnPhase={roomState.turnPhase}
              roundNumber={roomState.roundNumber}
              hiddenJokerMode={roomState.settings.jokerMode === 'HIDDEN'}
              isWildJokerHidden={roomState.isWildJokerHidden}
              hasRevealedRummy={roomState.hiddenJokerState?.players?.[myPlayerId]?.rummyRevealed}
              isOpeningPlayer={myPlayerId === (roomState.openingPlayerId || roomState.hiddenJokerState?.openingPlayerId)}
              isSpectator={isSpectator}
              onDiscard={handleDiscardCard}
              onDrop={handleDropRound}
              onDeclare={handleOpenDeclareFlow}
              onRevealHiddenJoker={(cardIds) => requestRevealHiddenJokerViaSocket(roomState.roomCode, myPlayerId, cardIds)}
              totalPoints={myPlayer.totalPoints}
              maxPointLimit={roomState.settings.maxPointLimit}
              turnsTakenThisRound={myPlayer.turnsTakenThisRound || 0}
              reshuffleAvailableForPlayer={
                roomState.reshuffleAvailableForPlayer === true
              }
              onReshuffle={handleReshuffleRound}
            />
          )}
        </div>
      )}

      {/* Leave Room Confirmation Modal */}
      {showLeaveConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-md bg-[#0E1713] border border-[#2A4335] rounded-2xl shadow-2xl p-6 text-[#EAECEB]">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-[#261011] border border-[#7F1D1D] flex items-center justify-center text-[#F87171]">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#EAECEB]">Leave Game?</h3>
                <p className="text-xs text-[#8FA399]">Confirm exit from this room</p>
              </div>
            </div>

            <p className="text-xs sm:text-sm text-[#A2B5AC] leading-relaxed mb-6">
              Are you sure you want to leave the table? If a round is actively in progress, leaving will drop your hand and forfeit your position in the game.
            </p>

            <div className="flex items-center justify-end gap-3">
              <button
                id="btn-cancel-leave"
                type="button"
                onClick={handleCancelLeaveRoom}
                className="px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-[#141F1A] hover:bg-[#1E2B25] text-[#A2B5AC] border border-[#23332B] transition cursor-pointer"
              >
                Stay in Game
              </button>
              <button
                id="btn-confirm-leave"
                type="button"
                onClick={handleConfirmLeaveRoom}
                className="px-4 py-2 text-xs sm:text-sm font-black rounded-xl bg-[#8C2526] hover:bg-[#A32E30] text-white shadow-lg shadow-[#8C2526]/40 border border-[#B91C1C] transition cursor-pointer"
              >
                Leave Table
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Turn Order Mini-Game Modal */}
{roomState &&
  roomState.phase === 'TURN_ORDER' &&
  roomState.turnOrderSelection && (
    <TurnOrderModal
      turnOrderResult={roomState.turnOrderSelection}
      isHost={isHost}
      onContinue={() =>
        continueTurnOrderViaSocket(roomState.roomCode, myPlayerId)
      }
    />
  )}

      {/* Rummy Reveal Wild Joker Celebration Modal */}
      {rummyRevealEvent && (
        <RummyRevealModal
          event={rummyRevealEvent}
          myPlayerId={myPlayerId}
          onClose={handleCloseRummyReveal}
        />
      )}

      {/* Multi-Step Declaration Flow Modal */}
      {declarationModalOpen && myPlayer && (
        <DeclarationFlowModal
          isOpen={declarationModalOpen}
          cards={myPlayer.cards}
          wildJokerCard={roomState?.wildJokerCard || null}
          initialSelectedCardId={initialClosingCardId}
          onClose={() => setDeclarationModalOpen(false)}
          onSubmitDeclaration={handleSubmitDeclaration}
        />
      )}

      {/* Final Declaration Review Flow Modal */}
      {roomState &&
        roomState.awaitingFinalReview &&
        roomState.finalReviewState &&
        myPlayer && (
          <FinalReviewModal
            roomCode={roomState.roomCode}
            myPlayerId={myPlayerId}
            finalReviewState={roomState.finalReviewState}
            wildJokerCard={roomState.wildJokerCard}
            myCards={myPlayer.cards}
            myGroups={myPlayer.groups}
            players={roomState.players}
          />
        )}

      {/* Open Discard Pile Rummy Selection Modal (Priority 2) */}
      {openPileRummyModalOpen && roomState && myPlayer && (
        <SelectOpenPileRummyModal
          isOpen={openPileRummyModalOpen}
          onClose={() => {
            setOpenPileRummyModalOpen(false);
            setOpenPileRummyError(null);
          }}
          topDiscardCard={
            roomState.discardPile.length > 0
              ? roomState.discardPile[roomState.discardPile.length - 1]
              : null
          }
          myCards={myPlayer.cards}
          wildJokerCard={roomState.wildJokerCard}
          onConfirm={(selectedHandCardIds) => {
            setIsOpenPileDrawing(true);
            setOpenPileRummyError(null);
            drawCardViaSocket(roomState.roomCode, myPlayerId, 'open', selectedHandCardIds);
          }}
          serverError={openPileRummyError}
          isSubmitting={isOpenPileDrawing}
        />
      )}

      {/* Scoreboard Modal */}
      {showScoreboard && roomState && (
        <ScoreboardModal
          roomState={roomState}
          myPlayerId={myPlayerId}
          onClose={() => setShowScoreboard(false)}
        />
      )}

      {/* Round End Modal */}
      {showRoundEnd && roomState?.roundResult && (
        <RoundEndModal
          roundResult={roomState.roundResult}
          myPlayerId={myPlayerId}
          isHost={isHost}
          isStartingNextRound={isStartingNextRound}
          onStartNextRound={handleStartNextRound}
          onClose={() => setShowRoundEnd(false)}
        />
      )}

      {/* Game Rules Modal */}
      {showRules && <GameRulesModal onClose={() => setShowRules(false)} />}

      {/* Verification Automated Tests Modal */}
      {showTests && <TestRunnerModal onClose={() => setShowTests(false)} />}

      {/* Live Chat Panel */}
      {showChat && roomState && (
        <ChatPanel
          messages={roomState.chatMessages}
          myPlayerId={myPlayerId}
          onSendMessage={handleSendMessage}
          onClose={() => setShowChat(false)}
        />
      )}
    </div>
  );
}
