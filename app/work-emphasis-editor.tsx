"use client";

import { Extension, type JSONContent } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { Plugin } from "@tiptap/pm/state";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Bold, Italic } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { appendEmphasis, workTextRuns, type WorkEmphasis, type WorkTextValue } from "../lib/work-emphasis";
import type { WorkEditorProps } from "./work-text";

const emphasisKit = StarterKit.configure({
  blockquote: false, bulletList: false, code: false, codeBlock: false, dropcursor: false, gapcursor: false,
  heading: false, horizontalRule: false, link: false, listItem: false, listKeymap: false, orderedList: false,
  strike: false, underline: false, trailingNode: false,
});

function initialDocument({ text, emphasis }: WorkTextValue): JSONContent {
  const content: JSONContent[][] = [[]];
  for (const run of workTextRuns(text, emphasis)) {
    const marks = [];
    if (run.style === "bold" || run.style === "both") marks.push({ type: "bold" });
    if (run.style === "italic" || run.style === "both") marks.push({ type: "italic" });
    for (const [i, line] of run.text.split("\n").entries()) {
      if (i) content.push([]);
      if (line) content[content.length - 1].push({ type: "text", text: line, marks });
    }
  }
  return { type: "doc", content: content.map(nodes => ({ type: "paragraph", content: nodes })) };
}

function readDocument(doc: Node): WorkTextValue {
  let text = "";
  const emphasis: WorkEmphasis = [];
  doc.forEach((block, _offset, index) => {
    if (index) text += "\n";
    block.forEach(node => {
      const from = text.length;
      text += node.text ?? "\n";
      const bold = node.marks.some(mark => mark.type.name === "bold");
      const italic = node.marks.some(mark => mark.type.name === "italic");
      if (bold || italic) appendEmphasis(emphasis, from, text.length, bold && italic ? "both" : bold ? "bold" : "italic");
    });
  });
  return { text, emphasis: emphasis.length ? emphasis : undefined };
}

export default function WorkEmphasisEditor({ label, value, limit, required, compact, busy, onChange }: WorkEditorProps) {
  const [initial] = useState(() => initialDocument(value));
  const [tooLong, setTooLong] = useState(false);
  const extensions = useMemo(() => [emphasisKit, Extension.create({
    name: "workTextLimit",
    addProseMirrorPlugins: () => [new Plugin({
      filterTransaction(tr) {
        if (!tr.docChanged) return true;
        const fits = tr.doc.textBetween(0, tr.doc.content.size, "\n", "\n").length <= limit;
        setTooLong(!fits);
        return fits;
      },
    })],
  })], [limit]);
  const editor = useEditor({
    extensions, content: initial, immediatelyRender: false, shouldRerenderOnTransaction: false,
    editable: !busy,
    editorProps: { attributes: { class: "work-editable", role: "textbox", "aria-label": label,
      "aria-multiline": "true", "aria-required": String(!!required) } },
    onUpdate: ({ editor }) => onChange(readDocument(editor.state.doc)),
  });
  useEffect(() => { editor?.setEditable(!busy, false); }, [editor, busy]);
  const marks = useEditorState({ editor, selector: ({ editor }) => ({
    bold: !!editor?.isActive("bold"), italic: !!editor?.isActive("italic"),
  }) });

  return <div className={"work-emphasis-field" + (compact ? " compact" : "")}>
    <div className="work-emphasis-label"><span>{label}</span>
      <div role="group" aria-label={`Định dạng ${label.toLowerCase()}`}>
        <button type="button" className="bulletin-rich-tool" title="Bôi đậm (Ctrl+B / ⌘B)" aria-label="Bôi đậm"
          aria-pressed={!!marks?.bold} disabled={busy || !editor} onMouseDown={event => event.preventDefault()}
          onClick={() => editor?.chain().focus().toggleBold().run()}><Bold size={16} aria-hidden="true" /></button>
        <button type="button" className="bulletin-rich-tool" title="In nghiêng (Ctrl+I / ⌘I)" aria-label="In nghiêng"
          aria-pressed={!!marks?.italic} disabled={busy || !editor} onMouseDown={event => event.preventDefault()}
          onClick={() => editor?.chain().focus().toggleItalic().run()}><Italic size={16} aria-hidden="true" /></button>
      </div>
    </div>
    <EditorContent editor={editor} />
    {tooLong && <small role="alert" className="form-error">Nội dung tối đa {limit} ký tự</small>}
  </div>;
}
