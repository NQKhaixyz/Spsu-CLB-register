"use client";

import { BookOpen, DoorOpen, Plus, Spade, Square, Users } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { blackjackValue, type BlackjackMove } from "../lib/blackjack";
import { BLACKJACK_ROOM_CAPACITY, BLACKJACK_ROOM_TURN_MS, type BlackjackRoomCommand, type BlackjackRoomView } from "../lib/blackjack-room";
import type { BlackjackFrame } from "../lib/blackjack-presentation";
import { formatCredits } from "../lib/games";
import { BlackjackCards } from "./blackjack";
import { MemberName, useMemberIdentity } from "./member-identity";
import { Avatar, Button, Dialog, Field } from "./ui";

type Room = NonNullable<BlackjackRoomView["own"]>;
const suitSymbol = { spades: "♠", hearts: "♥", clubs: "♣", diamonds: "♦" };
const signed = (cents: number) => (cents > 0 ? "+" : "") + formatCredits(cents);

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
    const initial = after.seats.map(seat => seat.hands[0]);
    for (let pass = 0; pass < 2; pass++) {
      for (let slot = 0; slot <= initial.length; slot++) {
        const house = slot === initial.length;
        frames.push({
          hands: initial.map((hand, index) => ({ ...hand, cards: hand.cards.slice(0, pass + Number(index <= slot)) })),
          dealer: pass || house ? upcard : [], hole: pass === 1 && house,
          motion: { seat: house ? "dealer" : slot, index: pass, phase: "deal" }, duration: 110, status: "Đang chia bài",
        });
      }
    }
  }
  if (after.state === "finished") {
    const flip = { hands, duration: 180, status: "Nhà cái lật bài" };
    frames.push({ ...flip, dealer: upcard, hole: true, motion: { seat: "dealer", index: 1, phase: "flip-back" } });
    frames.push({ ...flip, dealer: after.dealer.slice(0, 2), hole: false, motion: { seat: "dealer", index: 1, phase: "flip-face" } });
    for (let index = 2; index < after.dealer.length; index++)
      frames.push({ hands, dealer: after.dealer.slice(0, index + 1), hole: false,
        motion: { seat: "dealer", index, phase: "deal" }, duration: 230, status: "Nhà cái rút bài" });
  }
  return frames;
}

function WagerField({ max, disabled, label, onWager }: {
  max: number; disabled: boolean; label: string; onWager: (stake: number) => void;
}) {
  const [wager, setWager] = useState<string>();
  const value = wager ?? String(Math.min(100, max) || "");
  const stake = Number(value);
  const valid = Number.isSafeInteger(stake) && stake > 0 && stake <= max;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!disabled && valid) onWager(stake);
  }
  return <form className="blackjack-bet" onSubmit={submit}>
    <Field label="Mức cược (credits)">
      <input type="number" inputMode="numeric" value={value} onChange={event => setWager(event.currentTarget.value)}
        min={1} max={max} step={1} required disabled={disabled || max < 1} />
    </Field>
    <Button type="submit" disabled={disabled || !valid}>{label}</Button>
  </form>;
}

function RoomRoster({ room, memberId, finished, frame }: { room: Room; memberId: string; finished: boolean; frame?: BlackjackFrame }) {
  const identity = useMemberIdentity();
  return <section className="games-card blackjack-room-roster" aria-label="Người trong phòng">
    <h2><Users size={18} aria-hidden="true" /> Người trong phòng <small>{room.seats.length}/{BLACKJACK_ROOM_CAPACITY}</small></h2>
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
              {seat.memberId === room.hostId ? "Chủ phòng" : seat.memberId === memberId ? "Bạn" : seat.left ? "Đã rời bàn" : null}
            </small></div>
            {active && <span className="blackjack-room-turn">Đến lượt</span>}
          </div>
          {room.state === "waiting" && <p>{seat.stake ? `Đã cược ${formatCredits(seat.stake * 100)} credits` : "Chờ đặt cược"}</p>}
          {room.state !== "waiting" && visibleHands.some(hand => hand.cards.length > 0) && <div className="blackjack-room-mini-hands">
            {visibleHands.map((hand, index) => hand.cards.length ? <span key={index}>
              {hand.cards.map(card => card.rank + suitSymbol[card.suit]).join(" ")} · {blackjackValue(hand.cards).total} điểm
            </span> : null)}
          </div>}
          {finished && seat.netCents !== undefined && <strong data-room-net={Math.sign(seat.netCents)}>{signed(seat.netCents)} credits</strong>}
        </li>;
      })}
    </ol>
  </section>;
}

export default function BlackjackRooms({ view, memberId, walletVersion, frame, disabled, hasSolo, onSubmit }: {
  view: BlackjackRoomView; memberId: string; walletVersion: number; frame?: BlackjackFrame; disabled: boolean; hasSolo: boolean;
  onSubmit: (command: BlackjackRoomCommand) => Promise<void>;
}) {
  const [joiningId, setJoiningId] = useState<string>();
  const [leaving, setLeaving] = useState(false);
  const { own: room, open, maxStake } = view;
  const selected = open.find(item => item.id === joiningId);
  const seat = room?.seats.find(item => item.memberId === memberId);
  const inRoom = !!room && room.state !== "finished";
  const finishing = room?.state === "finished" && !frame;
  const allowLobby = !inRoom && !frame;
  const host = room?.hostId === memberId;
  const playing = room?.state === "playing";
  const yourTurn = playing && room.activeMemberId === memberId && !seat?.left;
  const locked = disabled || !!frame;
  const house = frame?.dealer ?? room?.dealer ?? [];
  const hole = frame ? frame.hole : !!playing;
  const seatPosition = room?.seats.findIndex(item => item.memberId === memberId) ?? 0;
  const firstHand = room?.seats.slice(0, seatPosition).reduce((total, item) => total + item.hands.length, 0) ?? 0;
  const hands = frame ? frame.hands.slice(firstHand, firstHand + (seat?.hands.length ?? 0)) : seat?.hands ?? [];

  function changeRoom(kind: "blackjackRoomStart" | "blackjackRoomLeave" | "blackjackRoomNext") {
    if (room && !locked) void onSubmit({ kind, id: room.id, round: room.round });
  }
  function move(choice: BlackjackMove) {
    if (room && yourTurn && !locked)
      void onSubmit({ kind: "blackjackRoomMove", id: room.id, round: room.round, turn: room.turn, move: choice, walletVersion });
  }

  return <div className="blackjack-rooms">
    {room && <div className="blackjack-layout blackjack-room-layout">
      <div className="blackjack-play">
        <div className="blackjack-room-heading">
          <h2>Phòng của <MemberName memberId={room.hostId} /></h2>
          <span aria-label={`${room.seats.length}/${BLACKJACK_ROOM_CAPACITY} người, ván ${room.round}`}>
            {room.seats.length}/{BLACKJACK_ROOM_CAPACITY} · Ván {room.round}
          </span>
        </div>
        {(playing || finishing || frame) && <section className="blackjack-table blackjack-room-table" aria-label="Bàn Blackjack chung">
          <div className="blackjack-dealer">
            <div className="blackjack-seat">
              <h2><Spade size={16} aria-hidden="true" /> Nhà cái</h2>
              {house.length > 0 && <span className="blackjack-score">{blackjackValue(house).total}{hole ? " + ?" : ""} điểm</span>}
            </div>
            <BlackjackCards cards={house} hole={hole} frame={frame} seat="dealer" />
          </div>
          <div className="blackjack-table-line" role="status">
            {frame ? <span>{frame.status}</span> : finishing ? <span>
              <strong>{signed(room.result?.netCents ?? 0)} credits</strong> · Kết thúc ván
            </span> : <span>{yourTurn ? "Đến lượt bạn" : <>Lượt của <MemberName memberId={room.activeMemberId} /></>}</span>}
          </div>
          <div className="blackjack-player">
            <div className="blackjack-seat">
              <h2>Bài của bạn</h2>
              {!frame && room.deadline && <RoomClock deadline={room.deadline} />}
            </div>
            <div className="blackjack-hands" data-split={hands.length === 2 ? "true" : undefined}>
              {hands.map((hand, index) => <div className="blackjack-hand" key={index}
                aria-current={yourTurn && room.handIndex === index ? "step" : undefined}>
                <div className="blackjack-hand-meta">
                  <strong>{hands.length > 1 ? "Tay " + (index + 1) : formatCredits(hand.stake * 100) + " credits"}</strong>
                  {hand.cards.length > 0 && <span>{blackjackValue(hand.cards).total} điểm</span>}
                </div>
                <BlackjackCards cards={hand.cards} frame={frame} seat={firstHand + index} />
              </div>)}
            </div>
          </div>
        </section>}
        <section className="games-card blackjack-controls" aria-label="Thao tác phòng Blackjack">
          {room.state === "waiting" && <>
            <h2>Đang chờ chia bài</h2>
            {seat?.stake ? <p className="games-caption">Bạn đã đặt {formatCredits(seat.stake * 100)} credits</p> :
              <WagerField max={maxStake} disabled={locked} label="Đặt cược" onWager={stake =>
                void onSubmit({ kind: "blackjackRoomBet", id: room.id, round: room.round, stake, walletVersion })} />}
            <div className="blackjack-room-actions">
              {host && <Button disabled={locked || !seat?.stake} onClick={() => changeRoom("blackjackRoomStart")}>Chia bài</Button>}
              <Button variant="secondary" disabled={locked} onClick={() => changeRoom("blackjackRoomLeave")}>Rời phòng</Button>
            </div>
            {host && <p className="games-caption">Chỉ những người đã đặt cược sẽ được chia bài</p>}
          </>}
          {playing && <>
            <h2>{yourTurn ? "Đến lượt bạn" : "Chờ đến lượt"}</h2>
            <div className="blackjack-actions">
              <Button disabled={locked || !yourTurn} onClick={() => move("hit")}><Plus size={17} aria-hidden="true" /> Rút bài</Button>
              <Button variant="secondary" disabled={locked || !yourTurn} onClick={() => move("stand")}><Square size={15} aria-hidden="true" /> Dừng</Button>
              <Button variant="secondary" disabled={locked || !yourTurn || !room.canDouble} onClick={() => move("double")}>Gấp đôi</Button>
              <Button variant="secondary" disabled={locked || !yourTurn || !room.canSplit} onClick={() => move("split")}>Tách bài</Button>
            </div>
            {seat?.left ? <p className="games-caption">Bạn đã rời bàn, kết quả sẽ được ghi khi ván kết thúc</p> :
              <div className="blackjack-room-actions"><Button variant="secondary" disabled={locked} onClick={() => setLeaving(true)}>Rời phòng</Button></div>}
          </>}
          {room.state === "finished" && <>
            <h2>{finishing ? "Kết quả ván" : "Chờ nhà cái"}</h2>
            {finishing && room.result && <div className="blackjack-room-actions">
              <span>Nhận về <strong>{formatCredits(room.result.payoutCents)} credits</strong></span>
              <span>Thay đổi từ phần cược <strong>{signed(room.result.walletChangeCents)} credits</strong></span>
            </div>}
            <div className="blackjack-room-actions">
              {host && <Button disabled={locked || hasSolo} onClick={() => changeRoom("blackjackRoomNext")}>Mở ván mới</Button>}
              <Button variant="secondary" disabled={locked} onClick={() => changeRoom("blackjackRoomLeave")}>Rời phòng</Button>
            </div>
          </>}
        </section>
      </div>
      <RoomRoster room={room} memberId={memberId} finished={!!finishing} frame={frame} />
    </div>}

    {allowLobby && <div className="blackjack-room-lobby">
      <section className="games-card" aria-label="Đặt cược vào phòng">
        <h2>{selected ? <>Vào phòng của <MemberName memberId={selected.hostId} /></> : "Tạo phòng"}</h2>
        <WagerField max={maxStake} disabled={locked || hasSolo || (!!selected && selected.count >= BLACKJACK_ROOM_CAPACITY)}
          label={selected ? "Đặt cược và vào phòng" : "Tạo phòng"} onWager={stake => {
            const command: BlackjackRoomCommand = selected ? { kind: "blackjackRoomJoin", id: selected.id, round: selected.round, stake, walletVersion } :
              { kind: "blackjackRoomCreate", id: crypto.randomUUID(), stake, walletVersion };
            setJoiningId(undefined);
            void onSubmit(command);
          }} />
        {selected && <div className="blackjack-room-actions"><Button variant="secondary" onClick={() => setJoiningId(undefined)}>Bỏ chọn phòng</Button></div>}
        <p className="games-caption">{hasSolo ? "Hoàn tất ván chơi nhanh trước khi vào phòng" : "Chủ phòng có thể chia bài với 1–6 người. Rời phòng trước khi chia được hoàn cược"}</p>
      </section>
      <section className="games-card" aria-label="Phòng đang mở">
        <h2>Phòng đang mở</h2>
        {open.length === 0 ? <p className="games-caption">Chưa có phòng nào đang mở</p> :
          <ul className="games-room-list">
            {open.map(item => <li key={item.id}>
              <div className="games-room-label"><MemberName memberId={item.hostId} as="strong" />
                <span className="games-caption">{item.count}/{BLACKJACK_ROOM_CAPACITY} người</span></div>
              <Button variant="secondary" disabled={locked || hasSolo || item.count >= BLACKJACK_ROOM_CAPACITY} onClick={() => setJoiningId(item.id)}>
                <DoorOpen size={16} aria-hidden="true" /> {item.count >= BLACKJACK_ROOM_CAPACITY ? "Đã đầy" : "Tham gia"}
              </Button>
            </li>)}
          </ul>}
      </section>
    </div>}
    <details className="games-card blackjack-rules">
      <summary><BookOpen size={17} aria-hidden="true" /> Luật phòng</summary>
      <ul>
        <li>Mỗi người cược riêng và đấu với cùng một nhà cái. Kết quả tính riêng cho từng tay.</li>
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
