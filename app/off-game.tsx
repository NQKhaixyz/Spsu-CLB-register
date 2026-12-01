"use client";

import { Coins, Plus } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { formatCredits, parseCreditAmount } from "../lib/games";
import { DEFAULT_OFF_GAME_TITLE, OFF_GAME_TITLE_LIMIT, splitOffGamePot, type OffGameAward, type OffGameCommand, type OffGameRoom, type OffGameView } from "../lib/off-game";
import { useGameRoomFocus } from "./game-room-focus";
import { MemberName } from "./member-identity";
import { Avatar, Button, Dialog, Field, FormFooter } from "./ui";

const endpoint = "/api/games/off";
const roomStatus = { open: "Đang mở", settled: "Đã chia quỹ", cancelled: "Đã hoàn cược" };
const credits = (cents: number) => formatCredits(cents) + " credits";
type Confirmation = { command: Exclude<OffGameCommand, { kind: "create" }>; title: string; description: string; awards?: OffGameAward[] };

export default function OffGame({ memberId, focusRoomId }: { memberId: string; focusRoomId?: string }) {
  const [view, setView] = useState<OffGameView>();
  const [selectedRoomId, setSelectedRoomId] = useState<string>();
  const [creating, setCreating] = useState(false);
  const [confirmation, setConfirmation] = useState<Confirmation>();
  const [recipients, setRecipients] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const busyRef = useRef(false);
  const createAttempt = useRef<{ id: string; title: string; stakeCents: number } | undefined>(undefined);
  const focusRoom = useGameRoomFocus(focusRoomId);

  const acceptView = useCallback((next: OffGameView) => {
    setView(current => current && next.revision < current.revision ? current : next);
  }, []);
  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch(endpoint, { cache: "no-store", signal });
      const data = await response.json() as OffGameView & { error?: string };
      if (!response.ok) throw new Error(data.error || "Chưa tải được phòng");
      if (signal?.aborted) return;
      acceptView(data);
      setLoadError("");
    } catch (error) {
      if (!signal?.aborted) setLoadError(error instanceof Error ? error.message : "Chưa tải được phòng");
    }
  }, [acceptView]);

  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => {
      if (!document.hidden) void load(controller.signal);
    };
    refresh();
    const interval = window.setInterval(refresh, 4_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
      controller.abort();
    };
  }, [load]);

  async function submit(command: OffGameCommand) {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    setActionError("");
    try {
      const response = await fetch(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(command),
        signal: AbortSignal.timeout(40_000),
      });
      const data = await response.json() as OffGameView & { error?: string };
      if (!response.ok) {
        if (response.status === 409) void load();
        throw new Error(data.error || "Chưa cập nhật được phòng");
      }
      acceptView(data);
      setLoadError("");
      setSelectedRoomId(command.id);
      return true;
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Chưa cập nhật được phòng");
      return false;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!view) return;
    const form = new FormData(event.currentTarget);
    const title = String(form.get("title") ?? "").normalize("NFC").trim().replace(/\s+/g, " ") || DEFAULT_OFF_GAME_TITLE;
    const stakeCents = parseCreditAmount(String(form.get("stake") ?? ""));
    if (!stakeCents) {
      setActionError("Nhập mức cược lớn hơn 0 với tối đa 2 chữ số thập phân");
      return;
    }
    const saved = createAttempt.current;
    const id = saved?.title === title && saved.stakeCents === stakeCents ? saved.id : crypto.randomUUID();
    createAttempt.current = { id, title, stakeCents };
    if (await submit({ kind: "create", id, title, stakeCents, walletVersion: view.walletVersion })) {
      createAttempt.current = undefined;
      setRecipients([]);
      setCreating(false);
    }
  }

  const rooms = view?.rooms ?? [];
  const room = rooms.find(item => item.id === (selectedRoomId ?? focusRoomId));
  const people = new Map(view?.people.map(person => [person.id, person]));
  const pot = room ? room.stakeCents * room.memberIds.length : 0;
  const host = room?.hostId === memberId;
  const inRoom = room?.memberIds.includes(memberId);
  const selected = room?.memberIds.filter(id => recipients.includes(id)) ?? [];
  const awards = splitOffGamePot(pot, selected);
  const payouts = new Map(room?.awards?.map(award => [award.memberId, award.amountCents]));

  function selectRoom(id: string) {
    setSelectedRoomId(id);
    setRecipients([]);
    setActionError("");
  }

  function confirmAction(next: Confirmation) {
    setActionError("");
    setConfirmation(next);
  }

  function roomList(items: OffGameRoom[]) {
    return <ul className="off-game-rooms">
      {items.map(item => <li key={item.id}>
        <button type="button" className="off-game-room-link" {...focusRoom(item.id)} onClick={() => selectRoom(item.id)}>
          <span><strong>{item.title}</strong><small>{item.memberIds.length} người · {credits(item.stakeCents)} mỗi người</small></span>
          <span className="off-game-status">{roomStatus[item.status]}</span>
        </button>
      </li>)}
    </ul>;
  }

  return <section className="off-game" aria-label="Trò chơi off">
    <header className="games-card off-game-heading">
      <div>
        <h1>Trò chơi off</h1>
        <p>Mỗi người đặt cùng một mức cược. Chủ phòng chọn người nhận để chia đều quỹ.</p>
      </div>
      <div className="off-game-actions">
        {view && <span className="off-game-balance"><Coins size={16} aria-hidden="true" /> {credits(view.balanceCents)}</span>}
        <Button onClick={() => { setCreating(true); setActionError(""); }} disabled={!view || busy}><Plus size={16} aria-hidden="true" /> Mở phòng</Button>
      </div>
    </header>
    {loadError && <div className="games-card off-game-actions" role="status">
      <p>{loadError}</p><Button variant="secondary" onClick={() => void load()}>Thử lại</Button>
    </div>}
    {!view && !loadError && <p className="games-loading" role="status">Đang tải phòng</p>}
    {room && view ? (
      <article className="games-card off-game-room" aria-labelledby="off-room-title" {...focusRoom(room.id)}>
        <Button variant="secondary" onClick={() => selectRoom("")}>Danh sách phòng</Button>
        <div className="off-game-room-heading">
          <div>
            <h2 id="off-room-title">{room.title}</h2>
            <p>Chủ phòng · <MemberName memberId={room.hostId} name={people.get(room.hostId)?.name} /></p>
          </div>
          <span className="off-game-status">{roomStatus[room.status]}</span>
        </div>
        <dl className="off-game-stats">
          <div><dt>Mỗi người</dt><dd>{credits(room.stakeCents)}</dd></div>
          <div><dt>Quỹ phòng</dt><dd>{credits(pot)}</dd></div>
          <div><dt>Đã tham gia</dt><dd>{room.memberIds.length}</dd></div>
        </dl>
        <h3>{host && room.status === "open" ? "Chọn người nhận" : "Người tham gia"}</h3>
        <ul className="off-game-players">
          {room.memberIds.map(id => {
            const person = people.get(id);
            const name = person?.name ?? "Thành viên";
            const payout = payouts.get(id);
            return <li key={id}>
              <Avatar memberId={id} name={name} photoId={person?.avatarId} size="small" />
              <MemberName memberId={id} name={name} />
              {id === memberId && <small>Bạn</small>}
              {payout !== undefined && <strong>{credits(payout)}</strong>}
              {host && room.status === "open" && <label className="off-game-recipient">
                <input type="checkbox" aria-label={"Chọn " + name} checked={selected.includes(id)} onChange={event => {
                  const checked = event.currentTarget.checked;
                  setRecipients(ids => checked ? [...ids, id] : ids.filter(value => value !== id));
                }} />
              </label>}
            </li>;
          })}
        </ul>
        {room.status === "open" && (host ? <>
          {awards.length > 0 && <p className="off-game-share" role="status">
            {awards.length} người sẽ nhận {awards.every(award => award.amountCents === awards[0].amountCents)
              ? credits(awards[0].amountCents) : credits(awards.at(-1)!.amountCents) + " đến " + credits(awards[0].amountCents)} mỗi người
          </p>}
          <div className="off-game-actions">
            <Button disabled={!selected.length || busy} onClick={() => confirmAction({
              command: { kind: "settle", id: room.id, roomRevision: room.revision, recipientIds: selected },
              title: "Chia quỹ phòng", description: `Chia ${credits(pot)} và kết thúc phòng`, awards,
            })}>Chia quỹ</Button>
            <Button variant="secondary" disabled={busy} onClick={() => confirmAction({
              command: { kind: "cancel", id: room.id, roomRevision: room.revision },
              title: "Hủy phòng", description: `Hoàn lại ${credits(room.stakeCents)} cho mỗi người đã đặt cược`,
            })}>Hủy phòng</Button>
          </div>
        </> : inRoom ? <p>Đã đặt cược. Chờ chủ phòng chia quỹ.</p> : <>
          <p>Tiền cược được giữ đến khi chủ phòng chia quỹ hoặc hủy phòng.</p>
          <Button disabled={busy || view.balanceCents < room.stakeCents} onClick={() => confirmAction({
            command: { kind: "join", id: room.id, stakeCents: room.stakeCents, walletVersion: view.walletVersion },
            title: "Tham gia phòng", description: `Đặt ${credits(room.stakeCents)} để tham gia ${room.title}`,
          })}>Tham gia</Button>
          {view.balanceCents < room.stakeCents && <p>Bạn chưa đủ credits để tham gia</p>}
        </>)}
      </article>
    ) : view && (
      <section className="games-card off-game-room" aria-labelledby="off-rooms-title">
        <h2 id="off-rooms-title">Phòng đang mở</h2>
        {rooms.some(item => item.status === "open") ? roomList(rooms.filter(item => item.status === "open"))
          : <p>Chưa có phòng đang mở</p>}
        {rooms.some(item => item.status !== "open") && <details className="off-game-history">
          <summary>Phòng của bạn đã kết thúc</summary>
          {roomList(rooms.filter(item => item.status !== "open"))}
        </details>}
      </section>
    )}
    {creating && <Dialog title="Mở phòng Trò chơi off" onClose={() => setCreating(false)} busy={busy}>
      <form onSubmit={create}>
        <Field label="Tên phòng"><input name="title" maxLength={OFF_GAME_TITLE_LIMIT} placeholder={DEFAULT_OFF_GAME_TITLE} /></Field>
        <Field label="Mức cược mỗi người"><input name="stake" inputMode="decimal" defaultValue="1000" required /></Field>
        <p>Bạn đặt cược ngay khi mở phòng. Mọi người vào sau đặt cùng mức.</p>
        {actionError && <p role="alert">{actionError}</p>}
        <FormFooter label="Xác nhận mở phòng" busy={busy} onCancel={() => setCreating(false)} />
      </form>
    </Dialog>}
    {confirmation && <Dialog title={confirmation.title} description={confirmation.description} onClose={() => setConfirmation(undefined)} busy={busy}>
      <form onSubmit={async event => {
        event.preventDefault();
        if (await submit(confirmation.command)) {
          setConfirmation(undefined);
          setRecipients([]);
        }
      }}>
        {confirmation.awards && <>
          <ul className="off-game-confirm-awards">
            {confirmation.awards.map(award => <li key={award.memberId}>
              <MemberName memberId={award.memberId} name={people.get(award.memberId)?.name} />
              <strong>{credits(award.amountCents)}</strong>
            </li>)}
          </ul>
          <p>Tiền về ví theo quy tắc Cupid và trả nợ credits hiện hành.</p>
        </>}
        {actionError && <p role="alert">{actionError}</p>}
        <FormFooter label="Xác nhận" busy={busy} onCancel={() => setConfirmation(undefined)} />
      </form>
    </Dialog>}
  </section>;
}
