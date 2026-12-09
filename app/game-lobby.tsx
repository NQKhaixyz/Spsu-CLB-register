"use client";

import {
  ArrowRight,
  ArrowRightLeft,
  Coins,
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
import { useEffect, useState } from "react";
import type { GameLobbyRoom, GameLobbyView } from "../lib/game-lobby";
import { formatCredits } from "../lib/games";
import { isPartyGame, partyGameIds, partyGameInfo, type PartyGame } from "../lib/party-game-info";
import { PenguinAndSquirrelDuo, PenguinMascot, SquirrelMascot } from "./animal-hosts";
import DailyQuestsPanel from "./daily-quests";
import { useGameSound } from "./game-sound";
import { useGameTheme } from "./game-theme";
import { Button } from "./ui";

export const gameWorldName = "Bé Cánh Cụt và Chị Sóc Nâu";

const titles = {
  "nhip-pho": "Phố Mèo tỷ phú",
  "co-ca-ngua": "Cờ cá ngựa cute",
  "tien-len": "Tiến lên Bắc và Nam",
  baccarat: "Baccarat Cánh Cụt & Sóc Nâu",
  blackjack: "Xì dách Sóc Nâu",
  "mystery-box": "Hộp bí ẩn 3D",
  xo: "Cờ XO gỗ xinh",
  coinflip: "Tung xu cầu vồng",
  wheel: "Vòng quay muôn màu",
  plinko: "Plinko hạt dẻ 3D",
} as const;

type Game = keyof typeof titles | PartyGame;
export type GameLobbyDestination = Game | "exchange" | "creditLoans" | "creditItems" | "creditsRank";

type GameCatalogEntry = {
  id: Game;
  title: string;
  subtitle: string;
  tag: string;
  players: string;
  payout: string;
  mode: "multi" | "solo";
  cover?: string;
  accent: string;
};

const catalog: readonly GameCatalogEntry[] = [
  ...partyGameIds.map((id): GameCatalogEntry => {
    const game = partyGameInfo[id];
    return { id, title: game.title, subtitle: game.description, tag: game.genre,
      players: game.min + "–" + game.max + " người", payout: game.detail, mode: "multi", accent: game.accent };
  }),
  {
    id: "nhip-pho",
    title: "Phố Mèo tỷ phú",
    subtitle: "Tung xúc xắc 3D, dắt linh vật dạo phố đèn lồng, xây nhà xinh và tranh quỹ hạt dẻ",
    tag: "Cờ tỷ phú",
    players: "2–4 người · Có máy",
    payout: "24 ô · Cược hạt dẻ",
    mode: "multi",
    cover: "/games/covers/pho-meo-cover.jpg",
    accent: "mint",
  },
  {
    id: "co-ca-ngua",
    title: "Cờ cá ngựa cute",
    subtitle: "4 chú ngựa chibi tung xúc xắc 3D, đá ngựa vui nhộn và đua về Lâu đài Sao Vàng",
    tag: "Dân gian cute",
    players: "2–4 người · Có máy",
    payout: "Đá ngựa · Cược hạt dẻ",
    mode: "multi",
    cover: "/games/covers/co-ca-ngua-cover.jpg",
    accent: "peach",
  },
  {
    id: "tien-len",
    title: "Tiến lên Bắc và Nam",
    subtitle: "Chọn luật miền Bắc hoặc miền Nam, chơi cùng thành viên hoặc thêm bot vào bàn",
    tag: "Mới · 13 lá",
    players: "2–4 người · Có bot",
    payout: "Chặt heo · Tới trắng",
    mode: "multi",
    cover: "/games/covers/tien-len-cover.jpg",
    accent: "sky",
  },
  {
    id: "baccarat",
    title: "Baccarat Cánh Cụt & Sóc Nâu",
    subtitle: "Bàn chung 24/7 xoay tua 20s/ván cùng Bé Cánh Cụt và Sóc Nâu, nặn bài 3D & soi cầu sáng rõ",
    tag: "Trực tiếp 20s",
    players: "Phòng chung · Xoay tua 20s",
    payout: "Thưởng tới 11:1",
    mode: "multi",
    cover: "/games/covers/baccarat.jpg",
    accent: "berry",
  },
  {
    id: "blackjack",
    title: "Xì dách Sóc Nâu",
    subtitle: "Ngồi cùng bàn tối đa 6 ghế để Sóc Nâu chia bài 21 điểm, thả chip kẹo ngọt thắng 3:2",
    tag: "Game bài vui",
    players: "1–6 người",
    payout: "Thắng 3:2",
    mode: "multi",
    cover: "/games/covers/blackjack.jpg",
    accent: "honey",
  },
  {
    id: "mystery-box",
    title: "Hộp bí ẩn 3D",
    subtitle: "Mở hộp cùng bạn bè và thú máy. Người trụ lại cuối cùng nhận quỹ hạt dẻ.",
    tag: "Tiệc 3D",
    players: "2–6 người",
    payout: "Gom trọn quỹ",
    mode: "multi",
    accent: "lavender",
  },
  {
    id: "xo",
    title: "Cờ XO gỗ xinh",
    subtitle: "Đấu trí 5 quân liên tiếp trên bàn gỗ ấm áp 20 × 20 dễ thương, thắng gọn ăn thưởng ×1,95",
    tag: "Chiến thuật",
    players: "2 người",
    payout: "Thưởng ×1,95",
    mode: "multi",
    cover: "/games/covers/xo.jpg",
    accent: "sky",
  },
  {
    id: "coinflip",
    title: "Tung xu cầu vồng",
    subtitle: "Chọn mặt đồng xu 3D cầu vồng lấp lánh, phân định 50/50 siêu nhanh trong một cú tung",
    tag: "Chơi nhanh",
    players: "1 người",
    payout: "Thưởng ×1,9",
    mode: "solo",
    cover: "/games/covers/coinflip.jpg",
    accent: "honey",
  },
  {
    id: "wheel",
    title: "Vòng quay muôn màu",
    subtitle: "11 ô cầu vồng đồng xác suất từ ×−4 đến ×6, hoàn 19% hạt dẻ mỗi chu kỳ 10 lượt quay",
    tag: "Hoàn cược 19%",
    players: "1 người",
    payout: "Lên tới ×6",
    mode: "solo",
    cover: "/games/covers/wheel.jpg",
    accent: "mint",
  },
  {
    id: "plinko",
    title: "Plinko hạt dẻ 3D",
    subtitle: "Thả cùng lúc tới 20 xu vàng nảy qua 8–16 tầng chốt lung linh và săn ô góc ×1.000",
    tag: "Mới · Thả nhiều xu",
    players: "1 người · Tới 20 xu/lần",
    payout: "Lên tới ×1.000",
    mode: "solo",
    cover: "/games/covers/plinko-cover.jpg",
    accent: "honey",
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
    game: "plinko",
    eyebrow: "Mới ra mắt · Thả nhiều xu cùng lúc",
    title: "Plinko hạt dẻ 3D",
    description: "Sóc Nâu và Bé Cánh Cụt mời bạn thả mưa xu vàng tới 20 xu mỗi lượt — tự chọn 8–16 tầng chốt, Turbo 2× và săn ô góc ×1.000!",
    cta: "Chơi Plinko ngay",
    chips: ["Thả 1–20 xu/lần", "Tới ×1.000", "Chế độ tự thả & Turbo"],
    cover: "/games/covers/plinko-cover.jpg",
  },
  {
    game: "tien-len",
    eyebrow: "Mới ra mắt · Đấu bài 13 lá",
    title: "Tiến lên Bắc và Nam",
    description: "Mở phòng 2–4 nhà với thành viên và bot theo luật miền Bắc hoặc miền Nam",
    cta: "Chơi Tiến lên ngay",
    chips: ["2–4 nhà", "miền Bắc và miền Nam", "Có bot"],
    cover: "/games/covers/tien-len-cover.jpg",
  },
  {
    game: "baccarat",
    eyebrow: "Trực tiếp 24/7 · Bàn chung 20 giây",
    title: "Baccarat Cánh Cụt & Sóc Nâu",
    description: "Cổ vũ Bé Cánh Cụt hay Sóc Nâu trong bàn chung xoay tua 20 giây mỗi ván — công khai tổng cược 5 cửa, nặn bài 3D và soi cầu Đường lớn.",
    cta: "Vào bàn Baccarat Trực tiếp",
    chips: ["Xoay tua 20s/ván", "Nặn bài 3D", "Đôi 11:1 · Hòa 8:1"],
    cover: "/games/covers/baccarat.jpg",
  },
  {
    game: "nhip-pho",
    eyebrow: "Phố Mèo · Cờ tỷ phú 3D",
    title: "Phố Mèo tỷ phú",
    description: "Tung xúc xắc 3D, dắt linh vật dạo phố đèn lồng, xây nhà xinh, đấu giá kín và tranh quỹ thưởng hạt dẻ.",
    cta: "Mở Phố Mèo tỷ phú",
    chips: ["2–4 người", "Cược hạt dẻ", "Xúc xắc 3D"],
    cover: "/games/covers/pho-meo-cover.jpg",
  },
  {
    game: "co-ca-ngua",
    eyebrow: "Dân gian cute 3D",
    title: "Cờ cá ngựa cute",
    description: "Tung xúc xắc 3D xuất chuồng 4 chú ngựa chibi, đá ngựa đối thủ ăn thêm lượt và đua về Lâu đài Sao Vàng.",
    cta: "Chơi Cờ cá ngựa",
    chips: ["2–4 người · Bot", "Đá ngựa +1 lượt", "Cược hạt dẻ"],
    cover: "/games/covers/co-ca-ngua-cover.jpg",
  },
  {
    game: "blackjack",
    eyebrow: "Bàn bài xì dách · Trả 3:2",
    title: "Xì dách Sóc Nâu",
    description: "Ngồi cùng bàn tối đa 6 ghế để Sóc Nâu chia bài, thả chip kẹo ngọt trực tiếp trên mặt bàn và chạm mốc 21 điểm.",
    cta: "Vào bàn Xì dách",
    chips: ["Trả lãi 3:2", "1–6 ghế cược", "Tách & gấp đôi"],
    cover: "/games/covers/blackjack.jpg",
  },
  {
    game: "mystery-box",
    eyebrow: "Tiệc thú cưng",
    title: "Hộp bí ẩn 3D",
    description: "Mở những chiếc hộp bất ngờ. Hộp an toàn giúp bạn tiếp tục, còn ô nghỉ kết thúc lượt chơi trong ván.",
    cta: "Vào phòng Hộp bí ẩn",
    chips: ["2–6 người", "12 hộp", "Gom trọn quỹ"],
  },
];

const creditsLinks = [
  { id: "exchange", label: "Đổi điểm chuyên cần", detail: "Quy đổi điểm chuyên cần ↔ hạt dẻ", icon: ArrowRightLeft, tone: "sky" },
  { id: "creditLoans", label: "Vay hạt dẻ", detail: "Hạn mức 1.000.000 · Lãi 20%", icon: Landmark, tone: "honey" },
  { id: "creditItems", label: "Vật phẩm xinh", detail: "Khiên bảo vệ & Búa vui nhộn", icon: Shield, tone: "mint" },
  { id: "creditsRank", label: "Bảng vàng thú cưng", detail: "Top thành viên tích nhiều hạt dẻ", icon: Trophy, tone: "berry" },
] as const;

const roomGames: GameLobbyRoom["game"][] = [
  "tien-len",
  "baccarat",
  "blackjack",
  "nhip-pho",
  "co-ca-ngua",
  "mystery-box",
  "xo",
  ...partyGameIds,
];

const roomShortLabels: Partial<Record<Game, string>> = {
  "tien-len": "Tiến lên",
  blackjack: "Xì dách",
  baccarat: "Baccarat",
  "nhip-pho": "Phố Mèo",
  "co-ca-ngua": "Cá ngựa",
  "mystery-box": "Hộp bí ẩn 3D",
  xo: "Cờ XO",
};

const roomGameLabel = (game: Game) => isPartyGame(game) ? partyGameInfo[game].title : (roomShortLabels[game] ?? titles[game]);

const numberFormat = new Intl.NumberFormat("vi-VN");

function friendlyRoomTitle(room: GameLobbyRoom) {
  if (room.game === "baccarat") {
    return "Bàn Baccarat Cánh Cụt & Sóc Nâu";
  }
  return `Bàn của ${room.name || "Thành viên Nhịp Đội"}`;
}

export default function GameLobby({ isAdmin, onOpen }: {
  isAdmin: boolean;
  onOpen: (destination: GameLobbyDestination, roomId?: string) => void;
}) {
  const { enabled: soundEnabled, toggle: toggleSound } = useGameSound();
  const { isDark, toggle: toggleTheme } = useGameTheme();
  const [view, setView] = useState<GameLobbyView>();
  const [spotlightIndex, setSpotlightIndex] = useState(0);
  const [roomStatus, setRoomStatus] = useState<GameLobbyRoom["status"]>("waiting");
  const [gameFilter, setGameFilter] = useState<GameLobbyRoom["game"] | "all">("all");
  const [catalogFilter, setCatalogFilter] = useState<"all" | "multi" | "solo">("all");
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

  const allRooms = view?.rooms ?? [];
  const myActiveRooms = allRooms.filter(room => room.member);
  const waitingCount = allRooms.filter(room => room.status === "waiting").length;
  const playingCount = allRooms.filter(room => room.status === "playing").length;
  const rooms = allRooms.filter(room =>
    room.status === roomStatus && (gameFilter === "all" || gameFilter === room.game));
  const visibleCatalog = catalog.filter(entry => catalogFilter === "all" || entry.mode === catalogFilter);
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
              {item.game === "plinko" ? "Plinko" : roomGameLabel(item.game)}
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
      onOpenGame={game => onOpen(game)}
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
                <strong>{friendlyRoomTitle(room)}</strong>
                <small>
                  {[
                    room.game === "baccarat" ? "Phòng chung · Trực tiếp" : room.status === "playing" ? "Đang diễn ra" : "Đang chờ",
                    room.stake ? `Cược ${numberFormat.format(room.stake)} hạt dẻ` : undefined,
                    room.meta,
                  ].filter(Boolean).join(" · ")}
                </small>
              </div>
              <span className="game-room-seats">
                <Users size={14} aria-hidden="true" />{" "}
                {room.game === "baccarat"
                  ? `${room.count} đang cược`
                  : room.game === "blackjack"
                    ? `${room.count} người`
                    : `${room.count}/${room.capacity}`}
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
        {roomGames.map(game => {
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
            {room.game === "baccarat" ? "Bàn chung Cánh Cụt & Sóc Nâu" : (room.name || "Thành viên Nhịp Đội")}
          </strong>
          {room.meta && <small className="game-room-detail">{room.meta}</small>}
        </div>
        <div className="game-room-right">
          <span
            className="game-room-seats"
            title={
              room.game === "baccarat"
                ? "Phòng chung không giới hạn chỗ"
                : room.game === "blackjack"
                  ? `${room.capacity} chỗ cược`
                  : undefined
            }
          >
            <Users size={14} aria-hidden="true" />{" "}
            {room.game === "baccarat"
              ? `${room.count} đang cược`
              : room.game === "blackjack"
                ? `${room.count} người`
                : `${room.count}/${room.capacity}`}
          </span>
          <Button variant={room.member ? "primary" : "secondary"} onClick={() => onOpen(room.game, room.id)}>
            {room.game === "baccarat"
              ? (room.member ? "Đang cược" : "Vào bàn")
              : room.member
                ? "Mở phòng"
                : room.status === "playing"
                  ? "Xem"
                  : "Vào"}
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
        <div className="game-catalog-filters" role="group" aria-label="Lọc danh mục trò chơi">
          <button type="button" aria-pressed={catalogFilter === "all"} onClick={() => setCatalogFilter("all")}>
            Tất cả <small>{catalog.length}</small>
          </button>
          <button type="button" aria-pressed={catalogFilter === "multi"} onClick={() => setCatalogFilter("multi")}>
            Nhiều người <small>{catalog.filter(item => item.mode === "multi").length}</small>
          </button>
          <button type="button" aria-pressed={catalogFilter === "solo"} onClick={() => setCatalogFilter("solo")}>
            Chơi nhanh <small>{catalog.filter(item => item.mode === "solo").length}</small>
          </button>
        </div>
      </div>

      <div className="game-tile-grid">
        {visibleCatalog.map(item => {
          const openCount = allRooms.filter(room => room.game === item.id && room.status === "waiting").length;
          const liveBaccarat = item.id === "baccarat" ? allRooms.find(room => room.game === "baccarat") : undefined;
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
                ) : isPartyGame(item.id) ? (
                  <div className="party-cover" aria-hidden="true" style={{ backgroundPosition: partyGameInfo[item.id].cover }} />
                ) : (
                  <div className="mystery-tile-cover" aria-hidden="true"><i /><i /><i /></div>
                )}
                <div className="game-tile-badges">
                  <span className="game-tile-tag">{item.tag}</span>
                  {liveBaccarat ? (
                    <span className="game-tile-live">
                      <i aria-hidden="true" /> {liveBaccarat.count > 0 ? `${liveBaccarat.count} đang cược` : "Trực tiếp 20s"}
                    </span>
                  ) : openCount > 0 ? (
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
      </div>
    </section>
  </div>;
}
