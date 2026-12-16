"use client";

import type { Chess, Color, Move } from "chess.js";
import { Bot, ChessKnight, Copy, Flag, Repeat2, Users } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { chessPosition, chessResult, chooseChessBotMove, oppositeChessColor, type ChessMove, type ChessResult } from "../lib/co-vua";
import type { ChessCommand, ChessRoom, ChessView } from "../lib/co-vua-rooms";
import ChessBoard, { ChessPiece, chessColorName } from "./co-vua-board";
import { useGameRoomFocus } from "./game-room-focus";
import { MemberName } from "./member-identity";
import { Button, Dialog, Field } from "./ui";

const endpoint = "/api/games/co-vua";
const resultLabels: Record<ChessResult["reason"], string> = {
  checkmate: "Chiếu hết",
  resigned: "Đầu hàng",
  stalemate: "Hết nước đi hợp lệ",
  material: "Không đủ quân chiếu hết",
  repetition: "Thế cờ lặp lại ba lần",
  fifty: "Luật 50 nước",
  agreement: "Hai bên đồng ý hòa",
  unavailable: "Một người chơi đã rời đội",
};

function ChessMoveList({ history }: { history: Move[] }) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [history.length]);
  return <section className="chess-moves" aria-label="Lịch sử nước đi">
    <h3>Nước đi</h3>
    {history.length ? <div className="chess-move-scroll" ref={list} tabIndex={0} aria-label="Cuộn để xem nước đi">
      <table>
        <thead><tr><th scope="col">Lượt</th><th scope="col">Trắng</th><th scope="col">Đen</th></tr></thead>
        <tbody>{Array.from({ length: Math.ceil(history.length / 2) }, (_, index) => <tr key={index}>
          <th scope="row">{index + 1}</th><td>{history[2 * index].san}</td><td>{history[2 * index + 1]?.san ?? ""}</td>
        </tr>)}</tbody>
      </table>
    </div> : <p>Chưa có nước đi</p>}
  </section>;
}

function MatchStatus({ position, color, result, practice }: {
  position: Chess; color: Color; result?: ChessResult; practice?: boolean;
}) {
  if (result) {
    const outcome = result.winner ? result.winner === color ? "Bạn thắng" : "Bạn thua"
      : result.reason === "unavailable" ? "Ván đã đóng" : "Hòa";
    return <><strong>{outcome}</strong><span>{resultLabels[result.reason]}</span></>;
  }
  const myTurn = position.turn() === color;
  return <><strong>{myTurn ? "Đến lượt bạn" : practice ? "Máy đang suy nghĩ" : "Đến lượt đối thủ"}</strong>
    {position.inCheck() && <span className="chess-in-check">{chessColorName(position.turn())} bị chiếu</span>}
  </>;
}

function ChessMatch({ position, moves, color, opponent, result, practice, busy, onMove, children }: {
  position: Chess;
  moves: ChessMove[];
  color: Color;
  opponent: ReactNode;
  result?: ChessResult;
  practice?: boolean;
  busy?: boolean;
  onMove: (move: ChessMove) => void;
  children?: ReactNode;
}) {
  const [flipped, setFlipped] = useState(false);
  const orientation = flipped ? oppositeChessColor(color) : color;
  const turn = position.turn();
  const history = useMemo(() => position.history({ verbose: true }), [position]);
  const player = (side: Color) => <div className="chess-player" data-turn={!result && turn === side || undefined}>
    <span className="chess-player-icon"><ChessPiece type="k" color={side} /></span>
    <strong>{side === color ? "Bạn" : opponent}</strong>
    <span>{chessColorName(side)}</span>
  </div>;
  return <div className="chess-match">
    <div className="chess-match-top">
      <div className="chess-status" role="status"><MatchStatus position={position} color={color} result={result} practice={practice} /></div>
      <Button variant="secondary" onClick={() => setFlipped(value => !value)}><Repeat2 size={17} aria-hidden="true" /> Xoay bàn</Button>
    </div>
    <div className="chess-table">
      {player(oppositeChessColor(orientation))}
      <ChessBoard position={position} orientation={orientation} canMove={!result && !busy && turn === color}
        ply={moves.length} lastMove={moves.at(-1)} onMove={onMove} />
      {player(orientation)}
    </div>
    <aside className="chess-side">
      <ChessMoveList history={history} />
      {children}
    </aside>
  </div>;
}

function ChessPractice() {
  const [color, setColor] = useState<Color>("w");
  const [gameNumber, setGameNumber] = useState(0);
  const [moves, setMoves] = useState<ChessMove[]>([]);
  const position = useMemo(() => chessPosition(moves), [moves]);
  const result = useMemo(() => chessResult(position), [position]);

  useEffect(() => {
    if (result || position.turn() === color) return;
    const timer = window.setTimeout(() => {
      const move = chooseChessBotMove(position);
      if (move) setMoves(current => current === moves ? [...current, move] : current);
    }, 320);
    return () => window.clearTimeout(timer);
  }, [color, moves, position, result]);

  function restart(nextColor: Color) {
    setColor(nextColor);
    setMoves([]);
    setGameNumber(value => value + 1);
  }

  return <ChessMatch key={gameNumber} position={position} moves={moves} color={color} opponent="Máy" result={result} practice
    onMove={move => setMoves(current => current === moves ? [...current, move] : current)}>
    <div className="chess-actions">
      <Button onClick={() => restart(color)}>Ván mới</Button>
      <Button variant="secondary" onClick={() => restart(oppositeChessColor(color))}>Ván mới · Đổi màu</Button>
    </div>
  </ChessMatch>;
}

async function readChessView(response: Response): Promise<ChessView> {
  const data = await response.json().catch(() => null) as (ChessView & { error?: string }) | null;
  if (!response.ok || !data) throw new Error(data?.error || "Chưa tải được bàn cờ. Vui lòng thử lại");
  return data;
}

type SendChessCommand = (command: ChessCommand) => Promise<boolean>;

function ChessOnlineMatch({ room, memberId, busy, send }: {
  room: ChessRoom & { guestId: string }; memberId: string; busy: boolean; send: SendChessCommand;
}) {
  const [confirmResign, setConfirmResign] = useState(false);
  const position = useMemo(() => chessPosition(room.moves), [room.moves]);
  const color = room.hostId === memberId ? "w" : "b";
  const opponentId = color === "w" ? room.guestId : room.hostId;
  const offer = room.drawOfferedBy;
  const target = { roomId: room.id, version: room.version };

  return <ChessMatch position={position} moves={room.moves} color={color} opponent={<MemberName memberId={opponentId} />}
    result={room.result} busy={busy} onMove={move => { void send({ action: "move", ...target, move }); }}>
    {!room.result && <div className="chess-actions">
      {offer === oppositeChessColor(color) ? <>
        <p>Đối thủ đề nghị hòa</p>
        <Button disabled={busy} onClick={() => { void send({ action: "accept-draw", ...target }); }}>Đồng ý hòa</Button>
        <Button variant="secondary" disabled={busy} onClick={() => { void send({ action: "decline-draw", ...target }); }}>Từ chối hòa</Button>
      </> : offer === color ? <p role="status">Đã gửi đề nghị hòa</p> :
        <Button variant="secondary" disabled={busy} onClick={() => { void send({ action: "offer-draw", ...target }); }}>Đề nghị hòa</Button>}
      <Button variant="secondary" disabled={busy} onClick={() => setConfirmResign(true)}><Flag size={17} aria-hidden="true" /> Đầu hàng</Button>
    </div>}
    {confirmResign && !room.result && <Dialog title="Đầu hàng?" description="Đối thủ sẽ thắng ván cờ này"
      busy={busy} onClose={() => setConfirmResign(false)}>
      <div className="chess-actions">
        <Button variant="secondary" disabled={busy} onClick={() => setConfirmResign(false)}>Chơi tiếp</Button>
        <Button variant="danger" disabled={busy} onClick={() => {
          void send({ action: "resign", ...target }).then(sent => { if (sent) setConfirmResign(false); });
        }}>Đầu hàng</Button>
      </div>
    </Dialog>}
  </ChessMatch>;
}

function ChessOnline({ memberId, focusRoomId }: { memberId: string; focusRoomId?: string }) {
  const [view, setView] = useState<ChessView>();
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [joinCode, setJoinCode] = useState(focusRoomId?.toUpperCase() ?? "");
  const locked = useRef(false);
  const focusRoom = useGameRoomFocus(focusRoomId?.toUpperCase());
  const accept = useCallback((next: ChessView) => {
    setView(current => {
      if (current && current.revision > next.revision) return current;
      if (current?.room && next.room?.id === current.room.id && next.room.version === current.room.version)
        return { ...next, room: current.room };
      return next;
    });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let loading = false;
    async function load() {
      if (loading || locked.current || document.hidden) return;
      loading = true;
      try {
        const url = focusRoomId ? `${endpoint}?room=${encodeURIComponent(focusRoomId)}` : endpoint;
        const body = await readChessView(await fetch(url, { signal: controller.signal, cache: "no-store" }));
        if (!controller.signal.aborted) {
          accept(body);
          setLoadError("");
        }
      } catch (failure) {
        if (!controller.signal.aborted) setLoadError(failure instanceof Error ? failure.message : "Chưa tải được bàn cờ");
      } finally { loading = false; }
    }
    void load();
    const timer = window.setInterval(load, 2200);
    document.addEventListener("visibilitychange", load);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [accept, focusRoomId]);

  async function send(command: ChessCommand) {
    if (locked.current) return false;
    locked.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(command),
      });
      accept(await readChessView(response));
      setLoadError("");
      if (command.action === "join") setJoinCode("");
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Chưa gửi được thao tác");
      return false;
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  async function invite(id: string) {
    try {
      const link = new URL(window.location.pathname, window.location.origin);
      link.searchParams.set("game", "co-vua");
      link.searchParams.set("room", id);
      await navigator.clipboard.writeText(link.href);
      setNotice("Đã sao chép link mời");
    } catch { setNotice(`Gửi mã ${id} cho bạn để vào bàn`); }
  }

  function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (joinCode.trim()) void send({ action: "join", roomId: joinCode.trim() });
  }

  const room = view?.room;
  return <>
    {error && <p className="chess-error" role="alert">{error}</p>}
    {loadError && <p className="chess-error" role="status">{loadError}</p>}
    {!view && !loadError && <p role="status">Đang tải bàn cờ…</p>}
    {room?.guestId ? <ChessOnlineMatch key={room.id} room={{ ...room, guestId: room.guestId }} memberId={memberId} busy={busy} send={send} />
      : room && !room.result ? <section className="chess-panel chess-waiting" {...focusRoom(room.id)}>
        <div><h2>Bàn {room.id}</h2><p role="status">Đang chờ đối thủ</p></div>
        <div className="chess-actions">
          <Button onClick={() => { void invite(room.id); }}><Copy size={17} aria-hidden="true" /> Sao chép link mời</Button>
          <Button variant="secondary" disabled={busy} onClick={() => { void send({ action: "cancel", roomId: room.id }); }}>Đóng bàn</Button>
        </div>
        {notice && <p className="chess-notice" role="status">{notice}</p>}
      </section> : null}
    {view && (!room || room.result) && <div className="chess-lobby">
      <section className="chess-panel">
        <div className="chess-panel-heading"><h2>Chơi cùng bạn</h2>
          <Button disabled={busy} onClick={() => { void send({ action: "create" }); }}>Tạo bàn</Button>
        </div>
        <form className="chess-join" onSubmit={join}>
          <Field label="Mã bàn"><input value={joinCode} onChange={event => setJoinCode(event.currentTarget.value.toUpperCase())}
            maxLength={5} autoComplete="off" autoCapitalize="characters" spellCheck={false} required /></Field>
          <Button type="submit" variant="secondary" disabled={busy || joinCode.trim().length !== 5}>Vào bàn</Button>
        </form>
      </section>
      <section className="chess-panel">
        <h2>Bàn đang chờ</h2>
        {view.open.length ? <ul className="chess-room-list">{view.open.map(open => <li key={open.id} {...focusRoom(open.id)}>
          <div><strong><MemberName memberId={open.hostId} /></strong><span>Mã {open.id}</span></div>
          <Button variant="secondary" disabled={busy} onClick={() => { void send({ action: "join", roomId: open.id }); }}>Vào bàn</Button>
        </li>)}</ul> : <p>Chưa có bàn chờ</p>}
      </section>
    </div>}
  </>;
}

export default function CoVua({ memberId, focusRoomId }: { memberId: string; focusRoomId?: string }) {
  const [practice, setPractice] = useState(false);
  return <section className="chess-page" aria-label="Cờ vua">
    <header className="chess-header">
      <h1><ChessKnight size={28} aria-hidden="true" /> Cờ vua</h1>
      <div className="chess-modes" role="group" aria-label="Chế độ chơi">
        <Button variant={practice ? "secondary" : "primary"} aria-pressed={!practice} onClick={() => setPractice(false)}>
          <Users size={17} aria-hidden="true" /> Chơi cùng bạn
        </Button>
        <Button variant={practice ? "primary" : "secondary"} aria-pressed={practice} onClick={() => setPractice(true)}>
          <Bot size={17} aria-hidden="true" /> Chơi với máy
        </Button>
      </div>
    </header>
    {practice ? <ChessPractice /> : <ChessOnline memberId={memberId} focusRoomId={focusRoomId} />}
  </section>;
}
