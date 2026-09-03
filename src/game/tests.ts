import { Card } from './types';
import { isRummy, isSeconds, isDuplicateSet, classifyCombination } from './combinationValidator';
import { evaluate13CardHand, evaluateLosingHand } from './handEvaluator';
import { calculateRoundScoring, calculateInvalidDeclarationScoring } from './scoring';
import { createDeck, getDeckCountForPlayerCount } from './deck';
import { getCardPointValue, isCardWildJoker } from './rules';
import { findNaturalRummy } from './rummyDetector';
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
  record('Deck Selection', '2 players uses 1 deck (54 cards)', getDeckCountForPlayerCount(2) === 1 && createDeck(2).length === 54);
  record('Deck Selection', '3 players uses 1 deck (54 cards)', getDeckCountForPlayerCount(3) === 1 && createDeck(3).length === 54);
  record('Deck Selection', '4 players uses 2 decks (108 cards)', getDeckCountForPlayerCount(4) === 2 && createDeck(4).length === 108);
  record('Deck Selection', '6 players uses 2 decks (108 cards)', getDeckCountForPlayerCount(6) === 2 && createDeck(6).length === 108);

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

  // If wild joker card rank matches one of the cards in sequence, it cannot be natural rummy
  const wild10D = card('D', '10');
  const detectedWithWildRank = findNaturalRummy(handWithPureRummy, wild10D); // 10 is wild!
  record('Hidden Joker Rummy Detector', 'Rejects sequence containing a Wild Joker rank card', detectedWithWildRank === null);

  // Rejects hands without pure sequence
  const handWithoutPure = [card('S', '10'), card('S', 'J'), card('H', 'Q'), card('D', '2')];
  record('Hidden Joker Rummy Detector', 'Returns null for hand without natural Rummy', findNaturalRummy(handWithoutPure, wild2D) === null);

  // Ace low & Ace high natural rummy
  const handAceLow = [card('H', 'A'), card('H', '2'), card('H', '3')];
  const handAceHigh = [card('C', 'Q'), card('C', 'K'), card('C', 'A')];
  const handAceWrap = [card('D', 'K'), card('D', 'A'), card('D', '2')];
  record('Hidden Joker Rummy Detector', 'Recognizes A-2-3 natural sequence', findNaturalRummy(handAceLow, wild2D) !== null);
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

  return results;
}
