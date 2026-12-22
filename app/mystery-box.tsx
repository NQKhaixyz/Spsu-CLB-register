"use client";

import {
  AlertTriangle, ArrowRight, Bot, Check, CircleHelp, Coins, Gift, Flame, Link2, Lock, Minus, Plus, Receipt,
  ShieldCheck, Sparkles, Timer, Trophy, Users,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { formatCredits, type MysteryBoxView, type MysterySettlementView } from "../lib/games";
import { MYSTERY_BOX_GAME_TITLE } from "../lib/games-availability";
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
const quickStakes = [10, 50, 100, 500, 1_000] as const;
const creditNumber = new Intl.NumberFormat("vi-VN");
const riskPercentFormat = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });
const creditLabel = (value: number) => formatCredits(value * 100) + " hạt dẻ";
const centsLabel = (cents: number) => formatCredits(cents) + " hạt dẻ";
const signedCredits = (cents: number) => (cents > 0 ? "+" : "") + formatCredits(cents);
const riskPercentLabel = (traps: number) => riskPercentFormat.format((traps / MYSTERY_TILE_COUNT) * 100) + "%";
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
      <path d="M15 31 l13 13 l28 22 z" fill="#fff7ee" stroke="#d8c3b2" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M49 31 l51 13 l36 22 z" fill="#fff7ee" stroke="#d8c3b2" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M17 28 l16 17 l25 23 z" fill="#f7b2c8" />
      <path d="M47 28 l48 17 l39 23 z" fill="#f7b2c8" />
      <ellipse cx="32" cy="38" rx="18.5" ry="16" fill="#fff8f0" stroke="#dbc6b4" strokeWidth="1.6" />
      {/* Cute bow & collar */}
      <path d="M21 51 q32 55 43 51" fill="none" stroke="#c83446" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M26 53 l32 56 l26 59 z m38 53 l32 56 l38 59 z" fill="#e24858" />
      <circle cx="32" cy="56" r="2.2" fill="#ffd97a" />
    </>}
    {species === "fox" && <>
      <path d="M14 31 l12 11 l28 22 z" fill="#e87930" stroke="#9e4515" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M50 31 l52 11 l36 22 z" fill="#e87930" stroke="#9e4515" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M12 11 l17 17 l13 19 z m52 11 l47 17 l51 19 z" fill="#3b2014" />
      <path d="M16 28 l16 18 l24 23 z m48 28 l48 18 l40 23 z" fill="#ffdfb8" />
      <ellipse cx="32" cy="38" rx="18.5" ry="15.8" fill="#eb7d34" stroke="#a64a17" strokeWidth="1.5" />
      <path d="M14 39 q22 36 32 45 q42 36 50 39 q48 53 32 54 q16 53 14 39 z" fill="#fff3de" />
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
        <path className="mascot-sweat" d="M51 22 c51 22 54.4 26.8 54.4 29.1 A3.4 3.4 0 1 1 47.6 29.1 C47.6 26.8 51 22 51 22 Z"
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
      <path className="mascot-sparkle" d="M11 19 l12.5 15 L14 19 l18 20.5 L14 22 l12.5 26 L11 22 l7 20.5 Z" fill="#6bf0b8" />
      <path className="mascot-sparkle" d="M51 16 l52 13 l53 16 l56 17 l53 18 l52 21 l51 18 l48 17 z" fill="#ffe694" />
    </>}

    {/* Winner Golden Crown */}
    {mood === "winner" && !compact && (
      <g className="mascot-crown">
        <path d="M21 15 l23 5 l28.5 10.5 L32 3 l35.5 10.5 L41 5 l43 15 z"
          fill="#ffd978" stroke="#9e6a16" strokeWidth="1.3" strokeLinejoin="round" />
        <rect x="21" y="14.5" width="22" height="3.2" rx="1.4" fill="#f0b63e" stroke="#9e6a16" strokeWidth="1" />
        <circle cx="32" cy="11.5" r="1.5" fill="#e63b4d" />
        <circle cx="25.5" cy="12" r="1.1" fill="#5ce8ad" />
        <circle cx="38.5" cy="12" r="1.1" fill="#5ce8ad" />
      </g>
    )}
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
    <summary><CircleHelp size={17} aria-hidden="true" /> Luật chơi {MYSTERY_BOX_GAME_TITLE}</summary>
    <ol>
      <li>Phòng có 2–6 chỗ. Trưởng phòng chọn mức cược và số ô nghỉ được giấu trong 12 hộp. Thú máy góp {MYSTERY_BOT_PAYOUT_PERCENT}% mức cược mỗi chỗ.</li>
      <li>Mỗi lượt cần mở một hộp. Nếu gặp ô an toàn, bạn có thể mở tiếp hoặc chuyển lượt. Nếu gặp ô nghỉ hoặc hết giờ mà chưa mở hộp, bạn rời ván.</li>
      <li>Khi đã mở hết ô nghỉ, hệ thống xáo bộ hộp mới. Người còn lại cuối cùng nhận quỹ thưởng.</li>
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
          : seat.status === "trap" ? "Gặp ô nghỉ"
          : seat.status === "forfeit" ? "Đã bỏ lượt" : active ? "Đang mở hộp" : "Còn trong ván";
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
      <dt>Ô nghỉ · {riskPercentLabel(traps)}</dt>
      <dd>{traps}/{MYSTERY_TILE_COUNT} ngăn</dd>
    </div>
    <div className="roulette-stat-pot" data-locked={locked || undefined} data-cancelled={cancelled || undefined}>
      <dt>
        <span>{locked ? "Tổng quỹ thưởng" : cancelled ? "Tổng quỹ cược" : "Tổng quỹ dự kiến"}</span>
        {locked && <span className="roulette-locked-badge"><Lock size={11} aria-hidden="true" /> Đã khóa cược</span>}
      </dt>
      <dd>
        {cancelled ? "0 hạt dẻ" : centsLabel(potCents)}
        {!cancelled && botCount > 0 && (
          <small className="roulette-stat-bot-sub">Gồm {botCount} máy ×{MYSTERY_BOT_PAYOUT_PERCENT}%</small>
        )}
      </dd>
    </div>
  </dl>;
}

function SettlementReceipt({ room, settlement, memberId }: {
  room: Room;
  settlement: Settlement;
  memberId: string;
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
        Quyết toán hạt dẻ
      </h3>
      <span className="roulette-receipt-badge" data-status={statusTone}>
        {isWinner && <ShieldCheck size={13} aria-hidden="true" />}
        {statusLabel}
      </span>
    </div>
    <dl className="roulette-receipt-rows">
      <div>
        <dt>Đã cược</dt>
        <dd>{formatCredits(settlement.stakeCents)} hạt dẻ</dd>
      </div>
      <div>
        <dt>Tổng quỹ</dt>
        <dd>{formatCredits(settlement.potCents)} hạt dẻ</dd>
      </div>
      <div>
        <dt>Nhận thưởng</dt>
        <dd data-gold={settlement.payoutCents > 0 || undefined}>
          {formatCredits(settlement.payoutCents)} hạt dẻ
        </dd>
      </div>
      {(settlement.loanRepaymentCents ?? 0) > 0 && (
        <div className="roulette-receipt-loan">
          <dt>Tự trả nợ</dt>
          <dd>−{formatCredits(settlement.loanRepaymentCents!)} hạt dẻ</dd>
        </div>
      )}
      <div className="roulette-receipt-total" data-delta={deltaTone}>
        <dt>Biến động ví</dt>
        <dd>{signedCredits(delta)} hạt dẻ</dd>
      </div>
    </dl>
  </section>;
}

function MysteryBoxes({ revealed = [], opening, recent }: {
  revealed?: Room["revealed"];
  opening?: number;
  recent?: number;
}) {
  const outcomes = new Map(revealed.map(item => [item.tile, item.trap]));
  return <ol className="mystery-box-grid" aria-label="12 hộp bí ẩn">
    {Array.from({ length: MYSTERY_TILE_COUNT }, (_, tile) => {
      const state = tile === opening ? "opening" : outcomes.has(tile) ? outcomes.get(tile) ? "rest" : "safe" : "closed";
      const label = state === "rest" ? "Ô nghỉ" : state === "safe" ? "An toàn" : state === "opening" ? "Đang mở" : "Chưa mở";
      return <li key={tile} data-state={state} data-recent={tile === recent || undefined} aria-label={"Hộp " + (tile + 1) + " · " + label}>
        <span className="mystery-gift" aria-hidden="true">
          <span className="mystery-lid" />
          <span className="mystery-gift-mark">{state === "safe" ? <Sparkles size={20} /> : state === "rest" ? <span>☁</span> : tile + 1}</span>
        </span>
      </li>;
    })}
  </ol>;
}

function RoundBoard({ room, memberId, serverOffset, blocked, settlement, onDraw, onPass }: {
  room: Room;
  memberId: string;
  serverOffset: number;
  blocked: boolean;
  settlement?: Settlement;
  onDraw: () => void;
  onPass: () => void;
}) {
  const { play } = useGameSound();
  const outcome = room.lastReveal;
  const resultKey = outcome ? [outcome.board, outcome.tile, outcome.memberId].join("/") : "";
  const [shown, setShown] = useState(resultKey);
  const [now, setNow] = useState(() => Date.now());
  const animating = !!resultKey && shown !== resultKey;

  useEffect(() => {
    if (room.status !== "playing") return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [room.status]);

  useEffect(() => {
    if (!animating) return;
    const delay = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 620;
    const timer = window.setTimeout(() => {
      setShown(resultKey);
      play(outcome?.trap ? "place" : "plink");
    }, delay);
    return () => window.clearTimeout(timer);
  }, [animating, resultKey, outcome?.trap, play]);

  const seconds = Math.max(0, Math.min(MYSTERY_TURN_MS / 1_000, Math.ceil(((room.turnDeadline ?? now) - now - serverOffset) / 1_000)));
  const active = room.status === "playing";
  const ownTurn = room.turnMemberId === memberId;
  const botTurn = !!room.turnMemberId && isMysteryBot(room.turnMemberId);
  const turnOpens = room.turnShots ?? 0;
  const canPlay = active && ownTurn && !blocked && !animating && seconds > 0;
  const shownOutcome = !animating ? outcome : undefined;
  const revealedHere = outcome?.board === room.board;

  return <section className="roulette-stage game-active-stage" aria-label="Bàn hộp bí ẩn 3D">
    <div className="roulette-stage-top">
      <span className="roulette-stage-feature"><Gift size={16} aria-hidden="true" /> Bộ hộp {room.board}</span>
      <div className="roulette-stage-meta">
        <span className="roulette-stage-pot"><Coins size={16} aria-hidden="true" /> Quỹ {centsLabel(mysteryRoomPotCents(room.stake, room.seats))}</span>
        {active && !botTurn && <span className="roulette-stage-clock" data-urgent={seconds <= 10 || undefined}>
          <Timer size={16} aria-hidden="true" /> {seconds} giây
        </span>}
      </div>
    </div>
    {active && !botTurn && <progress className="roulette-timer" max={MYSTERY_TURN_MS / 1_000} value={seconds} aria-label="Thời gian còn lại của lượt" />}
    <MysteryBoxes revealed={room.revealed} opening={animating && revealedHere ? outcome?.tile : undefined} recent={shownOutcome && revealedHere ? shownOutcome.tile : undefined} />
    <div className="roulette-stage-controls">
      <div className="roulette-turn" role="status">
        {animating ? <strong>Đang mở hộp…</strong> : !active ? (
          <strong>{room.winnerId ? <><Trophy size={20} aria-hidden="true" /> <SeatDisplayName memberId={room.winnerId} seats={room.seats} /> thắng ván</>
            : room.status === "cancelled" ? "Phòng đã đóng" : "Ván kết thúc"}</strong>
        ) : (
          <strong>{ownTurn ? "Đến lượt bạn" : <>Đến lượt <SeatDisplayName memberId={room.turnMemberId ?? ""} seats={room.seats} /></>}</strong>
        )}
        {active && <small>Còn {MYSTERY_TILE_COUNT - room.revealed.length} hộp chưa mở · {room.traps - room.revealed.filter(item => item.trap).length} ô nghỉ</small>}
      </div>
      {active && ownTurn && <div className="roulette-stage-actions">
        <Button className="roulette-primary" disabled={!canPlay}
          onClick={() => { play("flip"); onDraw(); }}>
          <Gift size={18} aria-hidden="true" /> {turnOpens ? "Mở thêm hộp" : "Mở hộp"}
        </Button>
        <Button variant="secondary" className="roulette-pass-btn" disabled={!canPlay || !turnOpens}
          title={turnOpens ? undefined : "Mở ít nhất một hộp trong lượt"}
          onClick={() => { play("place"); onPass(); }}>
          Chuyển lượt <ArrowRight size={16} aria-hidden="true" />
        </Button>
      </div>}
    </div>
    {shownOutcome && <p className="roulette-last" data-result={shownOutcome.trap ? "risk" : "safe"}>
      <Sparkles size={17} aria-hidden="true" />
      <span><SeatDisplayName memberId={shownOutcome.memberId} seats={room.seats} /> · Hộp {shownOutcome.tile + 1} · {shownOutcome.trap ? "Ô nghỉ" : "An toàn"}</span>
    </p>}
    {!active && !animating && settlement && <SettlementReceipt room={room} settlement={settlement} memberId={memberId} />}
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
      setActionError(maxStake < 1 ? "Bạn cần ít nhất 1 hạt dẻ để tạo phòng" : `Nhập mức cược từ 1 đến ${creditNumber.format(maxStake)} hạt dẻ`);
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
        <span className="roulette-eyebrow">Tiệc thú cưng · 12 hộp</span>
        <h1><Gift size={27} aria-hidden="true" /> {MYSTERY_BOX_GAME_TITLE}</h1>
      </div>
      {balance !== undefined && <div className="games-wallet" data-roulette-balance={balance}>
        <Coins size={19} aria-hidden="true" />
        <div><span>Số dư hạt dẻ</span><strong>{formatCredits(balance)}</strong></div>
      </div>}
    </header>
    {!dialogOpen && operationMessage}
    {!room && <>
      <section className="roulette-hero" aria-labelledby="roulette-intro">
        <div>
          <span className="roulette-hero-badge">Hội thú cưng · 2–6 người</span>
          <h2 id="roulette-intro">Tiệc 12 hộp bất ngờ</h2>
          <p>Cùng bạn bè hoặc thú máy mở những chiếc hộp bất ngờ. Bạn thú trụ lại cuối cùng nhận quỹ thưởng.</p>
          <Button className="roulette-primary" disabled={!view || blocked || maxStake < 1} onClick={openCreateDialog}>
            Tạo phòng mới
          </Button>
          {view && maxStake < 1 && <small>Cần ít nhất 1 hạt dẻ để tạo phòng</small>}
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
                  {item.count}/{MYSTERY_ROOM_CAPACITY} chỗ · {item.traps}/{MYSTERY_TILE_COUNT} ô nghỉ ({riskPercentLabel(item.traps)}) · Quỹ hiện tại {centsLabel(itemPotCents)}
                </small>
              </div>
              <Button
                variant="secondary"
                className={!affordable ? "roulette-insufficient-btn" : undefined}
                disabled={blocked || !affordable}
                onClick={() => { setActionError(""); setRequested(item); }}
              >
                {affordable ? "Vào phòng" : "Thiếu hạt dẻ"}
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
              <h2>Chuẩn bị mở hộp</h2>
              <span>{readyCount}/{room.seats.length} sẵn sàng</span>
            </div>
            <div className="roulette-ready-dots" aria-hidden="true">
              {room.seats.map(item => <i key={item.memberId} data-ready={item.ready || undefined} />)}
            </div>
          </div>
          <div className="roulette-ready-preview">
            <MysteryBoxes />
            <span className="roulette-ready-load-pill">
              <Flame size={13} aria-hidden="true" /> {room.traps} ô nghỉ được xáo kín trong {MYSTERY_TILE_COUNT} hộp
            </span>
          </div>
          <p>
            Xác nhận mức cược <strong>{creditLabel(room.stake)}</strong> ({room.traps} ô nghỉ · {riskPercentLabel(room.traps)}) để sẵn sàng.
            {botCount > 0 ? ` Quỹ hiện tại ${centsLabel(roomPotCents)} (gồm ${botCount} máy ×${MYSTERY_BOT_PAYOUT_PERCENT}%). ` : " "}
            Trưởng phòng bắt đầu khi mọi người đã sẵn sàng.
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
    {create && <Dialog title={`Tạo phòng ${MYSTERY_BOX_GAME_TITLE}`} onClose={() => setCreate(false)} busy={busy} className="roulette-dialog">
      <form className="roulette-create-form" onSubmit={createRoom}>
        <Field label="Số ô nghỉ trong bộ hộp">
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
        <Field label="Mức cược mỗi người (hạt dẻ)" hint={`Khả dụng tối đa ${creditNumber.format(maxStake)} hạt dẻ`}>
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
        <div className="roulette-quick-chips" role="group" aria-label="Chọn nhanh mức cược hạt dẻ">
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
            {Array.from({ length: MYSTERY_TILE_COUNT }, (_, slot) => <i key={slot} data-trap={slot < createTraps || undefined} />)}
          </div>
          <small>
            {createTraps}/{MYSTERY_TILE_COUNT} hộp có ô nghỉ ({trapRiskPercent}) ·{" "}
            {createBots > 0
              ? `Máy chỉ trả ${MYSTERY_BOT_PAYOUT_PERCENT}% tiền cược cho người thắng`
              : "Người trụ lại cuối gom trọn 100% quỹ"}
          </small>
        </div>
        <p className="dialog-copy">Mức cược và số ô nghỉ được chốt khi tạo phòng. Bạn cũng có thể thêm/bớt Máy trong phòng chờ.</p>
        {operationMessage}
        <FormFooter label="Tạo phòng" busy={blocked} disabled={parsedCreateStake === undefined} onCancel={() => setCreate(false)} />
      </form>
    </Dialog>}
    {requested && <Dialog title={`Vào phòng ${MYSTERY_BOX_GAME_TITLE}`} onClose={() => setRequested(undefined)} busy={busy} className="roulette-dialog">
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
        })}>{canAffordRequested ? "Xác nhận vào phòng" : "Thiếu hạt dẻ"}</Button>
      </div>
    </Dialog>}
    {leaving && <Dialog title={ownWaiting ? "Đóng phòng" : "Rời ván"} onClose={() => setLeaving(false)} busy={busy} className="roulette-dialog">
      <p className="dialog-copy">{ownWaiting ? "Phòng sẽ đóng và mọi người trở lại sảnh. Chưa thu hạt dẻ."
        : "Rời ván sẽ tính là bỏ lượt và mất số hạt dẻ đã cược."}</p>
      {operationMessage}
      <div className="roulette-buttons">
        <Button variant="secondary" disabled={blocked} onClick={() => setLeaving(false)}>Quay lại</Button>
        <Button variant="danger" disabled={blocked} onClick={() => roomCommand("leave")}>{ownWaiting ? "Xác nhận đóng phòng" : "Xác nhận rời ván"}</Button>
      </div>
    </Dialog>}
  </div>;
}
