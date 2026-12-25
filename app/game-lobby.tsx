"use client";

import {
  ArrowRight,
  ArrowRightLeft,
  Coins,
  Hammer,
  Landmark,
  Moon,
  Shield,
  Sparkles,
  Sun,
  Trophy,
  Users,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { GameLobbyRoom, GameLobbySurprise, GameLobbyView } from "../lib/game-lobby";
import { forestPairsInfo } from "../lib/forest-pairs";
import { formatCredits } from "../lib/games";
import { isRetiredGame, MYSTERY_BOX_GAME_TITLE, WHEEL_GAME_TITLE } from "../lib/games-availability";
import { isPartyGame, partyGameIds, partyGameInfo, supportsPartyBot } from "../lib/party-game-info";
import { PenguinAndSquirrelDuo, PenguinMascot, SquirrelMascot } from "./animal-hosts";
import DailyQuestsPanel from "./daily-quests";
import { useGameSound } from "./game-sound";
import { useGameTheme } from "./game-theme";
import { Button, Dialog } from "./ui";

export const gameWorldName = "Bé Cánh Cụt và Chị Sóc Nâu";

const titles = {
  "nhip-pho": "Phố Mèo tỷ phú",
  "co-ca-ngua": "Cờ cá ngựa cute",
  "tien-len": "Tiến lên Bắc và Nam",
  "mystery-box": MYSTERY_BOX_GAME_TITLE,
  xo: "Cờ caro",
  "co-vua": "Cờ vua",
} as const;

type Game = GameLobbyRoom["game"];
type CatalogGame = Game | "noi-cap" | "wheel";
export type GameLobbyDestination = CatalogGame | "exchange" | "creditLoans" | "creditItems" | "creditsRank";

type GameCatalogEntry = {
  id: CatalogGame;
  title: string;
  subtitle: string;
  tag: string;
  players: string;
  payout: string;
  cover?: string;
  accent: string;
};

const catalog: readonly GameCatalogEntry[] = [
  ...partyGameIds.map((id): GameCatalogEntry => {
    const game = partyGameInfo[id];
    return { id, title: game.title, subtitle: game.description, tag: game.genre,
      players: game.min + "–" + game.max + " người" + (supportsPartyBot(id) ? " · Có bot" : ""),
      payout: game.detail, accent: game.accent, cover: "image" in game ? game.image : undefined };
  }),
  {
    id: "nhip-pho",
    title: titles["nhip-pho"],
    subtitle: "Tung xúc xắc, mua ô phố và xây nhà cùng bạn bè hoặc bot",
    tag: "Cờ tỷ phú",
    players: "2–4 người · Có bot",
    payout: "24 ô",
    cover: "/games/covers/pho-meo-cover.jpg",
    accent: "mint",
  },
  {
    id: "tien-len",
    title: titles["tien-len"],
    subtitle: "Chọn luật miền Bắc hoặc miền Nam, chơi cùng thành viên hoặc thêm bot vào bàn",
    tag: "13 lá",
    players: "2–4 người · Có bot",
    payout: "Chặt heo · Tới trắng",
    cover: "/games/covers/tien-len-cover.jpg",
    accent: "sky",
  },
  {
    id: "co-ca-ngua",
    title: titles["co-ca-ngua"],
    subtitle: "4 chú ngựa chibi tung xúc xắc 3D, đá ngựa vui nhộn và đua về Lâu đài Sao Vàng",
    tag: "Dân gian cute",
    players: "2–4 người · Có máy",
    payout: "Đá ngựa · Cược hạt dẻ",
    cover: "/games/covers/co-ca-ngua-cover.jpg",
    accent: "peach",
  },
  {
    id: "wheel",
    title: WHEEL_GAME_TITLE,
    subtitle: "Quay vòng 11 ô hệ số bằng hạt dẻ",
    tag: "May mắn",
    players: "1 người",
    payout: "Hệ số đến ×6",
    accent: "peach",
  },
  {
    id: "mystery-box",
    title: titles["mystery-box"],
    subtitle: "Mở hộp cùng bạn bè và thú máy. Người trụ lại cuối cùng nhận quỹ hạt dẻ.",
    tag: "Tiệc 3D",
    players: "2–6 người · Có bot",
    payout: "Gom trọn quỹ",
    accent: "lavender",
  },
  {
    id: "xo",
    title: titles.xo,
    subtitle: "Đấu trí 5 quân liên tiếp trên bàn gỗ 20 × 20",
    tag: "Chiến thuật",
    players: "2 người",
    payout: "Thưởng ×1,95",
    cover: "/games/covers/xo.jpg",
    accent: "sky",
  },
  {
    id: "co-vua",
    title: titles["co-vua"],
    subtitle: "Chơi một ván với bạn bè hoặc luyện tập với máy",
    tag: "Chiến thuật",
    players: "2 người · Có máy",
    payout: "Bàn cờ 8 × 8",
    cover: "/games/covers/co-vua.webp",
    accent: "mint",
  },
  {
    id: "noi-cap",
    title: forestPairsInfo.title,
    subtitle: forestPairsInfo.description,
    tag: "Giải đố",
    players: "1 người",
    payout: "Tối đa 2 góc rẽ",
    cover: forestPairsInfo.cover,
    accent: "mint",
  },
];

const spotlights: readonly {
  game: Game;
  eyebrow: string;
  title: string;
  description: string;
  cta: string;
  chips: readonly string[];
  cover?: string;
}[] = [
  {
    game: "tien-len",
    eyebrow: "Bàn bài cùng bạn bè",
    title: titles["tien-len"],
    description: "Chơi Tiến lên Bắc hoặc Nam với bạn bè và bot.",
    cta: "Vào Tiến lên",
    chips: ["Miền Bắc", "Miền Nam", "Có bot"],
    cover: "/games/covers/tien-len-cover.jpg",
  },
  {
    game: "co-ca-ngua",
    eyebrow: "Dân gian cute 3D",
    title: titles["co-ca-ngua"],
    description: "Tung xúc xắc 3D xuất chuồng 4 chú ngựa chibi, đá ngựa đối thủ ăn thêm lượt và đua về Lâu đài Sao Vàng.",
    cta: "Chơi Cờ cá ngựa",
    chips: ["2–4 người · Bot", "Đá ngựa +1 lượt", "Cược hạt dẻ"],
    cover: "/games/covers/co-ca-ngua-cover.jpg",
  },
  {
    game: "mystery-box",
    eyebrow: "Tiệc thú cưng",
    title: titles["mystery-box"],
    description: "Mở những chiếc hộp bất ngờ. Hộp an toàn giúp bạn tiếp tục, còn ô nghỉ kết thúc lượt chơi trong ván.",
    cta: `Chơi ${MYSTERY_BOX_GAME_TITLE}`,
    chips: ["2–6 người", "12 hộp", "Gom trọn quỹ"],
  },
];

const creditsLinks = [
  { id: "exchange", label: "Đổi điểm chuyên cần", detail: "Quy đổi điểm chuyên cần ↔ hạt dẻ", icon: ArrowRightLeft, tone: "sky" },
  { id: "creditLoans", label: "Vay hạt dẻ", detail: "Hạn mức 1.000.000 · Lãi 20%", icon: Landmark, tone: "honey" },
  { id: "creditItems", label: "Vật phẩm xinh", detail: "Khiên bảo vệ & Búa vui nhộn", icon: Shield, tone: "mint" },
  { id: "creditsRank", label: "Bảng vàng thú cưng", detail: "Top thành viên tích nhiều hạt dẻ", icon: Trophy, tone: "berry" },
] as const;

const roomShortLabels: Partial<Record<Game, string>> = {
  "tien-len": "Tiến lên",
  "co-ca-ngua": "Cá ngựa",
};

function roomGameLabel(game: Game) {
  return isPartyGame(game) ? partyGameInfo[game].title : (roomShortLabels[game] ?? titles[game]);
}

function GameTiles({ items, rooms, onOpen }: {
  items: readonly GameCatalogEntry[];
  rooms: readonly GameLobbyRoom[];
  onOpen: (destination: GameLobbyDestination) => void;
}) {
  return <div className="game-tile-grid">
    {items.map(item => {
      const openCount = rooms.filter(room => room.game === item.id && room.status === "waiting").length;
      return (
        <button
          className={`game-tile game-tile-${item.id}`}
          data-accent={item.accent}
          type="button"
          key={item.id}
          onClick={() => onOpen(item.id)}
        >
          <div className="game-tile-media">
            {item.cover ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={item.cover} alt="" loading="lazy" />
            ) : item.id === "dau-thu" ? (
              <div className="animal-duel-cover" aria-hidden="true"><span>🐱</span></div>
            ) : item.id === "meo-no" ? (
              <div className="meo-no-cover" aria-hidden="true"><span>🐱</span><span>🍿</span></div>
            ) : isPartyGame(item.id) ? (
              <div className="party-cover" aria-hidden="true" style={{ backgroundPosition: partyGameInfo[item.id].cover }} />
            ) : item.id === "wheel" ? (
              <div className="wheel-tile-cover" aria-hidden="true"><span /></div>
            ) : (
              <div className="mystery-tile-cover" aria-hidden="true"><i /><i /><i /></div>
            )}
            <div className="game-tile-badges">
              <span className="game-tile-tag">{item.tag}</span>
              {openCount > 0 ? (
                <span className="game-tile-live"><i aria-hidden="true" /> {openCount} bàn chờ</span>
              ) : null}
            </div>
            <span className="game-tile-payout">{item.payout}</span>
          </div>
          <div className="game-tile-body">
            <div className="game-tile-head">
              <strong>{item.title}</strong>
              <span className="game-tile-go" aria-hidden="true"><ArrowRight size={15} /></span>
            </div>
            <p>{item.subtitle}</p>
            <span className="game-tile-players"><Users size={13} aria-hidden="true" /> {item.players}</span>
          </div>
        </button>
      );
    })}
  </div>;
}

const numberFormat = new Intl.NumberFormat("vi-VN");

export default function GameLobby({ memberId, isAdmin, onOpen }: {
  memberId: string;
  isAdmin: boolean;
  onOpen: (destination: GameLobbyDestination, roomId?: string) => void;
}) {
  const { enabled: soundEnabled, toggle: toggleSound } = useGameSound();
  const { isDark, toggle: toggleTheme } = useGameTheme();
  const [view, setView] = useState<GameLobbyView>();
  const [spotlightIndex, setSpotlightIndex] = useState(0);
  const [roomStatus, setRoomStatus] = useState<GameLobbyRoom["status"]>("waiting");
  const [gameFilter, setGameFilter] = useState<Game | "all">("all");
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [surprise, setSurprise] = useState<GameLobbySurprise>();
  const seenSurprise = useRef<string>(undefined);
  const surpriseDay = view?.surprise?.day;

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
      } catch (problem) {
        if (!controller.signal.aborted) setError(problem instanceof Error ? problem.message : "Chưa tải được phòng chơi");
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

  useEffect(() => {
    if (!surpriseDay || seenSurprise.current === surpriseDay) return;
    const key = `nhip:lobby-hammer:${memberId}`;
    const controller = new AbortController();
    let pending = false;
    const check = async () => {
      if (pending || document.hidden || document.querySelector('.dialog[aria-modal="true"], dialog[open]')) return;
      try {
        if (localStorage.getItem(key) === surpriseDay) {
          window.clearInterval(timer);
          return;
        }
      } catch { /* The in-memory marker also works without browser storage. */ }
      pending = true;
      try {
        const query = new URLSearchParams({ surprise: surpriseDay });
        const response = await fetch(`/api/games/lobby?${query}`, { method: "POST", signal: controller.signal });
        if (!response.ok) {
          if (response.status < 500) window.clearInterval(timer);
          return;
        }
        const received = await response.json() as GameLobbyView;
        if (controller.signal.aborted || document.hidden || document.querySelector('.dialog[aria-modal="true"], dialog[open]')) return;
        window.clearInterval(timer);
        setView(received);
        if (!received.surprise?.takenCents) return;
        seenSurprise.current = surpriseDay;
        try { localStorage.setItem(key, surpriseDay); } catch { /* The in-memory marker covers this visit. */ }
        setSurprise(received.surprise);
      } catch { /* A later check can retry the same day. */ }
      finally { pending = false; }
    };
    const timer = window.setInterval(() => void check(), 12_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [memberId, surpriseDay]);

  const allRooms = view?.rooms ?? [];
  const myActiveRooms = allRooms.filter(room => room.member);
  const waitingCount = allRooms.filter(room => room.status === "waiting").length;
  const playingCount = allRooms.filter(room => room.status === "playing").length;
  const rooms = allRooms.filter(room =>
    room.status === roomStatus && (gameFilter === "all" || room.game === gameFilter));
  const spotlight = spotlights[spotlightIndex];
  const SoundIcon = soundEnabled ? Volume2 : VolumeX;
  const ThemeIcon = isDark ? Sun : Moon;

  return <div className="game-hub">
    <header className="game-hub-heading">
      <div className="game-hub-welcome">
        <PenguinAndSquirrelDuo className="game-hub-duo" />
        <div className="game-hub-title">
          <span className="game-hub-eyebrow">
            <Sparkles size={13} aria-hidden="true" /> Khu vui chơi thú cưng 3D
          </span>
          <h1>{gameWorldName}</h1>
          <p className="game-hub-subtitle">
            Chơi cùng {gameWorldName} để thu thập hạt dẻ.
          </p>
        </div>
      </div>
      <div className="game-hub-heading-right">
        <button
          type="button"
          className="game-topbar-theme"
          aria-label={isDark ? "Chuyển sang giao diện Sáng xinh" : "Chuyển sang giao diện Tối ngầu"}
          aria-pressed={isDark}
          title={isDark ? "Đang dùng phông tối ngầu — bấm để đổi Sáng xinh" : "Đổi sang phông tối ngầu"}
          onClick={toggleTheme}
        >
          <ThemeIcon size={16} aria-hidden="true" />
          <span>{isDark ? "Sáng xinh" : "Tối ngầu"}</span>
        </button>
        <button
          type="button"
          className="game-topbar-sound"
          aria-label={soundEnabled ? "Tắt âm thanh trò chơi" : "Bật âm thanh trò chơi"}
          aria-pressed={soundEnabled}
          onClick={toggleSound}
        >
          <SoundIcon size={16} aria-hidden="true" />
          <span>{soundEnabled ? "Âm thanh" : "Đã tắt"}</span>
        </button>
        {view && <div className="game-hub-wallet" data-game-balance={view.balanceCents}>
          <Coins size={19} aria-hidden="true" />
          <div>
            <span>Hạt dẻ</span>
            <strong>{formatCredits(view.balanceCents)}</strong>
          </div>
        </div>}
      </div>
    </header>

    <div className="game-hub-lead">
      <section
        className="game-hub-hero"
        data-featured-game={spotlight.game}
        aria-labelledby="game-hub-feature"
        style={spotlight.cover ? { backgroundImage: `url("${spotlight.cover}")` } : undefined}
      >
        <div className="game-hub-hero-copy">
          <p className="game-hub-hero-eyebrow"><Sparkles size={13} aria-hidden="true" /> {spotlight.eyebrow}</p>
          <h2 id="game-hub-feature">{spotlight.title}</h2>
          <span className="game-hub-hero-desc">{spotlight.description}</span>
          <div className="game-hub-hero-tags">
            {spotlight.chips.map(chip => <span key={chip}>{chip}</span>)}
          </div>
          <div className="game-hub-hero-actions">
            <Button onClick={() => onOpen(spotlight.game)}>
              {spotlight.cta} <ArrowRight size={16} aria-hidden="true" />
            </Button>
          </div>
        </div>
        <div className="game-hub-hero-switcher" role="tablist" aria-label="Trò chơi nổi bật">
          {spotlights.map((item, index) => (
            <button
              key={item.game}
              type="button"
              role="tab"
              aria-selected={index === spotlightIndex}
              onClick={() => setSpotlightIndex(index)}
            >
              {roomGameLabel(item.game)}
            </button>
          ))}
        </div>
      </section>

      <nav className="game-hub-credits" aria-label="Kho hạt dẻ · Quà và tiện ích">
        <div className="game-hub-credits-head">
          <div>
            <span>Tiện ích Sóc Nâu</span>
            <h2>Kho hạt dẻ · Quà và tiện ích</h2>
          </div>
          <SquirrelMascot size={46} className="game-hub-dock-mascot" />
        </div>
        <div className="game-hub-credits-list">
          {creditsLinks.filter(link => !isAdmin || link.id !== "exchange").map(({ id, label, detail, icon: Icon, tone }) =>
            <button key={id} type="button" data-tone={tone} onClick={() => onOpen(id)}>
              <span className="game-hub-credit-icon" data-tone={tone}><Icon size={17} aria-hidden="true" /></span>
              <span className="game-hub-credit-copy">
                <strong>{label}</strong>
                <small>{detail}</small>
              </span>
              <ArrowRight size={15} className="game-hub-credit-arrow" aria-hidden="true" />
            </button>)}
        </div>
      </nav>
    </div>

    <DailyQuestsPanel
      onOpenGame={game => { if (!isRetiredGame(game)) onOpen(game); }}
      onBalanceChange={() => setRetry(count => count + 1)}
    />

    {myActiveRooms.length > 0 && (
      <section className="game-hub-resume" aria-label="Bàn bạn đang tham gia">
        <div className="game-hub-resume-head">
          <span className="game-live-dot" aria-hidden="true" />
          <strong>Bạn đang có mặt trong bàn chơi</strong>
        </div>
        <ul>
          {myActiveRooms.map(room => (
            <li key={`own-${room.game}-${room.id}`}>
              <span className="game-room-badge" data-game={room.game}>{roomGameLabel(room.game)}</span>
              <div className="game-room-info">
                <strong>Bàn của {room.name || "Thành viên Nhịp Đội"}</strong>
                <small>
                  {[
                    room.status === "playing" ? "Đang diễn ra" : "Đang chờ",
                    room.stake ? `Cược ${numberFormat.format(room.stake)} hạt dẻ` : undefined,
                    room.meta,
                  ].filter(Boolean).join(" · ")}
                </small>
              </div>
              <span className="game-room-seats">
                <Users size={14} aria-hidden="true" />{" "}
                {room.count}/{room.capacity}
              </span>
              <Button onClick={() => onOpen(room.game, room.id)}>
                Tiếp tục <ArrowRight size={15} aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      </section>
    )}

    <section className="game-hub-rooms" aria-labelledby="game-hub-rooms-heading">
      <div className="game-hub-rooms-top">
        <div className="game-hub-rooms-title">
          <PenguinMascot size={36} />
          <div>
            <div className="game-hub-rooms-heading-row">
              <span className="game-live-dot" aria-hidden="true" />
              <h2 id="game-hub-rooms-heading">Góc chơi đang vui</h2>
            </div>
            <small>Nhấn vào bất kỳ bàn nào để tham gia ngay cùng mọi người</small>
          </div>
        </div>
        <div className="game-room-status-tabs" role="group" aria-label="Trạng thái phòng">
          <button type="button" aria-pressed={roomStatus === "waiting"} onClick={() => setRoomStatus("waiting")}>
            Phòng chờ <small>{waitingCount}</small>
          </button>
          <button type="button" aria-pressed={roomStatus === "playing"} onClick={() => setRoomStatus("playing")}>
            Đang diễn ra <small>{playingCount}</small>
          </button>
        </div>
      </div>

      <div className="game-room-filter-chips" role="group" aria-label="Lọc phòng theo trò">
        <button type="button" aria-pressed={gameFilter === "all"} onClick={() => setGameFilter("all")}>
          Tất cả
        </button>
        {catalog.map(({ id: game }) => {
          if (game === "noi-cap" || game === "wheel") return null;
          const count = allRooms.filter(room => room.status === roomStatus && room.game === game).length;
          return (
            <button key={game} type="button" aria-pressed={gameFilter === game} onClick={() => setGameFilter(game)}>
              {roomGameLabel(game)}
              {count > 0 && <small>{count}</small>}
            </button>
          );
        })}
      </div>

      {error && <div className="game-room-error" role="status">
        <span>{error}</span>
        <Button variant="secondary" onClick={() => setRetry(count => count + 1)}>Thử lại</Button>
      </div>}
      {!view && !error && <p className="game-room-empty" role="status">Đang tải danh sách góc chơi…</p>}
      {view && rooms.length === 0 && !error && <p className="game-room-empty">
        {roomStatus === "waiting"
          ? "Chưa có bàn chờ nào ở mục này. Chọn một trò bên dưới để rủ Bé Cánh Cụt mở bàn mới nhé!"
          : "Hiện chưa có bàn nào đang đấu mà bạn có thể ghé xem hoặc chơi tiếp."}
      </p>}
      {rooms.length > 0 && <ul className="game-room-list">{rooms.map(room => <li key={room.game + room.id} data-member={room.member || undefined}>
        <div className="game-room-meta-col">
          <div className="game-room-meta-top">
            <span className="game-room-badge" data-game={room.game}>{isPartyGame(room.game) ? partyGameInfo[room.game].title : titles[room.game]}</span>
            {room.stake !== undefined && room.stake > 0 && (
              <span className="game-room-stake">
                <Coins size={13} aria-hidden="true" /> {numberFormat.format(room.stake)} hạt dẻ
              </span>
            )}
          </div>
          <strong className="game-room-host">
            {room.name || "Thành viên Nhịp Đội"}
          </strong>
          {room.meta && <small className="game-room-detail">{room.meta}</small>}
        </div>
        <div className="game-room-right">
          <span
            className="game-room-seats"
          >
            <Users size={14} aria-hidden="true" />{" "}
            {room.count}/{room.capacity}
          </span>
          <Button variant={room.member ? "primary" : "secondary"} onClick={() => onOpen(room.game, room.id)}>
            {room.member ? "Mở phòng" : room.status === "playing" ? "Xem" : "Vào"}
          </Button>
        </div>
      </li>)}</ul>}
    </section>

    <section className="game-hub-catalog" aria-labelledby="game-catalog-heading">
      <div className="game-hub-catalog-head">
        <div>
          <span className="game-hub-section-eyebrow">Bộ sưu tập thú cưng 3D</span>
          <h2 id="game-catalog-heading">{catalog.length} trò chơi muôn màu</h2>
        </div>
      </div>

      <GameTiles items={catalog} rooms={allRooms} onOpen={onOpen} />
    </section>
    {surprise && <Dialog className="game-surprise-dialog" onClose={() => setSurprise(undefined)}
      title={<>Tài khoản của bạn vừa bị <strong>{surprise.initial}.</strong> đập!</>}
      description={`Ví mất ${formatCredits(surprise.takenCents ?? 0)} hạt dẻ`}>
      <div className="game-surprise-content">
        <span className="game-surprise-icon"><Hammer size={38} aria-hidden="true" /></span>
        <Button onClick={() => setSurprise(undefined)}>Tiếp tục chơi</Button>
      </div>
    </Dialog>}
  </div>;
}
