"use client";

import { CirclePlus, CookingPot, Copy, Crosshair, Fish, Flame, Heart, Layers, LockKeyhole, Play, Popcorn, Shield, Snowflake, Sparkles, Users } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { kitchenCards, kitchenDrawLimit, kitchenHeatLimit, kitchenLaps } from "../lib/cat-kitchen";
import { animalDuelCanPlay, animalDuelCapacity, animalDuelLabels, animalDuelLives, animalDuelMaxRounds, type AnimalDuelMove } from "../lib/animal-duel";
import { meoNoCards, meoNoGoal, meoNoLaps } from "../lib/meo-no";
import { NOI_TU_MAX_STAKE, partyBotId, partyGameInfo, supportsPartyBot, type PartyGame } from "../lib/party-game-info";
import type { PartyCommand, PartyView } from "../lib/party-games";
import { displayMessage } from "../lib/display-message";
import { useGameRoomFocus } from "./game-room-focus";
import { MemberName as ClubMemberName, useMemberIdentity } from "./member-identity";
import { Button, Field } from "./ui";

type Room = NonNullable<PartyView["room"]>;
type Round = NonNullable<Room["round"]>;
type Move = Extract<PartyCommand, { step: number }>["action"];
type SendMove = (action: Move, value?: string) => Promise<boolean>;
const roleNames = { wolf: "Sói", seer: "Tiên tri", villager: "Dân làng" } as const;
const numberFormat = new Intl.NumberFormat("vi-VN");

function MemberName({ memberId, className }: { memberId: string; className?: string }) {
  return memberId === partyBotId ? <span className={className}>Bot</span> : <ClubMemberName memberId={memberId} className={className} />;
}

async function readPartyView(response: Response) {
  const data = await response.json() as PartyView & { error?: string };
  if (!response.ok) throw new Error(data.error || "Chưa tải được phòng chơi.");
  return data;
}

function remaining(at: number, offset: number) {
  return Math.max(0, Math.ceil((at - Date.now() - offset) / 1000));
}

function TurnClock({ at, offset }: { at: number; offset: number }) {
  const [seconds, setSeconds] = useState(() => remaining(at, offset));
  useEffect(() => {
    const tick = () => setSeconds(remaining(at, offset));
    tick();
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [at, offset]);
  return <span className="party-clock" aria-label={seconds + " giây còn lại"}>{seconds} giây</span>;
}

function TextMove({ label, name, submitLabel, maxLength, busy, defaultValue, onSend }: {
  label: string; name: string; submitLabel: string; maxLength: number; busy: boolean; defaultValue?: string;
  onSend: (text: string) => Promise<boolean>;
}) {
  const [text, setText] = useState(defaultValue ?? "");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (text.trim() && await onSend(text.trim())) setText("");
  }
  return <form className="party-text-form" onSubmit={submit}>
    <Field label={label}>
      <input name={name} value={text} onChange={event => setText(event.currentTarget.value)}
        required maxLength={maxLength} autoComplete="off" />
    </Field>
    <Button type="submit" disabled={busy || !text.trim()}>{submitLabel}</Button>
  </form>;
}

function Secret({ label, children }: { label: string; children: ReactNode }) {
  const [visible, setVisible] = useState(false);
  return <div className="party-secret">
    <Button variant="secondary" aria-pressed={visible} onClick={() => setVisible(value => !value)}>
      <LockKeyhole size={17} aria-hidden="true" /> {visible ? "Ẩn " : "Xem "}{label}
    </Button>
    {visible && <div className="party-secret-detail">{children}</div>}
  </div>;
}

function ChooseMember({ ids, chosen, label, busy, onChoose }: {
  ids: string[]; chosen?: string; label: string; busy: boolean; onChoose: (id: string) => Promise<boolean>;
}) {
  const [target, setTarget] = useState("");
  if (chosen) return <p className="party-note">Đã chọn <MemberName memberId={chosen} /></p>;
  const selected = ids.includes(target) ? target : "";
  return <div>
    <div className="party-targets" role="group" aria-label={label}>
      {ids.map(id => <Button key={id} variant={id === selected ? "primary" : "secondary"} aria-pressed={id === selected}
        onClick={() => setTarget(id)} disabled={busy}><MemberName memberId={id} /></Button>)}
    </div>
    <Button disabled={!selected || busy} onClick={() => { void onChoose(selected); }}>{label}</Button>
  </div>;
}

function WolvesPlay({ round, step, memberId, busy, move }: {
  round: Extract<Round, { kind: "ma-soi" }>; step: number; memberId: string; busy: boolean; move: SendMove;
}) {
  const alive = round.alive.includes(memberId);
  const title = round.phase === "night" ? "Đêm " + round.night : round.phase === "day" ? "Thảo luận ngày " + round.night : "Bỏ phiếu ngày " + round.night;
  const targets = round.alive.filter(id => id !== memberId);
  return <div className="party-play">
    <h3>{title}</h3>
    <Secret label="vai trò">
      <strong>{round.role ? roleNames[round.role] : ""}</strong>
      {round.allies.some(id => id !== memberId) && <p>Đồng đội {round.allies.filter(id => id !== memberId)
        .map(id => <MemberName key={id} memberId={id} className="party-ally" />)}</p>}
      {round.inspected && <p><MemberName memberId={round.inspected.memberId} /> thuộc {round.inspected.wolf ? "phe Sói" : "phe Làng"}.</p>}
    </Secret>
    {!alive ? <p className="party-note">Bạn đang theo dõi phần còn lại của ván.</p> : round.phase === "day" ? <>
      <p>Thảo luận trong phòng rồi xác nhận sẵn sàng bỏ phiếu.</p>
      <Button disabled={busy || round.ready} onClick={() => { void move("ready"); }}>
        {round.ready ? "Đã sẵn sàng" : "Sẵn sàng bỏ phiếu"} · {round.readyCount}/{round.alive.length}
      </Button>
    </> : round.phase === "vote" ? <>
      <p>Đã bỏ phiếu {round.voteCount ?? 0}/{round.alive.length}</p>
      <ChooseMember key={step} ids={targets} chosen={round.chosen} label="Bỏ phiếu" busy={busy} onChoose={id => move("vote", id)} />
    </> : round.role === "wolf" ? <ChooseMember key={step} ids={targets.filter(id => !round.allies.includes(id))}
      chosen={round.chosen} label="Chốt mục tiêu" busy={busy} onChoose={id => move("vote", id)} />
      : round.role === "seer" ? <ChooseMember key={step} ids={targets}
        chosen={round.inspected?.night === round.night ? round.inspected.memberId : undefined}
        label="Soi vai trò" busy={busy} onChoose={id => move("inspect", id)} />
      : <p className="party-note">Làng đang ngủ. Chờ bình minh.</p>}
  </div>;
}

function SpyPlay({ round, players, step, memberId, busy, move }: {
  round: Extract<Round, { kind: "gian-diep" }>; players: string[]; step: number; memberId: string; busy: boolean; move: SendMove;
}) {
  const clueSent = round.clues.some(clue => clue.memberId === memberId);
  return <div className="party-play">
    <h3>{round.phase === "clue" ? "Gửi gợi ý" : "Tìm gián điệp"}</h3>
    <Secret label="từ khóa"><strong>{round.word}</strong></Secret>
    {round.clues.length > 0 && <ul className="party-clues" aria-label="Các gợi ý">
      {round.clues.map(clue => <li key={clue.memberId}><strong><MemberName memberId={clue.memberId} /></strong>
        <p>{clue.text}</p></li>)}
    </ul>}
    {round.phase === "clue" ? clueSent ? <p className="party-note">Đã gửi gợi ý · {round.clues.length}/{players.length}</p>
      : <TextMove label="Gợi ý về từ khóa" name="clue" submitLabel="Gửi gợi ý" maxLength={120} busy={busy} onSend={text => move("clue", text)} />
      : <ChooseMember key={step} ids={players.filter(id => id !== memberId)} chosen={round.chosen} label="Bỏ phiếu tìm gián điệp"
        busy={busy} onChoose={id => move("vote", id)} />}
  </div>;
}

function WordPlay({ round, step, memberId, busy, move }: {
  round: Extract<Round, { kind: "noi-tu" }>; step: number; memberId: string; busy: boolean; move: SendMove;
}) {
  const mine = round.turn === memberId;
  return <div className="party-play">
    <h3>{mine ? "Đến lượt bạn" : "Lượt nối từ của"} {!mine && <MemberName memberId={round.turn} />}</h3>
    <div className="party-word-board">
      <span>Cụm gần nhất</span><strong>{round.chain.at(-1)?.phrase}</strong>
      <span>Nối bằng tiếng <b>{round.lead}</b></span>
    </div>
    {mine && <div className="party-word-actions">
      <TextMove key={step} label="Cụm hai tiếng" name="phrase" submitLabel="Nối từ" maxLength={50}
        defaultValue={round.lead + " "} busy={busy} onSend={text => move("word", text)} />
      <Button variant="secondary" disabled={busy} onClick={() => { void move("pass"); }}>Bỏ lượt</Button>
    </div>}
    <ol className="party-word-history" aria-label="Chuỗi từ">
      {round.chain.slice(-10).reverse().map(entry => <li key={entry.phrase}>
        <strong>{entry.phrase}</strong><small>{entry.memberId ? <MemberName memberId={entry.memberId} /> : "Từ mở đầu"}</small>
      </li>)}
    </ol>
  </div>;
}

function FishingPlay({ round, memberId, busy, move }: {
  round: Extract<Round, { kind: "meo-san-ca" }>; memberId: string; busy: boolean; move: SendMove;
}) {
  const mine = round.turn === memberId;
  const card = round.lastCard;
  return <div className="party-play">
    <h3>Vòng {round.lap}/3 · {mine ? "Đến lượt bạn" : <MemberName memberId={round.turn} />}</h3>
    <div className="party-fish-board">
      <div className="party-fish-card" data-wave={card === "wave"} aria-hidden="true">{card === "wave" ? "🌊" : card === 3 ? "🐡" : card === 2 ? "🐠" : "🐟"}</div>
      <div><strong>{round.catch} cá</strong><p>Đang giữ trong lượt · Đã rút {round.draws}/3</p></div>
    </div>
    {mine && <div className="party-actions">
      <Button disabled={busy} onClick={() => { void move("draw"); }}><Fish size={17} aria-hidden="true" /> Rút thẻ</Button>
      <Button variant="secondary" disabled={busy || !round.catch} onClick={() => { void move("bank"); }}>Cất cá vào giỏ</Button>
    </div>}
    <ul className="party-standings" aria-label="Số cá trong giỏ">
      {round.scores.map(score => <li key={score.memberId}><MemberName memberId={score.memberId} /><strong>{score.fish} cá</strong></li>)}
    </ul>
  </div>;
}

type KitchenRound = Extract<Round, { kind: "bep-meo" }>;

function KitchenScores({ scores }: { scores: KitchenRound["scores"] }) {
  return <ul className="party-standings" aria-label="Số phần đã bày">
    {scores.map(score => <li key={score.memberId}>
      <MemberName memberId={score.memberId} /><strong>{score.served} phần</strong>
    </li>)}
  </ul>;
}

function KitchenPlay({ round, memberId, busy, move }: { round: KitchenRound; memberId: string; busy: boolean; move: SendMove }) {
  const mine = round.turn === memberId;
  const card = round.lastCard && kitchenCards[round.lastCard];
  return <div className="party-play">
    <h3>Vòng {round.lap}/{kitchenLaps} · {mine ? "Đến lượt bạn" : <MemberName memberId={round.turn} />}</h3>
    <div className="party-kitchen-board">
      <div className="party-kitchen-heat" data-hot={round.heat >= 3}>
        <div><span><Flame size={18} aria-hidden="true" /> Nhiệt bếp chung</span><strong>{round.heat}/{kitchenHeatLimit}</strong></div>
        <div className="party-kitchen-meter" role="meter" aria-label="Nhiệt bếp chung" aria-valuemin={0}
          aria-valuenow={round.heat} aria-valuemax={kitchenHeatLimit}>
          {Array.from({ length: kitchenHeatLimit }, (_, index) => <i key={index} data-lit={index < round.heat} />)}
        </div>
      </div>
      <div className="party-kitchen-draw">
        <div className="party-kitchen-card" aria-hidden="true">{card ? card.icon : "🍲"}</div>
        <div>
          <strong>{round.portions} phần chưa bày</strong>
          <p>Đã rút {round.draws}/{kitchenDrawLimit} thẻ{card && ` · Thẻ gần nhất ${card.name.toLowerCase()}`}</p>
        </div>
      </div>
    </div>
    {mine && <div className="party-actions">
      <Button disabled={busy} onClick={() => { void move("draw"); }}><CookingPot size={17} aria-hidden="true" /> Rút nguyên liệu</Button>
      <Button variant="secondary" disabled={busy || round.cooled || round.heat === 0} onClick={() => { void move("cool"); }}>
        <Snowflake size={17} aria-hidden="true" /> Làm mát
      </Button>
      <Button variant="secondary" disabled={busy} onClick={() => { void move("bank"); }}>{round.portions ? "Bày món" : "Qua lượt"}</Button>
    </div>}
    <KitchenScores scores={round.scores} />
  </div>;
}

function RoundBoard({ room, memberId, busy, move }: { room: Room; memberId: string; busy: boolean; move: SendMove }) {
  const round = room.round;
  if (!round) return null;
  if (round.kind === "ma-soi") return <WolvesPlay round={round} step={room.step} memberId={memberId} busy={busy} move={move} />;
  if (round.kind === "gian-diep") return <SpyPlay round={round} step={room.step} players={room.seats.filter(seat => !seat.left).map(seat => seat.memberId)}
    memberId={memberId} busy={busy} move={move} />;
  if (round.kind === "noi-tu") return <WordPlay round={round} step={room.step} memberId={memberId} busy={busy} move={move} />;
  if (round.kind === "bep-meo") return <KitchenPlay round={round} memberId={memberId} busy={busy} move={move} />;
  if (round.kind === "dau-thu") return <AnimalDuelPlay round={round} memberId={memberId} busy={busy} move={move} />;
  if (round.kind === "meo-no") return <MeoNoPlay round={round} memberId={memberId} busy={busy} move={move} />;
  return <FishingPlay round={round} memberId={memberId} busy={busy} move={move} />;
}

type DuelView = Extract<Round, { kind: "dau-thu" }>;
const duelCards = [
  { action: "charge", icon: CirclePlus, description: "+1 hạt" },
  { action: "guard", icon: Shield, description: "Đỡ 1 điểm mất tim" },
  { action: "shoot", icon: Crosshair, description: "Dùng 1 hạt" },
  { action: "burst", icon: Sparkles, description: `Dùng ${animalDuelCapacity} hạt` },
] as const;

function AnimalDuelPlayers({ round, complete = false }: { round: DuelView; complete?: boolean }) {
  return <ul className="animal-duel-players" aria-label="Thú trong bàn">
    {round.fighters.map(fighter => <li key={fighter.memberId} data-out={fighter.left || !fighter.lives}>
      <span className="animal-duel-animal" aria-hidden="true">{fighter.animal}</span>
      <div className="animal-duel-player">
        <strong><MemberName memberId={fighter.memberId} /></strong>
        <div className="animal-duel-stats">
          <span><Heart size={14} aria-hidden="true" /> {fighter.lives}/{animalDuelLives} tim</span>
          <span>{fighter.ammo}/{animalDuelCapacity} hạt</span>
        </div>
      </div>
      {(fighter.left || !fighter.lives || !complete && round.ready.includes(fighter.memberId)) &&
        <small>{fighter.left ? "Đã rời bàn" : !fighter.lives ? "Hết tim" : "Đã chọn"}</small>}
    </li>)}
  </ul>;
}

function AnimalDuelReveal({ previous }: { previous?: DuelView["previous"] }) {
  if (!previous) return null;
  return <details className="animal-duel-reveal" key={previous.number}>
    <summary>Thẻ đã lật ở vòng {previous.number}</summary>
    <ul aria-label={`Kết quả vòng ${previous.number}`}>
      {previous.moves.map(({ memberId, move, damage, blocked }) => <li key={memberId}>
        <MemberName memberId={memberId} />
        <span>{animalDuelLabels[move.action]}{move.action === "shoot" && <> → <MemberName memberId={move.target} /></>}
          {blocked > 0 && " · Đã đỡ 1"}{damage > 0 && ` · Mất ${damage} tim`}</span>
      </li>)}
    </ul>
  </details>;
}

function AnimalDuelPlay({ round, memberId, busy, move }: { round: DuelView; memberId: string; busy: boolean; move: SendMove }) {
  const [target, setTarget] = useState("");
  const members = useMemberIdentity()?.members;
  const active = round.fighters.filter(fighter => !fighter.left && fighter.lives > 0);
  const mine = active.find(fighter => fighter.memberId === memberId);
  const rivals = active.filter(fighter => fighter.memberId !== memberId);
  const currentTarget = rivals.find(fighter => fighter.memberId === target) ?? rivals[0];
  return <div className="party-play">
    <h3>Vòng {round.number}/{animalDuelMaxRounds}</h3>
    <AnimalDuelPlayers round={round} />
    {mine && !round.ownMove && <>
      {mine.ammo > 0 && rivals.length > 1 && <Field label="Mục tiêu bắn hạt">
        <select value={currentTarget?.memberId ?? ""} onChange={event => setTarget(event.target.value)} disabled={busy}>
          {rivals.map(rival => <option key={rival.memberId} value={rival.memberId}>
            {rival.animal} {rival.memberId === partyBotId ? "Bot" : members?.get(rival.memberId)?.name ?? "Thành viên"}
          </option>)}
        </select>
      </Field>}
      <div className="animal-duel-cards" role="group" aria-label="Chọn thẻ đấu">
        {duelCards.map(({ action, icon: Icon, description }) => {
          const card: AnimalDuelMove = action === "shoot" ? { action, target: currentTarget?.memberId ?? "" } : { action };
          return <button key={action} type="button" className="animal-duel-card" data-action={action}
            aria-label={animalDuelLabels[action]} disabled={busy || !animalDuelCanPlay(card, mine, active)}
            onClick={() => { void move("duel", card.action === "shoot" ? `shoot:${card.target}` : card.action); }}>
            <Icon size={23} aria-hidden="true" />
            <strong>{animalDuelLabels[action]}</strong>
            <small>{description}</small>
          </button>;
        })}
      </div>
    </>}
    {!mine && <p className="party-note">Bạn đã hết tim. Có thể xem đến khi ván kết thúc.</p>}
    {round.ownMove && <p className="party-note" role="status">Đã chọn {animalDuelLabels[round.ownMove.action]}. Đang chờ lật thẻ.</p>}
    <AnimalDuelReveal previous={round.previous} />
  </div>;
}

type MeoNoView = Extract<Round, { kind: "meo-no" }>;

function MeoNoScores({ scores, turn }: { scores: MeoNoView["scores"]; turn?: string }) {
  return <ul className="meo-no-scores" aria-label="Giỏ bắp của người chơi">
    {scores.map(score => <li key={score.memberId} data-turn={score.memberId === turn}>
      <div><MemberName memberId={score.memberId} />{score.left && <small>Đã rời bàn</small>}</div>
      <span>{score.basket} trong giỏ</span>
      <strong>{score.saved}/{meoNoGoal} đã chốt</strong>
    </li>)}
  </ul>;
}

function MeoNoLastCard({ last }: { last: MeoNoView["last"] }) {
  if (!last) return null;
  const card = meoNoCards[last.card];
  return <div className="meo-no-reveal" data-burst={last.card === "left" || last.card === "right"}>
    <span aria-hidden="true">{card.icon}</span>
    <div>
      <strong>Lá vừa rút · {card.label}</strong>
      <p><MemberName memberId={last.memberId} />{card.points > 0 && ` · +${card.points} bắp${last.card === "rain" ? " mỗi giỏ" : ""}`}</p>
      {last.lost.length > 0 && <ul aria-label="Giỏ mất bắp">{last.lost.map(({ memberId, amount }) =>
        <li key={memberId}><MemberName memberId={memberId} /> · Mất {amount} bắp</li>)}</ul>}
    </div>
  </div>;
}

function MeoNoPlay({ round, memberId, busy, move }: { round: MeoNoView; memberId: string; busy: boolean; move: SendMove }) {
  const mine = round.turn === memberId;
  const basket = round.scores.find(score => score.memberId === memberId)?.basket ?? 0;
  return <div className="party-play">
    <h3>Vòng {round.lap}/{meoNoLaps} · {mine ? "Đến lượt bạn" : <MemberName memberId={round.turn} />}</h3>
    <div className="meo-no-deck"><Layers size={20} aria-hidden="true" /> <strong>Còn {round.remaining} lá</strong>
      <span>{round.bursts} lá nổ</span></div>
    <MeoNoLastCard last={round.last} />
    {mine && <div className="party-actions" role="group" aria-label="Chọn rút thẻ hoặc chốt giỏ">
      <Button disabled={busy} onClick={() => { void move("draw"); }}><Layers size={17} aria-hidden="true" /> Rút thẻ</Button>
      <Button variant="secondary" disabled={busy || !basket} onClick={() => { void move("bank"); }}>
        <Popcorn size={17} aria-hidden="true" /> Chốt giỏ
      </Button>
    </div>}
    <MeoNoScores scores={round.scores} turn={round.turn} />
  </div>;
}

function GameResult({ room }: { room: Room }) {
  if (!room.result) return null;
  const { winners, text, wager } = room.result;
  const roles = room.round?.kind === "ma-soi" ? room.round.roles : undefined;
  const spy = room.round?.kind === "gian-diep" ? room.round.reveal : undefined;
  const scores = room.round?.kind === "meo-san-ca" ? [...room.round.scores].sort((a, b) => b.fish - a.fish) : undefined;
  return <div className="party-play party-result" role="status">
    <h3>{text}</h3>
    {!!winners.length && <ul className="party-winners" aria-label="Người thắng">
      {winners.map(id => <li key={id}>🏆 <MemberName memberId={id} /></li>)}
    </ul>}
    {wager && <p>{wager.refunded ? "Đã hoàn cược" : "Thưởng"} · <strong>{numberFormat.format(wager.potCents / 100)} hạt dẻ</strong></p>}
    {spy && <p>Gián điệp là <strong><MemberName memberId={spy.spy} /></strong>. Hai từ là “{spy.words[0]}” và “{spy.words[1]}”.</p>}
    {(roles || scores) && <ul className="party-standings">
      {roles?.map(row => <li key={row.memberId}><MemberName memberId={row.memberId} /><strong>{roleNames[row.role]}</strong></li>)}
      {scores?.map(row => <li key={row.memberId}><MemberName memberId={row.memberId} /><strong>{row.fish} cá</strong></li>)}
    </ul>}
    {room.round?.kind === "bep-meo" && <KitchenScores scores={[...room.round.scores].sort((a, b) => b.served - a.served)} />}
    {room.round?.kind === "dau-thu" && <>
      <AnimalDuelPlayers round={room.round} complete />
      <AnimalDuelReveal previous={room.round.previous} />
    </>}
    {room.round?.kind === "meo-no" && <>
      <MeoNoLastCard last={room.round.last} />
      <MeoNoScores scores={[...room.round.scores].sort((a, b) => b.saved - a.saved)} />
    </>}
  </div>;
}

export default function PartyGamePage({ game, memberId, focusRoomId }: {
  game: PartyGame; memberId: string; focusRoomId?: string;
}) {
  const info = partyGameInfo[game];
  const [view, setView] = useState<PartyView>();
  const [clockOffset, setClockOffset] = useState(0);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [joinCode, setJoinCode] = useState(focusRoomId ?? "");
  const locked = useRef(false);
  const selectedRoom = useRef(focusRoomId);
  const highlight = useGameRoomFocus(focusRoomId);
  const endpoint = "/api/games/party?game=" + game;

  const accept = useCallback((next: PartyView) => {
    setClockOffset(next.serverNow - Date.now());
    setView(current => !current || next.revision >= current.revision ? next : current);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let loading = false;
    async function load() {
      if (loading || document.hidden) return;
      loading = true;
      try {
        const id = selectedRoom.current;
        const response = await fetch(endpoint + (id ? "&room=" + encodeURIComponent(id) : ""), { signal: controller.signal, cache: "no-store" });
        const body = await readPartyView(response);
        if (!controller.signal.aborted) {
          accept(body);
          setLoadError("");
        }
      } catch (failure) {
        if (!controller.signal.aborted) setLoadError(displayMessage(failure instanceof Error ? failure.message : "Chưa tải được phòng."));
      } finally { loading = false; }
    }
    void load();
    const timer = window.setInterval(() => { if (!locked.current) void load(); }, 2200);
    document.addEventListener("visibilitychange", load);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [accept, endpoint]);

  async function send(command: PartyCommand) {
    if (locked.current) return false;
    locked.current = true;
    setBusy(true);
    setError("");
    setCopied(false);
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(command) });
      const body = await readPartyView(response);
      selectedRoom.current = body.room?.id;
      accept(body);
      setLoadError("");
      return true;
    } catch (failure) {
      setError(displayMessage(failure instanceof Error ? failure.message : "Chưa gửi được thao tác."));
      return false;
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  const room = view?.room;
  const inRoom = room && room.status !== "finished";
  const size = room?.seats.filter(seat => !seat.left).length ?? 0;
  const isHost = room?.hostId === memberId;
  const move: SendMove = (action, value) => room ? send({ action, value, roomId: room.id, step: room.step }) : Promise.resolve(false);

  async function invite() {
    if (!room) return;
    try {
      const url = new URL(window.location.pathname, window.location.origin);
      url.searchParams.set("game", game);
      url.searchParams.set("room", room.id);
      await navigator.clipboard.writeText(url.href);
      setCopied(true);
    } catch { setError("Bạn có thể gửi mã phòng " + room.id + " cho bạn bè."); }
  }

  return <section className="party-game-page" data-party-game={game}>
    <header className="party-hero">
      <div className="party-hero-text">
        <h1>{info.title}</h1>
        <p>{info.description}</p>
        <span><Users size={17} aria-hidden="true" /> {info.min}–{info.max} người</span>
      </div>
      {game === "dau-thu" ? <div className="animal-duel-cover" aria-hidden="true"><span>🐱</span></div> :
        game === "meo-no" ? <div className="meo-no-cover" aria-hidden="true"><span>🐱</span><span>🍿</span></div> :
        <div className="party-cover" aria-hidden="true" style={{ backgroundPosition: info.cover,
          ...("image" in info ? { backgroundImage: `url(${info.image})`, backgroundSize: "cover" } : {}) }} />}
    </header>

    <div className="party-layout">
      <section className="party-panel" aria-label="Phòng chơi">
        {error && <p className="party-error" role="alert">{error}</p>}
        {loadError && <p className="party-error" role="status">{loadError}</p>}
        {!view && !loadError ? <p className="party-note" role="status">Đang tải phòng chơi…</p> : null}
        {room ? <>
          <div className="party-panel-heading" {...highlight(room.id)}>
            <div>
              {room.practice ? <h2>Chơi với bot</h2> : <><span>Mã phòng</span><h2>{room.id}</h2></>}
              {!!room.stake && <small>Cược {numberFormat.format(room.stake)} hạt dẻ/người</small>}
            </div>
            <div className="party-actions">
              {!room.practice && <Button variant="secondary" onClick={() => { void invite(); }}><Copy size={16} aria-hidden="true" /> {copied ? "Đã sao chép" : "Sao chép link"}</Button>}
              <Button variant="secondary" disabled={busy} onClick={() => { void send({ action: "leave", roomId: room.id }); }}>
                {room.status === "finished" ? "Về sảnh" : "Rời phòng"}
              </Button>
            </div>
          </div>
          <ul className="party-player-list" aria-label="Người chơi">
            {room.seats.map(seat => <li key={seat.memberId} data-left={seat.left || undefined}>
              <MemberName memberId={seat.memberId} />
              {seat.memberId === room.hostId && <small>Chủ phòng</small>}
              {seat.left && <small>Đã rời</small>}
            </li>)}
          </ul>
          {room.status === "waiting" ? <div className="party-play">
            <h3>Đang chờ · {size}/{info.max} người</h3>
            <p>{size < info.min ? "Chờ đủ " + info.min + " người để bắt đầu." : isHost ? "Bạn có thể bắt đầu ván." : "Chờ chủ phòng bắt đầu."}</p>
            {isHost && <Button disabled={busy || size < info.min} onClick={() => { void send({ action: "start", roomId: room.id }); }}>
              <Play size={17} aria-hidden="true" /> Bắt đầu
            </Button>}
          </div> : room.result ? <>
            <GameResult room={room} />
            {isHost && <Button disabled={busy} onClick={() => { void send({ action: "rematch", roomId: room.id }); }}>Chơi lại</Button>}
          </> : <>
            <div className="party-round-info">
              <p className="party-note" role="status">
                {room.notice?.memberId && <><MemberName memberId={room.notice.memberId} /> · </>}
                {room.notice?.text}
              </p>
              {room.deadline && view && <TurnClock at={room.deadline} offset={clockOffset} />}
            </div>
            <RoundBoard room={room} memberId={memberId} busy={busy} move={move} />
          </>}
        </> : view && <h2>Phòng chơi</h2>}

        {!inRoom && view && <div className="party-lobby-controls">
          {game === "noi-tu" ? <form className="party-text-form" onSubmit={event => {
            event.preventDefault();
            const stake = Number(new FormData(event.currentTarget).get("stake"));
            void send({ action: "create", stake });
          }}>
            <Field label="Mức cược mỗi người (hạt dẻ)">
              <input name="stake" type="number" inputMode="numeric" defaultValue={0} min={0} step={1} max={NOI_TU_MAX_STAKE} />
            </Field>
            <Button type="submit" disabled={busy}>Tạo phòng</Button>
          </form> : <Button disabled={busy} onClick={() => { void send({ action: "create" }); }}>Tạo phòng</Button>}
          {supportsPartyBot(game) && <Button variant="secondary" disabled={busy}
            onClick={() => { void send({ action: "create", practice: true }); }}>Chơi với bot</Button>}
          <form className="party-text-form" onSubmit={event => {
            event.preventDefault();
            if (joinCode.length === 5) void send({ action: "join", roomId: joinCode });
          }}>
            <Field label="Mã phòng">
              <input name="roomCode" placeholder="Nhập 5 ký tự" autoComplete="off" maxLength={5} value={joinCode}
                onChange={event => setJoinCode(event.currentTarget.value.toUpperCase().replace(/[^A-Z2-9]/gu, ""))} />
            </Field>
            <Button type="submit" variant="secondary" disabled={busy || joinCode.length !== 5}>Vào bằng mã</Button>
          </form>
          {view.open.length ? <ul className="party-open-rooms" aria-label="Phòng đang chờ">
            {view.open.map(item => <li key={item.id} {...highlight(item.id)}>
              <div>
                <strong><MemberName memberId={item.hostId} /></strong>
                <small>Mã {item.id} · {item.count}/{item.capacity} người</small>
                {!!item.stake && <small>Cược {numberFormat.format(item.stake)} hạt dẻ/người</small>}
              </div>
              <Button variant="secondary" disabled={busy || item.count >= item.capacity}
                onClick={() => { void send({ action: "join", roomId: item.id }); }}>Vào phòng</Button>
            </li>)}
          </ul> : <p className="party-note">Chưa có phòng đang chờ.</p>}
        </div>}
      </section>

      <aside className="party-side">
        <details className="party-panel party-rules" open={!inRoom}>
          <summary>Cách chơi</summary>
          <ol>{info.rules.map(rule => <li key={rule}>{rule}</li>)}</ol>
          {game === "noi-tu" && <a href="/games/party-word-license.txt" target="_blank" rel="noreferrer">Nguồn bộ từ tiếng Việt</a>}
        </details>
        {room && (room.canChat || room.chat.length > 0) && <section className="party-panel party-chat" aria-label="Trò chuyện trong phòng">
          <h2>Trò chuyện trong phòng</h2>
          {room.chat.length > 0 && <ol className="party-chat-lines" aria-live="polite" aria-relevant="additions">
            {room.chat.map(line => <li key={line.memberId + line.at}><strong><MemberName memberId={line.memberId} /></strong><p>{line.text}</p></li>)}
          </ol>}
          {room.canChat && <TextMove label="Tin nhắn" name="roomMessage" submitLabel="Gửi" maxLength={160} busy={busy}
            onSend={value => send({ action: "say", roomId: room.id, value })} />}
        </section>}
      </aside>
    </div>
  </section>;
}
