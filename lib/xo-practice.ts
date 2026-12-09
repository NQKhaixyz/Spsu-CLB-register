import { secureGameIndex } from "./game-random";
import { xoBoard, xoWinningLine, XO_BOARD_SIZE, type Mark } from "./games";

export function xoPracticeBotMove(moves: readonly number[], draw = secureGameIndex) {
  const size = XO_BOARD_SIZE;
  const board = xoBoard(moves, size);
  const cells = board.flatMap((mark, cell) => mark ? [] : [cell]);
  const wins = (mark: Mark) => cells.find(cell => {
    board[cell] = mark;
    const won = !!xoWinningLine(board, size, cell);
    board[cell] = null;
    return won;
  });
  const immediate = wins("O") ?? wins("X");
  if (immediate !== undefined || !cells.length) return immediate;

  const last = moves.at(-1);
  if (last === undefined) return Math.floor(size / 2) * (size + 1);
  const row = Math.floor(last / size);
  const column = last % size;
  const near = cells.filter(cell => Math.abs(Math.floor(cell / size) - row) <= 2 && Math.abs(cell % size - column) <= 2);
  const options = near.length ? near : cells;
  return options[draw(options.length)];
}
