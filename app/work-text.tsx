"use client";

import { Fragment, lazy, Suspense } from "react";
import { workTextRuns, type WorkTextValue } from "../lib/work-emphasis";

export function WorkText({ text, emphasis }: WorkTextValue) {
  if (!emphasis?.length) return text;
  return <span className="work-styled-text">{workTextRuns(text, emphasis).map((run, i) => {
    const value = run.style === "italic" || run.style === "both" ? <em>{run.text}</em> : run.text;
    return run.style === "bold" || run.style === "both"
      ? <strong key={i}>{value}</strong> : <Fragment key={i}>{value}</Fragment>;
  })}</span>;
}

const Editor = lazy(() => import("./work-emphasis-editor"));
export type WorkEditorProps = {
  label: string;
  value: WorkTextValue;
  limit: number;
  required?: boolean;
  busy: boolean;
  compact?: boolean;
  onChange: (value: WorkTextValue) => void;
};
export function WorkTextField(props: WorkEditorProps) {
  return <Suspense fallback={<div className="field" aria-busy="true"><span>{props.label}</span>
    <div className="work-editable"><WorkText {...props.value} /></div></div>}>
    <Editor {...props} />
  </Suspense>;
}
