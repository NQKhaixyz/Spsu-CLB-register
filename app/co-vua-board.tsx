"use client";

import type { Chess, Color, PieceSymbol, Square } from "chess.js";
import { useRef, useState } from "react";
import { chessMoveFrom, type ChessMove } from "../lib/co-vua";
import { Dialog } from "./ui";

const files = "abcdefgh";
const ranks = "87654321";
const pieces: Record<PieceSymbol, { symbol: string; name: string }> = {
  p: { symbol: "♟", name: "Tốt" },
  n: { symbol: "♞", name: "Mã" },
  b: { symbol: "♝", name: "Tượng" },
  r: { symbol: "♜", name: "Xe" },
  q: { symbol: "♛", name: "Hậu" },
  k: { symbol: "♚", name: "Vua" },
};

export const chessColorName = (color: Color) => color === "w" ? "Trắng" : "Đen";

export function ChessPiece({ type, color }: { type: PieceSymbol; color: Color }) {
  return <span className="chess-piece" data-color={color} aria-hidden="true">{pieces[type].symbol}{"\uFE0E"}</span>;
}

export default function ChessBoard({ position, orientation, canMove, ply, lastMove, onMove }: {
  position: Chess;
  orientation: Color;
  canMove: boolean;
  ply: number;
  lastMove?: ChessMove;
  onMove: (move: ChessMove) => void;
}) {
  const board = useRef<HTMLDivElement>(null);
  const [focusSquare, setFocusSquare] = useState<Square>(orientation === "w" ? "e2" : "e7");
  const [selection, setSelection] = useState<{ square: Square; ply: number }>();
  const [promotion, setPromotion] = useState<{ choices: ChessMove[]; ply: number }>();
  const selected = canMove && selection?.ply === ply ? selection.square : undefined;
  const legal = selected ? position.moves({ square: selected, verbose: true }) : [];
  const choices = canMove && promotion?.ply === ply ? promotion.choices : undefined;
  const turn = position.turn();
  const inCheck = position.inCheck();
  const fileOrder = orientation === "w" ? [...files] : [...files].reverse();
  const rankOrder = orientation === "w" ? [...ranks] : [...ranks].reverse();

  function play(move: ChessMove) {
    setSelection(undefined);
    setPromotion(undefined);
    onMove(move);
  }

  function select(square: Square) {
    if (!canMove || choices) return;
    const moves = legal.filter(move => move.to === square);
    if (moves.length > 1) setPromotion({ choices: moves.map(chessMoveFrom), ply });
    else if (moves.length === 1) play(chessMoveFrom(moves[0]));
    else setSelection(position.get(square)?.color === turn && selected !== square ? { square, ply } : undefined);
  }

  return <>
    <div ref={board} className="chess-board" role="group" aria-label={`Bàn cờ vua · Quân ${chessColorName(orientation)} ở dưới`}
      onKeyDown={event => {
        if (event.key === "Escape") setSelection(undefined);
        const delta = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[event.key];
        if (!delta) return;
        event.preventDefault();
        const file = fileOrder.indexOf(focusSquare[0]) + delta[0];
        const rank = rankOrder.indexOf(focusSquare[1]) + delta[1];
        if (fileOrder[file] && rankOrder[rank]) {
          const id = fileOrder[file] + rankOrder[rank];
          board.current?.querySelector<HTMLButtonElement>(`[data-square="${id}"]`)?.focus();
        }
      }}>
      {rankOrder.flatMap((rank, row) => fileOrder.map((file, column) => {
        const square = (file + rank) as Square;
        const piece = position.get(square);
        const target = legal.find(move => move.to === square);
        const checked = inCheck && piece?.type === "k" && piece.color === turn;
        const hint = target ? target.captured ? " · Có thể bắt quân" : " · Nước đi hợp lệ" : "";
        return <button key={square} type="button" className="chess-square"
          data-square={square} data-dark={(row + column) % 2 !== 0 || undefined}
          data-last={lastMove?.from === square || lastMove?.to === square || undefined}
          data-check={checked || undefined}
          data-target={target ? target.captured ? "capture" : "move" : undefined}
          aria-label={`${square}${piece ? ` · ${pieces[piece.type].name} ${chessColorName(piece.color).toLowerCase()}` : ""}${hint}`}
          aria-pressed={selected === square} aria-disabled={!canMove}
          tabIndex={focusSquare === square ? 0 : -1}
          onFocus={() => setFocusSquare(square)} onClick={() => select(square)}>
          {column === 0 && <span className="chess-rank" aria-hidden="true">{rank}</span>}
          {row === 7 && <span className="chess-file" aria-hidden="true">{file}</span>}
          {piece && <ChessPiece type={piece.type} color={piece.color} />}
        </button>;
      }))}
    </div>
    {choices && <Dialog title="Phong cấp tốt" description="Chọn quân thay cho tốt" onClose={() => setPromotion(undefined)}>
      <div className="chess-promotion">
        {choices.map(move => {
          const type = move.promotion!;
          return <button type="button" className="btn secondary" key={type} onClick={() => play(move)}>
            <ChessPiece type={type} color={turn} />{pieces[type].name}
          </button>;
        })}
      </div>
    </Dialog>}
  </>;
}
