import React, { useState, useEffect } from 'react';
import { Card, FinalReviewState, CombinationType } from '../game/types';
import { CardView } from './CardView';
import { classifyCombination } from '../game/combinationValidator';
import { isPrintedJoker, getCardPointValue } from '../game/rules';
import { evaluate13CardHand } from '../game/handEvaluator';
import { submitFinalHandViaSocket } from '../socket';
import {
  CheckCircle2,
  X,
  Plus,
  ArrowRightLeft,
  Sparkles,
  AlertCircle,
  HelpCircle,
  Clock,
  Layers,
  Check,
  ChevronRight,
  RotateCcw,
} from 'lucide-react';

interface FinalReviewModalProps {
  roomCode: string;
  myPlayerId: string;
  finalReviewState: FinalReviewState;
  wildJokerCard: Card | null;
  myCards: Card[];
  myGroups?: Card[][];
  players: {
    id: string;
    name: string;
  }[];
}

export const FinalReviewModal: React.FC<FinalReviewModalProps> = ({
  roomCode,
  myPlayerId,
  finalReviewState,
  wildJokerCard,
  myCards,
  myGroups,
  players,
}) => {
  const isMyTurnToReview =
  finalReviewState.reviewingPlayerIds?.includes(myPlayerId) === true &&
  !finalReviewState.completedPlayerIds.includes(myPlayerId);
  const currentPlayerDecision = finalReviewState.playerDecisions[myPlayerId];
  const hasAlreadySubmitted = !!currentPlayerDecision && currentPlayerDecision.status !== 'PENDING';

  const [isGroupingHand, setIsGroupingHand] = useState(false);
  const [selectedCardIds, setSelectedCardIds] = useState<Set<string>>(new Set());
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Grouping state: array of array of card IDs
  const [groups, setGroups] = useState<string[][]>([]);

  // Initialize final-review groups from the player's exact saved grouping.
  // Do NOT automatically re-arrange the hand when final review opens.
  useEffect(() => {
    if (!isGroupingHand || groups.length > 0 || myCards.length === 0) {
      return;
    }

    if (myGroups && myGroups.length > 0) {
      const validCardIds = new Set(myCards.map((card) => card.id));

      const savedGroups = myGroups
        .map((group) =>
          group
            .map((card) => card.id)
            .filter((id) => validCardIds.has(id))
        )
        .filter((group) => group.length > 0);

      if (savedGroups.length > 0) {
        setGroups(savedGroups);
        return;
      }
    }

    // Only use a fallback if no saved grouping exists.
    setGroups([myCards.map((card) => card.id)]);
  }, [isGroupingHand, myCards, myGroups, groups.length]);

  // Fast map lookup
  const cardMap = new Map<string, Card>();
  for (const c of myCards) {
    cardMap.set(c.id, c);
  }

  // Calculate live validation for groups
  const groupCombinations = groups.map((grpIds) => {
    const grpCards = grpIds.map((id) => cardMap.get(id)!).filter(Boolean);
    const classification = classifyCombination(grpCards, wildJokerCard);
    return {
      cardIds: grpIds,
      cards: grpCards,
      type: classification,
    };
  });

  const validCombinations = groupCombinations.filter((g) => g.type !== null);
  const invalidOrUngroupedCards = groupCombinations
    .filter((g) => g.type === null)
    .flatMap((g) => g.cards);

  const hasPureRummy = groupCombinations.some((g) => g.type === 'RUMMY');
  const pureRummyCount = groupCombinations.filter((g) => g.type === 'RUMMY').length;
  const hasSeconds =
    groupCombinations.some((g) => g.type === 'SECONDS') || pureRummyCount >= 2;

  const isValidGrouping = hasPureRummy && hasSeconds;
  const ungroupedPoints = invalidOrUngroupedCards.reduce(
    (sum, c) => sum + getCardPointValue(c, wildJokerCard),
    0
  );
  const estimatedPoints = isValidGrouping ? Math.min(80, ungroupedPoints) : 80;

  // Multi-card selection handler
  const handleCardClick = (cardId: string) => {
    setSelectedCardIds((prev) => {
      const next = new Set(prev);
      if (next.has(cardId)) {
        next.delete(cardId);
      } else {
        next.add(cardId);
      }
      return next;
    });
  };

  // Group manipulation handlers supporting multiple cards
  const handleMoveSelectedToGroup = (targetGroupIndex: number) => {
    if (selectedCardIds.size === 0) return;

    const newGroups = groups.map((grp) =>
      grp.filter((id) => !selectedCardIds.has(id))
    );
    newGroups[targetGroupIndex].push(...Array.from(selectedCardIds));

    const filtered = newGroups.filter((g) => g.length > 0);
    setGroups(filtered);
    setSelectedCardIds(new Set());
  };

  const handleCreateNewGroupWithSelected = () => {
    if (selectedCardIds.size === 0) return;

    const newGroups = groups.map((grp) =>
      grp.filter((id) => !selectedCardIds.has(id))
    );
    newGroups.push(Array.from(selectedCardIds));

    const filtered = newGroups.filter((g) => g.length > 0);
    setGroups(filtered);
    setSelectedCardIds(new Set());
  };

  const handleAutoArrange = () => {
    const evalRes = evaluate13CardHand(myCards, wildJokerCard);
    const formedGroups: string[][] = evalRes.combinations.map((c) =>
      c.cards.map((card) => card.id)
    );
    if (evalRes.ungroupedCards.length > 0) {
      formedGroups.push(evalRes.ungroupedCards.map((card) => card.id));
    }
    setGroups(formedGroups);
    setSelectedCardIds(new Set());
  };

  const handleResetGroups = () => {
    const allIds = myCards.map((c) => c.id);
    setGroups([allIds]);
    setSelectedCardIds(new Set());
  };

  const handleDeclineGrouping = () => {
    setIsSubmitting(true);
    submitFinalHandViaSocket(roomCode, myPlayerId, [], [], false);
  };

  const handleSubmitGrouping = () => {
    setIsSubmitting(true);
    // Submit the player's exact arranged groups for authoritative server evaluation
    submitFinalHandViaSocket(
      roomCode,
      myPlayerId,
      groups,
      undefined,
      true
    );
  };

  return (
    <div
      id="modal-final-review"
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/90 backdrop-blur-md overflow-y-auto select-none"
    >
      <div className="w-full max-w-3xl bg-[#0D1411] border border-[#23332A] rounded-3xl p-4 sm:p-6 text-[#FAFBFB] shadow-2xl ring-1 ring-[#D4AF37]/30 my-auto max-h-[92vh] flex flex-col">
        {/* Header with Declarer and Wild Joker Banner */}
        <div className="border-b border-[#1E2B23] pb-4 mb-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 bg-[#14231B] border border-[#2A4837] text-[#52B788] text-xs font-bold rounded-full mb-1.5 uppercase tracking-wider">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#52B788]" />
                <span>Declaration Review</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-display font-black text-[#FAFBFB]">
                {finalReviewState.declarerName} has Declared!
              </h2>
            </div>

            {/* Public Wild Joker & Closing Card Display */}
            <div className="flex items-center gap-3">
              {wildJokerCard && (
                <div className="flex items-center gap-2 px-3 py-1.5 bg-[#080D0A] border border-[#23332B] rounded-2xl">
                  <div className="scale-75 origin-center">
                    <CardView card={wildJokerCard} wildJokerCard={wildJokerCard} size="sm" />
                  </div>
                  <div className="text-left text-xs">
                    <div className="text-[10px] uppercase font-bold text-[#D4AF37]">
                      Revealed Wild Joker
                    </div>
                    <div className="font-bold text-[#FAFBFB]">
                      {isPrintedJoker(wildJokerCard)
                        ? 'Printed Joker (Wild: ACE)'
                        : `${wildJokerCard.rank} of ${wildJokerCard.suit}`}
                    </div>
                  </div>
                </div>
              )}

              {finalReviewState.closingCard && (
                <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 bg-[#080D0A] border border-[#23332B] rounded-2xl">
                  <div className="scale-75 origin-center">
                    <CardView
                      card={finalReviewState.closingCard}
                      wildJokerCard={wildJokerCard}
                      size="sm"
                    />
                  </div>
                  <div className="text-left text-xs">
                    <div className="text-[10px] uppercase font-bold text-[#8FA399]">
                      Closing Card
                    </div>
                    <div className="font-bold text-[#FAFBFB]">
                      {finalReviewState.closingCard.rank} of {finalReviewState.closingCard.suit}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Dynamic Body Content */}
        <div className="flex-1 overflow-y-auto pr-1 scrollbar-thin">
          {isMyTurnToReview && !hasAlreadySubmitted ? (
            !isGroupingHand ? (
              /* PROMPT STEP: "Can you group your cards into valid Rummy combinations?" */
              <div className="py-4 space-y-6">
                <div className="p-4 sm:p-5 bg-[#121B16] border border-[#1E2B23] rounded-2xl text-center space-y-2">
                  <h3 className="text-lg sm:text-xl font-display font-extrabold text-[#FAFBFB]">
                    Can you group your cards into valid Rummy combinations?
                  </h3>
                  <p className="text-xs sm:text-sm text-[#8FA399] max-w-xl mx-auto">
                    To receive points only for your ungrouped cards, your hand must contain at least
                    one <strong>Pure Sequence (RUMMY)</strong> and at least one{' '}
                    <strong>Second Sequence (SECONDS)</strong>. If you cannot form both, you will
                    receive 80 points.
                  </p>
                </div>

                {/* Hand preview */}
                <div>
                  <div className="text-xs font-bold text-[#8FA399] uppercase tracking-wider mb-2 flex items-center justify-between">
                    <span>Your Hand ({myCards.length} Cards):</span>
                    <span className="text-[#D4AF37] font-normal">
                      Wild Joker is active for all sets and seconds
                    </span>
                  </div>
                  <div className="flex items-center -space-x-4 overflow-x-auto py-2 px-2 bg-[#080D0A] border border-[#1C2822] rounded-2xl min-h-[105px]">
                    {myCards.map((c) => (
                      <div key={c.id} className="hover:-translate-y-1 transition duration-150">
                        <CardView card={c} wildJokerCard={wildJokerCard} size="md" />
                      </div>
                    ))}
                  </div>
                </div>

                {/* Action Choices */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <button
                    id="btn-confirm-can-group"
                    disabled={isSubmitting}
                    onClick={() => setIsGroupingHand(true)}
                    className="p-4 bg-[#D4AF37] hover:bg-[#E5C158] active:scale-98 text-[#0A0F0D] font-display font-black rounded-2xl transition flex flex-col items-center justify-center gap-1 shadow-lg shadow-[#D4AF37]/20 border border-[#FAFBFB]/20 cursor-pointer text-center"
                  >
                    <div className="flex items-center gap-1.5 text-base">
                      <Check className="w-5 h-5 stroke-[3]" />
                      <span>YES — GROUP MY CARDS</span>
                    </div>
                    <span className="text-[11px] font-sans font-medium text-[#2E2405]">
                      I have valid sequences and sets to minimize my score
                    </span>
                  </button>

                  <button
                    id="btn-decline-cannot-group"
                    disabled={isSubmitting}
                    onClick={handleDeclineGrouping}
                    className="p-4 bg-[#1C1414] hover:bg-[#281A1A] active:scale-98 text-[#F87171] border border-[#451E20] font-display font-black rounded-2xl transition flex flex-col items-center justify-center gap-1 cursor-pointer text-center"
                  >
                    <div className="flex items-center gap-1.5 text-base">
                      <X className="w-5 h-5 stroke-[3]" />
                      <span>NO — I COULD NOT MAKE RUMMY / SECONDS</span>
                    </div>
                    <span className="text-[11px] font-sans font-medium text-[#A67E80]">
                      Accept maximum score of 80 points without arranging
                    </span>
                  </button>
                </div>
              </div>
            ) : (
              /* GROUPING STEP: 13 Cards interactive grouping */
              <div className="py-2 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#1E2B23]">
                  <div>
                    <h3 className="text-lg sm:text-xl font-display font-extrabold text-[#FAFBFB]">
                      Group your final hand (13 Cards)
                    </h3>
                    <p className="text-xs text-[#8FA399]">
                      Click a card to select it, then click "Move card here" to rearrange groups.
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={handleAutoArrange}
                      className="px-3 py-1.5 text-xs bg-[#172238] hover:bg-[#202E4A] text-[#8EA7E9] border border-[#2A3B5E] rounded-xl transition font-medium flex items-center gap-1 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[#6BA4D9]" />
                      <span>Auto-Arrange</span>
                    </button>

                    <button
                      onClick={handleResetGroups}
                      className="px-2.5 py-1.5 text-xs bg-[#141F1A] hover:bg-[#1E2B25] text-[#8FA399] border border-[#23332B] rounded-xl transition flex items-center gap-1 cursor-pointer"
                      title="Reset groups"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Groups Display Area */}
                <div className="flex items-start gap-3 overflow-x-auto overflow-y-visible pb-3 scrollbar-thin touch-pan-x overscroll-x-contain">
                  {groups.map((grpCardIds, gIndex) => {
                    const grpCards = grpCardIds
                      .map((id) => cardMap.get(id))
                      .filter((c): c is Card => c !== undefined);
                    const classification = classifyCombination(grpCards, wildJokerCard);

                    return (
                      <div
                        key={gIndex}
                        className="flex-shrink-0 bg-[#070B09] border border-[#1C2822] rounded-2xl p-3 flex flex-col gap-2 min-w-[170px] shadow-inner"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-bold text-[#8FA399]">
                            GROUP {gIndex + 1} ({grpCards.length})
                          </span>

                          {classification === 'RUMMY' && (
                            <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-[#143325] text-[#52B788] border border-[#2D6A4F]">
                              ✓ RUMMY
                            </span>
                          )}
                          {classification === 'SECONDS' && (
                            <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-[#162A3B] text-[#6BA4D9] border border-[#2B4E73]">
                              ★ SECONDS
                            </span>
                          )}
                          {classification === 'DUPLICATE SETS' && (
                            <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-[#2D1B3B] text-[#B87FD9] border border-[#523269]">
                              ✦ SET
                            </span>
                          )}
                          {!classification && (
                            <span className="px-2 py-0.5 text-[10px] font-medium rounded-full bg-[#1A1F1C] text-[#8FA399] border border-[#262F2A]">
                              {grpCards.length >= 3 ? 'Invalid' : 'Ungrouped'}
                            </span>
                          )}
                        </div>

                        {/* Cards row */}
                        <div className="flex items-center -space-x-3 sm:-space-x-4 py-2 px-1 min-h-[95px] overflow-visible">
                          {grpCards.map((card) => {
                            const isSelected = selectedCardIds.has(card.id);
                            return (
                              <div
                                key={card.id}
                                onClick={() => handleCardClick(card.id)}
                                className={`cursor-pointer transition-transform select-none ${
                                  isSelected
                                    ? '-translate-y-2.5 scale-105 z-30'
                                    : 'hover:-translate-y-1'
                                }`}
                              >
                                <CardView
                                  card={card}
                                  wildJokerCard={wildJokerCard}
                                  isSelected={isSelected}
                                  size="md"
                                />
                              </div>
                            );
                          })}
                        </div>

                        {/* Move selected cards here button */}
                        {selectedCardIds.size > 0 &&
                          !grpCardIds.every((id) => selectedCardIds.has(id)) && (
                            <button
                              onClick={() => handleMoveSelectedToGroup(gIndex)}
                              className="w-full py-1.5 text-[11px] bg-[#141E19] hover:bg-[#1E2B25] active:scale-95 text-[#DCE2DF] rounded-lg border border-[#23332B] transition font-medium flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <ArrowRightLeft className="w-3 h-3 text-[#D4AF37]" />
                              <span>
                                Move {selectedCardIds.size > 1 ? `${selectedCardIds.size} cards` : 'card'} here
                              </span>
                            </button>
                          )}
                      </div>
                    );
                  })}
                </div>

                {/* Toolbar for selected card(s) */}
                {selectedCardIds.size > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-[#141F1A] border border-[#2A3F34] rounded-xl text-xs">
                    <div className="flex items-center gap-2">
                      <span className="text-[#D4AF37] font-semibold">
                        {selectedCardIds.size} {selectedCardIds.size === 1 ? 'card' : 'cards'} selected.
                      </span>
                      <button
                        onClick={() => setSelectedCardIds(new Set())}
                        className="text-[#8FA399] hover:text-[#FAFBFB] underline cursor-pointer text-xs ml-1"
                      >
                        Clear
                      </button>
                    </div>
                    <button
                      onClick={handleCreateNewGroupWithSelected}
                      className="px-3 py-1.5 bg-[#1E2E25] hover:bg-[#283E32] active:scale-95 text-[#52B788] border border-[#2F523E] rounded-lg font-bold flex items-center gap-1 cursor-pointer shadow-sm"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>New Group ({selectedCardIds.size})</span>
                    </button>
                  </div>
                )}

                {/* Score and Validation Status */}
                <div className="p-3.5 bg-[#0B120E] border border-[#1E2B23] rounded-2xl flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-4 flex-wrap">
                    <span
                      className={`flex items-center gap-1 font-semibold ${
                        hasPureRummy ? 'text-[#52B788]' : 'text-[#EF4444]'
                      }`}
                    >
                      {hasPureRummy ? <CheckCircle2 className="w-4 h-4" /> : <X className="w-4 h-4" />}
                      <span>Pure Sequence (RUMMY)</span>
                    </span>

                    <span
                      className={`flex items-center gap-1 font-semibold ${
                        hasSeconds ? 'text-[#6BA4D9]' : 'text-[#EF4444]'
                      }`}
                    >
                      {hasSeconds ? <CheckCircle2 className="w-4 h-4" /> : <X className="w-4 h-4" />}
                      <span>Second Sequence (SECONDS)</span>
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-[#8FA399]">Estimated Score:</span>
                    <strong
                      className={`font-mono text-sm px-2 py-0.5 rounded-lg border ${
                        isValidGrouping
                          ? estimatedPoints === 0
                            ? 'bg-[#143325] text-[#52B788] border-[#2D6A4F]'
                            : 'bg-[#2E2405] text-[#D4AF37] border-[#8F7625]'
                          : 'bg-[#261011] text-[#F87171] border-[#661E20]'
                      }`}
                    >
                      {estimatedPoints} pts
                    </strong>
                  </div>
                </div>

                {/* Action buttons */}
                <div className="flex items-center justify-between gap-3 pt-2">
                  <button
                    disabled={isSubmitting}
                    onClick={() => setIsGroupingHand(false)}
                    className="px-4 py-2.5 text-xs text-[#8FA399] hover:text-[#FAFBFB] bg-[#141F1A] rounded-xl border border-[#23332B] transition cursor-pointer"
                  >
                    Back to Choice
                  </button>

                  <button
                    id="btn-submit-final-grouping"
                    disabled={isSubmitting}
                    onClick={handleSubmitGrouping}
                    className="px-6 py-2.5 bg-[#D4AF37] hover:bg-[#E5C158] active:scale-95 text-[#0A0F0D] font-display font-black text-xs sm:text-sm rounded-xl transition shadow-lg shadow-[#D4AF37]/20 border border-[#FAFBFB]/20 cursor-pointer flex items-center gap-2"
                  >
                    <span>CONFIRM FINAL GROUPING</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )
          ) : (
            /* WAITING STATE: Display review queue in real-time */
            <div className="py-6 space-y-6 text-center">
              <div className="max-w-md mx-auto space-y-2">
                <div className="inline-flex items-center gap-2 px-3 py-1 bg-[#15221B] border border-[#2A3F34] rounded-full text-xs text-[#74C69D]">
                  <Clock className="w-3.5 h-3.5 animate-spin" />
                  <span>Processing Remaining Players Simultaneously...</span>
                </div>
                <h3 className="text-lg font-bold text-[#FAFBFB]">
                  Authoritative Review in Progress
                </h3>
                <p className="text-xs text-[#8FA399]">
                  All remaining active players can review and submit their cards at the same time.
                  Dropped players are already recorded. Scores will be finalized automatically once
                  every remaining active player has submitted.
                </p>
              </div>

              {/* Status breakdown for all players */}
              <div className="max-w-lg mx-auto bg-[#070B09] border border-[#1C2822] rounded-2xl overflow-hidden divide-y divide-[#18231D]">
                {/* Declarer row */}
                <div className="p-3 flex items-center justify-between text-xs bg-[#143325]/20">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#52B788]" />
                    <span className="font-bold text-[#FAFBFB]">
                      {finalReviewState.declarerName}
                    </span>
                    <span className="text-[10px] bg-[#143325] text-[#52B788] px-1.5 py-0.5 rounded font-bold uppercase">
                      Declarer • Winner
                    </span>
                  </div>
                  <span className="font-mono font-bold text-[#52B788]">0 pts</span>
                </div>

                {/* All remaining players */}
{finalReviewState.pendingPlayerIds.map((pId) => {
  const decision =
    finalReviewState.playerDecisions[pId];

  const player =
    players.find(
      (p) => p.id === pId
    );

  const isDropped =
    player?.hasDroppedThisRound === true;

  const isCurrent =
    !isDropped &&
    finalReviewState.reviewingPlayerIds?.includes(
      pId
    ) === true &&
    !finalReviewState.completedPlayerIds.includes(
      pId
    );

  const isSubmitted =
    decision?.status === 'SUBMITTED';

  const isDeclined =
    decision?.status === 'DECLINED';

  return (
    <div
      key={pId}
      className={`p-3 flex items-center justify-between text-xs ${
        isCurrent
          ? 'bg-[#2E2405]/20 font-bold'
          : isSubmitted
          ? 'bg-[#143325]/15'
          : isDropped
          ? 'bg-[#261515]/20'
          : ''
      }`}
    >
      <div className="flex items-center gap-2 truncate">

        {/* Status Icon */}
        {isDropped ? (
          <X className="w-4 h-4 text-[#E07A7A]" />
        ) : isSubmitted ? (
          <CheckCircle2 className="w-4 h-4 text-[#52B788]" />
        ) : isDeclined ? (
          <X className="w-4 h-4 text-[#EF4444]" />
        ) : isCurrent ? (
          <Clock className="w-4 h-4 text-[#D4AF37] animate-pulse" />
        ) : (
          <div className="w-4 h-4 rounded-full border border-[#23332B]" />
        )}

        {/* Player Name */}
        <span className="text-[#FAFBFB] truncate">
          {decision?.playerName ||
            player?.name ||
            pId}
        </span>

        {/* You */}
        {pId === myPlayerId && (
          <span className="text-[10px] text-[#7A8A82]">
            (You)
          </span>
        )}

        {/* DROPPED */}
        {isDropped && (
          <span className="text-[10px] bg-[#3B1516] text-[#E07A7A] px-1.5 py-0.5 rounded font-bold uppercase">
            Dropped
          </span>
        )}

        {/* REVIEWING */}
        {isCurrent && (
          <span className="text-[10px] bg-[#2E2405] text-[#D4AF37] px-1.5 py-0.5 rounded font-bold uppercase">
            Reviewing
          </span>
        )}

        {/* SUBMITTED */}
        {isSubmitted && !isDropped && (
          <span className="text-[10px] bg-[#143325] text-[#52B788] px-1.5 py-0.5 rounded font-bold uppercase">
            Submitted
          </span>
        )}

        {/* DECLINED */}
        {isDeclined && !isDropped && (
          <span className="text-[10px] bg-[#3B1516] text-[#F87171] px-1.5 py-0.5 rounded font-bold uppercase">
            Declined
          </span>
        )}
      </div>

      {/* Points / Status */}
      <div className="font-mono text-xs">
        {isDropped ? (
          <span className="text-[#E07A7A]">
            +{decision?.calculatedPoints ?? 0} pts
          </span>
        ) : isSubmitted ? (
          <span className="text-[#D4AF37]">
            +{decision?.calculatedPoints ?? 0} pts
          </span>
        ) : isDeclined ? (
          <span className="text-[#EF4444]">
            +{decision?.calculatedPoints ?? 80} pts
          </span>
        ) : (
          <span className="text-[#7A8A82] italic">
            Pending
          </span>
        )}
      </div>
    </div>
  );
})}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
