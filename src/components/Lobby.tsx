import React, { useState, useEffect } from 'react';
import { GameRoomState, GameSettings, JokerMode } from '../game/types';
import { getDeckCountForPlayerCount, createDeck } from '../game/deck';
import { getLastRoomSession } from '../socket';
import {
  Users,
  Copy,
  Check,
  Play,
  Bot,
  Layers,
  Eye,
  Lock,
  Share2,
  ShieldCheck,
  BookOpen,
  RotateCcw,
} from 'lucide-react';

interface LobbyProps {
  roomState?: GameRoomState | null;
  myPlayerId: string;
  onCreateRoom: (hostName: string, settings: GameSettings) => void;
  onJoinRoom: (roomCode: string, playerName: string) => void;
  onAddBot: () => void;
  onStartGame: () => void;
  onOpenRules: () => void;
  onOpenTests: () => void;
  initialRoomCode?: string;
}

export const Lobby: React.FC<LobbyProps> = ({
  roomState,
  myPlayerId,
  onCreateRoom,
  onJoinRoom,
  onAddBot,
  onStartGame,
  onOpenRules,
  onOpenTests,
  initialRoomCode = '',
}) => {
  const [activeTab, setActiveTab] = useState<'create' | 'join'>(
    initialRoomCode ? 'join' : 'create'
  );
  const [playerName, setPlayerName] = useState(
    localStorage.getItem('rummy_player_name') || ''
  );
  const [joinRoomCode, setJoinRoomCode] = useState(
    initialRoomCode.toUpperCase()
  );
  const [copied, setCopied] = useState(false);

  // Synchronize the Join form with a room code supplied through
  // a shared URL such as ?room=ABC123.
  useEffect(() => {
    if (initialRoomCode) {
      setJoinRoomCode(initialRoomCode.toUpperCase());
      setActiveTab('join');
    }
  }, [initialRoomCode]);

  // Creation Settings
  const [maxPlayers, setMaxPlayers] = useState<number>(2);
  const [jokerMode, setJokerMode] = useState<JokerMode>('OPEN');
  const maxPointLimit = 201;

  const deckCount = getDeckCountForPlayerCount(maxPlayers);
  const totalDeckCards = createDeck(maxPlayers).length;

  const handleCopyLink = () => {
    if (!roomState) return;
    const url = `${window.location.origin}?room=${roomState.roomCode}`;
    navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!playerName.trim()) return;
    localStorage.setItem('rummy_player_name', playerName.trim());
    onCreateRoom(playerName.trim(), {
      maxPlayers,
      jokerMode,
      maxPointLimit,
      turnTimeoutSeconds: 45,
    });
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!playerName.trim() || !joinRoomCode.trim()) return;
    localStorage.setItem('rummy_player_name', playerName.trim());
    onJoinRoom(joinRoomCode.trim().toUpperCase(), playerName.trim());
  };

  // If already inside a room lobby
  if (roomState && roomState.phase === 'LOBBY') {
    const isHost = roomState.players.find((p) => p.id === myPlayerId)?.isHost ?? false;
    const slotsRemaining = roomState.settings.maxPlayers - roomState.players.length;

    return (
      <div className="flex-1 flex flex-col items-center justify-center p-4 sm:p-6 bg-[#0A0F0D] bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-[#14221C] via-[#0C1511] to-[#0A0F0D] text-[#EAECEB]">
        <div className="w-full max-w-xl bg-[#0D1411]/95 border border-[#24362D] rounded-3xl p-5 sm:p-8 shadow-2xl shadow-black/80 backdrop-blur ring-1 ring-[#D4AF37]/20">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-[#1D2A23] pb-4 mb-6">
            <div>
              <span className="text-xs uppercase font-bold tracking-wider text-[#D4AF37]">
                Lobby Waiting Room
              </span>
              <h2 className="text-2xl sm:text-3xl font-display font-black tracking-tight text-[#FAFBFB] flex items-center gap-2">
                <span>Room {roomState.roomCode}</span>
              </h2>
            </div>

            <button
              onClick={handleCopyLink}
              className="px-3 py-1.5 bg-[#D4AF37] hover:bg-[#E5C158] text-[#0A0F0D] text-xs font-bold rounded-lg transition flex items-center gap-1.5 shadow-md shadow-[#D4AF37]/20 cursor-pointer"
            >
              {copied ? <Check className="w-4 h-4" /> : <Share2 className="w-4 h-4" />}
              <span>{copied ? 'Link Copied!' : 'Share Room'}</span>
            </button>
          </div>

          {/* Configured Settings Summary */}
          <div className="grid grid-cols-3 gap-2 p-3 bg-[#080D0B]/80 rounded-xl border border-[#1A2620] text-center mb-6">
            <div>
              <span className="text-[10px] text-[#7A8A82] uppercase font-bold">Capacity</span>
              <p className="text-sm font-black text-[#52B788]">
                {roomState.players.length} / {roomState.settings.maxPlayers} Players
              </p>
            </div>
            <div>
              <span className="text-[10px] text-[#7A8A82] uppercase font-bold">Joker Mode</span>
              <p className="text-sm font-black text-[#D4AF37] flex items-center justify-center gap-1">
                {roomState.settings.jokerMode === 'HIDDEN' ? (
                  <>
                    <Lock className="w-3.5 h-3.5" />
                    <span>Hidden</span>
                  </>
                ) : (
                  <>
                    <Eye className="w-3.5 h-3.5" />
                    <span>Open</span>
                  </>
                )}
              </p>
            </div>
            <div>
              <span className="text-[10px] text-[#7A8A82] uppercase font-bold">Max Limit</span>
              <p className="text-sm font-black text-[#E05252]">
                {roomState.settings.maxPointLimit} pts
              </p>
            </div>
          </div>

          {/* Player Roster */}
          <div className="mb-6">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#8FA399]">
                Connected Players ({roomState.players.length})
              </span>
              {isHost && slotsRemaining > 0 && (
                <button
                  id="btn-add-bot"
                  onClick={onAddBot}
                  className="text-xs px-2.5 py-1 bg-[#172238] hover:bg-[#202E4A] text-[#8EA7E9] border border-[#2B3B5E] rounded-md transition flex items-center gap-1 font-semibold cursor-pointer"
                >
                  <Bot className="w-3.5 h-3.5" />
                  <span>+ Add AI Player</span>
                </button>
              )}
            </div>

            <div className="space-y-2">
              {roomState.players.map((player, idx) => (
                <div
                  key={player.id}
                  className="flex items-center justify-between p-3 bg-[#111915]/90 border border-[#1E2B23] rounded-xl"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-full bg-[#16291F] text-[#D4AF37] border border-[#D4AF37]/30 flex items-center justify-center font-bold text-xs">
                      {idx + 1}
                    </div>
                    <div>
                      <p className="text-sm font-bold text-[#FAFBFB] flex items-center gap-1.5">
                        <span>{player.name}</span>
                        {player.isHost && (
                          <span className="text-[9px] bg-[#1D170A] border border-[#D4AF37]/50 text-[#D4AF37] font-black px-1.5 py-0.2 rounded uppercase">
                            Host
                          </span>
                        )}
                        {player.isBot && (
                          <span className="text-[9px] bg-[#172238] border border-[#2B3B5E] text-[#8EA7E9] font-bold px-1.5 py-0.2 rounded uppercase">
                            AI
                          </span>
                        )}
                        {player.id === myPlayerId && (
                          <span className="text-[9px] text-[#7A8A82] font-medium">(You)</span>
                        )}
                      </p>
                      <span className="text-[10px] text-[#52B788] font-medium">Ready</span>
                    </div>
                  </div>
                </div>
              ))}

              {/* Empty Slots */}
              {Array.from({ length: slotsRemaining }).map((_, i) => (
                <div
                  key={`empty-${i}`}
                  className="flex items-center justify-between p-3 bg-[#080D0B]/40 border border-dashed border-[#1D2A23] rounded-xl text-[#5D6F66] text-xs"
                >
                  <span>Empty Seat ({roomState.players.length + i + 1})</span>
                  <span className="italic">Waiting for player to join...</span>
                </div>
              ))}
            </div>
          </div>

          {/* Action Footer */}
          <div className="flex flex-col gap-3">
            {isHost ? (
              <button
                id="btn-start-game"
                disabled={roomState.players.length < 2}
                onClick={onStartGame}
                className={`w-full py-3.5 rounded-xl font-black text-base transition flex items-center justify-center gap-2 shadow-xl cursor-pointer ${
                  roomState.players.length >= 2
                    ? 'bg-[#D4AF37] hover:bg-[#E5C158] text-[#0A0F0D] shadow-lg shadow-[#D4AF37]/20 font-display tracking-wider'
                    : 'bg-[#141C17] text-[#55635C] border border-[#1E2922] cursor-not-allowed'
                }`}
              >
                <Play className="w-5 h-5 fill-current" />
                <span>
                  {roomState.players.length < 2
                    ? 'Waiting for at least 2 players'
                    : 'Start Game Deal'}
                </span>
              </button>
            ) : (
              <div className="w-full py-3.5 bg-[#121A15] border border-[#1E2B23] rounded-xl text-center text-sm font-semibold text-[#8FA399] animate-pulse">
                Waiting for host to start the game...
              </div>
            )}

            <div className="flex items-center justify-center gap-4 text-xs text-[#8FA399] pt-2">
              <button
                onClick={onOpenRules}
                className="hover:text-[#D4AF37] transition flex items-center gap-1 cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5 text-[#6BA4D9]" />
                <span>Rummy Rules</span>
              </button>
              <span>•</span>
              <button
                onClick={onOpenTests}
                className="hover:text-[#D4AF37] transition flex items-center gap-1 cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#52B788]" />
                <span>Automated Tests</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Home Screen: Create or Join Game
  return (
    <div className="flex-1 flex flex-col items-center justify-center p-4 sm:p-6 bg-[#0A0F0D] bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-[#14221C] via-[#0C1511] to-[#0A0F0D] text-[#EAECEB]">
      <div className="w-full max-w-lg bg-[#0D1411]/95 border border-[#24362D] rounded-3xl p-6 sm:p-8 shadow-2xl shadow-black/80 backdrop-blur ring-1 ring-[#D4AF37]/20">
        {/* Title Header */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#141F1A] border border-[#263D31] text-[#D4AF37] text-xs font-bold uppercase tracking-wider mb-2">
            <span>♠ ♥ ♦ ♣</span>
            <span>Online Social Rummy</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-display font-black tracking-tight text-[#FAFBFB]">
            13-Card Rummy
          </h1>
          <p className="text-xs sm:text-sm text-[#8FA399] mt-1 max-w-sm mx-auto">
            Play real-time multiplayer 13-card rummy with friends using custom RUMMY, SECONDS, and DUPLICATE SETS rules.
          </p>
        </div>

        {/* Ongoing Match Reconnect Banner (for mobile browser reopen or page refresh) */}
        {(() => {
          const session = getLastRoomSession();
          if (!session) return null;
          return (
            <div
              id="reconnect-banner"
              className="mb-5 p-3.5 bg-[#14221C] border border-[#2E4A3B] rounded-2xl flex items-center justify-between gap-3 shadow-lg"
            >
              <div className="text-left">
                <span className="text-[10px] uppercase font-bold tracking-wider text-[#52B788] block">
                  Active Match Found
                </span>
                <p className="text-xs sm:text-sm font-bold text-[#FAFBFB]">
                  Room <span className="text-[#D4AF37]">{session.roomCode}</span>
                  {session.playerName ? ` (${session.playerName})` : ''}
                </p>
              </div>
              <button
                id="btn-reconnect-ongoing"
                onClick={() => onJoinRoom(session.roomCode, session.playerName || playerName)}
                className="px-3.5 py-2 bg-[#52B788] hover:bg-[#40916C] text-[#0A0F0D] text-xs font-bold rounded-xl transition flex items-center gap-1.5 shadow-md shadow-[#52B788]/20 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reconnect</span>
              </button>
            </div>
          );
        })()}

        {/* Tab Selector: Create vs Join */}
        <div className="grid grid-cols-2 gap-1 p-1 bg-[#080D0B]/70 rounded-xl mb-6 border border-[#1A2620]">
          <button
            id="tab-create"
            onClick={() => setActiveTab('create')}
            className={`py-2 text-xs sm:text-sm font-bold rounded-lg transition cursor-pointer ${
              activeTab === 'create'
                ? 'bg-[#D4AF37] text-[#0A0F0D] shadow-md shadow-[#D4AF37]/20'
                : 'text-[#8FA399] hover:text-[#FAFBFB]'
            }`}
          >
            Create Game
          </button>
          <button
            id="tab-join"
            onClick={() => setActiveTab('join')}
            className={`py-2 text-xs sm:text-sm font-bold rounded-lg transition cursor-pointer ${
              activeTab === 'join'
                ? 'bg-[#D4AF37] text-[#0A0F0D] shadow-md shadow-[#D4AF37]/20'
                : 'text-[#8FA399] hover:text-[#FAFBFB]'
            }`}
          >
            Join Game
          </button>
        </div>

        {/* Create Game Form */}
        {activeTab === 'create' && (
          <form onSubmit={handleCreateSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#8FA399] mb-1.5">
                Your Nickname
              </label>
              <input
                id="input-create-name"
                type="text"
                required
                maxLength={20}
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                placeholder="e.g. Arun, Karthik..."
                className="w-full px-3.5 py-2.5 bg-[#080D0B]/80 border border-[#22332A] rounded-xl text-white placeholder-[#5D6F66] focus:outline-none focus:ring-2 focus:ring-[#D4AF37] text-sm font-medium"
              />
            </div>

            {/* Player Count Selection (2 - 9) */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#8FA399] mb-1.5">
                Number of Players: {maxPlayers}
              </label>
              <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
  {[2, 3, 4, 5, 6, 7, 8, 9].map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setMaxPlayers(num)}
                    className={`py-2 text-xs sm:text-sm font-black rounded-lg transition border cursor-pointer ${
                      maxPlayers === num
                        ? 'bg-[#D4AF37] border-[#E5C158] text-[#0A0F0D] shadow-md shadow-[#D4AF37]/20'
                        : 'bg-[#121A16] border-[#1F2C24] text-[#8FA399] hover:bg-[#1A2520] hover:text-[#FAFBFB]'
                    }`}
                  >
                    {num}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-[#52B788] mt-1.5 flex items-center gap-1 font-medium">
                <Layers className="w-3 h-3" />
                <span>
                  Automatic: {deckCount} deck{deckCount !== 1 ? 's' : ''} ({totalDeckCards} cards total with {deckCount} printed Joker{deckCount !== 1 ? 's' : ''})
                </span>
              </p>
            </div>

            {/* Joker Mode: Hidden vs Open */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#8FA399] mb-1.5">
                Joker Mode
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setJokerMode('OPEN')}
                  className={`p-2.5 rounded-xl border text-left transition cursor-pointer flex flex-col ${
                    jokerMode === 'OPEN'
                      ? 'bg-[#1D170A] border-[#D4AF37] text-white ring-1 ring-[#D4AF37]/30'
                      : 'bg-[#121A16]/80 border-[#1F2C24] text-[#8FA399] hover:text-[#FAFBFB]'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold">
                    <Eye className="w-3.5 h-3.5 text-[#52B788]" />
                    <span>Open Joker</span>
                  </div>
                  <span className="text-[10px] text-[#7A8A82] mt-0.5">
                    Wild rank card displayed on table
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setJokerMode('HIDDEN')}
                  className={`p-2.5 rounded-xl border text-left transition cursor-pointer flex flex-col ${
                    jokerMode === 'HIDDEN'
                      ? 'bg-[#1D170A] border-[#D4AF37] text-white ring-1 ring-[#D4AF37]/30'
                      : 'bg-[#121A16]/80 border-[#1F2C24] text-[#8FA399] hover:text-[#FAFBFB]'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold">
                    <Lock className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>Hidden Joker</span>
                  </div>
                  <span className="text-[10px] text-[#7A8A82] mt-0.5">
                    Secret on server until round end
                  </span>
                </button>
              </div>
            </div>

{/* Max Point Limit */}
<div>
  <label className="block text-xs font-bold uppercase tracking-wider text-[#8FA399] mb-1.5">
    Game Style
  </label>

  <div className="p-3 bg-[#1D170A] border border-[#D4AF37] rounded-xl">
    <div className="flex items-center justify-between gap-3">
      <div>
        <p className="text-sm font-black text-[#FAFBFB]">
          201 Style
        </p>

        <p className="text-[10px] text-[#AFA47A] mt-0.5">
          Players are eliminated when cumulative score exceeds 201.
        </p>
      </div>

      <span className="px-2.5 py-1 bg-[#D4AF37] text-[#0A0F0D] rounded-lg text-xs font-black">
        201 pts
      </span>
    </div>
  </div>
</div>

            <button
              id="btn-submit-create"
              type="submit"
              className="w-full py-3.5 bg-[#D4AF37] hover:bg-[#E5C158] text-[#0A0F0D] font-extrabold text-sm rounded-xl transition shadow-lg shadow-[#D4AF37]/20 cursor-pointer flex items-center justify-center gap-2 font-display tracking-wider"
            >
              <span>Create Private Room</span>
            </button>
          </form>
        )}

        {/* Join Game Form */}
        {activeTab === 'join' && (
          <form onSubmit={handleJoinSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#8FA399] mb-1.5">
                Your Nickname
              </label>
              <input
                id="input-join-name"
                type="text"
                required
                maxLength={20}
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                placeholder="e.g. Priya"
                className="w-full px-3.5 py-2.5 bg-[#080D0B]/80 border border-[#22332A] rounded-xl text-white placeholder-[#5D6F66] focus:outline-none focus:ring-2 focus:ring-[#D4AF37] text-sm font-medium"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#8FA399] mb-1.5">
                6-Character Room Code
              </label>
              <input
                id="input-room-code"
                type="text"
                required
                maxLength={6}
                value={joinRoomCode}
                onChange={(e) => setJoinRoomCode(e.target.value.toUpperCase())}
                placeholder="e.g. A7K92P"
                className="w-full px-3.5 py-2.5 bg-[#080D0B]/80 border border-[#22332A] rounded-xl text-[#D4AF37] placeholder-[#5D6F66] focus:outline-none focus:ring-2 focus:ring-[#D4AF37] font-mono tracking-widest text-center text-lg uppercase font-bold"
              />
            </div>

            <button
              id="btn-submit-join"
              type="submit"
              className="w-full py-3.5 bg-[#D4AF37] hover:bg-[#E5C158] text-[#0A0F0D] font-extrabold text-sm rounded-xl transition shadow-lg shadow-[#D4AF37]/20 cursor-pointer flex items-center justify-center gap-2 font-display tracking-wider"
            >
              <span>Join Room</span>
            </button>
          </form>
        )}

        {/* Rules and Verification Links */}
        <div className="mt-6 pt-4 border-t border-[#1D2A23] flex items-center justify-around text-xs text-[#8FA399]">
          <button
            onClick={onOpenRules}
            className="hover:text-[#D4AF37] transition flex items-center gap-1 cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#6BA4D9]" />
            <span>How to Play</span>
          </button>
          <span>•</span>
          <button
            onClick={onOpenTests}
            className="hover:text-[#D4AF37] transition flex items-center gap-1 cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-[#52B788]" />
            <span>Automated Test Engine</span>
          </button>
        </div>
      </div>
    </div>
  );
};
