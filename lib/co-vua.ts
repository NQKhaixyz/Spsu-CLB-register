import { Chess, type Color, type Move, type PieceSymbol, type Square } from "chess.js";

export const chessPromotions = ["q", "r", "b", "n"] as const;
type ChessPromotion = typeof chessPromotions[number];

export type ChessMove = { from: Square; to: Square; promotion?: ChessPromotion };
export type ChessResult =
  | { reason: "checkmate" | "resigned"; winner: Color }
  | { reason: "stalemate" | "material" | "repetition" | "fifty" | "agreement" | "unavailable"; winner: null };

export const oppositeChessColor = (color: Color): Color => color === "w" ? "b" : "w";

export function chessMoveFrom({ from, to, promotion }: Move): ChessMove {
  return { from, to, ...(promotion && { promotion: promotion as ChessPromotion }) };
}

export function chessPosition(moves: readonly ChessMove[]) {
  const position = new Chess();
  for (const move of moves) position.move(move);
  return position;
}

export function chessResult(position: Chess): ChessResult | undefined {
  if (position.isCheckmate()) return { reason: "checkmate", winner: oppositeChessColor(position.turn()) };
  if (position.isStalemate()) return { reason: "stalemate", winner: null };
  if (position.isInsufficientMaterial()) return { reason: "material", winner: null };
  if (position.isThreefoldRepetition()) return { reason: "repetition", winner: null };
  if (position.isDrawByFiftyMoves()) return { reason: "fifty", winner: null };
}

const pieceValue: Record<PieceSymbol, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
const mateScore = 100_000;

function evaluateChessPosition(position: Chess, color: Color) {
  let score = 0;
  position.board().forEach((rank, row) => rank.forEach((piece, column) => {
    if (!piece) return;
    const centrality = 7 - Math.abs(row - 3.5) - Math.abs(column - 3.5);
    const advance = piece.color === "w" ? 6 - row : row - 1;
    const activity = piece.type === "p" ? 5 * advance + 2 * centrality
      : piece.type === "n" || piece.type === "b" ? 7 * centrality : 0;
    score += (piece.color === color ? 1 : -1) * (pieceValue[piece.type] + activity);
  }));
  return score;
}

export function chooseChessBotMove(position: Chess): ChessMove | undefined {
  if (chessResult(position)) return;
  const search = new Chess(position.fen());
  const color = search.turn();
  let bestMove: ChessMove | undefined;
  let bestScore = -Infinity;

  for (const candidate of search.moves()) {
    const move = search.move(candidate);
    if (candidate.endsWith("#")) return chessMoveFrom(move);

    let score = 0;
    if (!search.isInsufficientMaterial() && !search.isDrawByFiftyMoves()) {
      const replies = search.moves();
      if (replies.length) score = Infinity;
      for (const reply of replies) {
        search.move(reply);
        const replyScore = reply.endsWith("#") ? -mateScore
          : search.isInsufficientMaterial() || search.isDrawByFiftyMoves() ? 0
          : evaluateChessPosition(search, color);
        search.undo();
        score = Math.min(score, replyScore);
        if (score <= bestScore) break;
      }
    }

    search.undo();
    if (score > bestScore) {
      bestMove = chessMoveFrom(move);
      bestScore = score;
    }
  }
  return bestMove;
}
