import { pastedMarkdownEmphasis } from "../lib/bulletin-format";
import type { BulletinBody } from "../lib/bulletin";
import { bulletinRichText } from "../lib/bulletin-rich";
import { BulletinText } from "./bulletin-text";

function isDivider(line: string) {
  const dashes = line.replace(/\s/g, "");
  return /^-{3,}$/.test(dashes) || (/^[-–—]{2,}$/.test(dashes) && /[–—]/.test(dashes));
}

function divide<T>(items: T[], divider: (item: T) => boolean) {
  const blocks: (T[] | null)[] = [];
  let start = 0;
  items.forEach((item, index) => {
    if (!divider(item)) return;
    if (start < index) blocks.push(items.slice(start, index));
    blocks.push(null);
    start = index + 1;
  });
  if (start < items.length) blocks.push(items.slice(start));
  return blocks;
}

export function EventDescription({ content, contentFormat, richContent }: BulletinBody) {
  if (richContent) return <div className="event-description">
    {divide(richContent.content, node => node.type === "paragraph" && isDivider(bulletinRichText(node))).map((block, index) =>
      block ? <BulletinText key={index} content="" richContent={{ type: "doc", content: block }} /> : <hr key={index} />,
    )}
  </div>;

  const lines = content.split(/\r?\n/);
  return <div className="event-description">
    {divide(lines, isDivider).map((block, index) => {
      if (block === null) return <hr key={index} />;
      const source = block.join("\n");
      const imported = contentFormat ? undefined : pastedMarkdownEmphasis(source);
      return <div key={index}><BulletinText content={imported ?? source} contentFormat={imported ? "emphasis" : contentFormat} /></div>;
    })}
  </div>;
}
