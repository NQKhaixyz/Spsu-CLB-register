"use client";

import { TimeInput } from "./time-input";
import { useState } from "react";
import {
  ArrowDownToLine,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  FileSpreadsheet,
  Search,
  Upload,
  Users,
} from "lucide-react";
import {
  today,
  type AvailabilityDataset,
  type AvailabilityDetail,
} from "../lib/club";
import { Badge, Button, Empty, PanelHead, Stat, Field } from "./ui";
import { MemberName } from "./member-identity";

const personKey = (name: string) =>
  name.normalize("NFC").trim().replace(/\s+/g, " ").toLocaleLowerCase("vi");
const peopleCount = (rows: AvailabilityDetail[]) =>
  new Set(rows.map((r) => personKey(r.name))).size;

export function AvailabilityPreview({ rows }: { rows: AvailabilityDetail[] }) {
  return (
    <>
      <div className="notice neutral">
        Đọc được{" "}
        <strong>
          {rows.length} dòng lịch rảnh của {peopleCount(rows)} người
        </strong>
        , file không có MSSV, khung giờ, tuần học và ghi chú được lưu nguyên văn
        để BĐH đối chiếu
      </div>
      <DetailTable rows={rows.slice(0, 8)} />
      {rows.length > 8 ? (
        <p className="hint">
          Xem trước 8/{rows.length} dòng, toàn bộ dữ liệu sẽ hiện trong Thành viên → Lịch rảnh sau khi lưu
        </p>
      ) : null}
      <p className="dialog-copy">
        Bản chi tiết được lưu để xem và đối chiếu, đặt mốc tuần học và giờ kíp để
        áp dụng xếp lịch, những tên chưa có trong danh sách được tạo hồ sơ chờ
        BĐH bổ sung MSSV trước khi cấp tài khoản
      </p>
    </>
  );
}

function DetailTable({ rows, memberLinks }: { rows: AvailabilityDetail[]; memberLinks?: AvailabilityDataset["memberLinks"] }) {
  return (
    <div className="table-scroll availability-table">
      <table>
        <thead>
          <tr>
            <th>DÒNG</th>
            <th>HỌ VÀ TÊN</th>
            <th>THỨ</th>
            <th>KHUNG GIỜ</th>
            <th>TUẦN HỌC</th>
            <th>GHI CHÚ</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.sourceRow}>
              <td className="muted mono">{r.sourceRow}</td>
              <td>
                <MemberName as="strong" memberId={memberLinks?.[personKey(r.name)]} name={r.name} />
              </td>
              <td>{r.day}</td>
              <td>{r.period}</td>
              <td>{r.weeks}</td>
              <td>{r.note || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function AvailabilityPage({
  dataset,
  peoplePerShift,
  onDuty,
  onDownloadTemplate,
  onImport,
  busy,
  onActivate,
  official,
  onOfficial,
}: {
  dataset?: AvailabilityDataset;
  peoplePerShift: number;
  onDuty: () => void;
  onDownloadTemplate: () => void;
  onImport: () => void;
  busy: boolean;
  onActivate: (data: Record<string, unknown>) => Promise<boolean>;
  official: boolean;
  onOfficial: () => void;
}) {
  const [search, setSearch] = useState("");
  const [day, setDay] = useState("all");
  const [page, setPage] = useState(0);
  const rows = dataset?.rows ?? [];
  const filtered = rows.filter(
    (r) =>
      (day === "all" || r.day === day) &&
      personKey(`${r.name} ${r.period} ${r.weeks} ${r.note}`).includes(
        personKey(search),
      ),
  );
  const lastPage = Math.max(0, Math.ceil(filtered.length / 25) - 1),
    current = Math.min(page, lastPage);
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">LỊCH RẢNH CỦA THÀNH VIÊN</span>
          <h2>
            Lịch rảnh chi tiết
          </h2>
          <p>Đối chiếu khung giờ, tuần học và ghi chú từ file Excel của Đội</p>
        </div>
        <div className="heading-actions">
          <Button variant="secondary" onClick={onDuty}><CalendarDays size={16} aria-hidden="true" /> Lịch trực</Button>
          <Button variant="secondary" onClick={onDownloadTemplate} disabled={busy}>
            <ArrowDownToLine size={16} aria-hidden="true" /> Tải mẫu Excel lịch rảnh
          </Button>
          <Button onClick={onImport} disabled={busy}><Upload size={16} aria-hidden="true" /> Nhập lịch rảnh</Button>
        </div>
      </div>
      {!dataset ? (
        <section className="panel">
          <Empty title="Chưa có bản lịch rảnh chi tiết" icon={CalendarDays}>
            Tải mẫu Excel, điền lịch rảnh rồi chọn Nhập lịch rảnh để xem trước dữ liệu.
          </Empty>
        </section>
      ) : (
        <>
          <div className="stats-grid">
            <Stat
              title="Thành viên trong file"
              value={peopleCount(rows)}
              description="Thống kê theo họ tên"
              icon={Users}
            />
            <Stat
              title="Khung rảnh đã lưu"
              value={rows.length}
              description="Giữ nguyên từng dòng nguồn"
              icon={Clock3}
              color="purple"
            />
            <Stat
              title="Ngày trong tuần"
              value={new Set(rows.map((r) => r.day)).size}
              description="Theo dữ liệu được nhập"
              icon={CalendarDays}
              color="amber"
            />
            <Stat
              title="Dòng có ghi chú"
              value={rows.filter((r) => r.note).length}
              description="BĐH cần đối chiếu điều kiện riêng"
              icon={FileSpreadsheet}
              color="rose"
            />
          </div>
          <div className="notice amber availability-notice">
            <strong>
              {dataset.settings
                ? "Đã áp dụng lịch rảnh theo tuần học"
                : "Đã lưu bản chi tiết · Chưa áp dụng xếp lịch"}
            </strong>
            <p>
              {dataset.settings
                ? `Tuần ${dataset.settings.anchorWeek} bắt đầu ${dataset.settings.anchorDate}, kíp sáng ${dataset.settings.amStart}–${dataset.settings.amEnd}, kíp chiều ${dataset.settings.pmStart}–${dataset.settings.pmEnd}, cho phép đến muộn tối đa ${dataset.settings.allowedLateMinutes} phút`
                : "Đặt mốc tuần học và giờ kíp bên dưới để xếp lịch, người chưa có MSSV được tạo hồ sơ theo tên, chờ BĐH bổ sung MSSV trước khi cấp tài khoản"}
            </p>
          </div>
          {dataset.memberLinks ? (
            <div
              className={`notice ${official ? "green" : "neutral"} availability-notice`}
            >
              <strong>
                {official
                  ? `${Object.keys(dataset.memberLinks).length} người đã được lưu trong danh sách chính thức`
                  : `${Object.keys(dataset.memberLinks).length} hồ sơ từ file đã được lưu`}
              </strong>
              {!official ? (
                <>
                  <p>
                    Chuyển sang vận hành chính thức sẽ giữ danh sách thật và
                    lịch trực từ file, lưu riêng phần dữ liệu mẫu
                  </p>
                  <Button disabled={busy} onClick={onOfficial}>
                    Dùng danh sách này làm chính thức
                  </Button>
                </>
              ) : (
                <p>
                  BĐH bổ sung MSSV trong mục Thành viên trước khi cấp tài khoản
                  cho người chưa có MSSV
                </p>
              )}
            </div>
          ) : null}
          <section className="panel availability-settings">
            <PanelHead
              title="Áp dụng và xếp lịch nháp"
              description="Bản nháp dành cho BĐH kiểm tra trước khi công bố"
            />
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const f = Object.fromEntries(new FormData(e.currentTarget));
                await onActivate({
                  ...f,
                  anchorWeek: Number(f.anchorWeek),
                  allowedLateMinutes: Number(f.allowedLateMinutes),
                  ignoreSourceNotes: true,
                });
              }}
            >
              <div className="form-grid">
                <Field label="Tuần học tại mốc">
                  <input
                    name="anchorWeek"
                    type="number"
                    min={1}
                    max={53}
                    required
                    defaultValue={dataset.settings?.anchorWeek ?? 11}
                  />
                </Field>
                <Field label="Ngày bắt đầu tuần học tại mốc">
                  <input
                    name="anchorDate"
                    type="date"
                    required
                    defaultValue={dataset.settings?.anchorDate ?? today()}
                  />
                </Field>
                <Field label="Bắt đầu phân kíp từ ngày">
                  <input
                    name="startDate"
                    type="date"
                    required
                    defaultValue={dataset.settings?.startDate ?? today()}
                  />
                </Field>
                <Field label="Tháng xếp lịch nháp">
                  <input
                    name="month"
                    type="month"
                    required
                    defaultValue={(
                      dataset.settings?.startDate ?? today()
                    ).slice(0, 7)}
                  />
                </Field>
                <Field label="Kíp sáng bắt đầu">
                  <TimeInput
                    name="amStart"
                    required
                    defaultValue={dataset.settings?.amStart ?? "08:30"}
                  />
                </Field>
                <Field label="Kíp sáng kết thúc">
                  <TimeInput
                    name="amEnd"
                    required
                    defaultValue={dataset.settings?.amEnd ?? "11:30"}
                  />
                </Field>
                <Field label="Kíp chiều bắt đầu">
                  <TimeInput
                    name="pmStart"
                    required
                    defaultValue={dataset.settings?.pmStart ?? "14:00"}
                  />
                </Field>
                <Field label="Kíp chiều kết thúc">
                  <TimeInput
                    name="pmEnd"
                    required
                    defaultValue={dataset.settings?.pmEnd ?? "17:30"}
                  />
                </Field>
                <Field label="Đến muộn tối đa (phút)">
                  <input
                    name="allowedLateMinutes"
                    type="number"
                    min={0}
                    max={60}
                    required
                    defaultValue={dataset.settings?.allowedLateMinutes ?? 30}
                  />
                </Field>
                <Field label="Số người mỗi kíp của lịch cũ">
                  <input name="peoplePerShift" type="number" min={1} max={50} step={1} required defaultValue={peoplePerShift} />
                </Field>
              </div>
              <p className="hint">
                Cột ghi chú cuối file không dùng để xếp lịch, BĐH nhập ghi chú
                kíp và tích Đến muộn trong bảng theo dõi trực, chỉ các khung rảnh
                đủ đến hết kíp và bắt đầu không muộn quá mức cho phép mới được
                chọn
              </p>
              <Button type="submit" disabled={busy}>
                Áp dụng và xếp lịch nháp
              </Button>
            </form>
          </section>
          <section className="panel">
            <PanelHead
              title={dataset.filename}
              description={`Nhập lúc ${new Date(dataset.importedAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })} · ${dataset.importedBy}`}
              action={<Badge status="neutral">Dữ liệu từ Excel</Badge>}
            />
            <div className="availability-toolbar">
              <label className="availability-search">
                <Search size={17} />
                <input
                  aria-label="Tìm trong lịch rảnh"
                  placeholder="Tìm tên, khung giờ, tuần học…"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(0);
                  }}
                />
              </label>
              <select
                aria-label="Lọc theo thứ"
                value={day}
                onChange={(e) => {
                  setDay(e.target.value);
                  setPage(0);
                }}
              >
                <option value="all">Tất cả các thứ</option>
                {[...new Set(rows.map((r) => r.day))]
                  .sort((a, b) => a.localeCompare(b, "vi", { numeric: true }))
                  .map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
              </select>
            </div>
            {filtered.length ? (
              <DetailTable
                rows={filtered.slice(current * 25, (current + 1) * 25)}
                memberLinks={dataset.memberLinks}
              />
            ) : (
              <Empty title="Không có dòng phù hợp">
                Thử đổi từ khóa hoặc bộ lọc
              </Empty>
            )}
            <div className="table-footer">
              <span>
                {filtered.length
                  ? `${current * 25 + 1}–${Math.min((current + 1) * 25, filtered.length)} / ${filtered.length} dòng`
                  : "0 dòng"}
              </span>
              <div className="availability-pagination">
                <button
                  className="icon-button"
                  aria-label="Trang trước lịch rảnh"
                  disabled={!current}
                  onClick={() => setPage(current - 1)}
                >
                  <ChevronLeft size={17} />
                </button>
                <span>
                  {current + 1}/{lastPage + 1}
                </span>
                <button
                  className="icon-button"
                  aria-label="Trang sau lịch rảnh"
                  disabled={current === lastPage}
                  onClick={() => setPage(current + 1)}
                >
                  <ChevronRight size={17} />
                </button>
              </div>
            </div>
          </section>
        </>
      )}
    </>
  );
}
