"use client";

import { ListOrdered } from "lucide-react";
import { useState } from "react";
import { ItemOrderForm } from "./team-sidebar-settings";
import { Button, Dialog } from "./ui";

export type ScoreColumnOrderProps = {
  columnOrder?: readonly string[];
  orderBusy?: boolean;
  onColumnOrderChange?: (order: string[]) => Promise<boolean>;
};

export function ScoreColumnOrderButton({ columns, busy = false, onSave }: {
  columns: { key: string; label: string }[];
  busy?: boolean;
  onSave: (order: string[]) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  return <>
    <Button variant="secondary" disabled={busy} onClick={() => setOpen(true)}>
      <ListOrdered size={16} aria-hidden="true" /> Thứ tự cột
    </Button>
    {open && <Dialog title="Thứ tự cột điểm" description="Áp dụng cho bảng điểm của toàn Đội."
      busy={busy} onClose={() => setOpen(false)} className="item-order-dialog" portal>
      <ItemOrderForm order={columns.map(column => column.key)}
        labels={Object.fromEntries(columns.map(column => [column.key, column.label]))}
        busy={busy} onSave={async order => {
          const saved = await onSave(order);
          if (saved) setOpen(false);
          return saved;
        }} />
    </Dialog>}
  </>;
}
