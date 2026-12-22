"use client";

import { ArrowDownRight, ArrowUpRight, Coins, Dices, Gamepad2, LoaderCircle, Plus, RotateCw, Sparkles, Swords, Users } from "lucide-react";
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { blackjackFrames, blackjackPosition, type BlackjackFrame } from "../lib/blackjack-presentation";
import {
  COIN_SIDES, COIN_WIN_PAYOUT_CENTS, formatCredits, GAME_RULES_VERSION,
  isLiveRoom, markOnTurn, WHEEL_FACTORS, WHEEL_REFUND_EVERY, WHEEL_REFUND_PERCENT,
  xoBoard, xoPrizeCents, xoSize, xoWinLength, xoWinningLine, XO_BOARD_SIZE,
  type CoinFlipCommand, type CoinSide, type GameCommand, type GamesCommand, type GamesResponse, type GamesView, type OpenXoRoom,
  type WheelFactor, type WheelSpin, type XoRoom,
} from "../lib/games";
import { xoPracticeBotMove } from "../lib/xo-practice";
import { WHEEL_GAME_TITLE } from "../lib/games-availability";
import { MemberName, useMemberIdentity } from "./member-identity";
import BlackjackGame from "./blackjack";
import BlackjackRooms, { blackjackRoomFrames } from "./blackjack-rooms";
import { useGameRoomFocus } from "./game-room-focus";
import { useGameSound } from "./game-sound";
import { Avatar, Button, Dialog, Field } from "./ui";
import XoBoard from "./xo-board";

const gamesPath = "/api/games?rules=" + GAME_RULES_VERSION;
const creditNumber = new Intl.NumberFormat("vi-VN");
const spinTime = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" });
const wheelDuration = 2_600;
const wheelAutoPause = 800;
const coinDuration = 2_800;
const gameLabels = { coinflip: "Tung xu cầu vồng", blackjack: "Xì dách Sóc Nâu", xo: "Cờ XO gỗ xinh", wheel: WHEEL_GAME_TITLE } as const;
const gameEyebrows = {
  coinflip: "Tung xu 3D · Cánh cụt & Sóc nâu",
  blackjack: "Sóc Nâu chia bài · Trả lãi 3:2",
  xo: "Đấu trí 2 người · THƯỞNG ×1,95",
  wheel: "Vòng quay cầu vồng · Hoàn cược 19%",
} as const;
const coinFaces = {
  one: { label: "Mặt 1 · Cánh Cụt", src: "/games/coinflip/mat-1.webp" },
  two: { label: "Mặt 2 · Sóc Nâu", src: "/games/coinflip/dmn.jpg" },
} as const;
const wheelSectorCount = WHEEL_FACTORS.length;
const wheelSectorAngle = 360 / wheelSectorCount;
const wheelProbability = new Intl.NumberFormat("vi-VN", { style: "percent", maximumFractionDigits: 2 }).format(1 / wheelSectorCount);

const signedCredits = (cents: number) => (cents > 0 ? "+" : "") + formatCredits(cents);
const factorLabel = (factor: WheelFactor) => "×" + (factor < 0 ? "−" + Math.abs(factor) : factor);

function checkedStake(raw: string, max: number) {
  const stake = Number(raw);
  return Number.isSafeInteger(stake) && stake >= 1 && stake <= max ? stake : undefined;
}

function angleFor(factor: WheelFactor | undefined) {
  return factor === undefined ? 0 : (360 - WHEEL_FACTORS.indexOf(factor) * wheelSectorAngle) % 360;
}

export default function GamesPage({ tab, memberId, focusRoomId }: {
  tab: keyof typeof gameLabels; memberId: string; focusRoomId?: string;
}) {
  const { play, unlock } = useGameSound();
  const [view, setView] = useState<GamesView>();
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [retry, setRetry] = useState<GamesCommand>();
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [motion, setMotion] = useState<{ spin: WheelSpin; angle: number; moving: boolean }>();
  const [coinMotion, setCoinMotion] = useState<{ id: string; previousBalance: number; netCents: number }>();
  const [blackjackMotion, setBlackjackMotion] = useState<{
    id: string; destination: string | undefined; before: GamesView; frames: BlackjackFrame[]; index: number;
  }>();
  const previousRoomView = useRef<GamesView | undefined>(undefined);
  const [roomMotion, setRoomMotion] = useState<{
    id: string; round: number; balance: number; frames: BlackjackFrame[]; index: number;
  }>();
  const receive = useCallback((incoming: GamesView) => {
    setView(current => current && current.revision >= incoming.revision ? current : incoming);
    setLoadError("");
  }, []);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch(gamesPath, { cache: "no-store", signal });
      const data = await response.json() as GamesView & { error?: string };
      if (signal?.aborted || (signal && sending.current)) return;
      if (response.status === 401) setView(undefined);
      if (!response.ok) throw new Error(data.error || "Chưa tải được trò chơi");
      receive(data);
    } catch (error) {
      if (!signal?.aborted) setLoadError(error instanceof Error ? error.message : "Chưa tải được trò chơi");
    }
  }, [receive]);

  useEffect(() => {
    const controller = new AbortController();
    const refreshVisible = () => {
      if (!document.hidden && !sending.current) void load(controller.signal);
    };
    refreshVisible();
    const pollMs = tab === "blackjack" ? 1_450 : tab === "xo" ? 2_500 : 15_000;
    const poll = window.setInterval(refreshVisible, pollMs);
    window.addEventListener("focus", refreshVisible);
    document.addEventListener("visibilitychange", refreshVisible);
    return () => {
      controller.abort();
      clearInterval(poll);
      window.removeEventListener("focus", refreshVisible);
      document.removeEventListener("visibilitychange", refreshVisible);
    };
  }, [tab, load]);

  useLayoutEffect(() => {
    if (tab !== "blackjack" || !view) {
      previousRoomView.current = undefined;
      setRoomMotion(undefined);
      return;
    }
    const previous = previousRoomView.current;
    previousRoomView.current = view;
    const room = view.blackjackRooms.own;
    if (!room || !previous || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const frames = blackjackRoomFrames(previous.blackjackRooms.own, room);
    if (frames.length) setRoomMotion({ id: room.id, round: room.round, balance: previous.wallet.balanceCents, frames, index: 0 });
  }, [view, tab]);

  useEffect(() => {
    if (!roomMotion) return;
    const { frames, index } = roomMotion;
    const timer = window.setTimeout(() => setRoomMotion(current => {
      if (current !== roomMotion) return current;
      return index + 1 < frames.length ? { ...roomMotion, index: index + 1 } : undefined;
    }), frames[index].duration);
    return () => window.clearTimeout(timer);
  }, [roomMotion]);

  const moving = motion?.moving;
  const spinNet = motion?.spin.netCents;
  useEffect(() => {
    if (!moving) return;
    const ticks = [90, 180, 280, 390, 520, 670, 840, 1040, 1270, 1540, 1850, 2200];
    const tickIds = ticks.map(ms => window.setTimeout(() => play("tick"), ms));
    const timer = window.setTimeout(() => {
      setMotion(current => current && { ...current, moving: false });
      if (spinNet !== undefined && spinNet !== 0) play(spinNet > 0 ? "gain" : "loss");
    }, wheelDuration);
    return () => {
      clearTimeout(timer);
      for (const id of tickIds) clearTimeout(id);
    };
  }, [motion?.spin.id, moving, spinNet, play]);

  useEffect(() => {
    if (!coinMotion) return;
    const net = coinMotion.netCents;
    const timer = window.setTimeout(() => {
      setCoinMotion(undefined);
      if (net !== 0) play(net > 0 ? "gain" : "loss");
    }, coinDuration);
    return () => clearTimeout(timer);
  }, [coinMotion, play]);

  useEffect(() => {
    if (!blackjackMotion) return;
    const { frames, index } = blackjackMotion;
    const timer = window.setTimeout(() => {
      setBlackjackMotion(current => {
        if (current !== blackjackMotion) return current;
        return index + 1 < frames.length ? { ...blackjackMotion, index: index + 1 } : undefined;
      });
    }, frames[index].duration);
    return () => clearTimeout(timer);
  }, [blackjackMotion]);

  async function submit(command: GamesCommand) {
    if (sending.current) return;
    unlock();
    sending.current = true;
    setBusy(true);
    setActionError("");
    try {
      const response = await fetch(gamesPath, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(command),
      });
      const data = await response.json() as GamesResponse & { error?: string };
      if (!response.ok) {
        if (response.status >= 500) throw new Error(data.error);
        setRetry(undefined);
        setActionError(data.error || "Thao tác chưa được lưu");
        await load();
        return;
      }
      receive(data);
      setRetry(undefined);
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (command.kind === "move") play("place");
      if (!reduceMotion && view && command.kind === "blackjackMove") {
        const frames = blackjackFrames(command, view.blackjack, data.blackjack);
        if (frames.length) setBlackjackMotion({
          id: command.id, destination: blackjackPosition(data.blackjack), before: view, frames, index: 0,
        });
      }
      if (data.flip && data.flips[0]?.id === data.flip.id && view?.flips[0]?.id !== data.flip.id) {
        if (reduceMotion) {
          if (data.flip.netCents !== 0) play(data.flip.netCents > 0 ? "gain" : "loss");
        } else {
          play("coin");
          setCoinMotion({
            id: data.flip.id,
            netCents: data.flip.netCents,
            previousBalance: view?.wallet.balanceCents ?? data.flip.balanceCents - (data.flip.walletChangeCents ?? data.flip.netCents),
          });
        }
      }
      if (data.spin && data.spins[0]?.id === data.spin.id) {
        const previous = motion?.spin.id === view?.spins[0]?.id ? motion?.angle : undefined;
        const start = previous ?? angleFor(view?.spins[0]?.factor);
        const target = angleFor(data.spin.factor);
        const distance = (target - start % 360 + 360) % 360;
        setMotion({
          spin: data.spin, angle: start + 360 * 5 + distance,
          moving: !reduceMotion,
        });
        if (reduceMotion && data.spin.netCents !== 0) play(data.spin.netCents > 0 ? "gain" : "loss");
      }
    } catch {
      setRetry(command);
      setActionError("Chưa xác nhận được kết quả");
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  const coinMoving = tab === "coinflip" && !!coinMotion && view?.flips[0]?.id === coinMotion.id;
  const blackjackMoving = tab === "blackjack" && view && blackjackMotion &&
    blackjackPosition(view.blackjack) === blackjackMotion.destination ? blackjackMotion : undefined;
  const ownRoom = view?.blackjackRooms.own;
  const roomMoving = tab === "blackjack" && roomMotion && ownRoom?.id === roomMotion.id &&
    ownRoom.round === roomMotion.round ? roomMotion : undefined;
  const visibleBalance = coinMoving ? coinMotion.previousBalance
    : roomMoving?.balance ?? (blackjackMoving?.before ?? view)?.wallet.balanceCents;
  return <div className="games-page" aria-label="Trò chơi của Đội" onPointerDownCapture={unlock}>
    <div className="games-heading">
      <div>
        <span className="games-eyebrow">{gameEyebrows[tab]}</span>
        <h1>{gameLabels[tab]}</h1>
      </div>
      {visibleBalance !== undefined && <div className="games-wallet">
        <Coins size={21} aria-hidden="true" />
        <div><span>Số dư hạt dẻ</span><strong data-game-balance={visibleBalance}>{formatCredits(visibleBalance)}</strong></div>
      </div>}
    </div>
    {actionError && <div className="games-message" role="alert">
      <span>{actionError}</span>
      {retry && <Button variant="secondary" disabled={busy} onClick={() => void submit(retry)}>Thử lại thao tác</Button>}
    </div>}
    {loadError && <div className="games-message" role="status">
      <span>{loadError}</span><Button variant="secondary" onClick={() => void load()}>Tải lại trò chơi</Button>
    </div>}
    {!view && !loadError && <p className="games-loading" role="status"><LoaderCircle size={18} className="spin" aria-hidden="true" /> Đang tải bàn chơi…</p>}
    {view && tab === "coinflip" && <CoinFlipGame view={view} moving={coinMoving} disabled={busy || !!retry} onSubmit={submit} />}
    {view && tab === "blackjack" && <>
      {view.blackjack.active || blackjackMoving ? <>
        {focusRoomId && <p className="games-note" role="status">Hoàn tất ván Blackjack riêng đang mở để vào phòng đã chọn</p>}
        <BlackjackGame view={blackjackMoving?.before.blackjack ?? view.blackjack}
          animation={blackjackMoving && { id: blackjackMoving.id, frame: blackjackMoving.frames[blackjackMoving.index] }}
          walletVersion={view.wallet.version} disabled={busy || !!retry || !!blackjackMoving} onSubmit={submit} />
      </> :
        <BlackjackRooms view={view.blackjackRooms} memberId={memberId} walletVersion={view.wallet.version}
          frame={roomMoving?.frames[roomMoving.index]} disabled={busy || !!retry} focusRoomId={focusRoomId} onSubmit={submit} />}
    </>}
    {view && tab === "xo" && <XoGame view={view} memberId={memberId} focusRoomId={focusRoomId} disabled={busy || !!retry} onSubmit={submit} />}
    {view && tab === "wheel" && <WheelGame view={view} motion={motion} disabled={busy || !!retry} failed={!!actionError} onSubmit={submit} />}
  </div>;
}

function CoinPortrait({ side }: { side: CoinSide }) {
  // The player supplied the artwork for both sides of the coin.
  // eslint-disable-next-line @next/next/no-img-element
  return <img data-side={side} src={coinFaces[side].src} alt="" width="128" height="128" />;
}

function CoinFlipGame({ view, moving, disabled, onSubmit }: {
  view: GamesView;
  moving: boolean;
  disabled: boolean;
  onSubmit: (command: CoinFlipCommand) => Promise<void>;
}) {
  const [pick, setPick] = useState<CoinSide>("one");
  const [wager, setWager] = useState("10");
  const { maxCoinflipStake, version } = view.wallet;
  const stake = checkedStake(wager, maxCoinflipStake);
  const result = view.flips[0];
  const blocked = disabled || moving || maxCoinflipStake < 1;
  const history = moving ? view.flips.slice(1) : view.flips;
  const coinLayers = [-5, -3, -1, 1, 3, 5];

  function flip(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!blocked && pick && stake !== undefined)
      void onSubmit({ kind: "flip", id: crypto.randomUUID(), stake, pick, walletVersion: version });
  }

  return <div className="coinflip-layout">
    <section className="games-card coinflip-stage game-active-stage" aria-label="Kết quả tung xu">
      <div className="coinflip-stage-badge">
        <Sparkles size={13} aria-hidden="true" /> Thắng nhận ×{formatCredits(COIN_WIN_PAYOUT_CENTS)}
      </div>
      <div className="coinflip-scene" aria-hidden="true">
        <div key={result?.id ?? "ready"} className="coinflip-coin" data-side={result?.side ?? pick ?? "one"}
          data-moving={moving} style={{ "--coin-duration": coinDuration + "ms" } as CSSProperties}>
          {coinLayers.map(z => <span key={z} className="coinflip-edge" style={{ transform: `translateZ(${z}px)` }} />)}
          {COIN_SIDES.map(side => <span key={side} className="coinflip-face" data-side={side}><CoinPortrait side={side} /></span>)}
        </div>
        <div className="coinflip-shadow" data-moving={moving} style={{ "--coin-duration": coinDuration + "ms" } as CSSProperties} />
      </div>
      <div className="coinflip-outcome" role="status" data-net={!moving ? result?.netCents : undefined}>
        {moving ? <span className="coinflip-spinning-label">Đang tung xu lên không trung…</span> : result ? <>
          <strong>{coinFaces[result.side].label}</strong>
          <span data-result={Math.sign(result.netCents)}>
            {result.pick === result.side ? "Đoán đúng" : "Đoán sai"} · {signedCredits(result.netCents)} hạt dẻ
          </span>
          {!!result.loanRepaymentCents && <small>Đã trả nợ {formatCredits(result.loanRepaymentCents)} hạt dẻ</small>}
          {result.walletChangeCents !== undefined && <small>Ví của bạn {signedCredits(result.walletChangeCents)} hạt dẻ</small>}
        </> : <span>Chọn mặt đồng xu và đặt cược để tung</span>}
      </div>
      {history.length > 0 && (
        <div className="coinflip-road" aria-label="Chuỗi kết quả gần đây">
          <span>Gần đây</span>
          <div>
            {history.slice(0, 10).map(item => (
              <i key={item.id} data-win={item.netCents > 0 || undefined}
                title={`${coinFaces[item.side].label} · ${signedCredits(item.netCents)} hạt dẻ`}>
                {item.side === "one" ? "M1" : "M2"}
              </i>
            ))}
          </div>
        </div>
      )}
    </section>

    <section className="games-card coinflip-controls" aria-labelledby="coinflip-choose">
      <h2 id="coinflip-choose">Chọn mặt & đặt cược</h2>
      <form className="coinflip-form" onSubmit={flip}>
        <fieldset className="coinflip-picks" aria-label="Mặt xu" disabled={blocked}>
          {COIN_SIDES.map(side => <label key={side} data-picked={pick === side}>
            <input type="radio" name="coin-side" value={side} required checked={pick === side}
              onChange={() => setPick(side)} />
            <span className="coinflip-pick-avatar"><CoinPortrait side={side} /></span>
            <span className="coinflip-pick-copy">
              <strong>{coinFaces[side].label}</strong>
              <small>×{formatCredits(COIN_WIN_PAYOUT_CENTS)}</small>
            </span>
          </label>)}
        </fieldset>
        <div className="games-form">
          <Field label="Mức cược Tung xu (hạt dẻ)">
            <input name="stake" type="number" min="1" max={maxCoinflipStake} step="1" inputMode="numeric" value={wager}
              onChange={event => setWager(event.target.value)} required disabled={blocked} />
          </Field>
          <Button type="submit" disabled={blocked || !pick || stake === undefined}>
            <Coins size={17} aria-hidden="true" /> {moving ? "Đang tung" : "Tung xu"}
          </Button>
          {maxCoinflipStake > 0 && (
            <div className="casino-quick-bets" aria-label="Mức cược nhanh">
              {[1, 10, 50, 100, 500].filter(v => v <= maxCoinflipStake).map(preset => (
                <button key={preset} type="button" disabled={blocked} onClick={() => setWager(String(preset))}>
                  {creditNumber.format(preset)}
                </button>
              ))}
              {maxCoinflipStake >= 2 && (
                <button type="button" disabled={blocked} onClick={() => setWager(String(Math.floor(maxCoinflipStake / 2)))}>
                  1/2
                </button>
              )}
              <button type="button" disabled={blocked} onClick={() => setWager(String(maxCoinflipStake))}>
                Tối đa
              </button>
            </div>
          )}
          <small className="games-wager-hint">{maxCoinflipStake > 0
            ? "Tối đa " + creditNumber.format(maxCoinflipStake) + " hạt dẻ"
            : "Bạn cần ít nhất 1 hạt dẻ khả dụng để chơi"}</small>
        </div>
      </form>
      <p className="games-note">Mỗi mặt có xác suất 50%. Đoán đúng nhận ×{formatCredits(COIN_WIN_PAYOUT_CENTS)} tiền cược, đoán sai mất cược.</p>
    </section>

    {history.length > 0 && <details className="games-card games-history coinflip-history">
      <summary>Chi tiết lượt tung xu gần đây ({history.length})</summary>
      <ul>{history.map(item => <li key={item.id}>
        <span>{coinFaces[item.side].label} · cược {creditNumber.format(item.stake)} hạt dẻ</span>
        <strong data-result={Math.sign(item.netCents)}>{signedCredits(item.netCents)}</strong>
      </li>)}</ul>
    </details>}
  </div>;
}

function GamePlayer({ memberId, mark }: { memberId: string; mark?: "X" | "O" }) {
  const identity = useMemberIdentity();
  const member = identity?.members.get(memberId);
  return <div className="game-player">
    <Avatar memberId={memberId} name={member?.name ?? "Thành viên"} size="small" photoId={member?.avatarId} />
    <MemberName memberId={memberId} />
    {mark && <span className="game-mark" data-mark={mark}>{mark}</span>}
  </div>;
}

function XoGame({ view, memberId, focusRoomId, disabled, onSubmit }: {
  view: GamesView; memberId: string; focusRoomId?: string; disabled: boolean; onSubmit: (command: GameCommand) => Promise<void>;
}) {
  const [wager, setWager] = useState("10");
  const [practice, setPractice] = useState(false);
  const [confirmation, setConfirmation] = useState<
    { kind: "join"; room: OpenXoRoom } | { kind: "surrender"; room: XoRoom }
  >();
  const current = view.ownRooms[0];
  const active = current && isLiveRoom(current);
  const { balanceCents, version } = view.wallet;
  const maxStake = Math.floor(balanceCents / 100);
  const stake = checkedStake(wager, maxStake);
  const availableRooms = view.openRooms.filter(room => room.hostId !== memberId);
  const roomAnchor = useGameRoomFocus(focusRoomId);
  const focusedRoomAvailable = !focusRoomId || current?.id === focusRoomId || availableRooms.some(room => room.id === focusRoomId);
  const history = view.ownRooms.slice(1).filter(room => !isLiveRoom(room));
  const create = (event: FormEvent) => {
    event.preventDefault();
    if (!disabled && !active && stake !== undefined) {
      void onSubmit({ kind: "create", id: crypto.randomUUID(), stake, walletVersion: version });
    }
  };

  const largeMatch = current && xoSize(current) === XO_BOARD_SIZE && current.status !== "waiting" && current.status !== "cancelled";
  if (practice && !active) return <XoPractice onClose={() => setPractice(false)} />;
  return <div className="games-xo-layout" data-has-match={!!current} data-large-board={largeMatch || undefined}>
    {current && <div className="games-xo-own" {...roomAnchor(current.id)}>
      <XoMatch room={current} memberId={memberId} disabled={disabled} onSubmit={onSubmit}
        onSurrender={() => setConfirmation({ kind: "surrender", room: current })} />
      {history.length > 0 && <details className="games-card games-history">
        <summary>Ván XO gần đây ({history.length})</summary>
        <ul>{history.map(room => <li key={room.id}>
          <span>{resultFor(room, memberId).title} · cược {creditNumber.format(room.stake)}</span>
          <time dateTime={new Date(room.updatedAt).toISOString()}>{spinTime.format(room.updatedAt)}</time>
        </li>)}</ul>
      </details>}
    </div>}
    <div className="games-lobby">
      <section className="games-card">
        <header className="games-card-heading"><Gamepad2 size={20} aria-hidden="true" /><h2>Tạo phòng XO</h2></header>
        {!active && <Button variant="secondary" onClick={() => setPractice(true)}>Chơi với bot</Button>}
        <p className="games-caption">Bàn 20 × 20 · 5 quân liên tiếp thắng · Nhận ×1,95 mức cược · Hòa hoàn cược</p>
        {active ? <p className="games-note">Mỗi người có một phòng đang chờ hoặc đang chơi</p> : <form className="games-form" onSubmit={create}>
          <Field label="Mức cược XO (hạt dẻ)">
            <input name="stake" type="number" min="1" step="1" max={maxStake} inputMode="numeric" value={wager}
              onChange={event => setWager(event.currentTarget.value)} required disabled={disabled || maxStake < 1} />
          </Field>
          <Button type="submit" disabled={disabled || stake === undefined}><Plus size={17} aria-hidden="true" /> Tạo phòng</Button>
          {maxStake > 0 && (
            <div className="casino-quick-bets" aria-label="Mức cược nhanh">
              {[1, 10, 50, 100, 500].filter(v => v <= maxStake).map(preset => (
                <button key={preset} type="button" disabled={disabled} onClick={() => setWager(String(preset))}>
                  {creditNumber.format(preset)}
                </button>
              ))}
            </div>
          )}
          {!!wager && stake === undefined && <small className="games-wager-hint">
            {maxStake < 1 ? "Bạn cần ít nhất 1 hạt dẻ để tạo phòng" : "Nhập số nguyên từ 1 đến " + creditNumber.format(maxStake)}
          </small>}
        </form>}
      </section>
      <section className="games-card">
        <header className="games-card-heading"><Users size={19} aria-hidden="true" /><h2>Phòng đang chờ</h2></header>
        {!focusedRoomAvailable && <p className="games-note" role="status">Phòng XO đã chọn vừa đóng hoặc bắt đầu ván</p>}
        {availableRooms.length ? <ul className="games-room-list">
          {availableRooms.map(room => <li key={room.id} {...roomAnchor(room.id)}>
            <div className="games-room-label"><GamePlayer memberId={room.hostId} />
              <span className="games-caption">{room.size} × {room.size} · {creditNumber.format(room.stake)} hạt dẻ mỗi người</span>
              {active && focusRoomId === room.id && <span className="games-caption">Kết thúc ván của bạn để vào phòng này</span>}
            </div>
            <Button variant="secondary" disabled={disabled || !!active || room.stake > maxStake}
              onClick={() => setConfirmation({ kind: "join", room })}>{room.stake > maxStake ? "Thiếu hạt dẻ" : "Tham gia"}</Button>
          </li>)}
        </ul> : <p className="games-note">Chưa có phòng nào đang chờ người chơi</p>}
      </section>
    </div>
    {confirmation && <Dialog title={confirmation.kind === "join" ? "Tham gia phòng XO" : "Bỏ ván XO"}
      onClose={() => setConfirmation(undefined)}>
      {confirmation.kind === "join" ? <p className="games-caption">
        Chủ phòng <MemberName memberId={confirmation.room.hostId} /> · Bàn {confirmation.room.size} × {confirmation.room.size} · Cược <strong>{creditNumber.format(confirmation.room.stake)} hạt dẻ</strong>
      </p> : <p className="games-caption">Đối thủ sẽ thắng và bạn mất {creditNumber.format(confirmation.room.stake)} hạt dẻ đã cược</p>}
      <div className="games-dialog-actions">
        <Button variant="secondary" onClick={() => setConfirmation(undefined)}>Quay lại</Button>
        <Button disabled={disabled || (confirmation.kind === "join" && !!active)}
          onClick={() => {
            const { kind, room } = confirmation;
            setConfirmation(undefined);
            void onSubmit(kind === "join" ? { kind, id: room.id, stake: room.stake, walletVersion: version } : { kind, id: room.id });
          }}>{confirmation.kind === "join" ? "Xác nhận cược" : "Xác nhận bỏ ván"}</Button>
      </div>
    </Dialog>}
  </div>;
}

function XoPractice({ onClose }: { onClose: () => void }) {
  const [moves, setMoves] = useState<number[]>([]);
  const size = XO_BOARD_SIZE;
  const board = xoBoard(moves, size);
  const last = moves.at(-1);
  const winner = last !== undefined && xoWinningLine(board, size, last) ? board[last] : undefined;
  const finished = !!winner || moves.length === size * size;
  const myTurn = !finished && markOnTurn(moves.length) === "X";
  useEffect(() => {
    if (myTurn || finished) return;
    const timer = window.setTimeout(() => {
      const cell = xoPracticeBotMove(moves);
      if (cell !== undefined) setMoves([...moves, cell]);
    }, 420);
    return () => window.clearTimeout(timer);
  }, [finished, moves, myTurn]);
  const room: XoRoom = {
    id: "practice", hostId: "you", guestId: "bot", size, moves, stake: 0, updatedAt: 0,
    status: finished ? winner ? "won" : "draw" : "playing",
  };
  return <section className="games-card games-match game-active-stage">
    <header className="games-match-heading">
      <h2>Cờ caro · Chơi với bot</h2><span>Luyện tập · 5 quân liên tiếp</span>
    </header>
    <div className="game-match-tools">
      <Button variant="secondary" onClick={onClose}>Về sảnh Cờ caro</Button>
      <Button variant="secondary" onClick={() => setMoves([])}>Chơi lại</Button>
    </div>
    <div role="status" className="game-match-status" data-my-turn={myTurn || undefined}>
      {finished ? winner === "X" ? "Bạn thắng" : winner === "O" ? "Bot thắng" : "Hòa" : myTurn ? "Lượt bạn · X" : "Lượt bot · O"}
    </div>
    <XoBoard room={room} canPlay={myTurn} nextMark="X" onMove={cell => {
      if (myTurn && !board[cell]) setMoves([...moves, cell]);
    }} />
  </section>;
}

function resultFor(room: XoRoom, memberId: string) {
  const repaid = room.winnerLoanRepaymentCents;
  if (room.status === "won") return room.winnerId === memberId
    ? { title: "Bạn thắng", detail: "Nhận " + formatCredits(xoPrizeCents(room.stake)) + " hạt dẻ" +
      (repaid ? " · Đã trả nợ " + formatCredits(repaid) + " hạt dẻ" : "") }
    : { title: "Bạn thua", detail: "Mất " + creditNumber.format(room.stake) + " hạt dẻ đã cược" };
  if (room.status === "draw") return { title: "Hòa", detail: "Cả hai được hoàn cược" };
  if (room.finishReason === "expired") return { title: "Phòng chờ hết hạn", detail: "Đã hoàn cược" };
  return {
    title: "Phòng đã hủy",
    detail: room.finishReason === "unavailable" ? "Một tài khoản ngừng hoạt động · Đã hoàn cược" : "Đã hoàn cược",
  };
}

function XoMatch({ room, memberId, disabled, onSubmit, onSurrender }: {
  room: XoRoom; memberId: string; disabled: boolean;
  onSubmit: (command: GameCommand) => Promise<void>; onSurrender: () => void;
}) {
  const waiting = room.status === "waiting";
  const playing = room.status === "playing";
  const size = xoSize(room);
  const currentMark = markOnTurn(room.moves.length);
  const myTurn = playing && currentMark === (room.hostId === memberId ? "X" : "O");
  const result = !playing && !waiting ? resultFor(room, memberId) : undefined;
  const xActive = playing && currentMark === "X";
  const oActive = playing && currentMark === "O";

  return <section className="games-card games-match game-active-stage">
    <header className="games-match-heading">
      <h2>{isLiveRoom(room) ? "Bàn đấu XO" : "Kết quả XO"}</h2>
      <span>{size} × {size} · {xoWinLength(size)} quân thắng · Thưởng {formatCredits(xoPrizeCents(room.stake))} hạt dẻ</span>
    </header>
    <div className="xo-vs-bar">
      <div className="xo-vs-seat" data-active={xActive || undefined} data-mark="X">
        <GamePlayer memberId={room.hostId} mark="X" />
        {xActive && <small className="xo-turn-pill">Đang đánh</small>}
      </div>
      <div className="xo-vs-center">
        <Swords size={16} aria-hidden="true" />
        <strong>{creditNumber.format(room.stake)}</strong>
        <small>cược/người</small>
      </div>
      <div className="xo-vs-seat" data-active={oActive || undefined} data-mark="O">
        {room.guestId ? <GamePlayer memberId={room.guestId} mark="O" />
          : <div className="game-player games-caption"><Users size={17} aria-hidden="true" /> Chờ đối thủ</div>}
        {oActive && <small className="xo-turn-pill">Đang đánh</small>}
      </div>
    </div>
    <div className="game-match-status" role="status" data-my-turn={myTurn || undefined}>
      {waiting ? "Đang chờ người chơi khác tham gia phòng…" : playing ? myTurn ? "Đến lượt bạn đánh " + currentMark : "Đang chờ đối thủ (" + currentMark + ") đánh…"
        : <><strong>{result?.title}</strong><span>{result?.detail}</span></>}
    </div>
    {!waiting && room.status !== "cancelled" && <XoBoard key={room.id} room={room} canPlay={!disabled && myTurn}
      nextMark={myTurn ? currentMark : undefined}
      onMove={cell => void onSubmit({ kind: "move", id: room.id, cell, turn: room.moves.length })} />}
    <div className="game-match-actions">
      {waiting && <Button variant="secondary" disabled={disabled}
        onClick={() => void onSubmit({ kind: "cancel", id: room.id })}>Hủy phòng và hoàn cược</Button>}
      {playing && <Button variant="secondary" disabled={disabled} onClick={onSurrender}>Bỏ ván</Button>}
    </div>
  </section>;
}

// Sunny pastel kawaii toy wheel palette: berry-coral (loss) -> buttercream (neutral) -> mint/sky (win) -> honey gold (jackpot ×6)
const wheelSectorStyles: Record<WheelFactor, { fill: string; ink: string }> = {
  [-4]: { fill: "#e85d75", ink: "#ffffff" },
  [-3]: { fill: "#f2798f", ink: "#ffffff" },
  [-2]: { fill: "#ff99a8", ink: "#591d2b" },
  [-1]: { fill: "#ffb8a6", ink: "#5c2719" },
  0: { fill: "#fff2cc", ink: "#5c3b14" },
  1: { fill: "#d4f5e2", ink: "#145735" },
  2: { fill: "#8de4bd", ink: "#0f4c2f" },
  3: { fill: "#62d2a8", ink: "#0c4228" },
  4: { fill: "#5cc4f5", ink: "#0d3e66" },
  5: { fill: "#9b89f6", ink: "#ffffff" },
  6: { fill: "#ffc745", ink: "#4a2804" },
};

const wheelRimLayers = [-20, -14.5, -9, -3.5, 2] as const;

const wheelWedges = WHEEL_FACTORS.map((factor, index) => {
  const startDeg = index * wheelSectorAngle - wheelSectorAngle / 2 - 90;
  const endDeg = startDeg + wheelSectorAngle;
  const midDeg = (startDeg + endDeg) / 2;
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const r = 180;
  const cx = 200;
  const cy = 200;
  const x1 = cx + r * Math.cos(rad(startDeg));
  const y1 = cy + r * Math.sin(rad(startDeg));
  const x2 = cx + r * Math.cos(rad(endDeg));
  const y2 = cy + r * Math.sin(rad(endDeg));
  const labelR = 132;
  const lx = cx + labelR * Math.cos(rad(midDeg));
  const ly = cy + labelR * Math.sin(rad(midDeg));
  const pegR = 181;
  const px = cx + pegR * Math.cos(rad(startDeg));
  const py = cy + pegR * Math.sin(rad(startDeg));
  return {
    factor,
    path: `M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`,
    lx: lx.toFixed(1),
    ly: ly.toFixed(1),
    px: px.toFixed(1),
    py: py.toFixed(1),
    midAngle: index * wheelSectorAngle,
    ...wheelSectorStyles[factor],
  };
});

function WheelGame({ view, motion, disabled, failed, onSubmit }: {
  view: GamesView; motion?: { spin: WheelSpin; angle: number; moving: boolean };
  disabled: boolean; failed: boolean; onSubmit: (command: GameCommand) => Promise<void>;
}) {
  const [wager, setWager] = useState("10");
  const [auto, setAuto] = useState(false);
  const { maxWheelStake, version } = view.wallet;
  const { spins, pendingRefundCents } = view.wheelProgress;
  const stake = checkedStake(wager, maxWheelStake);
  const latest = view.spins[0];
  const activeMotion = motion && (motion.moving || motion.spin.id === latest?.id) ? motion : undefined;
  const rotating = !!activeMotion?.moving;
  const wagerLocked = disabled || rotating || auto;
  const angle = activeMotion?.angle ?? angleFor(latest?.factor);
  const display = activeMotion?.spin ?? latest;
  const settled = !rotating ? display : undefined;
  const wheelState = rotating
    ? "spinning"
    : !settled
      ? "idle"
      : settled.factor === 6
        ? "jackpot"
        : settled.netCents > 0
          ? "win"
          : settled.netCents < 0
            ? "loss"
            : "neutral";

  function requestSpin(kind: "spin" | "autoSpin") {
    if (!disabled && !rotating && stake !== undefined)
      void onSubmit({ kind, id: crypto.randomUUID(), stake, walletVersion: version });
  }

  const nextAutoSpin = useEffectEvent(() => {
    if (auto && !failed) requestSpin("autoSpin");
  });

  useEffect(() => {
    if (!auto) return;
    if (failed || stake === undefined) {
      setAuto(false);
      return;
    }
    if (disabled || rotating) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const delay = wheelAutoPause + (reducedMotion ? wheelDuration : 0);
    const timer = window.setTimeout(() => nextAutoSpin(), delay);
    return () => window.clearTimeout(timer);
  }, [auto, disabled, failed, latest?.id, rotating, stake]);

  function spin(event: FormEvent) {
    event.preventDefault();
    if (!auto) requestSpin("spin");
  }

  function toggleAuto() {
    if (auto) {
      setAuto(false);
    } else {
      setAuto(true);
      requestSpin("autoSpin");
    }
  }

  return <div className="games-wheel-layout">
    <div className="games-card games-wheel-panel game-active-stage" data-state={wheelState}>
      <div
        className="game-wheel"
        role="img"
        aria-label="Vòng quay gồm 11 ô đồng xác suất từ âm 4 đến 6"
        data-moving={rotating}
        data-state={wheelState}
        style={{ "--wheel-angle": angle + "deg", "--wheel-duration": wheelDuration + "ms" } as CSSProperties}
      >
        <div className="game-wheel-spotlight" aria-hidden="true" />
        <div className="game-wheel-floor-shadow" aria-hidden="true" />
        <div key={settled?.id ?? "idle"} className="game-wheel-burst" data-state={wheelState} aria-hidden="true" />
        <div className="game-wheel-orbit game-wheel-orbit-outer" aria-hidden="true" />
        <div className="game-wheel-orbit game-wheel-orbit-inner" aria-hidden="true" />

        <div className="game-wheel-perspective">
          <div className="game-wheel-tilt">
            <div className="game-wheel-chassis">
              {wheelRimLayers.map((depth, index) => (
                <div
                  key={depth}
                  className="game-wheel-rim-layer"
                  data-layer={index}
                  style={{ transform: `translateZ(${depth}px)` }}
                  aria-hidden="true"
                />
              ))}

              <div className="game-wheel-disc" data-moving={rotating}>
                <svg viewBox="0 0 400 400" className="game-wheel-svg" aria-hidden="true">
                  <defs>
                    <radialGradient id="wheel-sheen" cx="42%" cy="28%" r="70%">
                      <stop offset="0%" stopColor="#ffffff" stopOpacity="0.34" />
                      <stop offset="60%" stopColor="#ffffff" stopOpacity="0.02" />
                      <stop offset="100%" stopColor="#b5763a" stopOpacity="0.16" />
                    </radialGradient>
                    <linearGradient id="wheel-bezel-gold" x1="12%" y1="8%" x2="88%" y2="92%">
                      <stop offset="0%" stopColor="#fff9db" />
                      <stop offset="35%" stopColor="#ffd36b" />
                      <stop offset="70%" stopColor="#e89c32" />
                      <stop offset="100%" stopColor="#ffebb0" />
                    </linearGradient>
                    <linearGradient id="wheel-jackpot-gold" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#fff4b8" />
                      <stop offset="48%" stopColor="#ffca4d" />
                      <stop offset="100%" stopColor="#f29b24" />
                    </linearGradient>
                    <radialGradient id="wheel-peg-gold" cx="34%" cy="30%" r="68%">
                      <stop offset="0%" stopColor="#ffffff" />
                      <stop offset="50%" stopColor="#ffe18c" />
                      <stop offset="100%" stopColor="#d4891e" />
                    </radialGradient>
                  </defs>
                  <circle cx="200" cy="200" r="196" fill="#fff5df" stroke="url(#wheel-bezel-gold)" strokeWidth="5.5" />
                  <circle cx="200" cy="200" r="184" fill="#fffaf0" stroke="#f0b653" strokeWidth="2.5" />
                  {wheelWedges.map(wedge => (
                    <g key={wedge.factor} data-winning={!rotating && display?.factor === wedge.factor ? "true" : undefined}>
                      <path
                        d={wedge.path}
                        fill={wedge.factor === 6 ? "url(#wheel-jackpot-gold)" : wedge.fill}
                        stroke="rgba(255, 255, 255, 0.85)"
                        strokeWidth="2"
                      />
                      <text
                        x={wedge.lx}
                        y={wedge.ly}
                        fill={wedge.ink}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize="19.5"
                        fontWeight="800"
                        transform={`rotate(${wedge.midAngle}, ${wedge.lx}, ${wedge.ly})`}
                      >
                        {factorLabel(wedge.factor)}
                      </text>
                    </g>
                  ))}
                  <circle cx="200" cy="200" r="180" fill="url(#wheel-sheen)" pointerEvents="none" />
                  <circle cx="200" cy="200" r="52" fill="none" stroke="rgba(255, 228, 152, 0.55)" strokeWidth="1.8" pointerEvents="none" />
                  {wheelWedges.map(wedge => (
                    <g key={`peg-${wedge.factor}`}>
                      <circle cx={wedge.px} cy={wedge.py} r="4.8" fill="url(#wheel-peg-gold)" stroke="#5c3b0c" strokeWidth="1.35" />
                      <circle cx={Number(wedge.px) - 1.2} cy={Number(wedge.py) - 1.2} r="1.25" fill="#fffdf0" opacity="0.88" />
                    </g>
                  ))}
                </svg>
              </div>

              <div className="game-wheel-core" aria-hidden="true">
                <span className="game-wheel-core-facet game-wheel-core-facet-a" />
                <span className="game-wheel-core-facet game-wheel-core-facet-b" />
                <span className="game-wheel-core-facet game-wheel-core-facet-c" />
                <span className="game-wheel-core-emblem">
                  <Dices size={18} />
                </span>
              </div>

              <div className="game-wheel-pointer-mount" aria-hidden="true">
                <div className="game-wheel-pointer" />
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="game-wheel-outcome" role="status" data-state={wheelState} data-net={display && !rotating ? display.netCents : undefined}>
        {rotating ? <span className="wheel-spinning-copy">Vòng quay đang chạy…</span> : display ? <>
          <strong data-jackpot={display.factor === 6 || undefined}>{factorLabel(display.factor)}</strong>
          <span data-result={Math.sign(display.netCents)}>{signedCredits(display.netCents)} hạt dẻ</span>
          {!!display.refundCents && <small className="game-wheel-refund">Hoàn cược {signedCredits(display.refundCents)} hạt dẻ</small>}
          {!!display.loanRepaymentCents && <small>Đã trả nợ {formatCredits(display.loanRepaymentCents)} hạt dẻ</small>}
          {display.walletChangeCents !== undefined && <small>Ví của bạn {signedCredits(display.walletChangeCents)} hạt dẻ</small>}
        </> : <span>Đặt cược và bấm Quay để thử vận may</span>}
      </div>
    </div>

    <div className="games-wheel-controls">
      <section className="games-card games-wheel-wager">
        <header className="games-card-heading"><RotateCw size={19} aria-hidden="true" /><h2>Đặt cược vòng quay</h2></header>
        <form className="games-form" onSubmit={spin}>
          <Field label="Mức cược (hạt dẻ)">
            <input name="stake" type="number" min="1" max={maxWheelStake} step="1" inputMode="numeric" value={wager}
              onChange={event => setWager(event.currentTarget.value)} required disabled={wagerLocked || maxWheelStake < 1} />
          </Field>
          <div className="game-wheel-actions">
            <Button type="submit" disabled={wagerLocked || stake === undefined}>
              <RotateCw size={17} aria-hidden="true" /> {rotating ? "Đang quay" : "Quay ngay"}
            </Button>
            <Button variant="secondary" type="button" disabled={!auto && (wagerLocked || stake === undefined)} onClick={toggleAuto}>
              {auto ? "Dừng tự quay" : "Tự quay"}
            </Button>
          </div>
          {maxWheelStake > 0 && (
            <div className="casino-quick-bets" aria-label="Mức cược nhanh">
              {[1, 10, 50, 100, 500].filter(v => v <= maxWheelStake).map(preset => (
                <button key={preset} type="button" disabled={wagerLocked} onClick={() => setWager(String(preset))}>
                  {creditNumber.format(preset)}
                </button>
              ))}
              <button type="button" disabled={wagerLocked} onClick={() => setWager(String(maxWheelStake))}>
                Tối đa
              </button>
            </div>
          )}
          <small className="games-wager-hint">
            {maxWheelStake > 0
              ? "Cược tối đa " + creditNumber.format(maxWheelStake) + " hạt dẻ với số dư hiện tại"
              : "Bạn cần ít nhất 5 hạt dẻ để quay với mức cược 1"}
          </small>
        </form>
        <div className="game-wheel-progress">
          <div className="game-wheel-progress-head">
            <strong>Hoàn cược {WHEEL_REFUND_PERCENT}%</strong>
            <span>{spins}/{WHEEL_REFUND_EVERY} lượt quay tay</span>
          </div>
          <div className="game-wheel-segments" aria-hidden="true">
            {Array.from({ length: WHEEL_REFUND_EVERY }, (_, i) => (
              <i key={i} data-filled={i < spins || undefined} />
            ))}
          </div>
          {pendingRefundCents > 0 && <small>Dự kiến hoàn {formatCredits(pendingRefundCents)} hạt dẻ khi đủ chu kỳ</small>}
        </div>
        <details className="game-wheel-rules">
          <summary>Cách tính kết quả & hoàn cược</summary>
          <p>Cả {wheelSectorCount} ô có xác suất bằng nhau, 1/{wheelSectorCount} (~{wheelProbability}) mỗi ô.</p>
          <p>Biến động ví = mức cược × hệ số − mức cược. Sau mỗi {WHEEL_REFUND_EVERY} lượt quay tay, hoàn {WHEEL_REFUND_PERCENT}% phần lỗ ròng của các lượt đó.</p>
          <ul>
            <li><ArrowDownRight size={16} aria-hidden="true" /> Cược 1 gặp ×−4: giảm 5 hạt dẻ</li>
            <li><ArrowUpRight size={16} aria-hidden="true" /> Cược 1 gặp ×6: tăng 5 hạt dẻ</li>
          </ul>
        </details>
      </section>
      {view.spins.length > 0 && <details className="games-card games-history">
        <summary>Lượt quay gần đây ({view.spins.length})</summary>
        <ul>{view.spins.map(item => <li key={item.id}>
          <span>{factorLabel(item.factor)} · cược {creditNumber.format(item.stake)}{item.auto && " · Tự quay"}</span>
          <strong data-result={Math.sign(item.netCents)}>{signedCredits(item.netCents)}
            {!!item.refundCents && <small className="game-wheel-history-refund">Hoàn {signedCredits(item.refundCents)}</small>}
          </strong>
        </li>)}</ul>
      </details>}
    </div>
  </div>;
}
