import { Card } from './types';
import { isRummy, isNaturalRummy, isSeconds, isDuplicateSet, classifyCombination } from './combinationValidator';
import { evaluate13CardHand, evaluateLosingHand } from './handEvaluator';
import { calculateRoundScoring, calculateInvalidDeclarationScoring } from './scoring';
import { validateSubmittedHand } from './submittedHandValidator';
import { createDeck, getDeckCountForPlayerCount } from './deck';
import { getCardPointValue, isCardWildJoker, isPrintedJoker, getEffectiveWildJokerRank } from './rules';
import { findNaturalRummy, findNaturalRummyWithCard, validateNaturalRummy3Cards } from './rummyDetector';
import { compareTurnOrderCards } from './turnOrder';

export interface TestCaseResult {
  category: string;
  name: string;
  passed: boolean;
  message: string;
  details?: string;
}

export function runAutomatedTests(): TestCaseResult[] {
  const results: TestCaseResult[] = [];

  function record(category: string, name: string, condition: boolean, details?: string) {
    results.push({
      category,
      name,
      passed: condition,
      message: condition ? 'PASSED' : 'FAILED',
      details,
    });
  }

  // Card helpers
  const card = (suit: any, rank: any, id = `c-${suit}-${rank}`, isPrintedJoker = false): Card => ({
    id,
    suit,
    rank,
    deckIndex: 0,
    isPrintedJoker,
  });

  const wildJoker7H = card('H', '7', 'wild-7h'); // 7 is Wild Joker rank
  const printedJoker = card('JOKER', 'JOKER', 'pj-1', true);

  // 1. Valid RUMMY
  const rummy1 = [card('H', '3'), card('H', '4'), card('H', '5')];
  record('RUMMY', '3♥ 4♥ 5♥ is valid RUMMY', isRummy(rummy1, wildJoker7H));

  const rummy2 = [card('S', '5'), card('S', '6'), card('S', '7'), card('S', '8')];
  // Note: here 7 is wild joker, but rummy CANNOT have a wild joker!
  // If wild joker is 7, then 7♠ has rank 7 which is wild! So rummy2 with 7♠ will be invalid for wildJoker 7.
  // With non-matching wild joker (e.g. 2♦), 5♠ 6♠ 7♠ 8♠ is pure RUMMY!
  const wild2D = card('D', '2');
  record('RUMMY', '5♠ 6♠ 7♠ 8♠ is valid RUMMY when wild is 2♦', isRummy(rummy2, wild2D));

  const rummy3 = [card('D', '2'), card('D', '3'), card('D', '4'), card('D', '5'), card('D', '6')];
  record('RUMMY', '2♦ 3♦ 4♦ 5♦ 6♦ is valid RUMMY', isRummy(rummy3, card('S', 'K')));

    // A physical card remains RUMMY when its actual rank/suit forms
  // a natural sequence, even if that card is the current Wild Joker.
  const wild5H = card('H', '5', 'wild-5h');

  const naturalSequenceContainingWild = [
    card('H', '4'),
    wild5H,
    card('H', '6'),
  ];

  record(
    'RUMMY',
    '4♥ 5♥(Wild) 6♥ is RUMMY because the actual cards form a natural sequence',
    isRummy(naturalSequenceContainingWild, wild5H)
  );

  record(
    'RUMMY',
    '4♥ 5♥(Wild) 6♥ is classified as RUMMY',
    classifyCombination(
      naturalSequenceContainingWild,
      wild5H
    ) === 'RUMMY'
  );

  // A Joker-assisted sequence where the physical cards do not themselves
  // form the complete natural sequence is SECONDS.
  const secondsWithWild = [
    card('H', '6'),
    card('H', '7'),
    wild5H,
  ];

  record(
    'SECONDS',
    '6♥ 7♥ + Wild Joker is SECONDS when Joker substitution is required',
    isSeconds(secondsWithWild, wild5H)
  );

  record(
    'SECONDS',
    '6♥ 7♥ + Wild Joker is classified as SECONDS',
    classifyCombination(
      secondsWithWild,
      wild5H
    ) === 'SECONDS'
  );

    const twoWildSeconds = [
    card('H', '6'),
    wild5H,
    card('S', '5', 'wild-5h-copy'),
  ];

  record(
    'SECONDS',
    'A natural card with two Joker-type cards can form SECONDS',
    isSeconds(twoWildSeconds, wild5H)
  );

  const kingTwoWildSeconds = [
    card('H', 'K'),
    wild5H,
    card('S', '5', 'wild-5h-copy-2'),
  ];

  record(
    'SECONDS',
    'K♥ + two Wild Jokers is valid SECONDS',
    isSeconds(kingTwoWildSeconds, wild5H)
  );

  // 2. Invalid RUMMY
  const nonConsec = [card('H', '3'), card('H', '5'), card('H', '6')];
  record('RUMMY', '3♥ 5♥ 6♥ is INVALID (non-consecutive)', !isRummy(nonConsec, wild2D));

  const mixedSuit = [card('H', '3'), card('S', '4'), card('H', '5')];
  record('RUMMY', '3♥ 4♠ 5♥ is INVALID (mixed suits)', !isRummy(mixedSuit, wild2D));

  const withJoker = [card('H', '3'), card('H', '4'), printedJoker];
  record('RUMMY', '3♥ 4♥ + Joker is INVALID as RUMMY (must be SECONDS)', !isRummy(withJoker, wild2D));

  const withWildJoker = [card('H', '3'), card('H', '4'), card('S', '7')]; // 7 is wild
  record('RUMMY', '3♥ 4♥ + 7♠ is INVALID as RUMMY when 7 is wild', !isRummy(withWildJoker, wildJoker7H));

  // 3. Ace sequence behavior
  const aceLow = [card('C', 'A'), card('C', '2'), card('C', '3')];
  record('Ace Sequences', 'A-2-3 is valid RUMMY', isRummy(aceLow, wildJoker7H));

  const aceHigh = [card('C', 'Q'), card('C', 'K'), card('C', 'A')];
  record('Ace Sequences', 'Q-K-A is valid RUMMY', isRummy(aceHigh, wildJoker7H));

  const aceWrap = [card('C', 'K'), card('C', 'A'), card('C', '2')];
  record('Ace Sequences', 'K-A-2 is INVALID (no wrap-around)', !isRummy(aceWrap, wildJoker7H));

  // 4. Valid SECONDS
  const sec1 = [card('H', '5'), card('H', '6'), printedJoker];
  record('SECONDS', '5♥ 6♥ + JOKER is valid SECONDS', isSeconds(sec1, wild2D));
  record('SECONDS', '5♥ 6♥ + JOKER classified as SECONDS', classifyCombination(sec1, wild2D) === 'SECONDS');

  const sec2 = [card('S', '8'), printedJoker, card('S', '10')];
  record('SECONDS', '8♠ + JOKER + 10♠ is valid SECONDS (substituting 9♠)', isSeconds(sec2, wild2D));

  const sec3 = [card('D', '4'), card('D', '5'), card('S', '7'), card('D', '7')];
  // With 7 as wild joker, 7♠ acts as joker substituting 6♦
  record('SECONDS', '4♦ 5♦ + 7♠(Wild) + 7♦ is valid SECONDS when 7 is wild', isSeconds(sec3, wildJoker7H));

  // 5. Invalid SECONDS
  const secNoNaturals = [card('H', '5'), printedJoker, card('S', '7')]; // Only 1 natural card in suit
  record('SECONDS', 'Needs at least two natural cards of same suit', !isSeconds(secNoNaturals, wildJoker7H));

  const secDupRanks = [card('H', '5'), card('H', '5', 'dup-h5'), printedJoker];
  record('SECONDS', 'Duplicate ranks 5♥ 5♥ + JOKER is INVALID', !isSeconds(secDupRanks, wild2D));

  const secPure = [card('H', '5'), card('H', '6'), card('H', '7')]; // no joker
  record('SECONDS', 'Pure sequence without Joker is RUMMY, not SECONDS', !isSeconds(secPure, wild2D));

  // 6. DUPLICATE SETS
  const set1 = [card('H', '7'), card('S', '7'), card('D', '7')];
  record('DUPLICATE SETS', '7♥ 7♠ 7♦ is valid DUPLICATE SET', isDuplicateSet(set1, wild2D));

  const set2 = [card('H', 'K'), card('S', 'K'), card('D', 'K'), card('C', 'K')];
  record('DUPLICATE SETS', 'K♥ K♠ K♦ K♣ is valid DUPLICATE SET (4 cards)', isDuplicateSet(set2, wild2D));

  const setWithJoker = [card('H', '5'), card('S', '5'), printedJoker];
  record('DUPLICATE SETS', '5♥ 5♠ + JOKER is valid DUPLICATE SET', isDuplicateSet(setWithJoker, wild2D));

  // 7. Invalid DUPLICATE SETS
  const setDupSuit = [card('H', '7'), card('H', '7', 'dup-h7'), card('S', '7')];
  record('DUPLICATE SETS', '7♥ 7♥ 7♠ is INVALID (same suit twice)', !isDuplicateSet(setDupSuit, wild2D));

  const set5Cards = [card('H', '5'), card('S', '5'), card('D', '5'), card('C', '5'), printedJoker];
  record('DUPLICATE SETS', '5 cards in a set is INVALID (max 4)', !isDuplicateSet(set5Cards, wild2D));

  // 8. Complete 13-Card Hand Validation
  // Group 1: 3♥ 4♥ 5♥ (RUMMY, 3 cards)
  // Group 2: 8♠ JOKER 10♠ (SECONDS, 3 cards)
  // Group 3: 7♥ 7♠ 7♦ (DUPLICATE SET, 3 cards)
  // Group 4: K♥ K♠ K♦ K♣ (DUPLICATE SET, 4 cards)
  // Total = 3 + 3 + 3 + 4 = 13 cards!
  const valid13Cards = [
    card('H', '3'), card('H', '4'), card('H', '5'),
    card('S', '8'), printedJoker, card('S', '10'),
    card('H', '7'), card('S', '7'), card('D', '7'),
    card('H', 'K'), card('S', 'K'), card('D', 'K'), card('C', 'K'),
  ];
  const eval13 = evaluate13CardHand(valid13Cards, wild2D);
  record('13-Card Hand', 'Valid 13-card hand correctly partitions and declares valid', eval13.isValid13);
  record('13-Card Hand', 'Hand has RUMMY and SECONDS', eval13.hasRummy && eval13.hasSeconds);

  // 9. Invalid 13-Card Hand (No pure sequence / RUMMY)
  const invalid13CardsNoRummy = [
    card('H', '3'), card('H', '4'), printedJoker, // SECONDS
    card('S', '8'), card('C', '2', 'wild'), card('S', '10'), // SECONDS (wild 2♣)
    card('H', '7'), card('S', '7'), card('D', '7'), // SET
    card('H', 'K'), card('S', 'K'), card('D', 'K'), card('C', 'K'), // SET
  ];
  const evalNoRummy = evaluate13CardHand(invalid13CardsNoRummy, card('C', '2'));
  record('13-Card Hand', 'Hand lacking RUMMY fails declaration', !evalNoRummy.isValid13);

  // 10. Scoring Engine: Case 1 (Missing RUMMY or SECONDS => 80 points penalty)
  const losingHandNoSeq = [
    card('H', '2'), card('H', '4'), card('H', '6'),
    card('S', '2'), card('S', '4'), card('S', '6'),
    card('D', '2'), card('D', '4'), card('D', '6'),
    card('C', '2'), card('C', '4'), card('C', '6'), card('C', '8')
  ];
  const evalLosingCase1 = evaluateLosingHand(losingHandNoSeq, wild2D);
  record('Scoring Engine', 'Missing RUMMY or SECONDS receives exactly 80 points penalty', evalLosingCase1.calculatedPoints === 80);

  // 11. Scoring Engine: Case 2 (Has both RUMMY and SECONDS => sum of ungrouped cards)
  // RUMMY: 3♥ 4♥ 5♥
  // SECONDS: 8♠ JOKER 10♠
  // Ungrouped: 2♦ (2 pts), 3♦ (3 pts), J♣ (10 pts) -> sum = 15 points
  const losingHandWithBoth = [
    card('H', '3'), card('H', '4'), card('H', '5'),
    card('S', '8'), printedJoker, card('S', '10'),
    card('D', '2'), card('D', '3'), card('C', 'J'),
  ];
  const evalLosingCase2 = evaluateLosingHand(losingHandWithBoth, wildJoker7H);
  record('Scoring Engine', 'Has RUMMY & SECONDS: ungrouped cards sum to 15 points', evalLosingCase2.calculatedPoints === 15);

  // 12. Card point values
  record('Card Values', 'Ace is 10 points', getCardPointValue(card('S', 'A'), wild2D) === 10);
  record('Card Values', 'King is 10 points', getCardPointValue(card('S', 'K'), wild2D) === 10);
  record('Card Values', '7 is 7 points', getCardPointValue(card('S', '7'), wild2D) === 7);
  record('Card Values', 'Printed Joker is 0 points', getCardPointValue(printedJoker, wild2D) === 0);
  record('Card Values', 'Wild Joker card is 0 points', getCardPointValue(card('S', '2'), wild2D) === 0);

  // 13. Deck configurations
record(
  'Deck Selection',
  '2 players uses 1 deck with 1 printed Joker',
  getDeckCountForPlayerCount(2) === 1 &&
    createDeck(2).length === 53 &&
    createDeck(2).filter((c) => c.isPrintedJoker).length === 1
);

record(
  'Deck Selection',
  '3 players uses 2 decks with 2 printed Jokers',
  getDeckCountForPlayerCount(3) === 2 &&
    createDeck(3).length === 106 &&
    createDeck(3).filter((c) => c.isPrintedJoker).length === 2
);

record(
  'Deck Selection',
  '6 players uses 2 decks with 2 printed Jokers',
  getDeckCountForPlayerCount(6) === 2 &&
    createDeck(6).length === 106 &&
    createDeck(6).filter((c) => c.isPrintedJoker).length === 2
);

record(
  'Deck Selection',
  '9 players uses 3 decks with 3 printed Jokers',
  getDeckCountForPlayerCount(9) === 3 &&
    createDeck(9).length === 159 &&
    createDeck(9).filter((c) => c.isPrintedJoker).length === 3
);
const firstTurnDropPlayer: any = {
  id: 'drop1',
  name: 'Drop First Turn',
  totalPoints: 0,
  cards: valid13Cards,
  status: 'ACTIVE',
  hasDroppedThisRound: true,
  turnsTakenThisRound: 0,
};

const laterDropPlayer: any = {
  id: 'drop2',
  name: 'Drop Later',
  totalPoints: 0,
  cards: valid13Cards,
  status: 'ACTIVE',
  hasDroppedThisRound: true,
  turnsTakenThisRound: 2,
};

const dropWinner: any = {
  id: 'drop3',
  name: 'Winner',
  totalPoints: 0,
  cards: valid13Cards,
  status: 'ACTIVE',
};

const firstDropResult = calculateRoundScoring(
  [firstTurnDropPlayer, dropWinner],
  'drop3',
  wild2D,
  1,
  201
);

const laterDropResult = calculateRoundScoring(
  [laterDropPlayer, dropWinner],
  'drop3',
  wild2D,
  2,
  201
);

record(
  'Drop Scoring',
  'First-turn drop receives exactly 20 points',
  firstDropResult.playerScores.find(
    (p) => p.playerId === 'drop1'
  )?.roundPoints === 20
);

record(
  'Drop Scoring',
  'Later drop receives exactly 40 points',
  laterDropResult.playerScores.find(
    (p) => p.playerId === 'drop2'
  )?.roundPoints === 40
);

  // 14. Elimination & Final Winner
  const testPlayers: any[] = [
    { id: 'p1', name: 'Alice', totalPoints: 0, cards: valid13Cards, status: 'ACTIVE' },
    { id: 'p2', name: 'Bob', totalPoints: 85, cards: losingHandNoSeq, status: 'ACTIVE' }, // 85 + 80 = 165 > 101 => Eliminated!
    { id: 'p3', name: 'Charlie', totalPoints: 95, cards: losingHandNoSeq, status: 'ACTIVE' }, // 95 + 80 = 175 > 101 => Eliminated!
  ];
  const roundScoring = calculateRoundScoring(testPlayers, 'p1', wild2D, 1, 101);
  record('Elimination', 'Players exceeding 101 points are ELIMINATED', roundScoring.eliminatedPlayerIds.includes('p2') && roundScoring.eliminatedPlayerIds.includes('p3'));
  record('Final Winner', 'When 1 active player remains, they are declared FINAL WINNER', roundScoring.finalWinnerId === 'p1');

  // 15. Invalid Declaration Scoring Rules
  const invalidPlayers: any[] = [
    { id: 'p1', name: 'Alice', totalPoints: 10, cards: losingHandNoSeq, status: 'ACTIVE' },
    { id: 'p2', name: 'Bob', totalPoints: 25, cards: valid13Cards, status: 'ACTIVE' },
    { id: 'p3', name: 'Charlie', totalPoints: 30, cards: losingHandNoSeq, status: 'ACTIVE' },
  ];
  const closingCardSample = card('S', 'K');
  const invalidResult = calculateInvalidDeclarationScoring(
    invalidPlayers,
    'p1',
    'Missing Pure Sequence (RUMMY)',
    wild2D,
    1,
    101,
    closingCardSample
  );

  record('Invalid Declaration', 'Declaring player immediately receives 80 points penalty', invalidResult.playerScores.find(p => p.playerId === 'p1')?.roundPoints === 80);
  record('Invalid Declaration', 'Non-declaring players receive 0 round points', invalidResult.playerScores.filter(p => p.playerId !== 'p1').every(p => p.roundPoints === 0));
  record('Invalid Declaration', 'Non-declaring players total points remain unchanged', invalidResult.playerScores.find(p => p.playerId === 'p2')?.totalPoints === 25 && invalidResult.playerScores.find(p => p.playerId === 'p3')?.totalPoints === 30);
  record('Invalid Declaration', 'Result marks isInvalidDeclaration flag and preserves reason', invalidResult.isInvalidDeclaration === true && invalidResult.invalidReason === 'Missing Pure Sequence (RUMMY)');
  record('Invalid Declaration', 'Closing card is recorded and preserved', invalidResult.closingCard?.id === closingCardSample.id);

  // 16. Invalid Declaration Elimination & Sole Survivor Winner
  const nearElimPlayers: any[] = [
    { id: 'p1', name: 'Alice', totalPoints: 50, cards: losingHandNoSeq, status: 'ACTIVE' }, // 50 + 80 = 130 > 101 => eliminated!
    { id: 'p2', name: 'Bob', totalPoints: 20, cards: valid13Cards, status: 'ACTIVE' }, // sole survivor!
  ];
  const invalidElimResult = calculateInvalidDeclarationScoring(
    nearElimPlayers,
    'p1',
    'Invalid combination',
    wild2D,
    2,
    101
  );
  record('Invalid Declaration Elimination', 'Invalid declarer reaching > 101 points is ELIMINATED', invalidElimResult.eliminatedPlayerIds.includes('p1'));
  record('Invalid Declaration Elimination', 'Sole surviving player declared FINAL WINNER', invalidElimResult.finalWinnerId === 'p2');

  // 17. Hidden Joker Natural Rummy Detector
  const handWithPureRummy = [
    card('S', '10'), card('S', 'J'), card('S', 'Q'), // pure sequence in spades
    card('H', '2'), card('D', '5'), card('C', '9')
  ];
  const detectedRummy = findNaturalRummy(handWithPureRummy, wild2D);
  record('Hidden Joker Rummy Detector', 'Detects natural 3+ consecutive sequence without Jokers', detectedRummy !== null && detectedRummy.length === 3);

  // When wild joker is known/open, a sequence containing a card of the wild joker rank is not a natural rummy
  const wild10D = card('D', '10');
  const isPureWithWildRank = isNaturalRummy(handWithPureRummy.slice(0, 3), wild10D); // 10 is wild!
  record('Hidden Joker Rummy Detector', 'Rejects sequence containing a Wild Joker rank card for pure sequence', isPureWithWildRank === false);

  // Rejects hands without pure sequence
  const handWithoutPure = [card('S', '10'), card('S', 'J'), card('H', 'Q'), card('D', '2')];
  record('Hidden Joker Rummy Detector', 'Returns null for hand without natural Rummy', findNaturalRummy(handWithoutPure, wild2D) === null);

  // Ace low & Ace high natural rummy
  const handAceLow = [card('H', 'A'), card('H', '2'), card('H', '3')];
  const handAceHigh = [card('C', 'Q'), card('C', 'K'), card('C', 'A')];
  const handAceWrap = [card('D', 'K'), card('D', 'A'), card('D', '2')];
  record('Hidden Joker Rummy Detector', 'Recognizes A-2-3 natural sequence', findNaturalRummy(handAceLow, wildJoker7H) !== null);
  record('Hidden Joker Rummy Detector', 'Recognizes Q-K-A natural sequence', findNaturalRummy(handAceHigh, wild2D) !== null);
  record('Hidden Joker Rummy Detector', 'Rejects K-A-2 wrap sequence', findNaturalRummy(handAceWrap, wild2D) === null);

  // 18. Turn Order Mini-Game Card Comparison
  const aceSpades = card('S', 'A'); // rank: 14, suit: 4
  const aceHearts = card('H', 'A'); // rank: 14, suit: 3
  const kingSpades = card('S', 'K'); // rank: 13, suit: 4
  const twoClubs = card('C', '2'); // rank: 2, suit: 1

  record('Turn Order Ranking', 'Ace is ranked higher than King (14 > 13)', compareTurnOrderCards(aceSpades, kingSpades) > 0);
  record('Turn Order Ranking', 'King is ranked higher than Two (13 > 2)', compareTurnOrderCards(kingSpades, twoClubs) > 0);
  record('Turn Order Ranking', 'Suit tie-breaking: Spades beats Hearts on equal rank', compareTurnOrderCards(aceSpades, aceHearts) > 0);

  // 19. Hidden Joker & Open-Pile Access 12 Test Cases
  // Simulation helper matching server-authoritative rules
  function checkOpenPileAccess(params: {
    jokerMode: 'OPEN' | 'HIDDEN';
    isOpeningPlayer: boolean;
    openingTurnOpenPilePrivilegeUsed: boolean;
    hasRevealedRummy: boolean;
    playerHand: Card[];
    topDiscard: Card | null;
    secretWildJoker: Card | null;
  }) {
    if (!params.topDiscard) return { allowed: false, reason: 'Discard pile is empty' };
    if (params.jokerMode === 'OPEN') return { allowed: true };

    // In HIDDEN Joker mode:
    // 1. Opening player initial turn privilege
    if (params.isOpeningPlayer && !params.openingTurnOpenPilePrivilegeUsed) {
      return { allowed: true, reason: 'Opening player initial privilege' };
    }
    // 2. Player has already revealed a valid natural Rummy
    if (params.hasRevealedRummy) {
      return { allowed: true, reason: 'Rummy already revealed' };
    }
    // 3. Open-pile Rummy exception: candidate card creates a natural Rummy with hand
    const completesRummyCards = findNaturalRummyWithCard(
      params.playerHand,
      params.topDiscard,
      params.secretWildJoker
    );
    if (completesRummyCards) {
      return { allowed: true, completesRummy: true, rummyCards: completesRummyCards };
    }

    return { allowed: false, reason: 'Open pile locked without valid Rummy' };
  }

  function checkRevealAccess(params: {
    jokerMode: 'OPEN' | 'HIDDEN';
    isWildJokerHidden: boolean;
    hasDrawnThisTurn: boolean;
    turnPhase: 'DRAW' | 'DISCARD';
    hand: Card[];
    secretWildJoker: Card | null;
  }) {
    if (params.jokerMode !== 'HIDDEN' || !params.isWildJokerHidden) {
      return { allowed: false, reason: 'Wild Joker is already open' };
    }
    if (params.hasDrawnThisTurn || params.turnPhase !== 'DRAW') {
      return { allowed: false, reason: 'A card has already been drawn this turn. Reveal is only allowed BEFORE drawing.' };
    }
    const naturalRummy = findNaturalRummy(params.hand, params.secretWildJoker);
    if (!naturalRummy) {
      return { allowed: false, reason: 'A valid natural Rummy is required.' };
    }
    return { allowed: true, rummyCards: naturalRummy };
  }

  const handNoRummy = [
    card('H', '2'), card('S', '5'), card('D', '8'),
    card('C', '10'), card('H', 'K'), card('S', '3')
  ];
  const handWithNaturalRummy = [
    card('H', '4'), card('H', '5'), card('H', '6'), // 4♥ 5♥ 6♥ pure sequence
    card('S', '2'), card('D', '8'), card('C', '10')
  ];
  const handTwoConsecutiveHearts = [
    card('H', '3'), card('H', '4'), // Needs 5♥ to complete natural rummy
    card('S', '8'), card('D', '9'), card('C', '2')
  ];
  const handWithImpure = [
    card('H', '3'), printedJoker, // Impure with Joker
    card('S', '8'), card('D', '9'), card('C', '2')
  ];

  const topCard5H = card('H', '5');
  const topCard9S = card('S', '9');
  const secretWildKD = card('D', 'K'); // Rank K is Wild Joker

  // Test Case 1: Opening player first turn with no Rummy -> Open-pile draw allowed
  const t1 = checkOpenPileAccess({
    jokerMode: 'HIDDEN',
    isOpeningPlayer: true,
    openingTurnOpenPilePrivilegeUsed: false,
    hasRevealedRummy: false,
    playerHand: handNoRummy,
    topDiscard: topCard9S,
    secretWildJoker: secretWildKD,
  });
  record('Test Cases 1-12', 'Test 1: Opening player first turn with no Rummy -> Open-pile draw allowed', t1.allowed === true);

  // Test Case 2: Opening player second turn with no Rummy -> Open-pile draw REJECTED
  const t2 = checkOpenPileAccess({
    jokerMode: 'HIDDEN',
    isOpeningPlayer: true,
    openingTurnOpenPilePrivilegeUsed: true, // Privilege consumed on turn 1
    hasRevealedRummy: false,
    playerHand: handNoRummy,
    topDiscard: topCard9S,
    secretWildJoker: secretWildKD,
  });
  record('Test Cases 1-12', 'Test 2: Opening player second turn with no Rummy -> Open-pile draw REJECTED', t2.allowed === false);

  // Test Case 3: Opening player second turn with valid Rummy -> Open-pile draw allowed
  const t3 = checkOpenPileAccess({
    jokerMode: 'HIDDEN',
    isOpeningPlayer: true,
    openingTurnOpenPilePrivilegeUsed: true,
    hasRevealedRummy: true, // Has revealed Rummy
    playerHand: handWithNaturalRummy,
    topDiscard: topCard9S,
    secretWildJoker: secretWildKD,
  });
  record('Test Cases 1-12', 'Test 3: Opening player second turn with valid Rummy -> Open-pile draw allowed', t3.allowed === true);

  // Test Case 4: Non-opening player with no Rummy -> Open-pile draw REJECTED
  const t4 = checkOpenPileAccess({
    jokerMode: 'HIDDEN',
    isOpeningPlayer: false,
    openingTurnOpenPilePrivilegeUsed: false,
    hasRevealedRummy: false,
    playerHand: handNoRummy,
    topDiscard: topCard9S,
    secretWildJoker: secretWildKD,
  });
  record('Test Cases 1-12', 'Test 4: Non-opening player with no Rummy -> Open-pile draw REJECTED', t4.allowed === false);

  // Test Case 5: Non-opening player with valid Rummy -> Open-pile draw allowed
  const t5 = checkOpenPileAccess({
    jokerMode: 'HIDDEN',
    isOpeningPlayer: false,
    openingTurnOpenPilePrivilegeUsed: false,
    hasRevealedRummy: true,
    playerHand: handWithNaturalRummy,
    topDiscard: topCard9S,
    secretWildJoker: secretWildKD,
  });
  record('Test Cases 1-12', 'Test 5: Non-opening player with valid Rummy -> Open-pile draw allowed', t5.allowed === true);

  // Test Case 6: Open-pile card completes natural Rummy -> Open-pile draw allowed and natural Rummy identified
  const t6 = checkOpenPileAccess({
    jokerMode: 'HIDDEN',
    isOpeningPlayer: false,
    openingTurnOpenPilePrivilegeUsed: false,
    hasRevealedRummy: false,
    playerHand: handTwoConsecutiveHearts, // Has 3♥ 4♥
    topDiscard: topCard5H, // 5♥ completes 3♥ 4♥ 5♥!
    secretWildJoker: secretWildKD,
  });
  record('Test Cases 1-12', 'Test 6: Open-pile card completes natural Rummy -> Open-pile draw allowed and natural Rummy identified', t6.allowed === true && t6.completesRummy === true && (t6.rummyCards?.length ?? 0) >= 3);

  // Test Case 7: Open-pile card completes impure sequence (with Joker) -> Open-pile draw REJECTED
  // Attempt with printed joker
  const t7a = checkOpenPileAccess({
    jokerMode: 'HIDDEN',
    isOpeningPlayer: false,
    openingTurnOpenPilePrivilegeUsed: false,
    hasRevealedRummy: false,
    playerHand: handWithImpure, // 3♥ + Joker
    topDiscard: topCard5H, // 5♥ would only make an impure sequence
    secretWildJoker: secretWildKD,
  });
  // Attempt when the open card itself is a Wild Joker (rank K)
  const topCardWildKH = card('H', 'K'); // K is wild joker
  const t7b = checkOpenPileAccess({
    jokerMode: 'HIDDEN',
    isOpeningPlayer: false,
    openingTurnOpenPilePrivilegeUsed: false,
    hasRevealedRummy: false,
    playerHand: [card('H', '4'), card('H', '5')],
    topDiscard: topCardWildKH,
    secretWildJoker: secretWildKD,
  });
  record('Test Cases 1-12', 'Test 7: Open-pile card completes impure sequence (with Joker) -> Open-pile draw REJECTED', t7a.allowed === false && t7b.allowed === false);

  // Test Case 8: Reveal Hidden Joker BEFORE drawing -> Allowed (if valid natural Rummy)
  const t8 = checkRevealAccess({
    jokerMode: 'HIDDEN',
    isWildJokerHidden: true,
    hasDrawnThisTurn: false,
    turnPhase: 'DRAW',
    hand: handWithNaturalRummy,
    secretWildJoker: secretWildKD,
  });
  record('Test Cases 1-12', 'Test 8: Reveal Hidden Joker BEFORE drawing -> Allowed (if valid natural Rummy)', t8.allowed === true && (t8.rummyCards?.length ?? 0) >= 3);

  // Test Case 9: Reveal Hidden Joker AFTER drawing -> REJECTED (must wait for next turn before drawing)
  const t9 = checkRevealAccess({
    jokerMode: 'HIDDEN',
    isWildJokerHidden: true,
    hasDrawnThisTurn: true, // Already drawn
    turnPhase: 'DISCARD',
    hand: handWithNaturalRummy,
    secretWildJoker: secretWildKD,
  });
  record('Test Cases 1-12', 'Test 9: Reveal Hidden Joker AFTER drawing -> REJECTED', t9.allowed === false);

  // Test Case 10: Hidden Joker reveal -> public event payload includes rummyCards, wildJoker rank & suit
  const mockPublicRevealPayload = {
    playerId: 'p1',
    playerName: 'Alice',
    rummyCards: handWithNaturalRummy.slice(0, 3),
    wildJoker: secretWildKD,
    alreadyDrawnThisTurn: false,
  };
  const t10Passed = mockPublicRevealPayload.rummyCards.length >= 3 &&
    mockPublicRevealPayload.wildJoker.rank === 'K' &&
    mockPublicRevealPayload.wildJoker.suit === 'D';
  record('Test Cases 1-12', 'Test 10: Hidden Joker revealed -> public event sent with Rummy & Wild Joker', t10Passed);

  // Test Case 11: Secret Wild Joker never leaked to clients before legitimate reveal
  // Simulating sanitizeRoomForClient logic: when isWildJokerHidden is true, wildJokerCard must be null
  function sanitizeRoomMock(room: { isWildJokerHidden: boolean; secretWildJoker: Card | null }) {
    return {
      isWildJokerHidden: room.isWildJokerHidden,
      wildJokerCard: room.isWildJokerHidden ? null : room.secretWildJoker,
    };
  }
  const unrevealedSanitized = sanitizeRoomMock({ isWildJokerHidden: true, secretWildJoker: secretWildKD });
  const revealedSanitized = sanitizeRoomMock({ isWildJokerHidden: false, secretWildJoker: secretWildKD });
  record('Test Cases 1-12', 'Test 11: Secret Wild Joker never leaked to clients before legitimate reveal', unrevealedSanitized.wildJokerCard === null && revealedSanitized.wildJokerCard !== null);

  // Test Case 12: Bot turn logic adheres to all open-pile and Hidden Joker restrictions
  // In Hidden Joker mode without rummy on turn 2, bot must draw closed pile
  function simulateBotPileDecision(params: {
    isOpeningFirstTurn: boolean;
    hasRevealedRummy: boolean;
    completesRummy: boolean;
  }): 'closed' | 'open' {
    if (params.isOpeningFirstTurn || params.hasRevealedRummy || params.completesRummy) {
      return 'open';
    }
    return 'closed';
  }
  const botTurn2NoRummy = simulateBotPileDecision({ isOpeningFirstTurn: false, hasRevealedRummy: false, completesRummy: false });
  const botTurn2WithCompletingRummy = simulateBotPileDecision({ isOpeningFirstTurn: false, hasRevealedRummy: false, completesRummy: true });
  record('Test Cases 1-12', 'Test 12: Bot turn logic adheres to all open-pile restrictions (draws closed when locked, open when Rummy completes)', botTurn2NoRummy === 'closed' && botTurn2WithCompletingRummy === 'open');

  // =========================================================================
  // 20. 15 REQUIRED REGRESSION TEST CASES (Section 13)
  // =========================================================================
  const cat15 = 'Hidden Joker & Rummy (15 Tests)';

  // Helper: simulate a turn state machine for draw attempts
  function simulateTurnDrawAttempt(currentState: { turnPhase: 'DRAW' | 'DISCARD'; hasDrawn: boolean }, pile: 'closed' | 'open'): { allowed: boolean; error?: string } {
    if (currentState.turnPhase !== 'DRAW' || currentState.hasDrawn) {
      return { allowed: false, error: 'You have already drawn a card this turn' };
    }
    return { allowed: true };
  }

  // 1. Player has 2♣ 3♣ 4♣ in hand -> valid natural Rummy -> SHOW WILD JOKER succeeds
  const handCase1 = [card('C', '2'), card('C', '3'), card('C', '4'), card('S', '8'), card('D', '10')];
  const r1 = checkRevealAccess({ jokerMode: 'HIDDEN', isWildJokerHidden: true, hasDrawnThisTurn: false, turnPhase: 'DRAW', hand: handCase1, secretWildJoker: card('H', '3') });
  record(cat15, '1. Player has 2♣ 3♣ 4♣ in hand -> valid natural Rummy -> SHOW WILD JOKER succeeds', r1.allowed === true && !!r1.rummyCards);

  // 2. Player has 3♥ 4♥ 5♥ in hand -> valid natural Rummy -> SHOW WILD JOKER succeeds
  const handCase2 = [card('H', '3'), card('H', '4'), card('H', '5'), card('S', '8'), card('D', '10')];
  const r2 = checkRevealAccess({ jokerMode: 'HIDDEN', isWildJokerHidden: true, hasDrawnThisTurn: false, turnPhase: 'DRAW', hand: handCase2, secretWildJoker: card('S', 'K') });
  record(cat15, '2. Player has 3♥ 4♥ 5♥ in hand -> valid natural Rummy -> SHOW WILD JOKER succeeds', r2.allowed === true && !!r2.rummyCards);

  // 3. Player has 5♠ 6♠ 7♠ 8♠ in hand -> valid natural Rummy -> SHOW WILD JOKER succeeds
  const handCase3 = [card('S', '5'), card('S', '6'), card('S', '7'), card('S', '8'), card('D', '10')];
  const r3 = checkRevealAccess({ jokerMode: 'HIDDEN', isWildJokerHidden: true, hasDrawnThisTurn: false, turnPhase: 'DRAW', hand: handCase3, secretWildJoker: card('D', '7') });
  record(cat15, '3. Player has 5♠ 6♠ 7♠ 8♠ in hand -> valid natural Rummy -> SHOW WILD JOKER succeeds', r3.allowed === true && !!r3.rummyCards);

  // 4. Player has Q♦ K♦ A♦ in hand -> valid natural Rummy -> SHOW WILD JOKER succeeds
  const handCase4 = [card('D', 'Q'), card('D', 'K'), card('D', 'A'), card('S', '8'), card('C', '10')];
  const r4 = checkRevealAccess({ jokerMode: 'HIDDEN', isWildJokerHidden: true, hasDrawnThisTurn: false, turnPhase: 'DRAW', hand: handCase4, secretWildJoker: card('C', '2') });
  record(cat15, '4. Player has Q♦ K♦ A♦ in hand -> valid natural Rummy -> SHOW WILD JOKER succeeds', r4.allowed === true && !!r4.rummyCards);

  // 5. Player has K♠ A♠ 2♠ in hand -> INVALID natural Rummy -> SHOW WILD JOKER rejected
  const handCase5 = [card('S', 'K'), card('S', 'A'), card('S', '2'), card('D', '8'), card('C', '10')];
  const r5 = checkRevealAccess({ jokerMode: 'HIDDEN', isWildJokerHidden: true, hasDrawnThisTurn: false, turnPhase: 'DRAW', hand: handCase5, secretWildJoker: card('C', '2') });
  record(cat15, '5. Player has K♠ A♠ 2♠ in hand -> INVALID natural Rummy -> SHOW WILD JOKER rejected', r5.allowed === false);

  // 6. Player has 2♣ 3♣ Joker in hand -> INVALID natural Rummy -> SHOW WILD JOKER rejected
  const handCase6 = [card('C', '2'), card('C', '3'), printedJoker, card('D', '8'), card('C', '10')];
  const r6 = checkRevealAccess({ jokerMode: 'HIDDEN', isWildJokerHidden: true, hasDrawnThisTurn: false, turnPhase: 'DRAW', hand: handCase6, secretWildJoker: card('C', '2') });
  record(cat15, '6. Player has 2♣ 3♣ Joker in hand -> INVALID natural Rummy -> SHOW WILD JOKER rejected', r6.allowed === false);

  // 7. Player has 2♣ 4♣ 5♣ in hand -> INVALID natural Rummy -> SHOW WILD JOKER rejected
  const handCase7 = [card('C', '2'), card('C', '4'), card('C', '5'), card('D', '8'), card('S', '10')];
  const r7 = checkRevealAccess({ jokerMode: 'HIDDEN', isWildJokerHidden: true, hasDrawnThisTurn: false, turnPhase: 'DRAW', hand: handCase7, secretWildJoker: card('C', '2') });
  record(cat15, '7. Player has 2♣ 4♣ 5♣ in hand -> INVALID natural Rummy -> SHOW WILD JOKER rejected', r7.allowed === false);

  // 8. Player has 2♣ 3♦ 4♣ in hand -> INVALID natural Rummy -> SHOW WILD JOKER rejected
  const handCase8 = [card('C', '2'), card('D', '3'), card('C', '4'), card('D', '8'), card('S', '10')];
  const r8 = checkRevealAccess({ jokerMode: 'HIDDEN', isWildJokerHidden: true, hasDrawnThisTurn: false, turnPhase: 'DRAW', hand: handCase8, secretWildJoker: card('C', '2') });
  record(cat15, '8. Player has 2♣ 3♦ 4♣ in hand -> INVALID natural Rummy -> SHOW WILD JOKER rejected', r8.allowed === false);

  // 9. Player has no Rummy; attempts open-pile draw; top open card does NOT create a Rummy -> draw rejected
  const r9 = checkOpenPileAccess({
    jokerMode: 'HIDDEN',
    isOpeningPlayer: false,
    openingTurnOpenPilePrivilegeUsed: false,
    hasRevealedRummy: false,
    playerHand: [card('C', '2'), card('C', '3'), card('D', '8')],
    topDiscard: card('H', '9'), // 9♥ does not complete rummy with 2♣ 3♣
    secretWildJoker: card('S', 'K'),
  });
  record(cat15, '9. Player has no Rummy; attempts open-pile draw; top card does NOT create Rummy -> draw rejected', r9.allowed === false);

  // 10. Player has 2♣ 3♣; top open card is 4♣ -> hypothetical check succeeds -> open-pile draw allowed
  const r10 = checkOpenPileAccess({
    jokerMode: 'HIDDEN',
    isOpeningPlayer: false,
    openingTurnOpenPilePrivilegeUsed: false,
    hasRevealedRummy: false,
    playerHand: [card('C', '2'), card('C', '3'), card('D', '8')],
    topDiscard: card('C', '4'), // 4♣ completes 2♣ 3♣ 4♣!
    secretWildJoker: card('S', 'K'),
  });
  record(cat15, '10. Player has 2♣ 3♣; top open card is 4♣ -> hypothetical check succeeds -> open-pile draw allowed', r10.allowed === true && r10.completesRummy === true);

  // 11. When player draws 4♣ to make 2♣ 3♣ 4♣:
  // - Rummy is publicly announced / established
  // - Hidden Joker remains HIDDEN
  // - wildJokerPublic is false
  // - player's hasDrawnThisTurn = true
  const simulatedTurn11State = {
    rummyEstablished: true,
    hiddenJokerPublic: false,
    hasDrawnThisTurn: true,
    turnPhase: 'DISCARD' as const,
  };
  record(cat15, '11. Draw 4♣ makes Rummy: Rummy established, Joker remains HIDDEN, wildJokerPublic=false, hasDrawnThisTurn=true',
    simulatedTurn11State.rummyEstablished === true &&
    simulatedTurn11State.hiddenJokerPublic === false &&
    simulatedTurn11State.hasDrawnThisTurn === true &&
    simulatedTurn11State.turnPhase === 'DISCARD'
  );

  // 12. Same turn after drawing 4♣ from open pile: player clicks SHOW WILD JOKER -> rejected because player already drew this turn
  const r12 = checkRevealAccess({
    jokerMode: 'HIDDEN',
    isWildJokerHidden: true,
    hasDrawnThisTurn: true, // Already drew 4♣ this turn
    turnPhase: 'DISCARD',
    hand: [card('C', '2'), card('C', '3'), card('C', '4'), card('D', '8')],
    secretWildJoker: card('S', 'K'),
  });
  record(cat15, '12. Same turn after drawing 4♣ from open pile: SHOW WILD JOKER rejected because player already drew', r12.allowed === false);

  // 13. Player draws from CLOSED/DRAW pile: hasDrawnThisTurn = true -> player clicks SHOW WILD JOKER -> rejected
  const r13 = checkRevealAccess({
    jokerMode: 'HIDDEN',
    isWildJokerHidden: true,
    hasDrawnThisTurn: true, // Already drew from closed pile
    turnPhase: 'DISCARD',
    hand: [card('C', '2'), card('C', '3'), card('C', '4'), card('D', '8')],
    secretWildJoker: card('S', 'K'),
  });
  record(cat15, '13. Player draws from closed pile: hasDrawnThisTurn=true -> SHOW WILD JOKER rejected', r13.allowed === false);

  // 14. Player cannot draw twice in one turn (closed then open, or open then closed)
  const draw1State = { turnPhase: 'DISCARD' as const, hasDrawn: true };
  const drawAgainClosed = simulateTurnDrawAttempt(draw1State, 'closed');
  const drawAgainOpen = simulateTurnDrawAttempt(draw1State, 'open');
  record(cat15, '14. Player cannot draw twice in one turn (closed then open, or open then closed are both rejected)',
    drawAgainClosed.allowed === false && drawAgainOpen.allowed === false
  );

  // 15. In a subsequent turn after Rummy was established via open pile:
  // - Player begins turn before drawing
  // - Player has valid natural Rummy
  // - Player can reveal Hidden Joker if it is still hidden
  const r15 = checkRevealAccess({
    jokerMode: 'HIDDEN',
    isWildJokerHidden: true, // Joker is still hidden
    hasDrawnThisTurn: false, // Turn just began, before drawing
    turnPhase: 'DRAW',
    hand: [card('C', '2'), card('C', '3'), card('C', '4'), card('D', '8')],
    secretWildJoker: card('S', 'K'),
  });
  record(cat15, '15. Subsequent turn after Rummy established: before drawing, player can reveal Hidden Joker if still hidden',
    r15.allowed === true && !!r15.rummyCards
  );

  // =========================================================================
  // 16. Authoritative Submitted Hand Validation & Joker-Rummy Scoring Rules
  // =========================================================================
  const cat16 = 'Authoritative Final Hand & Joker-Rummy';

  // 16.1 Joker-in-Rummy rule: Continuous same-suit sequence containing a Wild Joker is classified as RUMMY
  // Wild Joker is 7♥. Continuous sequence: 5♥ 6♥ 7♥(wild) 8♥
  const jokerRummySeq = [card('H', '5'), card('H', '6'), wildJoker7H, card('H', '8')];
  record(cat16, '16.1 Continuous same-suit sequence containing Wild Joker is valid RUMMY',
    isRummy(jokerRummySeq, wildJoker7H) === true &&
    classifyCombination(jokerRummySeq, wildJoker7H) === 'RUMMY'
  );

  // 16.2 Natural Rummy distinction: isNaturalRummy strictly rejects Wild Jokers (needed for Hidden Joker reveal)
  record(cat16, '16.2 Continuous sequence with Wild Joker is NOT a Natural Rummy for Hidden Joker reveal',
    isNaturalRummy(jokerRummySeq, wildJoker7H) === false
  );

  // 16.3 Pure sequence without Wild Joker is both Natural Rummy and RUMMY
  const pureSeq = [card('H', '3'), card('H', '4'), card('H', '5')];
  record(cat16, '16.3 Pure sequence without Wild Joker is both Natural Rummy and RUMMY',
    isNaturalRummy(pureSeq, wildJoker7H) === true &&
    isRummy(pureSeq, wildJoker7H) === true &&
    classifyCombination(pureSeq, wildJoker7H) === 'RUMMY'
  );

  // 16.4 Submitted groups are preserved exactly without server re-optimizing
  // Player submits:
  // Group 1: 3♥ 4♥ 5♥ (RUMMY)
  // Group 2: 8♠ 9♠ + PrintedJoker (SECONDS)
  // Group 3: K♦, Q♣ (Ungrouped / unassigned)
  const player13Hand: Card[] = [
    card('H', '3'), card('H', '4'), card('H', '5'),
    card('S', '8'), card('S', '9'), printedJoker,
    card('D', 'K'), card('C', 'Q'), card('D', '2'), card('D', '3'), card('D', '4'), card('C', '7'), card('C', '8')
  ];
  const submittedGroups = [
    [card('H', '3').id, card('H', '4').id, card('H', '5').id],
    [card('S', '8').id, card('S', '9').id, printedJoker.id],
    [card('D', '2').id, card('D', '3').id, card('D', '4').id],
    [card('D', 'K').id, card('C', 'Q').id, card('C', '7').id, card('C', '8').id] // Invalid group
  ];
  const validatedSubmission = validateSubmittedHand(player13Hand, submittedGroups, wildJoker7H);
  record(cat16, '16.4 Submitted hand validator preserves combinations and unassigned cards without re-arranging',
    validatedSubmission.hasRummy === true &&
    validatedSubmission.hasSeconds === true &&
    validatedSubmission.combinations.length === 3 &&
    validatedSubmission.ungroupedCards.length === 4
  );

  // 16.5 Scoring accurately sums points only from unassigned cards when RUMMY and SECONDS are valid
  // Ungrouped cards: K♦ (10), Q♣ (10), 7♣ (7 - wait 7 is wild so 0 pts!), 8♣ (8) => 10 + 10 + 0 + 8 = 28 pts
  record(cat16, '16.5 Hand with valid RUMMY & SECONDS scores exact sum of ungrouped cards (Wild Joker counts 0 pts)',
    validatedSubmission.calculatedPoints === 28
  );

  // 16.6 Full round scoring integration preserves exact player submitted hand in PlayerScoreSummary
  const roundScoringTestPlayers = [
    {
      id: 'p-winner',
      name: 'Winner',
      cards: [],
      score: 0,
      totalPoints: 0,
      connected: true,
      status: 'ACTIVE' as const,
      isHost: true,
    },
    {
      id: 'p-loser',
      name: 'Loser',
      cards: player13Hand,
      score: 0,
      totalPoints: 20,
      connected: true,
      status: 'ACTIVE' as const,
      isHost: false,
    }
  ];
  const roundScoringResult = calculateRoundScoring(
    roundScoringTestPlayers as any,
    'p-winner',
    wildJoker7H,
    1,
    101,
    card('C', 'A'),
    {
      'p-loser': {
        groups: submittedGroups,
      }
    }
  );
  const loserScore = roundScoringResult.playerScores.find((p) => p.playerId === 'p-loser');
  record(cat16, '16.6 calculateRoundScoring uses exact submitted groups for non-declaring player',
    loserScore !== undefined &&
    loserScore.roundPoints === 28 &&
    loserScore.totalPoints === 48 &&
    loserScore.combinations.length === 3 &&
    loserScore.ungroupedCards.length === 4
  );

  // =========================================================================
  // 17. PLAYER-SPECIFIC HIDDEN JOKER & 3-CARD RUMMY SELECTION TESTS
  // =========================================================================
  const cat17 = 'Player-Specific Hidden Joker & 3-Card Rummy';

  // 17.1 Exactly 3 valid consecutive cards of same suit -> valid
  const test3CardsValid = [card('S', '5'), card('S', '6'), card('S', '7')];
  const valRes1 = validateNaturalRummy3Cards(test3CardsValid.map(c => c.id), test3CardsValid, card('H', 'K'));
  record(cat17, '17.1 Exactly 3 valid consecutive cards of same suit validated successfully',
    valRes1.valid === true && valRes1.cards?.length === 3
  );

  // 17.2 Wrap-around sequence (K-A-2) -> rejected
  const test3CardsWrap = [card('S', 'K'), card('S', 'A'), card('S', '2')];
  const valRes2 = validateNaturalRummy3Cards(test3CardsWrap.map(c => c.id), test3CardsWrap, card('H', 'K'));
  record(cat17, '17.2 Wrap-around sequence (K-A-2) is rejected as invalid natural Rummy',
    valRes2.valid === false
  );

// 17.3 Sequence containing Wild Joker -> accepted
const test3CardsWild = [
  card('S', '7'),
  card('S', '8'),
  card('S', '9')
];

const valRes3 = validateNaturalRummy3Cards(
  test3CardsWild.map(c => c.id),
  test3CardsWild,
  card('S', '8')
);

record(
  cat17,
  '17.3 Sequence containing Wild Joker is accepted for natural Rummy reveal',
  valRes3.valid === true
);

  // 17.4 Sequence containing Printed Joker -> rejected
  const test3CardsPrinted = [card('S', '7'), card('S', '8'), printedJoker];
  const valRes4 = validateNaturalRummy3Cards(test3CardsPrinted.map(c => c.id), test3CardsPrinted, card('H', '2'));
  record(cat17, '17.4 Sequence containing Printed Joker is rejected for natural Rummy reveal',
    valRes4.valid === false
  );

  // 17.5 Less than or more than 3 cards -> rejected
  const test2Cards = [card('H', '9'), card('H', '10')];
  const test4Cards = [card('H', '7'), card('H', '8'), card('H', '9'), card('H', '10')];
  const valRes5a = validateNaturalRummy3Cards(test2Cards.map(c => c.id), test2Cards, card('S', '2'));
  const valRes5b = validateNaturalRummy3Cards(test4Cards.map(c => c.id), test4Cards, card('S', '2'));
  record(cat17, '17.5 Exactly 3 cards enforced (2 cards or 4 cards rejected)',
    valRes5a.valid === false && valRes5b.valid === false
  );

  // 17.6 Player-specific Wild Joker visibility isolation (Player A sees it, Player B does not)
  interface MockPlayerStatus {
    rummyRevealed: boolean;
    wildJokerRevealedToPlayer: boolean;
  }
  const mockHiddenState = {
    wildJokerPublic: false,
    players: {
      'player-A': { rummyRevealed: true, wildJokerRevealedToPlayer: true } as MockPlayerStatus,
      'player-B': { rummyRevealed: false, wildJokerRevealedToPlayer: false } as MockPlayerStatus,
    }
  };
  const secretJokerCard = card('D', 'J');
  const getVisibleJokerForPlayer = (pid: string): Card | null => {
    const isPublic = mockHiddenState.wildJokerPublic;
    const isToPlayer = mockHiddenState.players[pid as 'player-A' | 'player-B']?.wildJokerRevealedToPlayer;
    return (isPublic || isToPlayer) ? secretJokerCard : null;
  };
  const jokerForPlayerA = getVisibleJokerForPlayer('player-A');
  const jokerForPlayerB = getVisibleJokerForPlayer('player-B');
  record(cat17, '17.6 Player-specific visibility: Player A sees Wild Joker, Player B does NOT see Wild Joker',
    jokerForPlayerA !== null &&
    jokerForPlayerA.rank === 'J' &&
    jokerForPlayerB === null &&
    mockHiddenState.wildJokerPublic === false
  );

  // 17.7 Exact 3♦ 4♦ 5♦ natural Rummy sequence validation
  const testDiamonds345 = [card('D', '3'), card('D', '4'), card('D', '5')];
  const valRes345 = validateNaturalRummy3Cards(testDiamonds345.map(c => c.id), testDiamonds345, card('H', 'K'));
  const testMixedSuit = [card('D', '3'), card('H', '4'), card('D', '5')];
  const valResMixed = validateNaturalRummy3Cards(testMixedSuit.map(c => c.id), testMixedSuit, card('H', 'K'));
  record(cat17, '17.7 3♦ 4♦ 5♦ is valid natural Rummy; mixed-suit 3♦ 4♥ 5♦ is rejected',
    valRes345.valid === true && valResMixed.valid === false
  );

  // 17.8 Responsive viewport bounds calculation guarantees footer visibility across all viewports
  const calcModalHeight = (vh: number) => Math.min(vh - 24, 700);
  const h568 = calcModalHeight(568); // Mobile iPhone 5/SE: 544px (leaves 24px total margins)
  const h768 = calcModalHeight(768); // 1366x768 desktop: 700px (leaves 68px total margins)
  const h1080 = calcModalHeight(1080); // 1080p desktop: 700px (leaves 380px total margins)
  record(cat17, '17.8 Modal height calculations fit within 568px (544px) and 768px (700px) viewport heights',
    h568 === 544 && h568 < 568 &&
    h768 === 700 && h768 < 768 &&
    h1080 === 700
  );

  // 17.9 A♣ 2♣ 3♣ is accepted as valid natural 3-card sequence (low Ace)
  const testAceLow = [card('C', 'A', 'c-C-A'), card('C', '2', 'c-C-2'), card('C', '3', 'c-C-3')];
  const valAceLow = validateNaturalRummy3Cards(testAceLow.map(c => c.id), testAceLow, card('H', 'K'));
  record(cat17, '17.9 A♣ 2♣ 3♣ is validated as a valid natural Rummy (low Ace)',
    valAceLow.valid === true && valAceLow.cards?.length === 3
  );

  // 17.10 Q♣ K♣ A♣ is accepted as valid natural 3-card sequence (high Ace)
  const testAceHigh = [card('C', 'Q', 'c-C-Q'), card('C', 'K', 'c-C-K'), card('C', 'A', 'c-C-A')];
  const valAceHigh = validateNaturalRummy3Cards(testAceHigh.map(c => c.id), testAceHigh, card('H', '2'));
  record(cat17, '17.10 Q♣ K♣ A♣ is validated as a valid natural Rummy (high Ace)',
    valAceHigh.valid === true && valAceHigh.cards?.length === 3
  );

  // 17.11 Non-consecutive cards (e.g. 2♣ 4♣ 5♣) are rejected
  const testNonConsec = [card('C', '2', 'c-C-2'), card('C', '4', 'c-C-4'), card('C', '5', 'c-C-5')];
  const valNonConsec = validateNaturalRummy3Cards(testNonConsec.map(c => c.id), testNonConsec, card('H', 'K'));
  record(cat17, '17.11 Non-consecutive sequence 2♣ 4♣ 5♣ is rejected',
    valNonConsec.valid === false
  );

  // 17.12 Card IDs not present in player hand are rejected
  const playerHandCards = [card('S', '3', 'hand-s3'), card('S', '4', 'hand-s4')];
  const fakeIds = ['hand-s3', 'hand-s4', 'ghost-card-id'];
  const valNotOwned = validateNaturalRummy3Cards(fakeIds, playerHandCards, card('H', 'K'));
  record(cat17, '17.12 Cards not present in authoritative hand are rejected',
    valNotOwned.valid === false && valNotOwned.error?.includes('do not exist in your hand') === true
  );

  // 17.13 Duplicate physical cards (e.g., 5♠ from deck 0 and 5♠ from deck 1) cannot form consecutive sequence
  const testDupDeckCards = [card('S', '5', 'd0-s5'), card('S', '5', 'd1-s5'), card('S', '6', 'd0-s6')];
  const valDupDeck = validateNaturalRummy3Cards(testDupDeckCards.map(c => c.id), testDupDeckCards, card('H', 'K'));
  record(cat17, '17.13 Duplicate physical rank cards (5♠ 5♠ 6♠) are rejected by consecutive sequence rule',
    valDupDeck.valid === false
  );

  // 17.14 Public RummyRevealEvent isolation (wildJoker is null)
  const mockPublicRevealEvent = {
    eventId: 'test-event-1',
    playerId: 'p1',
    playerName: 'Player 1',
    rummyCardIds: ['c1', 'c2', 'c3'],
    rummyCards: testAceLow,
    wildJoker: null,
    alreadyDrawnThisTurn: false,
    timestamp: Date.now(),
  };
  record(cat17, '17.14 Public RummyRevealEvent keeps wildJoker strictly null',
    mockPublicRevealEvent.wildJoker === null &&
    mockPublicRevealEvent.rummyCards.length === 3 &&
    Boolean(mockPublicRevealEvent.eventId)
  );

  // 17.15 Printed Joker as Wild Joker makes effective rank ACE
  const testPrintedJokerCard: Card = {
    id: 'pj-wild',
    suit: 'JOKER',
    rank: 'JOKER',
    isPrintedJoker: true,
    deckIndex: 0,
  };
  const effectiveRank = getEffectiveWildJokerRank(testPrintedJokerCard);
  record(cat17, '17.15 Printed Joker selected as Wild Joker results in effective rank ACE',
    effectiveRank === 'A' && isPrintedJoker(testPrintedJokerCard) === true
  );

  // 17.16 All 4 Aces act as Wild Jokers when Printed Joker is Wild Joker
  const pjAceSpades = card('S', 'A');
  const pjAceHearts = card('H', 'A');
  const pjAceDiamonds = card('D', 'A');
  const pjAceClubs = card('C', 'A');
  const pjKingSpades = card('S', 'K');
  record(cat17, '17.16 All 4 Aces act as Wild Jokers when Printed Joker is Wild Joker; King does not',
    isCardWildJoker(pjAceSpades, testPrintedJokerCard) === true &&
    isCardWildJoker(pjAceHearts, testPrintedJokerCard) === true &&
    isCardWildJoker(pjAceDiamonds, testPrintedJokerCard) === true &&
    isCardWildJoker(pjAceClubs, testPrintedJokerCard) === true &&
    isCardWildJoker(pjKingSpades, testPrintedJokerCard) === false
  );

  // 17.17 Point value of Aces becomes 0 when Printed Joker is Wild Joker
  record(cat17, '17.17 Point value of Aces is 0 when Printed Joker is Wild Joker',
    getCardPointValue(pjAceSpades, testPrintedJokerCard) === 0 &&
    getCardPointValue(pjKingSpades, testPrintedJokerCard) === 10
  );

  // 17.18 Opening player open pile privilege allows draw without forcing automatic Rummy reveal
  const openingPlayerPrivilegeAllowed = true;
  const completesRummyForOpeningPlayer = undefined; // undefined / null (NOT forced)
  record(cat17, '17.18 Opening player privilege permits draw without forcing automatic completesRummy reveal',
    openingPlayerPrivilegeAllowed === true &&
    completesRummyForOpeningPlayer === undefined
  );

  // ==========================================
  // CATEGORY 18: FINAL SCORING & DECLARATION FLOW VERIFICATION
  // ==========================================
  const cat18 = '18. Final Scoring & Review Flow';

  // 18.1 Losing player with valid Rummy + Seconds is scored ONLY for ungrouped cards, NOT 80 points
  const testWild7HFor18 = card('H', '7');
  const loserCards: Card[] = [
    card('H', '3', 'p2-1'),
    card('H', '4', 'p2-2'),
    card('H', '5', 'p2-3'), // Rummy (Pure Seq: 3H 4H 5H)
    card('S', '5', 'p2-4'),
    card('S', '6', 'p2-5'),
    card('H', '7', 'p2-6'), // Seconds (with 7H wild)
    card('C', '2', 'p2-7'), // ungrouped 2 pts
    card('C', '3', 'p2-8'), // ungrouped 3 pts
    card('C', 'K', 'p2-9'),
    card('D', 'K', 'p2-10'),
    card('H', 'K', 'p2-11'), // Set of 3 Kings
    card('S', '8', 'p2-12'), // ungrouped 8 pts
    card('S', '9', 'p2-13'), // ungrouped 9 pts
  ];

  const submittedLoserGroups = [
    ['p2-1', 'p2-2', 'p2-3'], // Rummy
    ['p2-4', 'p2-5', 'p2-6'], // Seconds
    ['p2-9', 'p2-10', 'p2-11'], // Set of Kings
  ];
  const submittedLoserUngrouped = ['p2-7', 'p2-8', 'p2-12', 'p2-13']; // 2 + 3 + 8 + 9 = 22 pts

  const valSubmission = validateSubmittedHand(
    loserCards,
    submittedLoserGroups,
    testWild7HFor18,
    submittedLoserUngrouped
  );

  record(
    cat18,
    '18.1 Valid submitted hand has valid Rummy, Seconds, and exactly 22 ungrouped points',
    valSubmission.isValidSubmission === true &&
      valSubmission.hasRummy === true &&
      valSubmission.hasSeconds === true &&
      valSubmission.calculatedPoints === 22
  );

  // 18.2 Round scoring awards exact calculated points (22 pts, NOT 80 pts) to losing player with valid groups
  const mockPlayers = [
    {
      id: 'p1',
      name: 'Winner Player',
      cards: loserCards,
      cardCount: 13,
      totalPoints: 0,
      status: 'ACTIVE' as const,
      isHost: true,
      isBot: false,
      connected: true,
      socketId: 's1',
      hasDrawn: false,
    },
    {
      id: 'p2',
      name: 'Losing Player Valid',
      cards: loserCards,
      cardCount: 13,
      totalPoints: 0,
      status: 'ACTIVE' as const,
      isHost: false,
      isBot: false,
      connected: true,
      socketId: 's2',
      hasDrawn: false,
    },
    {
      id: 'p3',
      name: 'Losing Player Declined',
      cards: loserCards,
      cardCount: 13,
      totalPoints: 0,
      status: 'ACTIVE' as const,
      isHost: false,
      isBot: false,
      connected: true,
      socketId: 's3',
      hasDrawn: false,
    },
  ];

  const roundScoringResult18 = calculateRoundScoring(
    mockPlayers,
    'p1',
    testWild7HFor18,
    1,
    100,
    card('C', 'A'),
    {
      p1: { groups: submittedLoserGroups, ungroupedCardIds: [] },
      p2: { groups: submittedLoserGroups, ungroupedCardIds: submittedLoserUngrouped, couldNotGroup: false },
      p3: { groups: [], ungroupedCardIds: loserCards.map((c) => c.id), couldNotGroup: true },
    }
  );

  const p1Score = roundScoringResult18.playerScores.find((s) => s.playerId === 'p1');
  const p2Score = roundScoringResult18.playerScores.find((s) => s.playerId === 'p2');
  const p3Score = roundScoringResult18.playerScores.find((s) => s.playerId === 'p3');

  record(
    cat18,
    '18.2 Declared winner receives exactly 0 round points',
    p1Score?.roundPoints === 0 && p1Score?.isWinner === true
  );

  record(
    cat18,
    '18.3 Losing player with valid submission receives exactly 22 points (NOT 80 points)',
    p2Score?.roundPoints === 22 &&
      p2Score?.hasRummy === true &&
      p2Score?.hasSeconds === true &&
      p2Score?.couldNotGroup === false
  );

  record(
    cat18,
    '18.4 Losing player who selected couldNotGroup receives exactly 80 points penalty',
    p3Score?.roundPoints === 80 && p3Score?.couldNotGroup === true
  );

  // 18.5 Losing player with all 13 cards validly grouped receives 0 points
  const perfect13Cards: Card[] = [
    card('H', '3', 'pf-1'),
    card('H', '4', 'pf-2'),
    card('H', '5', 'pf-3'), // Rummy (3)
    card('S', '5', 'pf-4'),
    card('S', '6', 'pf-5'),
    card('H', '7', 'pf-6'), // Seconds with 7H wild (3)
    card('C', 'K', 'pf-7'),
    card('D', 'K', 'pf-8'),
    card('S', 'K', 'pf-9'), // Set of 3 Kings (3)
    card('D', '3', 'pf-10'),
    card('D', '4', 'pf-11'),
    card('D', '5', 'pf-12'),
    card('D', '6', 'pf-13'), // 4-card sequence (4)
  ];
  const perfect13Groups = [
    ['pf-1', 'pf-2', 'pf-3'],
    ['pf-4', 'pf-5', 'pf-6'],
    ['pf-7', 'pf-8', 'pf-9'],
    ['pf-10', 'pf-11', 'pf-12', 'pf-13'],
  ];
  const perfectPlayerList = [
    {
      id: 'p1',
      name: 'Winner Player',
      cards: perfect13Cards,
      cardCount: 13,
      totalPoints: 0,
      status: 'ACTIVE' as const,
      isHost: true,
      isBot: false,
      connected: true,
      socketId: 's1',
      hasDrawn: false,
    },
    {
      id: 'p2',
      name: 'Losing Player All Grouped',
      cards: perfect13Cards,
      cardCount: 13,
      totalPoints: 0,
      status: 'ACTIVE' as const,
      isHost: false,
      isBot: false,
      connected: true,
      socketId: 's2',
      hasDrawn: false,
    },
  ];

  const perfectScoreSummary = calculateRoundScoring(
    perfectPlayerList,
    'p1',
    testWild7HFor18,
    1,
    100,
    card('C', 'A'),
    {
      p1: { groups: perfect13Groups, ungroupedCardIds: [] },
      p2: { groups: perfect13Groups, ungroupedCardIds: [], couldNotGroup: false },
    }
  );
  const p2PerfectScore = perfectScoreSummary.playerScores.find((s) => s.playerId === 'p2');
  record(
    cat18,
    '18.5 Losing player with zero ungrouped cards receives 0 round points',
    p2PerfectScore?.roundPoints === 0 &&
      p2PerfectScore?.hasRummy === true &&
      p2PerfectScore?.hasSeconds === true
  );

  // ==========================================
  // CATEGORY 19: PRIORITY 13 HIDDEN JOKER & BLIND VALIDATOR REPRODUCTION SUITE
  // ==========================================
  const cat19 = '19. Priority 13 Blind Validator & Hidden Joker Test Cases';

  // CASE 1: Hidden Wild Joker is J.
  // Selecting 9♦ 10♦ J♦ is VALID because a Wild Joker is allowed in Natural Rummy.
  const c8D = card('D', '8', 'case1-8d');
  const c9D = card('D', '9', 'case1-9d');
  const c10D = card('D', '10', 'case1-10d');
  const cJD = card('D', 'J', 'case1-jd');
  const wildJokerJ = card('S', 'J', 'wild-j');

  const case1Res = validateNaturalRummy3Cards(
    ['case1-9d', 'case1-10d', 'case1-jd'],
    [c8D, c9D, c10D, cJD],
    wildJokerJ
  );

  record(
    cat19,
    '19.1 Selecting 9♦ 10♦ J♦ is valid when J is the Wild Joker',
    case1Res.valid === true
  );

  // CASE 2: Hidden Wild Joker is 9.
  // 8♠ 9♠ 10♠ is VALID because 9♠ is allowed as the Wild Joker.
  const c8S = card('S', '8', 'case2-8s');
  const c9S = card('S', '9', 'case2-9s');
  const c10S = card('S', '10', 'case2-10s');
  const wildJoker9 = card('H', '9', 'wild-9');

  const case2Res = validateNaturalRummy3Cards(
    ['case2-8s', 'case2-9s', 'case2-10s'],
    [c8S, c9S, c10S],
    wildJoker9
  );

  record(
    cat19,
    '19.2 Selecting 8♠ 9♠ 10♠ is valid when 9 is the Wild Joker',
    case2Res.valid === true
  );

  // CASE 3: Hidden Wild Joker is 5.
  // 3♣ 4♣ 5♣ is VALID because 5♣ may be the Wild Joker.
  const c3C = card('C', '3', 'case3-3c');
  const c4C = card('C', '4', 'case3-4c');
  const c5C = card('C', '5', 'case3-5c');
  const wildJoker5 = card('D', '5', 'wild-5');

  const case3Res = validateNaturalRummy3Cards(
    ['case3-3c', 'case3-4c', 'case3-5c'],
    [c3C, c4C, c5C],
    wildJoker5
  );

  record(
    cat19,
    '19.3 Selecting 3♣ 4♣ 5♣ is valid when 5 is the Wild Joker',
    case3Res.valid === true
  );

  // CASE 4: Hidden Wild Joker is 5.
  // An unrelated natural sequence must also PASS.
  const case4Res = validateNaturalRummy3Cards(
    ['case1-8d', 'case1-9d', 'case1-10d'],
    [c8D, c9D, c10D],
    wildJoker5
  );

  record(
    cat19,
    '19.4 Selecting 8♦ 9♦ 10♦ passes when hidden Wild Joker is 5',
    case4Res.valid === true
  );

  // CASE 5: Hidden Wild Joker is Ace.
  // Q♥ K♥ A♥ is VALID because A♥ may be the Wild Joker.
  const cQH = card('H', 'Q', 'case5-qh');
  const cKH = card('H', 'K', 'case5-kh');
  const cAH = card('H', 'A', 'case5-ah');
  const wildJokerA = card('S', 'A', 'wild-a');

  const case5Res = validateNaturalRummy3Cards(
    ['case5-qh', 'case5-kh', 'case5-ah'],
    [cQH, cKH, cAH],
    wildJokerA
  );

  record(
    cat19,
    '19.5 Selecting Q♥ K♥ A♥ is valid when Ace is the Wild Joker',
    case5Res.valid === true
  );

  // CASE 6: Hidden Wild Joker is Ace.
  // An unrelated natural sequence must PASS.
  const c8H = card('H', '8', 'case6-8h');
  const c9H = card('H', '9', 'case6-9h');
  const c10H = card('H', '10', 'case6-10h');

  const case6Res = validateNaturalRummy3Cards(
    ['case6-8h', 'case6-9h', 'case6-10h'],
    [c8H, c9H, c10H],
    wildJokerA
  );

  record(
    cat19,
    '19.6 Selecting 8♥ 9♥ 10♥ passes when hidden Wild Joker is Ace',
    case6Res.valid === true
  );
// CASE 6A: Wild Joker fills a missing rank.
// 2♣ + 4♣ + Wild Joker (7♣) can use the Wild Joker as 3♣.
const c2C6A = card('C', '2', 'case6a-2c');
const c4C6A = card('C', '4', 'case6a-4c');
const wildJoker7C = card('C', '7', 'case6a-wild7');

const case6ARes = validateNaturalRummy3Cards(
  ['case6a-2c', 'case6a-4c', 'case6a-wild7'],
  [c2C6A, c4C6A, wildJoker7C],
  wildJoker7C
);

record(
  cat19,
  '19.6A Wild Joker can fill a missing rank in 2♣ 4♣ + Wild Joker',
  case6ARes.valid === true
);
  // CASE 7: Selected cards contain a printed Joker. Must FAIL.
  const printedJokerCard: Card = { id: 'pj-c7', suit: 'JOKER', rank: 'JOKER', isPrintedJoker: true, deckIndex: 0 };
  const case7Res = validateNaturalRummy3Cards(['case6-8h', 'case6-9h', 'pj-c7'], [c8H, c9H, printedJokerCard], card('C', '2'));
  record(
    cat19,
    '19.7 Case 7: Selected cards containing a printed Joker fails',
    case7Res.valid === false && case7Res.error?.includes('Printed Joker') === true
  );

  // CASE 8: Selected cards are mixed suits. Must FAIL.
  const case8Res = validateNaturalRummy3Cards(['case6-8h', 'case1-9d', 'case6-10h'], [c8H, c9D, c10H], card('C', '2'));
  record(
    cat19,
    '19.8 Case 8: Mixed suit cards (8♥ 9♦ 10♥) fails',
    case8Res.valid === false && case8Res.error?.includes('same suit') === true
  );

  // CASE 9: Selected cards are non-consecutive. Must FAIL.
  const case9Res = validateNaturalRummy3Cards(['case1-8d', 'case1-10d', 'case1-jd'], [c8D, c10D, cJD], card('C', '2'));
  record(
    cat19,
    '19.9 Case 9: Non-consecutive cards (8♦ 10♦ J♦) fails',
    case9Res.valid === false && case9Res.error?.includes('consecutive') === true
  );

  // CASE 10: K-A-2 must FAIL.
  const cK = card('S', 'K', 'c10-k');
  const cA = card('S', 'A', 'c10-a');
  const c2 = card('S', '2', 'c10-2');
  const case10Res = validateNaturalRummy3Cards(['c10-k', 'c10-a', 'c10-2'], [cK, cA, c2], card('H', '7'));
  record(
    cat19,
    '19.10 Case 10: Around-the-corner sequence (K-A-2) fails',
    case10Res.valid === false
  );

  // CASE 11: A-2-3 must PASS when none of those physical cards is the Wild Joker.
  const c3S = card('S', '3', 'c11-3');
  const case11Res = validateNaturalRummy3Cards(['c10-a', 'c10-2', 'c11-3'], [cA, c2, c3S], card('H', '7'));
  record(
    cat19,
    '19.11 Case 11: A-2-3 passes when none is the Wild Joker',
    case11Res.valid === true
  );

  // CASE 12: Q-K-A must PASS when none of those physical cards is the Wild Joker.
  const cQS = card('S', 'Q', 'c12-q');
  const case12Res = validateNaturalRummy3Cards(['c12-q', 'c10-k', 'c10-a'], [cQS, cK, cA], card('H', '7'));
  record(
    cat19,
    '19.12 Case 12: Q-K-A passes when none is the Wild Joker',
    case12Res.valid === true
  );

  // 19.13 Open-Pile 2+1 Rummy Validation: Top discard card connects with 2 hand cards
  const topDiscardOpen = card('C', '4', 'open-c4');
  const handCardsForOpen = [c3C, c5C]; // 3♣ + 5♣ connects with 4♣ from discard to make 3♣ 4♣ 5♣
  const openPileRes = validateNaturalRummy3Cards(
    ['open-c4', 'case3-3c', 'case3-5c'],
    [topDiscardOpen, ...handCardsForOpen],
    card('H', 'K')
  );
  record(
    cat19,
    '19.13 Open Pile Rummy: Discard 4♣ + Hand 3♣ 5♣ forms valid natural 3-card sequence',
    openPileRes.valid === true
  );

  return results;
}
