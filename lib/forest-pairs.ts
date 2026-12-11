export const forestPairsInfo = {
  title: "Nối Cặp Rừng Nhỏ",
  description: "Ghép các ô giống nhau bằng đường nối vòng qua những khoảng trống.",
  cover: "/games/covers/noi-cap-rung-nho.webp",
} as const;

export const forestColumns = 6;
export const forestRows = 8;

export const forestTiles = {
  squirrel: { label: "Sóc", icon: "🐿️" },
  hedgehog: { label: "Nhím", icon: "🦔" },
  otter: { label: "Rái cá", icon: "🦦" },
  frog: { label: "Ếch", icon: "🐸" },
  turtle: { label: "Rùa", icon: "🐢" },
  bee: { label: "Ong", icon: "🐝" },
  butterfly: { label: "Bướm", icon: "🦋" },
  mushroom: { label: "Nấm", icon: "🍄" },
  flower: { label: "Hoa", icon: "🌼" },
  leaf: { label: "Lá", icon: "🍃" },
  berry: { label: "Quả mọng", icon: "🫐" },
  log: { label: "Khúc gỗ", icon: "🪵" },
} as const;

type ForestTile = keyof typeof forestTiles;
export type ForestBoard = readonly (ForestTile | null)[];
export type ForestPoint = { x: number; y: number };

const tileKinds = Object.keys(forestTiles) as ForestTile[];
const pointAt = (index: number): ForestPoint => ({ x: index % forestColumns, y: Math.floor(index / forestColumns) });

function isEmpty(board: ForestBoard, { x, y }: ForestPoint) {
  return x < 0 || x >= forestColumns || y < 0 || y >= forestRows || !board[y * forestColumns + x];
}

function clearLine(board: ForestBoard, from: ForestPoint, to: ForestPoint) {
  if (from.x !== to.x && from.y !== to.y) return false;
  const dx = Math.sign(to.x - from.x);
  const dy = Math.sign(to.y - from.y);
  const distance = Math.abs(to.x - from.x) + Math.abs(to.y - from.y);
  for (let step = 1; step < distance; step++) {
    if (!isEmpty(board, { x: from.x + step * dx, y: from.y + step * dy })) return false;
  }
  return true;
}

function findRoute(board: ForestBoard, first: number, second: number): ForestPoint[] | undefined {
  const from = pointAt(first);
  const to = pointAt(second);
  if (clearLine(board, from, to)) return [from, to];

  if (from.x !== to.x && from.y !== to.y) {
    for (const bend of [{ x: from.x, y: to.y }, { x: to.x, y: from.y }]) {
      if (isEmpty(board, bend) && clearLine(board, from, bend) && clearLine(board, bend, to)) return [from, bend, to];
    }
  }

  if (from.y !== to.y) {
    for (let x = -1; x <= forestColumns; x++) {
      if (x === from.x || x === to.x) continue;
      const firstBend = { x, y: from.y };
      const secondBend = { x, y: to.y };
      if (isEmpty(board, firstBend) && isEmpty(board, secondBend) && clearLine(board, from, firstBend) &&
        clearLine(board, firstBend, secondBend) && clearLine(board, secondBend, to)) return [from, firstBend, secondBend, to];
    }
  }
  if (from.x !== to.x) {
    for (let y = -1; y <= forestRows; y++) {
      if (y === from.y || y === to.y) continue;
      const firstBend = { x: from.x, y };
      const secondBend = { x: to.x, y };
      if (isEmpty(board, firstBend) && isEmpty(board, secondBend) && clearLine(board, from, firstBend) &&
        clearLine(board, firstBend, secondBend) && clearLine(board, secondBend, to)) return [from, firstBend, secondBend, to];
    }
  }
}

export function findForestLink(board: ForestBoard, first: number, second: number) {
  if (first === second || !board[first] || board[first] !== board[second]) return;
  return findRoute(board, first, second);
}

export function findForestHint(board: ForestBoard): readonly [number, number] | undefined {
  for (let first = 0; first < board.length; first++) {
    if (!board[first]) continue;
    for (let second = first + 1; second < board.length; second++) {
      if (findForestLink(board, first, second)) return [first, second];
    }
  }
}

function shuffle<T>(values: T[]) {
  for (let index = values.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [values[index], values[other]] = [values[other], values[index]];
  }
  return values;
}

export function shuffleForestBoard(board: ForestBoard): ForestBoard {
  const available = [...board];
  const shuffled: (ForestTile | null)[] = board.map(() => null);
  const positions = shuffle(board.flatMap((tile, index) => tile ? [index] : []));
  const tilePairs = shuffle(tileKinds.flatMap(tile =>
    Array.from({ length: board.filter(value => value === tile).length / 2 }, () => tile)));

  // Place pairs in a legal clearing order on the current shape, including its holes.
  // A tile links to the closest tile in its row, or via the left border to another row.
  for (const tile of tilePairs) {
    const first = positions.pop()!;
    const match = positions.findIndex(second => findRoute(available, first, second));
    const [second] = positions.splice(match, 1);
    shuffled[first] = shuffled[second] = tile;
    available[first] = available[second] = null;
  }
  return shuffled;
}

export function newForestBoard() {
  return shuffleForestBoard(tileKinds.flatMap(tile => [tile, tile, tile, tile]));
}
