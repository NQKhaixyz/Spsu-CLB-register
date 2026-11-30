"use client";

import {
  ArrowRight,
  ArrowRightLeft,
  Coins,
  Crown,
  Landmark,
  Shield,
  Sparkles,
  Trophy,
  Users,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { GameLobbyRoom, GameLobbyView } from "../lib/game-lobby";
import { formatCredits } from "../lib/games";
import { useGameSound } from "./game-sound";
import { Button } from "./ui";

const titles = {
  "nhip-pho": "Phố Mèo Tỷ Phú",
  "co-ca-ngua": "Cờ Cá Ngựa",
  "mystery-box": "Russian Roulette 3D",
  blackjack: "Blackjack",
  baccarat: "Baccarat VIP",
  xo: "XO",
  coinflip: "Coinflip",
  wheel: "Vòng quay may mắn",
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
  cover: string;
};

const catalog: readonly GameCatalogEntry[] = [
  {
    id: "blackjack",
    title: "Blackjack",
    subtitle: "Đấu điểm 21 trên bàn nỉ xanh với chip cược và chia bài 3:2",
    tag: "Game bài VIP",
    players: "1–6 người",
    payout: "Thắng 3:2",
    mode: "multi",
    cover: "/games/covers/blackjack.jpg",
  },
  {
    id: "baccarat",
    title: "Baccarat VIP",
    subtitle: "Bàn chung 24/7 xoay tua 20s/ván, công khai tổng cược 5 cửa, nặn bài & soi cầu Đường Lớn Macau",
    tag: "LIVE 20s · VIP",
    players: "Phòng chung · Xoay tua 20s",
    payout: "Thưởng tới 11:1",
    mode: "multi",
    cover: "/games/covers/baccarat.jpg",
  },
  {
    id: "nhip-pho",
    title: "Phố Mèo Tỷ Phú",
    subtitle: "Tung xúc xắc 3D, mua phố mèo đèn lồng, xây nhà và đấu giá kín ăn trọn pot",
    tag: "Cờ tỷ phú",
    players: "2–4 người · Có máy",
    payout: "24 ô · Cược Credits",
    mode: "multi",
    cover: "/games/covers/pho-meo-cover.jpg",
  },
  {
    id: "co-ca-ngua",
    title: "Cờ Cá Ngựa",
    subtitle: "4 chú ngựa cute tung xúc xắc 3D, đá ngựa giành lượt và đua về Lâu đài Sao Vàng",
    tag: "Dân gian cute",
    players: "2–4 người · Có máy",
    payout: "Đá ngựa · Cược Credits",
    mode: "multi",
    cover: "/games/covers/co-ca-ngua-cover.jpg",
  },
  {
    id: "mystery-box",
    title: "Russian Roulette 3D",
    subtitle: "Ổ đạn 12 ngăn 3D — bóp cò từng lượt, người trụ lại cuối cùng gom trọn quỹ cược",
    tag: "Sinh tồn 3D",
    players: "2–6 người",
    payout: "Ăn trọn pot",
    mode: "multi",
    cover: "/games/covers/russian-roulette-revolver.jpg",
  },
  {
    id: "xo",
    title: "XO · Caro 20×20",
    subtitle: "Đấu trí 5 quân liên tiếp trên bàn gỗ 20 × 20 sắc nét",
    tag: "Chiến thuật",
    players: "2 người",
    payout: "Thưởng ×1,95",
    mode: "multi",
    cover: "/games/covers/xo.jpg",
  },
  {
    id: "coinflip",
    title: "Coinflip",
    subtitle: "Tung đồng xu 3D phân định 50/50 nhanh gọn trong tích tắc",
    tag: "Chơi nhanh",
    players: "1 người",
    payout: "Thưởng ×1,9",
    mode: "solo",
    cover: "/games/covers/coinflip.jpg",
  },
  {
    id: "wheel",
    title: "Vòng quay may mắn",
    subtitle: "11 ô đồng xác suất từ ×−4 đến ×6, hoàn 19% mỗi chu kỳ 10 lượt",
    tag: "Hoàn cược 19%",
    players: "1 người",
    payout: "Lên tới ×6",
    mode: "solo",
    cover: "/games/covers/wheel.jpg",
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
    game: "blackjack",
    eyebrow: "BÀN BÀI CHỦ LỰC",
    title: "Blackjack VIP",
    description: "Ngồi cùng bàn tối đa 6 ghế, thả chip cược trực tiếp trên nỉ xanh và rút bài chạm mốc 21.",
    cta: "Vào bàn Blackjack",
    chips: ["Trả lãi 3:2", "1–6 ghế cược", "Tách & Gấp đôi"],
    cover: "/games/covers/blackjack.jpg",
  },
  {
    game: "baccarat",
    eyebrow: "LIVE 24/7 · PHÒNG CHUNG 20s",
    title: "Baccarat VIP",
    description: "Phòng chung Salon Privé tự xoay tua 20 giây mỗi ván — công khai tổng cược cả bàn trên 5 cửa, nặn bài 3D đồng bộ và soi cầu Đường Lớn Macau.",
    cta: "Vào bàn Baccarat LIVE",
    chips: ["Xoay tua 20s/ván", "Công khai tổng cược", "Đôi 11:1 · Hòa 8:1"],
    cover: "/games/covers/baccarat.jpg",
  },
  {
    game: "nhip-pho",
    eyebrow: "PHỐ MÈO · CỜ TỶ PHÚ 3D",
    title: "Phố Mèo Tỷ Phú",
    description: "Tung xúc xắc 3D, dắt linh vật dạo phố đèn lồng, dựng tầng, đấu giá kín và tranh quỹ thưởng Credits.",
    cta: "Mở Phố Mèo Tỷ Phú",
    chips: ["2–4 người", "Cược Credits", "Xúc xắc 3D"],
    cover: "/games/covers/pho-meo-cover.jpg",
  },
  {
    game: "co-ca-ngua",
    eyebrow: "MỚI · DÂN GIAN CUTE 3D",
    title: "Cờ Cá Ngựa",
    description: "Tung xúc xắc 3D xuất chuồng 4 chú ngựa chibi, đá ngựa đối thủ ăn thêm lượt và đua về thềm sao vàng.",
    cta: "Chơi Cờ Cá Ngựa",
    chips: ["2–4 người · Bot", "Đá ngựa +1 lượt", "Cược Credits"],
    cover: "/games/covers/co-ca-ngua-cover.jpg",
  },
  {
    game: "mystery-box",
    eyebrow: "Ổ ĐẠN 12 NGĂN · SINH TỒN",
    title: "Russian Roulette 3D",
    description: "Ổ đạn revolver 12 ngăn 3D với đạn ảo kịch tính — xoay ổ, bóp cò từng lượt, người trụ lại cuối cùng ôm trọn quỹ.",
    cta: "Vào phòng Roulette 3D",
    chips: ["2–6 người", "Ổ đạn 12 ngăn", "Winner takes all"],
    cover: "/games/covers/russian-roulette-revolver.jpg",
  },
];

const creditsLinks = [
  { id: "exchange", label: "Đổi điểm tháng", detail: "Quy đổi điểm Đội ↔ Credits", icon: ArrowRightLeft },
  { id: "creditLoans", label: "Vay credits", detail: "Hạn mức 1.000.000 · Lãi 20%", icon: Landmark },
  { id: "creditItems", label: "Vật phẩm", detail: "Khiên bảo vệ & Búa cướp", icon: Shield },
  { id: "creditsRank", label: "Hạng credits", detail: "Bảng vinh danh đại gia Đội", icon: Trophy },
] as const;

const roomGames: GameLobbyRoom["game"][] = ["blackjack", "baccarat", "nhip-pho", "co-ca-ngua", "mystery-box", "xo"];
const roomShortLabels: Record<GameLobbyRoom["game"], string> = {
  blackjack: "Blackjack",
  baccarat: "Baccarat",
  "nhip-pho": "Phố Mèo",
  "co-ca-ngua": "Cá Ngựa",
  "mystery-box": "Roulette 3D",
  xo: "XO",
};
const numberFormat = new Intl.NumberFormat("vi-VN");

export default function GameLobby({ isAdmin, onOpen }: {
  isAdmin: boolean;
  onOpen: (destination: GameLobbyDestination, roomId?: string) => void;
}) {
  const { enabled: soundEnabled, toggle: toggleSound } = useGameSound();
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

  return <div className="game-hub">
    <header className="game-hub-heading">
      <div className="game-hub-title">
        <span className="game-hub-eyebrow"><Crown size={13} aria-hidden="true" /> VIP CLUB LOUNGE</span>
        <h1>Sòng chơi Nhịp Đội</h1>
      </div>
      <div className="game-hub-heading-right">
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
            <span>Số dư credits</span>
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
        <div className="game-hub-hero-switcher" role="tablist" aria-label="Bàn nổi bật">
          {spotlights.map((item, index) => (
            <button
              key={item.game}
              type="button"
              role="tab"
              aria-selected={index === spotlightIndex}
              onClick={() => setSpotlightIndex(index)}
            >
              {roomShortLabels[item.game as GameLobbyRoom["game"]] ?? item.title}
            </button>
          ))}
        </div>
      </section>

      <nav className="game-hub-credits" aria-label="Quầy Credits">
        <div className="game-hub-credits-head">
          <span>QUẦY GIAO DỊCH</span>
          <h2>Credits VIP</h2>
        </div>
        <div className="game-hub-credits-list">
          {creditsLinks.filter(link => !isAdmin || link.id !== "exchange").map(({ id, label, detail, icon: Icon }) =>
            <button key={id} type="button" onClick={() => onOpen(id)}>
              <span className="game-hub-credit-icon"><Icon size={17} aria-hidden="true" /></span>
              <span className="game-hub-credit-copy">
                <strong>{label}</strong>
                <small>{detail}</small>
              </span>
              <ArrowRight size={15} className="game-hub-credit-arrow" aria-hidden="true" />
            </button>)}
        </div>
      </nav>
    </div>

    {myActiveRooms.length > 0 && (
      <section className="game-hub-resume" aria-label="Bàn bạn đang tham gia">
        <div className="game-hub-resume-head">
          <span className="game-live-dot" aria-hidden="true" />
          <strong>Bạn đang ở trong bàn chơi</strong>
        </div>
        <ul>
          {myActiveRooms.map(room => (
            <li key={`own-${room.game}-${room.id}`}>
              <span className="game-room-badge" data-game={room.game}>{roomShortLabels[room.game]}</span>
              <div className="game-room-info">
                <strong>{room.game === "baccarat" ? (room.name || "Salon Privé 24/7") : `Bàn của ${room.name || "Thành viên Nhịp Đội"}`}</strong>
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
          <span className="game-live-dot" aria-hidden="true" />
          <h2 id="game-hub-rooms-heading">Bàn đang mở</h2>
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
      {!view && !error && <p className="game-room-empty" role="status">Đang tải danh sách bàn chơi…</p>}
      {view && rooms.length === 0 && !error && <p className="game-room-empty">
        {roomStatus === "waiting"
          ? "Chưa có bàn chờ nào phù hợp. Chọn một trò bên dưới để mở bàn mới."
          : "Hiện chưa có bàn nào đang đấu mà bạn có thể vào xem hoặc chơi tiếp."}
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
          <strong className="game-room-host">{room.name || "Thành viên Nhịp Đội"}</strong>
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
        <h2 id="game-catalog-heading">Sảnh trò chơi</h2>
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
            <button className={`game-tile game-tile-${item.id}`} type="button" key={item.id} onClick={() => onOpen(item.id)}>
              <div className="game-tile-media">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={item.cover} alt="" loading="lazy" />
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
                  <ArrowRight size={16} className="game-tile-go" aria-hidden="true" />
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
