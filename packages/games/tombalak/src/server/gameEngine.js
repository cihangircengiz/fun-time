import crypto from 'node:crypto';
import { CARD_COLORS, DEFAULT_SETTINGS, SURPRISE_TASKS, normalizePlayerKey } from '../shared/constants.js';
import { getNumberRhyme, getNumberWord, validateCardGrid } from '../shared/rhymes.js';

function createId(prefix = 'id') {
  return `${prefix}_${crypto.randomBytes(5).toString('hex')}`;
}

export function shuffleBag() {
  const arr = Array.from({ length: 90 }, (_, i) => i + 1);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function emptyWinners() {
  return {
    cinko1: null,
    cinko2: null,
    tombala: null,
  };
}

function emptyNightLedger() {
  return {
    rounds: [],
    createdAt: Date.now(),
  };
}

function emptyRoundTracking() {
  return {
    activeTotems: [],
    roundOneAwayKeys: [],
    announcedOneAwayCardIds: [],
    announcedTulumWatch: false,
    announcedColdStreak: false,
    announcedCinkoTension: { cinko1: false, cinko2: false },
    lastCommentaryDrawIndex: -10,
  };
}

const PARTY_STAT_FIELDS = [
  'reactionsSent',
  'snowballsThrown',
  'nearMisses',
  'totemsCalled',
  'totemHits',
  'oracleHits',
  'tulumCount',
  'cinkoWins',
  'tombalaWins',
  'photosShared',
  'surpriseTasksHit',
];

export function createInitialState() {
  return {
    roundNumber: 1,
    phase: 'lobby', // lobby | playing | celebrating | finished
    settings: structuredClone(DEFAULT_SETTINGS),
    selectedIp: null,
    players: [],
    cards: [],
    bag: [],
    drawnNumbers: [],
    currentNumber: null,
    currentWord: '',
    currentRhyme: '',
    currentRhymeIsAi: false,
    aiRhymes: {},
    winners: emptyWinners(),
    pendingCelebration: null,
    finishedSummary: null,
    nightLedger: emptyNightLedger(),
    partyStats: { byPlayer: {} },
    surpriseEvent: null,
    roundPredictions: {},
    oracleHolders: [],
    lastRoundOracleWinners: [],
    ...emptyRoundTracking(),
    isTulum: false,
    autoDrawActive: false,
    updatedAt: Date.now(),
  };
}

export function hydrateState(saved) {
  const base = createInitialState();
  if (!saved || typeof saved !== 'object') return base;
  return {
    ...base,
    ...saved,
    settings: {
      ...base.settings,
      ...(saved.settings || {}),
      split: {
        ...base.settings.split,
        ...(saved.settings?.split || {}),
      },
    },
    winners: {
      ...emptyWinners(),
      ...(saved.winners || {}),
    },
    players: Array.isArray(saved.players)
      ? saved.players.map((p) => ({
          ...p,
          isBot: Boolean(p.isBot),
          nextRoundStatus: p.nextRoundStatus || (p.isBot ? 'keep' : 'pending'),
        }))
      : [],
    cards: Array.isArray(saved.cards) ? saved.cards : [],
    bag: Array.isArray(saved.bag) ? saved.bag : [],
    drawnNumbers: Array.isArray(saved.drawnNumbers) ? saved.drawnNumbers : [],
    finishedSummary: saved.finishedSummary || null,
    nightLedger: {
      rounds: Array.isArray(saved.nightLedger?.rounds) ? saved.nightLedger.rounds : [],
      createdAt: Number(saved.nightLedger?.createdAt) || Date.now(),
    },
    partyStats: {
      byPlayer:
        saved.partyStats?.byPlayer && typeof saved.partyStats.byPlayer === 'object'
          ? saved.partyStats.byPlayer
          : {},
    },
    surpriseEvent: saved.surpriseEvent && typeof saved.surpriseEvent === 'object' ? saved.surpriseEvent : null,
    roundPredictions:
      saved.roundPredictions && typeof saved.roundPredictions === 'object' ? saved.roundPredictions : {},
    oracleHolders: Array.isArray(saved.oracleHolders) ? saved.oracleHolders : [],
    lastRoundOracleWinners: Array.isArray(saved.lastRoundOracleWinners) ? saved.lastRoundOracleWinners : [],
    activeTotems: [],
    roundOneAwayKeys: Array.isArray(saved.roundOneAwayKeys) ? saved.roundOneAwayKeys : [],
    announcedOneAwayCardIds: Array.isArray(saved.announcedOneAwayCardIds) ? saved.announcedOneAwayCardIds : [],
    announcedTulumWatch: Boolean(saved.announcedTulumWatch),
    announcedColdStreak: Boolean(saved.announcedColdStreak),
    announcedCinkoTension: {
      cinko1: Boolean(saved.announcedCinkoTension?.cinko1),
      cinko2: Boolean(saved.announcedCinkoTension?.cinko2),
    },
    lastCommentaryDrawIndex: Number.isFinite(saved.lastCommentaryDrawIndex) ? saved.lastCommentaryDrawIndex : -10,
    aiRhymes: saved.aiRhymes && typeof saved.aiRhymes === 'object' ? saved.aiRhymes : {},
    currentRhymeIsAi: Boolean(saved.currentRhymeIsAi),
    autoDrawActive: false,
  };
}

function normalizeColor(color) {
  if (color && CARD_COLORS[color]) return color;
  return 'red';
}

export function computePot(state) {
  return Math.round(state.cards.length * Number(state.settings.cardPrice || 0) * 100) / 100;
}

export function computeTierAmount(pot, pct) {
  return Math.round((pot * (Number(pct || 0) / 100)) * 100) / 100;
}

export function computeSplitAmounts(totalTierAmount, count) {
  if (count <= 0) return [];
  const totalCents = Math.round(totalTierAmount * 100);
  const base = Math.floor(totalCents / count);
  const rem = totalCents - base * count;
  return Array.from({ length: count }, (_, i) => (base + (i < rem ? 1 : 0)) / 100);
}

export function getActiveTargetTier(state) {
  if (!state.winners.cinko1) return 'cinko1';
  if (!state.winners.cinko2) return 'cinko2';
  if (!state.winners.tombala) return 'tombala';
  return null;
}

export function computeCardProgress(card, drawnSet, activeTargetTier) {
  const rows = card.rows || [[], [], []];
  const rowMatchedCounts = [0, 0, 0];
  const rowMissing = [[], [], []];
  const matchedNumbers = [];

  let completedRows = 0;
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 9; c++) {
      const val = rows[r]?.[c];
      if (!Number.isInteger(val)) continue;
      if (drawnSet.has(val)) {
        rowMatchedCounts[r] += 1;
        matchedNumbers.push(val);
      } else {
        rowMissing[r].push(val);
      }
    }
    if (rowMatchedCounts[r] === 5) completedRows += 1;
  }

  const hotRows = [];
  for (let r = 0; r < 3; r++) {
    if (rowMatchedCounts[r] === 4) hotRows.push(r);
  }

  const totalMatched = matchedNumbers.length;
  let oneAwayFrom = null;
  let winningNumbersNeeded = [];

  if (activeTargetTier === 'cinko1' && completedRows === 0 && hotRows.length > 0) {
    oneAwayFrom = 'cinko1';
    winningNumbersNeeded = [...new Set(hotRows.flatMap((r) => rowMissing[r]))].sort((a, b) => a - b);
  } else if (activeTargetTier === 'cinko2' && completedRows === 1 && hotRows.length > 0) {
    oneAwayFrom = 'cinko2';
    winningNumbersNeeded = [...new Set(hotRows.flatMap((r) => rowMissing[r]))].sort((a, b) => a - b);
  } else if (activeTargetTier === 'tombala' && completedRows === 2 && totalMatched === 14) {
    oneAwayFrom = 'tombala';
    winningNumbersNeeded = [...new Set(rowMissing.flat())].sort((a, b) => a - b);
  } else if (activeTargetTier === 'tombala' && totalMatched === 14) {
    oneAwayFrom = 'tombala';
    winningNumbersNeeded = [...new Set(rowMissing.flat())].sort((a, b) => a - b);
  }

  return {
    totalMatched,
    completedRows,
    rowMatchedCounts,
    hotRows,
    matchedNumbers,
    oneAwayFrom,
    winningNumbersNeeded,
  };
}

export function getDuplicateCardIds(cards) {
  const byFp = new Map();
  for (const c of cards) {
    if (!c.fingerprint) continue;
    if (!byFp.has(c.fingerprint)) byFp.set(c.fingerprint, []);
    byFp.get(c.fingerprint).push(c.id);
  }
  const dupMap = {};
  for (const ids of byFp.values()) {
    if (ids.length > 1) {
      for (const id of ids) {
        dupMap[id] = ids.filter((other) => other !== id);
      }
    }
  }
  return dupMap;
}

export function computePayoutSummary(state) {
  const pot = computePot(state);
  const currency = state.settings.currency || 'TL';
  const playerMap = new Map(state.players.map((p) => [p.id, p]));
  const cardMap = new Map(state.cards.map((c) => [c.id, c]));

  const tiers = ['cinko1', 'cinko2', 'tombala'].map((tier) => {
    const label = tier === 'cinko1' ? '1. Çinko' : tier === 'cinko2' ? '2. Çinko' : 'Tombala';
    const pct = Number(state.settings.split[tier] || 0);
    const poolAmount = computeTierAmount(pot, pct);
    const record = state.winners[tier];
    return {
      tier,
      label,
      pct,
      poolAmount,
      claimed: Boolean(record),
      winningNumber: record?.number ?? null,
      entries: record?.entries || [],
    };
  });

  const byPlayer = new Map();
  for (const t of tiers) {
    for (const entry of t.entries) {
      const p = playerMap.get(entry.playerId);
      const card = cardMap.get(entry.cardId);
      if (!byPlayer.has(entry.playerId)) {
        byPlayer.set(entry.playerId, {
          playerId: entry.playerId,
          playerName: entry.playerName || p?.name || 'Oyuncu',
          totalWon: 0,
          wins: [],
        });
      }
      const agg = byPlayer.get(entry.playerId);
      agg.totalWon = Math.round((agg.totalWon + Number(entry.amount || 0)) * 100) / 100;
      agg.wins.push({
        tier: t.tier,
        label: t.label,
        cardId: entry.cardId,
        cardLabel: entry.cardLabel || card?.label || '',
        color: entry.color || card?.color || 'red',
        amount: entry.amount,
        number: t.winningNumber,
      });
    }
  }

  const payouts = Array.from(byPlayer.values()).sort((a, b) => b.totalWon - a.totalWon);

  return {
    pot,
    currency,
    cardCount: state.cards.length,
    cardPrice: state.settings.cardPrice,
    isTulum: Boolean(state.isTulum),
    tiers,
    payouts,
  };
}

export function recordCompletedRoundToLedger(state) {
  if (!state.nightLedger || !Array.isArray(state.nightLedger.rounds)) {
    state.nightLedger = emptyNightLedger();
  }

  const playerMap = new Map(state.players.map((p) => [p.id, p]));
  const cardPriceCents = Math.round(Number(state.settings.cardPrice || 0) * 100);
  const byKey = new Map();

  const ensureParticipant = (key, displayName) => {
    if (!byKey.has(key)) {
      byKey.set(key, {
        playerKey: key,
        playerName: displayName,
        cardCount: 0,
        spentCents: 0,
        wonCents: 0,
        netCents: 0,
      });
    } else {
      byKey.get(key).playerName = displayName;
    }
    return byKey.get(key);
  };

  for (const c of state.cards) {
    const displayName = playerMap.get(c.playerId)?.name || c.playerName || 'Oyuncu';
    const key = normalizePlayerKey(displayName) || c.playerId;
    const p = ensureParticipant(key, displayName);
    p.cardCount += 1;
    p.spentCents += cardPriceCents;
  }

  const winners = { cinko1: [], cinko2: [], tombala: [] };
  for (const tier of ['cinko1', 'cinko2', 'tombala']) {
    const entries = state.winners[tier]?.entries || [];
    for (const entry of entries) {
      const displayName = playerMap.get(entry.playerId)?.name || entry.playerName || 'Oyuncu';
      const key = normalizePlayerKey(displayName) || entry.playerId;
      const p = ensureParticipant(key, displayName);
      const amtCents = Math.round(Number(entry.amount || 0) * 100);
      p.wonCents += amtCents;
      winners[tier].push({
        playerKey: key,
        playerName: displayName,
        amount: amtCents / 100,
      });
    }
  }

  const participants = Array.from(byKey.values()).map((p) => ({
    ...p,
    netCents: p.wonCents - p.spentCents,
  }));

  const roundRecord = {
    id: createId('lr'),
    roundNumber: state.roundNumber,
    completedAt: Date.now(),
    cardPrice: Number(state.settings.cardPrice || 0),
    currency: state.settings.currency || 'TL',
    cardCount: state.cards.length,
    pot: computePot(state),
    isTulum: Boolean(state.isTulum),
    winners,
    participants,
  };

  state.nightLedger.rounds.push(roundRecord);
  return roundRecord;
}

function roundBalancesToStepCents(items, stepCents = 500) {
  const symRound = (c) => (c === 0 ? 0 : Math.sign(c) * Math.round(Math.abs(c) / stepCents) * stepCents);
  const q = items.map((it) => (it.exactNetCents === 0 ? 0 : symRound(it.exactNetCents)));
  let residual = q.reduce((acc, v) => acc + v, 0);
  let guard = items.length * 100 + 100;

  while (residual !== 0 && guard > 0) {
    guard -= 1;
    const delta = residual > 0 ? -stepCents : stepCents;
    let candidates = [];
    for (let i = 0; i < items.length; i++) {
      const exact = items[i].exactNetCents;
      if (exact === 0) continue;
      if ((exact > 0 && q[i] + delta >= 0) || (exact < 0 && q[i] + delta <= 0)) {
        candidates.push(i);
      }
    }
    if (candidates.length === 0) {
      for (let i = 0; i < items.length; i++) {
        if (items[i].exactNetCents !== 0) candidates.push(i);
      }
    }
    if (candidates.length === 0) break;

    candidates.sort((a, b) => {
      const errA = items[a].exactNetCents - q[a];
      const errB = items[b].exactNetCents - q[b];
      if (delta < 0) {
        if (errA !== errB) return errA - errB;
      } else {
        if (errA !== errB) return errB - errA;
      }
      return items[a].playerKey.localeCompare(items[b].playerKey, 'tr-TR');
    });

    const best = candidates[0];
    q[best] = q[best] + delta || 0;
    residual += delta;
  }

  return q.map((v) => v || 0);
}

export function computeSettlementTransfers(balances = []) {
  const debtors = [];
  const creditors = [];

  for (const b of balances) {
    const netCents = Number.isInteger(b.roundedNetCents)
      ? b.roundedNetCents
      : Math.round(Number(b.roundedNet || 0) * 100);
    if (netCents < 0) {
      debtors.push({
        playerKey: b.playerKey,
        playerName: b.playerName,
        remaining: -netCents,
      });
    } else if (netCents > 0) {
      creditors.push({
        playerKey: b.playerKey,
        playerName: b.playerName,
        remaining: netCents,
      });
    }
  }

  const transfers = [];
  const pushTransfer = (d, c, payCents) => {
    transfers.push({
      id: `${d.playerKey}__${c.playerKey}`,
      fromKey: d.playerKey,
      fromName: d.playerName,
      toKey: c.playerKey,
      toName: c.playerName,
      amount: payCents / 100,
    });
  };

  const sortByRemaining = (a, b) => {
    if (b.remaining !== a.remaining) return b.remaining - a.remaining;
    return a.playerKey.localeCompare(b.playerKey, 'tr-TR');
  };

  // Pass 1: exact-match elimination
  debtors.sort(sortByRemaining);
  creditors.sort(sortByRemaining);
  for (const d of debtors) {
    if (d.remaining <= 0) continue;
    const match = creditors.find((c) => c.remaining === d.remaining);
    if (match) {
      pushTransfer(d, match, d.remaining);
      d.remaining = 0;
      match.remaining = 0;
    }
  }

  // Pass 2: greedy largest debtor <-> largest creditor
  while (true) {
    const activeDebtors = debtors.filter((d) => d.remaining > 0).sort(sortByRemaining);
    const activeCreditors = creditors.filter((c) => c.remaining > 0).sort(sortByRemaining);
    if (activeDebtors.length === 0 || activeCreditors.length === 0) break;
    const d = activeDebtors[0];
    const c = activeCreditors[0];
    const pay = Math.min(d.remaining, c.remaining);
    pushTransfer(d, c, pay);
    d.remaining -= pay;
    c.remaining -= pay;
  }

  transfers.sort((a, b) => {
    if (b.amount !== a.amount) return b.amount - a.amount;
    return a.fromName.localeCompare(b.fromName, 'tr-TR');
  });

  return transfers;
}

export function computeNightLedgerSummary(nightLedger, currency = 'TL') {
  const rawRounds = Array.isArray(nightLedger?.rounds) ? nightLedger.rounds : [];
  const aggMap = new Map();
  let totalPotCents = 0;
  let totalCards = 0;

  for (const round of rawRounds) {
    totalPotCents += Math.round(Number(round.pot || 0) * 100);
    totalCards += Number(round.cardCount || 0);
    for (const p of round.participants || []) {
      const key = p.playerKey || normalizePlayerKey(p.playerName);
      if (!key) continue;
      if (!aggMap.has(key)) {
        aggMap.set(key, {
          playerKey: key,
          playerName: p.playerName || 'Oyuncu',
          roundsPlayed: 0,
          totalCards: 0,
          spentCents: 0,
          wonCents: 0,
          exactNetCents: 0,
        });
      }
      const agg = aggMap.get(key);
      agg.playerName = p.playerName || agg.playerName;
      agg.roundsPlayed += 1;
      agg.totalCards += Number(p.cardCount || 0);
      agg.spentCents += Number(p.spentCents ?? Math.round(Number(p.spent || 0) * 100));
      agg.wonCents += Number(p.wonCents ?? Math.round(Number(p.won || 0) * 100));
      agg.exactNetCents += Number(
        p.netCents ??
          ((p.wonCents ?? Math.round(Number(p.won || 0) * 100)) -
            (p.spentCents ?? Math.round(Number(p.spent || 0) * 100)))
      );
    }
  }

  const rawItems = Array.from(aggMap.values());
  const roundedCentsList = roundBalancesToStepCents(rawItems, 500);

  const balances = rawItems.map((it, idx) => {
    const roundedNetCents = roundedCentsList[idx];
    const exactNet = it.exactNetCents / 100;
    const roundedNet = roundedNetCents / 100;
    return {
      playerKey: it.playerKey,
      playerName: it.playerName,
      roundsPlayed: it.roundsPlayed,
      totalCards: it.totalCards,
      totalSpent: it.spentCents / 100,
      totalWon: it.wonCents / 100,
      exactNet,
      roundedNet,
      roundedNetCents,
      roundingDiff: Math.round((roundedNet - exactNet) * 100) / 100,
    };
  });

  balances.sort((a, b) => {
    if (b.roundedNet !== a.roundedNet) return b.roundedNet - a.roundedNet;
    if (b.exactNet !== a.exactNet) return b.exactNet - a.exactNet;
    return a.playerName.localeCompare(b.playerName, 'tr-TR');
  });

  const transfers = computeSettlementTransfers(balances);
  const publicBalances = balances.map(({ roundedNetCents: _r, ...rest }) => rest);
  const hasRoundingDiff = publicBalances.some((b) => Math.abs(b.roundingDiff) >= 0.01);

  const rounds = rawRounds
    .slice()
    .reverse()
    .map((r) => ({
      id: r.id,
      roundNumber: r.roundNumber,
      completedAt: r.completedAt,
      cardPrice: r.cardPrice,
      currency: r.currency || currency,
      cardCount: r.cardCount,
      pot: r.pot,
      isTulum: Boolean(r.isTulum),
      winners: r.winners || { cinko1: [], cinko2: [], tombala: [] },
      participants: (r.participants || []).map((p) => ({
        playerKey: p.playerKey,
        playerName: p.playerName,
        cardCount: p.cardCount,
        spent: (p.spentCents ?? Math.round(Number(p.spent || 0) * 100)) / 100,
        won: (p.wonCents ?? Math.round(Number(p.won || 0) * 100)) / 100,
        net: (p.netCents ?? Math.round(Number(p.net || 0) * 100)) / 100,
      })),
    }));

  return {
    currency,
    roundCount: rawRounds.length,
    totalPot: totalPotCents / 100,
    totalCards,
    roundingStep: 5,
    hasRoundingDiff,
    balances: publicBalances,
    transfers,
    rounds,
  };
}

export function deleteLedgerRound(state, roundId) {
  if (!state.nightLedger || !Array.isArray(state.nightLedger.rounds)) {
    throw new Error('Kasa kaydı bulunamadı.');
  }
  const idx = state.nightLedger.rounds.findIndex((r) => r.id === roundId);
  if (idx === -1) {
    throw new Error('Kasa kaydı bulunamadı.');
  }
  const [removed] = state.nightLedger.rounds.splice(idx, 1);
  state.updatedAt = Date.now();
  return removed;
}

export function resetNightLedger(state) {
  state.nightLedger = emptyNightLedger();
  state.partyStats = { byPlayer: {} };
  state.oracleHolders = [];
  state.lastRoundOracleWinners = [];
  state.updatedAt = Date.now();
  return state.nightLedger;
}

export function bumpPartyStat(state, playerName, field, delta = 1) {
  if (!PARTY_STAT_FIELDS.includes(field)) return null;
  const key = normalizePlayerKey(playerName);
  if (!key) return null;
  if (!state.partyStats || typeof state.partyStats.byPlayer !== 'object') {
    state.partyStats = { byPlayer: {} };
  }
  let rec = state.partyStats.byPlayer[key];
  if (!rec) {
    rec = { playerKey: key, playerName: String(playerName).trim() };
    for (const f of PARTY_STAT_FIELDS) rec[f] = 0;
    state.partyStats.byPlayer[key] = rec;
  }
  rec.playerName = String(playerName).trim() || rec.playerName;
  rec[field] = Number(rec[field] || 0) + Number(delta || 0);
  return rec;
}

function pickTop(list, scoreFn) {
  let best = null;
  let bestScore = 0;
  for (const item of list) {
    const score = Number(scoreFn(item) || 0);
    if (score > bestScore) {
      best = item;
      bestScore = score;
    }
  }
  return best ? { item: best, score: bestScore } : null;
}

export function computePartyAwards(state) {
  const currency = state.settings?.currency || 'TL';
  const ledger = computeNightLedgerSummary(state.nightLedger, currency);
  const stats = Object.values(state.partyStats?.byPlayer || {});
  const awards = [];

  const king = pickTop(ledger.balances, (b) => (b.exactNet > 0 ? b.exactNet : 0));
  if (king) {
    awards.push({
      id: 'king',
      emoji: '👑',
      title: 'Gecenin Kralı / Kraliçesi',
      winnerName: king.item.playerName,
      playerKey: king.item.playerKey,
      subtitle: 'Gece boyunca kasadan en çok kârla çıkan',
      statLabel: `+${Math.round(king.score * 100) / 100} ${currency}`,
    });
  }

  const sponsor = pickTop(ledger.balances, (b) => (b.exactNet < 0 ? -b.exactNet : 0));
  if (sponsor) {
    awards.push({
      id: 'sponsor',
      emoji: '💸',
      title: 'Kasanın Sponsoru',
      winnerName: sponsor.item.playerName,
      playerKey: sponsor.item.playerKey,
      subtitle: 'Masayı cömertçe finanse eden',
      statLabel: `-${Math.round(sponsor.score * 100) / 100} ${currency}`,
    });
  }

  const statAwards = [
    { id: 'tulum', emoji: '🔥', title: 'Tulum Efsanesi', field: (s) => s.tulumCount, subtitle: 'Aynı kartla çinko, çinko, tombala!', unit: 'tulum' },
    { id: 'nearmiss', emoji: '😭', title: '1 Kaldı Mağduru', field: (s) => s.nearMisses, subtitle: 'Tombalaya 1 kala elini kaptıran', unit: 'kez 1 kaldı' },
    { id: 'oracle', emoji: '🔮', title: 'Gecenin Kâhini', field: (s) => Number(s.oracleHits || 0) + Number(s.totemHits || 0), subtitle: 'Tahminleri ve totemleri tutan', unit: 'isabet' },
  ];
  for (const a of statAwards) {
    const top = pickTop(stats, a.field);
    if (top) {
      awards.push({
        id: a.id,
        emoji: a.emoji,
        title: a.title,
        winnerName: top.item.playerName,
        playerKey: top.item.playerKey,
        subtitle: a.subtitle,
        statLabel: `${top.score} ${a.unit}`,
      });
    }
  }

  const snow = pickTop(stats, (s) => s.snowballsThrown);
  if (snow) {
    awards.push({
      id: 'snowball',
      emoji: '❄️',
      title: 'Kartopu Canavarı',
      winnerName: snow.item.playerName,
      playerKey: snow.item.playerKey,
      subtitle: 'TV ekranını kartopuna boğan',
      statLabel: `${snow.score} kartopu`,
    });
  } else {
    const party = pickTop(stats, (s) => s.reactionsSent);
    if (party) {
      awards.push({
        id: 'party',
        emoji: '🎉',
        title: 'Parti Canavarı',
        winnerName: party.item.playerName,
        playerKey: party.item.playerKey,
        subtitle: 'En çok tepki gönderen neşe kaynağı',
        statLabel: `${party.score} tepki`,
      });
    }
  }

  const photo = pickTop(stats, (s) => s.photosShared);
  if (photo) {
    awards.push({
      id: 'photographer',
      emoji: '📸',
      title: 'Gecenin Fotoğrafçısı',
      winnerName: photo.item.playerName,
      playerKey: photo.item.playerKey,
      subtitle: 'Anı duvarını en çok süsleyen',
      statLabel: `${photo.score} fotoğraf`,
    });
  }

  return { awards };
}

export function callTotemNumber(state, playerId, number) {
  if (state.phase !== 'playing') {
    throw new Error('Totem sadece oyun sırasında çağırılabilir.');
  }
  const player = state.players.find((p) => p.id === playerId);
  if (!player) throw new Error('Oyuncu bulunamadı.');
  const num = Number(number);
  if (!Number.isInteger(num) || num < 1 || num > 90) {
    throw new Error('Geçersiz sayı.');
  }
  if (state.drawnNumbers.includes(num)) {
    throw new Error('Bu sayı zaten çekildi.');
  }
  if (!Array.isArray(state.activeTotems)) state.activeTotems = [];
  const totem = {
    id: createId('tm'),
    playerId: player.id,
    playerKey: normalizePlayerKey(player.name),
    playerName: player.name,
    number: num,
    drawIndex: state.drawnNumbers.length,
    timestamp: Date.now(),
  };
  state.activeTotems = state.activeTotems.filter((t) => t.playerId !== player.id);
  state.activeTotems.push(totem);
  bumpPartyStat(state, player.name, 'totemsCalled', 1);
  state.updatedAt = Date.now();
  return totem;
}

export function setOraclePrediction(state, playerId, targetKey) {
  if (state.phase !== 'lobby') {
    throw new Error('Kâhin tahmini sadece el başlamadan önce yapılabilir.');
  }
  const predictor = state.players.find((p) => p.id === playerId);
  if (!predictor) throw new Error('Oyuncu bulunamadı.');
  const wanted = normalizePlayerKey(targetKey);
  const activeIds = new Set(state.cards.map((c) => c.playerId));
  const target = state.players.find(
    (p) => activeIds.has(p.id) && normalizePlayerKey(p.name) === wanted
  );
  if (!target) throw new Error('Tahmin edilen oyuncu bu elde kartı olan biri olmalı.');
  const predictorKey = normalizePlayerKey(predictor.name);
  if (!state.roundPredictions || typeof state.roundPredictions !== 'object') state.roundPredictions = {};
  const prediction = {
    predictorKey,
    predictorName: predictor.name,
    targetKey: normalizePlayerKey(target.name),
    targetName: target.name,
  };
  state.roundPredictions[predictorKey] = prediction;
  state.updatedAt = Date.now();
  return prediction;
}

export function buildPublicState(state) {
  const drawnSet = new Set(state.drawnNumbers);
  const activeTargetTier = getActiveTargetTier(state);
  const duplicateMap = getDuplicateCardIds(state.cards);
  const playerMap = new Map(state.players.map((p) => [p.id, p]));
  const oracleSet = new Set(state.oracleHolders || []);

  const cards = state.cards.map((c) => {
    const owner = playerMap.get(c.playerId);
    const progress = computeCardProgress(c, drawnSet, activeTargetTier);
    const wonTiers = [];
    for (const t of ['cinko1', 'cinko2', 'tombala']) {
      if (state.winners[t]?.entries?.some((e) => e.cardId === c.id)) {
        wonTiers.push(t);
      }
    }
    return {
      ...c,
      playerName: owner?.name || c.playerName || 'Oyuncu',
      playerAvatar: owner?.avatar || c.playerAvatar || null,
      isBot: Boolean(owner?.isBot),
      isOracle: oracleSet.has(normalizePlayerKey(owner?.name || c.playerName)),
      progress,
      wonTiers,
      isDuplicate: Boolean(duplicateMap[c.id]),
    };
  });

  const pot = computePot(state);
  const tierPools = {
    cinko1: computeTierAmount(pot, state.settings.split.cinko1),
    cinko2: computeTierAmount(pot, state.settings.split.cinko2),
    tombala: computeTierAmount(pot, state.settings.split.tombala),
  };

  const nextRoundStats = {
    total: state.players.length,
    ready: state.players.filter((p) => p.nextRoundStatus === 'keep' || p.nextRoundStatus === 'ready').length,
    changing: state.players.filter((p) => p.nextRoundStatus === 'changing').length,
    pending: state.players.filter((p) => !p.nextRoundStatus || p.nextRoundStatus === 'pending').length,
  };

  return {
    roundNumber: state.roundNumber,
    phase: state.phase,
    settings: state.settings,
    selectedIp: state.selectedIp,
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar || null,
      connected: Boolean(p.connected),
      isBot: Boolean(p.isBot),
      isOracle: oracleSet.has(normalizePlayerKey(p.name)),
      cardCount: cards.filter((c) => c.playerId === p.id).length,
      nextRoundStatus: p.nextRoundStatus || (p.isBot ? 'keep' : 'pending'),
    })),
    botCount: state.players.filter((p) => p.isBot).length,
    nextRoundStats,
    cards,
    drawnNumbers: state.drawnNumbers,
    remainingCount: state.bag.length,
    currentNumber: state.currentNumber,
    currentWord: state.currentWord,
    currentRhyme: state.currentRhyme,
    currentRhymeIsAi: Boolean(state.currentRhymeIsAi),
    activeTargetTier,
    winners: state.winners,
    pendingCelebration: state.pendingCelebration,
    isTulum: state.isTulum,
    autoDrawActive: state.autoDrawActive,
    pot,
    tierPools,
    payoutSummary:
      state.phase === 'finished' && state.finishedSummary
        ? state.finishedSummary
        : computePayoutSummary(state),
    nightLedger: computeNightLedgerSummary(state.nightLedger, state.settings.currency || 'TL'),
    tension: (() => {
      const waiters = state.phase === 'playing' && activeTargetTier === 'tombala'
        ? cards
            .filter((c) => c.progress?.oneAwayFrom === 'tombala')
            .map((c) => ({
              cardId: c.id,
              playerName: c.playerName,
              isBot: c.isBot,
              needed: c.progress.winningNumbersNeeded,
            }))
        : [];
      return {
        active: Boolean(state.settings.tensionModeEnabled !== false && waiters.length > 0),
        waiters,
      };
    })(),
    surpriseStatus: {
      enabled: Boolean(state.settings.surpriseNumberEnabled),
      triggered: Boolean(state.surpriseEvent?.triggered),
      number: state.surpriseEvent?.triggered ? state.surpriseEvent.number : null,
      task: state.surpriseEvent?.triggered ? state.surpriseEvent.task : null,
      holders: state.surpriseEvent?.triggered ? state.surpriseEvent.holders || [] : [],
    },
    oracle: {
      predictions: Object.values(state.roundPredictions || {}),
      holders: state.oracleHolders || [],
      lastWinners: state.lastRoundOracleWinners || [],
    },
    partyAwards: computePartyAwards(state),
  };
}

export function upsertPlayer(state, playerId, name, avatar = null) {
  const cleanName = String(name || '').trim().slice(0, 28);
  if (!cleanName) throw new Error('Lütfen geçerli bir isim girin.');
  const id = playerId && String(playerId).trim() ? String(playerId).trim().slice(0, 64) : createId('p');
  let player = state.players.find((p) => p.id === id);
  if (player) {
    player.name = cleanName;
    if (avatar) player.avatar = avatar;
    player.connected = true;
    player.lastSeen = Date.now();
  } else {
    player = {
      id,
      name: cleanName,
      avatar: avatar || null,
      connected: true,
      nextRoundStatus: 'pending',
      joinedAt: Date.now(),
      lastSeen: Date.now(),
    };
    state.players.push(player);
  }
  state.updatedAt = Date.now();
  return player;
}

export function canPlayerMutateCards(state, playerId, isHost = false) {
  if (isHost) return true;
  if (state.phase === 'lobby') return true;
  if (state.phase === 'finished') {
    const player = state.players.find((p) => p.id === playerId);
    return Boolean(player && player.nextRoundStatus === 'changing');
  }
  return false;
}

export function setPlayerNextRoundChoice(state, playerId, choice) {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) throw new Error('Oyuncu bulunamadı.');
  if (!['keep', 'change', 'ready'].includes(choice)) {
    throw new Error('Geçersiz seçim.');
  }
  if (choice === 'change') {
    player.nextRoundStatus = 'changing';
  } else if (choice === 'keep') {
    const count = state.cards.filter((c) => c.playerId === playerId).length;
    if (count < 1) throw new Error('Devam etmek için en az 1 kartınız olmalıdır.');
    player.nextRoundStatus = 'keep';
  } else if (choice === 'ready') {
    const count = state.cards.filter((c) => c.playerId === playerId).length;
    if (count < 1) throw new Error('Hazır olmak için en az 1 kart ekleyin.');
    player.nextRoundStatus = 'ready';
  }
  state.updatedAt = Date.now();
  return player;
}

export function setPlayerConnected(state, playerId, connected) {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return;
  player.connected = connected;
  player.lastSeen = Date.now();
}

export function addCard(state, playerId, { rows, color, label }, isHost = false) {
  if (!canPlayerMutateCards(state, playerId, isHost)) {
    throw new Error('Oyun devam ederken yeni kart eklenemez. Tombala sonrası "Kartımı Değiştir" seçin.');
  }
  const player = state.players.find((p) => p.id === playerId);
  if (!player) throw new Error('Oyuncu bulunamadı.');

  const validation = validateCardGrid(rows);
  if (!validation.valid) {
    throw new Error(validation.errors[0] || 'Kart sayıları geçersiz.');
  }

  const playerCards = state.cards.filter((c) => c.playerId === playerId);
  const existingDuplicate = state.cards.find((c) => c.fingerprint === validation.fingerprint);
  const card = {
    id: createId('c'),
    playerId,
    playerName: player.name,
    playerAvatar: player.avatar || null,
    color: normalizeColor(color),
    label: String(label || `Kart #${playerCards.length + 1}`).trim().slice(0, 24),
    rows: rows.map((r) => r.map((v) => (Number.isInteger(v) ? v : null))),
    fingerprint: validation.fingerprint,
    createdAt: Date.now(),
  };

  state.cards.push(card);
  state.updatedAt = Date.now();

  return {
    card,
    duplicateWarning: existingDuplicate
      ? `Uyarı: Bu kart "${existingDuplicate.playerName}" adlı oyuncunun kartıyla aynı sayılara sahip!`
      : null,
  };
}

export function updateCard(state, cardId, { rows, color, label }, requesterPlayerId = null, isHost = false) {
  if (!canPlayerMutateCards(state, requesterPlayerId, isHost)) {
    throw new Error('Oyun devam ederken kart düzenlenemez.');
  }
  const card = state.cards.find((c) => c.id === cardId);
  if (!card) throw new Error('Kart bulunamadı.');
  if (!isHost && card.playerId !== requesterPlayerId) {
    throw new Error('Sadece kendi kartınızı düzenleyebilirsiniz.');
  }

  if (rows !== undefined) {
    const validation = validateCardGrid(rows);
    if (!validation.valid) {
      throw new Error(validation.errors[0] || 'Kart sayıları geçersiz.');
    }
    card.rows = rows.map((r) => r.map((v) => (Number.isInteger(v) ? v : null)));
    card.fingerprint = validation.fingerprint;
  }
  if (color !== undefined) {
    card.color = normalizeColor(color);
  }
  if (label !== undefined && String(label).trim()) {
    card.label = String(label).trim().slice(0, 24);
  }
  state.updatedAt = Date.now();

  const existingDuplicate = state.cards.find(
    (c) => c.id !== card.id && c.fingerprint === card.fingerprint
  );
  return {
    card,
    duplicateWarning: existingDuplicate
      ? `Uyarı: Bu kart "${existingDuplicate.playerName}" adlı oyuncunun kartıyla aynı sayılara sahip!`
      : null,
  };
}

export function removeCard(state, cardId, requesterPlayerId = null, isHost = false) {
  if (!canPlayerMutateCards(state, requesterPlayerId, isHost)) {
    throw new Error('Oyun devam ederken kart silinemez.');
  }
  const idx = state.cards.findIndex((c) => c.id === cardId);
  if (idx === -1) throw new Error('Kart bulunamadı.');
  if (!isHost && state.cards[idx].playerId !== requesterPlayerId) {
    throw new Error('Sadece kendi kartınızı silebilirsiniz.');
  }
  const [removed] = state.cards.splice(idx, 1);
  const ownerIdx = state.players.findIndex((p) => p.id === removed.playerId);
  if (ownerIdx !== -1 && state.players[ownerIdx].isBot) {
    const hasMore = state.cards.some((c) => c.playerId === removed.playerId);
    if (!hasMore) {
      state.players.splice(ownerIdx, 1);
    }
  }
  state.updatedAt = Date.now();
  return removed;
}

export function updateSettings(state, partial = {}) {
  const next = {
    ...state.settings,
    split: { ...state.settings.split },
  };

  if (partial.cardPrice !== undefined) {
    const price = Number(partial.cardPrice);
    if (!Number.isFinite(price) || price < 0 || price > 100000) {
      throw new Error('Geçersiz kart ücreti.');
    }
    next.cardPrice = Math.round(price * 100) / 100;
  }

  if (partial.split && typeof partial.split === 'object') {
    const c1 = Math.round(Number(partial.split.cinko1 ?? next.split.cinko1));
    const c2 = Math.round(Number(partial.split.cinko2 ?? next.split.cinko2));
    const tb = Math.round(Number(partial.split.tombala ?? next.split.tombala));
    if (c1 < 0 || c2 < 0 || tb < 0 || c1 + c2 + tb !== 100) {
      throw new Error('Ödül yüzdeleri toplamı tam %100 olmalıdır.');
    }
    next.split = { cinko1: c1, cinko2: c2, tombala: tb };
  }

  if (partial.autoDrawIntervalSec !== undefined) {
    const sec = Number(partial.autoDrawIntervalSec);
    if (!Number.isFinite(sec) || sec < 1 || sec > 30) {
      throw new Error('Otomatik çekim süresi 1–30 saniye arası olmalıdır.');
    }
    next.autoDrawIntervalSec = Math.round(sec);
  }

  for (const flag of [
    'rhymesEnabled',
    'soundEnabled',
    'voiceEnabled',
    'autoDrawEnabled',
    'tensionModeEnabled',
    'surpriseNumberEnabled',
    'commentaryEnabled',
    'photoWallEnabled',
    'aiRhymesEnabled',
    'aiCommentaryEnabled',
    'aiRoastEnabled',
  ]) {
    if (typeof partial[flag] === 'boolean') {
      next[flag] = partial[flag];
    }
  }

  if (partial.voiceProfile === 'ahmet' || partial.voiceProfile === 'emel') {
    next.voiceProfile = partial.voiceProfile;
  }

  state.settings = next;
  state.updatedAt = Date.now();
  return state.settings;
}

export function startRound(state) {
  if (state.phase !== 'lobby') {
    throw new Error('Oyun zaten başlamış durumda.');
  }
  if (state.cards.length < 1) {
    throw new Error('Başlamak için en az 1 kart eklenmiş olmalıdır.');
  }

  state.phase = 'playing';
  state.bag = shuffleBag();
  state.drawnNumbers = [];
  state.currentNumber = null;
  state.currentWord = '';
  state.currentRhyme = '';
  state.currentRhymeIsAi = false;
  state.aiRhymes = {};
  state.winners = emptyWinners();
  state.pendingCelebration = null;
  state.isTulum = false;
  state.autoDrawActive = Boolean(state.settings.autoDrawEnabled);
  Object.assign(state, emptyRoundTracking());
  state.lastRoundOracleWinners = [];
  if (state.settings.surpriseNumberEnabled) {
    const pool = [...new Set(state.cards.flatMap((c) => c.rows.flat().filter((v) => Number.isInteger(v))))];
    const candidates = pool.length > 0 ? pool : Array.from({ length: 90 }, (_, i) => i + 1);
    state.surpriseEvent = {
      number: candidates[crypto.randomInt(0, candidates.length)],
      task: SURPRISE_TASKS[crypto.randomInt(0, SURPRISE_TASKS.length)],
      triggered: false,
      holders: [],
    };
  } else {
    state.surpriseEvent = null;
  }
  state.updatedAt = Date.now();
  return state;
}

function uniquePlayersFromEntries(entries = []) {
  const seen = new Map();
  for (const e of entries) {
    const key = normalizePlayerKey(e.playerName);
    if (key && !seen.has(key)) seen.set(key, { playerKey: key, playerName: e.playerName });
  }
  return [...seen.values()];
}

function formatNames(list) {
  const names = list.map((x) => x.playerName);
  if (names.length <= 1) return names[0] || '';
  return `${names.slice(0, -1).join(', ')} ve ${names[names.length - 1]}`;
}

export function drawNextNumber(state) {
  if (state.phase !== 'playing') {
    return { drawn: null, celebration: null, reason: `phase:${state.phase}` };
  }
  if (state.bag.length === 0) {
    state.phase = 'finished';
    state.autoDrawActive = false;
    return { drawn: null, celebration: null, reason: 'bag_empty' };
  }

  const num = state.bag.pop();
  state.drawnNumbers.push(num);
  state.currentNumber = num;
  state.currentWord = getNumberWord(num);
  const aiRhyme = state.settings.aiRhymesEnabled ? state.aiRhymes?.[num] : null;
  state.currentRhyme = aiRhyme || getNumberRhyme(num);
  state.currentRhymeIsAi = Boolean(aiRhyme);
  state.updatedAt = Date.now();

  // Totem hits: totems called right before this draw that match the drawn number
  const drawIdx = state.drawnNumbers.length - 1;
  const totemHits = (state.activeTotems || [])
    .filter((t) => t.number === num && t.drawIndex === drawIdx)
    .map((t) => ({ playerId: t.playerId, playerKey: t.playerKey, playerName: t.playerName, number: num }));
  for (const h of totemHits) bumpPartyStat(state, h.playerName, 'totemHits', 1);
  state.activeTotems = [];

  // Secret surprise number
  let surpriseHit = null;
  if (
    state.settings.surpriseNumberEnabled &&
    state.surpriseEvent &&
    !state.surpriseEvent.triggered &&
    state.surpriseEvent.number === num
  ) {
    state.surpriseEvent.triggered = true;
    const holderMap = new Map();
    for (const c of state.cards) {
      if (c.rows.some((r) => r.includes(num))) {
        const owner = state.players.find((p) => p.id === c.playerId);
        const name = owner?.name || c.playerName || 'Oyuncu';
        const key = normalizePlayerKey(name);
        if (!holderMap.has(key)) holderMap.set(key, { playerId: c.playerId, playerKey: key, playerName: name });
      }
    }
    const holders = [...holderMap.values()];
    for (const h of holders) bumpPartyStat(state, h.playerName, 'surpriseTasksHit', 1);
    state.surpriseEvent.holders = holders;
    surpriseHit = { number: num, task: state.surpriseEvent.task, holders };
  }

  const drawnSet = new Set(state.drawnNumbers);
  const playerMap = new Map(state.players.map((p) => [p.id, p]));
  const pot = computePot(state);

  const evaluations = state.cards.map((card) => {
    const progress = computeCardProgress(card, drawnSet, null);
    return { card, progress };
  });

  let celebration = null;

  const makeEntries = (matchedCards, poolAmount) => {
    const shares = computeSplitAmounts(poolAmount, matchedCards.length);
    return matchedCards.map(({ card }, idx) => {
      const owner = playerMap.get(card.playerId);
      return {
        cardId: card.id,
        cardLabel: card.label,
        playerId: card.playerId,
        playerName: owner?.name || card.playerName || 'Oyuncu',
        color: card.color,
        amount: shares[idx],
      };
    });
  };

  if (!state.winners.cinko1) {
    const hits = evaluations.filter((e) => e.progress.completedRows >= 1);
    if (hits.length > 0) {
      const pool = computeTierAmount(pot, state.settings.split.cinko1);
      const entries = makeEntries(hits, pool);
      state.winners.cinko1 = { number: num, pool, entries, timestamp: Date.now() };
      for (const w of uniquePlayersFromEntries(entries)) bumpPartyStat(state, w.playerName, 'cinkoWins', 1);
      state.phase = 'celebrating';
      state.autoDrawActive = false;
      celebration = {
        type: 'cinko1',
        title: '1. ÇİNKO!',
        number: num,
        pool,
        isTie: entries.length > 1,
        entries,
      };
    }
  } else if (!state.winners.cinko2) {
    const hits = evaluations.filter((e) => e.progress.completedRows >= 2);
    if (hits.length > 0) {
      const pool = computeTierAmount(pot, state.settings.split.cinko2);
      const entries = makeEntries(hits, pool);
      state.winners.cinko2 = { number: num, pool, entries, timestamp: Date.now() };
      for (const w of uniquePlayersFromEntries(entries)) bumpPartyStat(state, w.playerName, 'cinkoWins', 1);
      state.phase = 'celebrating';
      state.autoDrawActive = false;
      celebration = {
        type: 'cinko2',
        title: '2. ÇİNKO!',
        number: num,
        pool,
        isTie: entries.length > 1,
        entries,
      };
    }
  } else if (!state.winners.tombala) {
    const hits = evaluations.filter((e) => e.progress.completedRows === 3);
    if (hits.length > 0) {
      const c1Pool = Number(state.winners.cinko1?.pool || 0);
      const c2Pool = Number(state.winners.cinko2?.pool || 0);
      const pool = state.winners.cinko1 && state.winners.cinko2
        ? Math.max(0, Math.round((pot - c1Pool - c2Pool) * 100) / 100)
        : computeTierAmount(pot, state.settings.split.tombala);
      const entries = makeEntries(hits, pool);
      state.winners.tombala = { number: num, pool, entries, timestamp: Date.now() };

      const c1Ids = new Set(state.winners.cinko1?.entries?.map((e) => e.cardId) || []);
      const c2Ids = new Set(state.winners.cinko2?.entries?.map((e) => e.cardId) || []);
      const tulumEntries = entries.filter((e) => c1Ids.has(e.cardId) && c2Ids.has(e.cardId));
      state.isTulum = tulumEntries.length > 0;
      state.phase = 'finished';
      state.autoDrawActive = false;
      state.finishedSummary = computePayoutSummary(state);
      recordCompletedRoundToLedger(state);
      for (const p of state.players) {
        p.nextRoundStatus = p.isBot ? 'keep' : 'pending';
      }

      // Party stats: tombala wins, tulum, near misses & Kahin predictions
      const tombalaWinners = uniquePlayersFromEntries(entries);
      const winnerKeys = new Set(tombalaWinners.map((w) => w.playerKey));
      for (const w of tombalaWinners) bumpPartyStat(state, w.playerName, 'tombalaWins', 1);
      if (state.isTulum) {
        for (const w of uniquePlayersFromEntries(tulumEntries)) bumpPartyStat(state, w.playerName, 'tulumCount', 1);
      }
      for (const key of state.roundOneAwayKeys || []) {
        if (winnerKeys.has(key)) continue;
        const p = state.players.find((pl) => normalizePlayerKey(pl.name) === key);
        const name = p?.name || state.partyStats?.byPlayer?.[key]?.playerName;
        if (name) bumpPartyStat(state, name, 'nearMisses', 1);
      }
      const oracleWinners = Object.values(state.roundPredictions || {})
        .filter((pr) => winnerKeys.has(pr.targetKey))
        .map((pr) => ({ playerKey: pr.predictorKey, playerName: pr.predictorName, targetName: pr.targetName }));
      for (const o of oracleWinners) bumpPartyStat(state, o.playerName, 'oracleHits', 1);
      state.lastRoundOracleWinners = oracleWinners;
      state.oracleHolders = oracleWinners.map((o) => o.playerKey);

      celebration = {
        type: state.isTulum ? 'tulum' : 'tombala',
        title: state.isTulum ? 'TULUM! TOMBALA!' : 'TOMBALA!',
        number: num,
        pool,
        isTie: entries.length > 1,
        isTulum: state.isTulum,
        tulumWinners: tulumEntries,
        entries,
      };
    }
  }

  state.pendingCelebration = celebration;

  // Track 1-away Tombala players + live commentary
  let commentary = null;
  if (state.phase === 'playing') {
    const tier = getActiveTargetTier(state);
    const nameOf = (card) =>
      state.players.find((p) => p.id === card.playerId)?.name || card.playerName || 'Oyuncu';
    const progressList = state.cards.map((card) => ({
      card,
      progress: computeCardProgress(card, drawnSet, tier),
    }));

    if (tier === 'tombala') {
      const keys = new Set(state.roundOneAwayKeys || []);
      for (const { card, progress } of progressList) {
        if (progress.oneAwayFrom === 'tombala') keys.add(normalizePlayerKey(nameOf(card)));
      }
      state.roundOneAwayKeys = [...keys];
    }

    if (state.settings.commentaryEnabled) {
      if (totemHits.length > 0) {
        commentary = {
          kind: 'totem',
          text: `İnanılmaz! ${formatNames(totemHits)} totemi tutturdu, ${num} geldi!`,
        };
      } else if (state.drawnNumbers.length - (state.lastCommentaryDrawIndex ?? -10) >= 4) {
        const announced = new Set(state.announcedOneAwayCardIds || []);
        const freshOneAway = tier === 'tombala'
          ? progressList.find(({ card, progress }) => progress.oneAwayFrom === 'tombala' && !announced.has(card.id))
          : null;
        if (freshOneAway) {
          state.announcedOneAwayCardIds = [...announced, freshOneAway.card.id];
          commentary = {
            kind: 'oneaway',
            text: `Dikkat! ${nameOf(freshOneAway.card)} tombala için ${freshOneAway.progress.winningNumbersNeeded.join(' ya da ')} bekliyor!`,
          };
        }

        if (!commentary && tier === 'tombala' && !state.announcedTulumWatch) {
          const c2Ids = new Set(state.winners.cinko2?.entries?.map((e) => e.cardId) || []);
          const tulumEntry = (state.winners.cinko1?.entries || []).find((e) => c2Ids.has(e.cardId));
          if (tulumEntry) {
            state.announcedTulumWatch = true;
            commentary = {
              kind: 'tulum',
              text: `Aman dikkat! ${tulumEntry.playerName} tulum kokusu aldı, nefesler tutuldu!`,
            };
          }
        }

        if (!commentary && (tier === 'cinko1' || tier === 'cinko2') && !state.announcedCinkoTension?.[tier]) {
          const count = progressList.filter(({ progress }) => progress.oneAwayFrom === tier).length;
          if (count >= 2) {
            state.announcedCinkoTension = { ...(state.announcedCinkoTension || {}), [tier]: true };
            commentary = {
              kind: 'crowd',
              text: `Heyecan dorukta! Tam ${count} kart aynı anda çinko için bir sayı bekliyor!`,
            };
          }
        }

        if (!commentary && !state.announcedColdStreak && state.drawnNumbers.length >= 12) {
          const bestByPlayer = new Map();
          for (const { card, progress } of progressList) {
            const name = nameOf(card);
            bestByPlayer.set(name, Math.max(bestByPlayer.get(name) ?? 0, progress.totalMatched));
          }
          const cold = [...bestByPlayer.entries()].find(([, best]) => best <= 1);
          if (cold) {
            state.announcedColdStreak = true;
            commentary = {
              kind: 'cold',
              text: `${cold[0]} henüz sessiz, şans kapıyı çalmak üzere!`,
            };
          }
        }
      }
      if (commentary) {
        state.lastCommentaryDrawIndex = state.drawnNumbers.length;
        const ledgerSnap = computeNightLedgerSummary(state.nightLedger, state.settings.currency || 'TL');
        const kasaLeader = ledgerSnap.balances.find((b) => b.exactNet > 0)?.playerName || null;
        const kasaSponsor = [...ledgerSnap.balances].reverse().find((b) => b.exactNet < 0)?.playerName || null;
        const waiters = tier === 'tombala'
          ? progressList
              .filter(({ progress }) => progress.oneAwayFrom === 'tombala')
              .map(({ card, progress }) => `${nameOf(card)} (${progress.winningNumbersNeeded.join('/')})`)
          : [];
        commentary.aiContext = {
          kind: commentary.kind,
          drawnNumber: num,
          drawnCount: state.drawnNumbers.length,
          kasaLeader,
          kasaSponsor,
          waiters,
          subjectDetail: commentary.text,
        };
      }
    }
  }

  return {
    drawn: {
      number: num,
      word: state.currentWord,
      rhyme: state.currentRhyme,
      rhymeIsAi: Boolean(state.currentRhymeIsAi),
    },
    celebration,
    totemHits,
    surpriseHit,
    commentary,
  };
}

export function setRoundAiRhymes(state, roundNumber, rhymeMap = {}) {
  if (!rhymeMap || typeof rhymeMap !== 'object') return 0;
  if (state.roundNumber !== roundNumber || state.phase === 'lobby') return 0;
  if (!state.aiRhymes || typeof state.aiRhymes !== 'object') state.aiRhymes = {};
  let added = 0;
  for (const [k, v] of Object.entries(rhymeMap)) {
    const n = Number(k);
    if (Number.isInteger(n) && n >= 1 && n <= 90 && typeof v === 'string' && v.trim()) {
      state.aiRhymes[n] = v.trim();
      added += 1;
    }
  }
  return added;
}

export function buildRoastContext(state, senderPlayerId, targetKeyOrId) {
  const sender = state.players.find((p) => p.id === senderPlayerId);
  if (!sender) throw new Error('Oyuncu bulunamadı.');
  const wanted = normalizePlayerKey(targetKeyOrId);
  const target = state.players.find(
    (p) => p.id === targetKeyOrId || normalizePlayerKey(p.name) === wanted
  );
  if (!target) throw new Error('Hedef oyuncu bulunamadı.');
  if (normalizePlayerKey(sender.name) === normalizePlayerKey(target.name)) {
    throw new Error('Kendine laf atmak yerine bir arkadaşını seç!');
  }

  const drawnSet = new Set(state.drawnNumbers);
  const tier = getActiveTargetTier(state);
  const targetCards = state.cards.filter((c) => c.playerId === target.id);
  let matchedCount = 0;
  let oneAwayFrom = null;
  for (const c of targetCards) {
    const prog = computeCardProgress(c, drawnSet, tier);
    if (prog.totalMatched > matchedCount) matchedCount = prog.totalMatched;
    if (prog.oneAwayFrom && !oneAwayFrom) oneAwayFrom = prog.oneAwayFrom;
  }

  const targetKey = normalizePlayerKey(target.name);
  const ledgerSnap = computeNightLedgerSummary(state.nightLedger, state.settings.currency || 'TL');
  const bal = ledgerSnap.balances.find((b) => b.playerKey === targetKey);
  const stat = state.partyStats?.byPlayer?.[targetKey] || {};

  return {
    senderName: sender.name,
    targetName: target.name,
    targetKey,
    targetContext: {
      matchedCount,
      drawnCount: state.drawnNumbers.length,
      oneAwayFrom,
      kasaNet: bal?.exactNet || 0,
      snowballsThrown: Number(stat.snowballsThrown || 0),
      nearMisses: Number(stat.nearMisses || 0),
    },
  };
}

export function resumeAfterCelebration(state) {
  state.pendingCelebration = null;
  if (state.phase === 'celebrating') {
    state.phase = 'playing';
  }
  state.updatedAt = Date.now();
  return state;
}

export function newRound(state, mode = 'keep-cards') {
  state.roundNumber += 1;
  state.phase = 'lobby';
  state.bag = [];
  state.drawnNumbers = [];
  state.currentNumber = null;
  state.currentWord = '';
  state.currentRhyme = '';
  state.currentRhymeIsAi = false;
  state.aiRhymes = {};
  state.winners = emptyWinners();
  state.pendingCelebration = null;
  state.finishedSummary = null;
  state.isTulum = false;
  state.autoDrawActive = false;
  state.roundPredictions = {};
  state.surpriseEvent = null;
  Object.assign(state, emptyRoundTracking());

  if (mode === 'clear-cards') {
    state.cards = [];
    state.players = state.players.filter((p) => !p.isBot);
  }
  for (const p of state.players) {
    p.nextRoundStatus = p.isBot ? 'keep' : 'pending';
  }
  state.updatedAt = Date.now();
  return state;
}

export function startNextRoundDirect(state) {
  if (state.cards.length < 1) {
    throw new Error('Yeni eli başlatmak için en az 1 kart olmalıdır.');
  }
  newRound(state, 'keep-cards');
  return startRound(state);
}

const BOT_NAMES = [
  'Ayşe', 'Mehmet', 'Zeynep', 'Can', 'Elif', 'Burak', 'Selin', 'Emre',
  'Deniz', 'Mert', 'Ece', 'Kerem', 'Defne', 'Kaan', 'Derya', 'Oğuz',
];
const BOT_COLORS = ['red', 'green', 'yellow', 'blue', 'purple', 'orange'];

function pickUniqueInts(arr, count) {
  const pool = arr.slice();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  return pool.slice(0, count);
}

export function generateValidTombalaGrid() {
  const colRanges = [
    [1, 2, 3, 4, 5, 6, 7, 8, 9],
    [10, 11, 12, 13, 14, 15, 16, 17, 18, 19],
    [20, 21, 22, 23, 24, 25, 26, 27, 28, 29],
    [30, 31, 32, 33, 34, 35, 36, 37, 38, 39],
    [40, 41, 42, 43, 44, 45, 46, 47, 48, 49],
    [50, 51, 52, 53, 54, 55, 56, 57, 58, 59],
    [60, 61, 62, 63, 64, 65, 66, 67, 68, 69],
    [70, 71, 72, 73, 74, 75, 76, 77, 78, 79],
    [80, 81, 82, 83, 84, 85, 86, 87, 88, 89, 90],
  ];

  // Build a valid 3x9 slot occupancy mask with exactly 5 numbers per row
  // and at least 1 number per column (9 columns -> sums to 15 slots).
  const rowCounts = [0, 0, 0];
  const mask = [
    Array(9).fill(false),
    Array(9).fill(false),
    Array(9).fill(false),
  ];

  // First guarantee 1 slot in every column, distributed evenly across rows
  const colOrder = pickUniqueInts([0, 1, 2, 3, 4, 5, 6, 7, 8], 9);
  colOrder.forEach((c, idx) => {
    const r = idx % 3;
    mask[r][c] = true;
    rowCounts[r] += 1;
  });

  // Fill remaining 2 slots per row (6 more total) without exceeding 3 per column
  for (let r = 0; r < 3; r++) {
    const openCols = pickUniqueInts(
      [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((c) => !mask[r][c]),
      5 - rowCounts[r]
    );
    for (const c of openCols) {
      mask[r][c] = true;
      rowCounts[r] += 1;
    }
  }

  const grid = [
    Array(9).fill(null),
    Array(9).fill(null),
    Array(9).fill(null),
  ];

  for (let c = 0; c < 9; c++) {
    const activeRows = [0, 1, 2].filter((r) => mask[r][c]);
    const nums = pickUniqueInts(colRanges[c], activeRows.length).sort((a, b) => a - b);
    activeRows.forEach((r, idx) => {
      grid[r][c] = nums[idx];
    });
  }

  return grid;
}

export function addBots(state, { count = 1 } = {}) {
  if (state.phase !== 'lobby' && state.phase !== 'finished') {
    throw new Error('Oyun devam ederken bot eklenemez.');
  }
  const n = Math.max(1, Math.min(12, Math.round(Number(count) || 1)));
  const existingBotCount = state.players.filter((p) => p.isBot).length;
  if (existingBotCount + n > 20) {
    throw new Error('En fazla 20 bot eklenebilir.');
  }

  const usedKeys = new Set(state.players.map((p) => normalizePlayerKey(p.name)));
  const usedFingerprints = new Set(state.cards.map((c) => c.fingerprint).filter(Boolean));
  const addedPlayers = [];
  const addedCards = [];

  for (let i = 0; i < n; i++) {
    let botName = null;
    for (const base of BOT_NAMES) {
      const candidate = `${base} (Bot)`;
      if (!usedKeys.has(normalizePlayerKey(candidate))) {
        botName = candidate;
        break;
      }
    }
    if (!botName) {
      let k = 1;
      while (usedKeys.has(normalizePlayerKey(`Bot ${k}`))) k += 1;
      botName = `Bot ${k}`;
    }
    usedKeys.add(normalizePlayerKey(botName));

    const botBases = ['robot', 'kardan_adam', 'penguen', 'tilki', 'panda', 'baykus', 'geyik', 'uzayli', 'kedi', 'tavsan'];
    const botHexes = ['#06b6d4', '#dc2626', '#16a34a', '#f59e0b', '#9333ea', '#ec4899', '#2563eb', '#f97316'];
    const botHats = ['noel', 'tac_2026', 'bere', 'kulaklik', 'parti', 'silindir', 'boynuz'];
    const botDetails = ['klasik', 'yildiz_gozluk', 'gunes_gozluk', 'atki', 'papyon', 'monokl'];
    const botSeed = existingBotCount + i;

    const botPlayer = {
      id: createId('bot'),
      name: botName,
      avatar: {
        base: botBases[botSeed % botBases.length],
        color: botHexes[botSeed % botHexes.length],
        hat: botHats[botSeed % botHats.length],
        detail: botDetails[botSeed % botDetails.length],
      },
      connected: true,
      isBot: true,
      nextRoundStatus: 'keep',
      joinedAt: Date.now(),
      lastSeen: Date.now(),
    };
    state.players.push(botPlayer);
    addedPlayers.push(botPlayer);

    let rows = generateValidTombalaGrid();
    let val = validateCardGrid(rows);
    let tries = 0;
    while ((!val.valid || usedFingerprints.has(val.fingerprint)) && tries < 15) {
      rows = generateValidTombalaGrid();
      val = validateCardGrid(rows);
      tries += 1;
    }
    if (val.fingerprint) usedFingerprints.add(val.fingerprint);

    const color = BOT_COLORS[(existingBotCount + i) % BOT_COLORS.length];
    const { card } = addCard(state, botPlayer.id, { rows, color, label: 'Bot Kartı' }, true);
    addedCards.push(card);
  }

  state.updatedAt = Date.now();
  return {
    addedPlayers,
    addedCards,
    botCount: state.players.filter((p) => p.isBot).length,
  };
}

export function clearBots(state) {
  if (state.phase !== 'lobby' && state.phase !== 'finished') {
    throw new Error('Oyun devam ederken botlar silinemez.');
  }
  const botIds = new Set(state.players.filter((p) => p.isBot).map((p) => p.id));
  state.cards = state.cards.filter((c) => !botIds.has(c.playerId));
  state.players = state.players.filter((p) => !botIds.has(p.id));
  state.updatedAt = Date.now();
  return { removedCount: botIds.size };
}
