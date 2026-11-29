"use client";

import { ArrowRight, BookOpen, Building2, Copy, Dice5, Flag, Gavel, Landmark, MapPin, Newspaper, Sparkles, TrainFront, Trees, Trophy, Users } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { cityBoard, cityCards, cityDistricts, cityIsProperty, cityRounds, citySalary, cityStartingCash, cityUpgradeCap, type CitySpace } from "../lib/nhip-pho-board";
import { cityAuctionMin, cityOwned, cityRank, cityRent, citySellPrice, type CityPlayer, type CityView } from "../lib/nhip-pho";
import { MemberName } from "./member-identity";
import { Button, Dialog, Empty, Field, FormFooter } from "./ui";

const endpoint = "/api/games/nhip-pho";
const art = "/games/nhip-pho/phong-pho.webp";
const invitePattern = /^[A-HJ-NP-Z2-9]{6}$/;
const deckTitles = { news: "Tin Phố", neighbors: "Phố Mình" };
const seatColors = ["#a33e53", "#245c8c", "#793e92", "#2c6352"];
const amounts = new Intl.NumberFormat("vi-VN");
const money = (value: number) => amounts.format(value);
type Room = NonNullable<CityView["room"]>;
type Send = (kind: string, data?: Record<string, unknown>) => Promise<boolean>;

const tileIcon = {
  start: Flag, lot: Building2, transit: TrainFront, news: Newspaper, neighbors: Sparkles, park: Trees, fee: Landmark,
};
const districtFor = (tile: CitySpace) => tile.kind === "lot" ? cityDistricts[tile.district] :
  tile.kind === "transit" ? { color: "#446065", soft: "#e8efef" } :
    tile.kind === "fee" ? { color: "#9a503b", soft: "#f9ecdf" } :
      tile.kind === "news" ? { color: "#856322", soft: "#faedcc" } :
        tile.kind === "neighbors" ? { color: "#9b4e69", soft: "#f9e8ed" } : { color: "#267259", soft: "#e2f2e8" };
function position(index: number): [number, number] {
  if (index < 7) return [1, index + 1];
  if (index < 13) return [index - 5, 7];
  if (index < 19) return [7, 19 - index];
  return [25 - index, 1];
}

function NumberedToken({ seat }: { seat: number }) {
  return <span className="city-token" style={{ "--city-token": seatColors[seat] } as CSSProperties}>{seat + 1}</span>;
}

const pips = [[], [5], [3,7], [3,5,7], [1,3,7,9], [1,3,5,7,9], [1,3,4,6,7,9]];
function Dice({ dice, pulse }: { dice: readonly number[]; pulse: string }) {
  return <div className="city-dice" key={pulse} aria-label={`Xúc xắc ${dice.join(" và ")}`} role="img">
    {dice.map((value, index) => <span className="city-die" key={index} aria-hidden="true">
      {pips[value].map(cell => <i key={cell} style={{ gridArea: `${Math.ceil(cell / 3)} / ${(cell - 1) % 3 + 1}` }} />)}
    </span>)}
  </div>;
}

function CityBoard({ room, selected, onSelect }: { room: Room; selected: number; onSelect: (tile: number) => void }) {
  const active = room.players[room.turn];
  return <div className="city-board" aria-label="Bàn Nhịp Phố gồm 24 ô">
    <div className="city-map" aria-hidden="true">
      <img src={art} width={1000} height={1000} alt="" />
      <div className="city-map-name"><span>NHỊP ĐỘI</span><strong>Nhịp Phố</strong></div>
    </div>
    {cityBoard.map((tile, index) => {
      const [row, column] = position(index);
      const Icon = tileIcon[tile.kind];
      const holding = room.holdings[index];
      const owner = holding ? room.players.findIndex(player => player.id === holding.owner) : -1;
      const seats = room.players.map((player, seat) => ({ player, seat })).filter(({ player }) => !player.out && player.position === index);
      const colors = districtFor(tile);
      return <button key={index} type="button"
        className="city-tile" data-corner={index % 6 === 0 || undefined} data-current={room.phase.kind !== "finished" && active?.position === index || undefined}
        style={{ gridRow: row, gridColumn: column, "--tile-color": colors.color, "--tile-soft": colors.soft,
          "--tile-owner": owner >= 0 ? seatColors[owner] : colors.color } as CSSProperties}
        aria-pressed={selected === index} aria-label={`Ô ${index + 1} · ${tile.name}`} title={tile.name} onClick={() => onSelect(index)}>
        <span className="city-tile-top"><Icon size={14} aria-hidden="true" />{holding?.level ? <small>▲{holding.level}</small> : null}</span>
        <span className="city-tile-name">{tile.name}</span>
        {cityIsProperty(tile) && <span className="city-tile-price">{money(holding ? cityRent(room, index) : tile.price)}</span>}
        {seats.length > 0 && <span className="city-tile-tokens" aria-hidden="true">
          {seats.map(({ seat }) => <NumberedToken key={seat} seat={seat} />)}
        </span>}
      </button>;
    })}
  </div>;
}

function PlayerName({ player }: { player: CityPlayer }) {
  return player.bot ? <span>{player.name}</span> : <MemberName memberId={player.id} name={player.name} />;
}

function RoomPlayers({ room, memberId }: { room: Room; memberId: string }) {
  const finished = room.phase.kind === "finished";
  const players = finished ? cityRank(room) : room.players.map(item => ({ ...item, total: undefined }));
  return <section className="city-panel city-players">
    <h2>{finished ? <><Trophy size={19} /> Kết quả</> : <><Users size={19} /> Người chơi</>}</h2>
    <ul>
      {players.map((player, index) => {
        const seat = room.players.findIndex(item => item.id === player.id);
        return <li key={player.id} data-current={!finished && !player.out && room.phase.kind !== "waiting" && seat === room.turn || undefined}>
          <NumberedToken seat={seat} />
          <span><strong><PlayerName player={player} /></strong>
            <small>{player.out ? "Đã rời ván" : player.bot ? "Máy" : player.id === memberId ? "Bạn" : player.id === room.host ? "Chủ phòng" : `${cityOwned(room, player.id).length} tài sản`}</small>
          </span>
          <span className="city-player-money">
            <strong>{money(player.total ?? player.cash)}</strong>
            <small>{finished ? `Hạng ${index + 1}` : "tiền mặt"}</small>
          </span>
        </li>;
      })}
      {room.phase.kind === "waiting" && Array.from({ length: room.seats - room.players.length }, (_, index) =>
        <li className="city-empty-seat" key={index}><Users size={16} /> Chỗ trống</li>)}
    </ul>
  </section>;
}

function TileDetails({ tile, room, memberId, busy, send }: {
  tile: number; room: Room; memberId: string; busy: boolean; send: Send;
}) {
  const space = cityBoard[tile], holding = room.holdings[tile];
  const player = room.players.find(player => player.id === memberId);
  const owner = room.players.find(player => player.id === holding?.owner);
  const ownTurn = room.players[room.turn]?.id === memberId && !player?.out;
  const phase = room.phase.kind;
  const manage = ownTurn && (phase === "roll" || phase === "end");
  const myProperty = owner?.id === memberId;
  const Icon = tileIcon[space.kind];
  const prospects = room.players.filter(item => !item.out && !item.bot && item.id !== memberId && item.cash > 0);
  const canUpgrade = myProperty && manage && space.kind === "lot" && !!player && !!holding &&
    player.cash >= space.upgrade && holding.level < cityUpgradeCap && !room.built &&
    (phase === "end" && player.position === tile || cityBoard.every((cell, index) =>
      cell.kind !== "lot" || cell.district !== space.district || room.holdings[index]?.owner === memberId));
  const label = space.kind === "lot" ? cityDistricts[space.district].name :
    space.kind === "transit" ? "Giao thông" : space.kind === "fee" ? "Phí thành phố" :
      space.kind === "park" ? "Điểm nghỉ" : space.kind === "start" ? "Điểm xuất phát" : "Ô rút thẻ";
  return <section className="city-panel city-tile-detail">
    <div className="city-tile-heading">
      <span className="city-icon-chip"><Icon size={21} /></span>
      <div><small>{label}</small><h2>{space.name}</h2></div>
    </div>
    {cityIsProperty(space) ? <>
      <dl className="city-facts">
        <div><dt>Chủ sở hữu</dt><dd>{owner ? <PlayerName player={owner} /> : "Chưa có"}</dd></div>
        <div><dt>{owner ? "Tiền thuê" : "Giá mua"}</dt><dd>{money(owner ? cityRent(room, tile) : space.price)}</dd></div>
        {space.kind === "lot" && <div><dt>Số tầng</dt><dd>{holding?.level ?? 0}/{cityUpgradeCap}</dd></div>}
      </dl>
      {myProperty && (manage || ownTurn && phase === "debt") && <div className="city-buttons">
        {canUpgrade && space.kind === "lot" && <Button disabled={busy} onClick={() => send("upgrade", { tile })}>Xây thêm tầng · {money(space.upgrade)}</Button>}
        <Button variant="secondary" disabled={busy} onClick={() => send("sell", { tile })}>Bán về quỹ · {money(citySellPrice(room, tile))}</Button>
      </div>}
      {myProperty && manage && prospects.length > 0 && <details className="city-offer-form">
        <summary>Chào bán cho người chơi</summary>
        <form onSubmit={event => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          void send("offer", { tile, target: data.get("buyer"), amount: Number(data.get("price")) });
        }}>
          <Field label="Người nhận"><select name="buyer" required>
            {prospects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select></Field>
          <Field label="Giá chào bán"><input name="price" type="number" inputMode="numeric" min={1} step={1} required defaultValue={space.price} /></Field>
          <Button type="submit" disabled={busy}>Gửi chào bán</Button>
        </form>
      </details>}
    </> : <p>{space.kind === "start" ? `Nhận ${citySalary} khi đi qua hoặc dừng ở đây` :
      space.kind === "park" ? `Dừng chân và nhận ${space.amount} tiền phố` :
        space.kind === "fee" ? `Đóng ${space.amount} tiền phố` : `Lật một thẻ ${deckTitles[space.kind]}`}</p>}
  </section>;
}

function TurnControls({ room, memberId, busy, send, onSelect }: {
  room: Room; memberId: string; busy: boolean; send: Send; onSelect: (tile: number) => void;
}) {
  const phase = room.phase, current = room.players[room.turn];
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
  const headline = phase.kind === "waiting" ? "Chuẩn bị vào bàn" : phase.kind === "finished" ? "Ván đã kết thúc" :
    phase.kind === "auction" ? `Đấu giá ${property?.name}` : phase.kind === "offer" ? "Đề nghị giao dịch" :
      own ? "Lượt của bạn" : `Lượt của ${current?.name ?? "người chơi"}`;
  const available = !busy && remaining > 0;
  return <section className="city-panel city-turn">
    <div className="city-turn-heading">
      <div><p>VÒNG {Math.min(room.round, cityRounds)} / {cityRounds}</p><h2>{headline}</h2></div>
      {room.deadline > 0 && <span className="city-time" aria-label={`Còn ${remaining} giây`}>{remaining}s</span>}
    </div>
    {room.dice && <Dice dice={room.dice} pulse={`${room.round}:${room.turn}:${room.dice.join("")}`} />}
    {room.drawn && <article className="city-card-drawn" data-deck={room.drawn.deck}>
      <small>{deckTitles[room.drawn.deck]}</small>
      <strong>{cityCards[room.drawn.deck][room.drawn.index].title}</strong>
      <p>{cityCards[room.drawn.deck][room.drawn.index].description}</p>
    </article>}
    {phase.kind === "waiting" ? <div className="city-buttons">
      {room.host === memberId ? <Button disabled={busy || room.players.length < 2} onClick={() => send("start")}>Bắt đầu ván</Button> :
        <p>Chờ chủ phòng bắt đầu ván</p>}
      {room.players.length < 2 && <small>Cần ít nhất 2 người chơi</small>}
    </div> : phase.kind === "finished" ? <p>{cityRank(room)[0]?.name} đứng đầu về tổng tài sản</p> :
      phase.kind === "auction" && property && cityIsProperty(property) ? <>
        <p>Giá mở {money(cityAuctionMin(property))}. Mỗi người gửi một mức giá. Giá cao nhất thắng</p>
        {phase.myBid !== undefined ? <p role="status">{phase.myBid ? `Đã gửi giá ${money(phase.myBid)}` : "Đã bỏ qua"} · Chờ kết quả</p>
          : me && !me.out && me.cash >= cityAuctionMin(property) ? <form className="city-bid" key={phase.tile} onSubmit={event => {
            event.preventDefault();
            void send("bid", { tile: phase.tile, amount: Number(new FormData(event.currentTarget).get("bid")) });
          }}>
            <Field label="Giá kín"><input type="number" inputMode="numeric" name="bid" required step={1}
              min={cityAuctionMin(property)} max={me.cash} defaultValue={cityAuctionMin(property)} /></Field>
            <div className="city-buttons">
              <Button type="submit" disabled={!available}><Gavel size={16} /> Gửi giá</Button>
              <Button variant="secondary" disabled={!available} onClick={() => send("bid", { tile: phase.tile, amount: 0 })}>Bỏ qua</Button>
            </div>
          </form> : <p>Chờ những người đủ tiền gửi giá</p>}
      </> : phase.kind === "offer" ? <>
        <p>{current?.name} chào bán {property?.name} với giá {money(phase.price)}</p>
        {phase.to === memberId && <div className="city-buttons">
          <Button disabled={!available || (me?.cash ?? 0) < phase.price} onClick={() => send("answer", { accept: true })}>Đồng ý</Button>
          <Button variant="secondary" disabled={!available} onClick={() => send("answer", { accept: false })}>Từ chối</Button>
        </div>}
      </> : !own ? <p>Đang chờ người chơi hoàn thành lượt</p> :
        phase.kind === "roll" ? <Button disabled={!available} onClick={() => send("roll")}><Dice5 size={18} /> Tung xúc xắc</Button> :
          phase.kind === "card" ? <Button disabled={!available} onClick={() => send("reveal")}><Sparkles size={18} /> Lật thẻ {deckTitles[phase.deck]}</Button> :
            phase.kind === "buy" && property && cityIsProperty(property) ? <>
              <p>Bạn vừa dừng tại <strong>{property.name}</strong></p>
              <div className="city-buttons">
                <Button disabled={!available || (me?.cash ?? 0) < property.price} onClick={() => send("buy")}>Mua · {money(property.price)}</Button>
                <Button variant="secondary" disabled={!available} onClick={() => send("decline")}>Đưa ra đấu giá</Button>
              </div>
            </> : phase.kind === "debt" ? <>
              <p>Cần trả {money(phase.amount)} · Đang có {money(me?.cash ?? 0)}</p>
              <div className="city-buttons">
                {cityOwned(room, memberId).map(tile => <Button key={tile} variant="secondary" onClick={() => onSelect(tile)}>{cityBoard[tile].name}</Button>)}
                {cityOwned(room, memberId).length === 0 && <Button variant="danger" disabled={!available} onClick={() => send("bankrupt")}>Xác nhận phá sản</Button>}
              </div>
            </> : phase.kind === "end" ? <Button disabled={!available} onClick={() => send("end")}>Kết thúc lượt <ArrowRight size={17} /></Button> : null}
  </section>;
}

function Guide({ close }: { close: () => void }) {
  return <Dialog title="Cách chơi Nhịp Phố" onClose={close} wide className="city-guide">
    <ol className="city-rule-list">
      <li><strong>Vào bàn</strong><p>Chơi với máy hoặc rủ 2–4 người. Mỗi người bắt đầu với {money(cityStartingCash)} tiền phố, dùng trong ván</p></li>
      <li><strong>Đi và mua</strong><p>Mỗi lượt tung hai xúc xắc. Qua Cổng Phố nhận {citySalary}. Nếu ô còn trống, bạn có thể mua hoặc mở đấu giá kín. Giá cao nhất thắng. Nếu bằng giá, người gửi trước thắng</p></li>
      <li><strong>Xây và thu thuê</strong><p>Dừng ở lô của mình hoặc sở hữu đủ khu để xây thêm một tầng mỗi lượt. Hai tầng là tối đa. Một khu hoàn chỉnh tăng gấp đôi tiền thuê lô trống. Có cả ga và bến phà thì mỗi nơi thu gấp đôi</p></li>
      <li><strong>Giao dịch</strong><p>Trong lượt của bạn, có thể chào bán tài sản cho người chơi hoặc bán về quỹ với 60% giá trị. Nếu không đủ tiền trả phí hoặc thuê, bán tài sản để trả nợ</p></li>
      <li><strong>Về đích</strong><p>Chơi đủ {cityRounds} vòng hoặc tới khi chỉ còn một người. Xếp theo tiền mặt cộng giá trị đất và tầng đã xây. Nếu bằng tổng, người có nhiều tiền mặt hơn đứng trước</p></li>
    </ol>
    <details className="city-gallery">
      <summary>Xem 16 thẻ trong ván</summary>
      {Object.entries(cityCards).map(([deck, cards]) => <section key={deck}>
        <h3>{deck === "news" ? "Tin Phố" : "Phố Mình"}</h3>
        <div className="city-gallery-grid">{cards.map(card => <article className="city-card-drawn" data-deck={deck} key={card.title}>
          <strong>{card.title}</strong><p>{card.description}</p>
        </article>)}</div>
      </section>)}
    </details>
  </Dialog>;
}

export default function NhipPho({ memberId }: { memberId: string }) {
  const [view, setView] = useState<CityView>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [seats, setSeats] = useState(4);
  const [guide, setGuide] = useState(false);
  const [create, setCreate] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [tile, setTile] = useState<number>();
  const inFlight = useRef(false);
  const read = useRef(0);
  const room = view?.room;
  const reload = useCallback(async (signal?: AbortSignal, interactive = false) => {
    const version = ++read.current;
    try {
      const response = await fetch(endpoint, { cache: "no-store", signal });
      const data = await response.json() as CityView & { error?: string };
      if (!response.ok) throw new Error(data.error || "Chưa tải được bàn cờ");
      if (!inFlight.current && !signal?.aborted && version === read.current) {
        setView(data as CityView);
        if (interactive) setError("");
      }
    } catch (failure) {
      if (interactive && !signal?.aborted) setError(failure instanceof Error ? failure.message : "Chưa tải được bàn cờ");
    }
  }, []);
  useEffect(() => {
    const invite = new URLSearchParams(window.location.search).get("phong")?.toUpperCase();
    if (invite && invitePattern.test(invite)) setCode(invite);
    const controller = new AbortController();
    void reload(controller.signal, true);
    return () => controller.abort();
  }, [reload]);
  useEffect(() => {
    const interval = window.setInterval(() => {
      if (!document.hidden && !inFlight.current) void reload();
    }, room?.deadline ? 1_300 : 4_000);
    const focus = () => { if (!inFlight.current) void reload(); };
    window.addEventListener("focus", focus);
    return () => { window.clearInterval(interval); window.removeEventListener("focus", focus); };
  }, [reload, !!room?.deadline]);
  const send: Send = async (kind, args) => {
    if (inFlight.current) return false;
    inFlight.current = true;
    read.current++;
    setBusy(true);
    setError("");
    let retry = false;
    try {
      const response = await fetch(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, id: room?.id, version: room?.version, ...args }),
      });
      const data = await response.json() as CityView & { error?: string };
      if (!response.ok) {
        retry = response.status === 409;
        throw new Error(data.error || "Chưa lưu được lượt chơi");
      }
      setView(data as CityView);
      if (kind === "roll" || kind === "reveal" || kind === "create" || kind === "join") setTile(undefined);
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
  const chosen = tile ?? room?.players[room.turn]?.position ?? 0;
  const leave = async () => { if (await send("leave")) setLeaving(false); };
  return <section className="city-game" aria-label="Nhịp Phố">
    {!room ? <>
      <header className="city-hero">
        <img src={art} width={1000} height={1000} alt="Mô hình phố Việt với xe điện, đèn lồng và cầu bắc qua kênh" />
        <div className="city-hero-copy">
          <p>CỜ TỶ PHÚ CỦA ĐỘI</p>
          <h1>Nhịp Phố</h1>
          <p>Mua một góc phố, xây thêm tầng và đón khách qua đường. Bàn cờ 24 ô cho 2–4 người</p>
          <div className="city-buttons">
            <Button disabled={busy || !view} onClick={() => send("create", { seats: 2, solo: true })}><Dice5 size={17} /> Chơi với máy</Button>
            <Button variant="secondary" disabled={busy || !view} onClick={() => setCreate(true)}><Users size={17} /> Tạo phòng</Button>
            <button className="city-guide-link" type="button" onClick={() => setGuide(true)}><BookOpen size={17} /> Luật chơi</button>
          </div>
        </div>
      </header>
      {error && <p className="city-error" role="alert">{error} {!view && <button type="button" onClick={() => reload(undefined, true)}>Thử lại</button>}</p>}
      <section className="city-panel city-lobby">
        <div><h2>Phòng đang mở</h2>
          {view?.open.length ? <ul>{view.open.map(item => <li key={item.id}>
            <span><strong><MapPin size={15} /> Bàn của {item.host}</strong><small>{item.id} · {item.count}/{item.seats} người</small></span>
            <Button variant="secondary" disabled={busy} onClick={() => send("join", { id: item.id })}>Vào phòng</Button>
          </li>)}</ul> : <Empty title={view ? "Chưa có phòng đang mở" : "Đang tải danh sách phòng"} />}
        </div>
        <form className="city-join" onSubmit={join}>
          <Field label="Mã phòng">
            <input value={code} onChange={event => setCode(event.currentTarget.value.toUpperCase())}
              placeholder="6 ký tự" maxLength={6} spellCheck={false} autoCapitalize="characters" />
          </Field>
          <Button type="submit" disabled={!invitePattern.test(code) || busy}>Vào phòng <ArrowRight size={16} /></Button>
        </form>
      </section>
    </> : <>
      <header className="city-table-header">
        <div><p><Landmark size={15} /> CỜ TỶ PHÚ</p><h1>Nhịp Phố</h1></div>
        <div className="city-buttons">
          <Button variant="secondary" onClick={() => setGuide(true)}><BookOpen size={16} /> Luật chơi</Button>
          <Button variant="secondary" disabled={busy} onClick={() => room.phase.kind === "finished" ? leave() : setLeaving(true)}>
            {room.phase.kind === "finished" ? "Về sảnh" : "Rời phòng"}
          </Button>
        </div>
      </header>
      {error && <p className="city-error" role="alert">{error}</p>}
      {room.phase.kind === "waiting" && <div className="city-room-key">
        <div><small>Mã phòng</small><strong>{room.id}</strong></div>
        <Button variant="secondary" onClick={async () => {
          const link = new URL("/", window.location.origin);
          link.searchParams.set("game", "nhip-pho");
          link.searchParams.set("phong", room.id);
          try { await navigator.clipboard.writeText(link.toString()); setCopied(true); }
          catch { setCopied(false); setError(`Chưa sao chép được. Bạn có thể gửi mã phòng ${room.id}`); }
        }}><Copy size={16} /> {copied ? "Đã chép link" : "Mời qua link"}</Button>
      </div>}
      <div className="city-table">
        <CityBoard room={room} selected={chosen} onSelect={setTile} />
        <TurnControls room={room} memberId={memberId} busy={busy} send={send} onSelect={setTile} />
        <TileDetails key={chosen} tile={chosen} room={room} memberId={memberId} busy={busy} send={send} />
        <RoomPlayers room={room} memberId={memberId} />
        <details className="city-panel city-log" open>
          <summary>Diễn biến ván</summary>
          {room.log.length ? <ol>{room.log.map((line, index) => <li key={index}>{line}</li>)}</ol> : <p>Ván chưa bắt đầu</p>}
        </details>
      </div>
    </>}
    {guide && <Guide close={() => setGuide(false)} />}
    {create && <Dialog title="Tạo phòng Nhịp Phố" onClose={() => setCreate(false)} busy={busy}>
      <form onSubmit={async event => {
        event.preventDefault();
        if (await send("create", { seats, solo: false })) setCreate(false);
      }}>
        <Field label="Số chỗ"><select value={seats} onChange={event => setSeats(Number(event.currentTarget.value))}>
          {[2, 3, 4].map(n => <option value={n} key={n}>{n} người</option>)}
        </select></Field>
        <p className="hint">Phòng hiện trong sảnh Trò chơi. Bạn có thể mời thành viên bằng link hoặc mã phòng</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <FormFooter label="Tạo phòng" onCancel={() => setCreate(false)} busy={busy} />
      </form>
    </Dialog>}
    {leaving && <Dialog title="Rời phòng Nhịp Phố" busy={busy} onClose={() => setLeaving(false)}>
      <p>{room?.phase.kind === "waiting" ? "Bạn có thể vào lại khi phòng còn chỗ" : "Rời phòng sẽ bỏ lượt và số tài sản của bạn trong ván này"}</p>
      <div className="city-buttons">
        <Button variant="secondary" disabled={busy} onClick={() => setLeaving(false)}>Ở lại</Button>
        <Button variant="danger" disabled={busy} onClick={leave}>Xác nhận rời</Button>
      </div>
    </Dialog>}
  </section>;
}
