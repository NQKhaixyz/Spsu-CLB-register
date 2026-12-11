"use client";

import { Lightbulb, RotateCcw, Shuffle } from "lucide-react";
import { useState, type CSSProperties } from "react";
import {
  findForestHint, findForestLink, forestColumns, forestPairsInfo, forestRows, forestTiles, newForestBoard,
  shuffleForestBoard, type ForestBoard, type ForestPoint,
} from "../lib/forest-pairs";
import { Button } from "./ui";

const columns = forestColumns + 2;
const rows = forestRows + 2;
const pairCount = forestColumns * forestRows / 2;
const startNote = "Chọn hai ô có cùng hình.";

function ForestLink({ points }: { points: ForestPoint[] }) {
  return <div className="forest-link" aria-hidden="true">
    {points.slice(1).map((to, index) => {
      const from = points[index];
      return <i key={index} data-vertical={from.x === to.x} style={{
        left: `${100 * (Math.min(from.x, to.x) + 1.5) / columns}%`,
        top: `${100 * (Math.min(from.y, to.y) + 1.5) / rows}%`,
        "--forest-link-length": from.x === to.x ? `${100 * Math.abs(to.y - from.y) / rows}%` : `${100 * Math.abs(to.x - from.x) / columns}%`,
      } as CSSProperties} />;
    })}
  </div>;
}

export default function ForestPairs() {
  const [board, setBoard] = useState(newForestBoard);
  const [selected, setSelected] = useState<number>();
  const [hint, setHint] = useState<readonly [number, number]>();
  const [path, setPath] = useState<ForestPoint[]>();
  const [note, setNote] = useState(startNote);
  const matched = pairCount - board.filter(Boolean).length / 2;
  const finished = matched === pairCount;

  function showBoard(next: ForestBoard, message: string) {
    setBoard(next);
    setSelected(undefined);
    setHint(undefined);
    setPath(undefined);
    setNote(message);
  }

  function choose(index: number) {
    const tile = board[index];
    if (!tile) return;
    setPath(undefined);
    if (selected === undefined || selected === index) {
      setSelected(selected === index ? undefined : index);
      setNote(selected === index ? startNote : `Tìm ô ${forestTiles[tile].label.toLowerCase()} còn lại.`);
      return;
    }
    const route = findForestLink(board, selected, index);
    if (!route) {
      setSelected(index);
      setNote(board[selected] === tile ? "Đường nối đang bị chặn." : "Hai ô khác hình. Chọn thêm một ô giống ô đang sáng.");
      return;
    }
    const next = [...board];
    next[selected] = next[index] = null;
    setBoard(next);
    setSelected(undefined);
    setHint(undefined);
    setPath(route);
    setNote(matched + 1 === pairCount ? "Bạn đã nối hết các cặp!" : findForestHint(next) ? "Đã nối một cặp." : "Hết nước nối. Xáo ô để chơi tiếp.");
  }

  function showHint() {
    const nextHint = findForestHint(board);
    setSelected(undefined);
    setPath(undefined);
    setHint(nextHint);
    setNote(nextHint ? "Hai ô viền vàng có thể nối với nhau." : "Hết nước nối. Xáo ô để chơi tiếp.");
  }

  return <section className="forest-pairs" aria-labelledby="forest-title">
    <header className="forest-hero">
      <div className="forest-hero-copy">
        <h1 id="forest-title">{forestPairsInfo.title}</h1>
        <p>{forestPairsInfo.description}</p>
      </div>
      <div className="forest-cover" aria-hidden="true" style={{ backgroundImage: `url(${forestPairsInfo.cover})` }} />
    </header>

    <div className="forest-play">
      <div className="forest-controls">
        <h2>{matched}/{pairCount} cặp</h2>
        <div role="group" aria-label="Thao tác với bàn chơi">
          <Button variant="secondary" disabled={finished} onClick={showHint}><Lightbulb size={16} aria-hidden="true" /> Gợi ý</Button>
          <Button variant="secondary" disabled={finished} onClick={() => showBoard(shuffleForestBoard(board), "Đã xáo các ô còn lại.")}>
            <Shuffle size={16} aria-hidden="true" /> Xáo ô
          </Button>
          <Button variant={finished ? "primary" : "secondary"} onClick={() => showBoard(newForestBoard(), startNote)}>
            <RotateCcw size={16} aria-hidden="true" /> Chơi lại
          </Button>
        </div>
      </div>
      <p className="forest-note" role="status">{note}</p>
      <div className="forest-board" role="group" aria-label="Bàn nối cặp"
        style={{ "--forest-columns": columns, "--forest-rows": rows } as CSSProperties}>
        {board.map((tile, index) => {
          if (!tile) return null;
          const column = index % forestColumns + 1;
          const row = Math.floor(index / forestColumns) + 1;
          return <button key={index} type="button" className="forest-tile" aria-pressed={selected === index}
            aria-label={`${forestTiles[tile].label}, hàng ${row} cột ${column}`} data-hint={hint?.includes(index) || undefined}
            data-tile={tile} style={{ gridColumn: column + 1, gridRow: row + 1 }} onClick={() => choose(index)}>
            <span aria-hidden="true">{forestTiles[tile].icon}</span>
          </button>;
        })}
        {path && <ForestLink key={matched} points={path} />}
      </div>
      <details className="forest-rules">
        <summary>Cách chơi</summary>
        <p>Nối hai ô giống nhau qua khoảng trống hoặc mép ngoài bàn. Đường nối được rẽ tối đa hai lần. Xáo ô khi hết nước đi.</p>
      </details>
    </div>
  </section>;
}
