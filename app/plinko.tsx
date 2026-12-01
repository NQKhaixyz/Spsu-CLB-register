"use client";

import {
  BookOpen,
  Coins,
  Flame,
  Heart,
  Pause,
  Play,
  Sparkles,
  Trophy,
  Zap,
} from "lucide-react";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { formatCredits, type PlinkoView } from "../lib/games";
import {
  PLINKO_BALL_PRESETS,
  PLINKO_MAX_BALLS,
  PLINKO_REFUND_EVERY,
  PLINKO_REFUND_PERCENT,
  PLINKO_RISKS,
  PLINKO_ROWS,
  plinkoBallPayoutCents,
  plinkoMaxMultiplier,
  plinkoMultipliers,
  type PlinkoDropBatch,
  type PlinkoDropMode,
  type PlinkoRecentItem,
  type PlinkoRisk,
  type PlinkoRows,
} from "../lib/plinko";
import { PenguinMascot, SquirrelMascot } from "./animal-hosts";
import { useGameSound } from "./game-sound";
import { useGameTheme } from "./game-theme";
import { Button, Dialog } from "./ui";

const endpoint = "/api/games/plinko";
const stakePresets = [1, 5, 10, 50, 100, 500] as const;
const numberFmt = new Intl.NumberFormat("vi-VN");
const maxMultFmt = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });

type PlinkoApiResponse = PlinkoView & {
  drop?: PlinkoDropBatch;
  error?: string;
};

type QueuedDropJob = {
  id: string;
  stake: number;
  count: number;
  rows: PlinkoRows;
  risk: PlinkoRisk;
  mode: PlinkoDropMode;
};

type FlyingBall = {
  id: string;
  rows: PlinkoRows;
  risk: PlinkoRisk;
  path: (0 | 1)[];
  bucket: number;
  multiplier: number;
  payoutCents: number;
  refundCents?: number;
  stakeCents: number;
  startTime: number;
  stepMs: number;
  lastTriggeredRow: number;
  jitterSeed: number;
  trail: { x: number; y: number }[];
};

type SparkParticle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
};

type FloatingPopup = {
  x: number;
  y: number;
  text: string;
  sub?: string;
  color: string;
  life: number;
  maxLife: number;
  big: boolean;
};

const riskLabels: Record<PlinkoRisk, { label: string; hint: string }> = {
  low: { label: "Êm ái", hint: "Ổn định" },
  medium: { label: "Hồi hộp", hint: "Cân bằng" },
  high: { label: "Cháy máy 🔥", hint: "Săn ×1.000" },
};

function pocketStyle(multiplier: number, index: number, total: number, isDark: boolean) {
  const center = (total - 1) / 2;
  const edgeRatio = center > 0 ? Math.abs(index - center) / center : 0;

  if (multiplier >= 100) {
    return isDark
      ? { bg1: "#ff4d94", bg2: "#b91c5c", border: "#ffd464", text: "#ffffff", glow: "rgba(255, 77, 148, 0.72)" }
      : { bg1: "#ff5c93", bg2: "#d82b68", border: "#ffe38f", text: "#ffffff", glow: "rgba(255, 92, 147, 0.52)" };
  }
  if (multiplier >= 10) {
    return isDark
      ? { bg1: "#ff8c42", bg2: "#c2410c", border: "#fed7aa", text: "#ffffff", glow: "rgba(255, 140, 66, 0.62)" }
      : { bg1: "#ff9a3d", bg2: "#e06214", border: "#fff0c2", text: "#ffffff", glow: "rgba(255, 154, 61, 0.45)" };
  }
  if (multiplier >= 2) {
    return isDark
      ? { bg1: "#fbbf24", bg2: "#b45309", border: "#fef08a", text: "#261202", glow: "rgba(251, 191, 36, 0.48)" }
      : { bg1: "#ffd447", bg2: "#e69a12", border: "#fff6cf", text: "#452400", glow: "rgba(245, 179, 42, 0.4)" };
  }
  if (edgeRatio > 0.35 || multiplier >= 1) {
    return isDark
      ? { bg1: "#34d399", bg2: "#047857", border: "#a7f3d0", text: "#04261c", glow: "rgba(52, 211, 153, 0.4)" }
      : { bg1: "#5be0a4", bg2: "#22ad72", border: "#d9ffed", text: "#093c26", glow: "rgba(34, 173, 114, 0.32)" };
  }
  return isDark
    ? { bg1: "#38bdf8", bg2: "#0369a1", border: "#bae6fd", text: "#f8fcff", glow: "rgba(56, 189, 248, 0.35)" }
    : { bg1: "#72ccff", bg2: "#3195eb", border: "#e0f4ff", text: "#ffffff", glow: "rgba(49, 149, 235, 0.28)" };
}

function formatMultiplier(m: number) {
  return `${maxMultFmt.format(m)}×`;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export default function Plinko() {
  const { enabled: soundEnabled, play: playSound, playPlink, unlock: unlockSound } = useGameSound();
  const { isDark } = useGameTheme();

  const [view, setView] = useState<PlinkoView>();
  const [stakeText, setStakeText] = useState("10");
  const [ballCount, setBallCount] = useState<number>(5);
  const [rows, setRows] = useState<PlinkoRows>(12);
  const [risk, setRisk] = useState<PlinkoRisk>("medium");
  const [turbo, setTurbo] = useState(false);
  const [autoDrop, setAutoDrop] = useState(false);
  const [guide, setGuide] = useState(false);
  const [error, setError] = useState("");
  const [activeBallCount, setActiveBallCount] = useState(0);
  const [queuedCount, setQueuedCount] = useState(0);
  const [bigWinBanner, setBigWinBanner] = useState<{ mult: number; payoutCents: number } | null>(null);
  const [ribbon, setRibbon] = useState<{ id: string; mult: number; netPositive: boolean }[]>([]);
  const [sessionStats, setSessionStats] = useState({
    dropped: 0,
    bestMultiplier: 0,
    netCents: 0,
  });
  // Smooth live visual balance offset while coins are mid-air
  const [pendingHoldCents, setPendingHoldCents] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageWrapRef = useRef<HTMLDivElement | null>(null);
  const boardSizeRef = useRef({ width: 640, height: 480 });

  // Live animation & serial drop queue refs (never block user clicks)
  const ballsRef = useRef<FlyingBall[]>([]);
  const sparksRef = useRef<SparkParticle[]>([]);
  const popupsRef = useRef<FloatingPopup[]>([]);
  const pegGlowsRef = useRef<Map<string, number>>(new Map());
  const pocketDipsRef = useRef<Map<number, number>>(new Map());
  const shakeRef = useRef(0);

  const dropQueueRef = useRef<QueuedDropJob[]>([]);
  const workerRunningRef = useRef(false);
  const walletVersionRef = useRef(0);
  const serverBalanceRef = useRef(0);
  const latestRowsRef = useRef<PlinkoRows>(rows);
  const latestRiskRef = useRef<PlinkoRisk>(risk);
  const latestTurboRef = useRef(turbo);
  const isDarkRef = useRef(isDark);
  const soundEnabledRef = useRef(soundEnabled);
  const autoTimerRef = useRef<number | null>(null);
  const unmountedRef = useRef(false);
  const bannerTimerRef = useRef<number | null>(null);
  const recentBatchesRef = useRef<PlinkoRecentItem[]>([]);

  useEffect(() => { latestRowsRef.current = rows; }, [rows]);
  useEffect(() => { latestRiskRef.current = risk; }, [risk]);
  useEffect(() => { latestTurboRef.current = turbo; }, [turbo]);
  useEffect(() => { isDarkRef.current = isDark; }, [isDark]);
  useEffect(() => { soundEnabledRef.current = soundEnabled; }, [soundEnabled]);

  const parsedStake = /^\d+$/.test(stakeText.trim()) ? Number(stakeText.trim()) : 0;
  const maxStakeForSingle = view?.maxStakeByMode[`${rows}:${risk}`] ?? 0;
  const maxStakeForBatch = Math.floor(maxStakeForSingle / Math.max(1, ballCount));
  const totalBatchStake = parsedStake * ballCount;
  const maxPossibleMultiplier = plinkoMaxMultiplier(rows, risk);
  const maxPossibleWinCents = totalBatchStake > 0
    ? plinkoBallPayoutCents(parsedStake, maxPossibleMultiplier) * ballCount
    : 0;
  const stakeValid = parsedStake >= 1 && parsedStake <= maxStakeForBatch;

  const multipliers = useMemo(() => plinkoMultipliers(rows, risk), [rows, risk]);

  const applyServerSnapshot = useCallback((data: PlinkoView) => {
    setView(data);
    walletVersionRef.current = data.walletVersion;
    serverBalanceRef.current = data.balanceCents;
    recentBatchesRef.current = data.recent;
  }, []);

  useEffect(() => {
    unmountedRef.current = false;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(endpoint, { cache: "no-store", signal: controller.signal });
        const data = await res.json() as PlinkoApiResponse;
        if (!res.ok) throw new Error(data.error || "Chưa tải được Plinko Hạt Dẻ");
        if (!controller.signal.aborted && !unmountedRef.current) {
          applyServerSnapshot(data);
          // Seed ribbon from recent batches
          const seeded: { id: string; mult: number; netPositive: boolean }[] = [];
          for (const batch of data.recent.slice(0, 6)) {
            for (const mult of batch.multipliers) {
              seeded.push({ id: `${batch.id}-${seeded.length}`, mult, netPositive: mult >= 1 });
              if (seeded.length >= 14) break;
            }
            if (seeded.length >= 14) break;
          }
          setRibbon(seeded);
          setError("");
        }
      } catch (problem) {
        if (!controller.signal.aborted && !unmountedRef.current) {
          setError(problem instanceof Error ? problem.message : "Chưa tải được Plinko Hạt Dẻ");
        }
      }
    }, 0);
    return () => {
      unmountedRef.current = true;
      window.clearTimeout(timer);
      controller.abort();
      if (autoTimerRef.current) window.clearTimeout(autoTimerRef.current);
      if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
    };
  }, [applyServerSnapshot]);

  const spawnBatchBalls = useCallback((drop: PlinkoDropBatch) => {
    const now = performance.now();
    const reducedMotion = typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const stepMs = reducedMotion ? 16 : (latestTurboRef.current ? 46 : 82);
    const staggerMs = drop.count > 10 ? 48 : drop.count > 4 ? 72 : 95;
    const stakeCents = drop.stake * 100;

    // Reserve visual stake immediately; each landing ball releases its payout back into visual balance
    const netDeltaOfDrop = (drop.walletChangeCents ?? drop.netCents);
    // Shift visual offset by -netDeltaOfDrop first, then subtract stake and add payout as balls land
    setPendingHoldCents(prev => prev - netDeltaOfDrop - drop.totalStakeCents);

    drop.balls.forEach((ball, idx) => {
      const ballId = `${drop.id}-${idx}`;
      const startTime = now + idx * (reducedMotion ? 8 : staggerMs);
      ballsRef.current.push({
        id: ballId,
        rows: drop.rows,
        risk: drop.risk,
        path: ball.path,
        bucket: ball.bucket,
        multiplier: ball.multiplier,
        payoutCents: ball.payoutCents,
        refundCents: idx === drop.balls.length - 1 ? drop.refundCents : undefined,
        stakeCents,
        startTime,
        stepMs,
        lastTriggeredRow: -1,
        jitterSeed: ((idx * 37) % 11) - 5,
        trail: [],
      });
    });

    setActiveBallCount(ballsRef.current.length);
  }, []);

  const drainDropQueue = useCallback(async () => {
    if (workerRunningRef.current) return;
    workerRunningRef.current = true;

    try {
      while (dropQueueRef.current.length > 0 && !unmountedRef.current) {
        const job = dropQueueRef.current.shift()!;
        setQueuedCount(dropQueueRef.current.length);
        try {
          const res = await fetch(endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...job,
              walletVersion: walletVersionRef.current,
            }),
          });
          const data = await res.json() as PlinkoApiResponse;
          if (!res.ok) {
            if (res.status === 409) {
              // Refresh authoritative walletVersion cleanly
              const refresh = await fetch(endpoint, { cache: "no-store" });
              if (refresh.ok) {
                const freshData = await refresh.json() as PlinkoApiResponse;
                if (!unmountedRef.current) applyServerSnapshot(freshData);
              }
            }
            if (!unmountedRef.current) {
              setError(data.error || "Chưa thả được xu Plinko");
              setAutoDrop(false);
            }
            dropQueueRef.current = [];
            setQueuedCount(0);
            break;
          }
          if (!unmountedRef.current) {
            applyServerSnapshot(data);
            setError("");
            if (data.drop && data.drop.balls.length > 0) {
              spawnBatchBalls(data.drop);
            }
          }
        } catch (problem) {
          if (!unmountedRef.current) {
            setError(problem instanceof Error ? problem.message : "Chưa kết nối được máy chủ Plinko");
            setAutoDrop(false);
          }
          dropQueueRef.current = [];
          setQueuedCount(0);
          break;
        }
      }
    } finally {
      workerRunningRef.current = false;
      if (dropQueueRef.current.length > 0 && !unmountedRef.current) {
        void drainDropQueue();
      }
    }
  }, [applyServerSnapshot, spawnBatchBalls]);

  const enqueueDrop = useCallback((mode: PlinkoDropMode) => {
    if (!view) return;
    unlockSound();
    if (!stakeValid) {
      setAutoDrop(false);
      setError(parsedStake < 1 ? "Nhập mức cược từ 1 credit trở lên" : "Không đủ credits cho số xu đang chọn");
      return;
    }
    if (ballsRef.current.length + dropQueueRef.current.length * PLINKO_MAX_BALLS >= 90) {
      return;
    }
    if (soundEnabled) playSound("chip");
    setError("");
    dropQueueRef.current.push({
      id: crypto.randomUUID(),
      stake: parsedStake,
      count: ballCount,
      rows,
      risk,
      mode,
    });
    setQueuedCount(dropQueueRef.current.length);
    void drainDropQueue();
  }, [ballCount, drainDropQueue, parsedStake, playSound, risk, rows, soundEnabled, stakeValid, unlockSound, view]);

  const enqueueAutoDrop = useEffectEvent(() => {
    if (autoDrop && !document.hidden && !workerRunningRef.current &&
        dropQueueRef.current.length === 0 && ballsRef.current.length < 60) enqueueDrop("auto");
  });

  // Auto-Drop loop
  useEffect(() => {
    if (!autoDrop) {
      if (autoTimerRef.current) {
        window.clearTimeout(autoTimerRef.current);
        autoTimerRef.current = null;
      }
      return;
    }
    let cancelled = false;
    const intervalMs = turbo ? 460 : 820;

    const tick = () => {
      if (cancelled || unmountedRef.current) return;
      enqueueAutoDrop();
      autoTimerRef.current = window.setTimeout(tick, intervalMs);
    };
    autoTimerRef.current = window.setTimeout(tick, 120);
    return () => {
      cancelled = true;
      if (autoTimerRef.current) {
        window.clearTimeout(autoTimerRef.current);
        autoTimerRef.current = null;
      }
    };
  }, [autoDrop, turbo]);

  // Responsive HiDPI Canvas Sizing (RAF-debounced to prevent ResizeObserver loop warnings)
  useEffect(() => {
    const container = stageWrapRef.current;
    if (!container) return;

    let rafResize = 0;
    const updateSize = () => {
      rafResize = 0;
      const rect = container.getBoundingClientRect();
      const width = Math.max(280, Math.round(rect.width));
      const height = Math.max(320, Math.min(540, Math.round(width * 0.78)));
      if (boardSizeRef.current.width === width && boardSizeRef.current.height === height) {
        return;
      }
      boardSizeRef.current = { width, height };
      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = Math.min(2.25, window.devicePixelRatio || 1);
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
      }
    };

    updateSize();
    const ro = new ResizeObserver(() => {
      if (rafResize) window.cancelAnimationFrame(rafResize);
      rafResize = window.requestAnimationFrame(updateSize);
    });
    ro.observe(container);
    return () => {
      if (rafResize) window.cancelAnimationFrame(rafResize);
      ro.disconnect();
    };
  }, []);

  // Main 60 FPS Canvas Animation Loop
  useEffect(() => {
    let rafId = 0;
    let lastFrameTime = performance.now();

    const frame = (now: number) => {
      const dt = Math.min(48, Math.max(4, now - lastFrameTime));
      lastFrameTime = now;
      const canvas = canvasRef.current;
      if (!canvas) {
        rafId = window.requestAnimationFrame(frame);
        return;
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        rafId = window.requestAnimationFrame(frame);
        return;
      }

      const dpr = Math.min(2.25, window.devicePixelRatio || 1);
      const { width, height } = boardSizeRef.current;
      if (canvas.width !== Math.round(width * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);

      const dark = isDarkRef.current;
      const activeRows = ballsRef.current[0]?.rows ?? latestRowsRef.current;
      const activeRisk = ballsRef.current[0]?.risk ?? latestRiskRef.current;
      const activeTable = plinkoMultipliers(activeRows, activeRisk);
      const padX = Math.max(14, width * 0.04);
      const topFunnelY = 24;
      const pocketH = Math.max(28, Math.min(38, width * 0.068));
      const bottomPocketY = height - pocketH - 12;
      const firstPegY = 58;
      const lastPegY = bottomPocketY - Math.max(22, height * 0.06);
      const rowStep = activeRows > 1 ? (lastPegY - firstPegY) / (activeRows - 1) : 24;
      const maxSlots = activeRows + 2;
      const colGap = Math.min(44, (width - padX * 2) / maxSlots);
      const centerX = width / 2;

      const pegX = (r: number, c: number) => centerX + (c - (r + 2) / 2) * colGap;
      const pegY = (r: number) => firstPegY + r * rowStep;
      const pocketX = (b: number) => centerX + (b - activeRows / 2) * colGap;

      // Board micro-shake
      let shakeX = 0;
      let shakeY = 0;
      if (shakeRef.current > 0.02) {
        shakeX = (Math.random() - 0.5) * shakeRef.current * 8;
        shakeY = (Math.random() - 0.5) * shakeRef.current * 6;
        shakeRef.current *= Math.pow(0.86, dt / 16);
      } else {
        shakeRef.current = 0;
      }

      ctx.clearRect(0, 0, width, height);
      ctx.translate(shakeX, shakeY);

      // Pyramid backdrop plate
      const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
      if (dark) {
        bgGrad.addColorStop(0, "#121a3b");
        bgGrad.addColorStop(1, "#090e24");
      } else {
        bgGrad.addColorStop(0, "#fff8ee");
        bgGrad.addColorStop(1, "#ffeede");
      }
      ctx.fillStyle = bgGrad;
      roundRectPath(ctx, 4, 4, width - 8, height - 8, 22);
      ctx.fill();

      ctx.lineWidth = 3;
      ctx.strokeStyle = dark ? "rgba(125, 211, 252, 0.28)" : "rgba(242, 198, 134, 0.85)";
      ctx.stroke();

      // Subtle triangle glow behind pegs
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(centerX, 26);
      ctx.lineTo(centerX + (activeRows / 2 + 0.85) * colGap, bottomPocketY - 4);
      ctx.lineTo(centerX - (activeRows / 2 + 0.85) * colGap, bottomPocketY - 4);
      ctx.closePath();
      const triGrad = ctx.createRadialGradient(centerX, height * 0.45, 10, centerX, height * 0.5, width * 0.45);
      if (dark) {
        triGrad.addColorStop(0, "rgba(56, 189, 248, 0.14)");
        triGrad.addColorStop(1, "rgba(139, 92, 246, 0.02)");
      } else {
        triGrad.addColorStop(0, "rgba(255, 216, 138, 0.34)");
        triGrad.addColorStop(1, "rgba(255, 196, 218, 0.08)");
      }
      ctx.fillStyle = triGrad;
      ctx.fill();
      ctx.restore();

      // Top coin dispenser nozzle
      ctx.fillStyle = dark ? "#233060" : "#ffd685";
      ctx.strokeStyle = dark ? "#7dd3fc" : "#e39c34";
      ctx.lineWidth = 2;
      roundRectPath(ctx, centerX - 24, 10, 48, 20, 10);
      ctx.fill();
      ctx.stroke();

      // Decay peg glows & draw pegs
      const pegRadius = Math.max(3.2, Math.min(6.2, colGap * 0.165));
      for (const [k, v] of pegGlowsRef.current.entries()) {
        const next = v - dt / 360;
        if (next <= 0) pegGlowsRef.current.delete(k);
        else pegGlowsRef.current.set(k, next);
      }

      for (let r = 0; r < activeRows; r++) {
        const count = r + 3;
        const y = pegY(r);
        for (let c = 0; c < count; c++) {
          const x = pegX(r, c);
          const glow = pegGlowsRef.current.get(`${r}:${c}`) ?? 0;

          if (glow > 0) {
            ctx.beginPath();
            ctx.arc(x, y, pegRadius + 3 + (1 - glow) * 9, 0, Math.PI * 2);
            ctx.fillStyle = dark
              ? `rgba(103, 232, 249, ${glow * 0.48})`
              : `rgba(255, 196, 61, ${glow * 0.52})`;
            ctx.fill();
          }

          ctx.beginPath();
          ctx.arc(x, y, pegRadius, 0, Math.PI * 2);
          if (glow > 0.25) {
            ctx.fillStyle = dark ? "#7dd3fc" : "#ffd447";
          } else {
            ctx.fillStyle = dark ? "#dbeafe" : "#ffffff";
          }
          ctx.fill();
          ctx.lineWidth = 1.4;
          ctx.strokeStyle = dark ? "#38bdf8" : "#e5ab56";
          ctx.stroke();
        }
      }

      // Draw multiplier pockets at bottom
      const pocketW = Math.max(16, colGap - 4);
      const fontSize = Math.max(9, Math.min(12.5, pocketW * 0.34));
      for (const [idx, dip] of pocketDipsRef.current.entries()) {
        const next = dip - dt / 260;
        if (next <= 0) pocketDipsRef.current.delete(idx);
        else pocketDipsRef.current.set(idx, next);
      }

      for (let b = 0; b < activeTable.length; b++) {
        const mult = activeTable[b];
        const px = pocketX(b) - pocketW / 2;
        const dip = pocketDipsRef.current.get(b) ?? 0;
        const py = bottomPocketY + Math.sin(dip * Math.PI) * 5;
        const style = pocketStyle(mult, b, activeTable.length, dark);

        if (dip > 0.05) {
          ctx.save();
          ctx.shadowColor = style.glow;
          ctx.shadowBlur = 18 * dip;
          roundRectPath(ctx, px - 1, py - 1, pocketW + 2, pocketH + 2, 9);
          ctx.fillStyle = style.bg1;
          ctx.fill();
          ctx.restore();
        }

        const pGrad = ctx.createLinearGradient(0, py, 0, py + pocketH);
        pGrad.addColorStop(0, style.bg1);
        pGrad.addColorStop(1, style.bg2);
        ctx.fillStyle = pGrad;
        roundRectPath(ctx, px, py, pocketW, pocketH, 8);
        ctx.fill();

        ctx.lineWidth = dip > 0.1 ? 2.2 : 1.5;
        ctx.strokeStyle = style.border;
        ctx.stroke();

        ctx.fillStyle = style.text;
        ctx.font = `900 ${fontSize}px system-ui, -apple-system, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const label = activeRows === 16 && mult >= 100 ? String(mult) : `${maxMultFmt.format(mult)}×`;
        ctx.fillText(label, px + pocketW / 2, py + pocketH / 2 + 0.5, pocketW - 4);
      }

      // Advance active flying balls
      const coinRadius = Math.max(5.5, Math.min(10.5, colGap * 0.27));
      const survivors: FlyingBall[] = [];
      let settledPayoutDelta = 0;
      let landedCount = 0;
      let landedNetDelta = 0;
      let topLandedMult = 0;
      const newlyLandedBadges: { id: string; mult: number; netPositive: boolean }[] = [];

      for (const ball of ballsRef.current) {
        const elapsed = now - ball.startTime;
        if (elapsed < 0) {
          survivors.push(ball);
          continue;
        }

        const bRows = ball.rows;
        const entryDuration = ball.stepMs * 1.1;
        const bounceDuration = bRows * ball.stepMs;
        const exitDuration = ball.stepMs * 1.15;
        const totalDuration = entryDuration + bounceDuration + exitDuration;

        // Compute row positions using current canvas scaling (safe even if viewport resized mid-flight)
        const bColGap = Math.min(44, (width - padX * 2) / (bRows + 2));
        const bRowStep = bRows > 1 ? (lastPegY - firstPegY) / (bRows - 1) : 24;
        const bPegX = (r: number, c: number) => centerX + (c - (r + 2) / 2) * bColGap;
        const bPegY = (r: number) => firstPegY + r * bRowStep;
        const bPocketX = (bk: number) => centerX + (bk - bRows / 2) * bColGap;

        let bx = centerX;
        let by = topFunnelY;

        if (elapsed < entryDuration) {
          const u = elapsed / entryDuration;
          const eased = u * u;
          bx = centerX + Math.sin(u * Math.PI) * ball.jitterSeed * 0.35;
          by = topFunnelY + (firstPegY - coinRadius - topFunnelY) * eased;
        } else if (elapsed < entryDuration + bounceDuration) {
          const bounceElapsed = elapsed - entryDuration;
          const stepFloat = bounceElapsed / ball.stepMs;
          const r = Math.min(bRows - 1, Math.floor(stepFloat));
          const u = stepFloat - r;

          let col = 1;
          for (let k = 0; k < r; k++) col += ball.path[k];

          if (r > ball.lastTriggeredRow) {
            ball.lastTriggeredRow = r;
            pegGlowsRef.current.set(`${r}:${col}`, 1);
            const hitX = bPegX(r, col);
            const hitY = bPegY(r);
            for (let s = 0; s < 3; s++) {
              const angle = Math.random() * Math.PI * 2;
              const speed = 0.05 + Math.random() * 0.09;
              sparksRef.current.push({
                x: hitX,
                y: hitY,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed - 0.04,
                life: 240,
                maxLife: 240,
                size: 2.1,
                color: dark ? "#7dd3fc" : "#ffd447",
              });
            }
            if (soundEnabledRef.current && ballsRef.current.length <= 24) {
              playPlink(r, bRows);
            }
          }

          const dir = ball.path[r] ? 1 : -1;
          const startX = bPegX(r, col);
          const startY = bPegY(r) - coinRadius * 0.9;
          const endX = r + 1 < bRows ? bPegX(r + 1, col + (ball.path[r] ? 1 : 0)) : bPocketX(ball.bucket);
          const endY = r + 1 < bRows ? bPegY(r + 1) - coinRadius * 0.9 : lastPegY + bRowStep * 0.72;

          bx = startX + (endX - startX) * u + Math.sin(u * Math.PI) * dir * (bColGap * 0.08);
          by = startY + (endY - startY) * (u * 0.65 + u * u * 0.35) - Math.sin(u * Math.PI) * Math.min(12, bRowStep * 0.34);
        } else if (elapsed < totalDuration) {
          const u = (elapsed - entryDuration - bounceDuration) / exitDuration;
          const fromY = lastPegY + bRowStep * 0.72;
          bx = bPocketX(ball.bucket);
          by = fromY + (bottomPocketY + pocketH * 0.4 - fromY) * (u * u);
        } else {
          // Ball landed in pocket!
          pocketDipsRef.current.set(ball.bucket, 1);
          const lx = bPocketX(ball.bucket);
          const ly = bottomPocketY;
          const returnedCents = ball.payoutCents + (ball.refundCents ?? 0);
          settledPayoutDelta += returnedCents;
          landedCount += 1;
          landedNetDelta += returnedCents - ball.stakeCents;
          if (ball.multiplier > topLandedMult) topLandedMult = ball.multiplier;
          newlyLandedBadges.push({
            id: ball.id,
            mult: ball.multiplier,
            netPositive: ball.multiplier >= 1,
          });

          const big = ball.multiplier >= 4;
          const sparkTotal = ball.multiplier >= 10 ? 22 : ball.multiplier >= 2 ? 12 : 6;
          for (let s = 0; s < sparkTotal; s++) {
            const angle = -Math.PI + Math.random() * Math.PI;
            const speed = (big ? 0.14 : 0.08) + Math.random() * (big ? 0.22 : 0.12);
            sparksRef.current.push({
              x: lx,
              y: ly,
              vx: Math.cos(angle) * speed,
              vy: Math.sin(angle) * speed - 0.06,
              life: big ? 640 : 380,
              maxLife: big ? 640 : 380,
              size: big ? 3.8 : 2.6,
              color: ball.multiplier >= 10 ? "#ff6ca8" : ball.multiplier >= 2 ? "#ffd447" : "#4ef2a6",
            });
          }

          popupsRef.current.push({
            x: lx,
            y: ly - 10,
            text: formatMultiplier(ball.multiplier),
            sub: ball.payoutCents >= ball.stakeCents ? `+${formatCredits(ball.payoutCents)}` : undefined,
            color: ball.multiplier >= 10 ? "#ff6ca8" : ball.multiplier >= 2 ? "#ffd86b" : dark ? "#bae6fd" : "#3c261c",
            life: big ? 1100 : 720,
            maxLife: big ? 1100 : 720,
            big,
          });

          if (ball.multiplier >= 10) {
            shakeRef.current = Math.min(1.6, shakeRef.current + 1.0);
            if (soundEnabledRef.current) playSound("fanfare");
            setBigWinBanner({ mult: ball.multiplier, payoutCents: ball.payoutCents });
            if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
            bannerTimerRef.current = window.setTimeout(() => setBigWinBanner(null), 2600);
          } else if (ball.multiplier >= 2 && soundEnabledRef.current) {
            playSound("coin");
          }
          continue;
        }

        ball.trail.push({ x: bx, y: by });
        if (ball.trail.length > 7) ball.trail.shift();

        // Draw trail
        for (let t = 0; t < ball.trail.length - 1; t++) {
          const pt = ball.trail[t];
          const alpha = ((t + 1) / ball.trail.length) * 0.36;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, coinRadius * (0.45 + 0.45 * (t / ball.trail.length)), 0, Math.PI * 2);
          ctx.fillStyle = dark ? `rgba(255, 214, 96, ${alpha})` : `rgba(255, 180, 48, ${alpha})`;
          ctx.fill();
        }

        // Draw glossy 3D acorn gold medallion coin
        const cGrad = ctx.createRadialGradient(
          bx - coinRadius * 0.32,
          by - coinRadius * 0.32,
          coinRadius * 0.15,
          bx,
          by,
          coinRadius,
        );
        cGrad.addColorStop(0, "#fff8d6");
        cGrad.addColorStop(0.55, "#ffd04d");
        cGrad.addColorStop(1, "#cf7a0c");
        ctx.beginPath();
        ctx.arc(bx, by, coinRadius, 0, Math.PI * 2);
        ctx.fillStyle = cGrad;
        ctx.fill();
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = "#fff3b8";
        ctx.stroke();

        survivors.push(ball);
      }

      if (ballsRef.current.length !== survivors.length) {
        ballsRef.current = survivors;
        setActiveBallCount(survivors.length);
      }

      if (landedCount > 0) {
        setPendingHoldCents(prev => {
          const next = prev + settledPayoutDelta;
          return survivors.length === 0 && dropQueueRef.current.length === 0 && !workerRunningRef.current
            ? 0
            : next;
        });
        setSessionStats(prev => ({
          dropped: prev.dropped + landedCount,
          bestMultiplier: Math.max(prev.bestMultiplier, topLandedMult),
          netCents: prev.netCents + landedNetDelta,
        }));
        setRibbon(prev => [...newlyLandedBadges.reverse(), ...prev].slice(0, 14));
      } else if (survivors.length === 0 && dropQueueRef.current.length === 0 && !workerRunningRef.current) {
        // Ensure zero residual drift once board empties
        setPendingHoldCents(prev => (prev !== 0 ? 0 : prev));
      }

      // Update & draw sparks
      const aliveSparks: SparkParticle[] = [];
      for (const sp of sparksRef.current) {
        sp.life -= dt;
        if (sp.life <= 0) continue;
        sp.vy += 0.00042 * dt;
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        const alpha = sp.life / sp.maxLife;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.size * alpha + 0.6, 0, Math.PI * 2);
        ctx.fill();
        aliveSparks.push(sp);
      }
      ctx.globalAlpha = 1;
      sparksRef.current = aliveSparks;

      // Update & draw floating score popups
      const alivePopups: FloatingPopup[] = [];
      for (const pop of popupsRef.current) {
        pop.life -= dt;
        if (pop.life <= 0) continue;
        const progress = 1 - pop.life / pop.maxLife;
        const alpha = pop.life < 180 ? pop.life / 180 : 1;
        const py = pop.y - progress * (pop.big ? 44 : 28);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = `900 ${pop.big ? 15 : 12}px system-ui, -apple-system, sans-serif`;
        ctx.textAlign = "center";
        ctx.fillStyle = dark ? "rgba(6, 10, 24, 0.85)" : "rgba(255, 255, 255, 0.9)";
        ctx.fillText(pop.text, pop.x + 1, py + 1);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x, py);
        if (pop.sub) {
          ctx.font = `800 10.5px system-ui, -apple-system, sans-serif`;
          ctx.fillStyle = "#22c55e";
          ctx.fillText(pop.sub, pop.x, py + 13);
        }
        ctx.restore();
        alivePopups.push(pop);
      }
      popupsRef.current = alivePopups;

      ctx.restore();
      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(rafId);
  }, [playPlink, playSound]);

  const displayedBalanceCents = Math.max(0, (view?.balanceCents ?? 0) + pendingHoldCents);
  const refundProgress = view?.refundProgress;
  const lastRefundCents = view?.recent[0]?.refundCents ?? 0;
  const hypeLabel = activeBallCount >= 12 || sessionStats.bestMultiplier >= 10
    ? "CHÁY MÁY! 🔥"
    : activeBallCount >= 4
      ? "Đang hăng!"
      : "Sẵn sàng";
  const isHotStage = activeBallCount > 0 || autoDrop;

  return (
    <div className={`plinko-shell${isHotStage ? " game-active-stage" : ""}`}>
      <header className="plinko-header">
        <div className="plinko-brand">
          <div className="plinko-mascots">
            <PenguinMascot size={32} />
            <SquirrelMascot size={32} />
          </div>
          <div>
            <div className="plinko-eyebrow-row">
              <span className="plinko-eyebrow">
                <Sparkles size={12} aria-hidden="true" /> THẾ GIỚI MUÔN MÀU · THẢ NHIỀU XU
              </span>
              <span className="plinko-hype-pill" data-hot={activeBallCount >= 4 || undefined}>
                <Flame size={12} aria-hidden="true" /> {hypeLabel}
                {activeBallCount > 0 && ` · ${activeBallCount} xu đang rơi`}
              </span>
            </div>
            <h1>Plinko Hạt Dẻ 3D</h1>
          </div>
        </div>

        <div className="plinko-head-actions">
          {view && (
            <div className="games-wallet" data-plinko-balance={view.balanceCents}>
              <Coins size={17} aria-hidden="true" />
              <div>
                <span>Số dư credits</span>
                <strong>{formatCredits(displayedBalanceCents)}</strong>
              </div>
            </div>
          )}
          <Button variant="secondary" onClick={() => setGuide(true)}>
            <BookOpen size={15} aria-hidden="true" /> Luật &amp; Tỉ lệ
          </Button>
        </div>
      </header>

      {error && <p className="plinko-error" role="alert">{error}</p>}

      {view?.cupidPartnerId && (
        <p className="plinko-cupid-note">
          <Heart size={14} aria-hidden="true" /> Ví chung Cupid đang bật — giới hạn cược tối đa tính chung hạn mức ví đôi.
        </p>
      )}

      <div className="plinko-arena">
        {/* Left Tactile Control Console */}
        <aside className="plinko-console">
          <div className="plinko-field">
            <div className="plinko-field-head">
              <span>Mức cược mỗi xu (credits)</span>
              <small>Tối đa {numberFmt.format(maxStakeForBatch)} cr/xu</small>
            </div>
            <div className="plinko-stake-row">
              <input
                type="number"
                min={1}
                max={Math.max(1, maxStakeForBatch)}
                step={1}
                value={stakeText}
                onChange={e => setStakeText(e.currentTarget.value)}
                aria-label="Mức cược mỗi xu"
              />
              <button
                type="button"
                className="plinko-mini-op"
                onClick={() => setStakeText(String(Math.max(1, Math.floor((parsedStake || 2) / 2))))}
              >
                ½
              </button>
              <button
                type="button"
                className="plinko-mini-op"
                onClick={() => setStakeText(String(Math.min(Math.max(1, maxStakeForBatch), Math.max(1, parsedStake) * 2)))}
              >
                2×
              </button>
              <button
                type="button"
                className="plinko-mini-op"
                disabled={maxStakeForBatch < 1}
                onClick={() => setStakeText(String(Math.max(1, maxStakeForBatch)))}
              >
                Max
              </button>
            </div>
            <div className="plinko-chips" role="group" aria-label="Mức cược nhanh">
              {stakePresets.map(preset => (
                <button
                  key={preset}
                  type="button"
                  disabled={preset > maxStakeForBatch}
                  aria-pressed={parsedStake === preset}
                  onClick={() => setStakeText(String(preset))}
                >
                  {preset} cr
                </button>
              ))}
            </div>
          </div>

          <div className="plinko-field">
            <div className="plinko-field-head">
              <span>Số xu thả cùng lúc</span>
              <small>Tối đa {PLINKO_MAX_BALLS} xu/lần (bấm liên tục được)</small>
            </div>
            <div className="plinko-ball-pills" role="group" aria-label="Số xu thả cùng lúc">
              {PLINKO_BALL_PRESETS.map(cnt => {
                const affordable = parsedStake >= 1 && parsedStake * cnt <= maxStakeForSingle;
                return (
                  <button
                    key={cnt}
                    type="button"
                    disabled={!affordable && cnt > 1 && maxStakeForSingle < cnt}
                    aria-pressed={ballCount === cnt}
                    onClick={() => setBallCount(cnt)}
                  >
                    <strong>{cnt} xu</strong>
                  </button>
                );
              })}
            </div>
            <div className="plinko-batch-summary">
              <span>Tổng cược lượt này: <strong>{numberFmt.format(totalBatchStake)} cr</strong></span>
              <span>Đỉnh tối đa: <strong>{formatCredits(maxPossibleWinCents)} cr</strong></span>
            </div>
          </div>

          <div className="plinko-split-fields">
            <div className="plinko-field">
              <div className="plinko-field-head">
                <span>Độ liều</span>
              </div>
              <div className="plinko-seg-group" role="group" aria-label="Độ liều Plinko">
                {PLINKO_RISKS.map(item => (
                  <button
                    key={item}
                    type="button"
                    aria-pressed={risk === item}
                    onClick={() => setRisk(item)}
                  >
                    {riskLabels[item].label}
                  </button>
                ))}
              </div>
            </div>

            <div className="plinko-field">
              <div className="plinko-field-head">
                <span>Số tầng chốt</span>
              </div>
              <div className="plinko-seg-group" role="group" aria-label="Số tầng chốt">
                {PLINKO_ROWS.map(r => (
                  <button
                    key={r}
                    type="button"
                    aria-pressed={rows === r}
                    onClick={() => setRows(r)}
                  >
                    {r} tầng
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="plinko-cta-stack">
            <Button
              className="plinko-drop-btn"
              disabled={!view || !stakeValid}
              onClick={() => enqueueDrop("manual")}
            >
              <Sparkles size={18} aria-hidden="true" />
              Thả {ballCount} xu ngay! {totalBatchStake > 0 ? `(${numberFmt.format(totalBatchStake)} cr)` : ""}
            </Button>

            <div className="plinko-secondary-row">
              <button
                type="button"
                className="plinko-toggle-pill"
                aria-pressed={autoDrop}
                disabled={!autoDrop && (!view || !stakeValid)}
                onClick={() => setAutoDrop(prev => !prev)}
              >
                {autoDrop ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
                {autoDrop ? "Dừng tự thả" : "Tự thả liên tục"}
              </button>

              <button
                type="button"
                className="plinko-toggle-pill"
                aria-pressed={turbo}
                onClick={() => setTurbo(prev => !prev)}
              >
                <Zap size={15} aria-hidden="true" />
                {turbo ? "Turbo 2× BẬT" : "Tốc độ 1×"}
              </button>
            </div>
            {queuedCount > 0 && (
              <small className="plinko-queue-hint">Đang xếp hàng {queuedCount} đợt thả liên tiếp…</small>
            )}
          </div>

          {refundProgress && <div className="plinko-refund">
            <div className="plinko-refund-head">
              <strong>Hoàn cược {PLINKO_REFUND_PERCENT}%</strong>
              <span>{refundProgress.manualDrops}/{PLINKO_REFUND_EVERY} lượt bấm</span>
            </div>
            <progress aria-label="Tiến độ hoàn cược Plinko" value={refundProgress.manualDrops} max={PLINKO_REFUND_EVERY} />
            <small>Tính trên lỗ ròng của các lượt bấm thả xu</small>
            {lastRefundCents > 0 ? <small role="status">Đã hoàn {formatCredits(lastRefundCents)} credits</small>
              : refundProgress.pendingRefundCents > 0 && <small>Dự kiến hoàn {formatCredits(refundProgress.pendingRefundCents)} credits</small>}
          </div>}

          <div className="plinko-stats-grid" aria-label="Thống kê phiên chơi">
            <div>
              <span>Đã thả</span>
              <strong>{numberFmt.format(sessionStats.dropped)} xu</strong>
            </div>
            <div>
              <span>Đỉnh phiên</span>
              <strong>{sessionStats.bestMultiplier > 0 ? formatMultiplier(sessionStats.bestMultiplier) : "—"}</strong>
            </div>
            <div>
              <span>Lãi/Lỗ phiên</span>
              <strong data-sign={sessionStats.netCents > 0 ? "pos" : sessionStats.netCents < 0 ? "neg" : undefined}>
                {sessionStats.netCents >= 0 ? "+" : ""}{formatCredits(sessionStats.netCents)}
              </strong>
            </div>
          </div>
        </aside>

        {/* Right Interactive 60 FPS Plinko Board */}
        <section className="plinko-stage-card" aria-label="Bảng Plinko Hạt Dẻ 3D">
          <div className="plinko-ribbon-row">
            <span className="plinko-ribbon-label">Vừa rơi:</span>
            <div className="plinko-ribbon" aria-live="polite">
              {ribbon.length === 0 ? (
                <small>Thả những đồng xu vàng đầu tiên để săn ô biên ×{maxMultFmt.format(maxPossibleMultiplier)}!</small>
              ) : (
                ribbon.map(item => (
                  <span
                    key={item.id}
                    className="plinko-ribbon-pill"
                    data-hot={item.mult >= 10 || undefined}
                    data-win={item.netPositive || undefined}
                  >
                    {formatMultiplier(item.mult)}
                  </span>
                ))
              )}
            </div>
          </div>

          <div className="plinko-canvas-wrap" ref={stageWrapRef}>
            <canvas ref={canvasRef} className="plinko-canvas" />
            {bigWinBanner && (
              <div className="plinko-bigwin-banner" role="status">
                <Trophy size={18} aria-hidden="true" />
                <strong>TRÚNG LỚN {formatMultiplier(bigWinBanner.mult)}!</strong>
                <span>+{formatCredits(bigWinBanner.payoutCents)} cr</span>
              </div>
            )}
          </div>

          {view && view.recent.length > 0 && (
            <div className="plinko-recent">
              <div className="plinko-recent-head">
                <h2>Lịch sử thả xu gần đây</h2>
                <small>{view.recent.length} đợt gần nhất</small>
              </div>
              <ul>
                {view.recent.slice(0, 6).map(item => (
                  <li key={item.id}>
                    <div className="plinko-recent-meta">
                      <strong>{item.count} xu · {item.rows} tầng · {riskLabels[item.risk].label}{item.mode === "auto" && " · Tự thả"}</strong>
                      <small>
                        Cược {formatCredits(item.totalStakeCents)} → Thu {formatCredits(item.totalPayoutCents)} cr · Đỉnh {formatMultiplier(item.maxMultiplier)}
                        {item.loanRepaymentCents ? ` · Trả nợ -${formatCredits(item.loanRepaymentCents)}` : ""}
                        {item.refundCents ? ` · Hoàn cược +${formatCredits(item.refundCents)} cr` : ""}
                      </small>
                    </div>
                    <span
                      className="plinko-recent-net"
                      data-sign={item.netCents > 0 ? "pos" : item.netCents < 0 ? "neg" : undefined}
                    >
                      {item.netCents >= 0 ? "+" : ""}{formatCredits(item.netCents)} cr
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>

      {guide && <PlinkoGuideDialog multipliers={multipliers} rows={rows} risk={risk} onClose={() => setGuide(false)} />}
    </div>
  );
}

function PlinkoGuideDialog({
  multipliers,
  rows,
  risk,
  onClose,
}: {
  multipliers: readonly number[];
  rows: PlinkoRows;
  risk: PlinkoRisk;
  onClose: () => void;
}) {
  return (
    <Dialog title="Luật chơi Plinko Hạt Dẻ 3D" onClose={onClose}>
      <div className="plinko-guide-body">
        <p>
          Mỗi đồng xu thả từ đỉnh tháp sẽ chạm <strong>{rows} tầng chốt</strong>, rẽ ngẫu nhiên trái/phải với xác suất
          50/50 công bằng bằng bộ sinh số mật mã của máy chủ trước khi rơi vào ô hệ số ở đáy.
        </p>
        <ul>
          <li>
            <strong>Thả nhiều xu cùng lúc:</strong> Chọn <strong>1 / 3 / 5 / 10 / 20 xu</strong> và có thể bấm liên tục kể
            cả khi các xu trước vẫn đang nảy, hoặc bật <strong>Tự thả liên tục</strong> để mưa xu rơi ngập bàn!
          </li>
          <li>
            <strong>3 Độ liều &amp; 3 Độ cao tháp:</strong> <em>Êm ái</em> giữ vốn bền bỉ, <em>Hồi hộp</em> cân bằng,
            và <em>Cháy máy</em> mở khóa các ô góc lên tới <strong>×1.000</strong> ở tháp 16 tầng!
          </li>
          <li>
            <strong>Quyết toán Credits tức thì:</strong> Toàn bộ kết quả từng xu được quyết toán nguyên tử ngay trên
            máy chủ (hoàn trả trung bình ~99%), tự trích 50% lãi trả nợ nếu bạn đang có khoản vay.
          </li>
        </ul>
        <p className="plinko-guide-row">
          Dải ô hiện tại ({rows} tầng · {riskLabels[risk].label}):{" "}
          <strong>{multipliers.map(m => `${maxMultFmt.format(m)}×`).join(" · ")}</strong>
        </p>
      </div>
    </Dialog>
  );
}
