"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Club } from "../lib/club";
import { displayMessage } from "../lib/display-message";
import { MemberName } from "./member-identity";
import { Dialog, Field } from "./ui";

const pageSize = 20;
const timestamp = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short", timeStyle: "medium", timeZone: "Asia/Ho_Chi_Minh",
});
const searchKey = (value: string) => value.toLocaleLowerCase("vi").normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d").trim();

export function ActivityHistoryList({ entries, empty = "Chưa có lịch sử thao tác" }: { entries: Club["logs"]; empty?: string }) {
  return <div className="audit-list">
    {entries.map((entry, index) => <div key={`${entry.at}-${entry.actorId ?? entry.actor}-${index}`}>
      <span className="audit-dot" aria-hidden="true" />
      <p>
        <strong>{displayMessage(entry.text)}</strong>
        <small><MemberName memberId={entry.actorId} name={entry.actor} /> · <time dateTime={entry.at}>
          {Number.isFinite(Date.parse(entry.at)) ? timestamp.format(new Date(entry.at)) : entry.at}
        </time></small>
      </p>
    </div>)}
    {entries.length === 0 && <p className="muted">{empty}</p>}
  </div>;
}

export function ActivityHistory({ entries, onClose }: { entries: Club["logs"]; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const key = searchKey(query);
  const matches = key ? entries.filter(entry => searchKey(`${entry.actor} ${displayMessage(entry.text)}`).includes(key)) : entries;
  const lastPage = Math.max(0, Math.ceil(matches.length / pageSize) - 1);
  const currentPage = Math.min(page, lastPage);
  const start = currentPage * pageSize;
  const end = Math.min(start + pageSize, matches.length);
  return <Dialog title="Lịch sử thao tác" description={`${entries.length} thao tác đã lưu`} onClose={onClose}
    wide className="activity-history-dialog">
    <Field label="Tìm theo người thao tác hoặc nội dung">
      <input type="search" value={query} onChange={event => { setQuery(event.currentTarget.value); setPage(0); }} />
    </Field>
    <ActivityHistoryList entries={matches.slice(start, end)} empty={key ? "Không tìm thấy thao tác phù hợp" : undefined} />
    {matches.length > 0 && <div className="table-footer">
      <span role="status" aria-live="polite">Hiển thị {start + 1}–{end} / {matches.length}</span>
      {lastPage > 0 && <div className="pagination">
        <button type="button" aria-label="Trang trước" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
        <span aria-label={`Trang ${currentPage + 1} trên ${lastPage + 1}`}>{currentPage + 1}</span>
        <button type="button" aria-label="Trang sau" disabled={currentPage === lastPage} onClick={() => setPage(currentPage + 1)}>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>}
    </div>}
  </Dialog>;
}
