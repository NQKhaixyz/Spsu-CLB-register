"use client";

import {
  ArrowRight,
  BookOpen,
  Building2,
  Coins,
  Copy,
  Crown,
  Dice5,
  Flag,
  Gavel,
  Heart,
  Landmark,
  Lock,
  MapPin,
  Newspaper,
  Sparkles,
  TrainFront,
  Trees,
  Trophy,
  Users,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { formatCredits, type CityCreditsView } from "../lib/games";
import {
  cityBoard,
  cityCards,
  cityDistricts,
  cityIsProperty,
  cityRounds,
  citySalary,
  cityStartingCash,
  cityUpgradeCap,
  type CitySpace,
} from "../lib/nhip-pho-board";
import { cityAuctionMin, cityOwned, cityRank, cityRent, citySellPrice, type CityPlayer, type CityRoomView } from "../lib/nhip-pho";
import { cityMotion, type CityMotion } from "../lib/nhip-pho-motion";
import { useGameRoomFocus } from "./game-room-focus";
import { useGameSound } from "./game-sound";
import { MemberName } from "./member-identity";
import { Button, Dialog, Empty, Field, FormFooter } from "./ui";

const endpoint = "/api/games/nhip-pho";
const coverArt = "/games/covers/pho-meo-cover.jpg";
const boardArt = "/games/covers/pho-meo-board.jpg";
const invitePattern = /^[A-HJ-NP-Z2-9]{6}$/;
const deckTitles = { news: "Tin Phố", neighbors: "Phố Mình" };
const stakePresets = [0, 50, 100, 500, 1000] as const;

const seatProfiles = [
  { id: "cat", name: "Mèo Hồng", color: "#e05378", soft: "#ffd4e0", accent: "#a82d50" },
  { id: "fox", name: "Cáo Xanh", color: "#2b7cd3", soft: "#d6ecff", accent: "#1b559c" },
  { id: "bunny", name: "Thỏ Tím", color: "#8a52c7", soft: "#efd8ff", accent: "#5e2f94" },
  { id: "bear", name: "Gấu Ngọc", color: "#1d9b76", soft: "#ccf8e8", accent: "#11664c" },
] as const;

const amounts = new Intl.NumberFormat("vi-VN");
const money = (value: number) => amounts.format(value);

type Room = CityRoomView;
type Snapshot = CityCreditsView;

type Send = (kind: string, data?: Record<string, unknown>) => Promise<boolean>;
type Stage = {
  version: number;
  motion: CityMotion;
  origin: number;
  before: Room;
  step: number;
  phase: "roll" | "walk" | "card" | "cash";
  confirm: boolean;
  reduced: boolean;
};

const tileIcon = {
  start: Flag,
  lot: Building2,
  transit: TrainFront,
  news: Newspaper,
  neighbors: Sparkles,
  park: Trees,
  fee: Landmark,
};

const districtFor = (tile: CitySpace) =>
  tile.kind === "lot"
    ? cityDistricts[tile.district]
    : tile.kind === "transit"
      ? { color: "#2d6f7a", soft: "#e2f2f4" }
      : tile.kind === "fee"
        ? { color: "#b04e38", soft: "#fceae0" }
        : tile.kind === "news"
          ? { color: "#a4741a", soft: "#fef1cb" }
          : tile.kind === "neighbors"
            ? { color: "#b64b74", soft: "#fce6ef" }
            : { color: "#1f7d5b", soft: "#dff4e8" };

function position(index: number): [number, number] {
  if (index < 7) return [1, index + 1];
  if (index < 13) return [index - 5, 7];
  if (index < 19) return [7, 19 - index];
  return [25 - index, 1];
}

function seatProfile(seat: number) {
  return seatProfiles[((seat % seatProfiles.length) + seatProfiles.length) % seatProfiles.length];
}

function MascotPawn({ seat, size = "panel" }: { seat: number; size?: "board" | "panel" | "pulse" }) {
  const profile = seatProfile(seat);
  return (
    <span
      className={`city-token city-token-${size}`}
      data-mascot={profile.id}
      style={{ "--city-token": profile.color, "--city-token-soft": profile.soft } as CSSProperties}
      title={profile.name}
    >
      <svg viewBox="0 0 40 40" aria-hidden="true" focusable="false">
        {profile.id === "cat" && (
          <>
            <path d="M9 19 L7.5 5.5 L18.5 12 Z" fill={profile.color} stroke="#fff8e6" strokeWidth="2" strokeLinejoin="round" />
            <path d="M31 19 L32.5 5.5 L21.5 12 Z" fill={profile.color} stroke="#fff8e6" strokeWidth="2" strokeLinejoin="round" />
            <path d="M10.8 16.5 L10 9.4 L16 13.2 Z" fill={profile.soft} />
            <path d="M29.2 16.5 L30 9.4 L24 13.2 Z" fill={profile.soft} />
            <circle cx="20" cy="23.5" r="13" fill={profile.color} stroke="#fff8e6" strokeWidth="2" />
            <ellipse cx="13.5" cy="26.2" rx="2.4" ry="1.4" fill="#ff9eb8" opacity="0.85" />
            <ellipse cx="26.5" cy="26.2" rx="2.4" ry="1.4" fill="#ff9eb8" opacity="0.85" />
            <circle cx="15.2" cy="22.4" r="2.1" fill="#29121a" />
            <circle cx="24.8" cy="22.4" r="2.1" fill="#29121a" />
            <circle cx="15.9" cy="21.7" r="0.8" fill="#ffffff" />
            <circle cx="25.5" cy="21.7" r="0.8" fill="#ffffff" />
            <polygon points="18.7,24.8 21.3,24.8 20,26.3" fill="#ffd9e4" />
            <path d="M17.2 27.6 Q18.6 29.2 20 27.6 Q21.4 29.2 22.8 27.6" fill="none" stroke="#fff7ec" strokeWidth="1.5" strokeLinecap="round" />
            <path d="M8.5 24.5 L11.5 25 M8.5 27 L11.5 26.7 M31.5 24.5 L28.5 25 M31.5 27 L28.5 26.7" stroke="#ffe7ef" strokeWidth="1.2" strokeLinecap="round" />
          </>
        )}
        {profile.id === "fox" && (
          <>
            <path d="M8.5 18 L6.5 3.5 L19 12.2 Z" fill={profile.color} stroke="#fff8e6" strokeWidth="2" strokeLinejoin="round" />
            <path d="M31.5 18 L33.5 3.5 L21 12.2 Z" fill={profile.color} stroke="#fff8e6" strokeWidth="2" strokeLinejoin="round" />
            <path d="M10.5 15.8 L9.5 7.5 L16.2 12.8 Z" fill={profile.soft} />
            <path d="M29.5 15.8 L30.5 7.5 L23.8 12.8 Z" fill={profile.soft} />
            <circle cx="20" cy="23.8" r="12.8" fill={profile.color} stroke="#fff8e6" strokeWidth="2" />
            <path d="M8.8 25.5 Q14.2 24 20 27 Q25.8 24 31.2 25.5 Q29.4 35.6 20 35.8 Q10.6 35.6 8.8 25.5 Z" fill="#f3f9ff" />
            <circle cx="15" cy="22" r="2.1" fill="#13263d" />
            <circle cx="25" cy="22" r="2.1" fill="#13263d" />
            <circle cx="15.7" cy="21.3" r="0.8" fill="#ffffff" />
            <circle cx="25.7" cy="21.3" r="0.8" fill="#ffffff" />
            <ellipse cx="20" cy="26.5" rx="2.1" ry="1.5" fill="#1a3454" />
            <path d="M17.5 29.2 Q20 31.2 22.5 29.2" fill="none" stroke="#1a3454" strokeWidth="1.5" strokeLinecap="round" />
          </>
        )}
        {profile.id === "bunny" && (
          <>
            <rect x="11" y="2.2" width="6.6" height="16.5" rx="3.3" transform="rotate(-11 14.3 10.5)" fill={profile.color} stroke="#fff8e6" strokeWidth="2" />
            <rect x="22.4" y="2.2" width="6.6" height="16.5" rx="3.3" transform="rotate(11 25.7 10.5)" fill={profile.color} stroke="#fff8e6" strokeWidth="2" />
            <rect x="12.7" y="4.8" width="3.2" height="11" rx="1.6" transform="rotate(-11 14.3 10.5)" fill={profile.soft} />
            <rect x="24.1" y="4.8" width="3.2" height="11" rx="1.6" transform="rotate(11 25.7 10.5)" fill={profile.soft} />
            <circle cx="20" cy="25" r="12" fill={profile.color} stroke="#fff8e6" strokeWidth="2" />
            <ellipse cx="13.8" cy="27.2" rx="2.3" ry="1.4" fill="#f5a7de" opacity="0.9" />
            <ellipse cx="26.2" cy="27.2" rx="2.3" ry="1.4" fill="#f5a7de" opacity="0.9" />
            <circle cx="15.5" cy="23.8" r="2" fill="#231233" />
            <circle cx="24.5" cy="23.8" r="2" fill="#231233" />
            <circle cx="16.2" cy="23.1" r="0.8" fill="#ffffff" />
            <circle cx="25.2" cy="23.1" r="0.8" fill="#ffffff" />
            <ellipse cx="20" cy="26.6" rx="1.7" ry="1.2" fill="#ffd9f4" />
            <path d="M17.8 29 Q20 30.8 22.2 29" fill="none" stroke="#fff7fc" strokeWidth="1.5" strokeLinecap="round" />
          </>
        )}
        {profile.id === "bear" && (
          <>
            <circle cx="10.2" cy="12" r="5.5" fill={profile.color} stroke="#fff8e6" strokeWidth="2" />
            <circle cx="29.8" cy="12" r="5.5" fill={profile.color} stroke="#fff8e6" strokeWidth="2" />
            <circle cx="10.2" cy="12" r="2.7" fill={profile.soft} />
            <circle cx="29.8" cy="12" r="2.7" fill={profile.soft} />
            <circle cx="20" cy="23.5" r="13" fill={profile.color} stroke="#fff8e6" strokeWidth="2" />
            <ellipse cx="20" cy="27" rx="6.4" ry="4.7" fill="#ebfff7" />
            <circle cx="14.7" cy="21.8" r="2" fill="#0d2e23" />
            <circle cx="25.3" cy="21.8" r="2" fill="#0d2e23" />
            <circle cx="15.4" cy="21.1" r="0.8" fill="#ffffff" />
            <circle cx="26" cy="21.1" r="0.8" fill="#ffffff" />
            <ellipse cx="20" cy="25.6" rx="2.2" ry="1.5" fill="#103c2d" />
            <path d="M17.5 28.4 Q20 30.2 22.5 28.4" fill="none" stroke="#103c2d" strokeWidth="1.5" strokeLinecap="round" />
          </>
        )}
      </svg>
    </span>
  );
}

function HouseCluster({ level }: { level: number }) {
  return (
    <span className="pm-houses" aria-label={`${level} tầng nhà`}>
      {Array.from({ length: level }, (_, index) => (
        <svg key={index} className="pm-house-icon" viewBox="0 0 20 20" aria-hidden="true">
          <polygon points="10,2 18.5,8.8 16.5,8.8 16.5,17.5 3.5,17.5 3.5,8.8 1.5,8.8" fill="#ffe188" stroke="#6a3b08" strokeWidth="1.4" strokeLinejoin="round" />
          <polygon points="10,2 18.5,8.8 10,7.2 1.5,8.8" fill="#f59e2d" stroke="#6a3b08" strokeWidth="1.2" strokeLinejoin="round" />
          <rect x="7.5" y="10.8" width="5" height="4.4" rx="0.9" fill="#154739" />
          <rect x="8.3" y="11.5" width="3.4" height="2.8" rx="0.4" fill="#fff6c7" />
        </svg>
      ))}
    </span>
  );
}

const dicePips: readonly (readonly number[])[] = [
  [],
  [5],
  [3, 7],
  [3, 5, 7],
  [1, 3, 7, 9],
  [1, 3, 5, 7, 9],
  [1, 3, 4, 6, 7, 9],
];

const cubeFaceEndAngles: Record<number, { rx: string; ry: string }> = {
  1: { rx: "0deg", ry: "0deg" },
  2: { rx: "0deg", ry: "-90deg" },
  3: { rx: "-90deg", ry: "0deg" },
  4: { rx: "90deg", ry: "0deg" },
  5: { rx: "0deg", ry: "90deg" },
  6: { rx: "0deg", ry: "180deg" },
};

const cubeFaces = [1, 2, 3, 4, 5, 6] as const;

function DieCube3D({ value, index, rolling }: { value: number; index: number; rolling?: boolean }) {
  const target = cubeFaceEndAngles[value] ?? cubeFaceEndAngles[1];
  const spinDir = index % 2 === 0 ? -1 : 1;
  return (
    <span className="pm-die3d-stage" data-rolling={rolling || undefined} style={{ "--spin-dir": spinDir } as CSSProperties}>
      <span className="pm-die3d-hop">
        <span
          className="pm-die3d-cube"
          style={{ "--end-rx": target.rx, "--end-ry": target.ry } as CSSProperties}
        >
          {cubeFaces.map(face => (
            <span className={`pm-die3d-face pm-die3d-face-${face}`} key={face} data-face={face}>
              {dicePips[face].map(cell => (
                <i
                  key={cell}
                  data-lucky={face === 1 || undefined}
                  style={{ gridArea: `${Math.ceil(cell / 3)} / ${((cell - 1) % 3) + 1}` }}
                />
              ))}
            </span>
          ))}
        </span>
      </span>
      {rolling && <span className="pm-die3d-shadow" />}
    </span>
  );
}

function Dice({ dice, pulse, rolling = false }: { dice: readonly number[]; pulse: string; rolling?: boolean }) {
  const total = dice.reduce((sum, n) => sum + n, 0);
  return (
    <div
      className={rolling ? "pm-dice-3d pm-dice-3d-rolling" : "pm-dice-3d pm-dice-3d-mini"}
      key={pulse}
      aria-label={`Xúc xắc ${dice.join(" và ")}, tổng ${total}`}
      role="img"
    >
      <div className="pm-dice-pair">
        {dice.map((value, index) => (
          <DieCube3D key={index} value={value} index={index} rolling={rolling} />
        ))}
      </div>
      {rolling ? (
        <>
          <span className="pm-dice-sparks" aria-hidden="true" />
          <span className="pm-dice-total" aria-hidden="true">
            <Sparkles size={14} /> {dice[0]} + {dice[1]} = <strong>{total}</strong>
          </span>
        </>
      ) : (
        <span className="pm-dice-mini-sum">Tổng {total}</span>
      )}
    </div>
  );
}

function TableToss({ roll }: { roll: () => void }) {
  const origin = useRef<{ x: number; y: number; id: number }>(undefined);
  const dragged = useRef(false);
  const clear = (button: HTMLButtonElement) => {
    origin.current = undefined;
    button.style.removeProperty("--toss-x");
    button.style.removeProperty("--toss-y");
    delete button.dataset.pulled;
  };
  return (
    <button
      type="button"
      className="city-toss"
      aria-label="Tung xúc xắc trên bàn"
      title="Bấm hoặc kéo thả để tung xúc xắc"
      onClick={() => {
        if (dragged.current) {
          dragged.current = false;
          return;
        }
        roll();
      }}
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return;
        dragged.current = false;
        origin.current = { x: event.clientX, y: event.clientY, id: event.pointerId };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={event => {
        const start = origin.current;
        const button = event.currentTarget;
        if (!start || start.id !== event.pointerId) return;
        const dx = event.clientX - start.x;
        const dy = event.clientY - start.y;
        const bound = (value: number) => Math.max(-26, Math.min(26, value));
        button.dataset.pulled = "true";
        button.style.setProperty("--toss-x", `${bound(dx)}px`);
        button.style.setProperty("--toss-y", `${bound(dy)}px`);
      }}
      onPointerUp={event => {
        const start = origin.current;
        const button = event.currentTarget;
        if (start?.id !== event.pointerId) return;
        const dist = Math.hypot(event.clientX - start.x, event.clientY - start.y);
        clear(button);
        if (dist > 8) {
          dragged.current = true;
          roll();
        }
      }}
      onLostPointerCapture={event => clear(event.currentTarget)}
    >
      <span className="city-toss-shine" aria-hidden="true" />
      <Dice5 size={20} aria-hidden="true" />
      <span>Tung xúc xắc</span>
    </button>
  );
}

function CityBoard({
  room,
  selected,
  onSelect,
  stage,
  reveal,
  roll,
  dismiss,
}: {
  room: Room;
  selected: number;
  onSelect: (tile: number) => void;
  stage?: Stage;
  reveal?: () => void;
  roll?: () => void;
  dismiss: () => void;
}) {
  const active = room.players[room.turn];
  const traveling = stage?.phase === "walk";
  const stagingPosition = stage?.phase === "roll" || stage?.phase === "card" || traveling;
  const stepTile = traveling ? stage.motion.steps[stage.step] : stage?.origin;
  const focusTile = stagingPosition ? stepTile : active?.position;
  const readyDeck = room.phase.kind === "card" && reveal ? room.phase.deck : undefined;
  const trailTiles = traveling
    ? new Set(stage.motion.steps.slice(Math.max(0, stage.step - 3), stage.step))
    : undefined;

  return (
    <div className="city-board" aria-label="Bàn Phố Mèo Tỷ Phú gồm 24 ô">
      <div className="city-map" aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={boardArt} width={1024} height={1024} alt="" />
        <div className="city-map-name">
          <span>CỜ TỶ PHÚ 24 Ô</span>
          <strong>Phố Mèo Tỷ Phú</strong>
        </div>
      </div>

      {readyDeck && (
        <button
          type="button"
          className="city-card-stack"
          data-deck={readyDeck}
          onClick={reveal}
          aria-label={`Mở bộ thẻ ${deckTitles[readyDeck]}`}
        >
          <Sparkles size={17} aria-hidden="true" />
          <span>Lật thẻ {deckTitles[readyDeck]}</span>
        </button>
      )}

      {room.phase.kind === "roll" && roll && <TableToss roll={roll} />}

      {cityBoard.map((tile, index) => {
        const [row, column] = position(index);
        const Icon = tileIcon[tile.kind];
        const holding = room.holdings[index];
        const owner = holding ? room.players.findIndex(player => player.id === holding.owner) : -1;
        const ownerProfile = owner >= 0 ? seatProfile(owner) : undefined;
        const seats = room.players
          .map((player, seat) => ({ player, seat }))
          .filter(
            ({ player, seat }) =>
              !player.out && (stagingPosition && seat === stage?.motion.seat ? stepTile : player.position) === index,
          );
        const colors = districtFor(tile);
        const isCorner = index % 6 === 0;
        const isTrail = !!trailTiles?.has(index);
        return (
          <button
            key={index}
            type="button"
            className="city-tile"
            data-corner={isCorner || undefined}
            data-current={(room.phase.kind !== "finished" && focusTile === index) || undefined}
            data-trail={isTrail || undefined}
            data-kind={tile.kind}
            data-owned={owner >= 0 || undefined}
            data-arrival={(stage?.phase === "cash" && stage.motion.destination === index) || undefined}
            style={
              {
                gridRow: row,
                gridColumn: column,
                "--tile-color": colors.color,
                "--tile-soft": colors.soft,
                "--tile-owner": ownerProfile ? ownerProfile.color : colors.color,
              } as CSSProperties
            }
            aria-pressed={selected === index}
            aria-label={`Ô ${index + 1} · ${tile.name}`}
            title={tile.name}
            onClick={() => onSelect(index)}
          >
            <span className="city-tile-banner" aria-hidden="true">
              {holding?.level ? (
                <HouseCluster level={holding.level} />
              ) : (
                <Icon size={isCorner ? 14 : 11} />
              )}
            </span>
            <span className="city-tile-body">
              <span className="city-tile-name">{tile.name}</span>
              {cityIsProperty(tile) && (
                <span className="city-tile-price">{money(holding ? cityRent(room, index) : tile.price)}</span>
              )}
            </span>
            {seats.length > 0 && (
              <span className="city-tile-tokens" aria-hidden="true">
                {seats.map(({ seat }) =>
                  traveling && stage?.motion.seat === seat ? (
                    <span className="city-step-token" key={seat} data-seat={seat + 1} data-tile={index}>
                      <MascotPawn seat={seat} size="board" />
                    </span>
                  ) : (
                    <MascotPawn key={seat} seat={seat} size="board" />
                  ),
                )}
              </span>
            )}
          </button>
        );
      })}

      {stage?.phase === "roll" && stage.motion.dice && (
        <div className="city-stage-overlay" aria-hidden="true">
          <div className="city-rolling-dice">
            <Dice dice={stage.motion.dice} pulse={String(stage.version)} rolling />
          </div>
        </div>
      )}

      {stage?.phase === "cash" && stage.motion.money.length > 0 && (
        <div className="city-stage-overlay city-pulse-layer" aria-hidden="true">
          {stage.motion.money.map(({ amount, seat }, index) => (
            <span
              className="city-money-pulse"
              key={seat}
              data-positive={amount > 0}
              style={{ "--pulse-lane": index, "--pulse-seat": seatProfile(seat).color } as CSSProperties}
            >
              <MascotPawn seat={seat} size="pulse" />
              <Coins size={16} /> {amount > 0 ? "+" : "−"}
              {money(Math.abs(amount))}
            </span>
          ))}
        </div>
      )}

      {stage?.phase === "card" && <CardOverlay key={stage.version} stage={stage} dismiss={dismiss} />}
    </div>
  );
}

function CardOverlay({ stage, dismiss }: { stage: Stage; dismiss: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const node = dialog.current;
    if (!node) return;
    node.showModal();
    const anchor = node.closest(".city-board");
    const place = () => {
      const board = anchor?.getBoundingClientRect();
      const bounds = node.getBoundingClientRect();
      const fit = (center: number, size: number, viewport: number) => {
        const inset = Math.min(size / 2 + 8, viewport / 2);
        return Math.min(viewport - inset, Math.max(inset, center));
      };
      if (!board) return;
      node.style.setProperty("--city-card-x", `${fit(board.left + board.width / 2, bounds.width, window.innerWidth)}px`);
      node.style.setProperty("--city-card-y", `${fit(board.top + board.height / 2, bounds.height, window.innerHeight)}px`);
    };
    place();
    node.querySelector("button")?.focus({ preventScroll: true });
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("resize", place);
      if (node.open) node.close();
    };
  }, []);

  const drawn = stage.motion.drawn;
  if (!drawn) return null;
  const card = cityCards[drawn.deck][drawn.index];

  const details = (
    <div className="pm-card-stage" data-deck={drawn.deck}>
      <div className="pm-card-rays" aria-hidden="true" />
      <div className="pm-flip-scene">
        <div className="pm-flip-inner" data-deck={drawn.deck}>
          <div className="pm-flip-back" aria-hidden="true">
            <div className="pm-flip-back-crest">
              <Sparkles size={26} />
              <span>PHỐ MÈO</span>
              <small>{deckTitles[drawn.deck]}</small>
            </div>
          </div>
          <article className="pm-flip-front city-reveal-card" data-deck={drawn.deck}>
            <div className="city-card-art" aria-hidden="true" />
            <div className="city-card-copy">
              <p className="city-card-kicker">
                <Sparkles size={14} aria-hidden="true" /> {deckTitles[drawn.deck]}
              </p>
              <h2>{card.title}</h2>
              <p>{card.description}</p>
              {stage.confirm && (
                <Button onClick={dismiss}>
                  Tiếp tục <ArrowRight size={16} aria-hidden="true" />
                </Button>
              )}
            </div>
          </article>
        </div>
      </div>
    </div>
  );

  return stage.confirm ? (
    <dialog
      className="city-card-overlay"
      data-confirm="true"
      ref={dialog}
      aria-label={card.title}
      onCancel={event => {
        event.preventDefault();
        dismiss();
      }}
    >
      {details}
    </dialog>
  ) : (
    <div className="city-stage-overlay city-card-overlay" role="status">
      {details}
    </div>
  );
}

function afterCard(stage: Stage): Stage {
  return { ...stage, phase: !stage.reduced && stage.motion.steps.length ? "walk" : "cash", confirm: false };
}

function stageDelay(stage: Stage) {
  if (stage.phase === "roll") return 920;
  if (stage.phase === "walk") return stage.step === stage.motion.steps.length - 1 ? 170 : 115;
  if (stage.phase === "card") return 1_650;
  return stage.reduced ? 680 : 1_380;
}

function PlayerName({ player }: { player: CityPlayer }) {
  return player.bot ? <span>{player.name}</span> : <MemberName memberId={player.id} name={player.name} />;
}

function CreditsSettlementCard({ room, memberId }: { room: Room; memberId: string }) {
  const settlement = room.settlement;
  const potCents = settlement?.potCents ?? room.potCents ?? 0;
  if (!settlement && potCents <= 0) return null;
  const winner = settlement?.winnerId ? room.players.find(p => p.id === settlement.winnerId) : undefined;
  const myDelta = settlement?.walletChanges?.[memberId];
  const loanRepay = settlement?.winnerLoanRepaymentCents ?? 0;
  const deltaTone = myDelta === undefined ? undefined : myDelta > 0 ? "gain" : myDelta < 0 ? "loss" : "flat";

  return (
    <section className="pm-settlement" aria-label="Quyết toán Credits">
      <div className="pm-settlement-head">
        <span className="pm-settlement-badge">
          {settlement?.refunded ? <Coins size={15} /> : <Crown size={15} />}
          {settlement?.refunded ? "Hoàn trả Credits" : "Quyết toán Credits"}
        </span>
        {winner && !settlement?.refunded && (
          <strong className="pm-settlement-winner">
            <PlayerName player={winner} /> thắng trọn pot!
          </strong>
        )}
      </div>
      <dl className="pm-settlement-grid">
        {(room.stake ?? 0) > 0 && (
          <div>
            <dt>Mức cược mỗi người</dt>
            <dd>{money(room.stake!)} credits</dd>
          </div>
        )}
        <div>
          <dt>Tổng quỹ thưởng (Pot)</dt>
          <dd className="pm-settlement-pot">{formatCredits(potCents)} credits</dd>
        </div>
        {loanRepay > 0 && (
          <div>
            <dt>Tự trả nợ (50% lãi ròng)</dt>
            <dd className="pm-settlement-loan">−{formatCredits(loanRepay)} credits</dd>
          </div>
        )}
        {myDelta !== undefined && (
          <div className="pm-settlement-net" data-delta={deltaTone}>
            <dt>Biến động ví của bạn</dt>
            <dd>
              {myDelta > 0 ? `+${formatCredits(myDelta)}` : formatCredits(myDelta)} credits
            </dd>
          </div>
        )}
      </dl>
    </section>
  );
}

function RoomPlayers({ room, memberId, stage }: { room: Room; memberId: string; stage?: Stage }) {
  const finished = room.phase.kind === "finished";
  const players = finished ? cityRank(room) : room.players.map(item => ({ ...item, total: undefined }));
  return (
    <section className="city-panel city-players">
      <h2>
        {finished ? (
          <>
            <Trophy size={19} /> Bảng xếp hạng
          </>
        ) : (
          <>
            <Users size={19} /> Người chơi ({room.players.length}/{room.seats})
          </>
        )}
      </h2>
      <ul>
        {players.map((player, index) => {
          const seat = room.players.findIndex(item => item.id === player.id);
          const profile = seatProfile(seat);
          const oldCash = stage?.phase !== "cash" ? stage?.before.players.find(item => item.id === player.id)?.cash : undefined;
          const change = stage?.phase === "cash" ? stage.motion.money.find(item => item.seat === seat)?.amount : undefined;
          const ownedCount = cityOwned(room, player.id).length;
          return (
            <li
              key={player.id}
              data-current={(!finished && !player.out && room.phase.kind !== "waiting" && seat === room.turn) || undefined}
              data-winner={(finished && index === 0 && !player.out) || undefined}
              data-out={player.out || undefined}
              data-balance-change={change === undefined ? undefined : change > 0 ? "gain" : "loss"}
            >
              <MascotPawn seat={seat} size="panel" />
              <span className="city-player-meta">
                <strong>
                  <PlayerName player={player} />
                </strong>
                <small>
                  {profile.name} ·{" "}
                  {player.out
                    ? "Đã rời ván"
                    : player.bot
                      ? "Máy"
                      : player.id === memberId
                        ? "Bạn"
                        : player.id === room.host
                          ? "Chủ phòng"
                          : `${ownedCount} ô đất`}
                </small>
              </span>
              <span className="city-player-money">
                <strong>{money(player.total ?? oldCash ?? player.cash)}</strong>
                <small>{finished ? `Hạng #${index + 1}` : `${ownedCount} tài sản`}</small>
              </span>
            </li>
          );
        })}
        {room.phase.kind === "waiting" &&
          Array.from({ length: room.seats - room.players.length }, (_, index) => (
            <li className="city-empty-seat" key={index}>
              <Users size={16} /> Chỗ trống · Đang chờ thêm người
            </li>
          ))}
      </ul>
    </section>
  );
}

function TileDetails({
  tile,
  room,
  memberId,
  busy,
  send,
}: {
  tile: number;
  room: Room;
  memberId: string;
  busy: boolean;
  send: Send;
}) {
  const space = cityBoard[tile];
  const holding = room.holdings[tile];
  const player = room.players.find(item => item.id === memberId);
  const owner = room.players.find(item => item.id === holding?.owner);
  const ownerSeat = owner ? room.players.findIndex(item => item.id === owner.id) : -1;
  const ownTurn = room.players[room.turn]?.id === memberId && !player?.out;
  const phase = room.phase.kind;
  const manage = ownTurn && (phase === "roll" || phase === "end");
  const myProperty = owner?.id === memberId;
  const Icon = tileIcon[space.kind];
  const colors = districtFor(space);
  const prospects = room.players.filter(item => !item.out && !item.bot && item.id !== memberId && item.cash > 0);
  const canUpgrade =
    myProperty &&
    manage &&
    space.kind === "lot" &&
    !!player &&
    !!holding &&
    player.cash >= space.upgrade &&
    holding.level < cityUpgradeCap &&
    !room.built &&
    ((phase === "end" && player.position === tile) ||
      cityBoard.every(
        (cell, index) => cell.kind !== "lot" || cell.district !== space.district || room.holdings[index]?.owner === memberId,
      ));
  const label =
    space.kind === "lot"
      ? cityDistricts[space.district].name
      : space.kind === "transit"
        ? "Giao thông"
        : space.kind === "fee"
          ? "Phí thành phố"
          : space.kind === "park"
            ? "Điểm nghỉ"
            : space.kind === "start"
              ? "Điểm xuất phát"
              : "Ô rút thẻ";

  return (
    <section
      className="city-panel city-tile-detail"
      style={{ "--deed-accent": colors.color } as CSSProperties}
    >
      <div className="city-tile-heading">
        <span className="city-icon-chip">
          <Icon size={20} />
        </span>
        <div className="city-tile-heading-copy">
          <small>{label}</small>
          <h2>{space.name}</h2>
        </div>
        {holding?.level ? <HouseCluster level={holding.level} /> : null}
      </div>
      {cityIsProperty(space) ? (
        <>
          <dl className="city-facts">
            <div>
              <dt>Chủ sở hữu</dt>
              <dd className="city-fact-owner">
                {owner ? (
                  <>
                    <MascotPawn seat={ownerSeat} size="pulse" />
                    <PlayerName player={owner} />
                  </>
                ) : (
                  "Chưa có chủ"
                )}
              </dd>
            </div>
            <div>
              <dt>{owner ? "Tiền thuê" : "Giá mua"}</dt>
              <dd>{money(owner ? cityRent(room, tile) : space.price)}</dd>
            </div>
            {space.kind === "lot" && (
              <div>
                <dt>Cấp nhà</dt>
                <dd>
                  {holding?.level ?? 0}/{cityUpgradeCap} tầng
                </dd>
              </div>
            )}
          </dl>
          {myProperty && (manage || (ownTurn && phase === "debt")) && (
            <div className="city-buttons">
              {canUpgrade && space.kind === "lot" && (
                <Button disabled={busy} onClick={() => send("upgrade", { tile })}>
                  Xây thêm tầng · {money(space.upgrade)}
                </Button>
              )}
              <Button variant="secondary" disabled={busy} onClick={() => send("sell", { tile })}>
                Bán về quỹ · {money(citySellPrice(room, tile))}
              </Button>
            </div>
          )}
          {myProperty && manage && prospects.length > 0 && (
            <details className="city-offer-form">
              <summary>Chào bán cho người chơi</summary>
              <form
                onSubmit={event => {
                  event.preventDefault();
                  const data = new FormData(event.currentTarget);
                  void send("offer", { tile, target: data.get("buyer"), amount: Number(data.get("price")) });
                }}
              >
                <Field label="Người nhận">
                  <select name="buyer" required>
                    {prospects.map(item => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Giá chào bán">
                  <input name="price" type="number" inputMode="numeric" min={1} step={1} required defaultValue={space.price} />
                </Field>
                <Button type="submit" disabled={busy}>
                  Gửi chào bán
                </Button>
              </form>
            </details>
          )}
        </>
      ) : (
        <p>
          {space.kind === "start"
            ? `Nhận ${citySalary} tiền phố khi đi qua hoặc dừng ở đây`
            : space.kind === "park"
              ? `Dừng chân thư giãn và nhận ${space.amount} tiền phố`
              : space.kind === "fee"
                ? `Đóng ${space.amount} tiền phố cho quỹ khu phố`
                : `Lật một thẻ ${deckTitles[space.kind]} đầy bất ngờ`}
        </p>
      )}
    </section>
  );
}

function AuctionBidForm({
  tile,
  minBid,
  maxBid,
  available,
  send,
}: {
  tile: number;
  minBid: number;
  maxBid: number;
  available: boolean;
  send: Send;
}) {
  const [bid, setBid] = useState(String(minBid));
  const current = Number(bid);
  const numeric = Number.isSafeInteger(current) && current >= minBid ? current : minBid;
  const bump = (delta: number) => setBid(String(Math.min(maxBid, numeric + delta)));
  return (
    <form
      className="city-bid"
      onSubmit={event => {
        event.preventDefault();
        const amount = Number(bid);
        if (Number.isSafeInteger(amount) && amount >= minBid && amount <= maxBid) void send("bid", { tile, amount });
      }}
    >
      <Field label="Giá kín">
        <input
          type="number"
          inputMode="numeric"
          name="bid"
          required
          step={1}
          min={minBid}
          max={maxBid}
          value={bid}
          onChange={event => setBid(event.currentTarget.value)}
        />
      </Field>
      <div className="casino-quick-bets" aria-label="Tăng nhanh giá đấu">
        <button type="button" disabled={!available} onClick={() => setBid(String(minBid))}>
          Giá mở ({money(minBid)})
        </button>
        {[10, 25, 50].map(step => (
          <button key={step} type="button" disabled={!available || numeric + step > maxBid} onClick={() => bump(step)}>
            +{step}
          </button>
        ))}
        <button type="button" disabled={!available} onClick={() => setBid(String(maxBid))}>
          Tối đa
        </button>
      </div>
      <div className="city-buttons">
        <Button type="submit" disabled={!available}>
          <Gavel size={16} /> Gửi giá
        </Button>
        <Button variant="secondary" disabled={!available} onClick={() => send("bid", { tile, amount: 0 })}>
          Bỏ qua
        </Button>
      </div>
    </form>
  );
}

function TurnControls({
  room,
  memberId,
  busy,
  animating,
  send,
  onSelect,
}: {
  room: Room;
  memberId: string;
  busy: boolean;
  animating: boolean;
  send: Send;
  onSelect: (tile: number) => void;
}) {
  const phase = room.phase;
  const current = room.players[room.turn];
  const me = room.players.find(player => player.id === memberId);
  const own = current?.id === memberId && !me?.out;
  const [seconds, setSeconds] = useState(() => Date.now());
  useEffect(() => {
    if (!room.deadline) return;
    const timer = window.setInterval(() => setSeconds(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [room.deadline]);
  const remaining = Math.max(0, Math.min(65, Math.ceil((room.deadline - seconds) / 1_000)));
  const property = "tile" in phase ? cityBoard[phase.tile] : null;
  const headline =
    phase.kind === "waiting"
      ? "Chuẩn bị vào bàn"
      : phase.kind === "finished"
        ? "Ván đấu đã hoàn tất"
        : phase.kind === "auction"
          ? `Đấu giá ${property?.name}`
          : phase.kind === "offer"
            ? "Đề nghị giao dịch"
            : own
              ? "Lượt của bạn"
              : `Lượt của ${current?.name ?? "người chơi"}`;
  const available = !busy && !animating && remaining > 0;
  const roomStake = room.stake ?? 0;
  const livePotCents = room.potCents ?? (roomStake > 0 ? roomStake * room.players.length * 100 : 0);

  return (
    <section className="city-panel city-turn" data-phase={phase.kind} data-own={own || undefined}>
      <div className="city-turn-heading">
        <div>
          <p>
            VÒNG {Math.min(room.round, cityRounds)} / {cityRounds}
          </p>
          <h2>{headline}</h2>
        </div>
        {room.deadline > 0 && (
          <span className="city-time" data-urgent={remaining <= 8 || undefined} aria-label={`Còn ${remaining} giây`}>
            {remaining}s
          </span>
        )}
      </div>

      {room.deadline > 0 && (
        <div className="city-time-meter" aria-hidden="true">
          <i
            style={{
              width: `${Math.min(
                100,
                (remaining * 100) / (phase.kind === "auction" || phase.kind === "offer" ? 20 : current?.bot ? 1 : 65),
              )}%`,
            }}
          />
        </div>
      )}

      {roomStake > 0 && phase.kind !== "finished" && (
        <div className="pm-pot-strip" data-locked={phase.kind !== "waiting" || undefined}>
          <span className="pm-pot-label">
            {phase.kind === "waiting" ? <Coins size={15} /> : <Lock size={14} />}
            {phase.kind === "waiting" ? "Quỹ thưởng dự kiến" : "Quỹ thưởng (Pot)"}
          </span>
          <strong>{formatCredits(livePotCents)} credits</strong>
          <small>{phase.kind === "waiting" ? `${money(roomStake)}/người · Chưa trừ` : "Đã khóa cược · Hạng #1 ăn 100%"}</small>
        </div>
      )}

      {animating && (
        <p className="city-motion-status" role="status">
          <Sparkles size={15} aria-hidden="true" /> Đang diễn ra trên bàn Phố Mèo…
        </p>
      )}

      {room.dice && !animating && <Dice dice={room.dice} pulse={`${room.round}:${room.turn}:${room.dice.join("")}`} />}

      {room.drawn && !animating && (
        <article className="city-card-drawn" data-deck={room.drawn.deck}>
          <small>{deckTitles[room.drawn.deck]}</small>
          <strong>{cityCards[room.drawn.deck][room.drawn.index].title}</strong>
          <p>{cityCards[room.drawn.deck][room.drawn.index].description}</p>
        </article>
      )}

      {phase.kind === "waiting" ? (
        <div className="city-wait-box">
          {roomStake > 0 && (
            <p className="pm-stake-note">
              Bàn cược <strong>{money(roomStake)} credits/người</strong>. Credits chỉ bị trừ khi chủ phòng bấm Bắt đầu ván.
            </p>
          )}
          <div className="city-buttons">
            {room.host === memberId ? (
              <Button disabled={busy || room.players.length < 2} onClick={() => send("start")}>
                <Dice5 size={17} /> Bắt đầu ván{roomStake > 0 ? ` · Cược ${money(roomStake)}` : ""}
              </Button>
            ) : (
              <p>Chờ chủ phòng bắt đầu ván</p>
            )}
            {room.players.length < 2 && <small>Cần ít nhất 2 người chơi để bắt đầu</small>}
          </div>
        </div>
      ) : phase.kind === "finished" ? (
        <div className="pm-finish-summary">
          <p className="pm-finish-lead">
            <Trophy size={16} aria-hidden="true" />
            <span>
              <strong>{cityRank(room)[0]?.name}</strong> đứng đầu về tổng tài sản Phố Mèo!
            </span>
          </p>
          <CreditsSettlementCard room={room} memberId={memberId} />
        </div>
      ) : phase.kind === "auction" && property && cityIsProperty(property) ? (
        <>
          <p>
            Giá mở <strong>{money(cityAuctionMin(property))}</strong>. Mỗi người gửi một mức giá kín — cao nhất thắng.
          </p>
          {phase.myBid !== undefined ? (
            <p role="status">{phase.myBid ? `Đã gửi giá ${money(phase.myBid)}` : "Đã bỏ qua"} · Chờ kết quả</p>
          ) : me && !me.out && me.cash >= cityAuctionMin(property) ? (
            <AuctionBidForm
              key={phase.tile}
              tile={phase.tile}
              minBid={cityAuctionMin(property)}
              maxBid={me.cash}
              available={available}
              send={send}
            />
          ) : (
            <p>Chờ những người đủ tiền gửi giá</p>
          )}
        </>
      ) : phase.kind === "offer" ? (
        <>
          <p>
            {current?.name} chào bán <strong>{property?.name}</strong> với giá <strong>{money(phase.price)}</strong>
          </p>
          {phase.to === memberId && (
            <div className="city-buttons">
              <Button disabled={!available || (me?.cash ?? 0) < phase.price} onClick={() => send("answer", { accept: true })}>
                Đồng ý
              </Button>
              <Button variant="secondary" disabled={!available} onClick={() => send("answer", { accept: false })}>
                Từ chối
              </Button>
            </div>
          )}
        </>
      ) : !own ? (
        <p>Đang chờ người chơi hoàn thành lượt</p>
      ) : phase.kind === "roll" ? (
        <Button className="pm-roll-cta" disabled={!available} onClick={() => send("roll")}>
          <Dice5 size={18} /> Tung xúc xắc
        </Button>
      ) : phase.kind === "card" ? (
        <Button className="pm-roll-cta" disabled={!available} onClick={() => send("reveal")}>
          <Sparkles size={18} /> Lật thẻ {deckTitles[phase.deck]}
        </Button>
      ) : phase.kind === "buy" && property && cityIsProperty(property) ? (
        <>
          <p>
            Bạn vừa dừng tại <strong>{property.name}</strong>
          </p>
          <div className="city-buttons">
            <Button disabled={!available || (me?.cash ?? 0) < property.price} onClick={() => send("buy")}>
              Mua · {money(property.price)}
            </Button>
            <Button variant="secondary" disabled={!available} onClick={() => send("decline")}>
              Đưa ra đấu giá
            </Button>
          </div>
        </>
      ) : phase.kind === "debt" ? (
        <>
          <p>
            Cần trả <strong>{money(phase.amount)}</strong> · Đang có <strong>{money(me?.cash ?? 0)}</strong>
          </p>
          <div className="city-buttons">
            {cityOwned(room, memberId).map(tile => (
              <Button key={tile} variant="secondary" onClick={() => onSelect(tile)}>
                {cityBoard[tile].name}
              </Button>
            ))}
            {cityOwned(room, memberId).length === 0 && (
              <Button variant="danger" disabled={!available} onClick={() => send("bankrupt")}>
                Xác nhận phá sản
              </Button>
            )}
          </div>
        </>
      ) : phase.kind === "end" ? (
        <Button disabled={!available} onClick={() => send("end")}>
          Kết thúc lượt <ArrowRight size={17} />
        </Button>
      ) : null}
    </section>
  );
}

function Guide({ close }: { close: () => void }) {
  return (
    <Dialog title="Cách chơi Phố Mèo Tỷ Phú" onClose={close} wide className="city-guide">
      <ol className="city-rule-list">
        <li>
          <strong>Vào bàn &amp; Mức cược Credits</strong>
          <p>
            Chơi tập với máy (miễn phí) hoặc mở phòng 2–4 người chọn chế độ Chơi vui (0 credits) hay cược Credits. Credits chỉ
            bị trừ khi chủ phòng bấm Bắt đầu ván. Người xếp hạng #1 chung cuộc nhận 100% quỹ thưởng!
          </p>
        </li>
        <li>
          <strong>Đi và mua phố</strong>
          <p>
            Mỗi lượt tung hai xúc xắc 3D, mỗi người có một linh vật riêng (Mèo Hồng, Cáo Xanh, Thỏ Tím, Gấu Ngọc) và bắt đầu
            với {money(cityStartingCash)} tiền phố. Qua Cổng Phố nhận {citySalary}. Ô trống có thể mua ngay hoặc mở đấu giá kín.
          </p>
        </li>
        <li>
          <strong>Xây nhà và thu thuê</strong>
          <p>
            Dừng ở lô của mình hoặc sở hữu đủ khu để xây thêm một tầng mỗi lượt (tối đa {cityUpgradeCap} tầng). Khu hoàn chỉnh
            tăng gấp đôi tiền thuê lô trống; có cả Ga Xe Điện và Bến Phà thì mỗi nơi thu gấp đôi.
          </p>
        </li>
        <li>
          <strong>Giao dịch &amp; Xử lý nợ</strong>
          <p>
            Trong lượt có thể chào bán tài sản cho người chơi khác hoặc bán về quỹ với 60% giá trị. Nếu không đủ tiền trả phí
            hoặc tiền thuê, hãy bán tài sản để thanh toán.
          </p>
        </li>
        <li>
          <strong>Về đích</strong>
          <p>
            Chơi đủ {cityRounds} vòng hoặc tới khi chỉ còn một người. Xếp hạng theo tiền mặt cộng giá trị đất và số tầng nhà đã
            xây. Nếu bằng tổng, người nhiều tiền mặt hơn đứng trước.
          </p>
        </li>
      </ol>
      <details className="city-gallery">
        <summary>Xem 16 thẻ Tin Phố &amp; Phố Mình</summary>
        {Object.entries(cityCards).map(([deck, cards]) => (
          <section key={deck}>
            <h3>{deck === "news" ? "Tin Phố" : "Phố Mình"}</h3>
            <div className="city-gallery-grid">
              {cards.map(card => (
                <article className="city-card-drawn" data-deck={deck} key={card.title}>
                  <strong>{card.title}</strong>
                  <p>{card.description}</p>
                </article>
              ))}
            </div>
          </section>
        ))}
      </details>
    </Dialog>
  );
}

export default function NhipPho({ memberId, focusRoomId }: { memberId: string; focusRoomId?: string }) {
  const { enabled: soundEnabled, toggle: toggleSound, play, unlock } = useGameSound();
  const [view, setView] = useState<Snapshot>();
  const [stage, setStage] = useState<Stage>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState(() => {
    const invite =
      focusRoomId?.toUpperCase() ??
      (typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("phong")?.toUpperCase() : undefined);
    return invite && invitePattern.test(invite) ? invite : "";
  });
  const [trackedInvite, setTrackedInvite] = useState(() => focusRoomId?.toUpperCase());
  const [clock, setClock] = useState(() => Date.now());
  const [seats, setSeats] = useState(4);
  const [stakeInput, setStakeInput] = useState("0");
  const [guide, setGuide] = useState(false);
  const [create, setCreate] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [tile, setTile] = useState<number>();
  const scene = useRef<HTMLDivElement>(null);
  const returnToTurn = useRef(false);
  const latest = useRef<Snapshot>(undefined);
  const inFlight = useRef(false);
  const read = useRef(0);
  const room = view?.room;
  const requestedRoomId = focusRoomId?.toUpperCase();
  if (requestedRoomId !== trackedInvite) {
    setTrackedInvite(requestedRoomId);
    if (requestedRoomId && invitePattern.test(requestedRoomId)) setCode(requestedRoomId);
  }
  const hasDeadline = Boolean(room?.deadline);
  const roomAnchor = useGameRoomFocus(requestedRoomId ? (room?.id ?? requestedRoomId) : undefined);
  const chosenRoomUnavailable = !!requestedRoomId && !!view && !view.open.some(item => item.id === requestedRoomId);
  const viewerSeat = room?.players.findIndex(player => player.id === memberId);
  const animating = !!stage && stage.phase !== "cash";
  const balanceCents = view?.balanceCents;
  const maxStake = view?.maxStake ?? Math.floor((balanceCents ?? 0) / 100);
  const cupidPartnerId = view?.cupidPartnerId;
  const parsedStake = /^\d+$/.test(stakeInput.trim()) ? Number(stakeInput.trim()) : 0;
  const stakeValid = /^\d+$/.test(stakeInput.trim()) && Number.isSafeInteger(parsedStake) && parsedStake >= 0 && parsedStake <= maxStake;

  useEffect(() => {
    if (!stage) return;
    if (stage.phase === "roll") play("dice");
    else if (stage.phase === "walk") play("step");
    else if (stage.phase === "card") play("card");
    else if (stage.motion.money.length) {
      const delta =
        stage.motion.money.find(item => item.seat === viewerSeat) ??
        stage.motion.money.find(item => item.seat === stage.motion.seat) ??
        stage.motion.money[0];
      play(delta.amount > 0 ? "gain" : "loss");
    } else if (stage.reduced && stage.motion.kind === "roll") play("dice");
  }, [stage, play, viewerSeat]);

  const accept = useCallback(
    (incoming: Snapshot, action?: string) => {
      const before = latest.current?.room;
      const after = incoming.room;
      if (before && after?.id === before.id && after.version < before.version) return;
      latest.current = incoming;
      setView(incoming);
      if (!before || !after || before.id !== after.id) {
        setStage(undefined);
        return;
      }
      if (before.version === after.version) return;
      const motion = cityMotion(before, after);
      if (!motion) {
        if (before.turn !== after.turn || before.round !== after.round || after.phase.kind === "finished") setStage(undefined);
        return;
      }
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const actor = after.players[motion.seat];
      const origin = before.players.find(player => player.id === actor?.id)?.position ?? motion.destination;
      const phase =
        motion.kind === "card"
          ? "card"
          : reduced
            ? "cash"
            : motion.kind === "roll"
              ? "roll"
              : motion.steps.length
                ? "walk"
                : "cash";
      if (motion.kind !== "change") setTile(undefined);
      setStage({
        version: after.version,
        motion,
        origin,
        before,
        step: 0,
        phase,
        reduced,
        confirm: phase === "card" && action === "reveal" && actor?.id === memberId,
      });
    },
    [memberId],
  );

  useEffect(() => {
    if (!stage || (stage.phase === "card" && stage.confirm)) return;
    const timer = window.setTimeout(
      () =>
        setStage(current => {
          if (current !== stage) return current;
          if (stage.phase === "card") return afterCard(stage);
          if (stage.phase === "roll") return { ...stage, phase: stage.motion.steps.length ? "walk" : "cash" };
          if (stage.phase === "walk")
            return stage.step + 1 < stage.motion.steps.length ? { ...stage, step: stage.step + 1 } : { ...stage, phase: "cash" };
          return undefined;
        }),
      stageDelay(stage),
    );
    return () => window.clearTimeout(timer);
  }, [stage]);

  const dismissCard = () => {
    returnToTurn.current = !!stage?.confirm;
    setStage(current => (current?.phase === "card" ? afterCard(current) : current));
  };

  useEffect(() => {
    if (animating || !returnToTurn.current) return;
    returnToTurn.current = false;
    scene.current?.parentElement?.querySelector<HTMLButtonElement>(".city-turn button:not([disabled])")?.focus({ preventScroll: true });
  }, [animating]);

  const reload = useCallback(
    async (signal?: AbortSignal, interactive = false) => {
      const version = ++read.current;
      try {
        const response = await fetch(endpoint, { cache: "no-store", signal });
        const data = (await response.json()) as Snapshot & { error?: string };
        if (!response.ok) throw new Error(data.error || "Chưa tải được bàn cờ");
        if (!inFlight.current && !signal?.aborted && version === read.current) {
          accept(data);
          if (interactive) setError("");
        }
      } catch (failure) {
        if (interactive && !signal?.aborted) setError(failure instanceof Error ? failure.message : "Chưa tải được bàn cờ");
      }
    },
    [accept],
  );

  useEffect(() => {
    const controller = new AbortController();
    async function initialLoad() {
      await reload(controller.signal, true);
    }
    void initialLoad();
    return () => controller.abort();
  }, [reload]);

  useEffect(() => {
    if (!hasDeadline) return;
    const timer = window.setInterval(() => setClock(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [hasDeadline]);

  const holdPolling = animating && !stage?.confirm;
  useEffect(() => {
    if (holdPolling) return;
    const interval = window.setInterval(() => {
      if (!document.hidden && !inFlight.current) void reload();
    }, hasDeadline ? 1_300 : 4_000);
    const focus = () => {
      if (!inFlight.current) void reload();
    };
    window.addEventListener("focus", focus);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", focus);
    };
  }, [reload, hasDeadline, holdPolling]);

  const send: Send = async (kind, args) => {
    if (inFlight.current || (animating && kind !== "leave")) return false;
    unlock();
    inFlight.current = true;
    read.current++;
    setBusy(true);
    setError("");
    let retry = false;
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, id: room?.id, version: room?.version, ...args }),
      });
      const data = (await response.json()) as Snapshot & { error?: string };
      if (!response.ok) {
        retry = response.status === 409;
        throw new Error(data.error || "Chưa lưu được lượt chơi");
      }
      accept(data, kind);
      if (kind === "roll" || kind === "reveal" || kind === "create" || kind === "join") setTile(undefined);
      if (kind === "roll" && scene.current) {
        const rect = scene.current.getBoundingClientRect();
        if (rect.top < 0 || rect.bottom > window.innerHeight) {
          const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          scene.current.scrollIntoView({ block: "nearest", behavior: reduce ? "instant" : "smooth" });
        }
      }
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Chưa lưu được lượt chơi");
      return false;
    } finally {
      setBusy(false);
      inFlight.current = false;
      if (retry) void reload();
    }
  };

  const join = (event: FormEvent) => {
    event.preventDefault();
    if (invitePattern.test(code)) void send("join", { id: code });
  };

  const openCreateDialog = () => {
    setError("");
    setStakeInput(current => {
      const value = /^\d+$/.test(current.trim()) ? Number(current.trim()) : 0;
      return value > maxStake ? "0" : String(value);
    });
    setCreate(true);
  };

  const chosen = tile ?? room?.players[room.turn]?.position ?? 0;
  const canUseBoard = room?.players[room.turn]?.id === memberId && !animating && !busy && room.deadline > clock;
  const leave = async () => {
    if (await send("leave")) setLeaving(false);
  };
  const SoundIcon = soundEnabled ? Volume2 : VolumeX;
  const roomStake = room?.stake ?? 0;
  const roomPotCents = room?.potCents ?? (roomStake > 0 ? roomStake * (room?.players.length ?? 0) * 100 : 0);

  return (
    <section className="city-game" aria-label="Phố Mèo Tỷ Phú">
      {!room ? (
        <>
          <header className="city-lobby-bar">
            <div className="city-lobby-brand">
              <span className="city-lobby-eyebrow">
                <Crown size={13} aria-hidden="true" /> VIP CASINO BOARD GAME
              </span>
              <strong className="city-lobby-title">Phố Mèo Tỷ Phú</strong>
            </div>
            {balanceCents !== undefined && (
              <div className="games-wallet" data-city-balance={balanceCents}>
                <Coins size={19} aria-hidden="true" />
                <div>
                  <span>Số dư credits</span>
                  <strong>{formatCredits(balanceCents)}</strong>
                </div>
              </div>
            )}
          </header>

          <header className="city-hero">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={coverArt}
              width={1408}
              height={768}
              alt="Mô hình Phố Mèo Tỷ Phú với các chú mèo cầm xu vàng, tàu điện và hồ sen đèn lồng"
            />
            <div className="city-hero-copy">
              <p>
                <Sparkles size={14} aria-hidden="true" /> CỜ TỶ PHÚ 3D · PHỐ MÈO
              </p>
              <h1>Phố Mèo Tỷ Phú</h1>
              <p>
                Tung xúc xắc 3D, dẫn linh vật dạo phố đèn lồng, xây nhà đẹp, đấu giá kín và tranh quỹ thưởng Credits cùng
                đồng đội trên bàn 24 ô!
              </p>
              <div className="city-mascot-strip" aria-hidden="true">
                {seatProfiles.map((profile, idx) => (
                  <span key={profile.id} className="city-mascot-chip">
                    <MascotPawn seat={idx} size="pulse" />
                    <span>{profile.name}</span>
                  </span>
                ))}
              </div>
              <div className="city-buttons">
                <Button disabled={busy || !view} onClick={() => send("create", { seats: 2, solo: true, stake: 0 })}>
                  <Dice5 size={17} /> Chơi với máy
                </Button>
                <Button variant="secondary" disabled={busy || !view} onClick={openCreateDialog}>
                  <Users size={17} /> Tạo phòng
                </Button>
                <button className="city-guide-link" type="button" onClick={() => setGuide(true)}>
                  <BookOpen size={17} /> Luật chơi
                </button>
                <button className="city-guide-link" type="button" onClick={toggleSound} aria-pressed={soundEnabled}>
                  <SoundIcon size={17} /> {soundEnabled ? "Âm thanh" : "Đã tắt"}
                </button>
              </div>
            </div>
          </header>

          {cupidPartnerId && (
            <p className="pm-cupid-banner" role="status">
              <Heart size={15} aria-hidden="true" />
              <span>
                Ví Credits đang liên kết Cupid cùng <MemberName memberId={cupidPartnerId} /> — số dư được dùng chung cho mọi bàn
                cược Phố Mèo.
              </span>
            </p>
          )}

          {error && (
            <p className="city-error" role="alert">
              {error}{" "}
              {!view && (
                <button type="button" onClick={() => reload(undefined, true)}>
                  Thử lại
                </button>
              )}
            </p>
          )}

          <section className="city-panel city-lobby">
            <div>
              <h2>Phòng Phố Mèo đang mở</h2>
              {chosenRoomUnavailable && (
                <p className="games-note" role="status">
                  Phòng đã chọn vừa đóng hoặc bắt đầu ván
                </p>
              )}
              {view?.open.length ? (
                <ul>
                  {view.open.map(item => {
                    const itemStake = item.stake ?? 0;
                    const cantAfford = itemStake > 0 && maxStake < itemStake;
                    return (
                      <li key={item.id} {...roomAnchor(item.id)}>
                        <span className="city-room-row-info">
                          <strong>
                            <MapPin size={15} /> Bàn của {item.host}
                          </strong>
                          <small>
                            Mã {item.id} · {item.count}/{item.seats} người
                          </small>
                          <span className="pm-room-stake-pill" data-wager={itemStake > 0 || undefined}>
                            {itemStake > 0 ? (
                              <>
                                <Coins size={12} aria-hidden="true" /> Cược {money(itemStake)} credits
                              </>
                            ) : (
                              "Chơi vui · Miễn phí"
                            )}
                          </span>
                        </span>
                        <Button
                          variant="secondary"
                          disabled={busy || cantAfford}
                          onClick={() => send("join", { id: item.id })}
                        >
                          {cantAfford ? "Thiếu credits" : "Vào phòng"}
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <Empty title={view ? "Chưa có phòng Phố Mèo đang mở" : "Đang tải danh sách phòng"} />
              )}
            </div>
            <form className="city-join" onSubmit={join}>
              <Field label="Mã phòng">
                <input
                  value={code}
                  onChange={event => setCode(event.currentTarget.value.toUpperCase())}
                  placeholder="6 ký tự"
                  maxLength={6}
                  spellCheck={false}
                  autoCapitalize="characters"
                />
              </Field>
              <Button type="submit" disabled={!invitePattern.test(code) || busy}>
                Vào phòng <ArrowRight size={16} />
              </Button>
            </form>
          </section>
        </>
      ) : (
        <>
          <header className="city-table-header" {...roomAnchor(room.id)}>
            <div className="city-table-title">
              <p>
                <Landmark size={14} /> CỜ TỶ PHÚ 3D
              </p>
              <h1>Phố Mèo Tỷ Phú</h1>
              {roomStake > 0 && (
                <span className="pm-header-pot" data-locked={room.phase.kind !== "waiting" || undefined}>
                  <Coins size={14} aria-hidden="true" />
                  {room.phase.kind === "waiting"
                    ? `Cược ${money(roomStake)} cr`
                    : `Pot ${formatCredits(roomPotCents)} cr`}
                </span>
              )}
            </div>
            {room.phase.kind === "waiting" && (
              <div className="city-inline-key">
                <span>Mã bàn</span>
                <strong>{room.id}</strong>
                <Button
                  variant="secondary"
                  onClick={async () => {
                    const link = new URL("/", window.location.origin);
                    link.searchParams.set("game", "nhip-pho");
                    link.searchParams.set("phong", room.id);
                    try {
                      await navigator.clipboard.writeText(link.toString());
                      setCopied(true);
                    } catch {
                      setCopied(false);
                      setError(`Chưa sao chép được. Bạn có thể gửi mã phòng ${room.id}`);
                    }
                  }}
                >
                  <Copy size={15} /> {copied ? "Đã chép link" : "Mời qua link"}
                </Button>
              </div>
            )}
            <div className="city-table-actions">
              {balanceCents !== undefined && (
                <div className="games-wallet city-header-wallet" data-city-balance={balanceCents}>
                  <Coins size={17} aria-hidden="true" />
                  <div>
                    <span>Số dư</span>
                    <strong>{formatCredits(balanceCents)}</strong>
                  </div>
                </div>
              )}
              <div className="city-buttons">
                <Button variant="secondary" onClick={() => setGuide(true)}>
                  <BookOpen size={16} /> Luật chơi
                </Button>
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() => (room.phase.kind === "finished" ? leave() : setLeaving(true))}
                >
                  {room.phase.kind === "finished" ? "Về sảnh" : "Rời phòng"}
                </Button>
              </div>
            </div>
          </header>

          {requestedRoomId && room.id !== requestedRoomId && (
            <p className="games-note" role="status">
              {chosenRoomUnavailable
                ? "Phòng đã chọn vừa đóng hoặc bắt đầu ván. Bạn đang ở bàn của mình"
                : "Bạn đang ở phòng khác. Rời phòng này để vào phòng đã chọn"}
            </p>
          )}
          {error && (
            <p className="city-error" role="alert">
              {error}
            </p>
          )}

          <div className="city-table game-active-stage">
            <div className="city-scene" ref={scene} data-motion={stage?.phase} aria-busy={animating}>
              <CityBoard
                room={room}
                selected={chosen}
                onSelect={setTile}
                stage={stage}
                dismiss={dismissCard}
                reveal={
                  canUseBoard
                    ? () => {
                        void send("reveal");
                      }
                    : undefined
                }
                roll={
                  canUseBoard
                    ? () => {
                        void send("roll");
                      }
                    : undefined
                }
              />
            </div>
            <TurnControls
              room={room}
              memberId={memberId}
              busy={busy}
              animating={animating}
              send={send}
              onSelect={setTile}
            />
            <TileDetails key={chosen} tile={chosen} room={room} memberId={memberId} busy={busy || animating} send={send} />
            <RoomPlayers room={room} memberId={memberId} stage={stage} />
            <details className="city-panel city-log" open>
              <summary>Diễn biến Phố Mèo</summary>
              {room.log.length ? (
                <ol>
                  {room.log.map((line, index) => (
                    <li key={index}>{line}</li>
                  ))}
                </ol>
              ) : (
                <p>Ván chưa bắt đầu</p>
              )}
            </details>
          </div>
        </>
      )}

      {guide && <Guide close={() => setGuide(false)} />}

      {create && (
        <Dialog title="Tạo phòng Phố Mèo Tỷ Phú" onClose={() => setCreate(false)} busy={busy}>
          <form
            className="pm-create-form"
            onSubmit={async event => {
              event.preventDefault();
              if (!stakeValid) {
                setError(`Mức cược cần là số nguyên từ 0 đến ${money(maxStake)} credits`);
                return;
              }
              if (await send("create", { seats, solo: false, stake: parsedStake })) setCreate(false);
            }}
          >
            <Field label="Số chỗ">
              <select value={seats} onChange={event => setSeats(Number(event.currentTarget.value))}>
                {[2, 3, 4].map(n => (
                  <option value={n} key={n}>
                    {n} người
                  </option>
                ))}
              </select>
            </Field>

            <div className="pm-stake-picker">
              <div className="pm-stake-picker-head">
                <label htmlFor="pm-stake-input">Mức cược Credits mỗi người</label>
                {balanceCents !== undefined && (
                  <small>Khả dụng: {formatCredits(balanceCents)} cr</small>
                )}
              </div>
              <div className="casino-quick-bets" role="group" aria-label="Chọn nhanh mức cược Credits">
                {stakePresets.map(preset => (
                  <button
                    key={preset}
                    type="button"
                    aria-pressed={stakeValid && parsedStake === preset}
                    disabled={preset > maxStake}
                    onClick={() => {
                      setStakeInput(String(preset));
                      setError("");
                    }}
                  >
                    {preset === 0 ? "Chơi vui · 0" : money(preset)}
                  </button>
                ))}
              </div>
              <Field label="Tùy chỉnh mức cược (0 – tối đa)">
                <input
                  id="pm-stake-input"
                  name="stake"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={maxStake}
                  step={1}
                  value={stakeInput}
                  onChange={event => {
                    setStakeInput(event.currentTarget.value);
                    setError("");
                  }}
                />
              </Field>
              <div className="pm-stake-preview" data-wager={parsedStake > 0 || undefined}>
                {parsedStake > 0 ? (
                  <>
                    <strong>
                      <Coins size={15} aria-hidden="true" /> Quỹ thưởng tối đa: {money(parsedStake * seats)} credits ({seats} người)
                    </strong>
                    <small>
                      Credits chỉ bị trừ khi chủ phòng bấm Bắt đầu ván. Người xếp hạng #1 chung cuộc nhận 100% quỹ thưởng!
                    </small>
                  </>
                ) : (
                  <>
                    <strong>Chế độ chơi vui · 0 credits</strong>
                    <small>Không trừ credits trong ví — thoải mái rủ đồng đội dạo Phố Mèo!</small>
                  </>
                )}
              </div>
              {cupidPartnerId && parsedStake > 0 && (
                <p className="pm-cupid-inline">
                  <Heart size={13} aria-hidden="true" />
                  <span>
                    Đang dùng ví Cupid chung với <MemberName memberId={cupidPartnerId} />. Nếu cả hai cùng ngồi một bàn, ví cần
                    đủ {money(parsedStake * 2)} credits khi bắt đầu.
                  </span>
                </p>
              )}
            </div>

            <p className="hint">Phòng hiện ngay trong sảnh Trò chơi. Bạn có thể mời đồng đội bằng link hoặc mã phòng.</p>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <FormFooter label="Tạo phòng" onCancel={() => setCreate(false)} busy={busy} />
          </form>
        </Dialog>
      )}

      {leaving && (
        <Dialog title="Rời phòng Phố Mèo Tỷ Phú" busy={busy} onClose={() => setLeaving(false)}>
          <p>
            {room?.phase.kind === "waiting"
              ? "Bạn có thể vào lại khi phòng còn chỗ. Chưa trừ credits."
              : roomStake > 0
                ? `Rời phòng giữa ván sẽ bỏ lượt, mất toàn bộ tài sản trên bàn và mất ${money(roomStake)} credits đã cược.`
                : "Rời phòng sẽ bỏ lượt và toàn bộ tài sản của bạn trong ván này."}
          </p>
          <div className="city-buttons">
            <Button variant="secondary" disabled={busy} onClick={() => setLeaving(false)}>
              Ở lại
            </Button>
            <Button variant="danger" disabled={busy} onClick={leave}>
              Xác nhận rời
            </Button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
