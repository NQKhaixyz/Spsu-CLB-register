"use client";

import {
  AlertTriangle, ArrowRight, Bot, Check, CircleHelp, Coins, Crosshair, Flame, Heart, Link2, Lock, Minus, Plus, Receipt,
  ShieldCheck, Sparkles, Timer, Trophy, Users, Zap,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { formatCredits, type MysteryBoxView, type MysterySettlementView } from "../lib/games";
import {
  isMysteryBot, MYSTERY_BOT_PAYOUT_PERCENT, MYSTERY_MAX_TRAPS, MYSTERY_ROOM_CAPACITY, MYSTERY_TILE_COUNT,
  MYSTERY_TURN_MS, mysteryRoomPotCents,
  type MysteryCommand, type MysteryView,
} from "../lib/mystery-box";
import { useGameRoomFocus } from "./game-room-focus";
import { useGameSound } from "./game-sound";
import { MemberName, useMemberIdentity } from "./member-identity";
import { Avatar, Button, Dialog, Field, FormFooter } from "./ui";

const endpoint = "/api/games/mystery-box";
const turnMotionMs = 1_650;
const fullCircle = 360;
const sectorAngle = fullCircle / MYSTERY_TILE_COUNT;
const chambers = Array.from({ length: MYSTERY_TILE_COUNT }, (_, index) => index);
const cylinderLayers = [-26, -21, -16, -11, -6, -2, 2] as const;
const quickStakes = [10, 50, 100, 500, 1_000] as const;
const creditNumber = new Intl.NumberFormat("vi-VN");
const riskPercentFormat = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });
const creditLabel = (value: number) => formatCredits(value * 100) + " credits";
const centsLabel = (cents: number) => formatCredits(cents) + " credits";
const signedCredits = (cents: number) => (cents > 0 ? "+" : "") + formatCredits(cents);
const riskPercentLabel = (traps: number) => riskPercentFormat.format((traps / MYSTERY_TILE_COUNT) * 100) + "%";
const chamberLabel = (tile: number) => String(tile + 1).padStart(2, "0");

function previewLoadedSlots(traps: number) {
  const loaded = new Set<number>();
  const count = Math.max(0, Math.min(MYSTERY_TILE_COUNT, traps));
  for (let index = 0; index < count; index++) {
    loaded.add(Math.floor((index * MYSTERY_TILE_COUNT) / count));
  }
  return loaded;
}

function parseStakeInput(raw: string, max: number) {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const stake = Number(trimmed);
  return Number.isSafeInteger(stake) && stake >= 1 && stake <= max ? stake : undefined;
}

type Room = NonNullable<MysteryView["room"]>;
type Settlement = MysterySettlementView;
type Snapshot = MysteryBoxView;
type MascotMood = "idle" | "holding" | "safe" | "out" | "winner";

const animalRoster = [
  { id: "cat", name: "Mèo Bông", accent: "#f7a8c4" },
  { id: "fox", name: "Cáo Cam", accent: "#f28b3c" },
  { id: "rabbit", name: "Thỏ Ngọc", accent: "#d5aef7" },
  { id: "bear", name: "Gấu Mật", accent: "#d4985a" },
  { id: "panda", name: "Gấu Trúc", accent: "#b6c8dc" },
  { id: "frog", name: "Ếch Cốm", accent: "#5ce09e" },
] as const;

const animalForSeat = (index: number) => animalRoster[index % animalRoster.length];

function AnimalMascot({ seatIndex, mood = "idle", compact = false }: {
  seatIndex: number;
  mood?: MascotMood;
  compact?: boolean;
}) {
  const species = animalForSeat(seatIndex).id;
  const isFrog = species === "frog";
  const isPanda = species === "panda";
  const eyeY = isFrog ? 25 : 35;
  const eyeLx = isFrog ? 22 : 24;
  const eyeRx = isFrog ? 42 : 40;
  const eyeStroke = isPanda ? "#f8fbff" : "#1d151c";
  const eyeFill = isPanda ? "#f8fbff" : "#1b141a";
  const mouthY = isFrog ? 42 : 44;

  return <svg className="mascot-svg" viewBox="0 0 64 64" width={compact ? 26 : 54} height={compact ? 26 : 54} aria-hidden="true">
    {/* Ears / Head Silhouette */}
    {species === "cat" && <>
      <path d="M15 31 L13 13 L28 22 Z" fill="#fff7ee" stroke="#d8c3b2" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M49 31 L51 13 L36 22 Z" fill="#fff7ee" stroke="#d8c3b2" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M17 28 L16 17 L25 23 Z" fill="#f7b2c8" />
      <path d="M47 28 L48 17 L39 23 Z" fill="#f7b2c8" />
      <ellipse cx="32" cy="38" rx="18.5" ry="16" fill="#fff8f0" stroke="#dbc6b4" strokeWidth="1.6" />
      {/* Cute bow & collar */}
      <path d="M21 51 Q32 55 43 51" fill="none" stroke="#c83446" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M26 53 L32 56 L26 59 Z M38 53 L32 56 L38 59 Z" fill="#e24858" />
      <circle cx="32" cy="56" r="2.2" fill="#ffd97a" />
    </>}
    {species === "fox" && <>
      <path d="M14 31 L12 11 L28 22 Z" fill="#e87930" stroke="#9e4515" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M50 31 L52 11 L36 22 Z" fill="#e87930" stroke="#9e4515" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M12 11 L17 17 L13 19 Z M52 11 L47 17 L51 19 Z" fill="#3b2014" />
      <path d="M16 28 L16 18 L24 23 Z M48 28 L48 18 L40 23 Z" fill="#ffdfb8" />
      <ellipse cx="32" cy="38" rx="18.5" ry="15.8" fill="#eb7d34" stroke="#a64a17" strokeWidth="1.5" />
      <path d="M14 39 Q22 36 32 45 Q42 36 50 39 Q48 53 32 54 Q16 53 14 39 Z" fill="#fff3de" />
    </>}
    {species === "rabbit" && <>
      <ellipse cx="22" cy="17" rx="4.8" ry="11.2" transform="rotate(-11 22 17)" fill="#f8f3ff" stroke="#cdbde6" strokeWidth="1.5" />
      <ellipse cx="42" cy="17" rx="4.8" ry="11.2" transform="rotate(11 42 17)" fill="#f8f3ff" stroke="#cdbde6" strokeWidth="1.5" />
      <ellipse cx="22" cy="18" rx="2.4" ry="7.4" transform="rotate(-11 22 18)" fill="#f8b6cf" />
      <ellipse cx="42" cy="18" rx="2.4" ry="7.4" transform="rotate(11 42 18)" fill="#f8b6cf" />
      <ellipse cx="32" cy="39" rx="18" ry="15.5" fill="#faf6ff" stroke="#d0c0e8" strokeWidth="1.5" />
    </>}
    {species === "bear" && <>
      <circle cx="16" cy="23" r="6.8" fill="#b7753c" stroke="#7d4a1f" strokeWidth="1.5" />
      <circle cx="48" cy="23" r="6.8" fill="#b7753c" stroke="#7d4a1f" strokeWidth="1.5" />
      <circle cx="16" cy="23" r="3.4" fill="#efd0a5" />
      <circle cx="48" cy="23" r="3.4" fill="#efd0a5" />
      <ellipse cx="32" cy="38" rx="18.5" ry="16" fill="#be7c42" stroke="#804c20" strokeWidth="1.5" />
      <ellipse cx="32" cy="43" rx="8.6" ry="6.2" fill="#f7deb5" />
    </>}
    {species === "panda" && <>
      <circle cx="16" cy="23" r="6.6" fill="#232833" />
      <circle cx="48" cy="23" r="6.6" fill="#232833" />
      <ellipse cx="32" cy="38" rx="18.5" ry="16" fill="#fbfdff" stroke="#c8d2de" strokeWidth="1.6" />
      <ellipse cx="24" cy="35.5" rx="5.6" ry="4.6" transform="rotate(-18 24 35.5)" fill="#222731" />
      <ellipse cx="40" cy="35.5" rx="5.6" ry="4.6" transform="rotate(18 40 35.5)" fill="#222731" />
    </>}
    {species === "frog" && <>
      <circle cx="22" cy="25" r="7.6" fill="#3eb57a" stroke="#22754c" strokeWidth="1.5" />
      <circle cx="42" cy="25" r="7.6" fill="#3eb57a" stroke="#22754c" strokeWidth="1.5" />
      <circle cx="22" cy="25" r="5" fill="#f5fff8" />
      <circle cx="42" cy="25" r="5" fill="#f5fff8" />
      <ellipse cx="32" cy="40" rx="19" ry="14.2" fill="#42bc7f" stroke="#22754c" strokeWidth="1.5" />
      <ellipse cx="32" cy="46" rx="13.5" ry="6.6" fill="#c5f6d6" />
    </>}

    {/* Rosy Cheeks */}
    <ellipse cx="18" cy={isFrog ? 41 : 42} rx="3.4" ry="2.1" fill="#ff8ca4" opacity={mood === "out" ? 0.25 : 0.6} />
    <ellipse cx="46" cy={isFrog ? 41 : 42} rx="3.4" ry="2.1" fill="#ff8ca4" opacity={mood === "out" ? 0.25 : 0.6} />

    {/* Nose (non-frog) */}
    {!isFrog && (
      <ellipse
        cx="32"
        cy="40"
        rx={species === "bear" || species === "panda" ? 3.2 : 2.3}
        ry={species === "bear" || species === "panda" ? 2.2 : 1.7}
        fill={species === "cat" || species === "rabbit" ? "#f28ca8" : "#2b1c18"}
      />
    )}

    {/* Expressive Eyes & Mouth by Mood */}
    {mood === "out" ? <>
      <path d={`M${eyeLx - 2.6} ${eyeY - 2.6} L${eyeLx + 2.6} ${eyeY + 2.6} M${eyeLx + 2.6} ${eyeY - 2.6} L${eyeLx - 2.6} ${eyeY + 2.6}`}
        stroke={eyeStroke} strokeWidth="2.1" strokeLinecap="round" />
      <path d={`M${eyeRx - 2.6} ${eyeY - 2.6} L${eyeRx + 2.6} ${eyeY + 2.6} M${eyeRx + 2.6} ${eyeY - 2.6} L${eyeRx - 2.6} ${eyeY + 2.6}`}
        stroke={eyeStroke} strokeWidth="2.1" strokeLinecap="round" />
      <path d={`M28 ${mouthY + 1} Q30 ${mouthY - 1.5} 32 ${mouthY + 1} Q34 ${mouthY + 3} 36 ${mouthY + 1}`}
        fill="none" stroke="#472c30" strokeWidth="1.7" strokeLinecap="round" />
      {!compact && <g transform="translate(38 24) rotate(14)">
        <rect x="0" y="0" width="9" height="4.2" rx="1.8" fill="#f3d8b8" stroke="#b98f66" strokeWidth="0.9" />
        <circle cx="3" cy="2.1" r="0.6" fill="#b98f66" />
        <circle cx="6" cy="2.1" r="0.6" fill="#b98f66" />
      </g>}
    </> : mood === "safe" || mood === "winner" ? <>
      <path d={`M${eyeLx - 3} ${eyeY + 1} Q${eyeLx} ${eyeY - 3.6} ${eyeLx + 3} ${eyeY + 1}`}
        fill="none" stroke={eyeStroke} strokeWidth="2.2" strokeLinecap="round" />
      <path d={`M${eyeRx - 3} ${eyeY + 1} Q${eyeRx} ${eyeY - 3.6} ${eyeRx + 3} ${eyeY + 1}`}
        fill="none" stroke={eyeStroke} strokeWidth="2.2" strokeLinecap="round" />
      {mood === "winner" ? (
        <path d={`M27 ${mouthY - 0.5} Q32 ${mouthY + 5.5} 37 ${mouthY - 0.5} Z`} fill="#e85a72" stroke="#4a1e28" strokeWidth="1.2" />
      ) : (
        <path d={`M27 ${mouthY} Q29.5 ${mouthY + 3} 32 ${mouthY} Q34.5 ${mouthY + 3} 37 ${mouthY}`}
          fill="none" stroke="#3b2226" strokeWidth="1.8" strokeLinecap="round" />
      )}
    </> : mood === "holding" ? <>
      <circle cx={eyeLx} cy={eyeY} r="2.7" fill={eyeFill} />
      <circle cx={eyeRx} cy={eyeY} r="2.7" fill={eyeFill} />
      <circle cx={eyeLx - 0.8} cy={eyeY - 0.9} r="0.95" fill={isPanda ? "#222731" : "#ffffff"} />
      <circle cx={eyeRx - 0.8} cy={eyeY - 0.9} r="0.95" fill={isPanda ? "#222731" : "#ffffff"} />
      <path d={`M${eyeLx - 3.2} ${eyeY - 4.4} L${eyeLx + 2.6} ${eyeY - 3.2}`} stroke="#4a2824" strokeWidth="1.6" strokeLinecap="round" />
      <path d={`M${eyeRx + 3.2} ${eyeY - 4.4} L${eyeRx - 2.6} ${eyeY - 3.2}`} stroke="#4a2824" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="32" cy={mouthY + 1} r="2.1" fill="#472228" />
      {!compact && (
        <path className="mascot-sweat" d="M51 22 C51 22 54.4 26.8 54.4 29.1 A3.4 3.4 0 1 1 47.6 29.1 C47.6 26.8 51 22 51 22 Z"
          fill="#78d4ff" stroke="#e4f7ff" strokeWidth="0.9" />
      )}
    </> : <>
      <circle cx={eyeLx} cy={eyeY} r="2.4" fill={eyeFill} />
      <circle cx={eyeRx} cy={eyeY} r="2.4" fill={eyeFill} />
      <circle cx={eyeLx - 0.7} cy={eyeY - 0.8} r="0.85" fill={isPanda ? "#222731" : "#ffffff"} />
      <circle cx={eyeRx - 0.7} cy={eyeY - 0.8} r="0.85" fill={isPanda ? "#222731" : "#ffffff"} />
      <path d={`M28 ${mouthY} Q30 ${mouthY + 2.6} 32 ${mouthY} Q34 ${mouthY + 2.6} 36 ${mouthY}`}
        fill="none" stroke="#3b2226" strokeWidth="1.7" strokeLinecap="round" />
    </>}

    {/* Relief Emerald Sparkles */}
    {mood === "safe" && !compact && <>
      <path className="mascot-sparkle" d="M11 19 L12.5 15 L14 19 L18 20.5 L14 22 L12.5 26 L11 22 L7 20.5 Z" fill="#6bf0b8" />
      <path className="mascot-sparkle" d="M51 16 L52 13 L53 16 L56 17 L53 18 L52 21 L51 18 L48 17 Z" fill="#ffe694" />
    </>}

    {/* Winner Golden Crown */}
    {mood === "winner" && !compact && (
      <g className="mascot-crown">
        <path d="M21 15 L23 5 L28.5 10.5 L32 3 L35.5 10.5 L41 5 L43 15 Z"
          fill="#ffd978" stroke="#9e6a16" strokeWidth="1.3" strokeLinejoin="round" />
        <rect x="21" y="14.5" width="22" height="3.2" rx="1.4" fill="#f0b63e" stroke="#9e6a16" strokeWidth="1" />
        <circle cx="32" cy="11.5" r="1.5" fill="#e63b4d" />
        <circle cx="25.5" cy="12" r="1.1" fill="#5ce8ad" />
        <circle cx="38.5" cy="12" r="1.1" fill="#5ce8ad" />
      </g>
    )}
  </svg>;
}

function TableRevolver() {
  return <svg className="revolver-gun-svg" viewBox="0 0 124 68" aria-hidden="true">
    <defs>
      <linearGradient id="rev-steel" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#9aa5b6" />
        <stop offset="35%" stopColor="#4c5563" />
        <stop offset="72%" stopColor="#232832" />
        <stop offset="100%" stopColor="#5c6676" />
      </linearGradient>
      <linearGradient id="rev-gold" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#fff1be" />
        <stop offset="50%" stopColor="#dfa944" />
        <stop offset="100%" stopColor="#8c5c16" />
      </linearGradient>
      <linearGradient id="rev-grip" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#5a3326" />
        <stop offset="55%" stopColor="#2e1812" />
        <stop offset="100%" stopColor="#190c09" />
      </linearGradient>
    </defs>
    {/* Ornate Walnut Grip */}
    <path d="M18 33 C11 38 7 50 10 60 C13 63 23 63 28 59 C30 50 32 41 37 35 Z"
      fill="url(#rev-grip)" stroke="#d8a84e" strokeWidth="1.5" />
    <circle cx="21" cy="49" r="3" fill="url(#rev-gold)" />
    {/* Brushed Gold Trigger Guard & Trigger */}
    <path d="M36 35 Q45 48 56 35" fill="none" stroke="url(#rev-gold)" strokeWidth="2.4" strokeLinecap="round" />
    <path d="M44 35 Q46 40 43 42" fill="none" stroke="#ffd98a" strokeWidth="2" strokeLinecap="round" />
    {/* Spurred Gold Hammer */}
    <path d="M27 21 L21 12 L27 11 L33 19 Z" fill="url(#rev-gold)" stroke="#6c4610" strokeWidth="1" />
    {/* Steel Frame & Top Strap */}
    <path d="M25 22 L73 19 L73 34 L34 36 L25 32 Z" fill="url(#rev-steel)" stroke="#14181f" strokeWidth="1.2" />
    {/* Sculpted Fluted Gunmetal Cylinder with Gold Trim */}
    <rect x="40" y="21" width="24" height="15" rx="3.2" fill="#2c333f" stroke="url(#rev-gold)" strokeWidth="1.4" />
    <rect x="44" y="23.5" width="16" height="3" rx="1.4" fill="#13171e" />
    <rect x="44" y="29.5" width="16" height="3" rx="1.4" fill="#13171e" />
    {/* Heavy Ventilated Barrel + Gold Filigree & Sight */}
    <rect x="70" y="18" width="46" height="11.5" rx="2.4" fill="url(#rev-steel)" stroke="#14181f" strokeWidth="1.2" />
    <rect x="74" y="28.5" width="32" height="4.2" rx="1.6" fill="#242a34" stroke="#6f7a8b" strokeWidth="0.9" />
    <path d="M77 23.5 Q85 20.5 93 23.5 Q101 26.5 109 23.5" fill="none" stroke="#f4cf7c" strokeWidth="1.3" strokeLinecap="round" />
    <path d="M109 18 L113 13 L115 18 Z" fill="url(#rev-gold)" />
  </svg>;
}

function SeatDisplayName({ memberId, seats, as }: {
  memberId: string;
  seats: readonly Room["seats"][number][];
  as?: "strong";
}) {
  const seat = seats.find(item => item.memberId === memberId);
  if (seat?.bot || isMysteryBot(memberId)) {
    const name = seat?.botName ?? "Máy Bot";
    return as === "strong"
      ? <strong className="roulette-bot-name">{name}</strong>
      : <span className="roulette-bot-name">{name}</span>;
  }
  return <MemberName memberId={memberId} as={as} />;
}

function Rules() {
  return <details className="roulette-rules">
    <summary><CircleHelp size={17} aria-hidden="true" /> Luật chơi Roulette 3D Thú Cưng</summary>
    <ol>
      <li>Phòng cần từ 2 đến 6 chỗ (chơi cùng bạn bè hoặc thêm 1–5 Máy Bot; mỗi Máy góp {MYSTERY_BOT_PAYOUT_PERCENT}% mức cược vào quỹ thưởng). Trưởng phòng chọn số viên đạn ảo (1–11/12 ngăn) và mức cược mỗi người.</li>
      <li>Tất cả người chơi xác nhận sẵn sàng (Máy luôn sẵn sàng). Credits được trừ khi trưởng phòng khóa ổ đạn và bắt đầu ván.</li>
      <li>Đến lượt, bạn phải bấm Bóp cò tối thiểu 1 lần. Nếu an toàn, bạn có thể tiếp tục Bóp cò bao nhiêu lần tùy thích trong lượt hoặc bấm Chuyền súng cho bạn thú kế tiếp. Hết giờ sau khi đã bắn ít nhất 1 phát sẽ tự động chuyền súng; chưa bắn phát nào sẽ bị loại.</li>
      <li>Ổ đạn được nạp &amp; xáo lại khi đã mở hết đạn ảo và ván còn tiếp tục. Bạn thú trụ lại cuối cùng nhận toàn bộ quỹ thưởng.</li>
    </ol>
  </details>;
}

function RoomRoster({ room, memberId }: { room: Room; memberId: string }) {
  const directory = useMemberIdentity();
  return <section className="roulette-card roulette-roster" aria-labelledby="roulette-roster-heading">
    <div className="roulette-card-heading">
      <h2 id="roulette-roster-heading"><Users size={18} aria-hidden="true" /> Người chơi</h2>
      <span>{room.seats.length}/{MYSTERY_ROOM_CAPACITY}</span>
    </div>
    <ul>
      {room.seats.map((seat, seatIndex) => {
        const isBot = !!seat.bot || isMysteryBot(seat.memberId);
        const member = isBot ? undefined : directory?.members.get(seat.memberId);
        const animal = animalForSeat(seatIndex);
        const active = room.status === "playing" && room.turnMemberId === seat.memberId;
        const mood: MascotMood = room.status === "finished" && room.winnerId === seat.memberId ? "winner"
          : seat.status !== "live" ? "out"
          : active ? "holding" : "idle";
        const label = room.status === "waiting" ? seat.ready ? "Sẵn sàng" : "Đang chờ"
          : room.winnerId === seat.memberId ? "Thắng"
          : seat.status === "trap" ? "Trúng đạn"
          : seat.status === "forfeit" ? "Đã bỏ lượt" : active ? "Đang cầm súng" : "Còn trong ván";
        return <li key={seat.memberId} data-active={active || undefined} data-out={seat.status !== "live" || undefined}
          data-winner={room.winnerId === seat.memberId || undefined} data-bot={isBot || undefined}>
          <div className="roulette-roster-avatar">
            {isBot ? (
              <span className="roulette-bot-avatar" style={{ "--mascot-accent": animal.accent } as CSSProperties} aria-hidden="true">
                <AnimalMascot seatIndex={seatIndex} mood={mood} compact />
              </span>
            ) : <>
              <Avatar memberId={seat.memberId} size="small" name={member?.name ?? "Thành viên"} photoId={member?.avatarId} />
              <span className="roulette-roster-mascot" title={animal.name} style={{ "--mascot-accent": animal.accent } as CSSProperties}>
                <AnimalMascot seatIndex={seatIndex} mood={mood} compact />
              </span>
            </>}
          </div>
          <div className="roulette-player-body">
            <div className="roulette-player-title">
              <SeatDisplayName memberId={seat.memberId} seats={room.seats} as="strong" />
              {isBot && (
                <span className="roulette-bot-badge">
                  <Bot size={11} aria-hidden="true" /> Máy · {MYSTERY_BOT_PAYOUT_PERCENT}%
                </span>
              )}
            </div>
            <div className="roulette-player-sub">
              <small>
                {animal.name}
                {isBot ? " · Tự động" : seat.memberId === room.hostId ? " · Chủ phòng" : seat.memberId === memberId ? " · Bạn" : ""}
              </small>
              <span className="roulette-player-status" data-ready={seat.ready || undefined}>{label}</span>
            </div>
          </div>
        </li>;
      })}
      {room.status === "waiting" && Array.from({ length: MYSTERY_ROOM_CAPACITY - room.seats.length }, (_, index) =>
        <li className="roulette-vacant" key={index}><Users size={16} aria-hidden="true" /><span>Chỗ trống</span></li>)}
    </ul>
  </section>;
}

function StakeSummary({ stake, traps, potCents, botCount, locked, cancelled = false }: {
  stake: number; traps: number; potCents: number; botCount: number; locked: boolean; cancelled?: boolean;
}) {
  return <dl className="roulette-stats">
    <div>
      <dt>Mức cược mỗi người</dt>
      <dd>{creditLabel(stake)}</dd>
    </div>
    <div>
      <dt>Đạn ảo · {riskPercentLabel(traps)}</dt>
      <dd>{traps}/{MYSTERY_TILE_COUNT} ngăn</dd>
    </div>
    <div className="roulette-stat-pot" data-locked={locked || undefined} data-cancelled={cancelled || undefined}>
      <dt>
        <span>{locked ? "Tổng quỹ thưởng" : cancelled ? "Tổng quỹ cược" : "Tổng quỹ dự kiến"}</span>
        {locked && <span className="roulette-locked-badge"><Lock size={11} aria-hidden="true" /> Đã khóa cược</span>}
      </dt>
      <dd>
        {cancelled ? "0 credits" : centsLabel(potCents)}
        {!cancelled && botCount > 0 && (
          <small className="roulette-stat-bot-sub">Gồm {botCount} máy ×{MYSTERY_BOT_PAYOUT_PERCENT}%</small>
        )}
      </dd>
    </div>
  </dl>;
}

function SettlementReceipt({ room, settlement, memberId, cupidPartnerId }: {
  room: Room;
  settlement: Settlement;
  memberId: string;
  cupidPartnerId?: string;
}) {
  const isCancelled = room.status === "cancelled";
  const isWinner = room.status === "finished" && room.winnerId === memberId;
  const delta = settlement.walletChangeCents;
  const deltaTone = delta > 0 ? "win" : delta < 0 ? "loss" : "neutral";
  const statusTone = isCancelled ? "neutral" : settlement.refunded ? "refund" : isWinner ? "win" : "loss";
  const statusLabel = isCancelled ? "Đã hủy · Chưa thu cược"
    : settlement.refunded ? "Hoàn cược"
    : isWinner ? "Thắng toàn bộ quỹ"
    : "Kết thúc ván";

  return <section className="roulette-receipt" data-tone={deltaTone} aria-labelledby="roulette-receipt-title">
    <div className="roulette-receipt-head">
      <h3 id="roulette-receipt-title">
        <Receipt size={16} aria-hidden="true" />
        Quyết toán Credits
      </h3>
      <span className="roulette-receipt-badge" data-status={statusTone}>
        {isWinner && <ShieldCheck size={13} aria-hidden="true" />}
        {statusLabel}
      </span>
    </div>
    <dl className="roulette-receipt-rows">
      <div>
        <dt>Đã cược</dt>
        <dd>{formatCredits(settlement.stakeCents)} credits</dd>
      </div>
      <div>
        <dt>Tổng quỹ</dt>
        <dd>{formatCredits(settlement.potCents)} credits</dd>
      </div>
      <div>
        <dt>Nhận thưởng</dt>
        <dd data-gold={settlement.payoutCents > 0 || undefined}>
          {formatCredits(settlement.payoutCents)} credits
        </dd>
      </div>
      {(settlement.loanRepaymentCents ?? 0) > 0 && (
        <div className="roulette-receipt-loan">
          <dt>Tự trả nợ</dt>
          <dd>−{formatCredits(settlement.loanRepaymentCents!)} credits</dd>
        </div>
      )}
      <div className="roulette-receipt-total" data-delta={deltaTone}>
        <dt>Biến động ví</dt>
        <dd>{signedCredits(delta)} credits</dd>
      </div>
    </dl>
    {cupidPartnerId && !isCancelled && (
      <p className="roulette-receipt-cupid">
        <Heart size={13} aria-hidden="true" />
        <span>Đã tính theo ví Cupid chung với <MemberName memberId={cupidPartnerId} />.</span>
      </p>
    )}
  </section>;
}

function RevolverCylinder({ angle, revealed, spinning, result, strikeKey, traps = 0, idle = false }: {
  angle: number;
  revealed?: Room["revealed"];
  spinning?: boolean;
  result?: Room["lastReveal"];
  strikeKey?: string;
  traps?: number;
  idle?: boolean;
}) {
  const outcomes = new Map(revealed?.map(item => [item.tile, item.trap]));
  const previewLoaded = idle ? previewLoadedSlots(traps) : undefined;
  const strikeMode = result ? (result.trap ? "risk" : "safe") : undefined;

  return <div
    className="revolver-scene"
    data-spinning={spinning || undefined}
    data-idle={idle || undefined}
    data-result={strikeMode}
    aria-hidden="true"
  >
    <div className="revolver-spotlight" />
    <div className="revolver-felt-dial" />
    <div className="revolver-perspective">
      <div className="revolver-tilt">
        <div className="revolver-chassis">
          {cylinderLayers.map((depth, index) => (
            <div
              key={depth}
              className="revolver-steel-layer"
              data-trim={index === 4 || undefined}
              style={{ transform: `translateZ(${depth}px)` }}
            />
          ))}
          <div className="revolver-drum" style={{ "--drum-angle": `${angle}deg` } as CSSProperties}>
            <div className="revolver-face" />
            {chambers.map(slot => (
              <span
                key={`flute-${slot}`}
                className="revolver-flute"
                style={{ "--flute-angle": `${(slot + 0.5) * sectorAngle}deg` } as CSSProperties}
              />
            ))}
            {chambers.map(slot => {
              const opened = outcomes.has(slot);
              const isLive = opened && outcomes.get(slot) === true;
              const isSafe = opened && outcomes.get(slot) === false;
              const isLoadedPreview = !opened && !!previewLoaded?.has(slot);
              const chamberState = isLive ? "live" : isSafe ? "safe" : isLoadedPreview ? "loaded" : "closed";
              return (
                <div
                  key={slot}
                  className="revolver-chamber"
                  style={{ "--chamber-angle": `${slot * sectorAngle}deg` } as CSSProperties}
                  data-chamber={chamberState}
                  data-selected={result?.tile === slot || undefined}
                >
                  <span className="revolver-bore">
                    {chamberState === "loaded" ? (
                      <span className="revolver-shell" data-preview="true">
                        <span className="revolver-primer" />
                      </span>
                    ) : chamberState === "live" ? (
                      <span className="revolver-shell" data-ignited="true">
                        <span className="revolver-primer" />
                      </span>
                    ) : chamberState === "safe" ? (
                      <span className="revolver-empty-bore">
                        <Check size={11} strokeWidth={2.8} />
                      </span>
                    ) : (
                      <span className="revolver-chamber-num">{chamberLabel(slot)}</span>
                    )}
                  </span>
                </div>
              );
            })}
            <div className="revolver-ejector">
              <span className="revolver-ejector-star" />
              <span className="revolver-ejector-pin" />
            </div>
          </div>
          <div className="revolver-topstrap">
            <span className="revolver-sight-dot" />
            <span className="revolver-sight-notch" />
            <span className="revolver-sight-dot" />
          </div>
          <div
            key={strikeKey || "rest"}
            className="revolver-hammer"
            data-cocked={spinning || undefined}
            data-strike={strikeMode}
          >
            <span className="revolver-hammer-spur" />
            <span className="revolver-hammer-pin" />
          </div>
          {strikeMode && (
            <div
              key={`flash-${strikeKey}`}
              className="revolver-flash"
              data-mode={strikeMode}
            />
          )}
        </div>
      </div>
    </div>
  </div>;
}

function RevolverTable({ room, memberId, holderId, safeMemberId, strikeKey, strikeMode, passingToId }: {
  room: Room;
  memberId: string;
  holderId?: string;
  safeMemberId?: string;
  strikeKey?: string;
  strikeMode?: "safe" | "risk";
  passingToId?: string;
}) {
  const directory = useMemberIdentity();
  const count = Math.max(room.seats.length, 1);
  const viewerIndex = room.seats.findIndex(seat => seat.memberId === memberId);
  const anchor = viewerIndex >= 0 ? viewerIndex : 0;

  const seated = room.seats.map((seat, seatIndex) => {
    const rel = (seatIndex - anchor + count) % count;
    const deg = 90 + (rel * 360) / count;
    const rad = (deg * Math.PI) / 180;
    const left = 50 + Math.cos(rad) * 34.5;
    const top = 50 + Math.sin(rad) * 34.5;
    return { seat, seatIndex, deg, rad, left, top };
  });

  const activeSeat = holderId ? seated.find(item => item.seat.memberId === holderId) : undefined;
  const gunX = activeSeat ? Math.cos(activeSeat.rad) * 14 : 0;
  const gunY = activeSeat ? Math.sin(activeSeat.rad) * 14 : 0;
  const gunRot = activeSeat ? activeSeat.deg + 180 : -22;

  return <div className="revolver-table-wrap" aria-label="Bàn tiệc thú cưng Roulette 3D">
    <div className="revolver-table-felt">
      <div className="revolver-table-rim" aria-hidden="true" />
      <div className="revolver-table-emblem" aria-hidden="true">
        <span>HỘI THÚ CƯNG</span>
      </div>

      <div className="revolver-gun-track" aria-hidden="true">
        <div
          className="revolver-gun-slide"
          data-passing={!!passingToId || undefined}
          style={{ "--gun-x": `${gunX}%`, "--gun-y": `${gunY}%` } as CSSProperties}
        >
          <div className="revolver-gun-rotator" style={{ "--gun-rot": `${gunRot}deg` } as CSSProperties}>
            <div key={strikeKey || "idle"} className="revolver-gun-body" data-strike={strikeMode}>
              <TableRevolver />
              {strikeMode && <span className="revolver-gun-muzzle" data-mode={strikeMode} />}
            </div>
          </div>
        </div>
      </div>

      {seated.map(({ seat, seatIndex, left, top }) => {
        const isBot = !!seat.bot || isMysteryBot(seat.memberId);
        const animal = animalForSeat(seatIndex);
        const isWinner = room.status === "finished" && room.winnerId === seat.memberId;
        const isOut = seat.status !== "live";
        const isHolding = !isOut && !isWinner && holderId === seat.memberId;
        const isSafe = !isOut && !isWinner && safeMemberId === seat.memberId;
        const mood: MascotMood = isWinner ? "winner"
          : isOut ? "out"
          : isSafe ? "safe"
          : isHolding ? "holding" : "idle";
        const memberName = isBot ? (seat.botName ?? animal.name) : (directory?.members.get(seat.memberId)?.name ?? animal.name);
        const displayLabel = seat.memberId === memberId ? "Bạn" : memberName;
        return (
          <div
            key={seat.memberId}
            className="revolver-seat"
            data-mood={mood}
            data-self={seat.memberId === memberId || undefined}
            data-bot={isBot || undefined}
            style={{
              left: `${left}%`,
              top: `${top}%`,
              "--mascot-accent": animal.accent,
            } as CSSProperties}
          >
            <div className="revolver-seat-avatar">
              <span className="revolver-seat-ring" aria-hidden="true" />
              <AnimalMascot seatIndex={seatIndex} mood={mood} />
              {isBot && <span className="revolver-seat-bot-tag" aria-hidden="true">80%</span>}
            </div>
            <span className="revolver-seat-name" title={`${memberName}${isBot ? ` · Máy (${MYSTERY_BOT_PAYOUT_PERCENT}%)` : ` (${animal.name})`}`}>
              {displayLabel}
            </span>
          </div>
        );
      })}
    </div>
    {passingToId && (
      <div className="revolver-handoff-pill" role="status">
        <Crosshair size={13} aria-hidden="true" />
        <span>Đang chuyền súng cho <SeatDisplayName memberId={passingToId} seats={room.seats} as="strong" />…</span>
      </div>
    )}
  </div>;
}

function RoundBoard({ room, memberId, serverOffset, blocked, settlement, cupidPartnerId, onDraw, onPass }: {
  room: Room;
  memberId: string;
  serverOffset: number;
  blocked: boolean;
  settlement?: Settlement;
  cupidPartnerId?: string;
  onDraw: () => void;
  onPass: () => void;
}) {
  const { play } = useGameSound();
  const initial = room.lastReveal;
  const resultKey = initial ? [initial.board, initial.tile, initial.memberId].join("/") : "";
  const [angle, setAngle] = useState(() => initial ? -initial.tile * sectorAngle : 0);
  const [settledBoard, setSettledBoard] = useState(() => ({ key: resultKey, board: room.board, revealed: room.revealed }));
  const [tableState, setTableState] = useState<{
    key: string;
    phase: "idle" | "strike" | "passing";
    actorId?: string;
    strikeMode?: "safe" | "risk";
    passingToId?: string;
  }>({ key: resultKey, phase: "idle" });
  const [turnHandoffTo, setTurnHandoffTo] = useState<string>();
  const [now, setNow] = useState(() => Date.now());
  const latestRoom = useRef(room);
  const lastAngle = useRef(angle);
  const seen = useRef(resultKey);
  const announced = useRef(resultKey);
  const prevTurnRef = useRef(room.turnMemberId);
  const spinning = settledBoard.key !== resultKey;
  const tile = initial?.tile;

  useEffect(() => {
    latestRoom.current = room;
  }, [room]);

  useEffect(() => {
    if (!room.turnDeadline || room.status !== "playing") return;
    const immediate = window.setTimeout(() => setNow(Date.now()), 0);
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => {
      window.clearTimeout(immediate);
      window.clearInterval(timer);
    };
  }, [room.turnDeadline, room.status]);

  useEffect(() => {
    const previous = prevTurnRef.current;
    prevTurnRef.current = room.turnMemberId;
    if (room.status !== "playing" || !room.turnMemberId || !previous || previous === room.turnMemberId) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const target = room.turnMemberId;
    const show = window.setTimeout(() => setTurnHandoffTo(target), 0);
    const hide = window.setTimeout(() => setTurnHandoffTo(undefined), reduce ? 0 : 900);
    return () => {
      window.clearTimeout(show);
      window.clearTimeout(hide);
    };
  }, [room.turnMemberId, room.status]);

  useEffect(() => {
    if (tile === undefined || resultKey === seen.current) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const tickTimers: number[] = [];
    let passTimer: number | undefined;
    let settlePassTimer: number | undefined;
    const previous = lastAngle.current;
    const remainder = ((-tile * sectorAngle - previous) % fullCircle + fullCircle) % fullCircle;
    const next = reduce ? -tile * sectorAngle : previous + fullCircle * 2 + remainder;
    seen.current = resultKey;
    lastAngle.current = next;
    const spinStart = window.setTimeout(() => setAngle(next), 0);
    if (!reduce) {
      const tickOffsets = [60, 145, 240, 355, 490, 650, 840, 1060, 1320];
      for (const offset of tickOffsets) {
        tickTimers.push(window.setTimeout(() => play("tick"), offset));
      }
    }
    const timer = window.setTimeout(() => {
      const current = latestRoom.current;
      setSettledBoard({ key: resultKey, board: current.board, revealed: current.revealed });
      const actorId = current.lastReveal?.memberId;
      const strikeMode: "safe" | "risk" = current.lastReveal?.trap ? "risk" : "safe";
      setTableState({ key: resultKey, phase: "strike", actorId, strikeMode });
      passTimer = window.setTimeout(() => {
        const after = latestRoom.current;
        const nextTurn = after.status === "playing" ? after.turnMemberId : undefined;
        if (nextTurn && nextTurn !== actorId) {
          setTableState({ key: resultKey, phase: "passing", actorId, passingToId: nextTurn });
          settlePassTimer = window.setTimeout(() => {
            setTableState({ key: resultKey, phase: "idle" });
          }, reduce ? 0 : 880);
        } else {
          setTableState({ key: resultKey, phase: "idle" });
        }
      }, reduce ? 0 : 680);
    }, reduce ? 0 : turnMotionMs);
    return () => {
      window.clearTimeout(spinStart);
      window.clearTimeout(timer);
      if (passTimer !== undefined) window.clearTimeout(passTimer);
      if (settlePassTimer !== undefined) window.clearTimeout(settlePassTimer);
      for (const id of tickTimers) window.clearTimeout(id);
    };
  }, [resultKey, tile, play]);

  useEffect(() => {
    if (spinning || !resultKey || announced.current === resultKey) return;
    announced.current = resultKey;
    if (initial) play(initial.trap ? "trap" : "click");
  }, [spinning, resultKey, initial, play]);

  const seconds = Math.max(0, Math.min(MYSTERY_TURN_MS / 1_000, Math.ceil(((room.turnDeadline ?? now) - now - serverOffset) / 1_000)));
  const ownTurn = room.turnMemberId === memberId;
  const botTurn = room.status === "playing" && !!room.turnMemberId && isMysteryBot(room.turnMemberId);
  const turnShots = room.turnShots ?? 0;
  const canPass = ownTurn && turnShots >= 1 && !spinning && !blocked && seconds > 0;
  const result = spinning ? undefined : initial;
  const active = room.status === "playing" || spinning;
  const settled = !spinning && (room.status === "finished" || room.status === "cancelled");
  const displayBoard = spinning ? settledBoard.board : room.board;
  const displayRevealed = spinning ? settledBoard.revealed : room.revealed;
  const trapsLeft = room.traps - room.revealed.filter(item => item.trap).length;
  const livePotCents = mysteryRoomPotCents(room.stake, room.seats);

  const isStrikeBeat = !spinning && tableState.key === resultKey && tableState.phase === "strike";
  const isPassingBeat = !spinning && tableState.key === resultKey && tableState.phase === "passing";
  const holderId = spinning ? (initial?.memberId ?? room.turnMemberId)
    : isStrikeBeat ? (tableState.actorId ?? room.turnMemberId)
    : isPassingBeat ? (tableState.passingToId ?? room.turnMemberId)
    : room.status === "playing" ? room.turnMemberId : undefined;
  const safeMemberId = (isStrikeBeat && tableState.strikeMode === "safe") || (isPassingBeat && initial && !initial.trap)
    ? tableState.actorId : undefined;
  const tableStrikeKey = isStrikeBeat ? resultKey : undefined;
  const tableStrikeMode = isStrikeBeat ? tableState.strikeMode : undefined;
  const passingToId = isPassingBeat ? tableState.passingToId
    : (!spinning && !isStrikeBeat && turnHandoffTo && turnHandoffTo === room.turnMemberId ? turnHandoffTo : undefined);

  function pullTrigger() {
    play("cock");
    onDraw();
  }

  function passRevolver() {
    play("place");
    onPass();
  }

  return <section className="roulette-stage game-active-stage"
    data-impact={result ? (result.trap ? "risk" : "safe") : undefined}
    aria-label="Ổ đạn revolver 3D">
    <div className="roulette-stage-top">
      <span className="roulette-stage-feature">
        <span /> {active ? `Ổ đạn #${displayBoard}` : room.status === "cancelled" ? "Phòng đã đóng" : "Kết quả"}
      </span>
      <div className="roulette-stage-meta">
        {room.status !== "cancelled" && (
          <span className="roulette-stage-pot" data-locked={active || room.status === "finished" || undefined}>
            <Coins size={14} aria-hidden="true" />
            <span>Quỹ {centsLabel(livePotCents)}</span>
            {(active || room.status === "finished") && <Lock size={11} aria-hidden="true" />}
          </span>
        )}
        {active && <span className="roulette-stage-clock" data-urgent={(!botTurn && seconds <= 10) || undefined}>
          {botTurn ? <><Bot size={15} aria-hidden="true" /> Máy đang bóp cò…</>
            : <><Timer size={16} aria-hidden="true" /> {String(seconds).padStart(2, "0")} giây</>}
        </span>}
      </div>
    </div>
    {active && !botTurn && <progress className="roulette-timer" max={MYSTERY_TURN_MS / 1_000} value={seconds} aria-label="Thời gian còn lại của lượt" />}
    <div className="revolver-arena-split">
      <RevolverTable
        room={room}
        memberId={memberId}
        holderId={holderId}
        safeMemberId={safeMemberId}
        strikeKey={tableStrikeKey}
        strikeMode={tableStrikeMode}
        passingToId={passingToId}
      />
      <RevolverCylinder
        angle={angle}
        revealed={displayRevealed}
        spinning={spinning}
        result={result?.board === room.board ? result : undefined}
        strikeKey={result ? resultKey : undefined}
      />
    </div>
    <div className="roulette-stage-controls">
      <div className="roulette-turn" role="status">
        {spinning ? <strong>Đang xoay ổ đạn… Cạch!</strong> : room.status === "finished" || room.status === "cancelled" ? <>
          <strong>{room.winnerId ? <><Trophy size={22} aria-hidden="true" /><span><SeatDisplayName memberId={room.winnerId} seats={room.seats} /> thắng ván</span></>
            : room.status === "cancelled" ? "Phòng đã đóng" : "Ván kết thúc"}</strong>
          <small>{room.winnerId ? `Tổng thưởng ${centsLabel(livePotCents)}`
            : room.status === "cancelled" ? "Chưa thu credits" : "Đã hoàn lại tiền cược"}</small>
        </> : <>
          <strong>
            {ownTurn
              ? (turnShots >= 1 ? `Đã bắn ${turnShots} phát an toàn — Bóp cò tiếp hoặc Chuyền súng!` : "Đến lượt bạn — Kéo cò!")
              : botTurn
                ? <span><SeatDisplayName memberId={room.turnMemberId ?? ""} seats={room.seats} /> đang kéo cò…</span>
                : <span>Đến lượt <SeatDisplayName memberId={room.turnMemberId ?? ""} seats={room.seats} />{turnShots >= 1 ? ` (đã bắn ${turnShots} phát)` : ""}</span>}
          </strong>
          <small>
            {ownTurn && turnShots === 0
              ? `Bắn ít nhất 1 phát để chuyền súng · Còn ${MYSTERY_TILE_COUNT - room.revealed.length} ngăn · ${trapsLeft} đạn ảo`
              : `Còn ${MYSTERY_TILE_COUNT - room.revealed.length} ngăn chưa mở · ${trapsLeft} đạn ảo còn lại`}
          </small>
        </>}
      </div>
      {active && (
        <div className="roulette-stage-actions">
          <Button
            className="roulette-primary roulette-trigger-btn"
            disabled={spinning || blocked || !ownTurn || seconds === 0}
            onClick={pullTrigger}
          >
            <Crosshair size={19} aria-hidden="true" />
            {ownTurn && turnShots >= 1 ? `Bóp cò tiếp! (${turnShots} phát)` : "Bóp cò"}
          </Button>
          {ownTurn && (
            <Button
              variant="secondary"
              className={turnShots >= 1 ? "roulette-pass-btn" : "roulette-pass-btn-locked"}
              disabled={!canPass}
              title={turnShots < 1 ? "Bạn phải bóp cò tối thiểu 1 lần trước khi chuyền súng" : "Chuyền súng cho người chơi tiếp theo"}
              onClick={passRevolver}
            >
              Chuyền súng <ArrowRight size={16} aria-hidden="true" />
            </Button>
          )}
        </div>
      )}
    </div>
    {result && <p className="roulette-last" data-result={result.trap ? "risk" : "safe"}>
      {result.trap ? <Zap size={17} aria-hidden="true" /> : <Sparkles size={17} aria-hidden="true" />}
      <span className="roulette-last-tag">{result.trap ? "BÙM!" : "RỖNG"}</span>
      <span>
        <SeatDisplayName memberId={result.memberId} seats={room.seats} /> · Ổ #{result.board} · Ngăn {chamberLabel(result.tile)} · {result.trap ? "BÙM! Trúng đạn ảo" : "Tiếng cạch rỗng · An toàn"}
      </span>
    </p>}
    {settled && settlement && (
      <SettlementReceipt room={room} settlement={settlement} memberId={memberId} cupidPartnerId={cupidPartnerId} />
    )}
  </section>;
}

export default function MysteryBox({ memberId, focusRoomId }: { memberId: string; focusRoomId?: string }) {
  const { play, unlock } = useGameSound();
  const [view, setView] = useState<Snapshot>();
  const [serverOffset, setServerOffset] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [retry, setRetry] = useState<MysteryCommand>();
  const [busy, setBusy] = useState(false);
  const [create, setCreate] = useState(false);
  const [createTraps, setCreateTraps] = useState(2);
  const [createStake, setCreateStake] = useState("100");
  const [createBots, setCreateBots] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [inviteStatus, setInviteStatus] = useState("");
  const [requested, setRequested] = useState<{ id: string; version: number; stake: number; traps: number; hostId: string; count: number; bots?: number }>();
  const sending = useRef(false);
  const viewRef = useRef<Snapshot>(undefined);
  const focus = useGameRoomFocus(focusRoomId);
  const room = view?.room;
  const blocked = busy || !!retry;
  const botTurn = room?.status === "playing" && !!room.turnMemberId && isMysteryBot(room.turnMemberId);

  const accept = useCallback((snapshot: Snapshot) => {
    setView(current => {
      const next = !current || snapshot.revision >= current.revision ? snapshot : current;
      viewRef.current = next;
      return next;
    });
    setServerOffset(snapshot.serverNow - Date.now());
    setLoadError("");
  }, []);

  const refresh = useCallback(async (signal?: AbortSignal): Promise<Snapshot | undefined> => {
    try {
      const response = await fetch(endpoint, { cache: "no-store", signal });
      const data = await response.json() as Snapshot & { error?: string };
      if (!response.ok) throw new Error(data.error || "Chưa tải được phòng");
      if (!signal?.aborted) accept(data);
      return data;
    } catch (error) {
      if (!signal?.aborted) setLoadError(error instanceof Error ? error.message : "Chưa tải được phòng");
      return undefined;
    }
  }, [accept]);

  useEffect(() => {
    const controller = new AbortController();
    let inFlight = false;
    async function poll() {
      if (document.hidden || sending.current || inFlight) return;
      inFlight = true;
      try { await refresh(controller.signal); } finally { inFlight = false; }
    }
    void poll();
    const pollMs = botTurn ? 700 : room?.status === "playing" ? 1_150 : 2_500;
    const timer = window.setInterval(poll, pollMs);
    window.addEventListener("focus", poll);
    document.addEventListener("visibilitychange", poll);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", poll);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [refresh, room?.status, botTurn]);

  async function submit(command: MysteryCommand, retriedVersion = false) {
    if (sending.current && !retriedVersion) return;
    unlock();
    sending.current = true;
    setBusy(true);
    setActionError("");
    let reload = false;
    try {
      const response = await fetch(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(command),
      });
      const data = await response.json() as Snapshot & { error?: string };
      if (!response.ok) {
        if (response.status >= 500) throw new Error();
        // Smoothly recover when another seat joined/readied right before our poll updated the room version.
        if (response.status === 409 && !retriedVersion && (command.kind === "ready" || command.kind === "join")) {
          const latest = await refresh();
          if (command.kind === "ready" && latest?.room && latest.room.id === command.roomId && latest.room.status === "waiting") {
            const mySeat = latest.room.seats.find(item => item.memberId === memberId);
            if (mySeat && mySeat.ready !== command.ready && latest.room.version !== command.version) {
              await submit({ ...command, requestId: crypto.randomUUID(), version: latest.room.version }, true);
              return;
            }
          }
          if (command.kind === "join" && requested && latest) {
            const target = latest.open.find(item => item.id === command.roomId);
            if (target && target.stake === requested.stake && target.traps === requested.traps && target.version !== command.version) {
              await submit({ ...command, requestId: crypto.randomUUID(), version: target.version }, true);
              return;
            }
          }
        }
        setRetry(undefined);
        setActionError(data.error || "Chưa thực hiện được thao tác");
        reload = true;
        return;
      }
      accept(data);
      setRetry(undefined);
      setCreate(false);
      setRequested(undefined);
      setLeaving(false);
    } catch {
      setRetry(command);
      setActionError("Chưa xác nhận được trạng thái. Có thể thử lại thao tác vừa gửi.");
    } finally {
      if (!retriedVersion) {
        sending.current = false;
        setBusy(false);
        if (reload) void refresh();
      }
    }
  }

  const roomCommand = (kind: "start" | "draw" | "pass" | "leave" | "addBot" | "removeBot") => {
    if (room) void submit({ kind, requestId: crypto.randomUUID(), roomId: room.id, version: room.version });
  };
  const balance = view?.balanceCents;
  const maxStake = Math.floor((balance ?? 0) / 100);
  const parsedCreateStake = parseStakeInput(createStake, maxStake);
  const previewStake = parsedCreateStake ?? 0;
  const trapRiskPercent = riskPercentLabel(createTraps);
  const trapRiskTier = createTraps >= 5 ? "extreme" : createTraps >= 3 ? "high" : "balanced";
  const seat = room?.seats.find(item => item.memberId === memberId);
  const ownWaiting = room?.status === "waiting";
  const activeRoom = room?.status === "playing";
  const host = room?.hostId === memberId;
  const dialogOpen = create || requested || leaving;
  const readyCount = room?.seats.filter(item => item.ready).length ?? 0;
  const botCount = room?.seats.filter(item => item.bot).length ?? 0;
  const roomPotCents = room ? mysteryRoomPotCents(room.stake, room.seats) : 0;
  const canAffordRequested = requested ? balance === undefined || requested.stake <= maxStake : true;
  const requestedJoinedPotCents = requested ? mysteryRoomPotCents(requested.stake, [
    ...Array.from({ length: Math.max(0, requested.count - (requested.bots ?? 0)) + 1 }, () => ({})),
    ...Array.from({ length: requested.bots ?? 0 }, () => ({ bot: true })),
  ]) : 0;
  const operationMessage = (loadError || actionError) && <div className="roulette-message" role={actionError ? "alert" : "status"}>
    {actionError || loadError}
    {retry ? <Button variant="secondary" disabled={busy} onClick={() => void submit(retry)}>Thử lại thao tác</Button>
      : loadError && <Button variant="secondary" onClick={() => void refresh()}>Tải lại</Button>}
  </div>;

  function openCreateDialog() {
    setCreateTraps(2);
    setCreateStake(String(Math.max(1, Math.min(maxStake, 100))));
    setCreateBots(0);
    setActionError("");
    setCreate(true);
  }

  function pickQuickStake(amount: number) {
    unlock();
    play("chip");
    setCreateStake(String(amount));
  }

  function createRoom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (parsedCreateStake === undefined) {
      setActionError(maxStake < 1 ? "Bạn cần ít nhất 1 credit để tạo phòng" : `Nhập mức cược từ 1 đến ${creditNumber.format(maxStake)} credits`);
      return;
    }
    void submit({
      kind: "create",
      requestId: crypto.randomUUID(),
      stake: parsedCreateStake,
      traps: createTraps,
      ...(createBots > 0 ? { bots: createBots } : {}),
    });
  }

  const createPotPreviewLine = (() => {
    if (previewStake <= 0) return "Nhập mức cược hợp lệ để xem quỹ thưởng dự kiến";
    if (createBots === 0) {
      const twoPot = mysteryRoomPotCents(previewStake, [{}, {}]);
      const sixPot = mysteryRoomPotCents(previewStake, Array.from({ length: MYSTERY_ROOM_CAPACITY }, () => ({})));
      return `2 người: ${centsLabel(twoPot)} · 6 người: ${centsLabel(sixPot)}`;
    }
    const botSeats = Array.from({ length: createBots }, () => ({ bot: true as const }));
    const soloWithBots = mysteryRoomPotCents(previewStake, [{}, ...botSeats]);
    const maxHumans = MYSTERY_ROOM_CAPACITY - createBots;
    if (maxHumans <= 1) {
      return `1 người + ${createBots} máy (×${MYSTERY_BOT_PAYOUT_PERCENT}%): ${centsLabel(soloWithBots)}`;
    }
    const fullTable = mysteryRoomPotCents(previewStake, [...Array.from({ length: maxHumans }, () => ({})), ...botSeats]);
    return `1 người + ${createBots} máy (×${MYSTERY_BOT_PAYOUT_PERCENT}%): ${formatCredits(soloWithBots)} cr · Đầy bàn (${maxHumans}N+${createBots}M): ${formatCredits(fullTable)} cr`;
  })();

  async function copyInvite() {
    if (!room) return;
    const url = new URL(window.location.href);
    url.searchParams.set("game", "mystery-box");
    url.searchParams.set("room", room.id);
    try {
      await navigator.clipboard.writeText(url.toString());
      setInviteStatus("Đã sao chép link mời");
    } catch {
      setInviteStatus("Trình duyệt chưa cho phép sao chép");
    }
  }

  return <div className="roulette-page" onPointerDownCapture={unlock}>
    <header className="roulette-heading">
      <div>
        <span className="roulette-eyebrow">HỘI THÚ CƯNG 3D · 12 NGĂN</span>
        <h1><Crosshair size={27} aria-hidden="true" /> Roulette 3D Thú Cưng</h1>
      </div>
      {balance !== undefined && <div className="games-wallet" data-roulette-balance={balance}>
        <Coins size={19} aria-hidden="true" />
        <div><span>Số dư credits</span><strong>{formatCredits(balance)}</strong></div>
      </div>}
    </header>
    {view?.cupidPartnerId && (
      <p className="roulette-cupid-note" role="note">
        <Heart size={15} aria-hidden="true" />
        <span>
          Ví Cupid chung với <MemberName memberId={view.cupidPartnerId} as="strong" /> · Số dư hiển thị cho mỗi người (cả hai cùng vào một phòng sẽ cần đủ 2× mức cược).
        </span>
      </p>
    )}
    {!dialogOpen && operationMessage}
    {!room && <>
      <section className="roulette-hero" aria-labelledby="roulette-intro">
        <div>
          <span className="roulette-hero-badge">HỘI THÚ CƯNG · 12 NGĂN 3D</span>
          <h2 id="roulette-intro">Bàn tiệc thú cưng 12 ngăn</h2>
          <p>2–6 chỗ cùng bạn bè hoặc Thú Máy · Kéo cò từng lượt — bạn thú trụ lại cuối cùng gom trọn quỹ thưởng!</p>
          <Button className="roulette-primary" disabled={!view || blocked || maxStake < 1} onClick={openCreateDialog}>
            Tạo phòng mới
          </Button>
          {view && maxStake < 1 && <small>Cần ít nhất 1 credit để tạo phòng</small>}
        </div>
      </section>
      <section className="roulette-card" aria-labelledby="roulette-list-title">
        <div className="roulette-card-heading">
          <h2 id="roulette-list-title"><Users size={18} aria-hidden="true" /> Phòng chờ đang mở</h2>
          {!!view?.open.length && <span>{view.open.length} bàn đang mở</span>}
        </div>
        {view?.open.length ? <ul className="roulette-room-list">
          {view.open.map(item => {
            const affordable = balance === undefined || item.stake <= maxStake;
            const itemBots = item.bots ?? 0;
            const itemHumans = Math.max(0, item.count - itemBots);
            const itemPotCents = mysteryRoomPotCents(item.stake, [
              ...Array.from({ length: itemHumans }, () => ({})),
              ...Array.from({ length: itemBots }, () => ({ bot: true })),
            ]);
            return <li key={item.id} data-unaffordable={!affordable || undefined} {...focus(item.id)}>
              <div className="roulette-room-meta">
                <div className="roulette-room-title">
                  <MemberName memberId={item.hostId} as="strong" />
                  <span className="roulette-stake-badge" aria-label={`Mức cược ${creditLabel(item.stake)} mỗi người`}>
                    <Coins size={13} aria-hidden="true" /> {creditLabel(item.stake)}
                  </span>
                  {itemBots > 0 && (
                    <span className="roulette-bot-badge">
                      <Bot size={11} aria-hidden="true" /> {itemBots} máy · {MYSTERY_BOT_PAYOUT_PERCENT}%
                    </span>
                  )}
                </div>
                <small>
                  {item.count}/{MYSTERY_ROOM_CAPACITY} chỗ · {item.traps}/{MYSTERY_TILE_COUNT} đạn ảo ({riskPercentLabel(item.traps)}) · Quỹ hiện tại {centsLabel(itemPotCents)}
                </small>
              </div>
              <Button
                variant="secondary"
                className={!affordable ? "roulette-insufficient-btn" : undefined}
                disabled={blocked || !affordable}
                onClick={() => { setActionError(""); setRequested(item); }}
              >
                {affordable ? "Vào phòng" : "Thiếu credits"}
              </Button>
            </li>;
          })}
        </ul> : <p className="roulette-empty" role="status">{view ? "Chưa có phòng chờ nào. Bấm Tạo phòng mới để mở bàn." : "Đang tải danh sách phòng…"}</p>}
        {view && focusRoomId && !view.open.some(item => item.id === focusRoomId) &&
          <p className="roulette-empty">Phòng được mời đã đầy, bắt đầu hoặc đóng</p>}
      </section>
    </>}
    {room && <div className="roulette-room" {...focus(room.id)}>
      <StakeSummary
        stake={room.stake}
        traps={room.traps}
        potCents={roomPotCents}
        botCount={botCount}
        locked={room.status === "playing" || room.status === "finished"}
        cancelled={room.status === "cancelled"}
      />
      <div className="roulette-match-layout">
        {ownWaiting ? <section className="roulette-card roulette-ready game-active-stage">
          <div className="roulette-ready-head">
            <div className="roulette-card-heading">
              <h2>Nạp đạn &amp; Chờ sẵn sàng</h2>
              <span>{readyCount}/{room.seats.length} sẵn sàng</span>
            </div>
            <div className="roulette-ready-dots" aria-hidden="true">
              {room.seats.map(item => <i key={item.memberId} data-ready={item.ready || undefined} />)}
            </div>
          </div>
          <div className="roulette-ready-preview">
            <RevolverCylinder angle={0} traps={room.traps} idle />
            <span className="roulette-ready-load-pill">
              <Flame size={13} aria-hidden="true" /> Đã nạp {room.traps}/{MYSTERY_TILE_COUNT} viên đạn ảo · Xáo kín khi bắt đầu
            </span>
          </div>
          <p>
            Xác nhận mức cược <strong>{creditLabel(room.stake)}</strong> ({room.traps} viên đạn ảo · {riskPercentLabel(room.traps)}) để sẵn sàng.
            {botCount > 0 ? ` Quỹ hiện tại ${centsLabel(roomPotCents)} (gồm ${botCount} máy ×${MYSTERY_BOT_PAYOUT_PERCENT}%). ` : " "}
            Trưởng phòng khóa ổ đạn và bắt đầu khi tất cả xác nhận.
          </p>
          {balance !== undefined && room.stake > maxStake && (
            <p className="roulette-balance-warn" role="alert">
              <AlertTriangle size={15} aria-hidden="true" />
              <span>Số dư hiện tại chưa đủ {creditLabel(room.stake)} để bắt đầu ván.</span>
            </p>
          )}
          <div className="roulette-buttons">
            <Button disabled={blocked} className="roulette-primary" onClick={() => void submit({
              kind: "ready", requestId: crypto.randomUUID(), roomId: room.id, version: room.version, ready: !seat?.ready,
            })}>{seat?.ready ? "Bỏ sẵn sàng" : "Xác nhận sẵn sàng"}</Button>
            {host && <Button variant="secondary" disabled={blocked || room.seats.length < 2 || room.seats.some(item => !item.ready)}
              onClick={() => roomCommand("start")}>Bắt đầu ván</Button>}
            {host && (
              <Button variant="secondary" className="roulette-bot-btn" disabled={blocked || room.seats.length >= MYSTERY_ROOM_CAPACITY}
                onClick={() => roomCommand("addBot")}>
                <Plus size={15} aria-hidden="true" /> Thêm Máy ({MYSTERY_BOT_PAYOUT_PERCENT}%)
              </Button>
            )}
            {host && botCount > 0 && (
              <Button variant="secondary" className="roulette-bot-btn" disabled={blocked}
                onClick={() => roomCommand("removeBot")}>
                <Minus size={15} aria-hidden="true" /> Bớt Máy
              </Button>
            )}
            <Button variant="secondary" onClick={() => void copyInvite()}><Link2 size={16} aria-hidden="true" /> Mời qua link</Button>
          </div>
          {inviteStatus && <small className="roulette-invite-status" role="status">{inviteStatus}</small>}
        </section> : <RoundBoard
          key={room.id}
          room={room}
          memberId={memberId}
          serverOffset={serverOffset}
          blocked={blocked}
          settlement={view?.settlement}
          cupidPartnerId={view?.cupidPartnerId}
          onDraw={() => roomCommand("draw")}
          onPass={() => roomCommand("pass")}
        />}
        <RoomRoster room={room} memberId={memberId} />
      </div>
      <div className="roulette-buttons">
        <Button variant="secondary" disabled={blocked} onClick={() => {
          if (activeRoom && seat?.status === "live" || ownWaiting && host) setLeaving(true);
          else roomCommand("leave");
        }}>{room.status === "finished" || room.status === "cancelled" ? "Về danh sách phòng" : ownWaiting && host ? "Đóng phòng" : "Rời phòng"}</Button>
      </div>
    </div>}
    <Rules />
    {create && <Dialog title="Tạo phòng Roulette 3D Thú Cưng" onClose={() => setCreate(false)} busy={busy} className="roulette-dialog">
      <form className="roulette-create-form" onSubmit={createRoom}>
        <Field label="Số viên đạn ảo trong ổ">
          <select name="traps" value={createTraps} onChange={event => setCreateTraps(Number(event.target.value))}>
            {Array.from({ length: MYSTERY_MAX_TRAPS }, (_, index) => (
              <option value={index + 1} key={index}>
                {index + 1} / {MYSTERY_TILE_COUNT} ngăn ({riskPercentLabel(index + 1)} rủi ro)
              </option>
            ))}
          </select>
        </Field>
        <Field label={`Thêm máy (Bot · trả ${MYSTERY_BOT_PAYOUT_PERCENT}% cược)`}>
          <select name="bots" value={createBots} onChange={event => setCreateBots(Number(event.target.value))}>
            <option value={0}>0 máy · Chỉ người chơi thật (100% cược)</option>
            {Array.from({ length: MYSTERY_ROOM_CAPACITY - 1 }, (_, index) => {
              const count = index + 1;
              return (
                <option value={count} key={count}>
                  {count} máy · Đấu ngay được ({count + 1}/{MYSTERY_ROOM_CAPACITY} chỗ)
                </option>
              );
            })}
          </select>
        </Field>
        <Field label="Mức cược mỗi người (credits)" hint={`Khả dụng tối đa ${creditNumber.format(maxStake)} credits`}>
          <input
            type="number"
            name="stake"
            min={1}
            max={maxStake}
            step={1}
            inputMode="numeric"
            value={createStake}
            onChange={event => setCreateStake(event.target.value)}
            required
          />
        </Field>
        <div className="roulette-quick-chips" role="group" aria-label="Chọn nhanh mức cược credits">
          {quickStakes.map(preset => {
            const active = parsedCreateStake === preset;
            return (
              <button
                key={preset}
                type="button"
                className="roulette-stake-chip"
                data-active={active || undefined}
                aria-pressed={active}
                disabled={blocked || preset > maxStake}
                onClick={() => pickQuickStake(preset)}
              >
                {creditNumber.format(preset)}
              </button>
            );
          })}
          <button
            type="button"
            className="roulette-stake-chip roulette-stake-chip-max"
            data-active={(maxStake > 0 && parsedCreateStake === maxStake) || undefined}
            aria-pressed={maxStake > 0 && parsedCreateStake === maxStake}
            disabled={blocked || maxStake < 1}
            onClick={() => pickQuickStake(maxStake)}
          >
            Tối đa
          </button>
        </div>
        <div className="roulette-pot-preview" aria-live="polite">
          <div className="roulette-pot-preview-head">
            <span><Coins size={15} aria-hidden="true" /> Quỹ thưởng dự kiến</span>
            <span className="roulette-risk-pill" data-risk={trapRiskTier}>
              <Flame size={13} aria-hidden="true" /> Rủi ro {trapRiskPercent}
            </span>
          </div>
          <p className="roulette-pot-preview-line">{createPotPreviewLine}</p>
          <div className="roulette-chamber-meter" aria-hidden="true">
            {chambers.map(slot => <i key={slot} data-trap={slot < createTraps || undefined} />)}
          </div>
          <small>
            {createTraps}/{MYSTERY_TILE_COUNT} ngăn chứa đạn ảo ({trapRiskPercent}) ·{" "}
            {createBots > 0
              ? `Máy chỉ trả ${MYSTERY_BOT_PAYOUT_PERCENT}% tiền cược cho người thắng`
              : "Người trụ lại cuối gom trọn 100% quỹ"}
          </small>
        </div>
        {view?.cupidPartnerId && (
          <p className="roulette-dialog-cupid">
            <Heart size={14} aria-hidden="true" />
            <span>Đang dùng ví Cupid với <MemberName memberId={view.cupidPartnerId} />.</span>
          </p>
        )}
        <p className="dialog-copy">Mức cược và số viên đạn ảo được chốt khi tạo phòng. Bạn cũng có thể thêm/bớt Máy trong phòng chờ.</p>
        {operationMessage}
        <FormFooter label="Tạo phòng" busy={blocked} disabled={parsedCreateStake === undefined} onCancel={() => setCreate(false)} />
      </form>
    </Dialog>}
    {requested && <Dialog title="Vào phòng Roulette 3D Thú Cưng" onClose={() => setRequested(undefined)} busy={busy} className="roulette-dialog">
      <div className="roulette-join-summary">
        <span className="roulette-stake-badge">
          <Coins size={13} aria-hidden="true" /> {creditLabel(requested.stake)} / người
        </span>
        <span className="roulette-risk-pill" data-risk={requested.traps >= 5 ? "extreme" : requested.traps >= 3 ? "high" : "balanced"}>
          <Flame size={13} aria-hidden="true" /> {requested.traps}/{MYSTERY_TILE_COUNT} ngăn ({riskPercentLabel(requested.traps)})
        </span>
        {(requested.bots ?? 0) > 0 && (
          <span className="roulette-bot-badge">
            <Bot size={11} aria-hidden="true" /> {requested.bots} máy · {MYSTERY_BOT_PAYOUT_PERCENT}%
          </span>
        )}
      </div>
      <p className="dialog-copy">
        Phòng của <MemberName memberId={requested.hostId} /> hiện có {requested.count}/{MYSTERY_ROOM_CAPACITY} chỗ.
        Quỹ thưởng dự kiến khi bạn vào: <strong>{centsLabel(requestedJoinedPotCents)}</strong>.
      </p>
      {!canAffordRequested && (
        <p className="roulette-balance-warn" role="alert">
          <AlertTriangle size={15} aria-hidden="true" />
          <span>Số dư hiện tại không đủ {creditLabel(requested.stake)} để vào phòng này.</span>
        </p>
      )}
      {operationMessage}
      <div className="roulette-buttons">
        <Button variant="secondary" disabled={blocked} onClick={() => setRequested(undefined)}>Quay lại</Button>
        <Button disabled={blocked || !canAffordRequested} onClick={() => void submit({
          kind: "join", requestId: crypto.randomUUID(), roomId: requested.id,
          version: view?.open.find(item => item.id === requested.id)?.version ?? requested.version,
        })}>{canAffordRequested ? "Xác nhận vào phòng" : "Thiếu credits"}</Button>
      </div>
    </Dialog>}
    {leaving && <Dialog title={ownWaiting ? "Đóng phòng" : "Rời ván"} onClose={() => setLeaving(false)} busy={busy} className="roulette-dialog">
      <p className="dialog-copy">{ownWaiting ? "Phòng sẽ đóng và mọi người trở lại sảnh. Chưa thu credits."
        : "Rời ván sẽ tính là bỏ lượt và mất số credits đã cược."}</p>
      {operationMessage}
      <div className="roulette-buttons">
        <Button variant="secondary" disabled={blocked} onClick={() => setLeaving(false)}>Quay lại</Button>
        <Button variant="danger" disabled={blocked} onClick={() => roomCommand("leave")}>{ownWaiting ? "Xác nhận đóng phòng" : "Xác nhận rời ván"}</Button>
      </div>
    </Dialog>}
  </div>;
}
