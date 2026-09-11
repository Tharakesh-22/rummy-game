import React from 'react';
import { X, BookOpen, CheckCircle, AlertTriangle, Layers } from 'lucide-react';

interface GameRulesModalProps {
  onClose: () => void;
}

export const GameRulesModal: React.FC<GameRulesModalProps> = ({ onClose }) => {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-sm overflow-y-auto">
      <div className="w-full max-w-2xl bg-[#0D1411]/98 border border-[#23332A] rounded-3xl p-5 sm:p-7 text-[#FAFBFB] shadow-2xl shadow-black/90 ring-1 ring-[#D4AF37]/20 my-auto max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#1D2A23] pb-3 mb-4 flex-shrink-0">
          <div className="flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-[#D4AF37]" />
            <h3 className="text-xl font-display font-black tracking-tight text-[#FAFBFB]">
              13-Card Rummy Rules &amp; Combination Guide
            </h3>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-[#8FA399] hover:text-[#FAFBFB] rounded-lg transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto space-y-5 text-xs sm:text-sm text-[#8FA399] pr-1 scrollbar-thin">
          {/* Section: Custom Combination Types */}
          <div>
            <h4 className="text-xs font-black uppercase tracking-wider text-[#D4AF37] mb-2">
              The Three Authoritative Combination Types
            </h4>

            <div className="space-y-3">
              {/* 1. RUMMY */}
              <div className="p-3.5 bg-[#143325]/40 border border-[#2D6A4F]/50 rounded-xl">
                <div className="flex items-center gap-2 mb-1">
                  <span className="px-2 py-0.5 text-[10px] font-black rounded bg-[#143325]/80 text-[#52B788] border border-[#2D6A4F]/60 uppercase">
                    1. RUMMY
                  </span>
                  <span className="font-bold text-[#FAFBFB]">Pure Natural Sequence</span>
                </div>
                <p className="text-xs text-[#C8D1CD] leading-relaxed mb-2">
                  At least <strong>3 cards</strong> of the same suit in consecutive order using their <strong>actual printed ranks</strong>. A physical card that is currently the Wild Joker can still belong to a RUMMY if its printed rank and suit make the sequence natural. A Printed Joker can never be part of a RUMMY.
                </p>
                <div className="bg-[#070B09] p-2 rounded-lg font-mono text-xs text-[#52B788] border border-[#1A2620]">
                  Examples: 3♥ 4♥ 5♥ • 5♠ 6♠ 7♠ 8♠ • 2♦ 3♦ 4♦ 5♦ 6♦
                </div>
              </div>

              {/* 2. SECONDS */}
              <div className="p-3.5 bg-[#162A3B]/40 border border-[#2B4E73]/50 rounded-xl">
                <div className="flex items-center gap-2 mb-1">
                  <span className="px-2 py-0.5 text-[10px] font-black rounded bg-[#162A3B]/80 text-[#6BA4D9] border border-[#2B4E73]/60 uppercase">
                    2. SECONDS
                  </span>
                  <span className="font-bold text-[#FAFBFB]">Sequence with Joker Substitute</span>
                </div>
                <p className="text-xs text-[#C8D1CD] leading-relaxed mb-2">
                  A Joker-assisted group that is <strong>not already a natural RUMMY</strong>. It contains at least one Joker that substitutes for a missing card. The normal form uses at least <strong>two natural cards</strong> of the same suit; the special 3-card form <strong>1 natural card + 2 Wild Jokers</strong> is also valid.
                </p>
                <div className="bg-[#070B09] p-2 rounded-lg font-mono text-xs text-[#6BA4D9] border border-[#1A2620]">
                  Examples: 6♥ 7♥ + Printed Joker • 8♠ + Printed Joker + 10♠ • K♥ + Wild Joker + Wild Joker
                </div>
              </div>

              {/* 3. DUPLICATE SETS */}
              <div className="p-3.5 bg-[#2D1B3B]/40 border border-[#523269]/50 rounded-xl">
                <div className="flex items-center gap-2 mb-1">
                  <span className="px-2 py-0.5 text-[10px] font-black rounded bg-[#2D1B3B]/80 text-[#B87FD9] border border-[#523269]/60 uppercase">
                    3. DUPLICATE SETS
                  </span>
                  <span className="font-bold text-[#FAFBFB]">Same Rank, Different Suits</span>
                </div>
                <p className="text-xs text-[#C8D1CD] leading-relaxed mb-2">
                  Contains 3 or 4 cards of the <strong>same rank but different suits</strong>. The same suit cannot appear twice in one set (even in multi-deck games). Maximum 4 cards. Jokers can be used.
                </p>
                <div className="bg-[#070B09] p-2 rounded-lg font-mono text-xs text-[#B87FD9] border border-[#1A2620]">
                  Examples: 7♥ 7♠ 7♦ • K♥ K♠ K♦ K♣ • 5♠ 5♥ + JOKER
                </div>
              </div>
            </div>
          </div>

          {/* Start-of-Round Reshuffle */}
<div className="p-3.5 bg-[#0E1813] border border-[#D4AF37]/30 rounded-xl">
  <h4 className="text-xs font-black uppercase tracking-wider text-[#D4AF37] mb-1">
    Start-of-Round Reshuffle
  </h4>

  <ul className="list-disc list-inside space-y-1 text-xs text-[#C8D1CD]">
    <li>
      Before the first draw, discard, or drop of a round,
      any eligible player may request a reshuffle regardless
      of turn order.
    </li>

    <li>
      The player must submit <strong>3 doubles</strong>
      (6 cards) plus exactly <strong>1 qualifying Joker</strong>.
    </li>

    <li>
      Open Joker mode: the qualifying Joker may be the
      <strong> Printed Joker or the current Wild Joker</strong>.
    </li>

    <li>
      Hidden Joker mode: only the
      <strong> Printed Joker</strong> qualifies.
      The hidden Wild Joker cannot be used.
    </li>

    <li>
      After a successful reshuffle, the entire deck is
      recreated, shuffled, and redealt to all active players.
      The same round starts again with completely fresh cards.
    </li>
  </ul>
</div>

          {/* Ace Sequence Rules */}
          <div className="p-3.5 bg-[#080D0B] border border-[#1C2822] rounded-xl">
            <h4 className="text-xs font-black uppercase tracking-wider text-[#D4AF37] mb-1">
              Ace Sequence Behavior
            </h4>
            <ul className="list-disc list-inside space-y-1 text-xs text-[#C8D1CD]">
              <li>
                <strong>Ace-Low:</strong> A-2-3 is a valid consecutive sequence.
              </li>
              <li>
                <strong>Ace-High:</strong> Q-K-A is a valid consecutive sequence.
              </li>
              <li className="text-[#E05252] font-semibold">
                <strong>K-A-2 is strictly INVALID:</strong> Aces cannot wrap around King to 2.
              </li>
            </ul>
          </div>

          {/* Scoring Engine & 80-Point Penalty */}
          <div className="p-3.5 bg-[#080D0B] border border-[#1C2822] rounded-xl">
            <h4 className="text-xs font-black uppercase tracking-wider text-[#E05252] mb-1">
              Round Scoring &amp; The 80-Point Rule
            </h4>
            <div className="space-y-2 text-xs text-[#C8D1CD]">
              <p>
                <strong>Round Winner:</strong> Receives exactly <strong>0 points</strong>.
              </p>
              <p>
                <strong>Losing Players (CASE 1 - Missing required sequences):</strong> A player needs at least one valid <strong>RUMMY</strong> and a second sequence. The second sequence may be a valid <strong>SECONDS</strong> or a <strong>second RUMMY</strong>. If this requirement is not met, they receive <strong>80 points</strong>.
              </p>
              <p>
                <strong>Losing Players (CASE 2 - Has both required sequences):</strong> When the player has at least one RUMMY plus either a SECONDS or a second RUMMY, only the point values of remaining ungrouped/invalid cards are added to their score.
              </p>
              <p>
  <strong>Perfect 13-card grouping:</strong> If a non-winning player has all
  13 cards in valid RUMMY/SECONDS/SET groups, they receive exactly
  <strong> 2 points</strong> for that round.
</p>

<p>
  <strong>Drop:</strong> A player may drop only on their turn before drawing
  while their cumulative score is below 201. A first-turn drop gives
  <strong> 20 points</strong>; a later drop gives
  <strong> 40 points</strong>. Drop is unavailable after a player has declared.
</p>
              <div className="grid grid-cols-2 gap-2 mt-2 font-mono text-[11px] bg-[#050807] p-2 rounded border border-[#17211C]">
                <div>A, K, Q, J, 10 = 10 pts</div>
                <div>9 through 2 = Pip value</div>
                <div>Printed &amp; Wild Jokers = 0 pts</div>
                <div className="text-[#E05252]">Invalid Declare = 80 pts</div>
              </div>
            </div>
          </div>

          {/* Elimination & Final Winner */}
          <div className="p-3.5 bg-[#080D0B] border border-[#1C2822] rounded-xl">
            <h4 className="text-xs font-black uppercase tracking-wider text-[#D4AF37] mb-1">
              Elimination &amp; Final Winner
            </h4>
            <p className="text-xs text-[#C8D1CD] leading-relaxed">
              When a player’s cumulative score exceeds 201 points, they are <strong>ELIMINATED</strong> from the match. When only <strong>one active player</strong> remains, that player is declared the <strong>FINAL WINNER</strong>!
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="pt-4 border-t border-[#1D2A23] flex justify-end flex-shrink-0">
          <button
            onClick={onClose}
            className="px-5 py-2 bg-[#D4AF37] hover:bg-[#E5C158] text-[#0A0F0D] font-black text-xs rounded-xl shadow-lg shadow-[#D4AF37]/20 transition cursor-pointer font-display tracking-wider"
          >
            Understood
          </button>
        </div>
      </div>
    </div>
  );
};
