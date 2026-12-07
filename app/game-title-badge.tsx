import { gameTitles, type GameTitleId } from "../lib/game-titles";

export function GameTitleBadge({ id }: { id?: GameTitleId }) {
  const title = gameTitles.find(item => item.id === id);
  return title ? <small className="credits-game-title"><span aria-hidden="true">{title.icon}</span> {title.name}</small> : null;
}
