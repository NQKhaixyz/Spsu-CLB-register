"use client";

import {
  ArrowRight,
  BookOpen,
  Bot,
  Coins,
  Copy,
  Crown,
  Dices,
  Flag,
  Heart,
  Sparkles,
  Swords,
  Trophy,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from "react";
import {
  LUDO_BOT_PAYOUT_PERCENT,
  LUDO_GATE_INDEX,
  LUDO_HOME_COORDS,
  LUDO_HORSES_PER_PLAYER,
  LUDO_START_INDEX,
  LUDO_TEAMS,
  LUDO_TRACK_COORDS,
  LUDO_TRACK_LENGTH,
  LUDO_TURN_MS,
  ludoHorseCoord,
  ludoHorsePathCoords,
  ludoLegalMoves,
  ludoRoomPotCents,
  ludoSeatsForCount,
  type LudoMoveOption,
  type LudoPlayer,
  type LudoSeat,
} from "../lib/co-ca-ngua";
import { formatCredits, type LudoCreditsView } from "../lib/games";
import { useGameRoomFocus } from "./game-room-focus";
import { useGameSound } from "./game-sound";
import { Button, Dialog, Field } from "./ui";

const endpoint = "/api/games/co-ca-ngua";
const coverArt = "/games/covers/co-ca-ngua-cover.jpg";
const invitePattern = /^[A-HJ-NP-Z2-9]{6}$/;
const stakePresets = [0, 10, 50, 100, 500, 1000] as const;
const numberFmt = new Intl.NumberFormat("vi-VN");

type Snapshot = LudoCreditsView & { revision: number };

const paddockPlacement: Record<LudoSeat, { gridArea: string; badge: string }> = {
  0: { gridArea: "1 / 1 / 7 / 7", badge: "Dâu Tây" },
  1: { gridArea: "1 / 10 / 7 / 16", badge: "Biển Xanh" },
  2: { gridArea: "10 / 10 / 16 / 16", badge: "Nắng Vàng" },
  3: { gridArea: "10 / 1 / 16 / 7", badge: "Cỏ Mây" },
};

const diceFaceTransforms: Record<number, string> = {
  1: "rotateX(0deg) rotateY(0deg)",
  2: "rotateX(-90deg) rotateY(0deg)",
  3: "rotateX(0deg) rotateY(-90deg)",
  4: "rotateX(0deg) rotateY(90deg)",
  5: "rotateX(90deg) rotateY(0deg)",
  6: "rotateX(0deg) rotateY(180deg)",
};

const dicePipLayout: Record<number, readonly number[]> = {
  1: [4],
  2: [2, 6],
  3: [2, 4, 6],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function LudoDice3D({ value, rolling, accentColor }: {
  value: number;
  rolling: boolean;
  accentColor?: string;
}) {
  const safeValue = value >= 1 && value <= 6 ? value : 6;
  return (
    <div
      className="ludo-dice-stage"
      data-rolling={rolling || undefined}
      style={{ "--ludo-die-glow": accentColor ?? "#f0c975" } as CSSProperties}
      aria-label={`Xúc xắc mặt ${safeValue}`}
    >
      <div className="ludo-dice-cube" style={!rolling ? { transform: diceFaceTransforms[safeValue] } : undefined}>
        {[1, 2, 3, 4, 5, 6].map(face => {
          const activePips = dicePipLayout[face];
          return (
            <div key={face} className={`ludo-dice-face ludo-dice-face-${face}`} data-face={face}>
              {Array.from({ length: 9 }, (_, pip) => (
                <span
                  key={pip}
                  className={activePips.includes(pip) ? "ludo-pip active" : "ludo-pip"}
                  data-one={face === 1 || undefined}
                  data-six={face === 6 || undefined}
                />
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function HorseMascot({
  seat,
  mood = "idle",
  crowned = false,
  className = "",
}: {
  seat: LudoSeat;
  mood?: "idle" | "excited" | "dizzy" | "resting";
  crowned?: boolean;
  className?: string;
}) {
  const palette: Record<LudoSeat, { body: string; shade: string; belly: string; mane: string; cheek: string }> = {
    0: { body: "#ff88a6", shade: "#e65378", belly: "#ffd1df", mane: "#ff4774", cheek: "#ff4f79" },
    1: { body: "#6fc5ff", shade: "#2f8be6", belly: "#d7f0ff", mane: "#236fd1", cheek: "#ff7e9f" },
    2: { body: "#ffd257", shade: "#e89b12", belly: "#fff4c7", mane: "#f59e0b", cheek: "#ff7c7c" },
    3: { body: "#5ae09a", shade: "#20a864", belly: "#d6ffea", mane: "#178f54", cheek: "#ff8aa5" },
  };
  const p = palette[seat];

  return (
    <svg
      viewBox="0 0 64 64"
      className={`ludo-horse-svg ${className}`}
      aria-hidden="true"
    >
      {/* Cute drop shadow */}
      <ellipse cx="32" cy="57" rx="16" ry="4.5" fill="rgba(7, 16, 13, 0.34)" />

      {/* Curly seahorse-pony tail */}
      <path
        d="M17 41 C9 40, 8 31, 14 29 C19 28, 19 35, 14 35"
        fill="none"
        stroke={p.mane}
        strokeWidth="5"
        strokeLinecap="round"
      />
      <path
        d="M17 41 C9 40, 8 31, 14 29 C19 28, 19 35, 14 35"
        fill="none"
        stroke={p.body}
        strokeWidth="2.4"
        strokeLinecap="round"
      />

      {/* Fluffy neck mane */}
      <path
        d="M23 19 C16 21, 15 27, 20 30 C16 32, 16 37, 22 38"
        fill="none"
        stroke={p.mane}
        strokeWidth="5.5"
        strokeLinecap="round"
      />

      {/* Body */}
      <ellipse cx="32" cy="43" rx="14" ry="11" fill={p.body} stroke={p.shade} strokeWidth="2" />
      <ellipse cx="34" cy="44" rx="8.5" ry="6.5" fill={p.belly} opacity="0.88" />

      {/* Tiny cute front hooves */}
      <rect x="23" y="49" width="6.5" height="7" rx="3" fill={p.body} stroke={p.shade} strokeWidth="1.6" />
      <rect x="35" y="49" width="6.5" height="7" rx="3" fill={p.body} stroke={p.shade} strokeWidth="1.6" />
      <path d="M23.5 53.5 H29" stroke="#f7cf73" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M35.5 53.5 H41" stroke="#f7cf73" strokeWidth="2.2" strokeLinecap="round" />

      {/* Chibi Head */}
      <ellipse cx="34" cy="25" rx="14.5" ry="12.5" fill={p.body} stroke={p.shade} strokeWidth="2" />
      {/* Little rounded snout */}
      <ellipse cx="43" cy="27.5" rx="6.5" ry="5" fill={p.belly} stroke={p.shade} strokeWidth="1.5" />

      {/* Cute ears */}
      <path d="M24 15 L21 7 L29 13 Z" fill={p.body} stroke={p.shade} strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M36 14 L40 6 L43 15 Z" fill={p.body} stroke={p.shade} strokeWidth="1.8" strokeLinejoin="round" />

      {/* Signature cute accessory */}
      {seat === 0 && (
        <g transform="translate(27, 8)">
          <ellipse cx="-4" cy="3" rx="5" ry="3.4" transform="rotate(-18 -4 3)" fill="#ff3b6b" stroke="#fff" strokeWidth="1" />
          <ellipse cx="4" cy="3" rx="5" ry="3.4" transform="rotate(18 4 3)" fill="#ff3b6b" stroke="#fff" strokeWidth="1" />
          <circle cx="0" cy="3.5" r="2.6" fill="#ffe169" />
        </g>
      )}
      {seat === 1 && (
        <g transform="translate(31, 6)">
          <circle cx="-4" cy="5" r="3" fill="#b8ebff" stroke="#ffffff" strokeWidth="1.2" opacity="0.95" />
          <circle cx="1" cy="2.5" r="3.8" fill="#d9f5ff" stroke="#ffffff" strokeWidth="1.2" opacity="0.95" />
          <circle cx="6" cy="5.5" r="2.6" fill="#b8ebff" stroke="#ffffff" strokeWidth="1.2" opacity="0.95" />
        </g>
      )}
      {seat === 2 && (
        <g transform="translate(30, 3)">
          <path d="M2 10 L5 1 L8 10 Z" fill="#ffe066" stroke="#c97a00" strokeWidth="1.2" strokeLinejoin="round" />
          <circle cx="5" cy="1.2" r="2" fill="#fff7b2" />
        </g>
      )}
      {seat === 3 && (
        <g transform="translate(28, 4)">
          <path d="M5 10 Q5 5 5 3" stroke="#188750" strokeWidth="2" strokeLinecap="round" />
          <circle cx="2.5" cy="3.5" r="3" fill="#82f7b8" stroke="#188750" strokeWidth="1.1" />
          <circle cx="7.5" cy="3.5" r="3" fill="#82f7b8" stroke="#188750" strokeWidth="1.1" />
        </g>
      )}

      {/* Golden Winner Crown */}
      {crowned && (
        <path
          d="M22 12 L24 4 L30 9 L34 3 L38 9 L44 4 L46 12 Z"
          fill="#ffd866"
          stroke="#b4690e"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
      )}

      {/* Kawaii Eyes & Blush */}
      {mood === "dizzy" ? (
        <>
          <path d="M26 21 L30 25 M30 21 L26 25" stroke="#2d1e2f" strokeWidth="2" strokeLinecap="round" />
          <path d="M36 21 L40 25 M40 21 L36 25" stroke="#2d1e2f" strokeWidth="2" strokeLinecap="round" />
          <circle cx="43" cy="29" r="1.8" fill="#2d1e2f" />
        </>
      ) : (
        <>
          <ellipse cx="28" cy="23.5" rx="2.7" ry="3.2" fill="#23192d" />
          <circle cx="27.2" cy="22.3" r="1.1" fill="#ffffff" />
          <circle cx="29" cy="24.6" r="0.55" fill="#ffffff" />
          <ellipse cx="38" cy="23.5" rx="2.7" ry="3.2" fill="#23192d" />
          <circle cx="37.2" cy="22.3" r="1.1" fill="#ffffff" />
          <circle cx="39" cy="24.6" r="0.55" fill="#ffffff" />
          {mood === "excited" ? (
            <path d="M40.5 28 Q43.5 31.5 46.5 28" fill="none" stroke="#6c3040" strokeWidth="1.8" strokeLinecap="round" />
          ) : (
            <path d="M41.5 28.5 Q43.5 30.3 45.5 28.5" fill="none" stroke="#6c3040" strokeWidth="1.5" strokeLinecap="round" />
          )}
        </>
      )}
      <ellipse cx="23.5" cy="27.5" rx="3" ry="1.8" fill={p.cheek} opacity="0.58" />
      <ellipse cx="41" cy="26.5" rx="2.5" ry="1.5" fill={p.cheek} opacity="0.52" />
    </svg>
  );
}

function CenterCastleSvg() {
  return (
    <svg viewBox="0 0 48 48" className="ludo-castle-svg" aria-hidden="true">
      <defs>
        <linearGradient id="castleGold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff3b0" />
          <stop offset="55%" stopColor="#f0c975" />
          <stop offset="100%" stopColor="#c48a28" />
        </linearGradient>
      </defs>
      <circle cx="24" cy="24" r="21" fill="rgba(255, 224, 130, 0.2)" />
      {/* Left & Right side turrets */}
      <rect x="8" y="21" width="8" height="19" rx="2" fill="#f7ead2" stroke="#c8922f" strokeWidth="1.4" />
      <path d="M7 21 L12 12 L17 21 Z" fill="url(#castleGold)" stroke="#b07519" strokeWidth="1.2" />
      <rect x="32" y="21" width="8" height="19" rx="2" fill="#f7ead2" stroke="#c8922f" strokeWidth="1.4" />
      <path d="M31 21 L36 12 L41 21 Z" fill="url(#castleGold)" stroke="#b07519" strokeWidth="1.2" />
      {/* Main Keep */}
      <rect x="15" y="16" width="18" height="24" rx="2.5" fill="#fff6e6" stroke="#c8922f" strokeWidth="1.6" />
      <path d="M13 17 L24 6 L35 17 Z" fill="url(#castleGold)" stroke="#b07519" strokeWidth="1.3" />
      {/* Top Star */}
      <path
        d="M24 2 L25.6 5.2 L29 5.7 L26.5 8 L27.1 11.3 L24 9.7 L20.9 11.3 L21.5 8 L19 5.7 L22.4 5.2 Z"
        fill="#ffe878"
        stroke="#b07519"
        strokeWidth="0.9"
      />
      {/* Cute Arched Gate */}
      <path d="M20 40 V31 A4 4 0 0 1 28 31 V40 Z" fill="#a86426" stroke="#7c4514" strokeWidth="1.2" />
      <circle cx="24" cy="23" r="3" fill="#ffe169" />
    </svg>
  );
}

function teamOwnerAtCell(row: number, col: number): { kind: "track" | "home" | "corner" | "center"; seat?: LudoSeat; step?: number; isStart?: LudoSeat; isGate?: LudoSeat } | null {
  if (row === 7 && col === 7) return { kind: "center" };
  if ((row === 6 || row === 8) && (col === 6 || col === 8)) return { kind: "corner" };

  for (const seat of [0, 1, 2, 3] as LudoSeat[]) {
    const homeIdx = LUDO_HOME_COORDS[seat].findIndex(([r, c]) => r === row && c === col);
    if (homeIdx >= 0) return { kind: "home", seat, step: homeIdx + 1 };
  }

  const trackIdx = LUDO_TRACK_COORDS.findIndex(([r, c]) => r === row && c === col);
  if (trackIdx >= 0) {
    const isStart = ([0, 1, 2, 3] as LudoSeat[]).find(s => LUDO_START_INDEX[s] === trackIdx);
    const isGate = ([0, 1, 2, 3] as LudoSeat[]).find(s => LUDO_GATE_INDEX[s] === trackIdx);
    return { kind: "track", isStart, isGate };
  }
  return null;
}

const trackGridCells: readonly { row: number; col: number; info: NonNullable<ReturnType<typeof teamOwnerAtCell>> }[] = (() => {
  const list: { row: number; col: number; info: NonNullable<ReturnType<typeof teamOwnerAtCell>> }[] = [];
  for (let row = 0; row < 15; row++) {
    for (let col = 0; col < 15; col++) {
      const inPaddock = (row < 6 && col < 6) || (row < 6 && col > 8) || (row > 8 && col < 6) || (row > 8 && col > 8);
      if (inPaddock) continue;
      const info = teamOwnerAtCell(row, col);
      if (info) list.push({ row, col, info });
    }
  }
  return list;
})();

export default function CoCaNgua({ memberId, focusRoomId }: {
  memberId: string;
  focusRoomId?: string;
}) {
  const { enabled: soundEnabled, play: playGameSound, unlock: unlockSound } = useGameSound();
  const roomAnchor = useGameRoomFocus(focusRoomId);
  const requestedRoomId = focusRoomId ??
    (typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("phong")?.toUpperCase() ?? undefined : undefined);

  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"solo" | "multi">("solo");
  const [seats, setSeats] = useState<2 | 3 | 4>(4);
  const [botCount, setBotCount] = useState(0);
  const [stakeText, setStakeText] = useState("50");
  const [code, setCode] = useState(() =>
    requestedRoomId && invitePattern.test(requestedRoomId) ? requestedRoomId : "");
  const [copied, setCopied] = useState(false);
  const [guide, setGuide] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [diceRolling, setDiceRolling] = useState(false);
  const [clockNow, setClockNow] = useState(() => Date.now());
  const [hoveredOption, setHoveredOption] = useState<LudoMoveOption | null>(null);
  const [hopOverride, setHopOverride] = useState<{
    playerId: string;
    horseIndex: number;
    coord: { row: number; col: number };
    stepping: boolean;
  } | null>(null);
  const [kickBurst, setKickBurst] = useState<{ coord: { row: number; col: number }; seq: number } | null>(null);
  const [bonusBadge, setBonusBadge] = useState<string>("");

  const seenEvent = useRef<{ roomId: string; seq: number } | undefined>(undefined);
  const requestNumber = useRef(0);
  const acceptedRequest = useRef(0);
  const sending = useRef(false);
  const hopTimersRef = useRef<number[]>([]);
  const room = snapshot?.room ?? null;

  const clearHopTimers = useCallback(() => {
    for (const id of hopTimersRef.current) window.clearTimeout(id);
    hopTimersRef.current = [];
  }, []);

  useEffect(() => clearHopTimers, [clearHopTimers]);

  const load = useCallback(async (signal?: AbortSignal, afterConflict = false) => {
    if (sending.current && !afterConflict) return;
    const request = ++requestNumber.current;
    try {
      const res = await fetch(endpoint, { cache: "no-store", signal });
      const data = await res.json() as Snapshot & { error?: string };
      if (!res.ok) throw new Error(data.error || "Chưa tải được bàn Cờ Cá Ngựa");
      if (!signal?.aborted && request > acceptedRequest.current) {
        acceptedRequest.current = request;
        setSnapshot(current => current && current.revision > data.revision ? current : data);
      }
    } catch (problem) {
      if (!signal?.aborted && request > acceptedRequest.current)
        setError(problem instanceof Error ? problem.message : "Chưa tải được bàn Cờ Cá Ngựa");
    }
  }, []);

  const send = useCallback(async (kind: string, extra?: Record<string, unknown>, retryOnConflict = true): Promise<boolean> => {
    if (sending.current) return false;
    sending.current = true;
    acceptedRequest.current = ++requestNumber.current;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, ...extra }),
      });
      const data = await res.json() as Snapshot & { error?: string };
      if (!res.ok) {
        if (res.status === 409 && retryOnConflict) {
          await load(undefined, true);
          return false;
        }
        throw new Error(data.error || "Không thực hiện được thao tác");
      }
      setSnapshot(current => current && current.revision > data.revision ? current : data);
      return true;
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Không thực hiện được thao tác");
      return false;
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }, [load]);

  // Initial load & live polling (faster while a bot turn is queued)
  const currentPlayer = room && room.status === "playing" ? room.players[room.turn] : undefined;
  const pollMs = room?.status === "playing"
    ? (currentPlayer?.bot ? 550 : 1_800)
    : room?.status === "waiting"
      ? 1_600
      : 5_000;

  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => {
      if (!document.hidden) void load(controller.signal);
    };
    refresh();
    const timer = window.setInterval(refresh, pollMs);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [load, pollMs]);

  // Smooth countdown timer bar
  useEffect(() => {
    if (room?.status !== "playing" || !room.deadline) return;
    const id = window.setInterval(() => setClockNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [room?.status, room?.deadline]);

  // Drive dice spin, parabolic step-by-step hops, and kick comic burst from lastEvent.seq
  useEffect(() => {
    const event = room?.lastEvent;
    const previous = seenEvent.current;
    const changedRoom = room?.id !== previous?.roomId;
    if (!changedRoom && (!event || event.seq <= (previous?.seq ?? 0))) return;
    seenEvent.current = room ? { roomId: room.id, seq: event?.seq ?? 0 } : undefined;
    clearHopTimers();
    setDiceRolling(false);
    setHopOverride(null);
    setKickBurst(null);
    setBonusBadge("");
    if (changedRoom) setHoveredOption(null);
    if (!room || !event || (changedRoom && room.eventSeq > 1)) return;

    if (event.kind === "roll" || event.kind === "skip") {
      if (event.dice) {
        hopTimersRef.current.push(window.setTimeout(() => {
          setDiceRolling(true);
          if (soundEnabled) playGameSound("dice");
        }, 0));
        hopTimersRef.current.push(window.setTimeout(() => setDiceRolling(false), 540));
      }
      if (event.bonus) {
        hopTimersRef.current.push(window.setTimeout(() => setBonusBadge("+1 LƯỢT! ✨"), 0));
        hopTimersRef.current.push(window.setTimeout(() => setBonusBadge(""), 1600));
      }
      return;
    }

    if ((event.kind === "exit" || event.kind === "move" || event.kind === "kick" || event.kind === "home") &&
        event.horseIndex !== undefined && event.fromPos !== undefined && event.toPos !== undefined) {
      const path = ludoHorsePathCoords(event.seat, event.fromPos, event.toPos);
      if (path.length) {
        path.forEach((coord, idx) => {
          const timerId = window.setTimeout(() => {
            setHopOverride({
              playerId: event.actorId,
              horseIndex: event.horseIndex!,
              coord,
              stepping: true,
            });
            if (soundEnabled) playGameSound("hop");
          }, idx * 105);
          hopTimersRef.current.push(timerId);
        });
        const finishAt = path.length * 105 + 110;
        hopTimersRef.current.push(window.setTimeout(() => {
          setHopOverride(null);
          if (event.kind === "kick") {
            const targetCoord = path[path.length - 1];
            setKickBurst({ coord: targetCoord, seq: event.seq });
            if (soundEnabled) playGameSound("bonk");
            hopTimersRef.current.push(window.setTimeout(() => setKickBurst(null), 950));
          } else if (event.kind === "home" && soundEnabled) {
            playGameSound("gain");
          }
        }, finishAt));
      }
      if (event.bonus) {
        const label = event.kind === "kick" ? "ĐÁ NGỰA +1 LƯỢT! 💥" : "+1 LƯỢT! ✨";
        hopTimersRef.current.push(window.setTimeout(() => setBonusBadge(label), 0));
        hopTimersRef.current.push(window.setTimeout(() => setBonusBadge(""), 1800));
      }
      return;
    }

    if (event.kind === "win" && soundEnabled) {
      playGameSound(room.winnerId === memberId ? "gain" : "loss");
    }
  }, [room, memberId, soundEnabled, playGameSound, clearHopTimers]);

  const myPlayer = room?.players.find(p => p.id === memberId);
  const myTurn = !!room && room.status === "playing" && currentPlayer?.id === memberId;
  const legalMoves = useMemo(() => {
    if (!room || !myTurn || room.step !== "move" || !room.dice) return [] as LudoMoveOption[];
    return ludoLegalMoves(room, room.turn, room.dice);
  }, [room, myTurn]);

  const legalMoveMap = useMemo(() => {
    const map = new Map<number, LudoMoveOption>();
    for (const opt of legalMoves) map.set(opt.horseIndex, opt);
    return map;
  }, [legalMoves]);

  const activeHoverOption = myTurn && room?.step === "move" ? hoveredOption : null;

  const parsedStake = /^\d+$/.test(stakeText.trim()) ? Number(stakeText.trim()) : NaN;
  const maxStake = snapshot?.maxStake ?? 0;
  const balanceCents = snapshot?.balanceCents;
  const stakeValid = mode === "solo" || (Number.isSafeInteger(parsedStake) && parsedStake >= 0 && parsedStake <= maxStake);
  const activeStake = mode === "solo" ? 0 : (Number.isSafeInteger(parsedStake) ? parsedStake : 0);
  const effectiveBotCount = mode === "multi" ? Math.min(botCount, seats - 1) : 0;

  const turnRemainingPct = useMemo(() => {
    if (!room || room.status !== "playing" || !room.deadline) return 100;
    const total = currentPlayer?.bot ? 1000 : LUDO_TURN_MS;
    const left = Math.max(0, room.deadline - clockNow);
    return Math.min(100, Math.round((left / total) * 100));
  }, [room, currentPlayer?.bot, clockNow]);

  const hoverTargetCoord = useMemo(() => {
    if (!activeHoverOption || !myPlayer) return null;
    return ludoHorseCoord(myPlayer.seat, activeHoverOption.toPos);
  }, [activeHoverOption, myPlayer]);

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    if (!stakeValid) return;
    await send("create", {
      seats,
      solo: mode === "solo",
      ...(mode === "multi" && activeStake > 0 ? { stake: activeStake } : {}),
      ...(mode === "multi" && effectiveBotCount > 0 ? { bots: effectiveBotCount } : {}),
    });
  }

  async function handleJoinCode(event: FormEvent) {
    event.preventDefault();
    if (!invitePattern.test(code)) return;
    await send("join", { id: code });
  }

  async function triggerRoll() {
    if (!room || !myTurn || room.step !== "roll" || busy) return;
    unlockSound();
    await send("roll", { id: room.id, version: room.version });
  }

  async function triggerMove(horseIndex: number) {
    if (!room || !myTurn || room.step !== "move" || busy) return;
    unlockSound();
    setHoveredOption(null);
    await send("move", { id: room.id, version: room.version, horseIndex });
  }

  const moveLabel = (opt: LudoMoveOption) => {
    if (opt.kind === "kick") return `Ngựa #${opt.horseIndex + 1} · Đá đối thủ! 💥`;
    if (opt.kind === "exit") return `Ngựa #${opt.horseIndex + 1} · Xuất chuồng ✨`;
    if (opt.kind === "home") return `Ngựa #${opt.horseIndex + 1} · Lên thềm ${opt.toPos - LUDO_TRACK_LENGTH + 1} 👑`;
    return `Ngựa #${opt.horseIndex + 1} · Tiến ${room?.dice ?? 0} ô`;
  };

  // Viewer settlement receipt calculation
  const viewerSettlement = useMemo(() => {
    if (!room || room.status !== "finished" || !room.settlement) return null;
    const potCents = room.settlement.potCents;
    const stakeCents = room.stake * 100;
    const winnerPlayer = room.settlement.winnerId
      ? room.players.find(p => p.id === room.settlement!.winnerId)
      : undefined;
    const isWinner = room.settlement.winnerId === memberId;
    const payoutCents = room.settlement.refunded ? stakeCents : isWinner ? potCents : 0;
    const walletChangeCents = room.settlement.walletChanges[memberId] ?? 0;
    const loanRepaidCents = isWinner ? (room.settlement.winnerLoanRepaymentCents ?? 0) : 0;
    return {
      stakeCents,
      potCents,
      payoutCents,
      walletChangeCents,
      loanRepaidCents,
      refunded: !!room.settlement.refunded,
      winnerIsBot: !!winnerPlayer?.bot,
      winnerName: room.settlement.winnerId
        ? winnerPlayer?.name ?? "Người thắng"
        : undefined,
    };
  }, [room, memberId]);

  if (!room) {
    const openRooms = snapshot?.open ?? [];
    return (
      <div className="ludo-shell">
        <header className="ludo-head">
          <div>
            <p className="ludo-eyebrow"><Sparkles size={13} aria-hidden="true" /> DÂN GIAN CUTE · 2–4 NGƯỜI</p>
            <h1>Cờ Cá Ngựa</h1>
          </div>
          {balanceCents !== undefined && (
            <div className="games-wallet" data-ludo-balance={balanceCents}>
              <Coins size={18} aria-hidden="true" />
              <div>
                <span>Số dư credits</span>
                <strong>{formatCredits(balanceCents)}</strong>
              </div>
            </div>
          )}
        </header>

        {error && <p className="games-error" role="alert">{error}</p>}

        <div className="ludo-lobby-grid">
          <section className="ludo-hero-card">
            <div className="ludo-hero-media">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={coverArt} alt="Cờ Cá Ngựa cute" />
              <div className="ludo-hero-overlay">
                <span className="ludo-pill-badge">Tung 1 hoặc 6 để xuất chuồng</span>
                <h2>Đua Ngựa Về Lâu Đài Sao Vàng</h2>
                <p>
                  Dẫn 4 chú ngựa cute băng qua 52 ô sắc màu, canh tung 6 hoặc đá ngựa đối thủ để giành thêm lượt,
                  và leo thềm vàng 6 bậc ăn trọn quỹ thưởng!
                </p>
              </div>
            </div>

            <form className="ludo-create-form" onSubmit={handleCreate}>
              <div className="ludo-mode-switch" role="group" aria-label="Chế độ chơi Cờ Cá Ngựa">
                <button type="button" aria-pressed={mode === "solo"} onClick={() => setMode("solo")}>
                  <Bot size={16} aria-hidden="true" /> Chơi với Bot (0 cr)
                </button>
                <button type="button" aria-pressed={mode === "multi"} onClick={() => setMode("multi")}>
                  <Users size={16} aria-hidden="true" /> Nhiều người · Cược Credits
                </button>
              </div>

              <div className="ludo-seats-row">
                <span>Số người chơi:</span>
                <div className="ludo-chip-group" role="group" aria-label="Chọn số chỗ">
                  {([2, 3, 4] as const).map(count => (
                    <button
                      key={count}
                      type="button"
                      aria-pressed={seats === count}
                      onClick={() => {
                        setSeats(count);
                        setBotCount(prev => Math.min(prev, count - 1));
                      }}
                    >
                      {count} nhà
                    </button>
                  ))}
                </div>
              </div>

              {mode === "multi" && (
                <div className="ludo-seats-row">
                  <span>Thêm Máy (trả {LUDO_BOT_PAYOUT_PERCENT}%):</span>
                  <div className="ludo-chip-group" role="group" aria-label="Chọn số Máy thêm vào bàn">
                    {Array.from({ length: seats }, (_, count) => (
                      <button
                        key={count}
                        type="button"
                        aria-pressed={effectiveBotCount === count}
                        onClick={() => setBotCount(count)}
                      >
                        {count === 0 ? "0 Máy" : `${count} Máy`}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {mode === "multi" && (
                <div className="ludo-stake-box">
                  <div className="ludo-stake-head">
                    <span>Mức cược mỗi người (credits)</span>
                    <small>Tối đa {numberFmt.format(maxStake)} cr</small>
                  </div>
                  <div className="ludo-chip-group" role="group" aria-label="Mức cược nhanh">
                    {stakePresets.map(preset => (
                      <button
                        key={preset}
                        type="button"
                        disabled={preset > maxStake}
                        aria-pressed={activeStake === preset}
                        onClick={() => setStakeText(String(preset))}
                      >
                        {preset === 0 ? "Miễn phí" : `${numberFmt.format(preset)} cr`}
                      </button>
                    ))}
                  </div>
                  <Field label="Hoặc nhập mức cược tùy chọn">
                    <input
                      type="number"
                      min={0}
                      max={maxStake}
                      step={1}
                      value={stakeText}
                      onChange={e => setStakeText(e.currentTarget.value)}
                      placeholder="0"
                    />
                  </Field>
                  {activeStake > 0 && (() => {
                    const immediatePotCents = ludoRoomPotCents(activeStake, [
                      { bot: false },
                      ...Array.from({ length: effectiveBotCount }, () => ({ bot: true })),
                    ]);
                    const fullHumanCount = seats - effectiveBotCount;
                    const fullPotCents = ludoRoomPotCents(activeStake, [
                      ...Array.from({ length: fullHumanCount }, () => ({ bot: false })),
                      ...Array.from({ length: effectiveBotCount }, () => ({ bot: true })),
                    ]);
                    return (
                      <p className="ludo-pot-preview">
                        <Coins size={14} aria-hidden="true" />
                        <span>
                          {effectiveBotCount > 0 ? (
                            <>
                              Quỹ thưởng (1 người + {effectiveBotCount} Máy {LUDO_BOT_PAYOUT_PERCENT}%):{" "}
                              <strong>{formatCredits(immediatePotCents)} cr</strong>
                              {fullHumanCount > 1 && (
                                <>
                                  {" · "}Đủ {seats} nhà ({fullHumanCount} người + {effectiveBotCount} Máy):{" "}
                                  <strong>{formatCredits(fullPotCents)} cr</strong>
                                </>
                              )}
                              {" · "}Mỗi Máy góp {LUDO_BOT_PAYOUT_PERCENT}% tiền cược
                            </>
                          ) : (
                            <>
                              Quỹ thưởng ({seats} người):{" "}
                              <strong>{formatCredits(fullPotCents)} credits</strong> · Winner takes all
                            </>
                          )}
                        </span>
                      </p>
                    );
                  })()}
                  {snapshot?.cupidPartnerId && (
                    <p className="ludo-cupid-note">
                      <Heart size={13} aria-hidden="true" /> Ví chung Cupid đang bật — hệ thống tự kiểm tra tổng hạn mức ví đôi khi khóa cược.
                    </p>
                  )}
                </div>
              )}

              <div className="ludo-form-actions">
                <Button type="submit" disabled={busy || !stakeValid}>
                  <Dices size={17} aria-hidden="true" />
                  {mode === "solo"
                    ? `Chơi ngay với ${seats - 1} Bot`
                    : activeStake > 0
                      ? `Mở bàn cược ${numberFmt.format(activeStake)} cr${effectiveBotCount > 0 ? ` (+${effectiveBotCount} Máy)` : ""}`
                      : `Mở bàn miễn phí${effectiveBotCount > 0 ? ` (+${effectiveBotCount} Máy)` : ""}`}
                </Button>
                <Button type="button" variant="secondary" onClick={() => setGuide(true)}>
                  <BookOpen size={16} aria-hidden="true" /> Luật chơi
                </Button>
              </div>
            </form>
          </section>

          <section className="ludo-open-rooms" aria-label="Phòng chờ Cờ Cá Ngựa">
            <div className="ludo-open-head">
              <h2><Users size={16} aria-hidden="true" /> Phòng đang chờ</h2>
              <span>{openRooms.length} bàn</span>
            </div>

            <form className="ludo-code-form" onSubmit={handleJoinCode}>
              <input
                type="text"
                value={code}
                onChange={e => setCode(e.currentTarget.value.toUpperCase())}
                placeholder="Nhập mã 6 ký tự"
                maxLength={6}
                spellCheck={false}
                autoCapitalize="characters"
              />
              <Button type="submit" variant="secondary" disabled={!invitePattern.test(code) || busy}>
                Vào mã <ArrowRight size={15} />
              </Button>
            </form>

            {openRooms.length === 0 ? (
              <p className="ludo-empty">Chưa có bàn chờ nào. Bạn mở một bàn mới bên trái rồi rủ bạn bè nhé!</p>
            ) : (
              <ul className="ludo-room-list">
                {openRooms.map(openRoom => (
                  <li key={openRoom.id} {...roomAnchor(openRoom.id)}>
                    <div>
                      <strong>Bàn của {openRoom.host}</strong>
                      <small>
                        Mã {openRoom.id} · {openRoom.count}/{openRoom.seats} người
                        {openRoom.botCount ? ` · ${openRoom.botCount} Máy (${LUDO_BOT_PAYOUT_PERCENT}%)` : ""}
                        {openRoom.stake ? ` · Cược ${numberFmt.format(openRoom.stake)} cr` : " · Miễn phí"}
                      </small>
                    </div>
                    <Button
                      variant="primary"
                      disabled={busy || (!!openRoom.stake && openRoom.stake > maxStake)}
                      onClick={() => send("join", { id: openRoom.id })}
                    >
                      Vào bàn
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {guide && <LudoGuideDialog onClose={() => setGuide(false)} />}
      </div>
    );
  }

  // Active room wrapper (hides Mèo Bông automatically via .game-active-stage)
  const isHost = room.host === memberId;
  const activeSeatColors = ludoSeatsForCount(room.seats);
  const playerBySeat = new Map<LudoSeat, LudoPlayer>();
  for (const player of room.players) playerBySeat.set(player.seat, player);

  return (
    <div className="ludo-shell game-active-stage" {...roomAnchor(room.id)}>
      <header className="ludo-table-header">
        <div className="ludo-table-title">
          <p><Sparkles size={13} aria-hidden="true" /> CỜ CÁ NGỰA CUTE</p>
          <h1>Bàn #{room.id}</h1>
          {room.stake > 0 && (
            <span className="ludo-pot-pill" data-locked={room.status !== "waiting" || undefined}>
              <Coins size={14} aria-hidden="true" />
              {room.status === "waiting"
                ? `Cược ${numberFmt.format(room.stake)} cr`
                : `Quỹ thưởng ${formatCredits(room.potCents ?? 0)}`}
            </span>
          )}
        </div>

        {room.status === "waiting" && (
          <div className="ludo-invite-bar">
            <span>Mã: <strong>{room.id}</strong></span>
            <Button
              variant="secondary"
              onClick={async () => {
                const url = new URL("/", window.location.origin);
                url.searchParams.set("game", "co-ca-ngua");
                url.searchParams.set("phong", room.id);
                try {
                  await navigator.clipboard.writeText(url.toString());
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 2000);
                } catch {
                  setCopied(false);
                  setError(`Hãy gửi mã phòng ${room.id} cho bạn bè`);
                }
              }}
            >
              <Copy size={14} /> {copied ? "Đã chép link" : "Mời bạn"}
            </Button>
          </div>
        )}

        <div className="ludo-head-actions">
          {balanceCents !== undefined && (
            <div className="games-wallet" data-ludo-balance={balanceCents}>
              <Coins size={17} aria-hidden="true" />
              <div>
                <span>Số dư credits</span>
                <strong>{formatCredits(balanceCents)}</strong>
              </div>
            </div>
          )}
          <Button variant="secondary" onClick={() => setGuide(true)}>
            <BookOpen size={15} /> Luật
          </Button>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => (room.status === "finished" ? send("leave", { id: room.id, version: room.version }) : setLeaving(true))}
          >
            {room.status === "finished" ? "Về sảnh" : "Rời bàn"}
          </Button>
        </div>
      </header>

      {error && <p className="games-error" role="alert">{error}</p>}

      {room.status === "waiting" ? (
        <section className="ludo-waiting-stage">
          <div className="ludo-waiting-cards">
            {activeSeatColors.map((seat) => {
              const player = playerBySeat.get(seat);
              const team = LUDO_TEAMS[seat];
              return (
                <article key={seat} className="ludo-wait-seat" data-seat={seat} data-filled={!!player || undefined}>
                  <div className="ludo-wait-avatar">
                    <HorseMascot seat={seat} mood={player ? "excited" : "idle"} />
                  </div>
                  <span className="ludo-team-chip" style={{ "--team-color": team.color } as CSSProperties}>
                    {team.name}
                  </span>
                  <strong>{player ? player.name : "Đang chờ người chơi…"}</strong>
                  <small>
                    {player
                      ? player.bot
                        ? <><Bot size={12} aria-hidden="true" style={{ verticalAlign: "-2px", marginRight: 4 }} />Máy · góp {LUDO_BOT_PAYOUT_PERCENT}%</>
                        : player.id === room.host
                          ? "Chủ bàn"
                          : "Đã vào chuồng"
                      : team.accessory}
                  </small>
                </article>
              );
            })}
          </div>

          <div className="ludo-waiting-footer">
            {(() => {
              const waitingBots = room.players.filter(p => p.bot).length;
              const waitingHumans = room.players.length - waitingBots;
              const projectedPotCents = ludoRoomPotCents(room.stake, room.players);
              return (
                <p>
                  Đã vào <strong>{room.players.length}/{room.seats}</strong> nhà
                  {" "}({waitingHumans} người{waitingBots > 0 ? ` + ${waitingBots} Máy` : ""}).{" "}
                  {room.stake > 0 ? (
                    <>
                      Mỗi người cược {numberFmt.format(room.stake)} credits
                      {waitingBots > 0 ? ` · Mỗi Máy góp ${LUDO_BOT_PAYOUT_PERCENT}%` : ""}
                      {" · "}Quỹ dự kiến: <strong>{formatCredits(projectedPotCents)} credits</strong>.
                    </>
                  ) : (
                    "Bàn chơi miễn phí."
                  )}
                </p>
              );
            })()}
            <div className="ludo-form-actions">
              {isHost ? (
                <>
                  <Button
                    disabled={room.players.length < 2 || busy}
                    onClick={() => send("start", { id: room.id, version: room.version })}
                  >
                    <Dices size={17} aria-hidden="true" /> Bắt đầu cuộc đua!
                  </Button>
                  {!room.solo && (
                    <>
                      <Button
                        variant="secondary"
                        disabled={room.players.length >= room.seats || busy}
                        onClick={() => send("addBot", { id: room.id, version: room.version })}
                      >
                        <Bot size={15} aria-hidden="true" /> + Thêm Máy ({LUDO_BOT_PAYOUT_PERCENT}%)
                      </Button>
                      <Button
                        variant="secondary"
                        disabled={!room.players.some(p => p.bot) || busy}
                        onClick={() => send("removeBot", { id: room.id, version: room.version })}
                      >
                        − Bớt Máy
                      </Button>
                    </>
                  )}
                </>
              ) : (
                <span className="ludo-wait-hint">Chờ chủ bàn bắt đầu…</span>
              )}
            </div>
          </div>
        </section>
      ) : (
        <div className="ludo-arena">
          {/* 15x15 Cute Pastel Board */}
          <div className="ludo-board-frame">
            <div className="ludo-board-grid" role="grid" aria-label="Bàn Cờ Cá Ngựa">
              {/* 4 Corner Paddocks */}
              {([0, 1, 2, 3] as LudoSeat[]).map(seat => {
                const player = playerBySeat.get(seat);
                const team = LUDO_TEAMS[seat];
                const isTurn = room.status === "playing" && currentPlayer?.seat === seat && !currentPlayer.out;
                const finishedCount = player ? player.horses.filter(p => p >= LUDO_TRACK_LENGTH).length : 0;
                const isViewerTeam = player?.id === memberId;

                return (
                  <section
                    key={`paddock-${seat}`}
                    className="ludo-paddock"
                    data-seat={seat}
                    data-active={isTurn || undefined}
                    data-out={player?.out || undefined}
                    style={{ gridArea: paddockPlacement[seat].gridArea }}
                  >
                    <header className="ludo-paddock-head">
                      <span className="ludo-paddock-name">
                        {player ? (
                          <>
                            {player.bot && <Bot size={12} aria-hidden="true" />}
                            {player.name}
                            {isViewerTeam && <em>Bạn</em>}
                          </>
                        ) : (
                          "Trống"
                        )}
                      </span>
                      {player && (
                        <span className="ludo-home-tally" title="Số ngựa đã về thềm">
                          {finishedCount}/4 <Crown size={11} aria-hidden="true" />
                        </span>
                      )}
                    </header>

                    <div className="ludo-corral">
                      {Array.from({ length: LUDO_HORSES_PER_PLAYER }, (_, horseIdx) => {
                        const inStable = player && !player.out && player.horses[horseIdx] === -1;
                        const opt = isTurn && isViewerTeam && room.step === "move"
                          ? legalMoveMap.get(horseIdx)
                          : undefined;
                        const selectable = !!(inStable && opt);
                        return (
                          <div key={horseIdx} className="ludo-stall-slot" data-seat={seat}>
                            {inStable && (
                              <button
                                type="button"
                                className="ludo-horse-btn in-stable"
                                data-selectable={selectable || undefined}
                                disabled={!selectable || busy}
                                title={selectable ? moveLabel(opt!) : `${team.name} #${horseIdx + 1}`}
                                onMouseEnter={() => selectable && setHoveredOption(opt!)}
                                onMouseLeave={() => setHoveredOption(null)}
                                onClick={() => selectable && triggerMove(horseIdx)}
                              >
                                {selectable && <span className="ludo-pick-arrow" aria-hidden="true">▼</span>}
                                <HorseMascot
                                  seat={seat}
                                  mood={selectable ? "excited" : "idle"}
                                />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })}

              {/* Track, Home Ladders, Corners & Center Star Castle */}
              {trackGridCells.map(({ row, col, info }) => {
                const isHoverDest = hoverTargetCoord?.row === row && hoverTargetCoord?.col === col;
                return (
                  <div
                    key={`cell-${row}-${col}`}
                    className={`ludo-cell ludo-cell-${info.kind}`}
                    data-seat={info.seat ?? info.isStart ?? info.isGate ?? undefined}
                    data-start={info.isStart !== undefined || undefined}
                    data-gate={info.isGate !== undefined || undefined}
                    data-hover={isHoverDest ? (activeHoverOption?.kind === "kick" ? "kick" : "target") : undefined}
                    style={{ gridRow: row + 1, gridColumn: col + 1 }}
                  >
                    {info.kind === "center" && <CenterCastleSvg />}
                    {info.kind === "corner" && <Sparkles size={12} className="ludo-corner-star" aria-hidden="true" />}
                    {info.kind === "home" && <span className="ludo-step-num">{info.step}</span>}
                    {info.kind === "track" && info.isStart !== undefined && <span className="ludo-start-star" aria-hidden="true">★</span>}
                    {info.kind === "track" && info.isGate !== undefined && <Flag size={10} className="ludo-gate-flag" aria-hidden="true" />}
                  </div>
                );
              })}

              {/* Floating Active Horses Overlay for smooth hop animation */}
              <div className="ludo-pieces-layer">
                {room.players.map(player => {
                  if (player.out) return null;
                  return player.horses.map((pos, horseIdx) => {
                    if (pos < 0) return null;
                    const isOverridden = hopOverride?.playerId === player.id && hopOverride.horseIndex === horseIdx;
                    const coord = isOverridden ? hopOverride.coord : ludoHorseCoord(player.seat, pos);
                    if (!coord) return null;

                    const isOwnerViewer = player.id === memberId;
                    const opt = myTurn && isOwnerViewer && room.step === "move"
                      ? legalMoveMap.get(horseIdx)
                      : undefined;
                    const selectable = !!opt;
                    const isHomeTop = pos >= LUDO_TRACK_LENGTH;

                    return (
                      <button
                        key={`horse-${player.seat}-${horseIdx}`}
                        type="button"
                        className="ludo-board-piece"
                        data-selectable={selectable || undefined}
                        data-hopping={isOverridden || undefined}
                        data-home={isHomeTop || undefined}
                        disabled={!selectable || busy}
                        style={{
                          top: `${((coord.row + 0.5) / 15) * 100}%`,
                          left: `${((coord.col + 0.5) / 15) * 100}%`,
                        }}
                        title={selectable ? moveLabel(opt!) : `${player.name} · Ngựa #${horseIdx + 1}`}
                        onMouseEnter={() => selectable && setHoveredOption(opt!)}
                        onMouseLeave={() => setHoveredOption(null)}
                        onClick={() => selectable && triggerMove(horseIdx)}
                      >
                        {selectable && <span className="ludo-pick-arrow" aria-hidden="true">▼</span>}
                        <HorseMascot
                          seat={player.seat}
                          mood={selectable ? "excited" : room.winnerId === player.id ? "excited" : "idle"}
                          crowned={isHomeTop || room.winnerId === player.id}
                        />
                      </button>
                    );
                  });
                })}

                {/* Comic Kick Burst Overlay */}
                {kickBurst && (
                  <div
                    key={kickBurst.seq}
                    className="ludo-kick-burst"
                    style={{
                      top: `${((kickBurst.coord.row + 0.5) / 15) * 100}%`,
                      left: `${((kickBurst.coord.col + 0.5) / 15) * 100}%`,
                    }}
                  >
                    ĐÁ NGỰA! 💥
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Right / Bottom Tactical Control Dock */}
          <aside className="ludo-dock">
            {room.status === "playing" && currentPlayer && (
              <section className="ludo-turn-card" data-seat={currentPlayer.seat}>
                <div className="ludo-turn-top">
                  <div className="ludo-turn-who">
                    <HorseMascot seat={currentPlayer.seat} mood="excited" className="ludo-turn-mini" />
                    <div>
                      <span>{currentPlayer.id === memberId ? "ĐẾN LƯỢT BẠN!" : "ĐANG LƯỢT"}</span>
                      <strong>{currentPlayer.name}</strong>
                    </div>
                  </div>
                  {bonusBadge && <span className="ludo-bonus-pill">{bonusBadge}</span>}
                </div>

                <div className="ludo-timer-track" aria-hidden="true">
                  <div className="ludo-timer-fill" style={{ width: `${turnRemainingPct}%` }} />
                </div>

                <div className="ludo-dice-dock">
                  <LudoDice3D
                    value={room.dice ?? room.lastEvent?.dice ?? 6}
                    rolling={diceRolling}
                    accentColor={LUDO_TEAMS[currentPlayer.seat].color}
                  />
                  <div className="ludo-dice-actions">
                    {myTurn && room.step === "roll" ? (
                      <Button className="ludo-roll-cta" disabled={busy} onClick={triggerRoll}>
                        <Dices size={18} aria-hidden="true" /> Tung xúc xắc!
                      </Button>
                    ) : myTurn && room.step === "move" ? (
                      <div className="ludo-move-prompt">
                        <strong>Chọn ngựa để đi ({room.dice} bước):</strong>
                        <div className="ludo-move-buttons">
                          {legalMoves.map(opt => (
                            <button
                              key={opt.horseIndex}
                              type="button"
                              className="ludo-move-chip"
                              data-kind={opt.kind}
                              disabled={busy}
                              onMouseEnter={() => setHoveredOption(opt)}
                              onMouseLeave={() => setHoveredOption(null)}
                              onClick={() => triggerMove(opt.horseIndex)}
                            >
                              {moveLabel(opt)}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <p className="ludo-wait-turn">
                        {currentPlayer.bot
                          ? `${currentPlayer.name} đang lắc xúc xắc…`
                          : room.step === "move"
                            ? `${currentPlayer.name} vừa tung ${room.dice} và đang chọn ngựa…`
                            : `Chờ ${currentPlayer.name} tung xúc xắc…`}
                      </p>
                    )}
                  </div>
                </div>
              </section>
            )}

            {room.status === "finished" && (
              <section className="ludo-finish-card">
                <div className="ludo-finish-banner">
                  {(() => {
                    const winner = room.players.find(p => p.id === room.winnerId);
                    return winner ? (
                      <div className="ludo-winner-hero">
                        <HorseMascot seat={winner.seat} mood="excited" crowned className="ludo-winner-mascot" />
                        <div>
                          <p><Trophy size={14} aria-hidden="true" /> QUÁN QUÂN CỜ CÁ NGỰA</p>
                          <h2>{winner.name}</h2>
                          <small>{LUDO_TEAMS[winner.seat].name} · {winner.kicks} lần đá ngựa</small>
                        </div>
                      </div>
                    ) : (
                      <h2>Ván đấu đã kết thúc</h2>
                    );
                  })()}
                </div>

                {viewerSettlement && (
                  <div className="ludo-settlement-receipt">
                    <h3><Coins size={15} aria-hidden="true" /> Quyết toán Credits</h3>
                    {viewerSettlement.winnerIsBot && room.stake > 0 && (
                      <p className="ludo-cupid-note" style={{ marginBottom: 8 }}>
                        <Bot size={14} aria-hidden="true" /> Máy chiến thắng — không hoàn cược
                      </p>
                    )}
                    <dl>
                      <div>
                        <dt>Tiền cược vào bàn</dt>
                        <dd>{formatCredits(viewerSettlement.stakeCents)}</dd>
                      </div>
                      <div>
                        <dt>Tổng quỹ thưởng</dt>
                        <dd>{formatCredits(viewerSettlement.potCents)}</dd>
                      </div>
                      <div>
                        <dt>{viewerSettlement.refunded ? "Hoàn trả" : "Nhận về"}</dt>
                        <dd>{formatCredits(viewerSettlement.payoutCents)}</dd>
                      </div>
                      {viewerSettlement.loanRepaidCents > 0 && (
                        <div>
                          <dt>Trích tự trả nợ vay (50% lãi)</dt>
                          <dd>-{formatCredits(viewerSettlement.loanRepaidCents)}</dd>
                        </div>
                      )}
                      <div className="ludo-receipt-total" data-gain={viewerSettlement.walletChangeCents >= 0 || undefined}>
                        <dt>Biến động ví ròng</dt>
                        <dd>
                          {viewerSettlement.walletChangeCents > 0 ? "+" : ""}
                          {formatCredits(viewerSettlement.walletChangeCents)}
                        </dd>
                      </div>
                    </dl>
                  </div>
                )}

                <div className="ludo-finish-actions">
                  <Button
                    disabled={busy}
                    onClick={() => send("rematch", { id: room.id, version: room.version })}
                  >
                    <Dices size={16} /> Chơi ván mới
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={busy}
                    onClick={() => send("leave", { id: room.id, version: room.version })}
                  >
                    Về sảnh Cá Ngựa
                  </Button>
                </div>
              </section>
            )}

            {/* Player scoreboard & kick tally */}
            <section className="ludo-roster-card" aria-label="Bảng theo dõi các nhà">
              <h3>Đường đua 4 nhà</h3>
              <ul>
                {room.players.map(player => {
                  const homeCount = player.horses.filter(h => h >= LUDO_TRACK_LENGTH).length;
                  const outCount = player.horses.filter(h => h >= 0).length;
                  return (
                    <li
                      key={player.id}
                      data-seat={player.seat}
                      data-turn={room.status === "playing" && currentPlayer?.id === player.id || undefined}
                      data-out={player.out || undefined}
                    >
                      <HorseMascot seat={player.seat} mood={player.out ? "dizzy" : "idle"} className="ludo-roster-icon" />
                      <div className="ludo-roster-info">
                        <strong>
                          {player.bot && <Bot size={13} aria-hidden="true" />}
                          {player.name}
                          {player.id === memberId && <small>Bạn</small>}
                        </strong>
                        <span>
                          {outCount}/4 ra chuồng · {homeCount}/4 về đích
                          {player.kicks > 0 && <> · <Swords size={11} aria-hidden="true" /> {player.kicks}</>}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>

            {/* Live play-by-play feed */}
            <section className="ludo-log-card" aria-label="Nhật ký nước đi">
              <h3>Diễn biến mới nhất</h3>
              <ul>
                {room.log.slice(0, 5).map((entry, idx) => (
                  <li key={idx}>{entry}</li>
                ))}
              </ul>
            </section>
          </aside>
        </div>
      )}

      {guide && <LudoGuideDialog onClose={() => setGuide(false)} />}

      {leaving && (
        <Dialog
          onClose={() => setLeaving(false)}
          busy={busy}
          title="Rời bàn Cờ Cá Ngựa?"
          description={
            room.status === "playing" && room.stake > 0
              ? "Nếu rời bàn khi ván cược đang diễn ra, toàn bộ ngựa của bạn sẽ thu về chuồng và bạn mất phần cược."
              : "Bạn có chắc muốn rời khỏi bàn chơi này không?"
          }
        >
          <div className="ludo-form-actions">
            <Button variant="secondary" disabled={busy} onClick={() => setLeaving(false)}>Ở lại</Button>
            <Button
              disabled={busy}
              onClick={async () => {
                setLeaving(false);
                await send("leave", { id: room.id, version: room.version });
              }}
            >
              Xác nhận rời bàn
            </Button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

function LudoGuideDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog onClose={onClose} title="Luật chơi Cờ Cá Ngựa Cute">
      <div className="ludo-guide-body">
        <ul>
          <li><strong>Xuất chuồng:</strong> Tung được <strong>1</strong> hoặc <strong>6</strong> để đưa 1 chú ngựa từ chuồng ra vạch xuất phát ★.</li>
          <li><strong>Đá ngựa đối thủ:</strong> Nếu bước chân dừng đúng ô có ngựa đối thủ, chú ngựa đó bị đá về chuồng và bạn được <strong>thưởng thêm 1 lượt tung</strong>!</li>
          <li><strong>Lượt cộng thêm:</strong> Tung được <strong>6</strong> hoặc <strong>đá ngựa</strong> được tặng thêm 1 lượt (tối đa 2 lượt liên tiếp).</li>
          <li><strong>Không nhảy qua đầu:</strong> Trên đường đua chung, ngựa không thể nhảy vượt qua chú ngựa đang đứng chắn phía trước.</li>
          <li><strong>Về thềm vàng & Chiến thắng:</strong> Bấm thẳng vào ngựa đang sáng hoặc nút gợi ý bên cạnh để leo 6 bậc về Lâu đài Sao Vàng. Nhà nào đưa đủ <strong>4 ngựa vào thềm vàng</strong> trước sẽ thắng trọn quỹ cược!</li>
          <li><strong>Bàn cược có Máy ({LUDO_BOT_PAYOUT_PERCENT}%):</strong> Chủ bàn có thể thêm Máy ngay khi tạo bàn cược hoặc trong phòng chờ. Mỗi Máy đóng góp <strong>{LUDO_BOT_PAYOUT_PERCENT}%</strong> mức cược vào quỹ thưởng cho người thắng (nếu Máy về nhất trước, tiền cược sẽ không hoàn lại).</li>
        </ul>
        <div className="ludo-form-actions">
          <Button onClick={onClose}>Đã hiểu</Button>
        </div>
      </div>
    </Dialog>
  );
}
