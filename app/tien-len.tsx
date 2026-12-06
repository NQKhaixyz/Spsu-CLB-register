"use client";

import {
  ArrowRight,
  ArrowUpDown,
  BookOpen,
  Bot,
  CheckCircle2,
  Coins,
  Copy,
  Crown,
  Flame,
  Lightbulb,
  RotateCcw,
  Send,
  SkipForward,
  Sparkles,
  Trophy,
  Users,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from "react";
import {
  TIEN_LEN_BOT_DELAY_MS,
  TIEN_LEN_RANKS,
  TIEN_LEN_TURN_MS,
  canBeatTienLen,
  classifyTienLenHand,
  findTienLenHint,
  isTienLenSpecialChop,
  tienLenCardId,
  tienLenCardLabel,
  tienLenSortCards,
  tienLenVariantName,
  type TienLenCard,
  type TienLenPlayerView,
  type TienLenSeat,
  type TienLenSuit,
  type TienLenVariant,
} from "../lib/tien-len";
import { formatCredits, type TienLenCreditsView } from "../lib/games";
import { PenguinMascot, SquirrelMascot } from "./animal-hosts";
import { useGameRoomFocus } from "./game-room-focus";
import { useGameSound } from "./game-sound";
import { Dialog } from "./ui";

const endpoint = "/api/games/tien-len";
const coverArt = "/games/covers/tien-len-cover.jpg";
const invitePattern = /^[A-HJ-NP-Z2-9]{6}$/;
const stakePresets = [0, 10, 50, 100, 500, 1000] as const;
const numberFmt = new Intl.NumberFormat("vi-VN");

type Snapshot = TienLenCreditsView & { revision: number };

const suitInfo: Record<TienLenSuit, { glyph: string; name: string; red: boolean }> = {
  spades: { glyph: "♠", name: "Bích", red: false },
  clubs: { glyph: "♣", name: "Chuồn", red: false },
  diamonds: { glyph: "♦", name: "Rô", red: true },
  hearts: { glyph: "♥", name: "Cơ", red: true },
};

const rankOrder: Record<string, number> = Object.fromEntries(
  TIEN_LEN_RANKS.map((rank, index) => [rank, index]),
);

const seatProfiles: Record<
  TienLenSeat,
  {
    animal: string;
    subtitle: string;
    bg: string;
    border: string;
    chipBg: string;
    chipInk: string;
  }
> = {
  0: {
    animal: "Bé Cánh Cụt",
    subtitle: "Đội xanh biển cute",
    bg: "linear-gradient(180deg, #ffffff 0%, #eaf6ff 100%)",
    border: "#8ecaf7",
    chipBg: "#dff2ff",
    chipInk: "#135280",
  },
  1: {
    animal: "Chị Sóc Nâu",
    subtitle: "Đội hạt dẻ ấm áp",
    bg: "linear-gradient(180deg, #ffffff 0%, #fff2e2 100%)",
    border: "#f0be86",
    chipBg: "#ffebd4",
    chipInk: "#82450d",
  },
  2: {
    animal: "Mèo Bông",
    subtitle: "Đội nơ hồng kawaii",
    bg: "linear-gradient(180deg, #ffffff 0%, #fff0f6 100%)",
    border: "#f4a9c6",
    chipBg: "#ffe3ef",
    chipInk: "#8f224d",
  },
  3: {
    animal: "Cáo Cam",
    subtitle: "Đội nắng vàng lanh lợi",
    bg: "linear-gradient(180deg, #ffffff 0%, #fff4e6 100%)",
    border: "#f7b97c",
    chipBg: "#ffecd4",
    chipInk: "#8a4208",
  },
};

function KittyMascot({ size = 48 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 80 80" aria-hidden="true">
      <defs>
        <radialGradient id="tlKittyBody" cx="38%" cy="30%" r="72%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="68%" stopColor="#fff4ea" />
          <stop offset="100%" stopColor="#f2d6c4" />
        </radialGradient>
      </defs>
      <ellipse cx="40" cy="72" rx="20" ry="4.5" fill="rgba(128, 86, 68, 0.18)" />
      <path d="M22 28 L17 11 L34 20 Z" fill="url(#tlKittyBody)" stroke="#e2bda6" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M23 24 L20.5 15 L30 20.5 Z" fill="#ffabc4" />
      <path d="M58 28 L63 11 L46 20 Z" fill="url(#tlKittyBody)" stroke="#e2bda6" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M57 24 L59.5 15 L50 20.5 Z" fill="#ffabc4" />
      <ellipse cx="40" cy="45" rx="23" ry="21" fill="url(#tlKittyBody)" stroke="#e2bda6" strokeWidth="1.8" />
      <g transform="translate(52, 20) rotate(14)">
        <ellipse cx="-5" cy="0" rx="5.5" ry="3.6" fill="#ff6b98" stroke="#ffffff" strokeWidth="1.1" />
        <ellipse cx="5" cy="0" rx="5.5" ry="3.6" fill="#ff6b98" stroke="#ffffff" strokeWidth="1.1" />
        <circle cx="0" cy="0" r="2.6" fill="#ffe169" />
      </g>
      <ellipse cx="31" cy="43" rx="3.4" ry="4" fill="#2c1d28" />
      <circle cx="29.8" cy="41.4" r="1.4" fill="#ffffff" />
      <ellipse cx="49" cy="43" rx="3.4" ry="4" fill="#2c1d28" />
      <circle cx="47.8" cy="41.4" r="1.4" fill="#ffffff" />
      <ellipse cx="24" cy="49" rx="4.2" ry="2.4" fill="#ff8fb0" opacity="0.6" />
      <ellipse cx="56" cy="49" rx="4.2" ry="2.4" fill="#ff8fb0" opacity="0.6" />
      <path d="M37.5 47.5 L40 50 L42.5 47.5 Z" fill="#ff739b" />
      <path d="M35.5 52 Q38 54.8 40 52.4 Q42 54.8 44.5 52" fill="none" stroke="#6c4034" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M16 46 H23 M17 51 H23 M57 46 H64 M57 51 H63" stroke="#cfa892" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function FoxMascot({ size = 48 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 80 80" aria-hidden="true">
      <defs>
        <radialGradient id="tlFoxFur" cx="36%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#ffb35c" />
          <stop offset="60%" stopColor="#f27f29" />
          <stop offset="100%" stopColor="#c45610" />
        </radialGradient>
        <radialGradient id="tlFoxCream" cx="45%" cy="35%" r="70%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#ffedd6" />
        </radialGradient>
      </defs>
      <ellipse cx="40" cy="72" rx="20" ry="4.5" fill="rgba(128, 76, 38, 0.2)" />
      <path d="M21 30 L15 9 L35 20 Z" fill="url(#tlFoxFur)" />
      <path d="M22 25 L19 14 L30 20.5 Z" fill="#fff3e0" />
      <path d="M59 30 L65 9 L45 20 Z" fill="url(#tlFoxFur)" />
      <path d="M58 25 L61 14 L50 20.5 Z" fill="#fff3e0" />
      <ellipse cx="40" cy="45" rx="23.5" ry="20.5" fill="url(#tlFoxFur)" />
      <path d="M18 46 Q29 37 40 48 Q51 37 62 46 Q57 64 40 65 Q23 64 18 46 Z" fill="url(#tlFoxCream)" />
      <ellipse cx="31" cy="41" rx="3.4" ry="4" fill="#271915" />
      <circle cx="29.8" cy="39.5" r="1.4" fill="#ffffff" />
      <ellipse cx="49" cy="41" rx="3.4" ry="4" fill="#271915" />
      <circle cx="47.8" cy="39.5" r="1.4" fill="#ffffff" />
      <ellipse cx="24" cy="47.5" rx="4" ry="2.2" fill="#ff7f96" opacity="0.58" />
      <ellipse cx="56" cy="47.5" rx="4" ry="2.2" fill="#ff7f96" opacity="0.58" />
      <ellipse cx="40" cy="47" rx="3.4" ry="2.4" fill="#3a2117" />
      <path d="M36 52 Q40 55.5 44 52" fill="none" stroke="#5e321d" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function SeatAnimalMascot({ seat, size = 44 }: { seat: TienLenSeat; size?: number }) {
  if (seat === 0) return <PenguinMascot size={size} />;
  if (seat === 1) return <SquirrelMascot size={size} />;
  if (seat === 2) return <KittyMascot size={size} />;
  return <FoxMascot size={size} />;
}

function groupSortCards(cards: readonly TienLenCard[]): TienLenCard[] {
  const sorted = tienLenSortCards(cards);
  const byRank = new Map<string, TienLenCard[]>();
  for (const card of sorted) {
    const list = byRank.get(card.rank) ?? [];
    list.push(card);
    byRank.set(card.rank, list);
  }

  const used = new Set<string>();
  const result: TienLenCard[] = [];

  // 1. Quads & Triples first (non-2, then 2)
  for (const size of [4, 3]) {
    for (const rank of TIEN_LEN_RANKS) {
      const bucket = byRank.get(rank);
      if (bucket && bucket.length === size) {
        for (const card of bucket) {
          used.add(tienLenCardId(card));
          result.push(card);
        }
      }
    }
  }

  // 2. Remaining non-2 straights (>= 3 consecutive ranks)
  let searching = true;
  while (searching) {
    searching = false;
    const availByRank = new Map<number, TienLenCard[]>();
    for (const card of sorted) {
      if (card.rank === "2" || used.has(tienLenCardId(card))) continue;
      const idx = rankOrder[card.rank];
      const arr = availByRank.get(idx) ?? [];
      arr.push(card);
      availByRank.set(idx, arr);
    }
    let bestRun: number[] = [];
    let currentRun: number[] = [];
    for (let idx = 0; idx < 12; idx++) {
      if (availByRank.has(idx)) {
        currentRun.push(idx);
        if (currentRun.length > bestRun.length) bestRun = [...currentRun];
      } else {
        currentRun = [];
      }
    }
    if (bestRun.length >= 3) {
      searching = true;
      for (const idx of bestRun) {
        const pick = availByRank.get(idx)![0];
        used.add(tienLenCardId(pick));
        result.push(pick);
      }
    }
  }

  // 3. Remaining pairs
  for (const rank of TIEN_LEN_RANKS) {
    const rem = (byRank.get(rank) ?? []).filter(c => !used.has(tienLenCardId(c)));
    if (rem.length >= 2) {
      for (const card of rem) {
        used.add(tienLenCardId(card));
        result.push(card);
      }
    }
  }

  // 4. Singles & remaining cards in natural order
  for (const card of sorted) {
    if (!used.has(tienLenCardId(card))) result.push(card);
  }
  return result;
}

function PlayingCardFace({
  card,
  mini = false,
  interactive = false,
  selected = false,
  disabled = false,
  onClick,
}: {
  card: TienLenCard;
  mini?: boolean;
  interactive?: boolean;
  selected?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}) {
  const suit = suitInfo[card.suit];
  const isPig = card.rank === "2";
  const label = `${card.rank} ${suit.name}${isPig ? " (Heo)" : ""}`;

  const content = (
    <>
      <span className="tl-card-corner" aria-hidden="true">
        <span className="tl-card-rank">{card.rank}</span>
        <span className="tl-card-suit">{suit.glyph}</span>
      </span>
      {isPig && !mini && (
        <span className="tl-card-pig-mark" aria-hidden="true">🐷</span>
      )}
      <span className="tl-card-center" aria-hidden="true">{suit.glyph}</span>
      <span className="tl-card-corner tl-card-corner-bottom" aria-hidden="true">
        <span className="tl-card-rank">{card.rank}</span>
        <span className="tl-card-suit">{suit.glyph}</span>
      </span>
    </>
  );

  if (interactive) {
    return (
      <button
        type="button"
        className="tl-card tl-hand-card"
        data-red={suit.red || undefined}
        data-pig={isPig || undefined}
        data-selected={selected || undefined}
        aria-pressed={selected}
        aria-label={`${selected ? "Bỏ chọn" : "Chọn"} lá ${label}`}
        disabled={disabled}
        onClick={onClick}
      >
        {content}
      </button>
    );
  }

  return (
    <div
      className={mini ? "tl-card tl-card-mini" : "tl-card"}
      data-red={suit.red || undefined}
      data-pig={isPig || undefined}
      aria-label={label}
    >
      {content}
    </div>
  );
}

function formatFinishBadge(badge: string): { text: string; tone?: "freeze" | "win" } {
  if (/cóng/i.test(badge)) return { text: `${badge} 🥶`, tone: "freeze" };
  if (/heo/i.test(badge)) return { text: `${badge} 🐷` };
  if (/tứ quý/i.test(badge)) return { text: `${badge} 💥` };
  return { text: badge };
}

export default function TienLen({
  memberId,
  focusRoomId,
}: {
  memberId: string;
  focusRoomId?: string;
}) {
  const { enabled: soundEnabled, play: playGameSound, unlock: unlockSound } = useGameSound();
  const roomAnchor = useGameRoomFocus(focusRoomId);
  const requestedRoomId = focusRoomId ??
    (typeof window !== "undefined"
      ? new URLSearchParams(window.location.search).get("phong")?.toUpperCase() ?? undefined
      : undefined);

  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"solo" | "multi">("solo");
  const [selectedVariant, setSelectedVariant] = useState<TienLenVariant>();
  const [botSeats, setBotSeats] = useState(0);
  const [seats, setSeats] = useState<2 | 3 | 4>(4);
  const [stakeText, setStakeText] = useState("50");
  const [code, setCode] = useState(() =>
    requestedRoomId && invitePattern.test(requestedRoomId) ? requestedRoomId : "",
  );
  const [copied, setCopied] = useState(false);
  const [guide, setGuide] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [sortMode, setSortMode] = useState<"rank" | "group">("rank");
  const [hintNotice, setHintNotice] = useState("");
  const [chopFlash, setChopFlash] = useState<{ seq: number; label: string } | null>(null);
  const [clockNow, setClockNow] = useState(() => Date.now());

  const seenEvent = useRef<{ roomId: string; seq: number } | undefined>(undefined);
  const requestNumber = useRef(0);
  const acceptedRequest = useRef(0);
  const sending = useRef(false);
  const timersRef = useRef<number[]>([]);

  const room = snapshot?.room ?? null;
  const variant = room ? room.variant ?? "south" : selectedVariant ?? snapshot?.open.find(item => item.id === requestedRoomId)?.variant ?? "south";
  const variantName = tienLenVariantName(variant);

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  const load = useCallback(async (signal?: AbortSignal, afterConflict = false) => {
    if (sending.current && !afterConflict) return;
    const request = ++requestNumber.current;
    try {
      const res = await fetch(endpoint, { cache: "no-store", signal });
      const data = (await res.json()) as Snapshot & { error?: string };
      if (!res.ok) throw new Error(data.error || "Chưa tải được bàn Tiến Lên");
      if (!signal?.aborted && request > acceptedRequest.current) {
        acceptedRequest.current = request;
        setSnapshot(current => (current && current.revision > data.revision ? current : data));
      }
    } catch (problem) {
      if (!signal?.aborted && request > acceptedRequest.current) {
        setError(problem instanceof Error ? problem.message : "Chưa tải được bàn Tiến Lên");
      }
    }
  }, []);

  const send = useCallback(
    async (kind: string, extra?: Record<string, unknown>, retryOnConflict = true): Promise<boolean> => {
      if (sending.current) return false;
      sending.current = true;
      acceptedRequest.current = ++requestNumber.current;
      setBusy(true);
      setError("");
      setHintNotice("");
      try {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ kind, ...extra }),
        });
        const data = (await res.json()) as Snapshot & { error?: string };
        if (!res.ok) {
          if (res.status === 409 && retryOnConflict) {
            await load(undefined, true);
            return false;
          }
          throw new Error(data.error || "Không thực hiện được thao tác");
        }
        setSnapshot(current => (current && current.revision > data.revision ? current : data));
        return true;
      } catch (problem) {
        setError(problem instanceof Error ? problem.message : "Không thực hiện được thao tác");
        return false;
      } finally {
        sending.current = false;
        setBusy(false);
      }
    },
    [load],
  );

  const currentPlayer = room && room.status === "playing" ? room.players[room.turn] : undefined;
  const pollMs =
    room?.status === "playing"
      ? currentPlayer?.bot
        ? 650
        : 1_500
      : room?.status === "waiting"
        ? 1_500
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

  useEffect(() => {
    if (room?.status !== "playing" || !room.deadline) return;
    const id = window.setInterval(() => setClockNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [room?.status, room?.deadline]);

  // Event-driven sound effects & CHẶT HEO starburst animation
  useEffect(() => {
    const event = room?.lastEvent;
    const prev = seenEvent.current;
    const changedRoom = room?.id !== prev?.roomId;
    if (!changedRoom && (!event || event.seq <= (prev?.seq ?? 0))) return;
    seenEvent.current = room ? { roomId: room.id, seq: event?.seq ?? 0 } : undefined;
    clearTimers();
    if (changedRoom) {
      timersRef.current.push(window.setTimeout(() => {
        setSelectedIds([]);
        setChopFlash(null);
        setHintNotice("");
      }, 0));
    }
    if (!room || !event || (changedRoom && room.eventSeq > 1)) return;

    if (event.kind === "chop") {
      timersRef.current.push(window.setTimeout(() => {
        setChopFlash({ seq: event.seq, label: "CHẶT HEO! 💥" });
        if (soundEnabled) playGameSound("fanfare");
      }, 0));
      timersRef.current.push(window.setTimeout(() => setChopFlash(null), 1600));
      return;
    }

    if (event.kind === "win" || event.kind === "instantWin") {
      if (soundEnabled) {
        playGameSound(room.winnerId === memberId ? "fanfare" : "loss");
      }
      return;
    }

    if (event.kind === "deal") {
      if (soundEnabled) playGameSound("deal");
      return;
    }

    if (event.kind === "play") {
      if (soundEnabled) playGameSound("card");
      return;
    }

    if ((event.kind === "pass" || event.kind === "trickReset") && soundEnabled) {
      playGameSound("click");
    }
  }, [room, memberId, soundEnabled, playGameSound, clearTimers]);

  const myPlayer = useMemo(
    () => room?.players.find(p => p.id === memberId),
    [room, memberId],
  );
  const myTurn = !!room && room.status === "playing" && currentPlayer?.id === memberId;

  const displayedHand = useMemo(() => {
    const raw = room?.myHand ?? [];
    if (sortMode === "group" && variant === "north") return tienLenSortCards(raw).sort((a, b) => a.suit.localeCompare(b.suit));
    return sortMode === "group" ? groupSortCards(raw) : tienLenSortCards(raw);
  }, [room?.myHand, variant, sortMode]);

  const handIdSet = useMemo(() => new Set(displayedHand.map(tienLenCardId)), [displayedHand]);
  const activeSelectedSet = useMemo(
    () => new Set(selectedIds.filter(id => handIdSet.has(id))),
    [selectedIds, handIdSet],
  );
  const selectedCards = useMemo(
    () => displayedHand.filter(card => activeSelectedSet.has(tienLenCardId(card))),
    [displayedHand, activeSelectedSet],
  );

  // Live client validation pill
  const validation = useMemo(() => {
    if (!room || room.status !== "playing") {
      return { canPlay: false, state: "info" as const, text: "" };
    }
    if (selectedCards.length === 0) {
      if (!myTurn) {
        return {
          canPlay: false,
          state: "info" as const,
          text: currentPlayer
            ? `Đang chờ lượt ${currentPlayer.name}…`
            : "Đang chờ lượt…",
        };
      }
      if (room.mustInclude) {
        return {
          canPlay: false,
          state: "info" as const,
          text: `Lượt đầu · Cần có ${tienLenCardLabel(room.mustInclude)}`,
        };
      }
      if (!room.tableHand) {
        return {
          canPlay: false,
          state: "info" as const,
          text: "Vòng mới · Chọn bài bất kỳ để mở lượt!",
        };
      }
      return {
        canPlay: false,
        state: "info" as const,
        text: `Đánh lớn hơn ${room.tableHand.label} hoặc Bỏ lượt`,
      };
    }

    const combo = classifyTienLenHand(selectedCards, room.variant);
    if (!combo) {
      return {
        canPlay: false,
        state: "invalid" as const,
        text: `${selectedCards.length} lá chưa tạo thành bộ hợp lệ`,
      };
    }

    if (room.mustInclude) {
      const neededId = tienLenCardId(room.mustInclude);
      if (!selectedCards.some(card => tienLenCardId(card) === neededId)) {
        return {
          canPlay: false,
          state: "invalid" as const,
          text: `Cần có ${tienLenCardLabel(room.mustInclude)} ở lượt đầu`,
        };
      }
    }

    if (!canBeatTienLen(combo, room.tableHand, room.variant)) {
      return {
        canPlay: false,
        state: "invalid" as const,
        text: `${combo.label} · Chưa chặn được bài trên bàn`,
      };
    }

    if (isTienLenSpecialChop(combo, room.tableHand, room.variant)) {
      return {
        canPlay: true,
        state: "valid" as const,
        text: `${combo.label} · CHẶT HEO! 💥 Đánh được ✓`,
      };
    }

    return {
      canPlay: true,
      state: "valid" as const,
      text: `${combo.label} · Đánh được ✓`,
    };
  }, [room, selectedCards, myTurn, currentPlayer]);

  // Arrange opponents clockwise starting after viewer so seat placement feels natural
  const opponents = useMemo(() => {
    if (!room) return [] as TienLenPlayerView[];
    const myIdx = room.players.findIndex(p => p.id === memberId);
    if (myIdx < 0) return room.players;
    const ordered: TienLenPlayerView[] = [];
    for (let offset = 1; offset < room.players.length; offset++) {
      ordered.push(room.players[(myIdx + offset) % room.players.length]);
    }
    return ordered;
  }, [room, memberId]);

  const turnRemainingPct = useMemo(() => {
    if (!room || room.status !== "playing" || !room.deadline) return 100;
    const total = currentPlayer?.bot ? TIEN_LEN_BOT_DELAY_MS : TIEN_LEN_TURN_MS;
    const left = Math.max(0, room.deadline - clockNow);
    return Math.min(100, Math.round((left / total) * 100));
  }, [room, currentPlayer?.bot, clockNow]);

  const parsedStake = /^\d+$/.test(stakeText.trim()) ? Number(stakeText.trim()) : NaN;
  const maxStake = snapshot?.maxStake ?? 0;
  const balanceCents = snapshot?.balanceCents;
  const bots = mode === "solo" ? seats - 1 : Math.min(botSeats, seats - 1);
  const practice = bots > 0;
  const stakeValid = practice || (Number.isSafeInteger(parsedStake) && parsedStake >= 0 && parsedStake <= maxStake);
  const activeStake = practice || !Number.isSafeInteger(parsedStake) ? 0 : parsedStake;

  // Viewer settlement receipt
  const viewerSettlement = useMemo(() => {
    if (!room || room.status !== "finished" || !room.settlement) return null;
    const potCents = room.settlement.potCents;
    const stakeCents = room.stake * 100;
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
    };
  }, [room, memberId]);

  function toggleCard(card: TienLenCard) {
    unlockSound();
    if (soundEnabled) playGameSound("click");
    setHintNotice("");
    const id = tienLenCardId(card);
    setSelectedIds(prev => {
      const cleaned = prev.filter(item => handIdSet.has(item));
      return cleaned.includes(id) ? cleaned.filter(item => item !== id) : [...cleaned, id];
    });
  }

  function handleHint() {
    if (!room || room.status !== "playing") return;
    unlockSound();
    const suggestion = findTienLenHint(room.myHand, room.tableHand, room.mustInclude, room.variant);
    if (!suggestion || suggestion.length === 0) {
      setSelectedIds([]);
      setHintNotice("Chưa có bộ nào chặn được — bạn có thể bấm Bỏ lượt nhé!");
      if (soundEnabled) playGameSound("click");
      return;
    }
    setSelectedIds(suggestion.map(tienLenCardId));
    setHintNotice("");
    if (soundEnabled) playGameSound("click");
  }

  async function handlePlay() {
    if (!room || !myTurn || busy || !validation.canPlay) return;
    unlockSound();
    const ok = await send("play", {
      id: room.id,
      version: room.version,
      cards: selectedCards,
    });
    if (ok) setSelectedIds([]);
  }

  async function handlePass() {
    if (!room || !myTurn || busy || room.tableHand === null) return;
    unlockSound();
    const ok = await send("pass", { id: room.id, version: room.version });
    if (ok) setSelectedIds([]);
  }

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    if (!stakeValid) return;
    unlockSound();
    await send("create", {
      seats,
      solo: mode === "solo",
      variant,
      bots,
      ...(activeStake > 0 ? { stake: activeStake } : {}),
    });
  }

  async function handleJoinCode(event: FormEvent) {
    event.preventDefault();
    if (!invitePattern.test(code)) return;
    unlockSound();
    await send("join", { id: code });
  }

  // Split hand into 2 balanced rows on mobile (<560px); rendered as one inline fan on desktop via display:contents
  const handRows = useMemo(() => {
    if (displayedHand.length <= 7) return [displayedHand];
    const splitAt = Math.ceil(displayedHand.length / 2);
    return [displayedHand.slice(0, splitAt), displayedHand.slice(splitAt)];
  }, [displayedHand]);

  // =========================================================================
  // LOBBY / CREATE VIEW (when not in a room)
  // =========================================================================
  if (!room) {
    const openRooms = snapshot?.open.filter(item => (item.variant ?? "south") === variant) ?? [];
    return (
      <div className="tl-shell">
        <header className="tl-header">
          <div className="tl-brand">
            <div className="tl-brand-mascots" aria-hidden="true">
              <PenguinMascot size={42} />
              <SquirrelMascot size={42} />
            </div>
            <div className="tl-brand-copy">
              <p className="tl-eyebrow">
                <Sparkles size={13} aria-hidden="true" /> TRÒ CHƠI BÀI · 13 LÁ
              </p>
              <h1>{variantName}</h1>
            </div>
          </div>

          <div className="tl-header-actions">
            {balanceCents !== undefined && (
              <div className="tl-wallet-pill" data-tien-len-balance={balanceCents}>
                <Coins size={18} aria-hidden="true" />
                <div>
                  <span>Số dư credits</span>
                  <strong>{formatCredits(balanceCents)}</strong>
                </div>
              </div>
            )}
          </div>
        </header>

        {error && (
          <p className="tl-error-banner" role="alert">
            {error}
          </p>
        )}

        <div className="tl-lobby-grid">
          <section className="tl-hero-card">
            <div className="tl-hero-media">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={coverArt} alt="" />
              <div className="tl-hero-overlay">
                <span className="tl-hero-pill">
                  <Flame size={12} aria-hidden="true" /> {variant === "north" ? "Đồng chất · Tứ quý · 2–4 nhà" : "Chặt Heo · Tới Trắng · 2–4 nhà"}
                </span>
                <h2>Đánh 13 Lá Cùng Bé Cánh Cụt &amp; Chị Sóc Nâu</h2>
                <p>
                  {variant === "north" ? "Đánh sảnh đồng chất, ghép đôi cùng màu và dùng tứ quý chặt 2." : "Xếp sảnh, ba đôi thông hoặc tứ quý và đánh hết bài trước để về nhất."}
                </p>
              </div>
            </div>

            <form className="tl-create-form" onSubmit={handleCreate}>
              <div className="tl-mode-switch" role="group" aria-label="Luật chơi">
                <button type="button" aria-pressed={variant === "south"} onClick={() => setSelectedVariant("south")}>Miền Nam</button>
                <button type="button" aria-pressed={variant === "north"} onClick={() => setSelectedVariant("north")}>Miền Bắc</button>
              </div>
              <div className="tl-mode-switch" role="group" aria-label="Chế độ chơi Tiến Lên">
                <button
                  type="button"
                  aria-pressed={mode === "solo"}
                  onClick={() => setMode("solo")}
                >
                  <Bot size={16} aria-hidden="true" /> Chơi với Thú Máy (0 cr)
                </button>
                <button
                  type="button"
                  aria-pressed={mode === "multi"}
                  onClick={() => setMode("multi")}
                >
                  <Users size={16} aria-hidden="true" /> Tạo phòng với bạn bè
                </button>
              </div>

              <div className="tl-seats-row">
                <span>Số nhà trên bàn:</span>
                <div className="tl-chip-group" role="group" aria-label="Chọn số nhà">
                  {([2, 3, 4] as const).map(count => (
                    <button
                      key={count}
                      type="button"
                      aria-pressed={seats === count}
                      onClick={() => setSeats(count)}
                    >
                      {count} nhà
                    </button>
                  ))}
                </div>
              </div>

              {mode === "multi" && (
                <div className="tl-seats-row">
                  <span>Số bot</span>
                  <div className="tl-chip-group" role="group" aria-label="Chọn số bot">
                    {Array.from({ length: seats }, (_, count) => (
                      <button type="button" key={count} aria-pressed={bots === count} onClick={() => setBotSeats(count)}>
                        {count === 0 ? "Không có bot" : `${count} bot`}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {mode === "multi" && !practice && (
                <div className="tl-stake-box">
                  <div className="tl-stake-head">
                    <span>Mức cược mỗi nhà (credits)</span>
                    <small>Tối đa {numberFmt.format(maxStake)} cr</small>
                  </div>
                  <div className="tl-chip-group" role="group" aria-label="Chọn nhanh mức cược">
                    {stakePresets.map(preset => (
                      <button
                        key={preset}
                        type="button"
                        disabled={preset > maxStake}
                        aria-pressed={activeStake === preset}
                        onClick={() => setStakeText(String(preset))}
                      >
                        {preset === 0 ? "0 cr (Vui vẻ)" : `${numberFmt.format(preset)} cr`}
                      </button>
                    ))}
                  </div>
                  <div className="tl-stake-input-row">
                    <label htmlFor="tl-custom-stake">Hoặc nhập mức cược tùy chọn</label>
                    <input
                      id="tl-custom-stake"
                      className="tl-input"
                      type="number"
                      min={0}
                      max={maxStake}
                      step={1}
                      value={stakeText}
                      onChange={e => setStakeText(e.currentTarget.value)}
                      placeholder="0"
                    />
                  </div>
                  {activeStake > 0 && (
                    <p className="tl-pot-preview">
                      <Coins size={15} aria-hidden="true" /> Quỹ thưởng ({seats} nhà):{" "}
                      <strong>{numberFmt.format(activeStake * seats)} credits</strong> · Về nhất ăn trọn quỹ
                    </p>
                  )}
                </div>
              )}

              <div className="tl-form-actions">
                <button
                  type="submit"
                  className="tl-btn tl-btn-primary"
                  disabled={busy || !stakeValid}
                >
                  <Sparkles size={16} aria-hidden="true" />
                  {mode === "solo"
                    ? `Chia 13 lá với ${seats - 1} Thú Máy`
                    : activeStake > 0
                      ? `Mở bàn cược ${numberFmt.format(activeStake)} cr`
                      : practice ? `Mở bàn · ${bots} bot · 0 cr` : "Mở bàn vui vẻ (0 cr)"}
                </button>
                <button
                  type="button"
                  className="tl-btn tl-btn-secondary"
                  onClick={() => setGuide(true)}
                >
                  <BookOpen size={16} aria-hidden="true" /> Luật Tiến Lên
                </button>
              </div>
            </form>
          </section>

          <section className="tl-open-rooms" aria-label={`Phòng chờ ${variantName}`}>
            <div className="tl-open-head">
              <h2>
                <Users size={17} aria-hidden="true" /> Bàn đang mở
              </h2>
              <span>{openRooms.length} bàn</span>
            </div>

            <form className="tl-code-form" onSubmit={handleJoinCode}>
              <input
                className="tl-input"
                type="text"
                value={code}
                onChange={e => setCode(e.currentTarget.value.toUpperCase())}
                placeholder="Mã bàn 6 ký tự"
                maxLength={6}
                spellCheck={false}
                autoCapitalize="characters"
                aria-label="Nhập mã bàn 6 ký tự"
              />
              <button
                type="submit"
                className="tl-btn tl-btn-secondary"
                disabled={!invitePattern.test(code) || busy}
              >
                Vào mã <ArrowRight size={15} aria-hidden="true" />
              </button>
            </form>

            {openRooms.length === 0 ? (
              <p className="tl-empty">
                Chưa có bàn chờ nào. Bạn mở một bàn Tiến Lên bên trái rồi gửi mã mời bạn bè cùng chơi nhé!
              </p>
            ) : (
              <ul className="tl-room-list">
                {openRooms.map(openRoom => (
                  <li key={openRoom.id} {...roomAnchor(openRoom.id)}>
                    <div>
                      <strong>Bàn của {openRoom.host}</strong>
                      <small>
                        Mã {openRoom.id} · {openRoom.count}/{openRoom.seats} nhà
                        {!!openRoom.bots && ` · ${openRoom.bots} bot`}
                        {openRoom.stake
                          ? ` · Cược ${numberFmt.format(openRoom.stake)} cr`
                          : " · Miễn phí"}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="tl-btn tl-btn-primary"
                      disabled={busy || (!!openRoom.stake && openRoom.stake > maxStake)}
                      onClick={() => {
                        unlockSound();
                        void send("join", { id: openRoom.id });
                      }}
                    >
                      Vào bàn
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {guide && <TienLenGuideDialog variant={variant} onClose={() => setGuide(false)} />}
      </div>
    );
  }

  // =========================================================================
  // ACTIVE ROOM WRAPPER (.game-active-stage hides Mèo Bông automatically!)
  // =========================================================================
  const isHost = room.host === memberId;
  const hasBots = room.players.some(player => player.bot);
  const playerBySeat = new Map<TienLenSeat, TienLenPlayerView>();
  for (const player of room.players) playerBySeat.set(player.seat, player);
  const allSeatSlots: TienLenSeat[] = ([0, 1, 2, 3] as TienLenSeat[]).slice(0, room.seats);
  const tableOwner = room.tableOwnerId
    ? room.players.find(p => p.id === room.tableOwnerId)
    : undefined;
  const myPassed = room.passed.includes(memberId);

  return (
    <div className="tl-shell game-active-stage" {...roomAnchor(room.id)}>
      <header className="tl-header">
        <div className="tl-brand">
          <div className="tl-brand-mascots" aria-hidden="true">
            <PenguinMascot size={38} />
            <SquirrelMascot size={38} />
          </div>
          <div className="tl-brand-copy">
            <p className="tl-eyebrow">
              <Sparkles size={12} aria-hidden="true" /> {variantName.toLocaleUpperCase("vi")} · 13 LÁ
            </p>
            <div className="tl-title-row">
              <h1>Bàn #{room.id}</h1>
              {room.stake > 0 && (
                <span className="tl-pot-pill" data-locked={room.status !== "waiting" || undefined}>
                  <Coins size={14} aria-hidden="true" />
                  {room.status === "waiting"
                    ? `Cược ${numberFmt.format(room.stake)} cr/nhà`
                    : `Quỹ thưởng ${formatCredits(room.potCents ?? room.stake * room.players.length * 100)}`}
                </span>
              )}
            </div>
          </div>
        </div>

        {room.status === "waiting" && (
          <div className="tl-invite-bar">
            <span>
              Mã phòng: <strong>{room.id}</strong>
            </span>
            <button
              type="button"
              className="tl-btn tl-btn-secondary"
              onClick={async () => {
                const url = new URL("/", window.location.origin);
                url.searchParams.set("game", "tien-len");
                url.searchParams.set("phong", room.id);
                try {
                  await navigator.clipboard.writeText(url.toString());
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 2000);
                } catch {
                  setCopied(false);
                  setError(`Hãy gửi mã phòng ${room.id} cho bạn bè nhé!`);
                }
              }}
            >
              <Copy size={14} aria-hidden="true" /> {copied ? "Đã chép link!" : "Chép link mời"}
            </button>
          </div>
        )}

        <div className="tl-header-actions">
          {balanceCents !== undefined && (
            <div className="tl-wallet-pill" data-tien-len-balance={balanceCents}>
              <Coins size={17} aria-hidden="true" />
              <div>
                <span>Số dư credits</span>
                <strong>{formatCredits(balanceCents)}</strong>
              </div>
            </div>
          )}
          <button
            type="button"
            className="tl-btn tl-btn-secondary"
            onClick={() => setGuide(true)}
          >
            <BookOpen size={15} aria-hidden="true" /> Luật
          </button>
          <button
            type="button"
            className="tl-btn tl-btn-secondary"
            disabled={busy}
            onClick={() =>
              room.status === "finished"
                ? void send("leave", { id: room.id, version: room.version })
                : setLeaving(true)
            }
          >
            {room.status === "finished" ? "Về sảnh Tiến Lên" : "Rời bàn"}
          </button>
        </div>
      </header>

      {error && (
        <p className="tl-error-banner" role="alert">
          {error}
        </p>
      )}

      {/* ================================================================= */}
      {/* WAITING ROOM                                                      */}
      {/* ================================================================= */}
      {room.status === "waiting" ? (
        <section className="tl-waiting-stage" aria-label="Phòng chờ Tiến Lên">
          <div className="tl-waiting-cards">
            {allSeatSlots.map(seat => {
              const player = playerBySeat.get(seat);
              const profile = seatProfiles[seat];
              return (
                <article
                  key={seat}
                  className="tl-wait-seat"
                  data-filled={!!player || undefined}
                  style={
                    {
                      "--seat-bg": profile.bg,
                      "--seat-border": profile.border,
                      "--seat-chip-bg": profile.chipBg,
                      "--seat-chip-ink": profile.chipInk,
                    } as CSSProperties
                  }
                >
                  <div className="tl-wait-avatar">
                    <SeatAnimalMascot seat={seat} size={62} />
                  </div>
                  <span className="tl-animal-chip">{profile.animal}</span>
                  <strong>{player ? player.name : "Đang chờ bạn vào…"}</strong>
                  <small>
                    {player
                      ? player.id === room.host
                        ? "Chủ bàn"
                        : player.bot ? "Bot" : "Đã sẵn sàng"
                      : profile.subtitle}
                  </small>
                </article>
              );
            })}
          </div>

          <div className="tl-waiting-footer">
            <p>
              Đã đủ <strong>{room.players.length}/{room.seats}</strong> nhà.{" "}
              {room.stake > 0
                ? `Mỗi nhà góp ${numberFmt.format(room.stake)} credits (Quỹ tạm tính ${numberFmt.format(room.stake * room.players.length)} cr).`
                : "Bàn chơi miễn phí vui vẻ."}
            </p>
            <div className="tl-form-actions">
              {isHost ? (
                <button
                  type="button"
                  className="tl-btn tl-btn-play"
                  disabled={room.players.length < 2 || (hasBots && room.players.length < room.seats) || busy}
                  onClick={() => {
                    unlockSound();
                    void send("start", { id: room.id, version: room.version });
                  }}
                >
                  <Sparkles size={16} aria-hidden="true" /> Chia 13 lá &amp; Bắt đầu!
                </button>
              ) : (
                <span className="tl-wait-hint">Chờ chủ bàn chia 13 lá…</span>
              )}
            </div>
          </div>
        </section>
      ) : room.status === "playing" ? (
        /* ================================================================= */
        /* ACTIVE TABLE                                                      */
        /* ================================================================= */
        <div className="tl-arena">
          <section className="tl-table" aria-label={`Bàn ${variantName}`}>
            <span className="tl-table-watermark" aria-hidden="true">
              {variantName.toLocaleUpperCase("vi")}
            </span>

            {/* Opponents around top/sides of mint felt table */}
            <div className="tl-opponents" data-count={opponents.length}>
              {opponents.map(opponent => {
                const profile = seatProfiles[opponent.seat];
                const isTurn = currentPlayer?.id === opponent.id;
                const hasPassed = room.passed.includes(opponent.id);
                const visibleBacks = Math.min(5, Math.max(0, opponent.cardCount));
                return (
                  <article
                    key={opponent.id}
                    className="tl-opponent-card"
                    data-turn={isTurn || undefined}
                    data-passed={hasPassed || undefined}
                    data-out={opponent.out || undefined}
                    style={
                      {
                        "--seat-border": profile.border,
                        "--seat-chip-bg": profile.chipBg,
                      } as CSSProperties
                    }
                  >
                    <div className="tl-opponent-top">
                      <div className="tl-seat-avatar">
                        <SeatAnimalMascot seat={opponent.seat} size={36} />
                      </div>
                      <div className="tl-opponent-info">
                        <div className="tl-opponent-name">
                          <strong>{opponent.name}</strong>
                          {opponent.bot && (
                            <span className="tl-bot-pill">
                              <Bot size={10} aria-hidden="true" /> Bot
                            </span>
                          )}
                        </div>
                        <div className="tl-opponent-meta">
                          <span className="tl-back-stack">
                            {visibleBacks > 0 && (
                              <span className="tl-mini-backs" aria-hidden="true">
                                {Array.from({ length: visibleBacks }, (_, idx) => (
                                  <span key={idx} className="tl-mini-back" />
                                ))}
                              </span>
                            )}
                            <span
                              className="tl-count-badge"
                              data-low={opponent.cardCount > 0 && opponent.cardCount <= 3 || undefined}
                            >
                              {opponent.cardCount} lá
                            </span>
                          </span>
                          {hasPassed && <span className="tl-passed-pill">Đã bỏ lượt</span>}
                          {isTurn && !hasPassed && <span className="tl-turn-pill">Đang đánh</span>}
                        </div>
                      </div>
                    </div>

                    {isTurn && (
                      <div className="tl-timer-track" aria-hidden="true">
                        <div className="tl-timer-fill" style={{ width: `${turnRemainingPct}%` }} />
                      </div>
                    )}
                  </article>
                );
              })}
            </div>

            {/* Center Trick Pile */}
            <div className="tl-center-stage" aria-live="polite">
              {room.tableHand ? (
                <>
                  <div className="tl-table-pile">
                    {room.tableHand.cards.map((card, index) => {
                      const mid = (room.tableHand!.cards.length - 1) / 2;
                      const tilt = (index - mid) * 3.2;
                      return (
                        <div
                          key={`${room.eventSeq}-${tienLenCardId(card)}`}
                          className="tl-table-card-wrap"
                          style={{ transform: `rotate(${tilt}deg)` }}
                        >
                          <PlayingCardFace card={card} />
                        </div>
                      );
                    })}
                  </div>
                  <div className="tl-combo-callout">
                    <span
                      className="tl-combo-badge"
                      data-pig={room.tableHand.isPig || undefined}
                      data-chop={room.tableHand.isChop || undefined}
                    >
                      {room.tableHand.label}
                      {room.tableHand.isPig ? " 🐷" : room.tableHand.isChop ? " 💥" : "!"}
                    </span>
                    {tableOwner && (
                      <span className="tl-combo-owner">
                        {tableOwner.id === memberId ? "Bạn vừa đánh" : `${tableOwner.name} đánh`}
                      </span>
                    )}
                  </div>
                </>
              ) : (
                <div className="tl-center-empty">
                  <strong>
                    {room.mustInclude
                      ? `Mở ván mới · Cần ra ${tienLenCardLabel(room.mustInclude)}`
                      : "Vòng mới tinh — tự do ra bài!"}
                  </strong>
                  <span>
                    <Sparkles size={13} aria-hidden="true" />{" "}
                    {myTurn
                      ? "Đến lượt bạn dẫn đầu vòng này!"
                      : `Chờ ${currentPlayer?.name ?? "đối thủ"} mở vòng…`}
                  </span>
                </div>
              )}

              {chopFlash && (
                <div key={chopFlash.seq} className="tl-chop-burst" role="status">
                  {chopFlash.label}
                </div>
              )}
            </div>
          </section>

          {/* Interactive 13-Card Player Hand & Action Dock */}
          <section className="tl-player-deck" data-turn={myTurn || undefined} aria-label="Bài trên tay bạn">
            <div className="tl-player-bar">
              <div className="tl-player-me">
                {myPlayer && (
                  <div
                    className="tl-seat-avatar"
                    style={
                      {
                        "--seat-border": seatProfiles[myPlayer.seat].border,
                        "--seat-chip-bg": seatProfiles[myPlayer.seat].chipBg,
                      } as CSSProperties
                    }
                  >
                    <SeatAnimalMascot seat={myPlayer.seat} size={36} />
                  </div>
                )}
                <div className="tl-player-me-copy">
                  <span>
                    {myTurn
                      ? "ĐẾN LƯỢT BẠN!"
                      : myPassed
                        ? "BẠN ĐÃ BỎ LƯỢT VÒNG NÀY"
                        : "BÀI CỦA BẠN"}
                  </span>
                  <strong>
                    {myPlayer?.name ?? "Bạn"} · {displayedHand.length} lá
                    {selectedCards.length > 0 ? ` (Đang chọn ${selectedCards.length})` : ""}
                  </strong>
                </div>
              </div>

              <span className="tl-validation-pill" data-state={hintNotice ? "info" : validation.state}>
                {validation.state === "valid" && !hintNotice && (
                  <CheckCircle2 size={14} aria-hidden="true" />
                )}
                {hintNotice || validation.text}
              </span>
            </div>

            {myTurn && (
              <div className="tl-timer-track" aria-hidden="true">
                <div className="tl-timer-fill" style={{ width: `${turnRemainingPct}%` }} />
              </div>
            )}

            <div className="tl-hand-stage">
              <div className="tl-hand-fan">
                {handRows.map((rowCards, rowIndex) => (
                  <div key={rowIndex} className="tl-hand-mobile-row">
                    {rowCards.map(card => {
                      const id = tienLenCardId(card);
                      return (
                        <PlayingCardFace
                          key={id}
                          card={card}
                          interactive
                          selected={activeSelectedSet.has(id)}
                          disabled={busy}
                          onClick={() => toggleCard(card)}
                        />
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>

            <div className="tl-action-dock">
              <div className="tl-action-left">
                <button
                  type="button"
                  className="tl-btn tl-btn-hint"
                  disabled={!myTurn || busy}
                  onClick={handleHint}
                >
                  <Lightbulb size={16} aria-hidden="true" /> Gợi ý
                </button>
                <button
                  type="button"
                  className="tl-btn tl-btn-secondary"
                  onClick={() => {
                    unlockSound();
                    if (soundEnabled) playGameSound("click");
                    setSortMode(prev => (prev === "rank" ? "group" : "rank"));
                  }}
                >
                  <ArrowUpDown size={15} aria-hidden="true" />{" "}
                  {sortMode === "rank" ? "Xếp bài (Gom bộ)" : "Xếp bài (Theo số)"}
                </button>
                <button
                  type="button"
                  className="tl-btn tl-btn-secondary"
                  disabled={selectedCards.length === 0 || busy}
                  onClick={() => {
                    unlockSound();
                    if (soundEnabled) playGameSound("click");
                    setSelectedIds([]);
                  }}
                >
                  <X size={15} aria-hidden="true" /> Bỏ chọn
                </button>
              </div>

              <div className="tl-action-right">
                <button
                  type="button"
                  className="tl-btn tl-btn-pass"
                  disabled={!myTurn || busy || room.tableHand === null}
                  onClick={handlePass}
                >
                  <SkipForward size={16} aria-hidden="true" /> Bỏ lượt
                </button>
                <button
                  type="button"
                  className="tl-btn tl-btn-play"
                  disabled={!myTurn || busy || !validation.canPlay}
                  onClick={handlePlay}
                >
                  <Send size={16} aria-hidden="true" /> Đánh bài
                </button>
              </div>
            </div>
          </section>

          {room.log.length > 0 && (
            <section className="tl-log-card" aria-label="Diễn biến ván bài">
              <h3>Diễn biến mới nhất</h3>
              <ul>
                {room.log.slice(0, 4).map((entry, idx) => (
                  <li key={idx}>{entry}</li>
                ))}
              </ul>
            </section>
          )}
        </div>
      ) : (
        /* ================================================================= */
        /* FINISH SUMMARY & QUYẾT TOÁN CREDITS RECEIPT                       */
        /* ================================================================= */
        <section className="tl-finish-card" aria-label="Tổng kết ván Tiến Lên">
          <div className="tl-winner-banner">
            {(() => {
              const winner = room.players.find(p => p.id === room.winnerId);
              return winner ? (
                <div className="tl-winner-hero">
                  <div className="tl-winner-avatar">
                    <Crown size={22} className="tl-winner-crown" aria-hidden="true" />
                    <SeatAnimalMascot seat={winner.seat} size={56} />
                  </div>
                  <div className="tl-winner-copy">
                    <p>
                      <Trophy size={14} aria-hidden="true" /> QUÁN QUÂN TIẾN LÊN
                    </p>
                    <h2>
                      {winner.name}
                      {winner.id === memberId ? " (Bạn)" : ""}
                    </h2>
                  </div>
                </div>
              ) : (
                <div className="tl-winner-copy">
                  <h2>Ván bài đã khép lại</h2>
                </div>
              );
            })()}

            {room.instantWinReason && (
              <span className="tl-instant-pill">
                <Sparkles size={15} aria-hidden="true" /> Tới Trắng! · {room.instantWinReason}
              </span>
            )}
          </div>

          <div className="tl-reveal-grid">
            {room.players.map(player => {
              const isWinner = player.id === room.winnerId;
              const remainingCards = tienLenSortCards(player.hand ?? []);
              const badges = player.finishBadges ?? [];
              return (
                <article
                  key={player.id}
                  className="tl-reveal-player"
                  data-winner={isWinner || undefined}
                >
                  <div className="tl-reveal-head">
                    <div className="tl-reveal-who">
                      <div
                        className="tl-seat-avatar"
                        style={
                          {
                            "--seat-border": seatProfiles[player.seat].border,
                            "--seat-chip-bg": seatProfiles[player.seat].chipBg,
                          } as CSSProperties
                        }
                      >
                        <SeatAnimalMascot seat={player.seat} size={34} />
                      </div>
                      <div>
                        <strong>
                          {player.name}
                          {player.id === memberId ? " (Bạn)" : ""}
                        </strong>
                      </div>
                    </div>
                    <span className="tl-count-badge">
                      {isWinner ? "Về nhất 👑" : `Còn ${player.cardCount} lá`}
                    </span>
                  </div>

                  {badges.length > 0 && (
                    <div className="tl-badge-row">
                      {badges.map(badge => {
                        const fmt = formatFinishBadge(badge);
                        return (
                          <span key={badge} className="tl-finish-badge" data-tone={fmt.tone}>
                            {fmt.text}
                          </span>
                        );
                      })}
                    </div>
                  )}

                  {remainingCards.length > 0 ? (
                    <div className="tl-reveal-cards">
                      {remainingCards.map(card => (
                        <PlayingCardFace key={tienLenCardId(card)} card={card} mini />
                      ))}
                    </div>
                  ) : (
                    <p className="tl-reveal-empty">
                      {isWinner ? "Đã đánh sạch 13 lá!" : "Không còn lá trên tay."}
                    </p>
                  )}
                </article>
              );
            })}
          </div>

          {room.stake > 0 && viewerSettlement && (
            <div className="tl-receipt">
              <h3>
                <Coins size={16} aria-hidden="true" /> Quyết toán Credits
              </h3>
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
                <div
                  className="tl-receipt-total"
                  data-gain={viewerSettlement.walletChangeCents >= 0 || undefined}
                >
                  <dt>Biến động ví ròng</dt>
                  <dd>
                    {viewerSettlement.walletChangeCents > 0 ? "+" : ""}
                    {formatCredits(viewerSettlement.walletChangeCents)}
                  </dd>
                </div>
              </dl>
            </div>
          )}

          <div className="tl-form-actions">
            <button
              type="button"
              className="tl-btn tl-btn-play"
              disabled={busy}
              onClick={() => {
                unlockSound();
                void send("rematch", { id: room.id, version: room.version });
              }}
            >
              <RotateCcw size={16} aria-hidden="true" /> Chơi ván mới
            </button>
            <button
              type="button"
              className="tl-btn tl-btn-secondary"
              disabled={busy}
              onClick={() => void send("leave", { id: room.id, version: room.version })}
            >
              Về sảnh Tiến Lên
            </button>
          </div>
        </section>
      )}

      {guide && <TienLenGuideDialog variant={variant} onClose={() => setGuide(false)} />}

      {leaving && (
        <Dialog
          onClose={() => setLeaving(false)}
          busy={busy}
          title={`Rời bàn ${variantName}?`}
          description={
            room.status === "playing" && room.stake > 0
              ? "Nếu rời bàn khi ván cược đang diễn ra, bạn sẽ bỏ cuộc và mất phần cược đã góp vào quỹ."
              : "Bạn có chắc muốn rời khỏi bàn chơi này không?"
          }
        >
          <div className="tl-form-actions">
            <button
              type="button"
              className="tl-btn tl-btn-secondary"
              disabled={busy}
              onClick={() => setLeaving(false)}
            >
              Ở lại
            </button>
            <button
              type="button"
              className="tl-btn tl-btn-pass"
              disabled={busy}
              onClick={async () => {
                setLeaving(false);
                await send("leave", { id: room.id, version: room.version });
              }}
            >
              Xác nhận rời bàn
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

function TienLenGuideDialog({ variant, onClose }: { variant: TienLenVariant; onClose: () => void }) {
  return (
    <Dialog onClose={onClose} title={`Luật chơi ${tienLenVariantName(variant)}`}>
      <div className="tl-guide-body">
        {variant === "north" ? <ul>
          <li>Mỗi nhà cầm 13 lá. Người có lá thấp nhất đánh trước và phải đánh kèm lá đó. Ai hết bài trước thắng.</li>
          <li>Lá lẻ chặn lá cùng chất có số lớn hơn. Lá 2 chặn mọi lá lẻ từ 3 đến A. Thứ tự của 2 là ♠, ♣, ♦, ♥ từ thấp đến cao.</li>
          <li>Đôi cùng số và cùng màu chặn đôi lớn hơn theo màu tương ứng. Bộ ba hơn số và có cùng bộ chất mới chặn được nhau.</li>
          <li>Sảnh có từ ba lá liên tiếp cùng chất, từ 3 đến A. Sảnh chặn phải cùng chất và số lá. Tứ quý chặt một lá 2 hoặc tứ quý nhỏ hơn.</li>
          <li>Bỏ lượt thì chờ vòng mới. Bàn người thật có thể góp vào quỹ chung. Bàn có bot chơi miễn phí.</li>
        </ul> : <ul>
          <li>
            <strong>Thứ tự lá &amp; chất:</strong> <strong>3 &lt; 4 &lt; … &lt; A &lt; 2 (Heo)</strong>. Chất từ nhỏ tới lớn: <strong>♠ Bích &lt; ♣ Chuồn &lt; ♦ Rô &lt; ♥ Cơ</strong>.
          </li>
          <li>
            <strong>Các bộ hợp lệ:</strong> Rác (1 lá), Đôi, Sám (3 lá giống nhau), Sảnh (từ 3 lá liên tiếp trở lên, <strong>không chứa 2</strong>), Tứ quý và 3–6 Đôi thông (không chứa 2).
          </li>
          <li>
            <strong>Chặt Heo &amp; Chặt Hàng 💥:</strong> <strong>3 Đôi thông</strong> chặt được 1 Heo; <strong>Tứ quý</strong> chặt được 1 Heo, Đôi Heo và 3 Đôi thông; <strong>4 Đôi thông</strong> chặt được cả Tứ quý!
          </li>
          <li>
            <strong>Tới Trắng:</strong> Chia bài xong có ngay <em>Sảnh Rồng (3→A)</em>, <em>Tứ quý Heo</em>, <em>5 Đôi thông</em> hoặc <em>6 Đôi</em> sẽ thắng lập tức!
          </li>
          <li>
            <strong>Mở màn &amp; Bỏ lượt:</strong> Người cầm <strong>3♠</strong> (hoặc lá nhỏ nhất) đi đầu và phải đánh kèm lá đó. Khi tất cả nhà khác bỏ lượt, người giữ bài trên bàn được mở vòng mới tự do. Ai hết 13 lá trước thắng trọn quỹ!
          </li>
        </ul>}
        <div className="tl-form-actions">
          <button type="button" className="tl-btn tl-btn-primary" onClick={onClose}>
            Đã hiểu, vào bàn thôi!
          </button>
        </div>
      </div>
    </Dialog>
  );
}
