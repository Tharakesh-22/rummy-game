import React, { useState, useEffect } from 'react';
import { Card, CombinationGroup, CombinationType } from '../game/types';
import { CardView } from './CardView';
import { classifyCombination } from '../game/combinationValidator';
import { evaluate13CardHand } from '../game/handEvaluator';
import { RANK_VALUE_MAP, getCardPointValue } from '../game/rules';
import {
  Sparkles,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  Plus,
  ArrowRightLeft,
  X,
  ShieldCheck,
  Loader2,
  Trash2,
  Layers,
} from 'lucide-react';

interface DeclarationFlowModalProps {
  isOpen: boolean;
  cards: Card[];
  wildJokerCard: Card | null;
  onClose: () => void;
  onSubmitDeclaration: (closingCardId: string, customGroups: string[][]) => void;
  initialSelectedCardId?: string | null;
}

export const DeclarationFlowModal: React.FC<DeclarationFlowModalProps> = ({
  isOpen,
  cards,
  wildJokerCard,
  onClose,
  onSubmitDeclaration,
  initialSelectedCardId,
}) => {
  // Step 1: SELECT_CLOSING -> Step 2: ARRANGE_GROUPS -> Step 3: CONFIRM -> VALIDATING
  const [step, setStep] = useState<'SELECT_CLOSING' | 'ARRANGE_GROUPS' | 'CONFIRM' | 'VALIDATING'>('SELECT_CLOSING');
  const [selectedClosingCardId, setSelectedClosingCardId] = useState<string | null>(null);

  // Groups of card IDs for the 13 remaining cards
  const [groups, setGroups] = useState<string[][]>([]);
  const [selectedHandCardId, setSelectedHandCardId] = useState<string | null>(null);

  // Card lookup map
  const cardMap = new Map<string, Card>();
  for (const c of cards) {
    cardMap.set(c.id, c);
  }

  // Initialize or reset when modal opens
  useEffect(() => {
    if (isOpen) {
      setStep('SELECT_CLOSING');
      setSelectedHandCardId(null);
      // Pre-select initial card if provided
      if (initialSelectedCardId && cards.some((c) => c.id === initialSelectedCardId)) {
        setSelectedClosingCardId(initialSelectedCardId);
      } else {
        setSelectedClosingCardId(null);
      }
    }
  }, [isOpen, cards, initialSelectedCardId]);

  // When closing card is confirmed, prepare the 13 remaining cards into groups
  const handleConfirmClosingCard = () => {
    if (!selectedClosingCardId) return;

    const remainingCards = cards.filter((c) => c.id !== selectedClosingCardId);

    // Try auto-partitioning first to give player the most helpful start
    const evalResult = evaluate13CardHand(remainingCards, wildJokerCard);
    if (evalResult.combinations.length > 0) {
      const detectedGroups = evalResult.combinations.map((comb) => comb.cards.map((c) => c.id));
      // Any remaining ungrouped
      const groupedIds = new Set(detectedGroups.flat());
      const remainingUngrouped = remainingCards.filter((c) => !groupedIds.has(c.id)).map((c) => c.id);
      if (remainingUngrouped.length > 0) {
        detectedGroups.push(remainingUngrouped);
      }
      setGroups(detectedGroups);
    } else {
      // Default: group by suit
      const suitOrder = { S: 0, H: 1, C: 2, D: 3, JOKER: 4 };
      const sorted = [...remainingCards].sort((a, b) => {
        const diff = suitOrder[a.suit] - suitOrder[b.suit];
        if (diff !== 0) return diff;
        return RANK_VALUE_MAP[a.rank] - RANK_VALUE_MAP[b.rank];
      });

      const suitGroups: Record<string, string[]> = { S: [], H: [], C: [], D: [], JOKER: [] };
      for (const c of sorted) {
        suitGroups[c.suit].push(c.id);
      }
      const initialGroups = Object.values(suitGroups).filter((g) => g.length > 0);
      setGroups(initialGroups.length > 0 ? initialGroups : [remainingCards.map((c) => c.id)]);
    }

    setStep('ARRANGE_GROUPS');
    setSelectedHandCardId(null);
  };

  // Group manipulation helpers
  const handleMoveCardToGroup = (targetGroupIndex: number) => {
    if (!selectedHandCardId) return;

    const newGroups = groups
      .map((group, idx) => {
        if (idx === targetGroupIndex) {
          if (!group.includes(selectedHandCardId)) {
            return [...group, selectedHandCardId];
          }
          return group;
        }
        return group.filter((id) => id !== selectedHandCardId);
      })
      .filter((g) => g.length > 0);

    setGroups(newGroups);
    setSelectedHandCardId(null);
  };

  const handleCreateNewGroupWithSelected = () => {
    if (!selectedHandCardId) return;

    const newGroups = groups
      .map((g) => g.filter((id) => id !== selectedHandCardId))
      .filter((g) => g.length > 0);

    newGroups.push([selectedHandCardId]);
    setGroups(newGroups);
    setSelectedHandCardId(null);
  };

  const handleAutoArrange = () => {
    if (!selectedClosingCardId) return;
    const remainingCards = cards.filter((c) => c.id !== selectedClosingCardId);
    const evalResult = evaluate13CardHand(remainingCards, wildJokerCard);
    if (evalResult.combinations.length > 0) {
      const detectedGroups = evalResult.combinations.map((comb) => comb.cards.map((c) => c.id));
      const groupedIds = new Set(detectedGroups.flat());
      const ungrouped = remainingCards.filter((c) => !groupedIds.has(c.id)).map((c) => c.id);
      if (ungrouped.length > 0) {
        detectedGroups.push(ungrouped);
      }
      setGroups(detectedGroups);
    }
    setSelectedHandCardId(null);
  };

  // Submit flow
  const handleFinalSubmit = () => {
    if (!selectedClosingCardId) return;
    setStep('VALIDATING');
    // Short simulated delay to show server validation screen smoothly
    setTimeout(() => {
      onSubmitDeclaration(selectedClosingCardId, groups);
      onClose();
    }, 1200);
  };

  if (!isOpen) return null;

  const closingCard = selectedClosingCardId ? cardMap.get(selectedClosingCardId) : null;
  const remainingCards = cards.filter((c) => c.id !== selectedClosingCardId);

  // Group evaluation summary for review
  const groupEvaluations = groups.map((grpIds) => {
    const grpCards = grpIds.map((id) => cardMap.get(id)!).filter(Boolean);
    const classification = classifyCombination(grpCards, wildJokerCard);
    return {
      cardIds: grpIds,
      cards: grpCards,
      classification,
    };
  });

  const pureRummyCount = groupEvaluations.filter((g) => g.classification === 'RUMMY').length;
  const secondsCount = groupEvaluations.filter((g) => g.classification === 'SECONDS').length;
  const totalSequences = pureRummyCount + secondsCount;
  const hasPureRummy = pureRummyCount >= 1;
  const hasSecondSequence = secondsCount >= 1 || pureRummyCount >= 2;
  const allGroupsValid = groupEvaluations.every((g) => !!g.classification);
  const totalGroupedCards = groups.reduce((sum, g) => sum + g.length, 0);
  const isSetupValid = hasPureRummy && hasSecondSequence && allGroupsValid && totalGroupedCards === 13;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/90 backdrop-blur-md overflow-y-auto">
      <div className="w-full max-w-3xl bg-[#0D1411] border border-[#23332A] rounded-3xl p-5 sm:p-7 text-[#FAFBFB] shadow-2xl shadow-black/90 ring-1 ring-[#D4AF37]/30 my-auto flex flex-col max-h-[92vh]">
        {/* Top Header */}
        <div className="flex items-center justify-between pb-3 mb-4 border-b border-[#1E2B23]">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-[#1A2820] text-[#D4AF37] border border-[#2D4537] text-xs font-bold uppercase tracking-wider font-mono">
              Declaration Process
            </span>
            <span className="text-xs text-[#8FA399]">
              Step {step === 'SELECT_CLOSING' ? '1 of 3' : step === 'ARRANGE_GROUPS' ? '2 of 3' : '3 of 3'}
            </span>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#8FA399] hover:text-[#FAFBFB] hover:bg-[#1A2620] transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* STEP 1: SELECT CLOSING CARD */}
        {step === 'SELECT_CLOSING' && (
          <div className="flex-1 flex flex-col justify-between overflow-y-auto">
            <div>
              <div className="mb-4">
                <h3 className="text-xl sm:text-2xl font-display font-extrabold text-[#FAFBFB]">
                  Select Your Closing Card
                </h3>
                <p className="text-xs sm:text-sm text-[#8FA399] mt-1">
                  Which card do you want to close/discard with? The other 13 cards will remain as your declaration hand.
                </p>
              </div>

              {/* Hand cards selection grid */}
              <div className="bg-[#070B09] border border-[#1C2822] rounded-2xl p-3 sm:p-4 mb-5">
                <div className="text-[11px] font-bold text-[#8FA399] uppercase tracking-wider mb-2">
                  Your Hand (14 cards) — Click one card to set as Closing Card:
                </div>

                <div className="flex flex-wrap gap-2 sm:gap-2.5 justify-center py-2">
                  {cards.map((card) => {
                    const isSelected = selectedClosingCardId === card.id;
                    return (
                      <div
                        key={card.id}
                        onClick={() => setSelectedClosingCardId(card.id)}
                        className={`cursor-pointer transition-transform duration-200 transform ${
                          isSelected ? '-translate-y-2 scale-105 ring-4 ring-[#D4AF37] rounded-xl shadow-xl shadow-[#D4AF37]/20' : 'hover:-translate-y-1'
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
              </div>

              {/* Selected Closing Card Preview */}
              <div className="bg-[#121A16] border border-[#1E2B23] rounded-2xl p-4 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#1A2620] border border-[#2A3D33] flex items-center justify-center text-[#D4AF37] font-bold">
                    1
                  </div>
                  <div>
                    <div className="text-xs font-bold text-[#D4AF37] uppercase tracking-wider">
                      Selected Closing Card
                    </div>
                    <div className="text-sm font-semibold text-[#FAFBFB]">
                      {closingCard ? `${closingCard.rank} of ${closingCard.suit}` : 'No card selected yet'}
                    </div>
                  </div>
                </div>

                {closingCard ? (
                  <div className="scale-90">
                    <CardView card={closingCard} wildJokerCard={wildJokerCard} size="sm" />
                  </div>
                ) : (
                  <span className="text-xs text-[#6B7E74] italic">Select a card above</span>
                )}
              </div>
            </div>

            {/* Step 1 Actions */}
            <div className="flex items-center justify-between pt-5 mt-4 border-t border-[#1C2822]">
              <button
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-[#8FA399] hover:text-[#FAFBFB] transition cursor-pointer"
              >
                Cancel
              </button>

              <button
                id="btn-confirm-closing-card"
                disabled={!selectedClosingCardId}
                onClick={handleConfirmClosingCard}
                className={`px-6 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition flex items-center gap-2 cursor-pointer font-display tracking-wider ${
                  selectedClosingCardId
                    ? 'bg-[#D4AF37] hover:bg-[#E5C158] text-[#0A0F0D] shadow-lg shadow-[#D4AF37]/25 font-black'
                    : 'bg-[#141A17] text-[#55635C] border border-[#1E2622] cursor-not-allowed'
                }`}
              >
                <span>Confirm Close & Group 13 Cards</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: ARRANGE 13 CARDS */}
        {step === 'ARRANGE_GROUPS' && (
          <div className="flex-1 flex flex-col justify-between overflow-y-auto">
            <div>
              {/* Header & Closing Card Reminder */}
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div>
                  <h3 className="text-xl sm:text-2xl font-display font-extrabold text-[#FAFBFB]">
                    Arrange Your 13 Cards
                  </h3>
                  <p className="text-xs text-[#8FA399]">
                    You have full control over the grouping. Arrange your cards into sequences and sets.
                  </p>
                </div>

                {closingCard && (
                  <div className="flex items-center gap-2 px-3 py-1.5 bg-[#141F1A] border border-[#23332B] rounded-xl text-xs">
                    <span className="text-[#8FA399]">Closing Card:</span>
                    <strong className="text-[#D4AF37] font-bold">
                      {closingCard.rank} of {closingCard.suit}
                    </strong>
                  </div>
                )}
              </div>

              {/* Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3 pb-2 border-b border-[#1A2620]">
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleAutoArrange}
                    className="px-2.5 py-1 text-xs bg-[#172238] hover:bg-[#202E4A] text-[#8EA7E9] border border-[#2A3B5E] rounded-md transition font-medium flex items-center gap-1 cursor-pointer"
                    title="Auto-detect valid sequence and set groupings"
                  >
                    <Sparkles className="w-3 h-3 text-[#6BA4D9]" />
                    <span>Auto-Arrange</span>
                  </button>

                  {selectedHandCardId && (
                    <button
                      onClick={handleCreateNewGroupWithSelected}
                      className="px-2.5 py-1 text-xs bg-[#1E2B25] hover:bg-[#283830] text-[#74C69D] border border-[#2D4537] rounded-md transition font-medium flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>New Group With Selected</span>
                    </button>
                  )}
                </div>

                <div className="text-[11px] text-[#8FA399]">
                  {selectedHandCardId ? (
                    <span className="text-[#D4AF37] font-semibold">Card selected. Click a group's "Move Here" button below.</span>
                  ) : (
                    <span>Click a card to move it between groups.</span>
                  )}
                </div>
              </div>

              {/* Group Cards Display */}
              <div className="flex items-start gap-3 overflow-x-auto pb-3 scrollbar-thin">
                {groups.map((groupCardIds, groupIndex) => {
                  const groupCards = groupCardIds
                    .map((id) => cardMap.get(id))
                    .filter((c): c is Card => c !== undefined);

                  const classification = classifyCombination(groupCards, wildJokerCard);

                  return (
                    <div
                      key={groupIndex}
                      className="flex-shrink-0 bg-[#070B09] border border-[#1C2822] rounded-2xl p-3 flex flex-col gap-2 min-w-[150px] shadow-inner"
                    >
                      {/* Group Header & Badge */}
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#8FA399]">
                          GROUP {groupIndex + 1} ({groupCards.length})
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
                            {groupCards.length >= 3 ? 'Invalid' : 'Ungrouped'}
                          </span>
                        )}
                      </div>

                      {/* Cards row */}
                      <div className="flex items-center -space-x-4 py-1 px-1 min-h-[90px]">
                        {groupCards.map((card) => {
                          const isSelected = selectedHandCardId === card.id;
                          return (
                            <CardView
                              key={card.id}
                              card={card}
                              wildJokerCard={wildJokerCard}
                              isSelected={isSelected}
                              onClick={() =>
                                setSelectedHandCardId(isSelected ? null : card.id)
                              }
                              size="md"
                            />
                          );
                        })}
                      </div>

                      {/* Move card here button */}
                      {selectedHandCardId && !groupCardIds.includes(selectedHandCardId) && (
                        <button
                          onClick={() => handleMoveCardToGroup(groupIndex)}
                          className="w-full py-1 text-[11px] bg-[#141E19] hover:bg-[#1E2B25] text-[#DCE2DF] rounded-lg border border-[#23332B] transition font-medium flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <ArrowRightLeft className="w-3 h-3 text-[#D4AF37]" />
                          <span>Move card here</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Requirement Checklist Helper */}
              <div className="mt-3 p-3 bg-[#0B120E] border border-[#1E2B23] rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-3">
                  <span className={`flex items-center gap-1 font-semibold ${hasPureRummy ? 'text-[#52B788]' : 'text-[#E05252]'}`}>
                    {hasPureRummy ? <CheckCircle2 className="w-4 h-4" /> : <X className="w-4 h-4" />}
                    <span>Pure Sequence (RUMMY)</span>
                  </span>

                  <span className={`flex items-center gap-1 font-semibold ${hasSecondSequence ? 'text-[#6BA4D9]' : 'text-[#E05252]'}`}>
                    {hasSecondSequence ? <CheckCircle2 className="w-4 h-4" /> : <X className="w-4 h-4" />}
                    <span>Second Sequence (SECONDS)</span>
                  </span>

                  <span className={`flex items-center gap-1 font-semibold ${allGroupsValid && totalGroupedCards === 13 ? 'text-[#D4AF37]' : 'text-[#8FA399]'}`}>
                    <span>Total Cards: {totalGroupedCards} / 13</span>
                  </span>
                </div>
              </div>
            </div>

            {/* Step 2 Actions */}
            <div className="flex items-center justify-between pt-5 mt-4 border-t border-[#1C2822]">
              <button
                onClick={() => setStep('SELECT_CLOSING')}
                className="px-4 py-2 text-xs font-semibold text-[#8FA399] hover:text-[#FAFBFB] transition flex items-center gap-1 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Change Closing Card</span>
              </button>

              <button
                id="btn-proceed-to-confirm"
                onClick={() => setStep('CONFIRM')}
                className="px-6 py-2.5 rounded-xl font-black text-xs sm:text-sm bg-[#D4AF37] hover:bg-[#E5C158] text-[#0A0F0D] transition flex items-center gap-2 cursor-pointer font-display tracking-wider shadow-lg shadow-[#D4AF37]/20"
              >
                <span>Review & Confirm Declaration</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: FINAL CONFIRMATION */}
        {step === 'CONFIRM' && (
          <div className="flex-1 flex flex-col justify-between overflow-y-auto">
            <div>
              <div className="mb-4">
                <h3 className="text-xl sm:text-2xl font-display font-extrabold text-[#FAFBFB]">
                  Final Declaration Confirmation
                </h3>
                <p className="text-xs text-[#8FA399] mt-1">
                  Please inspect your declaration before submitting. If server validation fails, an immediate 80-point penalty will be applied and the round will end.
                </p>
              </div>

              {/* Warning box if invalid */}
              {!isSetupValid && (
                <div className="mb-4 p-3.5 bg-[#3B1516]/50 border border-[#8C2526] rounded-2xl flex items-start gap-3 text-xs text-[#FCA5A5]">
                  <AlertTriangle className="w-5 h-5 text-[#EF4444] flex-shrink-0 mt-0.5" />
                  <div>
                    <strong className="font-bold text-white block mb-0.5">Warning: Potential Invalid Declaration!</strong>
                    <span>
                      Your current arrangement does not satisfy Indian Rummy criteria (at least 1 pure RUMMY and 1 SECONDS, with all 13 cards forming valid sequences/sets). If you proceed, the server will award an 80-point penalty and conclude the round.
                    </span>
                  </div>
                </div>
              )}

              {/* Review Card: Closing Card */}
              <div className="bg-[#070B09] border border-[#1C2822] rounded-2xl p-3.5 mb-3 flex items-center justify-between">
                <div>
                  <div className="text-[10px] uppercase font-bold text-[#D4AF37] tracking-wider">
                    Closing / Discard Card
                  </div>
                  <div className="text-sm font-extrabold text-[#FAFBFB] mt-0.5">
                    {closingCard ? `${closingCard.rank} of ${closingCard.suit}` : 'None'}
                  </div>
                </div>

                {closingCard && (
                  <div className="scale-75">
                    <CardView card={closingCard} wildJokerCard={wildJokerCard} size="sm" />
                  </div>
                )}
              </div>

              {/* Review Card: Final 13 Cards by Group */}
              <div className="bg-[#070B09] border border-[#1C2822] rounded-2xl p-4">
                <div className="text-[10px] uppercase font-bold text-[#8FA399] tracking-wider mb-3">
                  Final 13 Cards ({totalGroupedCards} cards across {groups.length} groups):
                </div>

                <div className="space-y-3">
                  {groupEvaluations.map((group, gIdx) => (
                    <div
                      key={gIdx}
                      className="p-2.5 bg-[#0D1411] border border-[#1A2620] rounded-xl flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-[#8FA399]">GROUP {gIdx + 1}:</span>
                        {group.classification === 'RUMMY' && (
                          <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-[#143325] text-[#52B788] border border-[#2D6A4F]">
                            ✓ RUMMY
                          </span>
                        )}
                        {group.classification === 'SECONDS' && (
                          <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-[#162A3B] text-[#6BA4D9] border border-[#2B4E73]">
                            ★ SECONDS
                          </span>
                        )}
                        {group.classification === 'DUPLICATE SETS' && (
                          <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-[#2D1B3B] text-[#B87FD9] border border-[#523269]">
                            ✦ SET
                          </span>
                        )}
                        {!group.classification && (
                          <span className="px-2 py-0.5 text-[10px] font-medium rounded-full bg-[#3B1516] text-[#FCA5A5] border border-[#661E20]">
                            Invalid ({group.cards.length} cards)
                          </span>
                        )}
                      </div>

                      <div className="flex items-center -space-x-3">
                        {group.cards.map((c) => (
                          <div key={c.id} className="scale-75">
                            <CardView card={c} wildJokerCard={wildJokerCard} size="sm" />
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Step 3 Actions */}
            <div className="flex items-center justify-between pt-5 mt-4 border-t border-[#1C2822]">
              <button
                onClick={() => setStep('ARRANGE_GROUPS')}
                className="px-4 py-2 text-xs font-semibold text-[#8FA399] hover:text-[#FAFBFB] transition flex items-center gap-1 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Go Back & Adjust Groups</span>
              </button>

              <button
                id="btn-submit-declaration-final"
                onClick={handleFinalSubmit}
                className="px-7 py-3 rounded-xl font-black text-xs sm:text-sm bg-gradient-to-r from-[#D4AF37] to-[#E5C158] hover:from-[#E5C158] hover:to-[#D4AF37] text-[#0A0F0D] transition flex items-center gap-2 cursor-pointer font-display tracking-wider shadow-xl shadow-[#D4AF37]/30 ring-2 ring-[#D4AF37]/50"
              >
                <ShieldCheck className="w-4 h-4 text-[#0A0F0D]" />
                <span>CONFIRM DECLARATION</span>
              </button>
            </div>
          </div>
        )}

        {/* VALIDATING OVERLAY */}
        {step === 'VALIDATING' && (
          <div className="flex-1 flex flex-col items-center justify-center py-12 text-center">
            <div className="w-16 h-16 rounded-full bg-[#14231B] border border-[#2D5A42] flex items-center justify-center text-[#52B788] mb-4 shadow-xl shadow-[#14231B]">
              <Loader2 className="w-8 h-8 animate-spin" />
            </div>

            <h3 className="text-xl sm:text-2xl font-display font-extrabold text-[#FAFBFB] mb-2">
              SERVER VALIDATING DECLARATION...
            </h3>
            <p className="text-xs sm:text-sm text-[#8FA399] max-w-sm mb-6">
              Verifying closing card ownership, pure sequence (RUMMY), second sequence (SECONDS), and card integrity authoritatively.
            </p>

            <div className="w-full max-w-xs space-y-2 text-left bg-[#070B09] border border-[#1C2822] rounded-xl p-3.5 text-xs text-[#8FA399]">
              <div className="flex items-center gap-2 text-[#52B788]">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>1. Verified Closing Card Ownership</span>
              </div>
              <div className="flex items-center gap-2 text-[#52B788]">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>2. Verified 13-Card Integrity</span>
              </div>
              <div className="flex items-center gap-2 text-[#D4AF37] animate-pulse">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>3. Evaluating Sequences & Combinations...</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
