"use client";

import { Check, CircleHelp, Coins, Disc3, Link2, Sparkles, Timer, Trophy, Users, Zap } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { formatCredits } from "../lib/games";
import {
  MYSTERY_MAX_TRAPS, MYSTERY_ROOM_CAPACITY, MYSTERY_TILE_COUNT, MYSTERY_TURN_MS,
  type MysteryCommand, type MysteryView,
} from "../lib/mystery-box";
import { useGameRoomFocus } from "./game-room-focus";
import { MemberName, useMemberIdentity } from "./member-identity";
import { Avatar, Button, Dialog, Field, FormFooter } from "./ui";

const endpoint = "/api/games/mystery-box";
const turnMotionMs = 1_650;
const fullCircle = 360;
const sectorAngle = fullCircle / MYSTERY_TILE_COUNT;
const sectors = Array.from({ length: MYSTERY_TILE_COUNT }, (_, index) => index);
const creditLabel = (value: number) => formatCredits(value * 100) + " credits";
const tileLabel = (tile: number) => String(tile + 1).padStart(2, "0");
type Room = NonNullable<MysteryView["room"]>;
type Snapshot = MysteryView & { revision: number; balanceCents: number; serverNow: number };

function Rules() {
  return <details className="roulette-rules">
    <summary><CircleHelp size={17} aria-hidden="true" /> Luật chơi</summary>
    <ol>
      <li>Phòng cần từ 2 đến 6 người. Trưởng phòng đặt số đạn ảo và mức cược mỗi người khi tạo phòng.</li>
      <li>Tất cả xác nhận sẵn sàng. Credits được trừ khi trưởng phòng bắt đầu ván.</li>
      <li>Đến lượt, bấm Quay lượt. Máy chủ chọn đều một ô chưa mở. Trúng đạn ảo hoặc hết thời gian thì bị loại.</li>
      <li>Vòng quay được xáo lại khi đã mở hết đạn ảo và ván còn tiếp tục. Người cuối cùng nhận toàn bộ tiền cược.</li>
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
      {room.seats.map(seat => {
        const member = directory?.members.get(seat.memberId);
        const active = room.status === "playing" && room.turnMemberId === seat.memberId;
        const label = room.status === "waiting" ? seat.ready ? "Sẵn sàng" : "Đang chờ"
          : room.winnerId === seat.memberId ? "Thắng"
          : seat.status === "trap" ? "Đã bị loại"
          : seat.status === "forfeit" ? "Đã bỏ lượt" : active ? "Đến lượt" : "Còn trong ván";
        return <li key={seat.memberId} data-active={active || undefined} data-out={seat.status !== "live" || undefined}>
          <Avatar memberId={seat.memberId} size="small" name={member?.name ?? "Thành viên"} photoId={member?.avatarId} />
          <span className="roulette-player-name">
            <MemberName memberId={seat.memberId} as="strong" />
            {seat.memberId === room.hostId && <small>Trưởng phòng</small>}
            {seat.memberId === memberId && seat.memberId !== room.hostId && <small>Bạn</small>}
          </span>
          <span className="roulette-player-status" data-ready={seat.ready || undefined}>{label}</span>
        </li>;
      })}
      {room.status === "waiting" && Array.from({ length: MYSTERY_ROOM_CAPACITY - room.seats.length }, (_, index) =>
        <li className="roulette-vacant" key={index}><Users size={17} aria-hidden="true" /><span>Chỗ trống</span></li>)}
    </ul>
  </section>;
}

function StakeSummary({ stake, traps, players, locked }: { stake: number; traps: number; players: number; locked: boolean }) {
  return <dl className="roulette-stats">
    <div><dt>Mức cược mỗi người</dt><dd>{creditLabel(stake)}</dd></div>
    <div><dt>Đạn ảo</dt><dd>{traps}/{MYSTERY_TILE_COUNT} ô</dd></div>
    <div><dt>{locked ? "Tổng tiền cược" : "Tổng cược dự kiến"}</dt><dd>{creditLabel(stake * players)}</dd></div>
  </dl>;
}

function Rotor({ angle, revealed, spinning, result }: {
  angle: number;
  revealed?: Room["revealed"];
  spinning?: boolean;
  result?: Room["lastReveal"];
}) {
  const outcomes = new Map(revealed?.map(item => [item.tile, item.trap]));
  return <div className="roulette-scene" data-spinning={spinning || undefined} data-result={result ? result.trap ? "risk" : "safe" : undefined}
    aria-hidden="true">
    <div className="roulette-orbit roulette-orbit-outer" />
    <div className="roulette-orbit roulette-orbit-inner" />
    <div className="roulette-perspective">
      <div className="roulette-tilt">
        <div className="roulette-machine">
          {[-21, -15, -9, -3, 3].map(depth => <div className="roulette-metal-layer" style={{ transform: `translateZ(${depth}px)` }} key={depth} />)}
          <div className="roulette-rotor" style={{ "--rotor-angle": `${angle}deg` } as CSSProperties}>
            <div className="roulette-plate" />
            {sectors.map(tile => <div className="roulette-sector" key={tile}
              style={{ "--sector-angle": `${tile * sectorAngle}deg` } as CSSProperties}
              data-opened={outcomes.has(tile) ? outcomes.get(tile) ? "risk" : "safe" : undefined}
              data-selected={result?.tile === tile || undefined}>
              <span>{outcomes.has(tile) ? outcomes.get(tile) ? <Zap size={12} /> : <Check size={12} /> : tileLabel(tile)}</span>
            </div>)}
            <div className="roulette-core"><span /><span /><span /></div>
          </div>
          <div className="roulette-pointer" />
        </div>
      </div>
    </div>
  </div>;
}

function RoundBoard({ room, memberId, serverOffset, blocked, onDraw }: {
  room: Room; memberId: string; serverOffset: number; blocked: boolean; onDraw: () => void;
}) {
  const initial = room.lastReveal;
  const resultKey = initial ? [initial.board, initial.tile, initial.memberId].join("/") : "";
  const [angle, setAngle] = useState(() => initial ? -initial.tile * sectorAngle : 0);
  const [shownKey, setShownKey] = useState(resultKey);
  const [now, setNow] = useState(() => Date.now());
  const lastRoom = useRef(room);
  const lastAngle = useRef(angle);
  const seen = useRef(resultKey);
  const spinning = shownKey !== resultKey;
  const tile = initial?.tile;

  useEffect(() => {
    if (!room.turnDeadline || room.status !== "playing") return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [room.turnDeadline, room.status]);

  useEffect(() => {
    if (tile === undefined || resultKey === seen.current && resultKey === shownKey) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (resultKey !== seen.current) {
      const previous = lastAngle.current;
      const remainder = ((-tile * sectorAngle - previous) % fullCircle + fullCircle) % fullCircle;
      const next = reduce ? -tile * sectorAngle : previous + fullCircle * 2 + remainder;
      seen.current = resultKey;
      lastAngle.current = next;
      setAngle(next);
    }
    const timer = window.setTimeout(() => {
      setShownKey(resultKey);
    }, reduce ? 0 : turnMotionMs);
    return () => window.clearTimeout(timer);
  }, [resultKey, shownKey, tile]);

  useEffect(() => {
    if (!spinning) lastRoom.current = room;
  }, [spinning, room]);

  const seconds = Math.max(0, Math.min(MYSTERY_TURN_MS / 1_000, Math.ceil(((room.turnDeadline ?? now) - now - serverOffset) / 1_000)));
  const ownTurn = room.turnMemberId === memberId;
  const result = spinning ? undefined : initial;
  const active = room.status === "playing" || spinning;
  const displayRoom = spinning ? lastRoom.current : room;
  const trapsLeft = room.traps - room.revealed.filter(item => item.trap).length;
  return <section className="roulette-stage" aria-label="Vòng quay 3D">
    <div className="roulette-stage-top">
      <span className="roulette-stage-feature"><span /> {active ? `Vòng ${displayRoom.board}` : "Kết quả"}</span>
      {active && <span><Timer size={17} aria-hidden="true" /> {String(seconds).padStart(2, "0")} giây</span>}
    </div>
    {active && <progress className="roulette-timer" max={MYSTERY_TURN_MS / 1_000} value={seconds} aria-label="Thời gian còn lại của lượt" />}
    <Rotor angle={angle} revealed={displayRoom.revealed} spinning={spinning} result={result?.board === room.board ? result : undefined} />
    <div className="roulette-stage-controls">
      <div className="roulette-turn" role="status">
        {spinning ? <strong>Đang quay…</strong> : room.status === "finished" || room.status === "cancelled" ? <>
          <strong>{room.winnerId ? <><Trophy size={22} aria-hidden="true" /><MemberName memberId={room.winnerId} /> thắng ván</>
            : room.status === "cancelled" ? "Phòng đã đóng" : "Ván kết thúc"}</strong>
          <small>{room.winnerId ? `Tổng thưởng ${creditLabel(room.stake * room.seats.length)}`
            : room.status === "cancelled" ? "Chưa thu credits" : "Đã hoàn lại tiền cược"}</small>
        </> : <>
          <strong>{ownTurn ? "Đến lượt bạn" : <>Đến lượt <MemberName memberId={room.turnMemberId ?? ""} /></>}</strong>
          <small>Còn {MYSTERY_TILE_COUNT - room.revealed.length} ô chưa mở · {trapsLeft} đạn ảo</small>
        </>}
      </div>
      {active && <Button className="roulette-primary" disabled={spinning || blocked || !ownTurn || seconds === 0}
        onClick={onDraw}><Disc3 size={19} aria-hidden="true" /> Quay lượt</Button>}
    </div>
    {result && <p className="roulette-last" data-result={result.trap ? "risk" : "safe"}>
      {result.trap ? <Zap size={17} aria-hidden="true" /> : <Sparkles size={17} aria-hidden="true" />}
      <span><MemberName memberId={result.memberId} /> · Vòng {result.board} · Ô {tileLabel(result.tile)} · {result.trap ? "Trúng đạn ảo" : "An toàn"}</span>
    </p>}
  </section>;
}

export default function MysteryBox({ memberId, focusRoomId }: { memberId: string; focusRoomId?: string }) {
  const [view, setView] = useState<Snapshot>();
  const [serverOffset, setServerOffset] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [retry, setRetry] = useState<MysteryCommand>();
  const [busy, setBusy] = useState(false);
  const [create, setCreate] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [inviteStatus, setInviteStatus] = useState("");
  const [requested, setRequested] = useState<{ id: string; version: number; stake: number; traps: number; hostId: string }>();
  const sending = useRef(false);
  const focus = useGameRoomFocus(focusRoomId);
  const room = view?.room;
  const blocked = busy || !!retry;

  const accept = useCallback((snapshot: Snapshot) => {
    setView(current => !current || snapshot.revision >= current.revision ? snapshot : current);
    setServerOffset(snapshot.serverNow - Date.now());
    setLoadError("");
  }, []);

  const refresh = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch(endpoint, { cache: "no-store", signal });
      const data = await response.json() as Snapshot & { error?: string };
      if (!response.ok) throw new Error(data.error || "Chưa tải được phòng");
      if (!signal?.aborted && !sending.current) accept(data);
    } catch (error) {
      if (!signal?.aborted) setLoadError(error instanceof Error ? error.message : "Chưa tải được phòng");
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
    const timer = window.setInterval(poll, room?.status === "playing" ? 1_150 : 2_500);
    window.addEventListener("focus", poll);
    document.addEventListener("visibilitychange", poll);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", poll);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [refresh, room?.status]);

  async function submit(command: MysteryCommand) {
    if (sending.current) return;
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
      sending.current = false;
      setBusy(false);
      if (reload) void refresh();
    }
  }

  const roomCommand = (kind: "start" | "draw" | "leave") => {
    if (room) void submit({ kind, requestId: crypto.randomUUID(), roomId: room.id, version: room.version });
  };
  const balance = view?.balanceCents;
  const maxStake = Math.floor((balance ?? 0) / 100);
  const seat = room?.seats.find(item => item.memberId === memberId);
  const ownWaiting = room?.status === "waiting";
  const activeRoom = room?.status === "playing";
  const host = room?.hostId === memberId;
  const dialogOpen = create || requested || leaving;
  const operationMessage = (loadError || actionError) && <div className="roulette-message" role={actionError ? "alert" : "status"}>
    {actionError || loadError}
    {retry ? <Button variant="secondary" disabled={busy} onClick={() => void submit(retry)}>Thử lại thao tác</Button>
      : loadError && <Button variant="secondary" onClick={() => void refresh()}>Tải lại</Button>}
  </div>;

  function createRoom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void submit({ kind: "create", requestId: crypto.randomUUID(), stake: Number(form.get("stake")), traps: Number(form.get("traps")) });
  }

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

  return <div className="roulette-page">
    <header className="roulette-heading">
      <h1><Disc3 size={27} aria-hidden="true" /> Russian Roulette 3D</h1>
      {balance !== undefined && <span className="roulette-wallet" data-roulette-balance={balance}>
        <Coins size={18} aria-hidden="true" /> {formatCredits(balance)} credits
      </span>}
    </header>
    {!dialogOpen && operationMessage}
    {!room && <>
      <section className="roulette-hero" aria-labelledby="roulette-intro">
        <div>
          <h2 id="roulette-intro">Vòng quay sinh tồn</h2>
          <p>2–6 người · Mỗi lượt một ô ngẫu nhiên · Người cuối nhận toàn bộ tiền cược</p>
          <Button className="roulette-primary" disabled={!view || blocked || maxStake < 1} onClick={() => setCreate(true)}>
            Tạo phòng
          </Button>
          {view && maxStake < 1 && <small>Cần ít nhất 1 credit để tạo phòng</small>}
        </div>
      </section>
      <section className="roulette-card" aria-labelledby="roulette-list-title">
        <div className="roulette-card-heading"><h2 id="roulette-list-title"><Users size={18} aria-hidden="true" /> Phòng chờ</h2></div>
        {view?.open.length ? <ul className="roulette-room-list">
          {view.open.map(item => <li key={item.id} {...focus(item.id)}>
            <span><MemberName memberId={item.hostId} as="strong" />
              <small>{item.count}/{MYSTERY_ROOM_CAPACITY} người · {item.traps} đạn ảo · {creditLabel(item.stake)}/người</small>
            </span>
            <Button variant="secondary" disabled={blocked} onClick={() => setRequested(item)}>Vào phòng</Button>
          </li>)}
        </ul> : <p className="roulette-empty" role="status">{view ? "Chưa có phòng chờ" : "Đang tải danh sách phòng…"}</p>}
        {view && focusRoomId && !view.open.some(item => item.id === focusRoomId) &&
          <p className="roulette-empty">Phòng được mời đã đầy, bắt đầu hoặc đóng</p>}
      </section>
    </>}
    {room && <div className="roulette-room" {...focus(room.id)}>
      <StakeSummary stake={room.stake} traps={room.traps} players={room.seats.length} locked={!ownWaiting} />
      <div className="roulette-match-layout">
        {ownWaiting ? <section className="roulette-card roulette-ready">
          <div className="roulette-card-heading"><h2>Chờ bắt đầu</h2><span>{room.seats.filter(item => item.ready).length}/{room.seats.length} sẵn sàng</span></div>
          <p>Xác nhận mức cược {creditLabel(room.stake)} để sẵn sàng. Trưởng phòng bắt đầu khi cả phòng đã xác nhận.</p>
          <div className="roulette-buttons">
            <Button disabled={blocked} className="roulette-primary" onClick={() => void submit({
              kind: "ready", requestId: crypto.randomUUID(), roomId: room.id, version: room.version, ready: !seat?.ready,
            })}>{seat?.ready ? "Bỏ sẵn sàng" : "Xác nhận sẵn sàng"}</Button>
            {host && <Button variant="secondary" disabled={blocked || room.seats.length < 2 || room.seats.some(item => !item.ready)}
              onClick={() => roomCommand("start")}>Bắt đầu ván</Button>}
          </div>
          <Button variant="secondary" onClick={() => void copyInvite()}><Link2 size={17} aria-hidden="true" /> Sao chép link mời</Button>
          {inviteStatus && <small role="status">{inviteStatus}</small>}
        </section> : <RoundBoard key={room.id} room={room} memberId={memberId} serverOffset={serverOffset} blocked={blocked}
          onDraw={() => roomCommand("draw")} />}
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
    {create && <Dialog title="Tạo phòng Russian Roulette 3D" onClose={() => setCreate(false)} busy={busy}>
      <form onSubmit={createRoom}>
        <Field label="Số đạn ảo">
          <select name="traps" defaultValue="2">{Array.from({ length: MYSTERY_MAX_TRAPS }, (_, index) =>
            <option value={index + 1} key={index}>{index + 1} / {MYSTERY_TILE_COUNT} ô</option>)}</select>
        </Field>
        <Field label="Mức cược mỗi người (credits)">
          <input type="number" name="stake" min={1} max={maxStake} step={1} inputMode="numeric" defaultValue={Math.min(maxStake, 100)} required />
        </Field>
        <p className="dialog-copy">Mức cược và số đạn ảo được chốt khi tạo phòng. Mọi người sẽ thấy hai thông tin này trước khi xác nhận.</p>
        {operationMessage}
        <FormFooter label="Tạo phòng" busy={blocked} onCancel={() => setCreate(false)} />
      </form>
    </Dialog>}
    {requested && <Dialog title="Vào phòng Russian Roulette 3D" onClose={() => setRequested(undefined)} busy={busy}>
      <p className="dialog-copy">Phòng của <MemberName memberId={requested.hostId} /> có {requested.traps} đạn ảo và mức cược {creditLabel(requested.stake)} mỗi người.</p>
      {operationMessage}
      <div className="roulette-buttons">
        <Button variant="secondary" disabled={blocked} onClick={() => setRequested(undefined)}>Quay lại</Button>
        <Button disabled={blocked} onClick={() => void submit({
          kind: "join", requestId: crypto.randomUUID(), roomId: requested.id,
          version: view?.open.find(item => item.id === requested.id)?.version ?? requested.version,
        })}>Xác nhận vào phòng</Button>
      </div>
    </Dialog>}
    {leaving && <Dialog title={ownWaiting ? "Đóng phòng" : "Rời ván"} onClose={() => setLeaving(false)} busy={busy}>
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
