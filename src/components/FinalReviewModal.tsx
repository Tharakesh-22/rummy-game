import React, { useEffect, useState } from 'react';
import { Card, FinalReviewState } from '../game/types';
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
  Clock,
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
    hasDroppedThisRound?: boolean;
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
  /*
   * ------------------------------------------------------------
   * REVIEW STATUS
   * ------------------------------------------------------------
   */

  const isMyTurnToReview =
    finalReviewState.reviewingPlayerIds?.includes(myPlayerId) === true &&
    !finalReviewState.completedPlayerIds.includes(myPlayerId);

  const currentPlayerDecision =
    finalReviewState.playerDecisions[myPlayerId];

  const hasAlreadySubmitted =
    !!currentPlayerDecision &&
    currentPlayerDecision.status !== 'PENDING';

  /*
   * ------------------------------------------------------------
   * LOCAL UI STATE
   * ------------------------------------------------------------
   */

  const [isGroupingHand, setIsGroupingHand] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  /*
   * IMPORTANT:
   * Use a Set so multiple cards can be selected at the same time,
   * exactly like the normal HandView.
   */
  const [selectedCardIds, setSelectedCardIds] = useState<Set<string>>(
    new Set()
  );

  /*
   * Groups are represented by card IDs.
   *
   * Example:
   * [
   *   ['card1', 'card2', 'card3'],
   *   ['card4', 'card5', 'card6'],
   *   ['card7']
   * ]
   */
  const [groups, setGroups] = useState<string[][]>([]);

  /*
   * ------------------------------------------------------------
   * CARD MAP
   * ------------------------------------------------------------
   */

  const cardMap = new Map<string, Card>();

  for (const card of myCards) {
    cardMap.set(card.id, card);
  }

  /*
   * ------------------------------------------------------------
   * INITIALIZE GROUPS
   *
   * First preference:
   *   Use the exact grouping the player had before declaration.
   *
   * Fallback:
   *   Put all cards into one group.
   * ------------------------------------------------------------
   */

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

    setGroups([myCards.map((card) => card.id)]);
  }, [isGroupingHand, myCards, myGroups, groups.length]);

  /*
   * ------------------------------------------------------------
   * KEEP GROUPS SYNCHRONIZED WITH CURRENT HAND
   * ------------------------------------------------------------
   */

  useEffect(() => {
    if (!isGroupingHand || myCards.length === 0) {
      return;
    }

    const currentCardIds = new Set(myCards.map((card) => card.id));

    setSelectedCardIds((previous) => {
      const next = new Set<string>();

      for (const id of previous) {
        if (currentCardIds.has(id)) {
          next.add(id);
        }
      }

      return next;
    });

    setGroups((previousGroups) => {
      if (previousGroups.length === 0) {
        return [myCards.map((card) => card.id)];
      }

      const cleanedGroups = previousGroups
        .map((group) =>
          group.filter((id) => currentCardIds.has(id))
        )
        .filter((group) => group.length > 0);

      const assignedIds = new Set(cleanedGroups.flat());

      const unassignedIds = myCards
        .filter((card) => !assignedIds.has(card.id))
        .map((card) => card.id);

      if (unassignedIds.length > 0) {
        if (cleanedGroups.length === 0) {
          return [unassignedIds];
        }

        const nextGroups = [...cleanedGroups];

        nextGroups[nextGroups.length - 1] = [
          ...nextGroups[nextGroups.length - 1],
          ...unassignedIds,
        ];

        return nextGroups;
      }

      return cleanedGroups;
    });
  }, [myCards.map((card) => card.id).join(','), isGroupingHand]);

  /*
   * ------------------------------------------------------------
   * MULTI-CARD SELECTION
   *
   * Same interaction model as normal HandView:
   * tap once  -> select
   * tap again -> deselect
   * ------------------------------------------------------------
   */

  const handleCardClick = (cardId: string) => {
    setSelectedCardIds((previous) => {
      const next = new Set(previous);

      if (next.has(cardId)) {
        next.delete(cardId);
      } else {
        next.add(cardId);
      }

      return next;
    });
  };

  const handleClearSelection = () => {
    setSelectedCardIds(new Set());
  };

  /*
   * ------------------------------------------------------------
   * GROUP / UNGROUP / MOVE
   * ------------------------------------------------------------
   */

  /*
   * Create a new group from ALL selected cards.
   *
   * This is the same behavior used during normal play.
   */
  const handleCreateGroupFromSelected = () => {
    if (selectedCardIds.size === 0) {
      return;
    }

    const selectedArray = Array.from(selectedCardIds);

    const remainingGroups = groups
      .map((group) =>
        group.filter((id) => !selectedCardIds.has(id))
      )
      .filter((group) => group.length > 0);

    setGroups([
      ...remainingGroups,
      selectedArray,
    ]);

    setSelectedCardIds(new Set());
  };

  /*
   * Ungroup all selected cards.
   *
   * The selected cards are removed from their current groups
   * and placed into the last remaining group.
   *
   * This mirrors the normal HandView behavior.
   */
  const handleUngroupSelected = () => {
    if (selectedCardIds.size === 0) {
      return;
    }

    const remainingGroups = groups
      .map((group) =>
        group.filter((id) => !selectedCardIds.has(id))
      )
      .filter((group) => group.length > 0);

    const ungroupedCards = Array.from(selectedCardIds);

    if (remainingGroups.length === 0) {
      setGroups([ungroupedCards]);
    } else {
      const nextGroups = [...remainingGroups];

      nextGroups[nextGroups.length - 1] = [
        ...nextGroups[nextGroups.length - 1],
        ...ungroupedCards,
      ];

      setGroups(nextGroups);
    }

    setSelectedCardIds(new Set());
  };

  /*
   * Move ALL selected cards into a particular group.
   */
  const handleMoveSelectedToGroup = (
    targetGroupIndex: number
  ) => {
    if (selectedCardIds.size === 0) {
      return;
    }

    const selectedArray = Array.from(selectedCardIds);

    const nextGroups = groups
      .map((group, groupIndex) => {
        if (groupIndex === targetGroupIndex) {
          const combined = [...group];

          for (const cardId of selectedArray) {
            if (!combined.includes(cardId)) {
              combined.push(cardId);
            }
          }

          return combined;
        }

        return group.filter(
          (id) => !selectedCardIds.has(id)
        );
      })
      .filter((group) => group.length > 0);

    setGroups(nextGroups);
    setSelectedCardIds(new Set());
  };

  /*
   * ------------------------------------------------------------
   * AUTO ARRANGE
   * ------------------------------------------------------------
   */

  const handleAutoArrange = () => {
    const evaluation = evaluate13CardHand(
      myCards,
      wildJokerCard
    );

    const formedGroups: string[][] =
      evaluation.combinations.map((combination) =>
        combination.cards.map((card) => card.id)
      );

    if (evaluation.ungroupedCards.length > 0) {
      formedGroups.push(
        evaluation.ungroupedCards.map((card) => card.id)
      );
    }

    setGroups(formedGroups);
    setSelectedCardIds(new Set());
  };

  /*
   * ------------------------------------------------------------
   * RESET
   * ------------------------------------------------------------
   */

  const handleResetGroups = () => {
    setGroups([
      myCards.map((card) => card.id),
    ]);

    setSelectedCardIds(new Set());
  };

  /*
   * ------------------------------------------------------------
   * LIVE GROUP VALIDATION
   * ------------------------------------------------------------
   */

  const groupCombinations = groups.map((groupIds) => {
    const groupCards = groupIds
      .map((id) => cardMap.get(id))
      .filter((card): card is Card => card !== undefined);

    const classification = classifyCombination(
      groupCards,
      wildJokerCard
    );

    return {
      cardIds: groupIds,
      cards: groupCards,
      type: classification,
    };
  });

  const hasPureRummy = groupCombinations.some(
    (group) => group.type === 'RUMMY'
  );

  const pureRummyCount = groupCombinations.filter(
    (group) => group.type === 'RUMMY'
  ).length;

  /*
   * Two disjoint RUMMY sequences satisfy the second-sequence
   * requirement.
   */
  const hasSeconds =
    groupCombinations.some(
      (group) => group.type === 'SECONDS'
    ) || pureRummyCount >= 2;

  const isValidGrouping =
    hasPureRummy && hasSeconds;

  /*
   * Cards belonging to invalid / ungrouped groups.
   */
  const invalidOrUngroupedCards =
    groupCombinations
      .filter((group) => group.type === null)
      .flatMap((group) => group.cards);

  const ungroupedPoints =
    invalidOrUngroupedCards.reduce(
      (sum, card) =>
        sum +
        getCardPointValue(
          card,
          wildJokerCard
        ),
      0
    );

  const estimatedPoints = isValidGrouping
    ? Math.min(80, ungroupedPoints)
    : 80;

  const selectedCount = selectedCardIds.size;

  /*
   * ------------------------------------------------------------
   * SUBMIT / DECLINE
   * ------------------------------------------------------------
   */

  const handleDeclineGrouping = () => {
    if (isSubmitting) {
      return;
    }

    setIsSubmitting(true);

    submitFinalHandViaSocket(
      roomCode,
      myPlayerId,
      [],
      [],
      false
    );
  };

  const handleSubmitGrouping = () => {
    if (isSubmitting) {
      return;
    }

    setIsSubmitting(true);

    /*
     * Send the exact groups to the server.
     * Server remains authoritative and performs the final validation.
     */
    submitFinalHandViaSocket(
      roomCode,
      myPlayerId,
      groups,
      undefined,
      true
    );
  };

  /*
   * ------------------------------------------------------------
   * RENDER
   * ------------------------------------------------------------
   */

  return (
    <div
      id="modal-final-review"
      className="
        fixed inset-0 z-50
        bg-black/90
        backdrop-blur-md
        overflow-y-auto
        overscroll-contain
        select-none
        p-2
        sm:p-4
      "
    >
      <div
        className="
          w-full
          max-w-3xl
          mx-auto
          bg-[#0D1411]
          border border-[#23332A]
          rounded-3xl
          text-[#FAFBFB]
          shadow-2xl
          ring-1 ring-[#D4AF37]/30
          my-2
          sm:my-4
          min-h-[calc(100dvh-1rem)]
          sm:min-h-0
          max-h-[calc(100dvh-1rem)]
          sm:max-h-[92vh]
          flex
          flex-col
          overflow-hidden
        "
      >
        {/* =====================================================
            HEADER
            ===================================================== */}

        <div
          className="
            flex-shrink-0
            border-b border-[#1E2B23]
            p-3
            sm:p-6
          "
        >
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div
                  className="
                    inline-flex
                    items-center
                    gap-2
                    px-3
                    py-1
                    bg-[#14231B]
                    border border-[#2A4837]
                    text-[#52B788]
                    text-[10px]
                    sm:text-xs
                    font-bold
                    rounded-full
                    mb-1.5
                    uppercase
                    tracking-wider
                  "
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Declaration Review</span>
                </div>

                <h2
                  className="
                    text-lg
                    sm:text-2xl
                    font-display
                    font-black
                    text-[#FAFBFB]
                    leading-tight
                  "
                >
                  {finalReviewState.declarerName} has Declared!
                </h2>
              </div>

              {/* Public Wild Joker */}
              {wildJokerCard && (
                <div
                  className="
                    flex
                    items-center
                    gap-2
                    px-2
                    sm:px-3
                    py-1.5
                    bg-[#080D0A]
                    border border-[#23332B]
                    rounded-2xl
                    max-w-full
                  "
                >
                  <div className="scale-75 origin-center flex-shrink-0">
                    <CardView
                      card={wildJokerCard}
                      wildJokerCard={wildJokerCard}
                      size="sm"
                    />
                  </div>

                  <div className="text-left text-[10px] sm:text-xs min-w-0">
                    <div
                      className="
                        text-[9px]
                        sm:text-[10px]
                        uppercase
                        font-bold
                        text-[#D4AF37]
                      "
                    >
                      Revealed Wild Joker
                    </div>

                    <div className="font-bold text-[#FAFBFB] truncate">
                      {isPrintedJoker(wildJokerCard)
                        ? 'Printed Joker (Wild: ACE)'
                        : `${wildJokerCard.rank} of ${wildJokerCard.suit}`}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Closing card */}
            {finalReviewState.closingCard && (
              <div
                className="
                  flex
                  items-center
                  gap-2
                  px-2
                  sm:px-3
                  py-1.5
                  bg-[#080D0A]
                  border border-[#23332B]
                  rounded-2xl
                  w-fit
                  max-w-full
                "
              >
                <div className="scale-75 origin-center flex-shrink-0">
                  <CardView
                    card={finalReviewState.closingCard}
                    wildJokerCard={wildJokerCard}
                    size="sm"
                  />
                </div>

                <div className="text-left text-[10px] sm:text-xs">
                  <div className="text-[9px] sm:text-[10px] uppercase font-bold text-[#8FA399]">
                    Closing Card
                  </div>

                  <div className="font-bold text-[#FAFBFB]">
                    {finalReviewState.closingCard.rank} of{' '}
                    {finalReviewState.closingCard.suit}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* =====================================================
            BODY
            ===================================================== */}

        <div
          className="
            flex-1
            min-h-0
            overflow-y-auto
            overscroll-contain
            scrollbar-thin
          "
        >
          {isMyTurnToReview && !hasAlreadySubmitted ? (
            !isGroupingHand ? (
              /* =================================================
                 PROMPT STEP
                 ================================================= */

              <div className="p-3 sm:p-6 space-y-5 sm:space-y-6">
                <div
                  className="
                    p-4
                    sm:p-5
                    bg-[#121B16]
                    border border-[#1E2B23]
                    rounded-2xl
                    text-center
                    space-y-2
                  "
                >
                  <h3
                    className="
                      text-base
                      sm:text-xl
                      font-display
                      font-extrabold
                      text-[#FAFBFB]
                    "
                  >
                    Can you group your cards into valid Rummy combinations?
                  </h3>

                  <p
                    className="
                      text-xs
                      sm:text-sm
                      text-[#8FA399]
                      max-w-xl
                      mx-auto
                      leading-relaxed
                    "
                  >
                    To receive points only for your ungrouped cards,
                    your hand must contain at least one{' '}
                    <strong>Pure Sequence (RUMMY)</strong> and at least
                    one <strong>Second Sequence (SECONDS)</strong>.
                    If you cannot form both, you will receive 80 points.
                  </p>
                </div>

                {/* Hand preview */}
                <div>
                  <div
                    className="
                      text-[10px]
                      sm:text-xs
                      font-bold
                      text-[#8FA399]
                      uppercase
                      tracking-wider
                      mb-2
                      flex
                      flex-wrap
                      items-center
                      justify-between
                      gap-2
                    "
                  >
                    <span>
                      Your Hand ({myCards.length} Cards)
                    </span>

                    <span className="text-[#D4AF37] font-normal">
                      Wild Joker is active
                    </span>
                  </div>

                  <div
                    className="
                      flex
                      items-center
                      -space-x-4
                      overflow-x-auto
                      touch-pan-x
                      py-3
                      px-2
                      bg-[#080D0A]
                      border border-[#1C2822]
                      rounded-2xl
                      min-h-[105px]
                    "
                  >
                    {myCards.map((card) => (
                      <div
                        key={card.id}
                        className="
                          flex-shrink-0
                          hover:-translate-y-1
                          transition
                          duration-150
                        "
                      >
                        <CardView
                          card={card}
                          wildJokerCard={wildJokerCard}
                          size="md"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                {/* Action choices */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
                  <button
                    id="btn-confirm-can-group"
                    disabled={isSubmitting}
                    onClick={() => setIsGroupingHand(true)}
                    className="
                      min-h-[72px]
                      p-4
                      bg-[#D4AF37]
                      hover:bg-[#E5C158]
                      active:scale-[0.98]
                      text-[#0A0F0D]
                      font-display
                      font-black
                      rounded-2xl
                      transition
                      flex
                      flex-col
                      items-center
                      justify-center
                      gap-1
                      shadow-lg
                      shadow-[#D4AF37]/20
                      border border-[#FAFBFB]/20
                      cursor-pointer
                      text-center
                    "
                  >
                    <div className="flex items-center gap-1.5 text-sm sm:text-base">
                      <Check className="w-5 h-5 stroke-[3]" />
                      <span>YES — GROUP MY CARDS</span>
                    </div>

                    <span className="text-[10px] sm:text-[11px] font-sans font-medium text-[#2E2405]">
                      I have valid sequences and sets to minimize my score
                    </span>
                  </button>

                  <button
                    id="btn-decline-cannot-group"
                    disabled={isSubmitting}
                    onClick={handleDeclineGrouping}
                    className="
                      min-h-[72px]
                      p-4
                      bg-[#1C1414]
                      hover:bg-[#281A1A]
                      active:scale-[0.98]
                      text-[#F87171]
                      border border-[#451E20]
                      font-display
                      font-black
                      rounded-2xl
                      transition
                      flex
                      flex-col
                      items-center
                      justify-center
                      gap-1
                      cursor-pointer
                      text-center
                    "
                  >
                    <div className="flex items-center gap-1.5 text-sm sm:text-base">
                      <X className="w-5 h-5 stroke-[3]" />
                      <span>NO — I COULD NOT MAKE RUMMY / SECONDS</span>
                    </div>

                    <span className="text-[10px] sm:text-[11px] font-sans font-medium text-[#A67E80]">
                      Accept maximum score of 80 points without arranging
                    </span>
                  </button>
                </div>
              </div>
            ) : (
              /* =================================================
                 GROUPING STEP
                 ================================================= */

              <div className="p-3 sm:p-5 space-y-4">
                {/* Grouping header */}
                <div
                  className="
                    flex
                    flex-col
                    sm:flex-row
                    sm:items-center
                    sm:justify-between
                    gap-3
                    pb-3
                    border-b border-[#1E2B23]
                  "
                >
                  <div>
                    <h3
                      className="
                        text-base
                        sm:text-xl
                        font-display
                        font-extrabold
                        text-[#FAFBFB]
                      "
                    >
                      Group your final hand ({myCards.length} Cards)
                    </h3>

                    <p className="text-[11px] sm:text-xs text-[#8FA399] mt-1">
                      Select multiple cards, then group, ungroup or move them together.
                    </p>
                  </div>

                  {/* Tools */}
                  <div className="flex items-center gap-2">
                    <button
                      onClick={handleAutoArrange}
                      disabled={isSubmitting}
                      className="
                        min-h-[36px]
                        px-3
                        py-1.5
                        text-[11px]
                        sm:text-xs
                        bg-[#172238]
                        hover:bg-[#202E4A]
                        text-[#8EA7E9]
                        border border-[#2A3B5E]
                        rounded-xl
                        transition
                        font-medium
                        flex
                        items-center
                        gap-1
                        cursor-pointer
                        whitespace-nowrap
                      "
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[#6BA4D9]" />
                      <span>Auto-Arrange</span>
                    </button>

                    <button
                      onClick={handleResetGroups}
                      disabled={isSubmitting}
                      className="
                        min-h-[36px]
                        w-9
                        bg-[#141F1A]
                        hover:bg-[#1E2B25]
                        text-[#8FA399]
                        border border-[#23332B]
                        rounded-xl
                        transition
                        flex
                        items-center
                        justify-center
                        cursor-pointer
                      "
                      title="Reset groups"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* =================================================
                    MULTI-SELECTION TOOLBAR
                    ================================================= */}

                {selectedCount > 0 && (
                  <div
                    className="
                      sticky
                      top-0
                      z-40
                      p-2.5
                      sm:p-3
                      bg-[#111A15]/95
                      backdrop-blur-md
                      border border-[#2A3F34]
                      rounded-xl
                      shadow-lg
                    "
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[#D4AF37] font-bold text-xs sm:text-sm whitespace-nowrap">
                          {selectedCount} card
                          {selectedCount !== 1 ? 's' : ''} selected
                        </span>

                        <button
                          onClick={handleClearSelection}
                          disabled={isSubmitting}
                          className="
                            text-[10px]
                            sm:text-xs
                            text-[#8FA399]
                            hover:text-[#FAFBFB]
                            underline
                            cursor-pointer
                          "
                        >
                          Clear
                        </button>
                      </div>

                      <div className="flex flex-wrap gap-2 sm:ml-auto">
                        <button
                          id="btn-group-selected-final"
                          onClick={handleCreateGroupFromSelected}
                          disabled={isSubmitting}
                          className="
                            min-h-[34px]
                            px-3
                            py-1.5
                            bg-[#17243A]
                            hover:bg-[#213250]
                            text-[#8EA7E9]
                            border border-[#2A3B5E]
                            rounded-lg
                            text-[10px]
                            sm:text-xs
                            font-bold
                            flex
                            items-center
                            justify-center
                            gap-1
                            cursor-pointer
                          "
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>
                            GROUP ({selectedCount})
                          </span>
                        </button>

                        <button
                          id="btn-ungroup-selected-final"
                          onClick={handleUngroupSelected}
                          disabled={isSubmitting}
                          className="
                            min-h-[34px]
                            px-3
                            py-1.5
                            bg-[#281719]
                            hover:bg-[#351D20]
                            text-[#F28B8B]
                            border border-[#512326]
                            rounded-lg
                            text-[10px]
                            sm:text-xs
                            font-bold
                            flex
                            items-center
                            justify-center
                            gap-1
                            cursor-pointer
                          "
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>UNGROUP</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* =================================================
                    GROUPS
                    ================================================= */}

                <div
                  className="
                    flex
                    items-start
                    gap-2.5
                    sm:gap-3
                    overflow-x-auto
                    overflow-y-visible
                    pb-4
                    scrollbar-thin
                    touch-pan-x
                    overscroll-x-contain
                  "
                >
                  {groups.map((groupCardIds, groupIndex) => {
                    const groupCards = groupCardIds
                      .map((id) => cardMap.get(id))
                      .filter(
                        (card): card is Card =>
                          card !== undefined
                      );

                    const classification =
                      classifyCombination(
                        groupCards,
                        wildJokerCard
                      );

                    const hasSelectedCardInGroup =
                      groupCardIds.some((id) =>
                        selectedCardIds.has(id)
                      );

                    /*
                     * If every card in this group is selected,
                     * moving the selection to the same group is
                     * unnecessary.
                     */
                    const entireGroupSelected =
                      groupCardIds.length > 0 &&
                      groupCardIds.every((id) =>
                        selectedCardIds.has(id)
                      );

                    return (
                      <div
                        key={groupIndex}
                        className={`
                          flex-shrink-0
                          w-[210px]
                          sm:w-[230px]
                          bg-[#070B09]
                          border
                          rounded-2xl
                          p-2.5
                          sm:p-3
                          flex
                          flex-col
                          gap-2
                          transition-all
                          shadow-inner
                          ${
                            hasSelectedCardInGroup
                              ? 'border-[#D4AF37]/50 ring-1 ring-[#D4AF37]/20'
                              : 'border-[#1C2822]'
                          }
                        `}
                      >
                        {/* Group header */}
                        <div
                          className="
                            flex
                            items-center
                            justify-between
                            gap-2
                            px-1
                          "
                        >
                          <span className="text-[10px] sm:text-xs font-semibold text-[#8FA399] whitespace-nowrap">
                            GROUP {groupIndex + 1} ({groupCards.length})
                          </span>

                          {classification === 'RUMMY' && (
                            <span
                              className="
                                px-1.5
                                sm:px-2
                                py-0.5
                                text-[9px]
                                sm:text-[10px]
                                font-black
                                rounded-full
                                bg-[#143325]
                                text-[#52B788]
                                border border-[#2D6A4F]
                                whitespace-nowrap
                              "
                            >
                              ✓ RUMMY
                            </span>
                          )}

                          {classification === 'SECONDS' && (
                            <span
                              className="
                                px-1.5
                                sm:px-2
                                py-0.5
                                text-[9px]
                                sm:text-[10px]
                                font-black
                                rounded-full
                                bg-[#162A3B]
                                text-[#6BA4D9]
                                border border-[#2B4E73]
                                whitespace-nowrap
                              "
                            >
                              ★ SECONDS
                            </span>
                          )}

                          {classification === 'DUPLICATE SETS' && (
                            <span
                              className="
                                px-1.5
                                sm:px-2
                                py-0.5
                                text-[9px]
                                sm:text-[10px]
                                font-black
                                rounded-full
                                bg-[#2D1B3B]
                                text-[#B87FD9]
                                border border-[#523269]
                                whitespace-nowrap
                              "
                            >
                              ✦ SET
                            </span>
                          )}

                          {!classification && (
                            <span
                              className="
                                px-1.5
                                sm:px-2
                                py-0.5
                                text-[9px]
                                sm:text-[10px]
                                font-medium
                                rounded-full
                                bg-[#141A17]
                                text-[#6E7E76]
                                border border-[#1E2622]
                                whitespace-nowrap
                              "
                            >
                              {groupCards.length >= 3
                                ? 'Invalid group'
                                : 'Ungrouped'}
                            </span>
                          )}
                        </div>

                        {/* =================================================
                            CARDS
                            ================================================= */}

                        <div
                          className="
                            flex
                            items-center
                            -space-x-3
                            sm:-space-x-4
                            py-2
                            px-1
                            min-h-[100px]
                            overflow-x-auto
                            overflow-y-visible
                            scrollbar-thin
                            touch-pan-x
                            overscroll-x-contain
                          "
                        >
                          {groupCards.map((card) => {
                            const isSelected =
                              selectedCardIds.has(card.id);

                            return (
                              <div
                                key={card.id}
                                onClick={() =>
                                  handleCardClick(card.id)
                                }
                                className={`
                                  flex-shrink-0
                                  cursor-pointer
                                  transition-transform
                                  duration-150
                                  select-none
                                  ${
                                    isSelected
                                      ? '-translate-y-3 scale-105 z-30'
                                      : 'hover:-translate-y-1'
                                  }
                                `}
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

                        {/* =================================================
                            MOVE SELECTED CARDS HERE
                            ================================================= */}

                        {selectedCount > 0 &&
                          !entireGroupSelected && (
                            <button
                              onClick={() =>
                                handleMoveSelectedToGroup(
                                  groupIndex
                                )
                              }
                              disabled={isSubmitting}
                              className="
                                w-full
                                min-h-[34px]
                                py-1.5
                                text-[10px]
                                sm:text-[11px]
                                bg-[#141E19]
                                hover:bg-[#1C2923]
                                active:scale-[0.98]
                                text-[#DCE2DF]
                                rounded-lg
                                border border-[#23332B]
                                transition
                                flex
                                items-center
                                justify-center
                                gap-1
                                cursor-pointer
                                font-medium
                              "
                            >
                              <ArrowRightLeft className="w-3 h-3 text-[#D4AF37]" />

                              <span>
                                Move {selectedCount} here
                              </span>
                            </button>
                          )}
                      </div>
                    );
                  })}
                </div>

                {/* =================================================
                    VALIDATION / SCORE
                    ================================================= */}

                <div
                  className="
                    p-3
                    sm:p-3.5
                    bg-[#0B120E]
                    border border-[#1E2B23]
                    rounded-2xl
                    flex
                    flex-col
                    sm:flex-row
                    sm:items-center
                    sm:justify-between
                    gap-3
                    text-xs
                  "
                >
                  <div className="flex flex-col sm:flex-row gap-2 sm:gap-4">
                    <span
                      className={`
                        flex
                        items-center
                        gap-1
                        font-semibold
                        ${
                          hasPureRummy
                            ? 'text-[#52B788]'
                            : 'text-[#EF4444]'
                        }
                      `}
                    >
                      {hasPureRummy ? (
                        <CheckCircle2 className="w-4 h-4" />
                      ) : (
                        <X className="w-4 h-4" />
                      )}

                      <span>
                        Pure Sequence (RUMMY)
                      </span>
                    </span>

                    <span
                      className={`
                        flex
                        items-center
                        gap-1
                        font-semibold
                        ${
                          hasSeconds
                            ? 'text-[#6BA4D9]'
                            : 'text-[#EF4444]'
                        }
                      `}
                    >
                      {hasSeconds ? (
                        <CheckCircle2 className="w-4 h-4" />
                      ) : (
                        <X className="w-4 h-4" />
                      )}

                      <span>
                        Second Sequence (SECONDS)
                      </span>
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-[#8FA399]">
                      Estimated Score:
                    </span>

                    <strong
                      className={`
                        font-mono
                        text-sm
                        px-2
                        py-0.5
                        rounded-lg
                        border
                        ${
                          isValidGrouping
                            ? estimatedPoints === 0
                              ? 'bg-[#143325] text-[#52B788] border-[#2D6A4F]'
                              : 'bg-[#2E2405] text-[#D4AF37] border-[#8F7625]'
                            : 'bg-[#261011] text-[#F87171] border-[#661E20]'
                        }
                      `}
                    >
                      {estimatedPoints} pts
                    </strong>
                  </div>
                </div>

                {/* =================================================
                    ACTION FOOTER
                    ================================================= */}

                <div
                  className="
                    sticky
                    bottom-0
                    z-40
                    -mx-3
                    sm:-mx-5
                    px-3
                    sm:px-5
                    pt-3
                    pb-2
                    bg-[#0D1411]/95
                    backdrop-blur-md
                    border-t border-[#1E2B23]
                  "
                >
                  <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5">
                    <button
                      disabled={isSubmitting}
                      onClick={() => {
                        setSelectedCardIds(new Set());
                        setIsGroupingHand(false);
                      }}
                      className="
                        w-full
                        sm:w-auto
                        min-h-[42px]
                        px-4
                        py-2.5
                        text-xs
                        text-[#8FA399]
                        hover:text-[#FAFBFB]
                        bg-[#141F1A]
                        rounded-xl
                        border border-[#23332B]
                        transition
                        cursor-pointer
                      "
                    >
                      Back to Choice
                    </button>

                    <button
                      id="btn-submit-final-grouping"
                      disabled={isSubmitting}
                      onClick={handleSubmitGrouping}
                      className="
                        w-full
                        sm:w-auto
                        min-h-[44px]
                        px-5
                        sm:px-6
                        py-2.5
                        bg-[#D4AF37]
                        hover:bg-[#E5C158]
                        active:scale-[0.98]
                        text-[#0A0F0D]
                        font-display
                        font-black
                        text-xs
                        sm:text-sm
                        rounded-xl
                        transition
                        shadow-lg
                        shadow-[#D4AF37]/20
                        border border-[#FAFBFB]/20
                        cursor-pointer
                        flex
                        items-center
                        justify-center
                        gap-2
                      "
                    >
                      <span>
                        CONFIRM FINAL GROUPING
                      </span>

                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            )
          ) : (
            /* =====================================================
               WAITING STATE
               ===================================================== */

            <div className="p-4 sm:p-6 space-y-6 text-center">
              <div className="max-w-md mx-auto space-y-2">
                <div
                  className="
                    inline-flex
                    items-center
                    gap-2
                    px-3
                    py-1
                    bg-[#15221B]
                    border border-[#2A3F34]
                    rounded-full
                    text-xs
                    text-[#74C69D]
                  "
                >
                  <Clock className="w-3.5 h-3.5 animate-spin" />

                  <span>
                    Processing Remaining Players Simultaneously...
                  </span>
                </div>

                <h3 className="text-lg font-bold text-[#FAFBFB]">
                  Authoritative Review in Progress
                </h3>

                <p className="text-xs text-[#8FA399] leading-relaxed">
                  All remaining active players can review and submit
                  their cards at the same time. Dropped players are
                  already recorded. Scores will be finalized
                  automatically once every remaining active player
                  has submitted.
                </p>
              </div>

              {/* =================================================
                  STATUS BREAKDOWN
                  ================================================= */}

              <div
                className="
                  max-w-lg
                  mx-auto
                  bg-[#070B09]
                  border border-[#1C2822]
                  rounded-2xl
                  overflow-hidden
                  divide-y
                  divide-[#18231D]
                  text-left
                "
              >
                {/* Declarer */}
                <div
                  className="
                    p-3
                    flex
                    items-center
                    justify-between
                    text-xs
                    bg-[#143325]/20
                    gap-2
                  "
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <CheckCircle2 className="w-4 h-4 text-[#52B788] flex-shrink-0" />

                    <span className="font-bold text-[#FAFBFB] truncate">
                      {finalReviewState.declarerName}
                    </span>

                    <span
                      className="
                        hidden
                        sm:inline
                        text-[10px]
                        bg-[#143325]
                        text-[#52B788]
                        px-1.5
                        py-0.5
                        rounded
                        font-bold
                        uppercase
                        whitespace-nowrap
                      "
                    >
                      Declarer • Winner
                    </span>
                  </div>

                  <span className="font-mono font-bold text-[#52B788] whitespace-nowrap">
                    0 pts
                  </span>
                </div>

                {/* Remaining players */}
                {finalReviewState.pendingPlayerIds.map(
                  (playerId) => {
                    const decision =
                      finalReviewState.playerDecisions[
                        playerId
                      ];

                    const player =
                      players.find(
                        (p) => p.id === playerId
                      );

                    const isDropped =
                      player?.hasDroppedThisRound === true;

                    const isCurrent =
                      !isDropped &&
                      finalReviewState.reviewingPlayerIds?.includes(
                        playerId
                      ) === true &&
                      !finalReviewState.completedPlayerIds.includes(
                        playerId
                      );

                    const isSubmitted =
                      decision?.status === 'SUBMITTED';

                    const isDeclined =
                      decision?.status === 'DECLINED';

                    return (
                      <div
                        key={playerId}
                        className={`
                          p-3
                          flex
                          items-center
                          justify-between
                          text-xs
                          gap-2
                          ${
                            isCurrent
                              ? 'bg-[#2E2405]/20 font-bold'
                              : isSubmitted
                              ? 'bg-[#143325]/15'
                              : isDropped
                              ? 'bg-[#261515]/20'
                              : ''
                          }
                        `}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {/* Status icon */}
                          {isDropped ? (
                            <X className="w-4 h-4 text-[#E07A7A] flex-shrink-0" />
                          ) : isSubmitted ? (
                            <CheckCircle2 className="w-4 h-4 text-[#52B788] flex-shrink-0" />
                          ) : isDeclined ? (
                            <X className="w-4 h-4 text-[#EF4444] flex-shrink-0" />
                          ) : isCurrent ? (
                            <Clock className="w-4 h-4 text-[#D4AF37] animate-pulse flex-shrink-0" />
                          ) : (
                            <div className="w-4 h-4 rounded-full border border-[#23332B] flex-shrink-0" />
                          )}

                          {/* Name */}
                          <span className="text-[#FAFBFB] truncate">
                            {decision?.playerName ||
                              player?.name ||
                              playerId}
                          </span>

                          {playerId === myPlayerId && (
                            <span className="text-[10px] text-[#7A8A82] whitespace-nowrap">
                              (You)
                            </span>
                          )}

                          {/* Dropped */}
                          {isDropped && (
                            <span
                              className="
                                text-[9px]
                                sm:text-[10px]
                                bg-[#3B1516]
                                text-[#E07A7A]
                                px-1.5
                                py-0.5
                                rounded
                                font-bold
                                uppercase
                                whitespace-nowrap
                              "
                            >
                              Dropped
                            </span>
                          )}

                          {/* Reviewing */}
                          {isCurrent && (
                            <span
                              className="
                                hidden
                                sm:inline
                                text-[10px]
                                bg-[#2E2405]
                                text-[#D4AF37]
                                px-1.5
                                py-0.5
                                rounded
                                font-bold
                                uppercase
                              "
                            >
                              Reviewing
                            </span>
                          )}

                          {/* Submitted */}
                          {isSubmitted && !isDropped && (
                            <span
                              className="
                                hidden
                                sm:inline
                                text-[10px]
                                bg-[#143325]
                                text-[#52B788]
                                px-1.5
                                py-0.5
                                rounded
                                font-bold
                                uppercase
                              "
                            >
                              Submitted
                            </span>
                          )}

                          {/* Declined */}
                          {isDeclined && !isDropped && (
                            <span
                              className="
                                hidden
                                sm:inline
                                text-[10px]
                                bg-[#3B1516]
                                text-[#F87171]
                                px-1.5
                                py-0.5
                                rounded
                                font-bold
                                uppercase
                              "
                            >
                              Declined
                            </span>
                          )}
                        </div>

                        {/* Points */}
                        <div className="font-mono text-xs whitespace-nowrap">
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
                  }
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
