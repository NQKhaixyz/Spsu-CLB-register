"use client";

import {
  BookOpen,
  CheckCircle2,
  Clock,
  Coins,
  CopyPlus,
  Crown,
  Flame,
  Gem,
  Heart,
  Layers,
  LoaderCircle,
  Lock,
  RotateCcw,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  BACCARAT_ZONES,
  baccaratHandPoints,
  baccaratSameBets,
  baccaratTotalStake,
  buildBaccaratRoadmap,
  normalizeBaccaratBets,
  type BaccaratBets,
  type BaccaratCard,
  type BaccaratLiveResult,
  type BaccaratRoadEntry,
  type BaccaratRoundResult,
  type BaccaratSettledBet,
  type BaccaratZone,
} from "../lib/baccarat";
import { formatCredits, type BaccaratLiveView } from "../lib/games";
import { PenguinMascot, SquirrelMascot } from "./animal-hosts";
import { useGameSound } from "./game-sound";
import { Button, Dialog } from "./ui";

const endpoint = "/api/games/baccarat";
const numberFmt = new Intl.NumberFormat("vi-VN");
const RING_RADIUS = 46;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

const chipDenominations = [
  { value: 10, label: "10", tone: "coral" },
  { value: 50, label: "50", tone: "sapphire" },
  { value: 100, label: "100", tone: "emerald" },
  { value: 500, label: "500", tone: "amethyst" },
  { value: 1000, label: "1K", tone: "crimson" },
  { value: 5000, label: "5K", tone: "obsidian" },
] as const;

const suitFaces = {
  spades: { glyph: "♠", label: "bích", red: false },
  hearts: { glyph: "♥", label: "cơ", red: true },
  clubs: { glyph: "♣", label: "tép", red: false },
  diamonds: { glyph: "♦", label: "rô", red: true },
} as const;

const zoneMeta: Record<BaccaratZone, { label: string; short: string; odds: string; sub: string }> = {
  playerPair: { label: "Đôi Cánh Cụt", short: "Đôi Cụt", odds: "11:1", sub: "2 lá đầu Cánh Cụt đồng hạng" },
  bankerPair: { label: "Đôi Sóc Nâu", short: "Đôi Sóc", odds: "11:1", sub: "2 lá đầu Sóc Nâu đồng hạng" },
  player: { label: "Đội Cánh Cụt (Con)", short: "Cánh Cụt", odds: "1:1", sub: "Hòa hoàn cược" },
  tie: { label: "Bắt Tay Hòa (Hòa)", short: "Hòa", odds: "8:1", sub: "Bằng điểm nhau" },
  banker: { label: "Đội Chị Sóc Nâu (Cái)", short: "Sóc Nâu", odds: "0,95:1", sub: "Hòa hoàn cược" },
};

const orderedZones: readonly BaccaratZone[] = ["playerPair", "bankerPair", "player", "tie", "banker"];
const tickerZoneOrder: readonly BaccaratZone[] = ["banker", "player", "tie", "playerPair", "bankerPair"];

type ChipDrop = { zone: BaccaratZone; amount: number };

type RevealState = {
  round: number;
  pVisible: number;
  bVisible: number;
  pUp: number;
  bUp: number;
  squeezing: string;
  settled: boolean;
  cueStep: number;
  nextSec: number;
};

function chipStackForAmount(amount: number) {
  const stack: (typeof chipDenominations)[number]["tone"][] = [];
  let rem = amount;
  const descending = [...chipDenominations].reverse();
  while (rem > 0 && stack.length < 6) {
    const pick = descending.find(c => c.value <= rem) ?? chipDenominations[0];
    stack.push(pick.tone);
    rem -= pick.value;
    if (pick.value > rem && rem > 0 && stack.length === 5) break;
  }
  if (!stack.length && amount > 0) stack.push("coral");
  return stack;
}

function betsToStack(bets: Required<BaccaratBets>): ChipDrop[] {
  const drops: ChipDrop[] = [];
  for (const zone of orderedZones) {
    if (bets[zone] > 0) drops.push({ zone, amount: bets[zone] });
  }
  return drops;
}

function formatBetsBrief(bets: Required<BaccaratBets>): string {
  const parts: string[] = [];
  for (const zone of tickerZoneOrder) {
    if (bets[zone] > 0) parts.push(`${zoneMeta[zone].short} ${numberFmt.format(bets[zone])}`);
  }
  return parts.join(" · ");
}

function formatSignedNet(cents: number): string {
  if (cents > 0) return `+${formatCredits(cents)} cr`;
  if (cents < 0) return `${formatCredits(cents)} cr`;
  return "0 cr";
}

function computeRevealStep(result: BaccaratLiveResult, elapsedMs: number, nextSec: number): RevealState {
  const hasP3 = result.playerCards.length === 3;
  const hasB3 = result.bankerCards.length === 3;
  const round = result.round;

  if (elapsedMs < 350) {
    return { round, pVisible: 1, bVisible: 0, pUp: 0, bUp: 0, squeezing: "", settled: false, cueStep: 1, nextSec };
  }
  if (elapsedMs < 700) {
    return { round, pVisible: 1, bVisible: 1, pUp: 1, bUp: 0, squeezing: "", settled: false, cueStep: 2, nextSec };
  }
  if (elapsedMs < 1050) {
    return { round, pVisible: 2, bVisible: 1, pUp: 1, bUp: 1, squeezing: "", settled: false, cueStep: 3, nextSec };
  }
  if (elapsedMs < 1550) {
    return { round, pVisible: 2, bVisible: 2, pUp: 1, bUp: 1, squeezing: "p2", settled: false, cueStep: 4, nextSec };
  }
  if (elapsedMs < 2050) {
    return { round, pVisible: 2, bVisible: 2, pUp: 2, bUp: 1, squeezing: "b2", settled: false, cueStep: 5, nextSec };
  }
  if (elapsedMs < 2450) {
    return { round, pVisible: 2, bVisible: 2, pUp: 2, bUp: 2, squeezing: "", settled: false, cueStep: 6, nextSec };
  }

  let cursor = 2450;
  if (hasP3) {
    if (elapsedMs < cursor + 550) {
      return { round, pVisible: 3, bVisible: 2, pUp: 2, bUp: 2, squeezing: "p3", settled: false, cueStep: 7, nextSec };
    }
    if (elapsedMs < cursor + 850) {
      return { round, pVisible: 3, bVisible: 2, pUp: 3, bUp: 2, squeezing: "", settled: false, cueStep: 8, nextSec };
    }
    cursor += 850;
  }

  if (hasB3) {
    const pCount = result.playerCards.length;
    if (elapsedMs < cursor + 600) {
      return { round, pVisible: pCount, bVisible: 3, pUp: pCount, bUp: 2, squeezing: "b3", settled: false, cueStep: 9, nextSec };
    }
    if (elapsedMs < cursor + 900) {
      return { round, pVisible: pCount, bVisible: 3, pUp: pCount, bUp: 3, squeezing: "", settled: false, cueStep: 10, nextSec };
    }
    cursor += 900;
  }

  return {
    round,
    pVisible: result.playerCards.length,
    bVisible: result.bankerCards.length,
    pUp: result.playerCards.length,
    bUp: result.bankerCards.length,
    squeezing: "",
    settled: true,
    cueStep: 11,
    nextSec,
  };
}

function PlayingCard3D({
  card,
  faceUp,
  squeezing,
  sideways,
}: {
  card?: BaccaratCard;
  faceUp: boolean;
  squeezing?: boolean;
  sideways?: boolean;
}) {
  if (!card) return null;
  const suit = suitFaces[card.suit];
  return (
    <div
      className="bac-card-slot"
      data-flipped={faceUp || undefined}
      data-squeezing={squeezing || undefined}
      data-third={sideways || undefined}
      aria-label={faceUp ? `${card.rank} ${suit.label}` : "Lá bài úp"}
    >
      <div className="bac-card-inner">
        <div className="bac-card-back">
          <div className="bac-card-filigree">
            <Gem size={18} aria-hidden="true" />
          </div>
        </div>
        <div className="bac-card-front" data-red={suit.red || undefined}>
          <span className="bac-card-corner" aria-hidden="true">
            <strong>{card.rank}</strong>
            <small>{suit.glyph}</small>
          </span>
          <span className="bac-card-center" aria-hidden="true">{suit.glyph}</span>
          <span className="bac-card-corner bac-card-corner-bottom" aria-hidden="true">
            <strong>{card.rank}</strong>
            <small>{suit.glyph}</small>
          </span>
        </div>
      </div>
    </div>
  );
}

const BettingCountdownRing = memo(function BettingCountdownRing({
  roundNumber,
  phaseEndsAt,
  betDurationMs,
  clockOffset,
  lastResult,
  onUrgentTick,
  onSecondsChange,
}: {
  roundNumber: number;
  phaseEndsAt: number;
  betDurationMs: number;
  clockOffset: number;
  lastResult?: BaccaratLiveResult;
  onUrgentTick: (sec: number) => void;
  onSecondsChange: (sec: number) => void;
}) {
  const circleRef = useRef<SVGCircleElement | null>(null);
  const lastTickedSecRef = useRef<number>(-1);
  const [secondsLeft, setSecondsLeft] = useState(() => Math.max(0, Math.round(betDurationMs / 1000)));

  useEffect(() => {
    lastTickedSecRef.current = -1;
    let rafId = 0;

    const frame = () => {
      const syncedNow = Date.now() + clockOffset;
      const remainingMs = Math.max(0, phaseEndsAt - syncedNow);
      const frac = Math.max(0, Math.min(1, remainingMs / Math.max(1, betDurationMs)));

      if (circleRef.current) {
        circleRef.current.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - frac));
      }

      const sec = Math.min(Math.ceil(betDurationMs / 1000), Math.ceil(remainingMs / 1000));
      if (sec !== lastTickedSecRef.current) {
        const prev = lastTickedSecRef.current;
        lastTickedSecRef.current = sec;
        setSecondsLeft(sec);
        onSecondsChange(sec);
        if (prev > sec && sec >= 1 && sec <= 3) {
          onUrgentTick(sec);
        }
      }

      if (remainingMs > 0) {
        rafId = window.requestAnimationFrame(frame);
      }
    };

    rafId = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(rafId);
  }, [roundNumber, phaseEndsAt, betDurationMs, clockOffset, onUrgentTick, onSecondsChange]);

  const urgent = secondsLeft <= 5 && secondsLeft > 0;
  const locking = secondsLeft === 0;

  return (
    <div className="bac-countdown-wrap" data-urgent={urgent || undefined} data-locking={locking || undefined}>
      <div className="bac-ring-box" aria-live="off" aria-label={`Còn ${secondsLeft} giây để đặt cược`}>
        <svg className="bac-ring-svg" viewBox="0 0 112 112" aria-hidden="true">
          <defs>
            <linearGradient id="bac-ring-normal" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#18c982" />
              <stop offset="55%" stopColor="#2fa8f5" />
              <stop offset="100%" stopColor="#f5a623" />
            </linearGradient>
            <linearGradient id="bac-ring-urgent" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#ff8b2b" />
              <stop offset="50%" stopColor="#ff3b6b" />
              <stop offset="100%" stopColor="#d91b42" />
            </linearGradient>
          </defs>
          <circle className="bac-ring-track" cx="56" cy="56" r={RING_RADIUS} />
          <circle
            ref={circleRef}
            className="bac-ring-progress"
            cx="56"
            cy="56"
            r={RING_RADIUS}
            stroke={urgent || locking ? "url(#bac-ring-urgent)" : "url(#bac-ring-normal)"}
            strokeDasharray={RING_CIRCUMFERENCE}
            strokeDashoffset={0}
          />
        </svg>
        <div className="bac-ring-center">
          <strong className="bac-ring-sec">{secondsLeft}</strong>
          <span className="bac-ring-label">
            {locking ? "KHÓA CƯỢC" : urgent ? "SẮP KHÓA!" : "MỞ CƯỢC"}
          </span>
        </div>
      </div>

      {lastResult && (
        <div className="bac-last-summary" data-winner={lastResult.winner}>
          <span>Ván #{lastResult.round}:</span>
          <strong>
            {lastResult.winner === "banker" ? "Sóc Nâu" : lastResult.winner === "player" ? "Cánh Cụt" : "Hòa"}{" "}
            {lastResult.bankerPoints}-{lastResult.playerPoints}
          </strong>
        </div>
      )}
    </div>
  );
});

const MacauRoadmapPanel = memo(function MacauRoadmapPanel({
  history,
}: {
  history: readonly BaccaratRoadEntry[];
}) {
  const [roadTab, setRoadTab] = useState<"big" | "bead">("big");
  const roadmap = useMemo(() => buildBaccaratRoadmap(history), [history]);
  const bankerPct = roadmap.counts.total ? Math.round((roadmap.counts.banker / roadmap.counts.total) * 100) : 0;
  const playerPct = roadmap.counts.total ? Math.round((roadmap.counts.player / roadmap.counts.total) * 100) : 0;
  const tiePct = roadmap.counts.total ? Math.max(0, 100 - bankerPct - playerPct) : 0;

  return (
    <section className="bac-roadmap-panel" aria-label="Bảng soi cầu Muôn Màu">
      <div className="bac-road-header">
        <div className="bac-road-title">
          <h2>Bảng Soi Cầu Muôn Màu</h2>
          {roadmap.hotStreak && (
            <span className="bac-streak-pill">
              <Flame size={13} aria-hidden="true" /> {roadmap.hotStreak}
            </span>
          )}
        </div>

        <div className="bac-road-stats">
          <span data-side="banker">Sóc Nâu (Cái) <strong>{roadmap.counts.banker}</strong> ({bankerPct}%)</span>
          <span data-side="player">Cánh Cụt (Con) <strong>{roadmap.counts.player}</strong> ({playerPct}%)</span>
          <span data-side="tie">Hòa <strong>{roadmap.counts.tie}</strong> ({tiePct}%)</span>
          <span data-side="meta">Natural {roadmap.counts.naturals} · Đôi {roadmap.counts.pairs}</span>
        </div>

        <div className="bac-road-tabs" role="tablist" aria-label="Chế độ xem cầu">
          <button type="button" role="tab" aria-selected={roadTab === "big"} onClick={() => setRoadTab("big")}>
            Đường Lớn
          </button>
          <button type="button" role="tab" aria-selected={roadTab === "bead"} onClick={() => setRoadTab("bead")}>
            Hạt Châu
          </button>
        </div>
      </div>

      {roadmap.counts.total > 0 && (
        <div className="bac-dist-bar" aria-hidden="true">
          <span className="bac-dist-p" style={{ width: `${playerPct}%` }} />
          <span className="bac-dist-t" style={{ width: `${tiePct}%` }} />
          <span className="bac-dist-b" style={{ width: `${bankerPct}%` }} />
        </div>
      )}

      <div className="bac-roads-wrap" data-tab={roadTab}>
        <div className="bac-road-box bac-big-road-box">
          <h3>Đường Lớn (Big Road)</h3>
          <div className="bac-road-scroll">
            <div
              className="bac-road-grid"
              style={{ "--road-cols": roadmap.bigRoadCols } as CSSProperties}
              role="grid"
              aria-label="Bảng Đường Lớn"
            >
              {roadmap.bigRoad.map((cell, idx) => (
                <div
                  key={`${cell.round}-${idx}`}
                  className="bac-big-cell"
                  data-winner={cell.winner}
                  data-natural={cell.natural || undefined}
                  style={{ gridColumn: cell.col + 1, gridRow: cell.row + 1 }}
                  title={`Ván #${cell.round}: ${cell.winner === "banker" ? "Sóc Nâu (Cái)" : cell.winner === "player" ? "Cánh Cụt (Con)" : "Bắt Tay Hòa"} (${cell.pointsLabel})`}
                >
                  <span className="bac-big-ring" />
                  {cell.ties > 0 && (
                    <span className="bac-tie-slash" title={`${cell.ties} ván Hòa`}>
                      {cell.ties > 1 ? cell.ties : ""}
                    </span>
                  )}
                  {cell.playerPair && <i className="bac-dot-pp" title="Đôi Cánh Cụt" />}
                  {cell.bankerPair && <i className="bac-dot-bp" title="Đôi Sóc Nâu" />}
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="bac-road-box bac-bead-box">
          <h3>Bảng Hạt Châu (Bead Plate)</h3>
          <div className="bac-road-scroll">
            <div
              className="bac-road-grid"
              style={{ "--road-cols": Math.max(12, Math.ceil(roadmap.beadPlate.length / 6)) } as CSSProperties}
              role="grid"
              aria-label="Bảng Hạt Châu"
            >
              {roadmap.beadPlate.map(entry => (
                <div
                  key={entry.round}
                  className="bac-bead-cell"
                  data-winner={entry.winner}
                  style={{ gridColumn: entry.col + 1, gridRow: entry.row + 1 }}
                  title={`Ván #${entry.round}: ${entry.winner === "banker" ? "Sóc Nâu (Cái)" : entry.winner === "player" ? "Cánh Cụt (Con)" : "Bắt Tay Hòa"} (${entry.playerPoints}-${entry.bankerPoints})`}
                >
                  <span>{entry.winner === "banker" ? "S" : entry.winner === "player" ? "C" : "H"}</span>
                  {entry.playerPair && <i className="bac-dot-pp" />}
                  {entry.bankerPair && <i className="bac-dot-bp" />}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
});

const RecentHandsLedger = memo(function RecentHandsLedger({
  recent,
}: {
  recent: readonly BaccaratRoundResult[];
}) {
  if (!recent.length) return null;
  return (
    <section className="bac-recent" aria-label="Lịch sử Baccarat gần đây của bạn">
      <h3>Ván bạn đã cược gần đây</h3>
      <ul>
        {recent.slice(0, 6).map(item => (
          <li key={item.id} data-winner={item.winner}>
            <div className="bac-recent-main">
              <span className="bac-recent-badge" data-winner={item.winner}>
                {item.winner === "banker" ? "SÓC NÂU (CÁI)" : item.winner === "player" ? "CÁNH CỤT (CON)" : "BẮT TAY HÒA"} · {item.bankerPoints}-{item.playerPoints}
              </span>
              <small>
                Ván #{item.round} · Cược {numberFmt.format(item.totalStake)} cr
                {item.natural ? " · Natural!" : ""}
                {item.loanRepaymentCents ? ` · Trả nợ -${formatCredits(item.loanRepaymentCents)}` : ""}
              </small>
            </div>
            <strong data-gain={item.netCents > 0 ? "win" : item.netCents < 0 ? "loss" : "push"}>
              {item.netCents > 0 ? `+${formatCredits(item.netCents)}` : formatCredits(item.netCents)} cr
            </strong>
          </li>
        ))}
      </ul>
    </section>
  );
});

export default function BaccaratGame() {
  const { enabled: soundEnabled, play: playSound, unlock: unlockSound } = useGameSound();
  const [view, setView] = useState<BaccaratLiveView>();
  const [clockOffset, setClockOffset] = useState(0);
  const [error, setError] = useState("");
  const [selectedChip, setSelectedChip] = useState<number>(100);
  const [localBets, setLocalBets] = useState<Required<BaccaratBets>>(() => normalizeBaccaratBets());
  const [betStack, setBetStack] = useState<ChipDrop[]>([]);
  const [lastBets, setLastBets] = useState<Required<BaccaratBets> | null>(null);
  const [syncStatus, setSyncStatus] = useState<"idle" | "syncing" | "synced">("idle");
  const [betSecondsLeft, setBetSecondsLeft] = useState(20);
  const [guide, setGuide] = useState(false);

  const [revealState, setRevealState] = useState<RevealState>({
    round: 0,
    pVisible: 0,
    bVisible: 0,
    pUp: 0,
    bUp: 0,
    squeezing: "",
    settled: false,
    cueStep: 0,
    nextSec: 8,
  });

  // Coalescing sync queue & live clock refs (never read during render)
  const clockOffsetRef = useRef(0);
  const latestRevisionRef = useRef(-1);
  const activeRoundRef = useRef(0);
  const activePhaseRef = useRef<"betting" | "revealing" | null>(null);
  const dirtyRef = useRef(false);
  const desiredRef = useRef<{ roundNumber: number; bets: Required<BaccaratBets> } | null>(null);
  const postInFlightRef = useRef(false);
  const getInFlightRef = useRef(false);
  const pendingForcedReloadRef = useRef(false);
  const loadRef = useRef<(signal?: AbortSignal, force?: boolean) => Promise<void>>(async () => {});
  const flushTimerRef = useRef<number | null>(null);
  const phaseTimerRef = useRef<number | null>(null);
  const lastAudioStepRef = useRef<{ round: number; step: number }>({ round: 0, step: 0 });
  const lastPersonalIdRef = useRef<string>("");
  const myRevealingRoundRef = useRef<BaccaratRoundResult | undefined>(undefined);

  const clearFlushTimer = useCallback(() => {
    if (flushTimerRef.current !== null) {
      window.clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
  }, []);

  const applyIncomingView = useCallback((incoming: BaccaratLiveView, source: "get" | "post", rttMidClientMs: number) => {
    const sampleOffset = incoming.serverNow - rttMidClientMs;
    clockOffsetRef.current = sampleOffset;
    setClockOffset(sampleOffset);

    if (source === "get" && incoming.revision < latestRevisionRef.current) {
      return;
    }
    latestRevisionRef.current = incoming.revision;

    const prevRound = activeRoundRef.current;
    const prevPhase = activePhaseRef.current;
    const nextRound = incoming.table.roundNumber;
    const nextPhase = incoming.table.phase;
    activeRoundRef.current = nextRound;
    activePhaseRef.current = nextPhase;

    setView(incoming);

    // Keep lastBets updated whenever a newer personal settled round arrives
    const latestPersonal = incoming.recent[0];
    if (latestPersonal && latestPersonal.id !== lastPersonalIdRef.current && baccaratTotalStake(latestPersonal.bets) > 0) {
      lastPersonalIdRef.current = latestPersonal.id;
      setLastBets({ ...latestPersonal.bets });
    }

    if (nextPhase === "betting" && (nextRound !== prevRound || prevPhase !== "betting")) {
      setBetSecondsLeft(Math.max(1, Math.ceil((incoming.table.phaseEndsAt - incoming.serverNow) / 1000)));
    }

    if (nextRound !== prevRound) {
      // Fresh round started: discard stale edits from previous round
      clearFlushTimer();
      dirtyRef.current = false;
      desiredRef.current = null;
      const serverMyBets = normalizeBaccaratBets(incoming.table.myBets);
      setLocalBets(serverMyBets);
      setBetStack(betsToStack(serverMyBets));
      setSyncStatus(baccaratTotalStake(serverMyBets) > 0 ? "synced" : "idle");
      setError("");
      return;
    }

    if (nextPhase === "revealing") {
      if (prevPhase !== "revealing") {
        clearFlushTimer();
        dirtyRef.current = false;
        desiredRef.current = null;
        setError("");
      }
      // Preserve our round's bets for instant "Cược lại" on the next round
      const settledMe = incoming.table.currentResult
        ? incoming.recent.find(
          r => r.round === incoming.table.currentResult?.round && r.shoeNumber === incoming.table.currentResult?.shoeNumber,
        )
        : undefined;
      if (settledMe && baccaratTotalStake(settledMe.bets) > 0) {
        setLastBets({ ...settledMe.bets });
      }
      return;
    }

    // Same betting round: only sync localBets from GET if user isn't mid-tap
    if (source === "get" && !dirtyRef.current && !postInFlightRef.current) {
      const serverMyBets = normalizeBaccaratBets(incoming.table.myBets);
      setLocalBets(serverMyBets);
      setBetStack(prev => (baccaratTotalStake(serverMyBets) === 0 ? [] : prev.length ? prev : betsToStack(serverMyBets)));
      setSyncStatus(baccaratTotalStake(serverMyBets) > 0 ? "synced" : "idle");
    }
  }, [clearFlushTimer]);

  const load = useCallback(async (signal?: AbortSignal, force = false) => {
    if (getInFlightRef.current) {
      if (force) pendingForcedReloadRef.current = true;
      return;
    }
    getInFlightRef.current = true;
    const reqStart = Date.now();
    try {
      const res = await fetch(endpoint, { cache: "no-store", signal });
      const reqEnd = Date.now();
      const data = await res.json() as BaccaratLiveView & { error?: string };
      if (!res.ok) throw new Error(data.error || "Chưa tải được bàn Baccarat Cánh Cụt & Sóc Nâu");
      if (!signal?.aborted) {
        applyIncomingView(data, "get", Math.round((reqStart + reqEnd) / 2));
        setError(prev => (prev.startsWith("Chưa tải được") ? "" : prev));
      }
    } catch (problem) {
      if (!signal?.aborted) {
        setError(problem instanceof Error ? problem.message : "Chưa tải được bàn Baccarat Cánh Cụt & Sóc Nâu");
      }
    } finally {
      getInFlightRef.current = false;
      if (pendingForcedReloadRef.current && !signal?.aborted) {
        pendingForcedReloadRef.current = false;
        void loadRef.current(signal, false);
      }
    }
  }, [applyIncomingView]);

  useEffect(() => {
    loadRef.current = load;
  }, [load]);

  const flushBetsRef = useRef<() => Promise<void>>(async () => {});

  const flushBets = useCallback(async () => {
    clearFlushTimer();
    if (postInFlightRef.current) return;
    const target = desiredRef.current;
    if (!target || target.roundNumber !== activeRoundRef.current || activePhaseRef.current !== "betting") {
      dirtyRef.current = false;
      desiredRef.current = null;
      return;
    }

    const sentRound = target.roundNumber;
    const sentBets: Required<BaccaratBets> = { ...target.bets };
    postInFlightRef.current = true;
    setSyncStatus("syncing");
    const reqStart = Date.now();

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "setBets",
          roundNumber: sentRound,
          bets: sentBets,
        }),
      });
      const reqEnd = Date.now();
      const data = await res.json() as BaccaratLiveView & { error?: string };
      if (!res.ok) {
        desiredRef.current = null;
        dirtyRef.current = false;
        setSyncStatus("idle");
        setError(data.error || "Chưa đồng bộ được phỉnh cược");
        void load();
        return;
      }

      applyIncomingView(data, "post", Math.round((reqStart + reqEnd) / 2));
      setError("");

      const latestDesired = desiredRef.current;
      const unchanged = !latestDesired
        || latestDesired.roundNumber !== sentRound
        || baccaratSameBets(latestDesired.bets, sentBets);

      if (unchanged) {
        dirtyRef.current = false;
        desiredRef.current = null;
        const confirmed = normalizeBaccaratBets(data.table.myBets);
        setLocalBets(confirmed);
        const confirmedTotal = baccaratTotalStake(confirmed);
        setSyncStatus(confirmedTotal > 0 ? "synced" : "idle");
        if (confirmedTotal > 0) setLastBets({ ...confirmed });
      }
    } catch (problem) {
      desiredRef.current = null;
      dirtyRef.current = false;
      setSyncStatus("idle");
      setError(problem instanceof Error ? problem.message : "Mất kết nối khi đồng bộ phỉnh cược");
      void load();
    } finally {
      postInFlightRef.current = false;
      const pending = desiredRef.current;
      if (pending && pending.roundNumber === activeRoundRef.current && activePhaseRef.current === "betting") {
        void flushBetsRef.current();
      }
    }
  }, [applyIncomingView, clearFlushTimer, load]);

  useEffect(() => {
    flushBetsRef.current = flushBets;
  }, [flushBets]);

  const queueBetSync = useCallback((roundNumber: number, nextBets: Required<BaccaratBets>, phaseEndsAt: number) => {
    dirtyRef.current = true;
    desiredRef.current = { roundNumber, bets: { ...nextBets } };
    setSyncStatus("syncing");
    clearFlushTimer();

    const remainingMs = phaseEndsAt - (Date.now() + clockOffsetRef.current);
    if (remainingMs < 2_000) {
      void flushBets();
    } else {
      flushTimerRef.current = window.setTimeout(() => {
        flushTimerRef.current = null;
        void flushBets();
      }, 150);
    }
  }, [clearFlushTimer, flushBets]);

  // Cleanup pending timers on unmount
  useEffect(() => () => {
    clearFlushTimer();
    if (phaseTimerRef.current !== null) window.clearTimeout(phaseTimerRef.current);
  }, [clearFlushTimer]);

  // Smart 1.1s polling (paused when document.hidden) + foreground refresh
  useEffect(() => {
    const controller = new AbortController();
    const initial = window.setTimeout(() => {
      void load(controller.signal);
    }, 0);

    const tick = () => {
      if (!document.hidden && !postInFlightRef.current) {
        void load(controller.signal);
      }
    };
    const interval = window.setInterval(tick, 1_100);
    const onVisible = () => {
      if (!document.hidden) void load(controller.signal, true);
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);

    return () => {
      window.clearTimeout(initial);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      controller.abort();
    };
  }, [load]);

  // Phase-boundary precision fetch (~120ms after phaseEndsAt)
  const phaseEndsAt = view?.table.phaseEndsAt;
  const currentRoundNum = view?.table.roundNumber;
  const currentPhase = view?.table.phase;
  useEffect(() => {
    if (phaseTimerRef.current !== null) {
      window.clearTimeout(phaseTimerRef.current);
      phaseTimerRef.current = null;
    }
    if (!phaseEndsAt) return;
    const syncedNow = Date.now() + clockOffset;
    const delay = Math.max(80, phaseEndsAt - syncedNow + 120);
    phaseTimerRef.current = window.setTimeout(() => {
      phaseTimerRef.current = null;
      if (!document.hidden) void load(undefined, true);
    }, delay);

    return () => {
      if (phaseTimerRef.current !== null) {
        window.clearTimeout(phaseTimerRef.current);
        phaseTimerRef.current = null;
      }
    };
  }, [phaseEndsAt, currentRoundNum, currentPhase, clockOffset, load]);

  // Synchronized 8s card reveal choreography driven by server phaseStartedAt
  const revealResult = view?.table.phase === "revealing" ? view.table.currentResult : undefined;
  const phaseStartedAt = view?.table.phaseStartedAt ?? 0;

  const myRevealingRound = useMemo(() => {
    if (!revealResult || !view) return undefined;
    return view.recent.find(r => r.round === revealResult.round && r.shoeNumber === revealResult.shoeNumber);
  }, [revealResult, view]);

  useEffect(() => {
    myRevealingRoundRef.current = myRevealingRound;
  }, [myRevealingRound]);

  useEffect(() => {
    if (!revealResult || !phaseEndsAt) return;
    let rafId = 0;

    // If we joined this revealing round already past settlement, avoid firing retroactive sound cues
    const initialElapsed = Date.now() + clockOffset - phaseStartedAt;
    const initialNextSec = Math.max(0, Math.ceil((phaseEndsAt - (Date.now() + clockOffset)) / 1000));
    const initialState = computeRevealStep(revealResult, initialElapsed, initialNextSec);

    if (lastAudioStepRef.current.round !== revealResult.round) {
      lastAudioStepRef.current = {
        round: revealResult.round,
        step: initialState.settled ? 11 : 0,
      };
    }

    let lastKey = "";
    const stepLoop = () => {
      const syncedNow = Date.now() + clockOffset;
      const elapsed = Math.max(0, syncedNow - phaseStartedAt);
      const nextSec = Math.max(0, Math.ceil((phaseEndsAt - syncedNow) / 1000));
      const next = computeRevealStep(revealResult, elapsed, nextSec);
      const key = `${next.round}:${next.cueStep}:${next.nextSec}`;

      if (key !== lastKey) {
        lastKey = key;
        setRevealState(prev =>
          prev.round === next.round && prev.cueStep === next.cueStep && prev.nextSec === next.nextSec ? prev : next,
        );

        if (soundEnabled && next.cueStep > lastAudioStepRef.current.step) {
          lastAudioStepRef.current = { round: revealResult.round, step: next.cueStep };
          if (next.cueStep === 1 || next.cueStep === 4 || next.cueStep === 7 || next.cueStep === 9) {
            playSound("deal");
          } else if (
            next.cueStep === 2
            || next.cueStep === 3
            || next.cueStep === 5
            || next.cueStep === 6
            || next.cueStep === 8
            || next.cueStep === 10
          ) {
            playSound("flip");
          } else if (next.cueStep === 11) {
            const mine = myRevealingRoundRef.current;
            if (mine) {
              if (revealResult.natural || mine.netCents >= mine.totalStakeCents * 2) {
                playSound("fanfare");
              } else if (mine.netCents > 0) {
                playSound("gain");
              } else if (mine.netCents < 0) {
                playSound("loss");
              }
            } else if (revealResult.natural || revealResult.winner === "tie") {
              playSound("fanfare");
            }
          }
        }
      }

      if (syncedNow < phaseEndsAt) {
        rafId = window.requestAnimationFrame(stepLoop);
      }
    };

    rafId = window.requestAnimationFrame(stepLoop);
    return () => window.cancelAnimationFrame(rafId);
  }, [revealResult, phaseStartedAt, phaseEndsAt, clockOffset, soundEnabled, playSound]);

  const handleUrgentTick = useCallback(() => {
    if (soundEnabled) playSound("tick");
  }, [soundEnabled, playSound]);

  // Derived view states
  const isBetting = view?.table.phase === "betting";
  const isRevealing = view?.table.phase === "revealing" && !!revealResult;
  const activeReveal = isRevealing && revealState.round === revealResult.round ? revealState : null;
  const revealSettled = !!(isRevealing && activeReveal?.settled);
  const settledResult = revealSettled ? revealResult : null;

  // Balance & max stake cap (view.maxStake reflects total allowable stake for this round including myEscrowedCents)
  const balanceCredits = Math.floor((view?.balanceCents ?? 0) / 100);
  const serverMyBets = useMemo(() => normalizeBaccaratBets(view?.table.myBets), [view?.table.myBets]);
  const serverMyStake = baccaratTotalStake(serverMyBets);
  const maxTotalStake = view ? Math.max(view.maxStake, serverMyStake) : 0;

  // Active personal bets shown on felt (local optimistic during betting, settled bets during reveal)
  const myRevealingBets = useMemo(
    () => normalizeBaccaratBets(myRevealingRound?.bets),
    [myRevealingRound?.bets],
  );
  const displayMyBets = isBetting ? localBets : isRevealing ? myRevealingBets : normalizeBaccaratBets();
  const totalBet = baccaratTotalStake(localBets);
  const remainingCanAdd = Math.max(0, maxTotalStake - totalBet);
  const bettingClosed = !view || !isBetting || betSecondsLeft <= 0;

  // Public pool totals & counts per zone (optimistically updated during betting; locked zoneTotals during reveal)
  const zonePoolView = useMemo(() => {
    const totals: Required<BaccaratBets> = { player: 0, banker: 0, tie: 0, playerPair: 0, bankerPair: 0 };
    const counts: Required<Record<BaccaratZone, number>> = { player: 0, banker: 0, tie: 0, playerPair: 0, bankerPair: 0 };
    if (!view) {
      return { totals, counts, totalCredits: 0, bettorCount: 0 };
    }

    if (isRevealing && revealResult) {
      const settledList = Object.values(revealResult.settledBets);
      for (const zone of BACCARAT_ZONES) {
        totals[zone] = revealResult.zoneTotals[zone] ?? 0;
        counts[zone] = settledList.filter(entry => entry.bets[zone] > 0).length;
      }
      return {
        totals,
        counts,
        totalCredits: baccaratTotalStake(totals),
        bettorCount: revealResult.bettorCount,
      };
    }

    const basePool = view.table.publicPool;
    for (const zone of BACCARAT_ZONES) {
      const delta = localBets[zone] - serverMyBets[zone];
      totals[zone] = Math.max(0, (basePool.totals[zone] ?? 0) + delta);
      const countDelta =
        localBets[zone] > 0 && serverMyBets[zone] === 0
          ? 1
          : localBets[zone] === 0 && serverMyBets[zone] > 0
            ? -1
            : 0;
      counts[zone] = Math.max(0, (basePool.counts[zone] ?? 0) + countDelta);
    }
    const totalCredits = baccaratTotalStake(totals);
    const myDeltaBettor =
      totalBet > 0 && serverMyStake === 0
        ? 1
        : totalBet === 0 && serverMyStake > 0
          ? -1
          : 0;
    const bettorCount = Math.max(0, basePool.bettorCount + myDeltaBettor);
    return { totals, counts, totalCredits, bettorCount };
  }, [view, isRevealing, revealResult, localBets, serverMyBets, totalBet, serverMyStake]);

  // Visible cards & progressive score during synchronized reveal
  const shownPlayerCards = useMemo(() => {
    if (!revealResult || !activeReveal) return [];
    return revealResult.playerCards.slice(0, activeReveal.pVisible);
  }, [revealResult, activeReveal]);

  const shownBankerCards = useMemo(() => {
    if (!revealResult || !activeReveal) return [];
    return revealResult.bankerCards.slice(0, activeReveal.bVisible);
  }, [revealResult, activeReveal]);

  const livePlayerPoints = baccaratHandPoints(shownPlayerCards.slice(0, activeReveal?.pUp ?? 0));
  const liveBankerPoints = baccaratHandPoints(shownBankerCards.slice(0, activeReveal?.bUp ?? 0));

  // Hide the in-flight round from Macau roadmap & recent list until cards finish revealing (no spoilers!)
  const visibleHistory = useMemo(() => {
    const raw = view?.table.history ?? [];
    if (isRevealing && revealResult && !revealSettled) {
      return raw.filter(entry => entry.round !== revealResult.round);
    }
    return raw;
  }, [view?.table.history, isRevealing, revealResult, revealSettled]);

  const visibleRecent = useMemo(() => {
    const raw = view?.recent ?? [];
    if (isRevealing && revealResult && !revealSettled) {
      return raw.filter(item => !(item.round === revealResult.round && item.shoeNumber === revealResult.shoeNumber));
    }
    return raw;
  }, [view?.recent, isRevealing, revealResult, revealSettled]);

  // Live settled bettors list for ticker during reveal
  const revealSettledList: BaccaratSettledBet[] = useMemo(() => {
    if (!revealResult) return [];
    return Object.values(revealResult.settledBets).sort((a, b) => b.netCents - a.netCents);
  }, [revealResult]);

  // Instant chip interactions during "betting"
  const placeChip = (zone: BaccaratZone) => {
    if (!view || !isBetting || betSecondsLeft <= 0) return;
    unlockSound();
    const roomLeft = maxTotalStake - totalBet;
    const drop = Math.min(selectedChip, roomLeft);
    if (drop <= 0) {
      setError("Đã chạm hạn mức cược tối đa khả dụng của ví");
      return;
    }
    setError("");
    if (soundEnabled) playSound("chip");
    const nextBets: Required<BaccaratBets> = { ...localBets, [zone]: localBets[zone] + drop };
    setLocalBets(nextBets);
    setBetStack(prev => [...prev, { zone, amount: drop }]);
    queueBetSync(view.table.roundNumber, nextBets, view.table.phaseEndsAt);
  };

  const undoChip = () => {
    if (!view || !isBetting || betSecondsLeft <= 0 || !betStack.length) return;
    unlockSound();
    const last = betStack[betStack.length - 1];
    const nextBets: Required<BaccaratBets> = {
      ...localBets,
      [last.zone]: Math.max(0, localBets[last.zone] - last.amount),
    };
    setBetStack(prev => prev.slice(0, -1));
    setLocalBets(nextBets);
    setError("");
    if (soundEnabled) playSound("click");
    queueBetSync(view.table.roundNumber, nextBets, view.table.phaseEndsAt);
  };

  const clearBets = () => {
    if (!view || !isBetting || betSecondsLeft <= 0 || totalBet === 0) return;
    unlockSound();
    const zeroBets = normalizeBaccaratBets();
    setLocalBets(zeroBets);
    setBetStack([]);
    setError("");
    if (soundEnabled) playSound("click");
    queueBetSync(view.table.roundNumber, zeroBets, view.table.phaseEndsAt);
  };

  const doubleBets = () => {
    if (!view || !isBetting || betSecondsLeft <= 0 || totalBet <= 0) return;
    if (totalBet * 2 > maxTotalStake) {
      setError(`Tổng cược nhân đôi vượt quá hạn mức ${numberFmt.format(maxTotalStake)} cr`);
      return;
    }
    unlockSound();
    if (soundEnabled) playSound("chip");
    const drops: ChipDrop[] = [];
    for (const zone of orderedZones) {
      if (localBets[zone] > 0) drops.push({ zone, amount: localBets[zone] });
    }
    const nextBets: Required<BaccaratBets> = {
      player: localBets.player * 2,
      banker: localBets.banker * 2,
      tie: localBets.tie * 2,
      playerPair: localBets.playerPair * 2,
      bankerPair: localBets.bankerPair * 2,
    };
    setLocalBets(nextBets);
    setBetStack(prev => [...prev, ...drops]);
    setError("");
    queueBetSync(view.table.roundNumber, nextBets, view.table.phaseEndsAt);
  };

  const rebetLast = () => {
    if (!view || !isBetting || betSecondsLeft <= 0 || !lastBets) return;
    const need = baccaratTotalStake(lastBets);
    if (need < 1) return;
    if (need > maxTotalStake) {
      setError("Số dư hiện chưa đủ để lặp lại mức cược ván trước");
      return;
    }
    unlockSound();
    if (soundEnabled) playSound("chip");
    const nextBets = { ...lastBets };
    setLocalBets(nextBets);
    setBetStack(betsToStack(nextBets));
    setError("");
    queueBetSync(view.table.roundNumber, nextBets, view.table.phaseEndsAt);
  };

  const shoePct = view ? Math.round((view.table.remaining / Math.max(1, view.table.total)) * 100) : 100;
  const canRebet = !!lastBets && baccaratTotalStake(lastBets) > 0 && !baccaratSameBets(lastBets, localBets);

  return (
    <div className="bac-shell game-active-stage" onPointerDownCapture={unlockSound}>
      {/* Live Broadcast Header — Thế Giới Muôn Màu */}
      <header className="bac-header">
        <div className="bac-brand">
          <div className="bac-eyebrow-row">
            <span className="bac-live-badge" role="status">
              <i className="bac-live-dot" aria-hidden="true" />
              LIVE · PHÒNG CHUNG 20s
            </span>
            <span className="bac-eyebrow">
              <Crown size={13} aria-hidden="true" /> THẾ GIỚI MUÔN MÀU
            </span>
            {view && (
              <span className="bac-round-pill">Ván #{view.table.roundNumber}</span>
            )}
          </div>

          <div className="bac-title-row">
            <h1>Baccarat Cánh Cụt &amp; Sóc Nâu</h1>
            {view && (
              <span className="bac-shoe-pill" title="Còn lại trong hộp 8 bộ bài (tự tráo dưới 48 lá)">
                <Layers size={14} aria-hidden="true" />
                Hộp #{view.table.shoeNumber} · {view.table.remaining}/{view.table.total} lá
              </span>
            )}
            {view && (
              <span className="bac-pool-pill" data-active={zonePoolView.totalCredits > 0 || undefined}>
                <Users size={14} aria-hidden="true" />
                {zonePoolView.bettorCount} người cược · Tổng bàn {numberFmt.format(zonePoolView.totalCredits)} cr
              </span>
            )}
          </div>
        </div>

        <div className="bac-header-actions">
          <Button variant="secondary" onClick={() => setGuide(true)}>
            <BookOpen size={15} aria-hidden="true" /> Luật &amp; Tỉ lệ
          </Button>

          {view && (
            <div className="games-wallet" data-baccarat-balance={view.balanceCents}>
              <Coins size={18} aria-hidden="true" />
              <div>
                <span>Số dư credits</span>
                <strong>{formatCredits(view.balanceCents)}</strong>
              </div>
            </div>
          )}
        </div>
      </header>

      {error && <p className="games-error" role="alert">{error}</p>}

      {view?.cupidPartnerId && (
        <p className="bac-cupid-strip">
          <Heart size={13} aria-hidden="true" /> Đang chia sẻ ví Cupid — hạn mức tối đa mỗi ván được bảo vệ an toàn cho cả hai.
        </p>
      )}

      {/* Centerpiece Sunlit Storybook Mint-Meadow 3D Felt Table */}
      <section className="bac-table" aria-label="Bàn Baccarat Cánh Cụt và Sóc Nâu Live 20 giây">
        <div className="bac-shoe-bar" aria-hidden="true">
          <div className="bac-shoe-fill" style={{ width: `${shoePct}%` }} />
        </div>

        <div className="bac-watermark" aria-hidden="true">
          ĐỘI CÁNH CỤT VS CHỊ SÓC NÂU · HÒA THƯỞNG 8:1
        </div>

        {/* Dual Card Reveal Stage + Center 60fps SVG Countdown / Verdict */}
        <div className="bac-arena">
          {/* PLAYER SIDE — ĐỘI CÁNH CỤT (CON) */}
          <div
            className="bac-side bac-side-player"
            data-winner={settledResult?.winner === "player" || undefined}
            data-natural={(settledResult?.natural && settledResult.playerPoints >= 8) || undefined}
          >
            <div className="bac-side-head">
              <span className="bac-side-tag">
                <PenguinMascot size={28} className="bac-mascot-inline" />
                <span>Đội Cánh Cụt (Con)</span>
              </span>
              <span className="bac-score-medallion">
                {isRevealing && activeReveal && activeReveal.pUp > 0 ? livePlayerPoints : "—"}
              </span>
            </div>
            <div className="bac-cards-row">
              {isRevealing && revealResult && activeReveal ? (
                shownPlayerCards.map((card, idx) => (
                  <PlayingCard3D
                    key={`p-${revealResult.round}-${idx}`}
                    card={card}
                    faceUp={idx < activeReveal.pUp}
                    squeezing={activeReveal.squeezing === `p${idx + 1}`}
                    sideways={idx === 2}
                  />
                ))
              ) : (
                <>
                  <div className="bac-card-ghost">P1</div>
                  <div className="bac-card-ghost">P2</div>
                </>
              )}
            </div>
          </div>

          {/* CENTER LIVE CLOCK / DEALING / VERDICT COLUMN */}
          <div className="bac-verdict-column">
            {!view ? (
              <div className="bac-vs-badge">
                <span><LoaderCircle size={20} className="spin" aria-hidden="true" /></span>
                <small>Đang vào bàn chung…</small>
              </div>
            ) : isBetting ? (
              <BettingCountdownRing
                key={view.table.roundNumber}
                roundNumber={view.table.roundNumber}
                phaseEndsAt={view.table.phaseEndsAt}
                betDurationMs={view.table.betDurationMs}
                clockOffset={clockOffset}
                lastResult={view.table.lastResult}
                onUrgentTick={handleUrgentTick}
                onSecondsChange={setBetSecondsLeft}
              />
            ) : settledResult ? (
              <div
                className="bac-verdict-banner"
                data-winner={settledResult.winner}
                data-natural={settledResult.natural || undefined}
                role="status"
              >
                {settledResult.natural && (
                  <span className="bac-natural-chip">
                    ✨ NATURAL {Math.max(settledResult.playerPoints, settledResult.bankerPoints)}!
                  </span>
                )}
                <strong>
                  {settledResult.winner === "player"
                    ? "CÁNH CỤT THẮNG!"
                    : settledResult.winner === "banker"
                      ? "SÓC NÂU THẮNG!"
                      : "BẮT TAY HÒA · ×9!"}
                </strong>

                {myRevealingRound ? (
                  <span
                    className="bac-verdict-net"
                    data-gain={myRevealingRound.netCents > 0 ? "win" : myRevealingRound.netCents < 0 ? "loss" : "push"}
                  >
                    {myRevealingRound.netCents > 0
                      ? `+${formatCredits(myRevealingRound.netCents)} cr`
                      : myRevealingRound.netCents < 0
                        ? `${formatCredits(myRevealingRound.netCents)} cr`
                        : "Hòa hoàn cược"}
                  </span>
                ) : (
                  <span className="bac-verdict-net" data-gain="watch">
                    Đang theo dõi
                  </span>
                )}

                {(settledResult.playerPair || settledResult.bankerPair) && (
                  <small className="bac-pair-hit">
                    {[settledResult.playerPair ? "Đôi Cánh Cụt ×12" : "", settledResult.bankerPair ? "Đôi Sóc Nâu ×12" : ""]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                )}

                <span className="bac-next-countdown">
                  <Clock size={12} aria-hidden="true" /> Ván mới sau {activeReveal?.nextSec ?? 0}s…
                </span>
              </div>
            ) : (
              <div className="bac-dealing-badge" role="status">
                <span className="bac-dealing-emblem">
                  <Sparkles size={18} aria-hidden="true" />
                </span>
                <strong>ĐANG LẬT BÀI</strong>
                <small>Ván #{view.table.roundNumber} · Đã khóa cược</small>
              </div>
            )}
          </div>

          {/* BANKER SIDE — ĐỘI CHỊ SÓC NÂU (CÁI) */}
          <div
            className="bac-side bac-side-banker"
            data-winner={settledResult?.winner === "banker" || undefined}
            data-natural={(settledResult?.natural && settledResult.bankerPoints >= 8) || undefined}
          >
            <div className="bac-side-head">
              <span className="bac-score-medallion">
                {isRevealing && activeReveal && activeReveal.bUp > 0 ? liveBankerPoints : "—"}
              </span>
              <span className="bac-side-tag">
                <span>Đội Chị Sóc Nâu (Cái)</span>
                <SquirrelMascot size={28} className="bac-mascot-inline" />
              </span>
            </div>
            <div className="bac-cards-row">
              {isRevealing && revealResult && activeReveal ? (
                shownBankerCards.map((card, idx) => (
                  <PlayingCard3D
                    key={`b-${revealResult.round}-${idx}`}
                    card={card}
                    faceUp={idx < activeReveal.bUp}
                    squeezing={activeReveal.squeezing === `b${idx + 1}`}
                    sideways={idx === 2}
                  />
                ))
              ) : (
                <>
                  <div className="bac-card-ghost">B1</div>
                  <div className="bac-card-ghost">B2</div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* 5 Multi-Spot Betting Zones with Mascots, Public Pool Totals, Crowd Heat Bars & Personal Chip Towers */}
        <div className="bac-felt-zones" role="group" aria-label="Các cửa đặt cược Baccarat">
          {orderedZones.map(zone => {
            const myAmount = displayMyBets[zone];
            const poolTotal = zonePoolView.totals[zone];
            const poolCount = zonePoolView.counts[zone];
            const heatPct = zonePoolView.totalCredits > 0
              ? Math.round((poolTotal / zonePoolView.totalCredits) * 100)
              : 0;
            const won = settledResult
              ? (zone === "player" && settledResult.winner === "player")
                || (zone === "banker" && settledResult.winner === "banker")
                || (zone === "tie" && settledResult.winner === "tie")
                || (zone === "playerPair" && settledResult.playerPair)
                || (zone === "bankerPair" && settledResult.bankerPair)
              : false;
            const pushed = Boolean(
              settledResult
              && settledResult.winner === "tie"
              && (zone === "player" || zone === "banker")
              && myAmount > 0,
            );
            const chips = chipStackForAmount(myAmount);

            return (
              <button
                key={zone}
                type="button"
                className={`bac-zone bac-zone-${zone}`}
                data-has-bet={myAmount > 0 || undefined}
                data-has-pool={poolTotal > 0 || undefined}
                data-won={won || undefined}
                data-push={pushed || undefined}
                disabled={bettingClosed}
                onClick={() => placeChip(zone)}
              >
                <div className="bac-zone-head">
                  <span className="bac-zone-title">
                    {zone === "player" && <PenguinMascot size={28} className="bac-mascot-inline" />}
                    {zone === "banker" && <SquirrelMascot size={28} className="bac-mascot-inline" />}
                    <strong>{zoneMeta[zone].label}</strong>
                  </span>
                  <span className="bac-zone-odds">{zoneMeta[zone].odds}</span>
                </div>
                <small className="bac-zone-sub">{zoneMeta[zone].sub}</small>

                {/* Public Pool Metric + Crowd Heat Bar */}
                <div className="bac-zone-pool">
                  <div className="bac-zone-pool-row">
                    <span className="bac-zone-pool-text">
                      Cả bàn: <strong>{numberFmt.format(poolTotal)} cr</strong>
                      {poolCount > 0 ? ` · ${poolCount} người` : ""}
                    </span>
                    {zonePoolView.totalCredits > 0 && (
                      <span className="bac-zone-heat-pct">{heatPct}%</span>
                    )}
                  </div>
                  <div className="bac-heat-track" aria-hidden="true">
                    <div className="bac-heat-fill" style={{ width: `${heatPct}%` }} />
                  </div>
                </div>

                {/* Personal Chip Tower */}
                {myAmount > 0 && (
                  <div className="bac-zone-chips" aria-label={`Bạn đã cược ${myAmount} credits`}>
                    <div className="bac-chip-tower" aria-hidden="true">
                      {chips.map((tone, i) => (
                        <span
                          key={i}
                          className="bac-mini-chip"
                          data-tone={tone}
                          style={{ "--stack-i": i } as CSSProperties}
                        />
                      ))}
                    </div>
                    <span className="bac-bet-pill">
                      Bạn: {numberFmt.format(myAmount)} cr
                    </span>
                    {pushed && <span className="bac-push-tag">Hoàn cược</span>}
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {/* Public Live Bettors Ticker ("Phỉnh đang trên bàn") */}
        <div className="bac-bettors-strip" aria-label="Danh sách thành viên đang đặt cược">
          <div className="bac-bettors-head">
            <span className="bac-bettors-title">
              <Users size={14} aria-hidden="true" />
              {isRevealing && revealSettled && revealResult
                ? `Kết quả phỉnh · Ván #${revealResult.round}`
                : "Phỉnh đang trên bàn"}
            </span>
            {zonePoolView.bettorCount > 0 && (
              <span className="bac-bettors-count">{zonePoolView.bettorCount} người chơi</span>
            )}
          </div>

          <div className="bac-bettors-feed">
            {isRevealing && revealResult ? (
              revealSettledList.length > 0 ? (
                revealSettledList.map(entry => (
                  <span
                    key={entry.memberId}
                    className="bac-bettor-chip"
                    data-settled={revealSettled || undefined}
                    data-gain={revealSettled ? (entry.netCents > 0 ? "win" : entry.netCents < 0 ? "loss" : "push") : undefined}
                  >
                    <strong>{entry.name}:</strong>{" "}
                    {revealSettled ? (
                      <em className="bac-bettor-payout">
                        {entry.netCents === 0 ? "Hòa hoàn cược" : formatSignedNet(entry.netCents)}
                      </em>
                    ) : (
                      <span>{formatBetsBrief(entry.bets)}</span>
                    )}
                  </span>
                ))
              ) : (
                <p className="bac-bettors-empty">
                  Ván #{revealResult.round} không có người đặt cược · Bàn tự động mở cược ván mới ngay sau đây!
                </p>
              )
            ) : view && view.table.publicPool.bettors.length > 0 ? (
              view.table.publicPool.bettors.map(bettor => (
                <span key={bettor.memberId} className="bac-bettor-chip">
                  <strong>{bettor.name}:</strong>{" "}
                  <span>{formatBetsBrief(bettor.bets)}</span>
                </span>
              ))
            ) : totalBet > 0 ? (
              <span className="bac-bettor-chip" data-syncing="true">
                <strong>Bạn:</strong> <span>{formatBetsBrief(localBets)}</span>
              </span>
            ) : (
              <p className="bac-bettors-empty">
                Bàn đang tự xoay tua liên tục 20s/ván · Chọn phỉnh bên dưới để vào cược ngay!
              </p>
            )}
          </div>
        </div>

        {/* Clay Chip Rack & Instant Auto-Sync Controls Dock */}
        <div className="bac-controls-dock">
          <div className="bac-chips-rack" role="group" aria-label="Chọn mệnh giá phỉnh">
            {chipDenominations.map(chip => (
              <button
                key={chip.value}
                type="button"
                className="bac-clay-chip"
                data-tone={chip.tone}
                aria-pressed={selectedChip === chip.value}
                disabled={bettingClosed}
                onClick={() => {
                  unlockSound();
                  if (soundEnabled) playSound("click");
                  setSelectedChip(chip.value);
                }}
              >
                <span>{chip.label}</span>
              </button>
            ))}
          </div>

          <div className="bac-action-row">
            <div className="bac-utility-btns">
              <button
                type="button"
                className="bac-util-btn"
                disabled={bettingClosed || !betStack.length}
                onClick={undoChip}
              >
                <RotateCcw size={15} aria-hidden="true" /> Hoàn tác
              </button>
              <button
                type="button"
                className="bac-util-btn"
                disabled={bettingClosed || totalBet === 0}
                onClick={clearBets}
              >
                <Trash2 size={15} aria-hidden="true" /> Xóa
              </button>
              <button
                type="button"
                className="bac-util-btn"
                disabled={bettingClosed || !canRebet}
                onClick={rebetLast}
              >
                <CopyPlus size={15} aria-hidden="true" /> Cược lại
              </button>
              <button
                type="button"
                className="bac-util-btn"
                disabled={bettingClosed || totalBet === 0 || totalBet * 2 > maxTotalStake}
                onClick={doubleBets}
              >
                ×2 Cược
              </button>
            </div>

            <div
              className="bac-sync-badge"
              role="status"
              data-state={
                isRevealing
                  ? "locked"
                  : syncStatus === "syncing"
                    ? "syncing"
                    : totalBet > 0
                      ? "confirmed"
                      : "ready"
              }
            >
              {isRevealing ? (
                <>
                  <Lock size={15} aria-hidden="true" />
                  <span>
                    {revealSettled
                      ? `Đã quyết toán · Ván mới sau ${activeReveal?.nextSec ?? 0}s`
                      : "Đã khóa cược · Đang lật bài"}
                  </span>
                </>
              ) : syncStatus === "syncing" ? (
                <>
                  <LoaderCircle size={15} className="spin" aria-hidden="true" />
                  <span>Đang đồng bộ…</span>
                </>
              ) : totalBet > 0 ? (
                <>
                  <CheckCircle2 size={15} aria-hidden="true" />
                  <span>Đã khóa phỉnh lên bàn · {numberFmt.format(totalBet)} cr</span>
                </>
              ) : (
                <>
                  <Sparkles size={15} aria-hidden="true" />
                  <span>Chạm cửa để vào phỉnh · Tự chia sau {betSecondsLeft}s</span>
                </>
              )}
            </div>
          </div>

          <div className="bac-wallet-footnote">
            <span>
              Tổng cược của bạn: <strong>{numberFmt.format(isBetting ? totalBet : baccaratTotalStake(displayMyBets))}</strong> cr
            </span>
            <span>
              Còn có thể thêm: <strong>{numberFmt.format(remainingCanAdd)}</strong> cr (Ví hiện tại: {numberFmt.format(balanceCredits)} cr)
            </span>
          </div>
        </div>
      </section>

      {/* Authentic Macau Scoreboard (Big Road + Bead Plate) */}
      <MacauRoadmapPanel history={visibleHistory} />

      {/* Personal Recent Settled Hands */}
      <RecentHandsLedger recent={visibleRecent} />

      {guide && (
        <Dialog onClose={() => setGuide(false)} title="Luật chơi & Tỉ lệ Baccarat Cánh Cụt & Sóc Nâu">
          <div className="bac-guide-body">
            <ul>
              <li><strong>Phòng chung 24/7 xoay tua 20s:</strong> Bàn tự mở cược <strong>20 giây</strong> rồi tự chia bài và lật đồng bộ <strong>8 giây</strong> cho toàn bộ thành viên trong CLB (kể cả khi không ai đặt cược).</li>
              <li><strong>Thả phỉnh tức thì &amp; hoàn cược tự do:</strong> Chọn phỉnh và chạm vào cửa của Đội Cánh Cụt hoặc Chị Sóc Nâu — tiền được ký quỹ ngay lên bàn. Bạn có thể <strong>Hoàn tác</strong> hoặc <strong>Xóa</strong> để nhận lại 100% credits bất kỳ lúc nào trước khi hết 20 giây!</li>
              <li><strong>Cách tính điểm:</strong> A = 1 điểm; 2–9 = đúng số nút; 10, J, Q, K = 0 điểm. Tổng chỉ lấy hàng đơn vị (ví dụ 7 + 8 = 15 tính <strong>5 điểm</strong>), tối đa <strong>9 điểm</strong>.</li>
              <li><strong>Thắng tự nhiên (Natural):</strong> Nếu 2 lá đầu của Đội Cánh Cụt (Con) hoặc Đội Chị Sóc Nâu (Cái) đạt <strong>8 hoặc 9 điểm</strong>, ván đấu kết thúc ngay lập tức không cần rút lá thứ 3.</li>
              <li><strong>Rút lá thứ 3 chuẩn Punto Banco:</strong> Đội Cánh Cụt (Con) rút khi 0–5 điểm, dừng ở 6–7. Đội Chị Sóc Nâu (Cái) rút theo bảng chuẩn phụ thuộc điểm Cái và lá thứ 3 của Con.</li>
              <li><strong>Tỉ lệ trả thưởng:</strong>
                <br />• <strong>Đội Cánh Cụt (Con):</strong> 1 ăn 1 (Hòa hoàn tiền).
                <br />• <strong>Đội Chị Sóc Nâu (Cái):</strong> 1 ăn 0,95 (Hòa hoàn tiền).
                <br />• <strong>Bắt Tay Hòa (Hòa):</strong> 1 ăn 8 (nhận tổng ×9).
                <br />• <strong>Đôi Cánh Cụt / Đôi Sóc Nâu:</strong> 1 ăn 11 (nhận tổng ×12) khi 2 lá đầu của đội đó cùng hạng.
              </li>
            </ul>
            <Button onClick={() => setGuide(false)}>Đã hiểu</Button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
