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
import { PenguinAndSquirrelDuo, PenguinMascot, SquirrelMascot } from "./animal-hosts";
import DailyQuestsPanel from "./daily-quests";
import { useGameSound } from "./game-sound";
import { useGameTheme } from "./game-theme";
import { Button } from "./ui";

const titles = {
  "nhip-pho": "Phố Mèo Tỷ Phú",
  "co-ca-ngua": "Cờ Cá Ngựa Cute",
  "tien-len": "Tiến Lên Miền Nam",
  baccarat: "Baccarat Cánh Cụt & Sóc Nâu",
  blackjack: "Xì Dách Chị Sóc Nâu",
  "mystery-box": "Roulette 3D Thú Cưng",
  xo: "Cờ XO Gỗ Xinh",
  coinflip: "Tung Xu Cầu Vồng",
  wheel: "Vòng Quay Muôn Màu",
  plinko: "Plinko Hạt Dẻ 3D",
  off: "Trò chơi off",
} as const;

type Game = keyof typeof titles;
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
  {
    id: "off",
    title: "Trò chơi off",
    subtitle: "Mở phòng cược credits để chơi cùng nhau. Chủ phòng chọn người nhận phần quỹ.",
    tag: "Phòng của thành viên",
    players: "Chơi theo nhóm",
    payout: "Chia đều quỹ",
    mode: "multi",
    accent: "mint",
  },
  {
    id: "nhip-pho",
    title: "Phố Mèo Tỷ Phú",
    subtitle: "Tung xúc xắc 3D, dắt linh vật dạo phố đèn lồng, xây nhà xinh và tranh quỹ Hạt Dẻ Credits",
    tag: "Cờ tỷ phú",
    players: "2–4 người · Có máy",
    payout: "24 ô · Cược Credits",
    mode: "multi",
    cover: "/games/covers/pho-meo-cover.jpg",
    accent: "mint",
  },
  {
    id: "co-ca-ngua",
    title: "Cờ Cá Ngựa Cute",
    subtitle: "4 chú ngựa chibi tung xúc xắc 3D, đá ngựa vui nhộn và đua về Lâu đài Sao Vàng",
    tag: "Dân gian cute",
    players: "2–4 người · Có máy",
    payout: "Đá ngựa · Cược Credits",
    mode: "multi",
    cover: "/games/covers/co-ca-ngua-cover.jpg",
    accent: "peach",
  },
  {
    id: "tien-len",
    title: "Tiến Lên Miền Nam",
    subtitle: "Bé Cánh Cụt, Chị Sóc Nâu, Mèo Trắng & Cáo Nhỏ tranh tài 13 lá, chặt Heo gom Hạt Dẻ Credits",
    tag: "MỚI · 13 lá",
    players: "2–4 người · Có Bot",
    payout: "Chặt Heo · Tới trắng",
    mode: "multi",
    cover: "/games/covers/tien-len-cover.jpg",
    accent: "sky",
  },
  {
    id: "baccarat",
    title: "Baccarat Cánh Cụt & Sóc Nâu",
    subtitle: "Bàn chung 24/7 xoay tua 20s/ván cùng Bé Cánh Cụt và Chị Sóc Nâu, nặn bài 3D & soi cầu sáng rõ",
    tag: "LIVE 20s",
    players: "Phòng chung · Xoay tua 20s",
    payout: "Thưởng tới 11:1",
    mode: "multi",
    cover: "/games/covers/baccarat.jpg",
    accent: "berry",
  },
  {
    id: "blackjack",
    title: "Xì Dách Chị Sóc Nâu",
    subtitle: "Ngồi cùng bàn tối đa 6 ghế để Chị Sóc Nâu chia bài 21 điểm, thả chip kẹo ngọt thắng 3:2",
    tag: "Game bài vui",
    players: "1–6 người",
    payout: "Thắng 3:2",
    mode: "multi",
    cover: "/games/covers/blackjack.jpg",
    accent: "honey",
  },
  {
    id: "mystery-box",
    title: "Roulette 3D Thú Cưng",
    subtitle: "Vòng quay hộp quà 12 ngăn 3D hồi hộp cực vui — bạn thú trụ lại cuối cùng gom trọn quỹ Hạt Dẻ",
    tag: "Tiệc 3D",
    players: "2–6 người",
    payout: "Gom trọn quỹ",
    mode: "multi",
    cover: "/games/covers/russian-roulette-revolver.jpg",
    accent: "lavender",
  },
  {
    id: "xo",
    title: "Cờ XO Gỗ Xinh",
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
    title: "Tung Xu Cầu Vồng",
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
    title: "Vòng Quay Muôn Màu",
    subtitle: "11 ô cầu vồng đồng xác suất từ ×−4 đến ×6, hoàn 19% Hạt Dẻ mỗi chu kỳ 10 lượt quay",
    tag: "Hoàn cược 19%",
    players: "1 người",
    payout: "Lên tới ×6",
    mode: "solo",
    cover: "/games/covers/wheel.jpg",
    accent: "mint",
  },
  {
    id: "plinko",
    title: "Plinko Hạt Dẻ 3D",
    subtitle: "Thả cùng lúc tới 20 xu vàng nảy qua 8–16 tầng chốt lung linh và săn ô góc ×1.000",
    tag: "MỚI · THẢ NHIỀU XU",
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
  cover: string;
}[] = [
  {
    game: "plinko",
    eyebrow: "MỚI RA MẮT · THẢ NHIỀU XU CÙNG LÚC",
    title: "Plinko Hạt Dẻ 3D",
    description: "Chị Sóc Nâu và Bé Cánh Cụt mời bạn thả mưa xu vàng tới 20 xu mỗi lượt — tự chọn 8–16 tầng chốt, Turbo 2× và săn ô góc ×1.000!",
    cta: "Chơi Plinko ngay",
    chips: ["Thả 1–20 xu/lần", "Tới ×1.000", "Chế độ Tự thả & Turbo"],
    cover: "/games/covers/plinko-cover.jpg",
  },
  {
    game: "tien-len",
    eyebrow: "MỚI RA MẮT · ĐẤU BÀI 13 LÁ",
    title: "Tiến Lên Miền Nam",
    description: "Bé Cánh Cụt, Chị Sóc Nâu, Mèo Trắng và Cáo Nhỏ cùng mở hội đánh bài 13 lá — chặt Heo, tứ quý, ba đôi thông và gom trọn Hạt Dẻ Credits!",
    cta: "Chơi Tiến Lên ngay",
    chips: ["2–4 người · Có Bot", "Chặt Heo ×2", "Tới trắng ăn lớn"],
    cover: "/games/covers/tien-len-cover.jpg",
  },
  {
    game: "baccarat",
    eyebrow: "LIVE 24/7 · BÀN CHUNG 20 GIÂY",
    title: "Baccarat Cánh Cụt & Sóc Nâu",
    description: "Cổ vũ Bé Cánh Cụt hay Chị Sóc Nâu trong bàn chung xoay tua 20 giây mỗi ván — công khai tổng cược 5 cửa, nặn bài 3D và soi cầu Đường Lớn.",
    cta: "Vào bàn Baccarat LIVE",
    chips: ["Xoay tua 20s/ván", "Nặn bài 3D", "Đôi 11:1 · Hòa 8:1"],
    cover: "/games/covers/baccarat.jpg",
  },
  {
    game: "nhip-pho",
    eyebrow: "PHỐ MÈO · CỜ TỶ PHÚ 3D",
    title: "Phố Mèo Tỷ Phú",
    description: "Tung xúc xắc 3D, dắt linh vật dạo phố đèn lồng, xây nhà xinh, đấu giá kín và tranh quỹ thưởng Hạt Dẻ Credits.",
    cta: "Mở Phố Mèo Tỷ Phú",
    chips: ["2–4 người", "Cược Credits", "Xúc xắc 3D"],
    cover: "/games/covers/pho-meo-cover.jpg",
  },
  {
    game: "co-ca-ngua",
    eyebrow: "DÂN GIAN CUTE 3D",
    title: "Cờ Cá Ngựa Cute",
    description: "Tung xúc xắc 3D xuất chuồng 4 chú ngựa chibi, đá ngựa đối thủ ăn thêm lượt và đua về Lâu đài Sao Vàng.",
    cta: "Chơi Cờ Cá Ngựa",
    chips: ["2–4 người · Bot", "Đá ngựa +1 lượt", "Cược Credits"],
    cover: "/games/covers/co-ca-ngua-cover.jpg",
  },
  {
    game: "blackjack",
    eyebrow: "BÀN BÀI XÌ DÁCH · TRẢ 3:2",
    title: "Xì Dách Chị Sóc Nâu",
    description: "Ngồi cùng bàn tối đa 6 ghế để Chị Sóc Nâu chia bài, thả chip kẹo ngọt trực tiếp trên mặt bàn và chạm mốc 21 điểm.",
    cta: "Vào bàn Xì Dách",
    chips: ["Trả lãi 3:2", "1–6 ghế cược", "Tách & Gấp đôi"],
    cover: "/games/covers/blackjack.jpg",
  },
  {
    game: "mystery-box",
    eyebrow: "VÒNG QUAY 12 NGĂN · TIỆC 3D",
    title: "Roulette 3D Thú Cưng",
    description: "Vòng quay tiệc thú cưng 12 ngăn 3D hồi hộp vui nhộn — xoay vòng từng lượt, bạn nào trụ lại cuối cùng ôm trọn quỹ Hạt Dẻ.",
    cta: "Vào phòng Roulette 3D",
    chips: ["2–6 người", "12 ngăn 3D", "Gom trọn quỹ"],
    cover: "/games/covers/russian-roulette-revolver.jpg",
  },
];

const creditsLinks = [
  { id: "exchange", label: "Đổi điểm tháng", detail: "Quy đổi điểm Đội ↔ Hạt Dẻ Credits", icon: ArrowRightLeft, tone: "sky" },
  { id: "creditLoans", label: "Vay Hạt Dẻ", detail: "Hạn mức 1.000.000 · Lãi 20%", icon: Landmark, tone: "honey" },
  { id: "creditItems", label: "Vật phẩm xinh", detail: "Khiên bảo vệ & Búa vui nhộn", icon: Shield, tone: "mint" },
  { id: "creditsRank", label: "Bảng vàng Thú cưng", detail: "Top thành viên tích nhiều Hạt Dẻ", icon: Trophy, tone: "berry" },
] as const;

const roomGames: GameLobbyRoom["game"][] = [
  "tien-len",
  "baccarat",
  "blackjack",
  "nhip-pho",
  "co-ca-ngua",
  "mystery-box",
  "xo",
  "off",
];

const roomShortLabels: Record<GameLobbyRoom["game"], string> = {
  "tien-len": "Tiến Lên",
  blackjack: "Xì Dách",
  baccarat: "Baccarat",
  "nhip-pho": "Phố Mèo",
  "co-ca-ngua": "Cá Ngựa",
  "mystery-box": "Roulette 3D",
  xo: "Cờ XO",
  off: "Trò chơi off",
};

const numberFormat = new Intl.NumberFormat("vi-VN");

function friendlyRoomTitle(room: GameLobbyRoom) {
  if (room.game === "off") return room.name;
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
            <Sparkles size={13} aria-hidden="true" /> KHU VUI CHƠI THÚ CƯNG 3D
          </span>
          <h1>Thế Giới Muôn Màu của Cánh Cụt và Chị Sóc Nâu</h1>
          <p className="game-hub-subtitle">
            Cùng Bé Cánh Cụt và Chị Sóc Nâu vui hết mình với 10 trò chơi thú cưng 3D đáng yêu và thu thập thật nhiều Hạt Dẻ Credits!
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
            <span>Hạt Dẻ Credits</span>
            <strong>{formatCredits(view.balanceCents)}</strong>
          </div>
        </div>}
      </div>
    </header>

    <div className="game-hub-lead">
      <section
        className="game-hub-hero"
        aria-labelledby="game-hub-feature"
        style={{ backgroundImage: `url("${spotlight.cover}")` }}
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
              {item.game === "plinko" ? "Plinko" : (roomShortLabels[item.game as GameLobbyRoom["game"]] ?? item.title)}
            </button>
          ))}
        </div>
      </section>

      <nav className="game-hub-credits" aria-label="Kho Hạt Dẻ · Quà và Credits">
        <div className="game-hub-credits-head">
          <div>
            <span>TIỆN ÍCH CHỊ SÓC NÂU</span>
            <h2>Kho Hạt Dẻ · Quà &amp; Credits</h2>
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
              <span className="game-room-badge" data-game={room.game}>{roomShortLabels[room.game]}</span>
              <div className="game-room-info">
                <strong>{friendlyRoomTitle(room)}</strong>
                <small>
                  {[
                    room.game === "baccarat" ? "Phòng chung LIVE" : room.status === "playing" ? "Đang diễn ra" : "Đang chờ",
                    room.stake ? `Cược ${numberFormat.format(room.stake)} credits` : undefined,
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
              {roomShortLabels[game]}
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
            <span className="game-room-badge" data-game={room.game}>{titles[room.game]}</span>
            {room.stake !== undefined && room.stake > 0 && (
              <span className="game-room-stake">
                <Coins size={13} aria-hidden="true" /> {numberFormat.format(room.stake)} credits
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
          <span className="game-hub-section-eyebrow">BỘ SƯU TẬP THÚ CƯNG 3D</span>
          <h2 id="game-catalog-heading">10 Trò Chơi Muôn Màu</h2>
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
                ) : (
                  <div className="off-game-tile-cover"><PenguinAndSquirrelDuo /></div>
                )}
                <span className="game-tile-tag">{item.tag}</span>
                {liveBaccarat ? (
                  <span className="game-tile-live">
                    <i aria-hidden="true" /> {liveBaccarat.count > 0 ? `${liveBaccarat.count} đang cược` : "LIVE 20s"}
                  </span>
                ) : openCount > 0 ? (
                  <span className="game-tile-live"><i aria-hidden="true" /> {openCount} bàn chờ</span>
                ) : null}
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
