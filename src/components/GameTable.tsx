import React, { useEffect, useState } from 'react';
import { GameRoomState, Player, Card } from '../game/types';
import { CardView } from './CardView';
import { SUIT_SYMBOLS, isPrintedJoker, getEffectiveWildJokerRank } from '../game/rules';
import { findNaturalRummyWithCard } from '../game/rummyDetector';
import {
  Users,
  Trophy,
  BookOpen,
  CheckCircle,
  Copy,
  Check,
  MessageSquare,
  LogOut,
  Layers,
  Lock,
  Eye,
  ArrowRight,
  Loader2,
  Skull,
  Clock,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { soundService } from '../utils/sound';

interface GameTableProps {
  roomState: GameRoomState;
  myPlayerId: string;
  onDrawCard: (pile: 'closed' | 'open') => void;
  onOpenSelectOpenRummyModal?: () => void;
  onOpenScoreboard: () => void;
  onOpenRules: () => void;
  onOpenTests: () => void;
  onToggleChat: () => void;
  onLeaveRoom: () => void;
  onOpenReviewTable?: () => void;
  onStartNextRound?: () => void;
  isStartingNextRound?: boolean;
  unreadChatCount?: number;
}

export const GameTable: React.FC<GameTableProps> = ({
  roomState,
  myPlayerId,
  onDrawCard,
  onOpenSelectOpenRummyModal,
  onOpenScoreboard,
  onOpenRules,
  onOpenTests,
  onToggleChat,
  onLeaveRoom,
  onOpenReviewTable,
  onStartNextRound,
  isStartingNextRound = false,
  unreadChatCount = 0,
}) => {
  const [copied, setCopied] = useState(false);
  const [isSoundMuted, setIsSoundMuted] = useState(() => soundService.isMuted());

  const handleToggleMute = () => {
    const newMuted = soundService.toggleMute();
    setIsSoundMuted(newMuted);
  };

  /*
   * Informational turn stopwatch.
   *
   * This does NOT control the game.
   * There is no countdown, no time limit,
   * and no automatic draw/discard.
   *
   * The server provides turnStartedAt.
   * We simply refresh the display every second.
   */
const [currentTime, setCurrentTime] = useState(() => Date.now());

/*
 * Keep the stopwatch synchronized with the server.
 *
 * The timer is informational only:
 * - no timeout
 * - no automatic move
 * - no forced discard/draw
 *
 * Immediately refresh when a new server turn timestamp arrives.
 */
useEffect(() => {
  setCurrentTime(Date.now());
}, [roomState.turnStartedAt]);

useEffect(() => {
  const updateClock = () => {
    setCurrentTime(Date.now());
  };

  // Update immediately instead of waiting for the first interval.
  updateClock();

  // Frequent UI refresh prevents the new turn from visually
  // staying at 00:00 for a noticeable delay.
  const interval = window.setInterval(updateClock, 250);

  return () => {
    window.clearInterval(interval);
  };
}, []);

  const me = roomState.players.find((p) => p.id === myPlayerId);
  const otherPlayers = roomState.players.filter((p) => p.id !== myPlayerId);

  const isMyTurn = roomState.currentTurnPlayerId === myPlayerId;

  const isRoundOver =
    roomState.phase === 'ROUND_END' ||
    roomState.phase === 'MATCH_OVER';

  const canDraw =
    !isRoundOver &&
    isMyTurn &&
    roomState.turnPhase === 'DRAW';

  const isHost = me?.isHost ?? false;

  // Current player whose turn is active.
  const currentTurnPlayer = roomState.players.find(
    (player) => player.id === roomState.currentTurnPlayerId
  );

  const isLocalPlayerSpectator = Boolean(
    me?.hasDroppedThisRound || me?.status === 'ELIMINATED'
  );

  const isGracePeriodActive = Boolean(
    roomState.gracePeriodPlayerId &&
    roomState.gracePeriodExpiresAt &&
    roomState.gracePeriodExpiresAt > currentTime
  );

  const gracePlayer = roomState.players.find(
    (p) => p.id === roomState.gracePeriodPlayerId
  );

  const graceSecondsRemaining = roomState.gracePeriodExpiresAt
    ? Math.max(0, Math.ceil((roomState.gracePeriodExpiresAt - currentTime) / 1000))
    : 30;

  /*
   * Calculate elapsed time for the current turn.
   *
   * turnStartedAt comes from the authoritative server.
   * Therefore every player's browser measures from
   * the same turn-start timestamp.
   */
const elapsedTurnSeconds =
  roomState.turnStartedAt &&
  !isRoundOver &&
  !roomState.awaitingFinalReview
    ? Math.max(
        0,
        Math.floor(
          (currentTime - roomState.turnStartedAt) / 1000
        )
      )
    : 0;

  const elapsedMinutes = Math.floor(
    elapsedTurnSeconds / 60
  );

  const elapsedSeconds = elapsedTurnSeconds % 60;

  const turnTimerText =
    `${elapsedMinutes.toString().padStart(2, '0')}:` +
    `${elapsedSeconds.toString().padStart(2, '0')}`;

  // Arrange every player around the table with the current
  // player always positioned at the bottom from their own perspective.
  const tablePlayers = React.useMemo(() => {
    if (!me) return roomState.players;

    return [
      me,
      ...roomState.players.filter(
        (player) => player.id !== myPlayerId
      ),
    ];
  }, [roomState.players, me, myPlayerId]);

  const topDiscard =
    roomState.discardPile.length > 0
      ? roomState.discardPile[
          roomState.discardPile.length - 1
        ]
      : null;

  const isHiddenJokerMode =
    roomState.settings.jokerMode === 'HIDDEN';

  const isOpeningPlayer =
    myPlayerId ===
    (
      roomState.openingPlayerId ||
      roomState.hiddenJokerState?.openingPlayerId
    );

  const myHiddenState =
    roomState.hiddenJokerState?.players?.[myPlayerId];

  const hasRevealedRummy =
    myHiddenState?.rummyRevealed === true;

  const isOpeningFirstTurn =
    isOpeningPlayer &&
    myHiddenState?.openingTurnOpenPilePrivilegeUsed !== true;

  // Check if candidate top discard card completes a natural Rummy with player's cards
  const completesRummyWithTop = React.useMemo(() => {
    if (!me?.cards || !topDiscard || hasRevealedRummy) {
      return null;
    }

    return findNaturalRummyWithCard(
      me.cards,
      topDiscard,
      roomState.wildJokerCard
    );
  }, [
    me?.cards,
    topDiscard,
    hasRevealedRummy,
    roomState.wildJokerCard,
  ]);

  const canDrawOpenPile =
    canDraw &&
    topDiscard !== null &&
    (
      !isHiddenJokerMode ||
      isOpeningFirstTurn ||
      hasRevealedRummy ||
      completesRummyWithTop !== null
    );

  const [
    openPileLockedNotice,
    setOpenPileLockedNotice,
  ] = React.useState<boolean>(false);

  const handleOpenPileClick = () => {
    if (!canDraw || !topDiscard) return;

    if (
      isHiddenJokerMode &&
      !isOpeningFirstTurn &&
      !hasRevealedRummy
    ) {
      if (onOpenSelectOpenRummyModal) {
        onOpenSelectOpenRummyModal();
        return;
      }
    }

    onDrawCard('open');
  };

  const handleCopyLink = () => {
    const url =
      `${window.location.origin}?room=${roomState.roomCode}`;

    navigator.clipboard.writeText(url);

    setCopied(true);

    setTimeout(
      () => setCopied(false),
      2000
    );
  };

  return (
    <div className="flex-none sm:flex-1 flex flex-col justify-between relative overflow-hidden bg-[#0A0F0D] bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-[#121E19] via-[#0C1411] to-[#0A0F0D] text-[#EAECEB] pt-[env(safe-area-inset-top,0px)]">

      {/* Top Header Bar */}
      <header className="px-2.5 sm:px-6 py-2 bg-[#0B100E]/95 backdrop-blur border-b border-[#1E2B24] flex items-center justify-between z-20">
        <div className="flex items-center gap-2 sm:gap-3">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <span className="font-display font-black tracking-wider text-[#D4AF37] text-xs sm:text-base">
              13-CARD RUMMY
            </span>

            <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#141F1A] text-[#DCE2DF] border border-[#23332B] font-mono font-bold">
              {roomState.roomCode}
            </span>
          </div>

          <button
            onClick={handleCopyLink}
            className="hidden sm:flex items-center gap-1 text-xs px-2.5 py-1 bg-[#141F1A] hover:bg-[#1C2B24] text-[#D4AF37] border border-[#2A3B32] rounded-lg transition cursor-pointer"
            title="Copy shareable link"
          >
            {copied ? (
              <Check className="w-3 h-3 text-[#52B788]" />
            ) : (
              <Copy className="w-3 h-3" />
            )}

            <span>
              {copied ? 'Copied' : 'Share'}
            </span>
          </button>
        </div>

        {/* Action Controls & Navigation */}
        <div className="flex items-center gap-1 sm:gap-2">
          <button
            id="btn-open-scoreboard"
            onClick={onOpenScoreboard}
            className="min-h-[36px] px-2 sm:px-2.5 py-1 text-xs bg-[#141E1A] hover:bg-[#1E2B25] text-[#DCE2DF] rounded-lg transition font-medium flex items-center gap-1 cursor-pointer border border-[#24342C]"
            title="View Scoreboard"
          >
            <Trophy className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span className="hidden md:inline">
              Scoreboard
            </span>
          </button>

          <button
            id="btn-open-rules"
            onClick={onOpenRules}
            className="min-h-[36px] px-2 sm:px-2.5 py-1 text-xs bg-[#141E1A] hover:bg-[#1E2B25] text-[#DCE2DF] rounded-lg transition font-medium flex items-center gap-1 cursor-pointer border border-[#24342C]"
            title="View Game Rules"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#6BA4D9]" />
            <span className="hidden md:inline">
              Rules
            </span>
          </button>

          <button
            id="btn-open-tests"
            onClick={onOpenTests}
            className="min-h-[36px] px-2 sm:px-2.5 py-1 text-xs bg-[#11261D] hover:bg-[#173327] text-[#74C69D] rounded-lg transition font-medium flex items-center gap-1 cursor-pointer border border-[#244A39]"
            title="Run Authoritative Engine Tests"
          >
            <CheckCircle className="w-3.5 h-3.5 text-[#52B788]" />
            <span className="hidden md:inline">
              Verify
            </span>
          </button>

          <button
            id="btn-toggle-chat"
            onClick={onToggleChat}
            className="relative min-h-[36px] px-2.5 py-1 text-xs bg-[#141E1A] hover:bg-[#1E2B25] text-[#DCE2DF] rounded-lg transition font-medium flex items-center gap-1 cursor-pointer border border-[#24342C]"
            title="Toggle Chat"
          >
            <MessageSquare className="w-3.5 h-3.5 text-[#A588E8]" />

            {unreadChatCount > 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 bg-[#B91C1C] text-white rounded-full text-[9px] flex items-center justify-center font-bold">
                {unreadChatCount}
              </span>
            )}
          </button>

          <button
            onClick={onLeaveRoom}
            className="min-h-[36px] p-1.5 text-[#8FA399] hover:text-[#E05252] rounded-lg transition cursor-pointer flex items-center justify-center"
            title="Leave Room"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

{/* Center Table Surface */}
<div className="flex-none sm:flex-1 flex flex-col items-center px-2 sm:px-4 py-2 sm:py-3 relative overflow-visible sm:overflow-y-auto">

      {/* Outside Table Felt Surface: Comprehensive Room & Game Status Bar */}
      <div className="w-full max-w-3xl px-2 sm:px-4 mb-2 z-20 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-2 p-2 sm:p-2.5 rounded-2xl bg-[#090F0C]/95 border border-[#1E2E25] shadow-lg shadow-black/40 backdrop-blur">
          {/* Left: Room Status & Turn State */}
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2.5 py-1 rounded-lg text-[10px] sm:text-xs font-black uppercase tracking-wider bg-[#14231B] text-[#52B788] border border-[#233C2E]">
              {roomState.phase === 'PLAYING' ? '● ROOM ACTIVE' : `● ${roomState.phase.replace('_', ' ')}`}
            </span>

            {isGracePeriodActive ? (
              <span className="px-2.5 py-1 rounded-lg text-[10px] sm:text-xs font-black uppercase tracking-wider bg-[#2F2107] text-[#F59E0B] border border-[#78350F] animate-pulse flex items-center gap-1.5">
                <Loader2 className="w-3 h-3 animate-spin text-[#F59E0B]" />
                <span>RECONNECTING: {gracePlayer?.name || 'PLAYER'} ({graceSecondsRemaining}s)</span>
              </span>
            ) : isRoundOver ? (
              <span className="px-2.5 py-1 rounded-lg text-[10px] sm:text-xs font-black uppercase tracking-wider bg-[#1A2620] text-[#74C69D] border border-[#2B4436]">
                ROUND CONCLUDED
              </span>
            ) : isMyTurn ? (
              <span className="px-3 py-1 rounded-lg text-[10px] sm:text-xs font-black uppercase tracking-wider bg-[#D4AF37] text-[#0A0F0D] shadow-md shadow-[#D4AF37]/25 flex items-center gap-1.5">
                <Sparkles className="w-3 h-3 text-[#0A0F0D]" />
                <span>YOUR TURN — {roomState.turnPhase === 'DRAW' ? 'DRAW A CARD' : 'DISCARD OR DECLARE'}</span>
              </span>
            ) : (
              <span className="px-2.5 py-1 rounded-lg text-[10px] sm:text-xs font-bold uppercase tracking-wider bg-[#121A16] text-[#A2B5AC] border border-[#1E2B23] flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#D4AF37] animate-ping" />
                <span>{currentTurnPlayer?.name ? `${currentTurnPlayer.name.toUpperCase()}'S TURN` : 'WAITING FOR TURN'}</span>
              </span>
            )}

            {isLocalPlayerSpectator && (
              <span className="px-2.5 py-1 rounded-lg text-[10px] sm:text-xs font-black uppercase tracking-wider bg-[#261618] text-[#F87171] border border-[#7F1D1D] flex items-center gap-1 shadow-sm">
                <Eye className="w-3 h-3" />
                <span>SPECTATING</span>
              </span>
            )}
          </div>

          {/* Right: Informational Turn Stopwatch, Sound Mute Control, Round Information */}
          <div className="flex items-center gap-2 sm:gap-3 text-xs text-[#8FA399]">
            {!isRoundOver && roomState.phase === 'PLAYING' && roomState.currentTurnPlayerId && (
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#060A08] border border-[#1E2B23] text-[#F5F5F5] font-mono font-bold text-xs tabular-nums" title="Turn Stopwatch">
                <Clock className="w-3 h-3 text-[#D4AF37]" />
                <span>{turnTimerText}</span>
              </div>
            )}

            {/* Sound Mute/Unmute Button */}
            <button
              type="button"
              onClick={handleToggleMute}
              className="p-1.5 rounded-lg text-[#8FA399] hover:text-[#FAFBFB] hover:bg-[#14231B] border border-transparent hover:border-[#233C2E] transition cursor-pointer"
              title={isSoundMuted ? 'Turn Sound Muted (Click to Unmute)' : 'Turn Sound Active (Click to Mute)'}
            >
              {isSoundMuted ? (
                <VolumeX className="w-4 h-4 text-[#E05252]" />
              ) : (
                <Volume2 className="w-4 h-4 text-[#52B788]" />
              )}
            </button>

            <span className="hidden sm:inline text-[11px] font-semibold text-[#8FA399]">
              Round {roomState.roundNumber} • {roomState.deckCount} {roomState.deckCount === 1 ? 'Deck' : 'Decks'}
            </span>
          </div>
        </div>
      </div>

  {/* Table Felt Surface */}
  <div className="w-full max-w-3xl h-[430px] sm:h-auto sm:min-h-[570px] bg-gradient-to-b from-[#11241C] via-[#0E1C16] to-[#0A1410] border-2 border-[#263D31] ring-1 ring-[#D4AF37]/20 rounded-2xl sm:rounded-3xl p-3 sm:p-5 shadow-2xl relative flex flex-col items-center justify-center shadow-black/80 overflow-visible">
          {/* =======================================================
              Players Around The Table
          ======================================================== */}
          <div className="absolute inset-0 pointer-events-none">
            {tablePlayers.map((player, index) => {
              const totalPlayers = tablePlayers.length;

              // Player 0 = current local player = bottom.
              // Remaining players are distributed evenly around the table.
              const angle =
                90 +
                (360 / totalPlayers) * index;

              const radians =
                (angle * Math.PI) / 180;

              // Elliptical positioning keeps players away
              // from the center card area while remaining responsive.
              const left =
                50 +
                Math.cos(radians) * 42;

              const top =
                50 +
                Math.sin(radians) * 39;

              const isMe =
                player.id === myPlayerId;

              const isPlayerTurn =
                !isRoundOver &&
                roomState.currentTurnPlayerId ===
                  player.id;

              const isDropped =
                player.hasDroppedThisRound === true;

              const isEliminated =
                player.status === 'ELIMINATED';

              let statusText = 'WAITING';
              let statusClass = 'text-[#8FA399]';

              if (isEliminated) {
                statusText = 'ELIMINATED';
                statusClass = 'text-[#E05252]';
              } else if (isDropped) {
                statusText = 'DROPPED';
                statusClass = 'text-[#E07A7A]';
              } else if (!player.connected) {
                statusText = 'DISCONNECTED';
                statusClass = 'text-[#E07A7A]';
              } else if (isPlayerTurn) {
                statusText = 'PLAYING';
                statusClass = 'text-[#D4AF37]';
              } else if (isRoundOver) {
                statusText = 'ROUND END';
                statusClass = 'text-[#74C69D]';
              } else {
                statusText = 'WAITING';
                statusClass = 'text-[#8FA399]';
              }

              const hiddenState =
                roomState.hiddenJokerState
                  ?.players?.[player.id];

              const hasSeenWildJoker =
                hiddenState?.hasViewedHiddenJokerThisRound === true ||
                hiddenState?.wildJokerRevealedToPlayer === true;

              return (
                <div
                  key={player.id}
                  className="absolute pointer-events-auto"
                  style={{
                    left: `${left}%`,
                    top: `${top}%`,
                    transform:
                      'translate(-50%, -50%)',
                    zIndex:
                      isPlayerTurn ? 30 : 20,
                  }}
                >
                  <div
                    className={`flex flex-col items-center transition-all duration-300 ${
                      isEliminated
                        ? 'opacity-45 grayscale'
                        : ''
                    }`}
                  >
                    {/* Avatar Circle */}
                    <div
                      className={`relative flex items-center justify-center rounded-full border-2 shadow-xl ${
                        isPlayerTurn
                          ? 'w-16 h-16 sm:w-20 sm:h-20 bg-[#2B2008] border-[#D4AF37] shadow-[#D4AF37]/30 scale-110'
                          : isMe
                          ? 'w-14 h-14 sm:w-18 sm:h-18 bg-[#14261D] border-[#52B788] shadow-[#52B788]/20'
                          : 'w-14 h-14 sm:w-18 sm:h-18 bg-[#101915] border-[#40564B] shadow-black/50'
                      }`}
                    >
                      <span
                        className={`font-black text-xs sm:text-sm ${
                          player.isBot
                            ? 'text-[#8EA7E9]'
                            : isMe
                            ? 'text-[#52B788]'
                            : 'text-[#D4AF37]'
                        }`}
                      >
                        {player.name
                          .substring(0, 2)
                          .toUpperCase()}
                      </span>

                      {isPlayerTurn && (
                        <span className="absolute -inset-1 rounded-full border-2 border-[#D4AF37] animate-ping opacity-30" />
                      )}

                      {!player.connected && (
                        <span className="absolute -bottom-1 -right-1 px-1.5 py-0.5 bg-[#B91C1C] text-white text-[7px] font-black rounded-full border border-[#0A0F0D]">
                          DC
                        </span>
                      )}
                    </div>

                    {/* Player Information */}
                    <div
                      className={`mt-1.5 min-w-[82px] sm:min-w-[105px] max-w-[125px] px-2 py-1.5 rounded-xl border bg-[#080D0B]/95 backdrop-blur-sm text-center shadow-lg ${
                        isPlayerTurn
                          ? 'border-[#D4AF37]/80 shadow-[#D4AF37]/15'
                          : isMe
                          ? 'border-[#52B788]/50'
                          : 'border-[#263D31]'
                      }`}
                    >
                      <div className="flex items-center justify-center gap-1">
                        <span className="text-[9px] sm:text-[11px] font-black text-[#FAFBFB] truncate">
                          {player.name}
                        </span>

                        {isMe && (
                          <span className="text-[7px] sm:text-[8px] font-black text-[#52B788]">
                            YOU
                          </span>
                        )}
                      </div>

                      <div
                        className={`text-[8px] sm:text-[9px] font-black uppercase tracking-wide ${statusClass}`}
                      >
                        {isPlayerTurn
                          ? (isMe ? '▶ YOUR TURN' : '▶ PLAYING')
                          : statusText}
                      </div>

                      <div className="text-[7px] sm:text-[8px] text-[#718179] mt-0.5">
                        {player.cardCount} cards •{' '}
                        {player.totalPoints} pts
                      </div>

                      {/* Hidden Joker visibility status */}
                      {roomState.settings.jokerMode ===
                        'HIDDEN' && (
                        <div
                          className={`text-[7px] sm:text-[8px] font-bold mt-0.5 ${
                            hasSeenWildJoker
                              ? 'text-[#74C69D]'
                              : 'text-[#7A8A82]'
                          }`}
                        >
                          Wild Joker:{' '}
                          {hasSeenWildJoker
                            ? 'SEEN'
                            : 'NOT SEEN'}
                        </div>
                      )}

                      {hiddenState?.rummyRevealed && (
                        <div className="text-[7px] sm:text-[8px] text-[#74C69D] font-black mt-0.5">
                          RUMMY REVEALED
                        </div>
                      )}

                      {isDropped && (
                        <div className="text-[7px] sm:text-[8px] text-[#E07A7A] font-black mt-0.5">
                          DROP PENALTY APPLIES
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Card Piles & Wild Joker Display */}
          <div className="relative z-[40] flex items-center justify-center gap-4 sm:gap-8 my-auto py-2">

            {/* Draw / Closed Pile */}
            <div className="flex flex-col items-center gap-1">
              <span className="text-[10px] sm:text-[11px] font-bold text-[#8FA399] uppercase tracking-wider">
                Draw ({roomState.drawPileCount})
              </span>

              <div
                id="pile-closed"
                onClick={() =>
                  canDraw &&
                  onDrawCard('closed')
                }
                className={`relative transition-transform select-none ${
                  canDraw
                    ? 'cursor-pointer hover:scale-105 active:scale-95 ring-2 ring-[#D4AF37] ring-offset-2 ring-offset-[#0A0F0D] rounded-xl'
                    : ''
                }`}
                title={
                  canDraw
                    ? 'Tap to draw from closed pile'
                    : 'Draw pile'
                }
              >
                <CardView
                  isFaceDown
                  size="md"
                />
              </div>

              {canDraw && (
                <button
                  onClick={() =>
                    onDrawCard('closed')
                  }
                  className="min-h-[32px] px-3 py-0.5 bg-[#D4AF37] hover:bg-[#E5C158] text-[#0A0F0D] font-extrabold text-[11px] rounded-lg shadow-md cursor-pointer transition"
                >
                  DRAW
                </button>
              )}
            </div>

            {/* Wild Joker Display Slot */}
            <div className="flex flex-col items-center gap-1">
              <span className="text-[10px] sm:text-[11px] font-bold text-[#D4AF37] uppercase tracking-wider flex items-center gap-1">
                <span>Wild Joker</span>

                {roomState.isWildJokerHidden ? (
                  <Lock className="w-3 h-3" />
                ) : (
                  <Eye className="w-3 h-3" />
                )}
              </span>

              {roomState.isWildJokerHidden ? (
                <div
                  id="wild-joker-hidden"
                  className="w-14 h-20 sm:w-16 sm:h-24 rounded-lg bg-[#0B100E] border-2 border-dashed border-[#D4AF37]/50 flex flex-col items-center justify-center p-1.5 text-center shadow-md shadow-black/50 select-none"
                >
                  <Lock className="w-5 h-5 text-[#D4AF37] mb-0.5" />

                  <span className="text-[9px] font-black uppercase text-[#D4AF37] leading-none">
                    HIDDEN
                  </span>

                  <span className="text-[7px] text-[#7A8A82] leading-tight mt-1">
                    Reveal with Rummy
                  </span>
                </div>
              ) : roomState.wildJokerCard ? (
                <div
                  id="wild-joker-open"
                  className="relative select-none flex flex-col items-center"
                >
                  <CardView
                    card={roomState.wildJokerCard}
                    isWildJokerCard
                    size="md"
                  />

                  {isPrintedJoker(
                    roomState.wildJokerCard
                  ) && (
                    <div className="mt-1 px-1.5 py-0.5 bg-[#2B2008] border border-[#D4AF37] text-[#D4AF37] text-[8px] font-black rounded-md uppercase tracking-wider text-center">
                      Wild: ACE
                    </div>
                  )}

                  {roomState.settings.jokerMode ===
                    'HIDDEN' &&
                    !roomState.hiddenJokerState
                      ?.wildJokerPublic && (
                      <span className="absolute -bottom-2.5 left-1/2 -translate-x-1/2 whitespace-nowrap text-[7.5px] px-1.5 py-0.2 bg-[#14281E] border border-[#2D6A4F] text-[#74C69D] font-bold rounded-full shadow">
                        For You Only
                      </span>
                    )}
                </div>
              ) : (
                <div className="w-14 h-20 sm:w-16 sm:h-24 rounded-lg bg-[#0B100E]/80 border border-[#1E2B24] flex items-center justify-center text-[10px] text-[#5D6F66]">
                  Pending
                </div>
              )}

              <span className="text-[9px] sm:text-[10px] text-[#8FA399] font-medium text-center max-w-[110px] leading-tight">
                {roomState.isWildJokerHidden
                  ? 'Secret on server'
                  : isPrintedJoker(
                      roomState.wildJokerCard
                    )
                  ? 'ACE is Wild Joker (All Aces)'
                  : `Rank ${getEffectiveWildJokerRank(
                      roomState.wildJokerCard
                    )} is Wild`}
              </span>

              {/* Draw Pile / Open Pile indicator below Wild Joker rank */}
              {(() => {
                const drawAction =
                  roomState.lastDrawAction ||
                  (roomState.lastAction?.type === 'DRAW_CLOSED' ||
                  roomState.lastAction?.type === 'DRAW_OPEN'
                    ? roomState.lastAction
                    : null);

                if (!drawAction) return null;

                const isDrawClosed = drawAction.type === 'DRAW_CLOSED';

                return (
                  <div
                    id="draw-source-indicator"
                    className="mt-1 px-2 py-0.5 bg-[#090D0B]/90 border border-[#1E2E25] rounded-full text-[9px] sm:text-[10px] text-[#9FB3A8] flex items-center justify-center gap-1 text-center whitespace-nowrap shadow-sm"
                  >
                    <span className="font-semibold text-[#D4AF37] max-w-[80px] truncate">
                      {drawAction.playerName}
                    </span>
                    <span className="text-[#B5C4BC]">
                      {isDrawClosed ? 'drew from Draw Pile' : 'drew from Open Pile'}
                    </span>
                  </div>
                );
              })()}

              {/* Discarded card indicator below the draw pile indicator */}
              {(() => {
                const discardAction =
                  roomState.lastDiscardAction ||
                  (roomState.lastAction?.type === 'DISCARD' && roomState.lastAction.card
                    ? roomState.lastAction
                    : null);

                if (!discardAction || !discardAction.card) return null;

                const isRed =
                  discardAction.card.suit === 'HEARTS' || discardAction.card.suit === 'DIAMONDS';

                return (
                  <div
                    id="discard-source-indicator"
                    className="mt-1 px-2 py-0.5 bg-[#090D0B]/90 border border-[#1E2E25] rounded-full text-[9px] sm:text-[10px] text-[#9FB3A8] flex items-center justify-center gap-1 text-center whitespace-nowrap shadow-sm"
                  >
                    <span className="font-semibold text-[#D4AF37] max-w-[80px] truncate">
                      {discardAction.playerName}
                    </span>
                    <span className="text-[#8FA399]">
                      discarded
                    </span>
                    <span className={`font-bold inline-flex items-center gap-0.5 ${isRed ? 'text-rose-400' : 'text-zinc-100'}`}>
                      <span>{discardAction.card.rank}</span>
                      {discardAction.card.suit && (
                        <span className="text-xs">{SUIT_SYMBOLS[discardAction.card.suit]}</span>
                      )}
                    </span>
                  </div>
                );
              })()}
            </div>

            {/* Discard / Open Pile */}
            <div className="flex flex-col items-center gap-1">
              <span className="text-[10px] sm:text-[11px] font-bold text-[#8FA399] uppercase tracking-wider flex items-center gap-1">
                <span>
                  Discard ({roomState.discardPile.length})
                </span>

                {isHiddenJokerMode &&
                  !isOpeningFirstTurn &&
                  !hasRevealedRummy &&
                  !completesRummyWithTop && (
                    <Lock className="w-3 h-3 text-[#E07A7A]" />
                  )}
              </span>

              <div
                id="pile-open"
                onClick={handleOpenPileClick}
                className={`relative transition-transform select-none ${
                  canDraw && topDiscard
                    ? canDrawOpenPile
                      ? completesRummyWithTop
                        ? 'cursor-pointer hover:scale-105 active:scale-95 ring-2 ring-[#52B788] ring-offset-2 ring-offset-[#0A0F0D] rounded-xl'
                        : 'cursor-pointer hover:scale-105 active:scale-95 ring-2 ring-[#D4AF37] ring-offset-2 ring-offset-[#0A0F0D] rounded-xl'
                      : 'cursor-pointer opacity-80 hover:opacity-100 ring-2 ring-[#E07A7A]/50 rounded-xl'
                    : ''
                }`}
                title={
                  canDraw && topDiscard
                    ? canDrawOpenPile
                      ? completesRummyWithTop
                        ? 'Completes a natural Rummy! Tap to draw and reveal.'
                        : 'Tap to draw from discard pile'
                      : 'Locked: Reveal a natural Rummy to unlock open pile'
                    : 'Discard pile'
                }
              >
                {topDiscard ? (
                  <div className="relative">
                    <CardView
                      card={topDiscard}
                      wildJokerCard={
                        roomState.wildJokerCard
                      }
                      size="md"
                    />

                    {/* Overlay in Hidden Joker mode when user has not revealed a Rummy */}
                    {isHiddenJokerMode &&
                      !isOpeningFirstTurn &&
                      !hasRevealedRummy &&
                      (
                        completesRummyWithTop ? (
                          <div className="absolute -top-2 left-1/2 -translate-x-1/2 whitespace-nowrap bg-[#1B382B] border border-[#2D6A4F] text-[#74C69D] text-[8px] font-extrabold px-1.5 py-0.2 rounded-full shadow flex items-center gap-0.5">
                            <Sparkles className="w-2.5 h-2.5 text-[#52B788]" />

                            <span>RUMMY</span>
                          </div>
                        ) : (
                          <div className="absolute inset-0 bg-black/60 backdrop-blur-[1px] rounded-lg flex flex-col items-center justify-center p-1 text-center">
                            <Lock className="w-4 h-4 text-[#E07A7A] mb-0.5" />

                            <span className="text-[8px] font-black text-[#E07A7A] uppercase leading-tight">
                              LOCKED
                            </span>

                            <span className="text-[6.5px] text-[#C8D6CF] leading-tight mt-0.5">
                              Rummy needed
                            </span>
                          </div>
                        )
                      )}
                  </div>
                ) : (
                  <div className="w-14 h-20 sm:w-16 sm:h-24 rounded-lg border-2 border-dashed border-[#263D31] flex items-center justify-center text-[10px] text-[#4E6759] font-semibold bg-[#0A0F0D]/40">
                    Empty
                  </div>
                )}
              </div>

              {canDraw &&
                topDiscard &&
                (
                  canDrawOpenPile ? (
                    completesRummyWithTop ? (
                      <button
                        onClick={
                          handleOpenPileClick
                        }
                        className="min-h-[32px] px-2.5 py-0.5 bg-gradient-to-r from-[#2D6A4F] to-[#52B788] hover:from-[#357A5B] hover:to-[#74C69D] text-white font-extrabold text-[10px] sm:text-[11px] rounded-lg shadow-md cursor-pointer transition flex items-center gap-1"
                      >
                        <Sparkles className="w-3 h-3 text-[#D4AF37]" />

                        <span>
                          TAKE (RUMMY)
                        </span>
                      </button>
                    ) : (
                      <button
                        on={
                          handleOpenPileClick
                        }
                        className="min-h-[32px] px-3 py-0.5 bg-[#D4AF37] hover:bg-[#E5C158] text-[#0A0F0D] font-extrabold text-[11px] rounded-lg shadow-md cursor-pointer transition"
                      >
                        TAKE
                      </button>
                    )
                  ) : (
                    <button
                      on={
                        handleOpenPileClick
                      }
                      className="min-h-[32px] px-2.5 py-0.5 bg-[#14261D] hover:bg-[#1E3B2C] text-[#74C69D] border border-[#2D6A4F] font-bold text-[10px] rounded-lg shadow cursor-pointer transition flex items-center gap-1"
                    >
                      <Sparkles className="w-2.5 h-2.5 text-[#D4AF37]" />

                      <span>
                        FORM RUMMY
                      </span>
                    </button>
                  )
                )}
            </div>
          </div>

          {/* Open Pile Locked Explanatory Notice Banner */}
          {openPileLockedNotice && (
            <div className="mt-2 w-full max-w-md p-2 bg-[#261515] border border-[#8C2526] rounded-xl text-center text-xs text-[#FAFBFB] animate-in fade-in shadow-lg flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-left">
                <Lock className="w-4 h-4 text-[#E07A7A] shrink-0" />

                <span className="text-[11px] text-[#F3C5C5]">
                  <strong>
                    Open Pile Locked:
                  </strong>{' '}
                  In Hidden Joker mode, you must reveal a valid natural Rummy to draw from the open discard pile, unless this card completes a natural Rummy. (The opening player's special privilege only applies on their first turn).
                </span>
              </div>

              <button
                onClick={() =>
                  setOpenPileLockedNotice(false)
                }
                className="text-[#E07A7A] hover:text-white text-xs px-2 py-1"
              >
                ✕
              </button>
            </div>
          )}

          {/* Last Action Subtitle (Draw and Discard actions are shown under the Wild Joker) */}
          {roomState.lastAction &&
            roomState.lastAction.type !== 'DRAW_CLOSED' &&
            roomState.lastAction.type !== 'DRAW_OPEN' &&
            roomState.lastAction.type !== 'DISCARD' && (
            <div className="mt-2.5 px-3 py-0.5 bg-[#090D0B]/80 border border-[#1E2E25] rounded-full text-[10px] sm:text-[11px] text-[#9FB3A8] flex items-center gap-1.5">
              <span className="font-semibold text-[#D4AF37]">
                {roomState.lastAction.playerName}
              </span>

              <span>
                {roomState.lastAction.type === 'DROP' && 'dropped this round'}
                {roomState.lastAction.type === 'DECLARE' && 'declared hand!'}
              </span>
            </div>
          )}
        </div>

        {/* Persistent Round End Review & Next Round Banner on the Table */}
        {roomState.phase === 'ROUND_END' && (
          <div className="w-full max-w-xl mt-2.5 p-2.5 sm:p-3 bg-[#0D1411]/98 border-2 border-[#D4AF37]/50 rounded-2xl shadow-xl flex flex-col sm:flex-row items-center justify-between gap-2 backdrop-blur z-30">
            <div className="flex items-center gap-2">
              <div className="p-2 bg-[#141F1A] rounded-xl border border-[#263D31]">
                <Trophy className="w-4 h-4 text-[#D4AF37]" />
              </div>

              <div className="text-left">
                <div className="text-xs font-black text-[#FAFBFB]">
                  {roomState.roundResult?.winnerName
                    ? `${roomState.roundResult.winnerName} won Round ${roomState.roundNumber}!`
                    : `Round ${roomState.roundNumber} Concluded`}
                </div>

                <div className="text-[10px] text-[#8FA399]">
                  Active players:{' '}
                  {
                    roomState.players.filter(
                      (p) =>
                        p.status === 'ACTIVE'
                    ).length
                  }{' '}
                  of {roomState.players.length}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
              {onOpenReviewTable && (
                <button
                  onClick={onOpenReviewTable}
                  className="min-h-[38px] px-3 py-1 bg-[#141F1A] hover:bg-[#1E2B25] text-[#DCE2DF] text-xs font-semibold rounded-xl border border-[#24342C] transition cursor-pointer flex items-center gap-1.5 shadow-sm"
                >
                  <Eye className="w-3.5 h-3.5 text-[#D4AF37]" />

                  <span>
                    Review Table
                  </span>
                </button>
              )}

              {isHost &&
                onStartNextRound && (
                  <button
                    id="btn-table-next-round"
                    disabled={isStartingNextRound}
                    onClick={
                      onStartNextRound
                    }
                    className={`min-h-[38px] px-4 py-1 rounded-xl font-display font-black text-xs tracking-wider shadow-md flex items-center gap-1.5 cursor-pointer transition select-none ${
                      isStartingNextRound
                        ? 'bg-[#8F7625] text-[#0A0F0D] cursor-not-allowed opacity-80'
                        : 'bg-[#D4AF37] hover:bg-[#E5C158] active:scale-95 text-[#0A0F0D] shadow-[#D4AF37]/25 ring-1 ring-[#D4AF37]'
                    }`}
                  >
                    {isStartingNextRound ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0A0F0D]" />

                        <span>
                          STARTING...
                        </span>
                      </>
                    ) : (
                      <>
                        <span>
                          Next Round
                        </span>

                        <ArrowRight className="w-3.5 h-3.5" />
                      </>
                    )}
                  </button>
                )}

              {!isHost && (
                <span className="text-[11px] text-[#8FA399] italic">
                  Waiting for host...
                </span>
              )}
            </div>
          </div>
        )}

        {/* Spectator Mode: Live Opponent Hands / Groups */}
        {isLocalPlayerSpectator && roomState.phase === 'PLAYING' && (
          <div className="w-full max-w-3xl mt-2.5 p-3 bg-[#0A100D]/95 border border-[#233C2E] rounded-2xl shadow-xl z-20">
            <div className="flex items-center gap-2 mb-2 pb-1.5 border-b border-[#1A2E23]">
              <Eye className="w-4 h-4 text-[#74C69D]" />
              <span className="text-xs font-bold text-[#74C69D] uppercase tracking-wider">
                Spectator View: Active Opponent Groups
              </span>
              <span className="text-[10px] text-[#8FA399]">
                (Opponent cards visible while spectating)
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-52 overflow-y-auto pr-1">
              {tablePlayers
                .filter((p) => p.id !== myPlayerId && !p.hasDroppedThisRound && p.status !== 'ELIMINATED')
                .map((opponent) => (
                  <div key={opponent.id} className="p-2.5 rounded-xl bg-[#060B08] border border-[#182B21]">
                    <div className="text-[11px] font-bold text-[#D4AF37] mb-2 flex items-center justify-between">
                      <span>{opponent.name}</span>
                      <span className="text-[9px] text-[#8FA399] font-normal">{opponent.cardCount} cards</span>
                    </div>

                    {opponent.spectatorGroups && opponent.spectatorGroups.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {opponent.spectatorGroups.map((groupCards, gIdx) => (
                          <div key={gIdx} className="flex gap-0.5 p-1 bg-[#0E1713] rounded-lg border border-[#203429]">
                            {groupCards.map((card) => (
                              <CardView
                                key={card.id}
                                card={card}
                                wildJokerCard={roomState.wildJokerCard}
                                size="sm"
                              />
                            ))}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-[10px] text-[#5E7067] italic py-1">
                        Cards arranged into standard hand
                      </div>
                    )}
                  </div>
                ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
