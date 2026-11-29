"use client";

import { ArrowRightLeft, Coins, Gamepad2, Landmark, Shield, Trophy, Users } from "lucide-react";
import { useEffect, useState } from "react";
import type { GameLobbyRoom, GameLobbyView } from "../lib/game-lobby";
import { formatCredits } from "../lib/games";
import { Button } from "./ui";

const titles = {
  "nhip-pho": "Cờ tỷ phú",
  "mystery-box": "Russian Roulette 3D",
  blackjack: "Blackjack",
  xo: "XO",
  coinflip: "Coinflip",
  wheel: "Vòng quay may mắn",
} as const;

type Game = keyof typeof titles;
export type GameLobbyDestination = Game | "exchange" | "creditLoans" | "creditItems" | "creditsRank";

const captions: Record<Game, string> = {
  "nhip-pho": "2–4 người · Có chơi với máy",
  "mystery-box": "2–6 người",
  blackjack: "1–6 người",
  xo: "2 người · Bàn 20 × 20",
  coinflip: "1 người",
  wheel: "1 người",
};
const categories: { title: string; games: Game[] }[] = [
  { title: "Nổi bật", games: ["mystery-box", "nhip-pho", "blackjack"] },
  { title: "Board game", games: ["nhip-pho", "xo"] },
  { title: "Game bài", games: ["blackjack"] },
  { title: "Khác", games: ["mystery-box", "coinflip", "wheel"] },
];
const creditsLinks = [
  { id: "exchange", label: "Đổi điểm tháng", icon: ArrowRightLeft },
  { id: "creditLoans", label: "Vay credits", icon: Landmark },
  { id: "creditItems", label: "Vật phẩm", icon: Shield },
  { id: "creditsRank", label: "Hạng credits", icon: Trophy },
] as const;
const roomGames: GameLobbyRoom["game"][] = ["nhip-pho", "blackjack", "xo", "mystery-box"];

function GameArtwork({ game }: { game: Game }) {
  return <span className="game-tile-art" aria-hidden="true">
    {game === "blackjack" && <span className="game-art-cards"><b>A<span>♠</span></b><b>K<span>♥</span></b></span>}
    {game === "xo" && <span className="game-art-xo"><b>×</b><b>○</b><b>○</b><b>×</b></span>}
    {game === "coinflip" && <span className="game-art-coins"><i /><i /></span>}
    {game === "wheel" && <span className="game-art-wheel"><i /></span>}
  </span>;
}

export default function GameLobby({ isAdmin, onOpen }: {
  isAdmin: boolean;
  onOpen: (destination: GameLobbyDestination, roomId?: string) => void;
}) {
  const [view, setView] = useState<GameLobbyView>();
  const [roomStatus, setRoomStatus] = useState<GameLobbyRoom["status"]>("waiting");
  const [gameFilter, setGameFilter] = useState<GameLobbyRoom["game"] | "all">("all");
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let inFlight = false;
    async function load() {
      if (document.hidden || inFlight) return;
      inFlight = true;
      try {
        const response = await fetch("/api/games/lobby", { cache: "no-store", signal: controller.signal });
        const data = await response.json() as GameLobbyView & { error?: string };
        if (!response.ok) throw new Error(data.error || "Chưa tải được phòng chơi");
        if (!controller.signal.aborted) { setView(data); setError(""); }
      } catch (error) {
        if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "Chưa tải được phòng chơi");
      } finally {
        inFlight = false;
      }
    }
    const refresh = () => { void load(); };
    refresh();
    const timer = window.setInterval(refresh, 6_000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [retry]);

  const rooms = view?.rooms.filter(room =>
    room.status === roomStatus && (gameFilter === "all" || gameFilter === room.game)) ?? [];
  return <div className="game-hub">
    <header className="game-hub-heading">
      <h1><Gamepad2 size={26} aria-hidden="true" /> Trò chơi</h1>
      {view && <div className="game-hub-wallet"><Coins size={19} aria-hidden="true" />
        <strong>{formatCredits(view.balanceCents)}</strong> credits
      </div>}
    </header>
    <div className="game-hub-lead">
      <section className="game-hub-hero" aria-labelledby="game-hub-feature">
        <div>
          <p>Nhịp Phố</p>
          <h2 id="game-hub-feature">Cờ tỷ phú</h2>
          <span>Tung xúc xắc, mở đất và xây phố cùng bạn bè</span>
          <Button onClick={() => onOpen("nhip-pho")}>Mở Nhịp Phố</Button>
        </div>
      </section>
      <nav className="game-hub-credits" aria-label="Mục credits">
        <h2>Credits</h2>
        {creditsLinks.filter(link => !isAdmin || link.id !== "exchange").map(({ id, label, icon: Icon }) =>
          <button key={id} type="button" onClick={() => onOpen(id)}>
            <Icon size={18} aria-hidden="true" />{label}
          </button>)}
      </nav>
    </div>
    <section className="game-hub-rooms" aria-labelledby="game-hub-rooms-heading">
      <h2 id="game-hub-rooms-heading">Phòng chơi</h2>
      <div className="game-room-controls">
        <div role="group" aria-label="Trạng thái phòng">
          <button type="button" aria-pressed={roomStatus === "waiting"} onClick={() => setRoomStatus("waiting")}>Phòng chờ</button>
          <button type="button" aria-pressed={roomStatus === "playing"} onClick={() => setRoomStatus("playing")}>Đang diễn ra</button>
        </div>
        <select aria-label="Lọc phòng theo trò" value={gameFilter} onChange={event => {
          const value = event.currentTarget.value;
          setGameFilter(roomGames.find(game => game === value) ?? "all");
        }}>
          <option value="all">Tất cả trò</option>
          {roomGames.map(game => <option key={game} value={game}>{titles[game]}</option>)}
        </select>
      </div>
      {error && <div className="game-room-error" role="status">
        {error}<Button variant="secondary" onClick={() => setRetry(count => count + 1)}>Thử lại</Button>
      </div>}
      {!view && !error && <p className="game-room-empty" role="status">Đang tải phòng chơi…</p>}
      {view && rooms.length === 0 && !error && <p className="game-room-empty">
        {roomStatus === "waiting" ? "Chưa có phòng chờ. Chọn một trò bên dưới để tạo phòng." : "Hiện chưa có phòng nào bạn có thể vào xem hoặc chơi tiếp."}
      </p>}
      {rooms.length > 0 && <ul className="game-room-list">{rooms.map(room => <li key={room.game + room.id}>
        <div><strong>{titles[room.game]}</strong><small>{room.name || "Thành viên Nhịp Đội"}</small></div>
        <span className="game-room-seats" title={room.game === "blackjack" ? `${room.capacity} chỗ cược` : undefined}>
          <Users size={15} aria-hidden="true" /> {room.game === "blackjack" ? `${room.count} người` : `${room.count}/${room.capacity}`}
        </span>
        <Button variant="secondary" onClick={() => onOpen(room.game, room.id)}>
          {room.member ? "Mở phòng" : room.status === "playing" ? "Xem" : "Vào"}
        </Button>
      </li>)}</ul>}
    </section>
    {categories.map(({ title, games }, index) => <section className="game-hub-category" key={title} aria-labelledby={`game-group-${index}`}>
      <h2 id={`game-group-${index}`}>{title}</h2>
      <div className="game-tile-grid">{games.map(game => <button className={`game-tile game-tile-${game}`} type="button" key={game}
        onClick={() => onOpen(game)}>
        <GameArtwork game={game} />
        <span className="game-tile-label"><strong>{titles[game]}</strong><small>{captions[game]}</small></span>
      </button>)}</div>
    </section>)}
  </div>;
}
