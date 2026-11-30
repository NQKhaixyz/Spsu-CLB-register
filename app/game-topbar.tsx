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
  RotateCw,
  Shield,
  Spade,
  Trophy,
  Volume2,
  VolumeX,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef } from "react";
import { useGameSound } from "./game-sound";

export type GameNavTab =
  | "games"
  | "nhip-pho"
  | "co-ca-ngua"
  | "blackjack"
  | "baccarat"
  | "mystery-box"
  | "xo"
  | "coinflip"
  | "wheel"
  | "exchange"
  | "creditLoans"
  | "creditItems"
  | "creditsRank";

type NavItem = { id: Exclude<GameNavTab, "games">; label: string; icon: LucideIcon };

const playItems: readonly NavItem[] = [
  { id: "nhip-pho", label: "Phố Mèo", icon: Building2 },
  { id: "co-ca-ngua", label: "Cá Ngựa", icon: Dices },
  { id: "blackjack", label: "Blackjack", icon: Spade },
  { id: "baccarat", label: "Baccarat", icon: Gem },
  { id: "mystery-box", label: "Roulette 3D", icon: Disc3 },
  { id: "xo", label: "XO", icon: Grid3X3 },
  { id: "coinflip", label: "Coinflip", icon: Coins },
  { id: "wheel", label: "Vòng quay", icon: RotateCw },
];

const economyItems: readonly NavItem[] = [
  { id: "exchange", label: "Đổi điểm", icon: ArrowRightLeft },
  { id: "creditLoans", label: "Vay credits", icon: Landmark },
  { id: "creditItems", label: "Vật phẩm", icon: Shield },
  { id: "creditsRank", label: "Xếp hạng", icon: Trophy },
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
  const railRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const active = railRef.current?.querySelector<HTMLButtonElement>('[aria-current="page"]');
    active?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
  }, [activeTab]);

  const visibleEconomy = economyItems.filter((item) => !isAdmin || item.id !== "exchange");
  const SoundIcon = soundEnabled ? Volume2 : VolumeX;

  return (
    <nav className="game-topbar" aria-label="Điều hướng Trò chơi" data-theme={activeTab === "mystery-box" ? "obsidian" : undefined}>
      <button type="button" className="game-topbar-back" onClick={() => onSelect("games")}>
        <ArrowLeft size={16} aria-hidden="true" />
        <span>Sảnh</span>
      </button>

      <div className="game-topbar-rail" ref={railRef}>
        <div className="game-topbar-group" role="group" aria-label="Các trò chơi">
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
        <div className="game-topbar-group" role="group" aria-label="Tiện ích Credits">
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
    </nav>
  );
}
