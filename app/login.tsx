"use client";
import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  LoaderCircle,
} from "lucide-react";
import { Brand, Field } from "./ui";
import { displayMessage } from "../lib/display-message";

export default function Login({
  onSuccess,
}: {
  onSuccess: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "login", data }),
      });
      const result = (await r.json()) as { error?: string; next?: string };
      if (!r.ok) throw new Error(result.error || "Không đăng nhập được");
      if (result.next === "/cap-credits") {
        window.location.assign(result.next);
        return;
      }
      await onSuccess();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Không kết nối được, thử lại nhé",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="entry-login">
      <header className="entry-masthead"><Brand /><span>HỌP TUẦN & LỊCH TRỰC C1</span></header>
      <div className="entry-login-layout">
      <section className="entry-intro" aria-labelledby="club-heading">
        <span className="eyebrow">KẾT NỐI – ĐỒNG HÀNH – PHÁT TRIỂN</span>
        <h1 id="club-heading">Cùng một nhịp</h1>
        <p>Lịch họp, kíp trực và hoạt động thành viên<br />Tất cả trong một không gian chung</p>
      </section>
      <section className="login-form-side" aria-labelledby="login-heading">
        <div className="login-form-card">
          <span className="eyebrow">TÀI KHOẢN THÀNH VIÊN</span>
          <h2 id="login-heading">Đăng nhập</h2>
          <p>Sử dụng tài khoản được Quản trị viên cấp</p>
          <form onSubmit={submit}>
            <Field label="MSSV hoặc tên đăng nhập">
              <input
                name="login"
                autoComplete="username"
                required
                placeholder="Nhập MSSV hoặc tên đăng nhập"
                autoCapitalize="none"
                spellCheck={false}
              />
            </Field>
            <Field label="Mật khẩu">
              <input
                type="password"
                name="password"
                autoComplete="current-password"
                required
                minLength={8}
                maxLength={128}
                placeholder="Nhập mật khẩu"
              />
            </Field>
            <button
              className="forgot-password"
              type="button"
              onClick={() => setError("Liên hệ Quản trị viên để được cấp lại mật khẩu")}
            >
              Quên mật khẩu?
            </button>
            {error ? (
              <div className="login-error" role="alert">
                {displayMessage(error)}
              </div>
            ) : null}
            <button
              type="submit"
              className="btn primary login-submit"
              disabled={busy}
            >
              {busy ? <LoaderCircle size={17} className="spin" /> : null}
              Đăng nhập
              <ArrowRight size={17} />
            </button>
          </form>
          <p className="login-toggle">Thành viên mới liên hệ Quản trị viên để được cấp tài khoản</p>
        </div>
      </section>
      </div>
      <footer className="entry-login-footer">
        <span>Nhịp Đội</span>
        <a href="/downloads/nhip-doi.apk?v=2" download="nhip-doi.apk">Tải APK Android</a>
      </footer>
    </main>
  );
}
