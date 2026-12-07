"use client";

import { ArrowDown, ArrowUp, Check } from "lucide-react";
import { useState } from "react";
import { sidebarTabLabels, type SidebarTab } from "../lib/workspace-navigation";
import { Button, PanelHead } from "./ui";

export function TeamSidebarSettings({ order, busy, onSave }: {
  order: SidebarTab[];
  busy: boolean;
  onSave: (order: SidebarTab[]) => Promise<boolean>;
}) {
  return <section className="panel settings-card">
    <PanelHead title="Thứ tự các tab" description="Áp dụng cho mọi tài khoản trong Đội" />
    <ItemOrderForm order={order} labels={sidebarTabLabels} busy={busy} onSave={onSave} />
  </section>;
}

export function ItemOrderForm<Item extends string>({ order, labels, busy, onSave }: {
  order: Item[];
  labels: Record<Item, string>;
  busy: boolean;
  onSave: (order: Item[]) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState(order);
  const changed = draft.some((tab, index) => tab !== order[index]);

  function move(index: number, nextIndex: number) {
    const next = [...draft];
    [next[index], next[nextIndex]] = [next[nextIndex], next[index]];
    setDraft(next);
  }

  return <form className="item-order-form" onSubmit={event => {
      event.preventDefault();
      if (changed && !busy) void onSave(draft);
    }}>
      <ol className="item-order-list" role="list">
        {draft.map((tab, index) => <li key={tab}>
          <span>{labels[tab]}</span>
          <Button variant="secondary" disabled={busy || index === 0}
            aria-label={`Đưa ${labels[tab]} lên`} onClick={() => move(index, index - 1)}>
            <ArrowUp size={16} aria-hidden="true" />
          </Button>
          <Button variant="secondary" disabled={busy || index === draft.length - 1}
            aria-label={`Đưa ${labels[tab]} xuống`} onClick={() => move(index, index + 1)}>
            <ArrowDown size={16} aria-hidden="true" />
          </Button>
        </li>)}
      </ol>
      <Button type="submit" disabled={busy || !changed}><Check size={16} aria-hidden="true" /> Lưu thứ tự</Button>
    </form>;
}
