import assert from "node:assert/strict";
import test from "node:test";
import { findForestHint, findForestLink, forestColumns, forestRows, forestTiles, newForestBoard, shuffleForestBoard,
  type ForestBoard } from "../lib/forest-pairs";

const emptyBoard = () => Array<ForestBoard[number]>(forestColumns * forestRows).fill(null);
const indexAt = (x: number, y: number) => x + y * forestColumns;

test("Nối Cặp Rừng Nhỏ allows straight links, corners and two turns at the outer edge", () => {
  const board = emptyBoard();
  board[0] = board[2] = "squirrel";
  assert.deepEqual(findForestLink(board, 0, 2), [{ x: 0, y: 0 }, { x: 2, y: 0 }]);
  board[1] = "mushroom";
  assert.equal(findForestLink(board, 0, 0), undefined);
  assert.equal(findForestLink(board, 0, 1), undefined);
  assert.deepEqual(findForestLink(board, 0, 2), [{ x: 0, y: 0 }, { x: 0, y: -1 }, { x: 2, y: -1 }, { x: 2, y: 0 }]);

  const first = indexAt(3, 3);
  const second = indexAt(4, 4);
  board[first] = board[second] = "leaf";
  assert.deepEqual(findForestLink(board, first, second), [{ x: 3, y: 3 }, { x: 3, y: 4 }, { x: 4, y: 4 }]);
  for (const neighbor of [indexAt(3, 2), indexAt(2, 3), indexAt(4, 3), indexAt(3, 4)]) board[neighbor] = "frog";
  assert.equal(findForestLink(board, first, second), undefined);
});

test("New boards contain 24 pairs and reshuffling keeps cleared locations and makes the remaining pairs solvable", () => {
  for (let game = 0; game < 8; game++) {
    const board = newForestBoard();
    assert.equal(board.length, forestColumns * forestRows);
    for (const tile of Object.keys(forestTiles)) assert.equal(board.filter(value => value === tile).length, 4);
    const hint = findForestHint(board);
    assert.ok(hint && findForestLink(board, ...hint));
  }

  const board = emptyBoard();
  board[0] = board[4] = "turtle";
  board[1] = board[7] = "bee";
  board[12] = board[13] = "log";
  board[17] = board[18] = "berry";
  board[24] = board[25] = "hedgehog";
  const shuffled = [...shuffleForestBoard(board)];
  assert.deepEqual(shuffled.map(Boolean), board.map(Boolean));
  assert.deepEqual([...shuffled].sort(), [...board].sort());
  for (let pair = 0; pair < 5; pair++) {
    const hint = findForestHint(shuffled);
    assert.ok(hint && findForestLink(shuffled, ...hint));
    const [first, second] = hint;
    shuffled[first] = shuffled[second] = null;
  }
  assert.equal(findForestHint(shuffled), undefined);
});
