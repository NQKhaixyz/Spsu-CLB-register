"use client";

import { BookOpen, DoorOpen, Layers2, Plus, RotateCcw, Spade, Square, Users, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { blackjackValue, type BlackjackMove } from "../lib/blackjack";
import { BLACKJACK_ROOM_CAPACITY, BLACKJACK_ROOM_TURN_MS, type BlackjackRoomCommand, type BlackjackRoomView } from "../lib/blackjack-room";
import type { BlackjackFrame } from "../lib/blackjack-presentation";
import { formatCredits } from "../lib/games";
import { BlackjackCards } from "./blackjack";
import { useGameRoomFocus } from "./game-room-focus";
import { useGameSound } from "./game-sound";
import { MemberName, useMemberIdentity } from "./member-identity";
import { Avatar, Button, Dialog, Field } from "./ui";

type Room = NonNullable<BlackjackRoomView["own"]>;
const suitSymbol = { spades: "♠", hearts: "♥", clubs: "♣", diamonds: "♦" };
const signed = (cents: number) => (cents > 0 ? "+" : "") + formatCredits(cents);
const chips = [
  { credits: 1, label: "1", color: "jade" },
  { credits: 25, label: "25", color: "red" },
  { credits: 100, label: "100", color: "blue" },
  { credits: 500, label: "500", color: "violet" },
  { credits: 1000, label: "1K", color: "gold" },
] as const;
type Chip = typeof chips[number];
const draftCredits = (value: string) => {
  const amount = Number(value);
  return Number.isSafeInteger(amount) && amount >= 0 ? amount : 0;
};

function RoomClock({ deadline }: { deadline: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const clock = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(clock);
  }, []);
  return <span className="blackjack-room-clock" aria-label="Thời gian còn lại">{Math.max(0, Math.ceil((deadline - now) / 1000))} giây</span>;
}

export function blackjackRoomFrames(before: Room | undefined, after: Room | undefined): BlackjackFrame[] {
  if (!before || !after || before.id !== after.id || before.round !== after.round ||
      before.state === after.state || after.state === "waiting") return [];
  const hands = after.seats.flatMap(seat => seat.hands);
  const upcard = after.dealer.slice(0, 1);
  const frames: BlackjackFrame[] = [];
  if (before.state === "waiting") {
    const initial = after.seats.flatMap(seat => seat.hands.slice(0, 1));
    for (let pass = 0; pass < 2; pass++) {
      for (let slot = 0; slot <= initial.length; slot++) {
        const house = slot === initial.length;
        frames.push({
          hands: initial.map((hand, index) => ({ ...hand, cards: hand.cards.slice(0, pass + Number(index <= slot)) })),
          dealer: pass || house ? upcard : [], hole: pass === 1 && house,
          motion: { seat: house ? "dealer" : slot, index: pass, phase: "deal" }, duration: 110, status: "Chị Sóc Nâu đang chia bài",
        });
      }
    }
  }
  if (after.state === "finished") {
    const flip = { hands, duration: 180, status: "Chị Sóc Nâu lật bài" };
    frames.push({ ...flip, dealer: upcard, hole: true, motion: { seat: "dealer", index: 1, phase: "flip-back" } });
    frames.push({ ...flip, dealer: after.dealer.slice(0, 2), hole: false, motion: { seat: "dealer", index: 1, phase: "flip-face" } });
    for (let index = 2; index < after.dealer.length; index++)
      frames.push({ hands, dealer: after.dealer.slice(0, index + 1), hole: false,
        motion: { seat: "dealer", index, phase: "deal" }, duration: 230, status: "Chị Sóc Nâu rút bài" });
  }
  return frames;
}

function WagerField({ max, initial, disabled, label, fieldLabel = "Mức cược (credits)", onWager, onChip }: {
  max: number; initial?: number; disabled: boolean; label: string; fieldLabel?: string; onWager: (stake: number) => void; onChip: () => void;
}) {
  const [draft, setDraft] = useState(() => ({
    wager: String(initial ?? 0), history: [] as string[], token: 0, chip: undefined as Chip | undefined,
  }));
  const value = draft.wager;
  const stake = Number(value);
  const valid = Number.isSafeInteger(stake) && stake > 0 && stake <= max;
  const usableStake = draftCredits(value);
  function update(input: string | Chip) {
    setDraft(previous => {
      const chip = typeof input === "string" ? undefined : input;
      const wager = typeof input === "string" ? input : String(draftCredits(previous.wager) + input.credits);
      if (previous.wager === wager || (chip && Number(wager) > max)) return previous;
      return { wager, chip, token: previous.token + 1, history: [...previous.history.slice(-39), previous.wager] };
    });
  }
  function undo() {
    setDraft(previous => {
      const wager = previous.history.at(-1);
      return wager === undefined ? previous : {
        ...previous, wager, history: previous.history.slice(0, -1), chip: undefined,
      };
    });
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!disabled && valid) onWager(stake);
  }
  return <form className="blackjack-bet blackjack-chip-bet" onSubmit={submit}>
    <div className="blackjack-bet-spot">
      <span className="blackjack-token-stack" data-filled={usableStake > 0 || undefined} aria-hidden="true">
        <span /><span /><span />
        {draft.chip && <span key={draft.token} className="blackjack-chip-flight" data-chip={draft.chip.color}>
          {draft.chip.label}
        </span>}
      </span>
      <div><span>Tổng cược đang chọn</span>
        <output aria-live="polite">{formatCredits(usableStake * 100)} <small>credits</small></output>
      </div>
    </div>
    <div className="blackjack-chip-rack" role="group" aria-label="Chọn chip">
      {chips.map(chip => <button key={chip.credits} type="button" className="blackjack-chip" data-chip={chip.color}
        disabled={disabled || usableStake + chip.credits > max} aria-label={`Thêm ${chip.credits} credits`}
        onClick={() => { update(chip); onChip(); }}>
        <span aria-hidden="true">{chip.label}</span>
      </button>)}
    </div>
    <div className="blackjack-chip-tools">
      <button type="button" aria-label="Hoàn tác mức cược" onClick={undo} disabled={disabled || !draft.history.length}>
        <RotateCcw size={14} aria-hidden="true" /> Hoàn tác
      </button>
      <button type="button" aria-label="Xóa mức đang chọn" onClick={() => update("0")} disabled={disabled || value === "0"}>
        <X size={15} aria-hidden="true" /> Xóa lựa chọn
      </button>
    </div>
    <div className="blackjack-chip-entry">
      <Field label={fieldLabel}>
        <input type="number" inputMode="numeric" value={value} onChange={event => update(event.currentTarget.value)}
          min={1} max={max} step={1} required disabled={disabled || max < 1} />
      </Field>
      <Button type="submit" disabled={disabled || !valid}>{label}</Button>
    </div>
  </form>;
}

function RoomRoster({ room, memberId, finished, frame }: { room: Room; memberId: string; finished: boolean; frame?: BlackjackFrame }) {
  const identity = useMemberIdentity();
  return <section className="games-card blackjack-room-roster" aria-label="Người trong phòng">
    <h2><Users size={18} aria-hidden="true" /> Người trong phòng <small>{room.seats.filter(seat => !seat.left).length}</small></h2>
    <ol>
      {room.seats.map((seat, index) => {
        const member = identity?.members.get(seat.memberId);
        const active = !frame && room.activeMemberId === seat.memberId;
        const offset = room.seats.slice(0, index).reduce((total, item) => total + item.hands.length, 0);
        const visibleHands = frame ? frame.hands.slice(offset, offset + seat.hands.length) : seat.hands;
        const received = typeof frame?.motion.seat === "number" && frame.motion.seat >= offset &&
          frame.motion.seat < offset + seat.hands.length;
        return <li key={seat.memberId} aria-current={active ? "step" : undefined} data-dealing={received || undefined}>
          <div className="blackjack-room-seat-label">
            <Avatar size="small" memberId={seat.memberId} name={member?.name ?? "Thành viên"} photoId={member?.avatarId} />
            <div><MemberName memberId={seat.memberId} as="strong" /><small>
              {[seat.memberId === room.hostId && "Chủ phòng", seat.memberId === memberId && "Bạn",
                seat.left ? "Đã rời bàn" : !seat.stake && room.state !== "waiting" ? "Quan sát" : ""].filter(Boolean).join(" · ")}
            </small></div>
            {active && <span className="blackjack-room-turn">Đến lượt</span>}
          </div>
          {room.state === "waiting" && <p>{seat.stake ? `Đã cược ${formatCredits(seat.stake * 100)} credits` : "Chờ đặt cược"}</p>}
          {room.state !== "waiting" && visibleHands.some(hand => hand.cards.length > 0) && <div className="blackjack-room-mini-hands">
            {visibleHands.map((hand, handIdx) => hand.cards.length ? <div className="blackjack-mini-hand" key={handIdx}>
              <div className="blackjack-mini-cards">
                {hand.cards.map((card, cardIdx) => {
                  const red = card.suit === "hearts" || card.suit === "diamonds";
                  return <span key={cardIdx} className="blackjack-mini-card" data-red={red || undefined}>
                    {card.rank}{suitSymbol[card.suit]}
                  </span>;
                })}
              </div>
              <span className="blackjack-mini-score">{blackjackValue(hand.cards).total} điểm</span>
            </div> : null)}
          </div>}
          {finished && seat.netCents !== undefined && <strong data-room-net={Math.sign(seat.netCents)}>{signed(seat.netCents)} credits</strong>}
        </li>;
      })}
    </ol>
  </section>;
}

export default function BlackjackRooms({ view, memberId, walletVersion, frame, disabled, focusRoomId, onSubmit }: {
  view: BlackjackRoomView; memberId: string; walletVersion: number; frame?: BlackjackFrame; disabled: boolean; focusRoomId?: string;
  onSubmit: (command: BlackjackRoomCommand) => Promise<void>;
}) {
  const [leaving, setLeaving] = useState(false);
  const { play, unlock } = useGameSound();
  const { own: room, open, maxStake, stakeLimit } = view;
  const roomAnchor = useGameRoomFocus(focusRoomId ? room?.id ?? focusRoomId : undefined);
  const chosenRoomUnavailable = !!focusRoomId && !open.some(item => item.id === focusRoomId);
  const seat = room?.seats.find(item => item.memberId === memberId);
  const finishing = room?.state === "finished" && !frame;
  const host = room?.hostId === memberId;
  const playing = room?.state === "playing";
  const betCount = room?.seats.filter(item => !!item.stake).length ?? 0;
  const watching = !!room && !seat?.stake;
  const yourTurn = playing && room.activeMemberId === memberId && !seat?.left;
  const locked = disabled || !!frame;
  const house = frame?.dealer ?? room?.dealer ?? [];
  const hole = frame ? frame.hole : !!playing;
  const shown = watching ? room?.seats.find(item => item.memberId === room.activeMemberId) ??
    room?.seats.find(item => item.hands.length) : seat;
  const seatPosition = room?.seats.findIndex(item => item === shown) ?? 0;
  const firstHand = room?.seats.slice(0, seatPosition).reduce((total, item) => total + item.hands.length, 0) ?? 0;
  const hands = frame ? frame.hands.slice(firstHand, firstHand + (shown?.hands.length ?? 0)) : shown?.hands ?? [];
  const lastFrame = useRef<BlackjackFrame | undefined>(undefined);
  const soundRound = useRef<{ id: string; cards: number; announced: boolean } | undefined>(undefined);
  const roundId = room && `${room.id}:${room.round}`;
  const roomCardCount = room?.seats.reduce((sum, item) =>
    sum + item.hands.reduce((count, hand) => count + hand.cards.length, 0), 0) ?? 0;
  const net = room?.result?.netCents;

  useEffect(() => {
    if (frame && frame !== lastFrame.current) {
      if (frame.motion.phase === "deal") play("deal");
      if (frame.motion.phase === "flip-face") play("card");
    }
    lastFrame.current = frame;
  }, [frame, play]);

  useEffect(() => {
    const prior = soundRound.current;
    if (!roundId || prior?.id !== roundId) {
      soundRound.current = roundId ? { id: roundId, cards: roomCardCount, announced: finishing } : undefined;
      return;
    }
    const drew = roomCardCount > prior.cards;
    prior.cards = roomCardCount;
    if (finishing && net !== undefined && !prior.announced) {
      const timer = window.setTimeout(() => {
        prior.announced = true;
        if (net !== 0) play(net > 0 ? "gain" : "loss");
      }, 90);
      return () => window.clearTimeout(timer);
    }
    if (playing && !frame && drew) {
      const timer = window.setTimeout(() => play("deal"), 40);
      return () => window.clearTimeout(timer);
    }
  }, [roundId, roomCardCount, finishing, playing, frame, net, play]);

  function changeRoom(kind: "blackjackRoomStart" | "blackjackRoomLeave" | "blackjackRoomNext") {
    if (room && !locked) void onSubmit({ kind, id: room.id, round: room.round });
  }
  function move(choice: BlackjackMove) {
    if (room && yourTurn && !locked)
      void onSubmit({ kind: "blackjackRoomMove", id: room.id, round: room.round, turn: room.turn, move: choice, walletVersion });
  }
  function bet(stake: number, next = false) {
    if (room && !locked && !seat?.left) void onSubmit({
      kind: "blackjackRoomBet", id: room.id, round: room.round, stake, walletVersion,
      ...(next ? { next: true as const } : {}),
    });
  }

  return <div className="blackjack-rooms" onPointerDownCapture={unlock} onClickCapture={unlock}>
    {room && <div className="blackjack-layout blackjack-room-layout game-active-stage">
      <div className="blackjack-play">
        <div className="blackjack-room-heading" {...roomAnchor(room.id)}>
          <h2>Phòng của <MemberName memberId={room.hostId} /></h2>
          <span aria-label={`${betCount}/${BLACKJACK_ROOM_CAPACITY} người cược, ván ${room.round}`}>
            {betCount}/{BLACKJACK_ROOM_CAPACITY} cược · Ván {room.round}
          </span>
        </div>
        {focusRoomId && room.id !== focusRoomId && <p className="games-note" role="status">
          {chosenRoomUnavailable ? "Phòng đã chọn vừa đóng. Bạn đang ở phòng của mình" : "Bạn đang ở phòng khác. Rời phòng này để vào phòng đã chọn"}
        </p>}
        <section className="blackjack-table blackjack-room-table" data-state={room.state} aria-label="Bàn Xì Dách Chị Sóc Nâu">
          <p className="blackjack-felt-watermark" aria-hidden="true">XÌ DÁCH TRẢ 3:2 · CHỊ SÓC NÂU RÚT TỚI 17</p>
          <div className="blackjack-dealer">
            <div className="blackjack-seat">
              <h2><Spade size={16} aria-hidden="true" /> Chị Sóc Nâu chia bài</h2>
              {house.length > 0 && <span className="blackjack-score">{blackjackValue(house).total}{hole ? " + ?" : ""} điểm</span>}
            </div>
            <BlackjackCards cards={house} hole={hole} frame={frame} seat="dealer" />
          </div>
          <div className="blackjack-table-line" role="status" data-outcome={finishing && net !== undefined ? (net > 0 ? "win" : net < 0 ? "loss" : "push") : undefined}>
            {frame ? <span>{frame.status}</span> : finishing ? <span>
              {room.result && <><strong>{signed(room.result.netCents)} credits</strong> · </>}Kết thúc ván
            </span> : room.state === "waiting" ? <span>Bàn đang nhận cược</span> :
              <span>{yourTurn ? "Đến lượt bạn" : <>Lượt của <MemberName memberId={room.activeMemberId} /></>}</span>}
          </div>
          {room.state === "waiting" ? <div className="blackjack-table-betting">
            {seat?.stake ? <p>Đang giữ cược {formatCredits(seat.stake * 100)} credits</p> :
              !!room.nextStake && room.nextStake > maxStake && <p>Số dư chưa đủ cho mức cược đã chọn</p>}
            {!seat?.stake && betCount >= BLACKJACK_ROOM_CAPACITY ?
              <p>Ván này đủ 6 người cược. Bạn có thể quan sát và chờ ván sau</p> :
              <WagerField key={`${room.round}:cược:${seat?.stake ?? room.nextStake ?? 0}`}
                max={maxStake} initial={seat?.stake ?? room.nextStake} disabled={locked}
                label={seat?.stake ? "Lưu mức cược" : "Đặt cược"} onWager={stake => bet(stake)} onChip={() => play("chip")} />}
          </div> : <div className="blackjack-player">
            <div className="blackjack-seat">
              <h2>{watching && shown ? <>Bài của <MemberName memberId={shown.memberId} /></> : "Bài của bạn"}</h2>
              {!frame && room.deadline && <RoomClock deadline={room.deadline} />}
            </div>
            <div className="blackjack-hands" data-split={hands.length === 2 ? "true" : undefined}>
              {hands.map((hand, index) => <div className="blackjack-hand" key={index}
                aria-current={yourTurn && room.handIndex === index ? "step" : undefined}>
                <div className="blackjack-hand-meta">
                  <strong className="blackjack-hand-chip">
                    <span aria-hidden="true" />{hands.length > 1 && `Tay ${index + 1} · `}{formatCredits(hand.stake * 100)} credits
                  </strong>
                  {hand.cards.length > 0 && <span className="blackjack-score">{blackjackValue(hand.cards).total} điểm</span>}
                </div>
                <BlackjackCards cards={hand.cards} frame={frame} seat={firstHand + index} />
              </div>)}
            </div>
          </div>}
        </section>
        <section className="games-card blackjack-controls" aria-label="Thao tác phòng Blackjack">
          {room.state === "waiting" && <>
            <div className="blackjack-controls-heading">
              <h2>Đang chờ chia bài</h2>
              {host && <span className="games-caption">Chỉ người đã đặt cược được chia bài</span>}
            </div>
            <div className="blackjack-room-actions">
              {host && <Button disabled={locked || !betCount} onClick={() => changeRoom("blackjackRoomStart")}>Chia bài</Button>}
              {(!!seat?.stake || !!room.nextStake) && <Button variant="secondary" disabled={locked} onClick={() => bet(0)}>Bỏ cược</Button>}
              <Button variant="secondary" disabled={locked} onClick={() => changeRoom("blackjackRoomLeave")}>Rời phòng</Button>
            </div>
          </>}
          {playing && <>
            <div className="blackjack-controls-heading">
              <h2>{watching ? "Bạn đang quan sát" : yourTurn ? "Đến lượt bạn" : "Chờ đến lượt"}</h2>
              {!seat?.left && <Button variant="secondary" className="blackjack-leave-inline" disabled={locked}
                onClick={() => watching ? changeRoom("blackjackRoomLeave") : setLeaving(true)}>Rời phòng</Button>}
            </div>
            {watching && <p className="games-caption">Bạn có thể chọn mức cược cho ván tiếp theo</p>}
            {!watching && <div className="blackjack-actions">
              <Button disabled={locked || !yourTurn} onClick={() => move("hit")}><Plus size={17} aria-hidden="true" /> Rút bài</Button>
              <Button variant="secondary" className="bj-stand-btn" disabled={locked || !yourTurn} onClick={() => move("stand")}><Square size={15} aria-hidden="true" /> Dừng</Button>
              <Button variant="secondary" className="bj-double-btn" disabled={locked || !yourTurn || !room.canDouble} onClick={() => move("double")}>Gấp đôi</Button>
              <Button variant="secondary" className="bj-split-btn" disabled={locked || !yourTurn || !room.canSplit} onClick={() => move("split")}><Layers2 size={16} aria-hidden="true" /> Tách bài</Button>
            </div>}
            {seat?.left && <p className="games-caption">Bạn đã rời bàn, kết quả sẽ được ghi khi ván kết thúc</p>}
          </>}
          {room.state === "finished" && <>
            <h2>{finishing ? "Kết quả ván" : "Chờ Chị Sóc Nâu"}</h2>
            {finishing && room.result && <div className="blackjack-room-actions">
              <span>Nhận về <strong>{formatCredits(room.result.payoutCents)} credits</strong></span>
              <span>Thay đổi từ phần cược <strong>{signed(room.result.walletChangeCents)} credits</strong></span>
            </div>}
            <div className="blackjack-room-actions">
              {host && <Button disabled={locked} onClick={() => changeRoom("blackjackRoomNext")}>Mở ván mới</Button>}
              <Button variant="secondary" disabled={locked} onClick={() => changeRoom("blackjackRoomLeave")}>Rời phòng</Button>
            </div>
          </>}
          {room.state !== "waiting" && !seat?.left && <details className="blackjack-next-wager">
            <summary>Mức cược ván sau{room.nextStake ? ` · ${formatCredits(room.nextStake * 100)} credits` : ""}</summary>
            <p className="games-caption">Phòng sẽ dùng mức đã chọn khi mở ván mới nếu số dư đủ và còn chỗ</p>
            <WagerField key={`${room.round}:ván-sau:${room.nextStake ?? 0}`} max={stakeLimit} initial={room.nextStake} disabled={locked}
              fieldLabel="Mức cược ván sau (credits)" label="Lưu cược ván sau"
              onWager={stake => bet(stake, true)} onChip={() => play("chip")} />
            {!!room.nextStake && <Button variant="secondary" disabled={locked} onClick={() => bet(0, true)}>Bỏ cược ván sau</Button>}
          </details>}
        </section>
      </div>
      <RoomRoster room={room} memberId={memberId} finished={!!finishing} frame={frame} />
    </div>}

    {!room && !frame && <div className="blackjack-room-lobby">
      <section className="games-card" aria-label="Tạo phòng Blackjack">
        <h2>Tạo phòng</h2>
        <p className="games-caption">Mỗi người chọn mức cược sau khi vào phòng. Mỗi ván chia bài cho tối đa 6 người</p>
        <Button disabled={locked} onClick={() => void onSubmit({ kind: "blackjackRoomCreate", id: crypto.randomUUID() })}>Tạo phòng</Button>
      </section>
      <section className="games-card" aria-label="Phòng đang mở">
        <h2>Phòng đang mở</h2>
        {chosenRoomUnavailable && <p className="games-note" role="status">Phòng Blackjack đã chọn vừa đóng</p>}
        {open.length === 0 ? <p className="games-caption">Chưa có phòng nào đang mở</p> :
          <ul className="games-room-list">
            {open.map(item => <li key={item.id} {...roomAnchor(item.id)}>
              <div className="games-room-label"><MemberName memberId={item.hostId} as="strong" />
                <span className="games-caption">{item.count} người · {item.state === "playing" ? "Đang chơi" : item.state === "finished" ? "Chờ ván mới" : "Đang nhận cược"}</span></div>
              <Button variant="secondary" disabled={locked} onClick={() => void onSubmit({ kind: "blackjackRoomJoin", id: item.id })}>
                <DoorOpen size={16} aria-hidden="true" /> {item.state === "playing" ? "Vào xem" : "Vào phòng"}
              </Button>
            </li>)}
          </ul>}
      </section>
    </div>}
    <details className="games-card blackjack-rules">
      <summary><BookOpen size={17} aria-hidden="true" /> Luật phòng</summary>
      <ul>
        <li>Mỗi người cược riêng và cùng đấu với Chị Sóc Nâu chia bài. Kết quả tính riêng cho từng tay.</li>
        <li>Phòng đang chơi mở cho người xem. Khi chủ phòng mở ván mới, người xem có thể đặt cược và vào ván.</li>
        <li>Mức cược được giữ cho các ván sau. Sau khi chia bài, thay đổi cược sẽ áp dụng từ ván tiếp theo.</li>
        <li>Có {BLACKJACK_ROOM_TURN_MS / 1000} giây cho mỗi thao tác. Hết giờ hoặc rời bàn giữa ván sẽ tự Dừng các tay còn lại.</li>
        <li>Khi đổi ví Cupid giữa ván, bàn sẽ dừng để chốt credits.</li>
      </ul>
    </details>
    {leaving && room && <Dialog title="Rời phòng Blackjack" busy={locked} onClose={() => setLeaving(false)}>
      <p>Các tay chưa chơi xong sẽ tự Dừng và tính kết quả khi ván kết thúc.</p>
      <div className="blackjack-room-actions">
        <Button variant="secondary" onClick={() => setLeaving(false)}>Quay lại</Button>
        <Button disabled={locked} onClick={() => { setLeaving(false); changeRoom("blackjackRoomLeave"); }}>Xác nhận rời phòng</Button>
      </div>
    </Dialog>}
  </div>;
}
