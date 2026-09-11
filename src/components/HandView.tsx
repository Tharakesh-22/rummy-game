import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Card } from '../game/types';
import { updatePlayerGroupsViaSocket } from '../socket';
import { CardView } from './CardView';
import { classifyCombination } from '../game/combinationValidator';
import { RANK_VALUE_MAP } from '../game/rules';
import { findNaturalRummy } from '../game/rummyDetector';
import { SelectRummyModal } from './SelectRummyModal';
import { ReshuffleModal } from './ReshuffleModal';
import {
  ArrowRightLeft,
  Sparkles,
  Plus,
  CheckCircle2,
  RotateCcw,
  MinusCircle,
  Eye,
  Unlock,
  AlertCircle,
} from 'lucide-react';

interface HandViewProps {
  cards: Card[];
  wildJokerCard: Card | null;
  roomCode: string;
  playerId: string;
  isMyTurn: boolean;
  turnPhase: 'DRAW' | 'DISCARD';
  roundNumber?: number;
  hiddenJokerMode?: boolean;
  isWildJokerHidden?: boolean;
  hasRevealedRummy?: boolean;
  isOpeningPlayer?: boolean;
  isSpectator?: boolean;
  onDiscard: (cardId: string) => void;
  onDrop: () => void;
  onDeclare: (initialClosingCardId?: string | null) => void;
  onRevealHiddenJoker?: (cardIds: string[]) => void;
  totalPoints: number;
  maxPointLimit: number;
  turnsTakenThisRound: number;
  reshuffleAvailableForPlayer?: boolean;
  onReshuffle?: (cardIds: string[]) => void;
}

export const HandView: React.FC<HandViewProps> = ({
  cards,
  wildJokerCard,
  roomCode,
  playerId,
  isMyTurn,
  turnPhase,
  roundNumber = 1,
  hiddenJokerMode = false,
  isWildJokerHidden = false,
  hasRevealedRummy = false,
  isOpeningPlayer = false,
  isSpectator = false,
  onDiscard,
  onDeclare,
  onRevealHiddenJoker,
  onDrop,
  totalPoints,
  maxPointLimit,
  turnsTakenThisRound,
  reshuffleAvailableForPlayer = false,
  onReshuffle,
}) => {
  /*
   * Selected card IDs.
   *
   * A Set is intentionally used so that:
   * - one card can be selected
   * - multiple cards can be selected
   * - cards can be grouped together
   * - cards can be moved between groups
   */
  const [selectedCardIds, setSelectedCardIds] = useState<Set<string>>(
    new Set()
  );

  /*
   * Current client-side grouping.
   *
   * The authoritative server still validates the submitted grouping.
   */
  const [cardGroups, setCardGroups] = useState<string[][]>([]);

  /*
   * Keep the player's grouping synchronized with the server.
   *
   * Spectators must never send grouping changes.
   */
  useEffect(() => {
    if (
      !isSpectator &&
      cardGroups.length > 0 &&
      cards.length > 0
    ) {
      updatePlayerGroupsViaSocket(
        roomCode,
        playerId,
        cardGroups
      );
    }
  }, [
    cardGroups,
    roomCode,
    playerId,
    cards.length,
    isSpectator,
  ]);

  /*
   * Informational hint message.
   */
  const [hintMessage, setHintMessage] = useState<string | null>(null);

  /*
   * Modal for selecting exactly 3 cards for natural Rummy reveal.
   */
  const [showSelectRummyModal, setShowSelectRummyModal] =
    useState(false);

  /*
   * Drop confirmation modal.
   */
  const [showDropConfirmModal, setShowDropConfirmModal] =
    useState(false);

  /*
   * Reshuffle modal.
   */
  const [showReshuffleModal, setShowReshuffleModal] =
    useState(false);

  /*
   * Track the previous round so the grouping is reset when
   * the server starts a new round.
   */
  const lastRoundRef = useRef<number>(roundNumber);

  /*
   * Authoritative natural Rummy detection.
   */
  const naturalRummy = useMemo(() => {
    return findNaturalRummy(
      cards,
      wildJokerCard
    );
  }, [cards, wildJokerCard]);

  /*
   * Fast card lookup.
   */
  const cardMap = new Map<string, Card>();

  for (const card of cards) {
    cardMap.set(card.id, card);
  }

  /*
   * Reset groups when the round changes.
   */
  useEffect(() => {
    if (lastRoundRef.current !== roundNumber) {
      lastRoundRef.current = roundNumber;

      setSelectedCardIds(new Set());

      if (cards.length > 0) {
        setCardGroups([
          cards.map((card) => card.id),
        ]);
      } else {
        setCardGroups([]);
      }
    }
  }, [roundNumber, cards]);

  /*
   * Re-sync grouping when the actual hand changes.
   *
   * This happens after:
   * - drawing
   * - discarding
   * - starting a new round
   * - server-authoritative hand updates
   */
  useEffect(() => {
    if (cards.length === 0) {
      setCardGroups([]);
      setSelectedCardIds(new Set());
      return;
    }

    const currentCardIds = new Set(
      cards.map((card) => card.id)
    );

    /*
     * Remove selections for cards that no longer exist.
     */
    setSelectedCardIds((previous) => {
      const next = new Set<string>();

      for (const id of previous) {
        if (currentCardIds.has(id)) {
          next.add(id);
        }
      }

      return next;
    });

    /*
     * Remove cards that no longer exist from groups.
     */
    const updatedGroups = cardGroups
      .map((group) =>
        group.filter((id) =>
          currentCardIds.has(id)
        )
      )
      .filter((group) => group.length > 0);

    /*
     * Determine which cards are already assigned.
     */
    const assignedIds = new Set(
      updatedGroups.flat()
    );

    /*
     * Any new cards are temporarily appended to the
     * last available group.
     */
    const unassignedIds = cards
      .filter(
        (card) => !assignedIds.has(card.id)
      )
      .map((card) => card.id);

    if (updatedGroups.length === 0) {
      setCardGroups([unassignedIds]);
    } else if (unassignedIds.length > 0) {
      updatedGroups[
        updatedGroups.length - 1
      ].push(...unassignedIds);

      setCardGroups(updatedGroups);
    } else {
      setCardGroups(updatedGroups);
    }
  }, [
    cards.map((card) => card.id).join(','),
  ]);

  /*
   * Multi-card selection.
   *
   * This is intentionally NOT limited to one card.
   *
   * On mobile:
   * tap card 1
   * tap card 2
   * tap card 3
   * ...
   *
   * All selected cards remain selected until the user
   * groups/moves/ungroups/clears them.
   */
  const handleCardClick = (
    cardId: string
  ) => {
    if (isSpectator) {
      return;
    }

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

  /*
   * Show / view Wild Joker.
   */
  const handleShowWildJokerClick = () => {
    if (!isMyTurn) {
      setHintMessage(
        'You can only view/reveal the Wild Joker during your turn before drawing.'
      );

      setTimeout(
        () => setHintMessage(null),
        5000
      );

      return;
    }

    if (turnPhase === 'DISCARD') {
      setHintMessage(
        'You have already drawn a card this turn. You can only view/reveal the Wild Joker before drawing. Please wait for your next turn.'
      );

      setTimeout(
        () => setHintMessage(null),
        5000
      );

      return;
    }

    if (hasRevealedRummy) {
      if (onRevealHiddenJoker) {
        onRevealHiddenJoker([]);
      }

      return;
    }

    setShowSelectRummyModal(true);
  };

  /*
   * Close Rummy selection modal after Rummy is established.
   */
  useEffect(() => {
    if (hasRevealedRummy) {
      setShowSelectRummyModal(false);
    }
  }, [hasRevealedRummy]);

  /*
   * Confirm selected Rummy cards.
   */
  const handleConfirmSelectRummy = (
    cardIds: string[]
  ) => {
    if (onRevealHiddenJoker) {
      onRevealHiddenJoker(cardIds);
    }

    setShowSelectRummyModal(false);
  };

  /*
   * Clear all selected cards.
   */
  const handleClearSelection = () => {
    setSelectedCardIds(new Set());
  };

  /*
   * Sort by Suit.
   */
  const handleSortBySuit = () => {
    if (isSpectator) {
      return;
    }

    const suitOrder: Record<string, number> = {
      S: 0,
      H: 1,
      C: 2,
      D: 3,
      JOKER: 4,
    };

    const sorted = [...cards].sort(
      (a, b) => {
        const suitDiff =
          suitOrder[a.suit] -
          suitOrder[b.suit];

        if (suitDiff !== 0) {
          return suitDiff;
        }

        return (
          RANK_VALUE_MAP[a.rank] -
          RANK_VALUE_MAP[b.rank]
        );
      }
    );

    const suitGroups: Record<
      string,
      string[]
    > = {
      S: [],
      H: [],
      C: [],
      D: [],
      JOKER: [],
    };

    for (const card of sorted) {
      if (!suitGroups[card.suit]) {
        suitGroups[card.suit] = [];
      }

      suitGroups[card.suit].push(
        card.id
      );
    }

    const newGroups = Object.values(
      suitGroups
    ).filter(
      (group) => group.length > 0
    );

    setCardGroups(newGroups);
    setSelectedCardIds(new Set());
  };

  /*
   * Sort by Rank.
   */
  const handleSortByRank = () => {
    if (isSpectator) {
      return;
    }

    const sorted = [...cards].sort(
      (a, b) => {
        const rankDiff =
          RANK_VALUE_MAP[a.rank] -
          RANK_VALUE_MAP[b.rank];

        if (rankDiff !== 0) {
          return rankDiff;
        }

        return a.suit.localeCompare(
          b.suit
        );
      }
    );

    setCardGroups([
      sorted.map((card) => card.id),
    ]);

    setSelectedCardIds(new Set());
  };

  /*
   * Create a new group using ALL selected cards.
   */
  const handleCreateGroupFromSelected = () => {
    if (
      isSpectator ||
      selectedCardIds.size === 0
    ) {
      return;
    }

    const selectedArray =
      Array.from(selectedCardIds);

    /*
     * Remove selected cards from
     * their existing groups.
     */
    const remainingGroups = cardGroups
      .map((group) =>
        group.filter(
          (id) =>
            !selectedCardIds.has(id)
        )
      )
      .filter(
        (group) => group.length > 0
      );

    /*
     * Add the selected cards as a new group.
     */
    setCardGroups([
      ...remainingGroups,
      selectedArray,
    ]);

    setSelectedCardIds(new Set());
  };

  /*
   * Ungroup selected cards.
   */
  const handleUngroupSelected = () => {
    if (
      isSpectator ||
      selectedCardIds.size === 0
    ) {
      return;
    }

    const remainingGroups = cardGroups
      .map((group) =>
        group.filter(
          (id) =>
            !selectedCardIds.has(id)
        )
      )
      .filter(
        (group) => group.length > 0
      );

    const ungrouped =
      Array.from(selectedCardIds);

    if (remainingGroups.length === 0) {
      setCardGroups([
        ungrouped,
      ]);
    } else {
      remainingGroups[
        remainingGroups.length - 1
      ].push(...ungrouped);

      setCardGroups(
        remainingGroups
      );
    }

    setSelectedCardIds(new Set());
  };

  /*
   * Move all selected cards into
   * a target group.
   */
  const handleMoveSelectedToGroup = (
    targetGroupIndex: number
  ) => {
    if (
      isSpectator ||
      selectedCardIds.size === 0
    ) {
      return;
    }

    const selectedArray =
      Array.from(selectedCardIds);

    const newGroups = cardGroups
      .map((group, index) => {
        /*
         * Target group:
         * append selected cards.
         */
        if (
          index === targetGroupIndex
        ) {
          const combined = [
            ...group,
          ];

          for (
            const id of selectedArray
          ) {
            if (
              !combined.includes(id)
            ) {
              combined.push(id);
            }
          }

          return combined;
        }

        /*
         * Every other group:
         * remove selected cards.
         */
        return group.filter(
          (id) =>
            !selectedCardIds.has(id)
        );
      })
      .filter(
        (group) => group.length > 0
      );

    setCardGroups(newGroups);
    setSelectedCardIds(new Set());
  };

  /*
   * Discard exactly one selected card.
   */
  const handleDiscardClick = () => {
    if (selectedCardIds.size !== 1) {
      return;
    }

    const cardIdToDiscard =
      Array.from(selectedCardIds)[0];

    onDiscard(cardIdToDiscard);

    setSelectedCardIds(new Set());
  };

  /*
   * Declare.
   *
   * Declaration uses one selected card as the
   * initial closing card when exactly one is selected.
   */
  const handleDeclareClick = () => {
    const singleSelected =
      selectedCardIds.size === 1
        ? Array.from(
            selectedCardIds
          )[0]
        : null;

    onDeclare(
      singleSelected
    );
  };

  /*
   * Drop Round.
   */
  const handleDropClick = () => {
    if (!isMyTurn) {
      return;
    }

    if (turnPhase !== 'DRAW') {
      return;
    }

    if (
      totalPoints >= maxPointLimit
    ) {
      return;
    }

    setShowDropConfirmModal(
      true
    );
  };

  /*
   * Confirm Drop.
   */
  const handleConfirmDrop = () => {
    setShowDropConfirmModal(
      false
    );

    onDrop();
  };

  /*
   * Cancel Drop.
   */
  const handleCancelDrop = () => {
    setShowDropConfirmModal(
      false
    );
  };

  const selectedCount =
    selectedCardIds.size;

  return (
    <div
      className="
        w-full
        shrink-0
        min-h-0
        max-h-[60vh]
        sm:max-h-none
        overflow-y-auto
        overflow-x-hidden
        overscroll-y-contain
        touch-pan-y
        bg-[#0B100E]/98
        backdrop-blur
        border-t
        border-[#1C2822]
        p-2
        sm:p-3
        text-[#EAECEB]
        pb-[max(1rem,env(safe-area-inset-bottom))]
      "
    >
      {/* =========================================================
          MOBILE-FRIENDLY ACTION BAR
          ========================================================= */}

      <div
        className="
          flex
          flex-col
          sm:flex-row
          sm:items-center
          sm:justify-between
          gap-2
          mb-2
          pb-2
          border-b
          border-[#1A2620]
        "
      >
        {/* LEFT ACTIONS */}

        <div
          className="
            flex
            items-center
            flex-wrap
            gap-1.5
            sm:gap-2
            min-w-0
          "
        >
          <span
            className="
              text-[11px]
              sm:text-xs
              font-semibold
              uppercase
              tracking-wider
              text-[#8FA399]
            "
          >
            Hand ({cards.length})
          </span>

          {/* SORT SUIT */}

          <button
            id="btn-sort-suit"
            disabled={isSpectator}
            onClick={handleSortBySuit}
            className={`
              min-h-[36px]
              sm:min-h-[32px]
              px-2.5
              py-1
              text-xs
              bg-[#141F1A]
              hover:bg-[#1E2B25]
              active:scale-95
              text-[#DCE2DF]
              border
              border-[#23332B]
              rounded-lg
              transition
              font-medium
              flex
              items-center
              gap-1
              ${
                isSpectator
                  ? 'opacity-50 cursor-not-allowed'
                  : 'cursor-pointer'
              }
            `}
            title={
              isSpectator
                ? 'Sorting disabled in spectator mode'
                : 'Sort cards by suit'
            }
          >
            <Sparkles className="w-3.5 h-3.5 text-[#D4AF37]" />

            <span className="text-xs">
              Sort Suit
            </span>
          </button>

          {/* SORT RANK */}

          <button
            id="btn-sort-rank"
            disabled={isSpectator}
            onClick={handleSortByRank}
            className={`
              min-h-[36px]
              sm:min-h-[32px]
              px-2.5
              py-1
              text-xs
              bg-[#141F1A]
              hover:bg-[#1E2B25]
              active:scale-95
              text-[#DCE2DF]
              border
              border-[#23332B]
              rounded-lg
              transition
              font-medium
              ${
                isSpectator
                  ? 'opacity-50 cursor-not-allowed'
                  : 'cursor-pointer'
              }
            `}
            title={
              isSpectator
                ? 'Sorting disabled in spectator mode'
                : 'Sort cards by rank'
            }
          >
            Sort Rank
          </button>

          {/* =====================================================
              GROUP SELECTED
              ===================================================== */}

          {!isSpectator &&
            selectedCount >= 2 && (
              <button
                id="btn-group-selected"
                onClick={
                  handleCreateGroupFromSelected
                }
                className="
                  min-h-[36px]
                  sm:min-h-[32px]
                  px-3
                  py-1
                  text-xs
                  bg-[#1A3324]
                  hover:bg-[#234431]
                  active:scale-95
                  text-[#52B788]
                  border
                  border-[#2D6A4F]
                  rounded-lg
                  transition
                  font-bold
                  flex
                  items-center
                  gap-1.5
                  shadow-md
                  shadow-black/40
                  cursor-pointer
                  animate-pulse
                "
                title="Group selected cards together"
              >
                <Plus className="w-3.5 h-3.5" />

                <span>
                  GROUP ({selectedCount})
                </span>
              </button>
            )}

          {/* =====================================================
              NEW GROUP FOR ONE CARD
              ===================================================== */}

          {!isSpectator &&
            selectedCount === 1 && (
              <button
                id="btn-new-group-single"
                onClick={
                  handleCreateGroupFromSelected
                }
                className="
                  min-h-[36px]
                  sm:min-h-[32px]
                  px-2.5
                  py-1
                  text-xs
                  bg-[#172238]
                  hover:bg-[#202E4A]
                  active:scale-95
                  text-[#8EA7E9]
                  border
                  border-[#2A3B5E]
                  rounded-lg
                  transition
                  font-medium
                  flex
                  items-center
                  gap-1
                  cursor-pointer
                "
                title="Form a new group with selected card"
              >
                <Plus className="w-3.5 h-3.5" />

                <span>
                  New Group
                </span>
              </button>
            )}

          {/* =====================================================
              UNGROUP
              ===================================================== */}

          {!isSpectator &&
            selectedCount > 0 && (
              <button
                id="btn-ungroup-selected"
                onClick={
                  handleUngroupSelected
                }
                className="
                  min-h-[36px]
                  sm:min-h-[32px]
                  px-2
                  py-1
                  text-xs
                  bg-[#241717]
                  hover:bg-[#332020]
                  active:scale-95
                  text-[#E07A7A]
                  border
                  border-[#4D2B2B]
                  rounded-lg
                  transition
                  font-medium
                  flex
                  items-center
                  gap-1
                  cursor-pointer
                "
                title="Dissolve selected cards to ungrouped pool"
              >
                <MinusCircle className="w-3.5 h-3.5" />

                <span className="hidden sm:inline">
                  Ungroup
                </span>

                <span className="sm:hidden">
                  Ungroup
                </span>
              </button>
            )}

          {/* =====================================================
              CLEAR
              ===================================================== */}

          {!isSpectator &&
            selectedCount > 0 && (
              <button
                onClick={
                  handleClearSelection
                }
                className="
                  min-h-[36px]
                  sm:min-h-[32px]
                  px-2
                  py-1
                  text-xs
                  text-[#7A8A82]
                  hover:text-[#EAECEB]
                  transition
                  cursor-pointer
                "
                title="Clear selection"
              >
                Clear ({selectedCount})
              </button>
            )}

          {/* =====================================================
              HIDDEN JOKER
              ===================================================== */}

          {hiddenJokerMode &&
            isWildJokerHidden && (
              <button
                id="btn-show-wild-joker"
                onClick={
                  handleShowWildJokerClick
                }
                className={`
                  min-h-[36px]
                  sm:min-h-[32px]
                  px-3
                  py-1
                  text-xs
                  font-bold
                  rounded-xl
                  transition
                  flex
                  items-center
                  gap-1.5
                  cursor-pointer
                  shadow-md
                  select-none
                  ${
                    isMyTurn &&
                    turnPhase ===
                      'DISCARD'
                      ? 'bg-[#181D1A] text-[#63756C] border border-[#232F28] cursor-not-allowed opacity-75'
                      : naturalRummy ||
                        hasRevealedRummy
                      ? 'bg-gradient-to-r from-[#D4AF37] to-[#B89628] hover:from-[#E5C158] hover:to-[#D4AF37] text-[#0A0F0D] ring-2 ring-[#D4AF37] shadow-lg shadow-[#D4AF37]/30 animate-pulse font-black'
                      : 'bg-[#141C18] hover:bg-[#1A2620] text-[#9CB5A8] border border-[#253A2F]'
                  }
                `}
                title={
                  isMyTurn &&
                  turnPhase === 'DISCARD'
                    ? 'Already drawn this turn. Reveal is only allowed before drawing (wait for next turn).'
                    : hasRevealedRummy
                    ? 'Your Rummy is established! Tap to view the secret Wild Joker.'
                    : naturalRummy
                    ? 'Valid natural Rummy detected! Tap to select 3 cards and view the Wild Joker.'
                    : 'Requires a natural pure sequence (3+ cards of same suit, no Joker)'
                }
              >
                {(
                  naturalRummy ||
                  hasRevealedRummy
                ) &&
                !(
                  isMyTurn &&
                  turnPhase ===
                    'DISCARD'
                ) ? (
                  <Sparkles className="w-3.5 h-3.5 text-[#0A0F0D]" />
                ) : (
                  <Eye className="w-3.5 h-3.5 text-[#D4AF37]" />
                )}

                <span>
                  {hasRevealedRummy
                    ? 'VIEW WILD JOKER'
                    : 'SHOW WILD JOKER'}
                </span>

                {(
                  naturalRummy ||
                  hasRevealedRummy
                ) &&
                  !(
                    isMyTurn &&
                    turnPhase ===
                      'DISCARD'
                  ) && (
                    <span
                      className="
                        text-[9px]
                        px-1.5
                        py-0.5
                        bg-[#0A0F0D]
                        text-[#D4AF37]
                        font-black
                        rounded-full
                        uppercase
                      "
                    >
                      {hasRevealedRummy
                        ? 'Eligible'
                        : 'Rummy Ready'}
                    </span>
                  )}

                {isMyTurn &&
                  turnPhase ===
                    'DISCARD' && (
                    <span
                      className="
                        text-[9px]
                        px-1.5
                        py-0.5
                        bg-[#2A1818]
                        text-[#E07A7A]
                        font-bold
                        rounded-full
                        uppercase
                      "
                    >
                      Wait Turn
                    </span>
                  )}
              </button>
            )}

          {/* =====================================================
              RUMMY REVEALED STATUS
              ===================================================== */}

          {hiddenJokerMode &&
            hasRevealedRummy && (
              <div
                className="
                  hidden
                  sm:inline-flex
                  items-center
                  gap-1
                  px-2.5
                  py-1
                  bg-[#12241A]
                  border
                  border-[#234A35]
                  text-[#52B788]
                  text-[11px]
                  font-bold
                  rounded-lg
                "
              >
                <Unlock className="w-3 h-3 text-[#52B788]" />

                <span>
                  Rummy Revealed • Open Pile Unlocked
                </span>
              </div>
            )}
        </div>

        {/* =========================================================
            RIGHT ACTIONS
            ========================================================= */}

        <div
          className="
            flex
            items-center
            flex-wrap
            gap-2
            w-full
            sm:w-auto
          "
        >
          {/* RESHUFFLE */}

          {reshuffleAvailableForPlayer &&
            onReshuffle && (
              <button
                id="btn-reshuffle-round"
                type="button"
                onClick={() =>
                  setShowReshuffleModal(
                    true
                  )
                }
                className="
                  min-h-[44px]
                  sm:min-h-[36px]
                  px-4
                  py-1.5
                  bg-[#171F19]
                  hover:bg-[#203027]
                  text-[#D4AF37]
                  border
                  border-[#D4AF37]/60
                  rounded-xl
                  text-xs
                  sm:text-sm
                  font-black
                  shadow-md
                  transition
                  cursor-pointer
                  flex
                  items-center
                  gap-1.5
                "
                title="You have 3 doubles and a qualifying Joker. Reshuffle the round before anyone acts."
              >
                <RotateCcw className="w-4 h-4" />

                RESHUFFLE
              </button>
            )}

          {/* =====================================================
              SPECTATOR MODE
              ===================================================== */}

          {isSpectator ? (
            <div
              className="
                min-h-[44px]
                sm:min-h-[36px]
                px-3.5
                py-1.5
                bg-[#261618]
                border
                border-[#7F1D1D]
                text-[#F87171]
                text-xs
                font-black
                rounded-xl
                flex
                items-center
                gap-2
                shadow-md
                uppercase
                tracking-wider
              "
            >
              <Eye className="w-4 h-4 text-[#F87171]" />

              <span>
                SPECTATING ROUND
              </span>
            </div>
          ) : (
            <>
              {/* =================================================
                  DISCARD / DECLARE
                  ================================================= */}

              {isMyTurn &&
                turnPhase ===
                  'DISCARD' && (
                  <>
                    {/* DISCARD */}

                    <button
                      id="btn-discard"
                      disabled={
                        selectedCount !==
                        1
                      }
                      onClick={
                        handleDiscardClick
                      }
                      className={`
                        min-h-[44px]
                        sm:min-h-[36px]
                        flex-1
                        sm:flex-none
                        px-3
                        sm:px-4
                        py-1.5
                        text-xs
                        sm:text-sm
                        font-bold
                        rounded-xl
                        transition
                        shadow-md
                        flex
                        items-center
                        justify-center
                        gap-1.5
                        cursor-pointer
                        select-none
                        ${
                          selectedCount ===
                          1
                            ? 'bg-[#8C2526] hover:bg-[#A32E30] text-white shadow-lg shadow-[#8C2526]/40 border border-[#B91C1C] ring-2 ring-[#B91C1C]/40 animate-pulse'
                            : 'bg-[#131916] text-[#55635C] border border-[#1A231F] cursor-not-allowed opacity-60'
                        }
                      `}
                      title={
                        selectedCount ===
                        1
                          ? 'Discard the selected card to end turn'
                          : 'Select exactly 1 card to discard'
                      }
                    >
                      <span>
                        Discard Card
                      </span>
                    </button>

                    {/* DECLARE */}

                    <button
                      id="btn-declare"
                      disabled={
                        cards.length !==
                        14
                      }
                      onClick={
                        handleDeclareClick
                      }
                      className={`
                        min-h-[44px]
                        sm:min-h-[36px]
                        flex-1
                        sm:flex-none
                        px-3
                        sm:px-4
                        py-1.5
                        text-xs
                        sm:text-sm
                        font-extrabold
                        rounded-xl
                        transition
                        shadow-md
                        flex
                        items-center
                        justify-center
                        gap-1.5
                        cursor-pointer
                        select-none
                        ${
                          cards.length ===
                          14
                            ? 'bg-gradient-to-r from-[#D4AF37] to-[#C99C25] hover:from-[#E5C158] hover:to-[#D4AF37] text-[#0A0F0D] shadow-lg shadow-[#D4AF37]/30 ring-2 ring-[#D4AF37]/60 font-black font-display tracking-wider'
                            : 'bg-[#131916] text-[#55635C] border border-[#1A231F] cursor-not-allowed opacity-60'
                        }
                      `}
                      title={
                        cards.length ===
                        14
                          ? 'Begin multi-step declaration'
                          : 'Must draw a card (14 cards in hand) before declaring'
                      }
                    >
                      <CheckCircle2 className="w-4 h-4 text-[#0A0F0D]" />

                      <span>
                        DECLARE
                      </span>
                    </button>
                  </>
                )}

              {/* =================================================
                  DRAW PHASE
                  ================================================= */}

              {isMyTurn &&
                turnPhase ===
                  'DRAW' && (
                  <>
                    {totalPoints <
                      maxPointLimit && (
                      <button
                        id="btn-drop"
                        type="button"
                        onClick={
                          handleDropClick
                        }
                        className="
                          min-h-[44px]
                          sm:min-h-[36px]
                          flex-1
                          sm:flex-none
                          px-4
                          py-1.5
                          bg-[#261011]
                          hover:bg-[#351416]
                          text-[#F87171]
                          border
                          border-[#7F1D1D]
                          rounded-xl
                          text-xs
                          sm:text-sm
                          font-black
                          shadow-md
                          transition
                          cursor-pointer
                        "
                        title={`Drop this round for ${
                          turnsTakenThisRound ===
                          0
                            ? 20
                            : 40
                        } points`}
                      >
                        DROP ROUND
                      </button>
                    )}

                    <div
                      className="
                        min-h-[44px]
                        sm:min-h-[36px]
                        flex-1
                        sm:flex-none
                        px-3.5
                        py-1.5
                        bg-[#1D170A]
                        border
                        border-[#D4AF37]/50
                        text-[#D4AF37]
                        text-xs
                        font-bold
                        rounded-xl
                        flex
                        items-center
                        justify-center
                        gap-2
                        animate-pulse
                        shadow-md
                        text-center
                      "
                    >
                      <span
                        className="
                          w-2
                          h-2
                          rounded-full
                          bg-[#D4AF37]
                          animate-ping
                        "
                      />

                      <span>
                        Tap Draw or Discard pile above
                      </span>
                    </div>
                  </>
                )}
            </>
          )}
        </div>
      </div>

      {/* =========================================================
          SPECTATOR NOTICE
          ========================================================= */}

      {isSpectator && (
        <div
          className="
            mx-2
            mb-2
            p-2.5
            rounded-xl
            bg-[#1C1214]
            border
            border-[#7F1D1D]/60
            text-[#FCA5A5]
            text-xs
            flex
            items-center
            gap-2
            shadow-md
          "
        >
          <Eye className="w-4 h-4 text-[#F87171] shrink-0" />

          <span>
            You have dropped this round and are in{' '}
            <strong>
              Spectator Mode
            </strong>
            . Card actions and grouping are disabled until next round.
          </span>
        </div>
      )}

      {/* =========================================================
          HINT MESSAGE
          ========================================================= */}

      {hintMessage && (
        <div
          className="
            mx-2
            mb-2
            p-2.5
            bg-[#1C1808]
            border
            border-[#D4AF37]/60
            text-[#EAECEB]
            text-xs
            rounded-xl
            flex
            items-center
            justify-between
            gap-2
            shadow-lg
          "
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-[#D4AF37] shrink-0" />

            <span>
              {hintMessage}
            </span>
          </div>

          <button
            onClick={() =>
              setHintMessage(null)
            }
            className="
              text-[#8FA399]
              hover:text-white
              text-xs
              px-2
              py-0.5
              cursor-pointer
            "
          >
            ✕
          </button>
        </div>
      )}

      {/* =========================================================
          CARD GROUPS
          
          IMPORTANT MOBILE FIX:
          
          - This area scrolls horizontally.
          - It no longer uses touch-pan-x alone.
          - Vertical gestures are allowed as well.
          - The parent HandView remains vertically scrollable.
          ========================================================= */}

      <div
        className="
          flex
          items-start
          gap-2.5
          sm:gap-4
          overflow-x-auto
          overflow-y-hidden
          pb-4
          scrollbar-thin
          overscroll-x-contain
        "
        style={{
          WebkitOverflowScrolling:
            'touch',
          touchAction:
            'pan-x pan-y',
        }}
      >
        {cardGroups.map(
          (
            groupCardIds,
            groupIndex
          ) => {
            const groupCards =
              groupCardIds
                .map((id) =>
                  cardMap.get(id)
                )
                .filter(
                  (
                    card
                  ): card is Card =>
                    card !==
                    undefined
                );

            const classification =
              classifyCombination(
                groupCards,
                wildJokerCard
              );

            const hasSelectedCardInGroup =
              groupCardIds.some(
                (id) =>
                  selectedCardIds.has(
                    id
                  )
              );

            return (
              <div
                key={groupIndex}
                className={`
                  flex-shrink-0
                  min-w-[180px]
                  max-w-[calc(100vw-1.5rem)]
                  bg-[#0D1411]/95
                  border
                  rounded-2xl
                  p-2
                  sm:p-2.5
                  flex
                  flex-col
                  gap-1.5
                  transition-all
                  shadow-lg
                  ${
                    hasSelectedCardInGroup
                      ? 'border-[#D4AF37]/40 ring-1 ring-[#D4AF37]/20'
                      : 'border-[#1B2721]'
                  }
                `}
              >
                {/* =================================================
                    GROUP HEADER
                    ================================================= */}

                <div
                  className="
                    flex
                    items-center
                    justify-between
                    gap-2
                    px-1
                    min-w-0
                  "
                >
                  <span
                    className="
                      text-[11px]
                      font-semibold
                      text-[#8FA399]
                      whitespace-nowrap
                    "
                  >
                    Group {groupIndex + 1} (
                    {groupCards.length})
                  </span>

                  {/* RUMMY */}

                  {classification ===
                    'RUMMY' && (
                    <span
                      className="
                        px-2
                        py-0.5
                        text-[10px]
                        font-black
                        rounded-full
                        bg-[#143325]
                        text-[#52B788]
                        border
                        border-[#2D6A4F]
                        flex
                        items-center
                        gap-0.5
                        shadow-sm
                        whitespace-nowrap
                      "
                    >
                      <span>
                        ✓
                      </span>

                      <span>
                        RUMMY
                      </span>
                    </span>
                  )}

                  {/* SECONDS */}

                  {classification ===
                    'SECONDS' && (
                    <span
                      className="
                        px-2
                        py-0.5
                        text-[10px]
                        font-black
                        rounded-full
                        bg-[#162A3B]
                        text-[#6BA4D9]
                        border
                        border-[#2B4E73]
                        flex
                        items-center
                        gap-0.5
                        shadow-sm
                        whitespace-nowrap
                      "
                    >
                      <span>
                        ★
                      </span>

                      <span>
                        SECONDS
                      </span>
                    </span>
                  )}

                  {/* DUPLICATE SETS */}

                  {classification ===
                    'DUPLICATE SETS' && (
                    <span
                      className="
                        px-2
                        py-0.5
                        text-[10px]
                        font-black
                        rounded-full
                        bg-[#2D1B3B]
                        text-[#B87FD9]
                        border
                        border-[#523269]
                        flex
                        items-center
                        gap-0.5
                        shadow-sm
                        whitespace-nowrap
                      "
                    >
                      <span>
                        ✦
                      </span>

                      <span>
                        DUPLICATE SETS
                      </span>
                    </span>
                  )}

                  {/* INVALID / UNGROUPED */}

                  {!classification && (
                    <span
                      className="
                        px-2
                        py-0.5
                        text-[10px]
                        font-medium
                        rounded-full
                        bg-[#141A17]
                        text-[#6E7E76]
                        border
                        border-[#1E2622]
                        whitespace-nowrap
                      "
                    >
                      {groupCards.length >=
                      3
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
                    py-1
                    px-1
                    min-h-[95px]
                    sm:min-h-[110px]
                  "
                >
                  {groupCards.map(
                    (card) => {
                      const isSelected =
                        selectedCardIds.has(
                          card.id
                        );

                      return (
                        <div
                          key={card.id}
                          onClick={() =>
                            handleCardClick(
                              card.id
                            )
                          }
                          className={`
                            cursor-pointer
                            transition-transform
                            select-none
                            touch-manipulation
                            ${
                              isSelected
                                ? '-translate-y-3 scale-105 z-30'
                                : 'hover:-translate-y-1'
                            }
                          `}
                        >
                          <CardView
                            card={card}
                            wildJokerCard={
                              wildJokerCard
                            }
                            isSelected={
                              isSelected
                            }
                            size="md"
                          />
                        </div>
                      );
                    }
                  )}
                </div>

                {/* =================================================
                    MOVE SELECTED CARDS
                    ================================================= */}

                {selectedCount > 0 &&
                  !groupCardIds.every(
                    (id) =>
                      selectedCardIds.has(
                        id
                      )
                  ) && (
                    <button
                      type="button"
                      onClick={() =>
                        handleMoveSelectedToGroup(
                          groupIndex
                        )
                      }
                      className="
                        w-full
                        min-h-[36px]
                        py-1.5
                        px-2
                        text-[10px]
                        sm:text-[11px]
                        bg-[#141E19]
                        hover:bg-[#1C2923]
                        active:scale-95
                        text-[#DCE2DF]
                        rounded-lg
                        border
                        border-[#23332B]
                        transition
                        flex
                        items-center
                        justify-center
                        gap-1
                        cursor-pointer
                        font-medium
                        touch-manipulation
                        whitespace-nowrap
                      "
                    >
                      <ArrowRightLeft
                        className="
                          w-3
                          h-3
                          text-[#D4AF37]
                          shrink-0
                        "
                      />

                      <span>
                        Move {selectedCount} here
                      </span>
                    </button>
                  )}
              </div>
            );
          }
        )}
      </div>

      {/* =========================================================
          SELECT 3-CARD RUMMY MODAL
          ========================================================= */}

      {showSelectRummyModal && (
        <SelectRummyModal
          cards={cards}
          wildJokerCard={
            wildJokerCard
          }
          onClose={() =>
            setShowSelectRummyModal(
              false
            )
          }
          onConfirm={
            handleConfirmSelectRummy
          }
        />
      )}

      {/* =========================================================
          RESHUFFLE MODAL
          ========================================================= */}

      {showReshuffleModal &&
        reshuffleAvailableForPlayer &&
        onReshuffle && (
          <ReshuffleModal
            cards={cards}
            wildJokerCard={
              wildJokerCard
            }
            hiddenJokerMode={
              hiddenJokerMode
            }
            onClose={() =>
              setShowReshuffleModal(
                false
              )
            }
            onConfirm={(cardIds) => {
              setShowReshuffleModal(
                false
              );

              onReshuffle(
                cardIds
              );
            }}
          />
        )}

      {/* =========================================================
          DROP CONFIRMATION MODAL
          
          Portal ensures it is above the game/table layers.
          ========================================================= */}

      {showDropConfirmModal &&
        createPortal(
          <div
            className="
              fixed
              inset-0
              z-[9999]
              flex
              items-center
              justify-center
              bg-black/70
              backdrop-blur-sm
              p-4
            "
          >
            <div
              className="
                w-full
                max-w-md
                bg-[#0B120F]
                border
                border-[#D4AF37]/60
                rounded-2xl
                shadow-2xl
                shadow-black/60
                overflow-hidden
              "
            >
              {/* HEADER */}

              <div
                className="
                  px-5
                  py-4
                  border-b
                  border-[#1C2922]
                  flex
                  items-center
                  justify-between
                  gap-3
                "
              >
                <div>
                  <div
                    className="
                      text-[#D4AF37]
                      text-xs
                      font-black
                      uppercase
                      tracking-widest
                    "
                  >
                    Drop Round
                  </div>

                  <h2
                    className="
                      mt-1
                      text-xl
                      font-black
                      text-[#F2F4F3]
                    "
                  >
                    Are you sure you want to drop?
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={
                    handleCancelDrop
                  }
                  className="
                    w-9
                    h-9
                    shrink-0
                    rounded-full
                    border
                    border-[#26352E]
                    text-[#8FA399]
                    hover:text-white
                    hover:bg-[#18221D]
                    transition
                    cursor-pointer
                  "
                  aria-label="Cancel drop"
                >
                  ✕
                </button>
              </div>

              {/* BODY */}

              <div className="px-5 py-6">
                <div
                  className="
                    rounded-xl
                    border
                    border-[#7F1D1D]/70
                    bg-[#211011]
                    p-5
                    text-center
                  "
                >
                  <div
                    className="
                      text-[#F87171]
                      text-xs
                      font-black
                      uppercase
                      tracking-widest
                    "
                  >
                    You will receive
                  </div>

                  <div
                    className="
                      mt-2
                      text-4xl
                      font-black
                      text-[#F87171]
                    "
                  >
                    {turnsTakenThisRound ===
                    0
                      ? 20
                      : 40}
                  </div>

                  <div
                    className="
                      text-[#F87171]
                      text-sm
                      font-black
                    "
                  >
                    POINTS
                  </div>

                  <p
                    className="
                      mt-3
                      text-sm
                      text-[#B7C0BB]
                      leading-relaxed
                    "
                  >
                    {turnsTakenThisRound ===
                    0
                      ? "You haven't completed a turn yet this round, so dropping now gives you 20 points."
                      : "You have already completed a turn this round, so dropping now gives you 40 points."}
                  </p>
                </div>

                <p
                  className="
                    mt-4
                    text-sm
                    text-[#8FA399]
                    text-center
                    leading-relaxed
                  "
                >
                  After dropping, you cannot play again until the next round.
                </p>
              </div>

              {/* BUTTONS */}

              <div
                className="
                  px-5
                  py-4
                  border-t
                  border-[#1C2922]
                  flex
                  flex-col-reverse
                  sm:flex-row
                  gap-3
                  justify-end
                "
              >
                <button
                  type="button"
                  onClick={
                    handleCancelDrop
                  }
                  className="
                    min-h-[44px]
                    px-5
                    rounded-xl
                    border
                    border-[#2A3831]
                    bg-[#111A16]
                    hover:bg-[#19231E]
                    text-[#B7C0BB]
                    text-sm
                    font-bold
                    transition
                    cursor-pointer
                  "
                >
                  CANCEL
                </button>

                <button
                  type="button"
                  onClick={
                    handleConfirmDrop
                  }
                  className="
                    min-h-[44px]
                    px-5
                    rounded-xl
                    bg-[#8F2525]
                    hover:bg-[#A52D2D]
                    text-white
                    text-sm
                    font-black
                    transition
                    shadow-lg
                    cursor-pointer
                  "
                >
                  CONFIRM DROP
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
