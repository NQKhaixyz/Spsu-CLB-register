"use client";

import {
  ArrowLeft,
  ArrowRightLeft,
  Building2,
  Coins,
  Dices,
  Disc3,
  Gem,
  Grid3X3,
  Landmark,
  Layers,
  Link2,
  Moon,
  PawPrint,
  RotateCw,
  Search,
  Shield,
  Spade,
  Sparkles,
  Sun,
  Trophy,
  Volume2,
  VolumeX,
  Fish,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef } from "react";
import { partyGameIds, partyGameInfo, type PartyGame } from "../lib/party-game-info";
import { useGameSound } from "./game-sound";
import { useGameTheme } from "./game-theme";

export type GameNavTab =
  | "games"
  | "nhip-pho"
  | "co-ca-ngua"
  | "tien-len"
  | "blackjack"
  | "baccarat"
  | "mystery-box"
  | "xo"
  | "coinflip"
  | "wheel"
  | "plinko"
  | PartyGame
  | "exchange"
  | "creditLoans"
  | "creditItems"
  | "creditsRank";

type NavItem = { id: Exclude<GameNavTab, "games">; label: string; icon: LucideIcon };

const partyIcons = { "ma-soi": PawPrint, "gian-diep": Search, "noi-tu": Link2, "meo-san-ca": Fish };
const playItems: readonly NavItem[] = [
  ...partyGameIds.map(id => ({ id, label: partyGameInfo[id].title, icon: partyIcons[id] })),
  { id: "nhip-pho", label: "Phố Mèo", icon: Building2 },
  { id: "co-ca-ngua", label: "Cá ngựa", icon: Dices },
  { id: "tien-len", label: "Tiến lên", icon: Layers },
  { id: "baccarat", label: "Baccarat", icon: Gem },
  { id: "blackjack", label: "Blackjack", icon: Spade },
  { id: "mystery-box", label: "Roulette", icon: Disc3 },
  { id: "xo", label: "Cờ XO", icon: Grid3X3 },
  { id: "coinflip", label: "Tung xu", icon: Coins },
  { id: "wheel", label: "Vòng quay", icon: RotateCw },
  { id: "plinko", label: "Plinko", icon: Sparkles },
];

const economyItems: readonly NavItem[] = [
  { id: "exchange", label: "Đổi điểm", icon: ArrowRightLeft },
  { id: "creditLoans", label: "Vay hạt dẻ", icon: Landmark },
  { id: "creditItems", label: "Vật phẩm", icon: Shield },
  { id: "creditsRank", label: "Bảng vàng", icon: Trophy },
];

export default function GameTopBar({
  activeTab,
  isAdmin,
  onSelect,
}: {
  activeTab: GameNavTab;
  isAdmin: boolean;
  onSelect: (tab: GameNavTab) => void;
}) {
  const { enabled: soundEnabled, toggle: toggleSound } = useGameSound();
  const { isDark, toggle: toggleTheme } = useGameTheme();
  const railRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const active = railRef.current?.querySelector<HTMLButtonElement>('[aria-current="page"]');
    active?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
  }, [activeTab]);

  const visibleEconomy = economyItems.filter((item) => !isAdmin || item.id !== "exchange");
  const SoundIcon = soundEnabled ? Volume2 : VolumeX;
  const ThemeIcon = isDark ? Sun : Moon;

  return (
    <nav className="game-topbar" aria-label="Điều hướng Thế giới trò chơi">
      <button type="button" className="game-topbar-back" onClick={() => onSelect("games")}>
        <ArrowLeft size={16} aria-hidden="true" />
        <span>Thế giới</span>
      </button>

      <div className="game-topbar-rail" ref={railRef}>
        <div className="game-topbar-group" role="group" aria-label="Các trò chơi muôn màu">
          {playItems.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className="game-topbar-pill"
              aria-current={activeTab === id ? "page" : undefined}
              onClick={() => onSelect(id)}
            >
              <Icon size={15} aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </div>
        <span className="game-topbar-divider" aria-hidden="true" />
        <div className="game-topbar-group" role="group" aria-label="Kho hạt dẻ">
          {visibleEconomy.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className="game-topbar-pill"
              data-economy="true"
              aria-current={activeTab === id ? "page" : undefined}
              onClick={() => onSelect(id)}
            >
              <Icon size={15} aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="game-topbar-controls">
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
          title={soundEnabled ? "Âm thanh đang bật" : "Âm thanh đang tắt"}
          onClick={toggleSound}
        >
          <SoundIcon size={16} aria-hidden="true" />
          <span>{soundEnabled ? "Âm thanh" : "Đã tắt"}</span>
        </button>
      </div>
    </nav>
  );
}
