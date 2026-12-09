"use client";

import { Coins } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { CREDITS_PER_POINT_STEP_CENTS, CREDITS_PER_POINT_UNIT_CENTS, CREDITS_TO_POINTS, CREDIT_EXCHANGE_AWARD_CENTS,
  CREDIT_EXCHANGE_COST_CENTS, CREDIT_EXCHANGE_DAILY_LIMIT_CENTS, CREDIT_EXCHANGE_RATE, CREDIT_EXCHANGE_START_AT,
  POINT_EXCHANGE_STEP_CENTS, POINT_EXCHANGE_UNIT_CENTS, POINTS_TO_CREDITS, creditExchangeOpeningMessage,
  type creditExchangeView, type CreditExchangeCommand, type CreditExchangeReceipt } from "../lib/credit-exchange";
import { monthLabel } from "../lib/club";
import { formatCredits, parseCreditAmount } from "../lib/games";
import { formatScore } from "../lib/score-format";
import { ScoreInput } from "./score-input";
import { Button, Field } from "./ui";

type ExchangeView = ReturnType<typeof creditExchangeView>;
const path = "/api/games/exchange?rate=" + CREDIT_EXCHANGE_RATE;
const price = formatCredits(CREDIT_EXCHANGE_COST_CENTS);
const award = formatScore(CREDIT_EXCHANGE_AWARD_CENTS / 100);
const pointUnit = formatScore(POINT_EXCHANGE_STEP_CENTS / 100);

export default function CreditExchange({ onExchanged, onOpenLoans }: { onExchanged: () => void; onOpenLoans: () => void }) {
  const [view, setView] = useState<ExchangeView>();
  const [month, setMonth] = useState("");
  const [amount, setAmount] = useState(pointUnit);
  const [receipt, setReceipt] = useState<CreditExchangeReceipt>();
  const [retry, setRetry] = useState<CreditExchangeCommand>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const sending = useRef(false);
  const selected = view?.months.find(row => row.month === month) ?? view?.months[0];
  const cents = parseCreditAmount(amount);
  const units = cents && cents > 0 && cents % POINT_EXCHANGE_STEP_CENTS === 0 ? cents / POINT_EXCHANGE_UNIT_CENTS : 0;
  const canBuyCredits = !!view?.open && !!selected && units > 0 && units <= selected.units;
  const hasDailyQuota = (view?.creditsToPointsDay.spentCents ?? 0) + CREDIT_EXCHANGE_COST_CENTS <= CREDIT_EXCHANGE_DAILY_LIMIT_CENTS;
  const monthlyQuota = view?.creditsToPointsMonth;
  const hasMonthlyQuota = !!monthlyQuota && monthlyQuota.pointCents + CREDIT_EXCHANGE_AWARD_CENTS <= monthlyQuota.limitCents;
  const canBuyPoints = !!view?.open && hasDailyQuota && hasMonthlyQuota && !view.loan.exchangeBlocked && view.balanceCents >= CREDIT_EXCHANGE_COST_CENTS;

  useEffect(() => {
    const control = new AbortController();
    let timer: number | undefined;
    function load() {
      void fetch(path, { signal: control.signal, cache: "no-store" }).then(async response => {
        const data = await response.json() as ExchangeView & { error?: string };
        if (!response.ok) throw new Error(data.error || "Chưa tải được điểm chuyên cần");
        if (control.signal.aborted) return;
        setView(data);
        const refreshAt = data.open ? data.creditsToPointsDay.resetAt : CREDIT_EXCHANGE_START_AT;
        const untilRefresh = refreshAt - Date.now();
        timer = window.setTimeout(load, untilRefresh > 0 ? Math.min(untilRefresh, 86_400_000) : 60_000);
      }).catch(problem => {
        if (!control.signal.aborted) setError(problem instanceof Error ? problem.message : "Chưa tải được điểm chuyên cần");
      });
    }
    load();
    return () => {
      control.abort();
      window.clearTimeout(timer);
    };
  }, [refresh]);

  async function exchange(command: CreditExchangeCommand) {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError("");
    setReceipt(undefined);
    try {
      const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(command), signal: AbortSignal.timeout(20_000) });
      const data = await response.json() as ExchangeView & { receipt?: CreditExchangeReceipt; error?: string };
      if (response.status >= 500) throw new Error();
      if (!response.ok) {
        setRetry(undefined);
        setError(data.error || "Chưa đổi được điểm");
        if (response.status === 409) setRefresh(current => current + 1);
        return;
      }
      setReceipt(data.receipt);
      setView(data);
      setRetry(undefined);
      onExchanged();
    } catch {
      setRetry(command);
      setError("Chưa xác nhận được lượt đổi. Thử lại để kiểm tra giao dịch");
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  function submitPoints(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (view && canBuyPoints && !retry)
      void exchange({ month: view.month, direction: CREDITS_TO_POINTS, rate: CREDIT_EXCHANGE_RATE, operationId: crypto.randomUUID() });
  }
  function submitCredits(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (selected && canBuyCredits && !retry)
      void exchange({ month: selected.month, units, direction: POINTS_TO_CREDITS, rate: CREDIT_EXCHANGE_RATE, operationId: crypto.randomUUID() });
  }

  return <section className="games-page" aria-label="Đổi điểm và hạt dẻ">
    <div className="games-heading">
      <div>
        <h1>Đổi điểm chuyên cần</h1>
      </div>
      {view && <div className="games-wallet"><Coins size={20} aria-hidden="true" />
        <div><span>Số dư hạt dẻ</span><strong>{formatCredits(view.balanceCents)}</strong></div></div>}
    </div>
    {error && <p className="games-message" role="alert">{error}</p>}
    {!view && !error && <p role="status">Đang tải điểm chuyên cần</p>}
    {retry && <Button variant="secondary" disabled={busy} onClick={() => void exchange(retry)}>Thử lại lượt đổi</Button>}
    {receipt && <p className="games-note credit-exchange-receipt" role="status">{"spentCents" in receipt
      ? `Đã cộng ${formatScore(receipt.pointCents / 100)} điểm chuyên cần · Số dư giảm ${formatCredits(-receipt.balanceChangeCents)} hạt dẻ`
      : `Đã dùng ${formatScore(receipt.units * POINT_EXCHANGE_UNIT_CENTS / 100)} điểm chuyên cần · Số dư tăng ${formatCredits(receipt.balanceChangeCents)} hạt dẻ`}</p>}
    {view && !view.open && <p className="games-note" role="status">{creditExchangeOpeningMessage}</p>}
    {view?.loan.exchangeBlocked && <div className="games-note credit-exchange-debt">
      <span>Trả hết nợ hạt dẻ để đổi sang điểm</span>
      <Button variant="secondary" onClick={onOpenLoans}>Xem khoản vay</Button>
    </div>}
    {view?.open && <div className="credit-exchange-grid">
      {selected && <form className="games-card" onSubmit={submitCredits} aria-label="Điểm chuyên cần sang hạt dẻ">
        <h2>Điểm chuyên cần sang hạt dẻ</h2>
        <Field label="Tháng dùng để đổi">
          <select value={selected.month} onChange={event => setMonth(event.target.value)} disabled={busy || !!retry}>
            {view.months.map(row => <option key={row.month} value={row.month}>{monthLabel(row.month)}</option>)}
          </select>
        </Field>
        <p className="games-caption">Điểm chuyên cần có thể đổi <strong>{formatScore(selected.units * POINT_EXCHANGE_UNIT_CENTS / 100)}</strong></p>
        <p className="games-caption">Điểm bảng tin có thể dùng để đổi sau khi chốt tháng.</p>
        <Field label="Số điểm muốn đổi" hint={`Nhập bội của ${pointUnit}. Mỗi ${pointUnit} điểm đổi được ${formatCredits(CREDITS_PER_POINT_STEP_CENTS)} hạt dẻ.`}>
          <ScoreInput value={amount} onChange={event => setAmount(event.currentTarget.value)} required disabled={busy || !!retry} />
        </Field>
        {canBuyCredits && <p className="games-caption">Nhận {formatCredits(units * CREDITS_PER_POINT_UNIT_CENTS)} hạt dẻ sau phí</p>}
        {view.loan.debtCents !== "0" && <p className="games-caption">50% hạt dẻ thực nhận được dùng để trả nợ, tối đa bằng dư nợ</p>}
        <Button type="submit" disabled={!canBuyCredits || busy || !!retry}>Đổi điểm lấy hạt dẻ</Button>
      </form>}
      <form className="games-card" onSubmit={submitPoints} aria-label="Hạt dẻ sang điểm chuyên cần">
        <h2>Hạt dẻ sang điểm chuyên cần</h2>
        <p className="games-caption">Mỗi lượt đổi {price} hạt dẻ lấy {award} điểm chuyên cần</p>
        {monthlyQuota && <p className="games-caption">Điểm đã đổi từ hạt dẻ tháng này <strong>{formatScore(monthlyQuota.pointCents / 100)} / {formatScore(monthlyQuota.limitCents / 100)}</strong></p>}
        {!hasMonthlyQuota && <p className="games-caption" role="status">Đã hết hạn mức tháng</p>}
        {!hasDailyQuota && <p className="games-caption" role="status">Hôm nay đã đổi · Làm mới lúc 00:00 giờ Việt Nam</p>}
        <p className="games-caption">{monthLabel(view.month)} · Điểm chuyên cần <strong>{formatScore(view.points)}</strong></p>
        {hasDailyQuota && hasMonthlyQuota && !view.loan.exchangeBlocked && !canBuyPoints && <p className="games-caption">Cần {price} hạt dẻ để đổi</p>}
        <Button type="submit" disabled={!canBuyPoints || busy || !!retry}>Đổi {price} hạt dẻ lấy điểm</Button>
      </form>
    </div>}
  </section>;
}
