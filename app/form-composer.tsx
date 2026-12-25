"use client";

import { ArrowDown, ArrowLeft, ArrowUp, BookmarkPlus, Copy, Eye, ListPlus, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { addDays, meetingSlipPolicyApplies, uid, type Member, type Week } from "../lib/club";
import { type ClubFormView, type FormAudience } from "../lib/club-forms";
import type { SavedFormTemplate } from "../lib/form-templates";
import type { CommitteeKind } from "../lib/committees";
import { canReceiveWork, defaultsToMeetingAttendance, isMeetingAudience, meetingWorkRecipients } from "../lib/work-audience";
import {
  autoQuestionCount, formLimits, formQuestionSections, formQuestionTypes, hasOptions, parseFormQuestions, questionScore, questionType,
  formTypeLabel, type FormKind, type FormMode, type FormQuestion, type FormQuestionType,
} from "../lib/form-questions";
import { canChangeScoreThrough } from "../lib/score-deadlines";
import { parseAdvancedFormSettings, type AdvancedFormSettings } from "../lib/form-settings";
import { FormAnswerFields } from "./form-answer-fields";
import type { WorkTextValue } from "../lib/work-emphasis";
import { WorkText, WorkTextField } from "./work-text";
import { FormSettingsFields, readFormSettings } from "./form-settings-fields";
import { DateTimeInput } from "./time-input";
import { MeetingRecipientFields, WorkRecipientFields } from "./work-recipient-fields";
import { Button, Field, PanelHead } from "./ui";
import { workFileBytes, workFileUrl, workImageAccept, workUploadBytes } from "../lib/work-files";

export type FormAct = (action: string, data: Record<string, unknown>, message: string, close?: boolean,
  onError?: (message: string) => void, uploads?: readonly [string, File][]) => Promise<boolean>;
type Draft = FormQuestion & { id: string; answerLines?: string; newImage?: File };
const typeLabels: Record<FormQuestionType, string> = {
  choice: "Chọn một đáp án", multiple: "Chọn nhiều đáp án", text: "Văn bản",
  rating: "Đánh giá", date: "Ngày", ranking: "Xếp thứ tự", upload: "Tải tệp", likert: "Thang Likert",
};
const newQuestion = (type: FormQuestionType, mode: FormMode): Draft => ({
  id: uid(), type, prompt: "", options: hasOptions(type) ? ["", ""] : [], scale: type === "rating" ? 5 : undefined,
  score: mode === "quiz" ? type === "choice" || type === "multiple" ? "auto" : type === "text" || type === "upload" ? "manual" : undefined : undefined,
  ...(type === "likert" ? { statements: [""] } : {}),
  points: 1,
});
const withSection = (question: Draft, heading?: Draft): Draft => ({
  ...question, section: heading?.section, sectionDescription: heading?.sectionDescription,
});
const vnTime = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short", timeStyle: "short", hourCycle: "h23" });
const localTime = (value?: number) => value === undefined ? "" : vnTime.format(value).replace(" ", "T");

export function FormComposer({ members, weeks, selectedWeek, busy, existing, template, editTemplate = false, onClose, onAction }: {
  members: Member[];
  weeks: Week[];
  selectedWeek: string;
  busy: boolean;
  existing?: ClubFormView;
  template?: SavedFormTemplate;
  editTemplate?: boolean;
  onClose: () => void;
  onAction: FormAct;
}) {
  const [id] = useState(() => existing?.id ?? uid());
  const [formType, setFormType] = useState<FormMode | FormKind>(existing?.kind ?? existing?.mode ?? template?.kind ?? template?.mode ?? "quiz");
  const mode: FormMode = formType === "attendance" && existing?.kind === "attendance" ? existing.mode
    : formType === "survey" ? "survey" : "quiz";
  const attendanceType = formType === "attendance";
  const [selectedAudience, setAudience] = useState<FormAudience>(existing?.audience ?? (template ? "members" : "all"));
  const attendanceRoster = attendanceType && (!existing || existing.draft || existing.kind !== "attendance" || existing.audience === "meeting");
  const audience = attendanceRoster ? "meeting" : selectedAudience;
  const [title, setTitle] = useState(existing?.title ?? template?.title ?? "");
  const [description, setDescription] = useState<WorkTextValue>(() => ({ text: existing?.description ?? template?.description ?? "",
    emphasis: existing?.descriptionEmphasis ?? template?.descriptionEmphasis }));
  const [templateSave, setTemplateSave] = useState(() => ({
    id: editTemplate && template ? template.id : uid(), operationId: uid(),
    version: editTemplate ? template?.version ?? 0 : 0,
  }));
  const [picked, setPicked] = useState<string[]>(existing?.audience === "members" ? existing.recipients ?? [] : []);
  const [committees, setCommittees] = useState<CommitteeKind[]>(existing?.committees ?? []);
  const [kind, setKind] = useState<FormQuestionType>("choice");
  const [questions, setQuestions] = useState<Draft[]>(() => (existing?.questions ?? template?.questions)?.map(q => ({
    ...q, type: questionType(q), score: questionScore(q), points: q.points ?? 1, id: uid(),
    answerLines: q.acceptedAnswers?.join("\n"),
  })) ?? [newQuestion("choice", "quiz")]);
  const [error, setError] = useState("");
  const editor = useRef<HTMLFormElement>(null);
  const [preview, setPreview] = useState<{ questions: FormQuestion[]; settings?: AdvancedFormSettings; images: ReadonlyMap<number, string> }>();
  useEffect(() => () => { preview?.images.forEach(url => { if (url.startsWith("blob:")) URL.revokeObjectURL(url); }); }, [preview]);
  const [locked] = useState(() => !!existing?.questionsLocked || !!existing?.results?.length);
  const eligibleWeeks = weeks.filter(week => meetingSlipPolicyApplies(week.meetingDate) && !week.cancelled &&
    (existing?.attendance?.week === week.id || canChangeScoreThrough(addDays(week.id, 6)))).sort((a, b) => b.id.localeCompare(a.id));
  const [recipientWeek, setRecipientWeek] = useState(() => existing?.recipientWeek ?? existing?.attendance?.week ??
    weeks.find(week => week.id === selectedWeek && week.meetingDate && !week.cancelled)?.id ?? eligibleWeeks[0]?.id ?? "");
  const [attendanceEnabled, setAttendanceEnabled] = useState(!!existing?.attendance);
  const byMeeting = isMeetingAudience(audience);
  const meetingRecipients = byMeeting ? meetingWorkRecipients(members, weeks, audience, recipientWeek, existing) : undefined;
  const mayCreditMeeting = eligibleWeeks.some(week => week.id === recipientWeek);
  const mayLinkSubmittedForm = locked && !existing?.attendance && defaultsToMeetingAttendance(audience) &&
    existing?.settings?.recordName !== false && !existing?.settings?.practice && mayCreditMeeting;
  const chooseAttendance = mode === "quiz" && ((!locked && byMeeting) || mayLinkSubmittedForm);
  const useAttendance = (locked && !!existing?.attendance) || (chooseAttendance && mayCreditMeeting && (attendanceRoster || attendanceEnabled));
  const storedKind = attendanceType ? "attendance" : "";
  const change = (id: string, values: Partial<Draft>) =>
    setQuestions(items => items.map(q => q.id === id ? { ...q, ...values } : q));
  function move(index: number, direction: number) {
    setQuestions(items => {
      const moved = [...items];
      const other = index + direction;
      moved[index] = withSection(items[other], items[index]);
      moved[other] = withSection(items[index], items[other]);
      return moved;
    });
  }
  function removeQuestion(index: number) {
    setQuestions(items => {
      const next = items.filter((_, position) => position !== index);
      if (items[index].section !== undefined && next[index] && next[index].section === undefined)
        next[index] = withSection(next[index], items[index]);
      return next;
    });
  }
  const sections = formQuestionSections(questions);
  const showSections = sections.length > 1 || questions[0]?.section !== undefined;
  const count = mode === "quiz" ? autoQuestionCount(questions) : 0;
  const questionPayload = () => questions.map(({ newImage: _file, ...q }, index) => ({
    ...q, imageId: q.image?.id, acceptedAnswers: q.answerLines?.split("\n").map(value => value.trim()).filter(Boolean),
    section: q.section === undefined ? undefined : q.section.trim() || `Phần ${sections.findIndex(section => section.start === index) + 1}`,
  }));
  const validated = () => parseFormQuestions(questionPayload(), mode,
    new Map(questions.flatMap(q => q.image ? [[q.image.id, q.image] as const] : [])));

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const intent = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
    const draft = intent === "draft";
    setError("");
    try {
      const uploads = questions.flatMap((question, index): [string, File][] =>
        question.newImage ? [[`image-${index}`, question.newImage]] : []);
      if (uploads.some(([, file]) => file.size > workFileBytes) || uploads.reduce((total, [, file]) => total + file.size, 0) > workUploadBytes)
        throw new Error("Ảnh tối đa 8 MB mỗi tệp, tổng tối đa 24 MB");
      const settings = readFormSettings(fields, mode === "quiz", useAttendance);
      const showResults = fields.has("showResults");
      if (editTemplate || intent === "template") {
        if (!title.trim()) throw new Error("Nhập tiêu đề để lưu mẫu Form");
        const threshold = fields.get("threshold");
        const previousThreshold = existing?.attendance?.threshold ?? template?.threshold;
        const accepted = await onAction("saveFormTemplate", {
          ...templateSave, sourceFormId: existing?.id, sourceTemplateId: template?.id,
          title, description: description.text, descriptionEmphasis: description.emphasis, mode, kind: storedKind, questions: questionPayload(), settings, showResults,
          threshold: mode !== "quiz" ? undefined : threshold !== null && threshold !== "" ? Number(threshold)
            : previousThreshold !== undefined && previousThreshold <= count ? previousThreshold : undefined,
        }, editTemplate ? "Đã cập nhật mẫu Form" : "Đã lưu mẫu vào thư viện Form", false, setError, uploads);
        if (accepted) {
          if (editTemplate) onClose();
          else setTemplateSave(saved => ({ ...saved, operationId: uid(), version: saved.version + 1 }));
        }
        return;
      }
      if (!locked && byMeeting && !meetingRecipients) throw new Error("Chọn buổi họp đã đặt lịch và chưa hủy");
      const details = locked ? {
        questionWording: questions.map(({ prompt, promptEmphasis, options }) => ({ prompt, promptEmphasis, options })),
        ...(mayLinkSubmittedForm && useAttendance ? { useAttendance: true, threshold: Number(fields.get("threshold")) } : {}),
      } : {
        mode, kind: storedKind, audience, questions: draft ? questionPayload() : validated().map(q => ({ ...q, imageId: q.image?.id })),
        ...(audience === "members" ? { recipients: picked } : {}),
        ...(audience === "committees" ? { committees } : {}),
        ...(byMeeting ? { week: recipientWeek, useAttendance } : {}),
        ...(useAttendance ? { threshold: Number(fields.get("threshold")) } : {}),
      };
      const accepted = await onAction(existing ? "updateForm" : "publishForm", {
        id, title, description: description.text, descriptionEmphasis: description.emphasis, version: existing?.version ?? 0,
        opensAt: fields.get("opensAt"), endsAt: fields.get("endsAt"),
        showResults, draft, sourceTemplateId: template?.id, settings, ...details,
      }, draft ? "Đã lưu bản nháp" : existing && !existing.draft ? "Đã lưu Form" : "Đã đăng Form", false, setError, uploads);
      if (accepted) onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Kiểm tra lại nội dung Form.");
    }
  }
  return <section className="panel club-forms-panel work-editor">
    <div className="form-detail-header">
      <Button variant="secondary" disabled={busy} onClick={() => preview ? setPreview(undefined) : onClose()}>
        <ArrowLeft size={16} aria-hidden="true" /> {preview ? "Quay lại soạn Form" : editTemplate ? "Thư viện Form" : existing ? "Về Form" : "Danh sách bài tập"}
      </Button>
      {!preview && <Button variant="secondary" disabled={busy} onClick={() => {
        setError("");
        try {
          const checked = validated();
          const settings = editor.current ? parseAdvancedFormSettings(readFormSettings(new FormData(editor.current), mode === "quiz", useAttendance),
            checked, mode === "quiz") : undefined;
          const images = new Map<number, string>();
          questions.forEach((question, index) => {
            if (question.newImage) images.set(index, URL.createObjectURL(question.newImage));
            else if (template && question.image) images.set(index, workFileUrl(question.image.id, { template: template.id }));
          });
          setPreview({ questions: checked, settings, images });
        }
        catch (cause) { setError(cause instanceof Error ? cause.message : "Kiểm tra lại câu hỏi."); }
      }}><Eye size={17} aria-hidden="true" /> Xem trước</Button>}
    </div>
    {preview && <div className="form-preview">
      <PanelHead title={title.trim() || "Xem trước Form"} description={description.text.trim() && <WorkText {...description} />} />
      <FormAnswerFields questions={preview.questions} settings={preview.settings} preview formId={id} attempt={id} imageUrls={preview.images} />
    </div>}
    <form ref={editor} onSubmit={save} hidden={!!preview}>
      <PanelHead title={editTemplate ? "Sửa mẫu Form" : existing ? "Sửa Form" : "Tạo Form"} />
      <div className="work-editor-layout">
        <div className="work-editor-fields">
          {!locked && <Field label="Loại Form">
            <select aria-label="Loại Form" value={formType}
              onChange={event => setFormType(event.currentTarget.value as FormMode | FormKind)}>
              <option value="quiz">Bài kiểm tra</option>
              <option value="survey">Khảo sát</option>
              <option value="attendance">Phiếu điểm danh</option>
            </select>
          </Field>}
          {locked && existing && <p className="hint">{formTypeLabel(existing)}</p>}
          <Field label="Tiêu đề"><input value={title} onChange={event => setTitle(event.target.value)} maxLength={formLimits.title} required /></Field>
          <WorkTextField label="Mô tả" value={description} onChange={setDescription} limit={formLimits.description} busy={busy} />
          {locked && <p className="hint">Đã có người làm bài. Bạn có thể sửa câu chữ và hạn nộp. Đáp án đúng, mức điểm và số câu đã khóa.</p>}
          {sections.map(({ start, end, title: sectionTitle, description: sectionDescription }, part) => {
            const first = questions[start];
            const label = `Phần ${part + 1}`;
            return <section className="form-editor-section" key={first.id} aria-label={sectionTitle || label}>
              {showSections && (locked ? <header className="form-section-heading">
                <h3>{sectionTitle || label}</h3>{sectionDescription && <p>{sectionDescription}</p>}
              </header> : <div className="form-section-editor">
                <Field label="Tên phần">
                  <input value={sectionTitle ?? ""} placeholder={label} maxLength={formLimits.section} disabled={busy}
                    onChange={event => change(first.id, { section: event.target.value })} />
                </Field>
                <Field label="Mô tả phần">
                  <textarea rows={2} value={sectionDescription ?? ""} maxLength={formLimits.description} disabled={busy}
                    onChange={event => change(first.id, { section: sectionTitle ?? label, sectionDescription: event.target.value })} />
                </Field>
                {sectionTitle !== undefined && <Button variant="secondary" disabled={busy}
                  onClick={() => change(first.id, { section: undefined, sectionDescription: undefined })}>
                  {part ? "Gộp vào phần trước" : "Bỏ tiêu đề phần"}
                </Button>}
              </div>)}
              {questions.slice(start, end).map((q, position) => {
                const index = start + position;
                return <QuestionEditor key={q.id} q={q} index={index} mode={mode} total={questions.length} busy={busy}
                  locked={locked} onChange={values => change(q.id, values)} onMove={direction => move(index, direction)}
                  onCopy={() => setQuestions(items => [...items.slice(0, index + 1), withSection({ ...q, id: uid() }), ...items.slice(index + 1)])}
                  onRemove={() => removeQuestion(index)}
                  onSplit={q.section === undefined && (index > 0 || !showSections)
                    ? () => change(q.id, { section: `Phần ${index ? part + 2 : 1}` }) : undefined} />;
              })}
              {!locked && end < questions.length && questions.length < formLimits.questions &&
                <div className="form-section-actions">
                  <Button variant="secondary" disabled={busy} onClick={() => setQuestions(items => [
                    ...items.slice(0, end), newQuestion(kind, mode), ...items.slice(end),
                  ])}><Plus size={16} aria-hidden="true" /> Thêm câu vào phần</Button>
                </div>}
            </section>;
          })}
          {!locked && questions.length < formLimits.questions && <div className="form-add-question">
            <Field label="Loại câu muốn thêm"><select value={kind} onChange={event => setKind(event.target.value as FormQuestionType)}>
              {formQuestionTypes.map(type => <option key={type} value={type}>{typeLabels[type]}</option>)}
            </select></Field>
            <Button variant="secondary" onClick={() => setQuestions(items => [...items, newQuestion(kind, mode)])}>
              <Plus size={16} aria-hidden="true" /> Thêm câu hỏi
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => setQuestions(items => [
              ...items, { ...newQuestion(kind, mode), section: `Phần ${sections.length + 1}` },
            ])}><ListPlus size={16} aria-hidden="true" /> Thêm phần</Button>
          </div>}
        </div>
        <div className="work-editor-fields work-editor-settings">
          {!locked && !editTemplate && <>
            {!attendanceRoster && <WorkRecipientFields audience={audience} onAudience={value => {
              setAudience(value);
              setAttendanceEnabled(defaultsToMeetingAttendance(value));
            }} members={members.filter(canReceiveWork)}
              picked={picked} onPicked={setPicked} committees={committees} onCommittees={setCommittees} />}
            {attendanceRoster && <p className="hint">Gửi cho người đã đăng ký dự họp hoặc xin vắng có phép.</p>}
            {byMeeting && <MeetingRecipientFields weeks={attendanceRoster ? eligibleWeeks : weeks} weekId={recipientWeek} members={members}
              recipientIds={meetingRecipients} onWeek={setRecipientWeek} />}
          </>}
          {chooseAttendance && !attendanceRoster && <label className="form-answer-option"><input type="checkbox"
            checked={useAttendance} disabled={!mayCreditMeeting} onChange={event => setAttendanceEnabled(event.target.checked)} />
            Ghi nhận tham gia họp khi đạt</label>}
          {((chooseAttendance && useAttendance) || (editTemplate && attendanceType)) && count > 0 &&
            <Field label={attendanceType ? "Số câu đúng để đạt phiếu" : "Số câu đúng để xác nhận tham gia họp"} hint={`${count} câu tự chấm · Có thể dùng điều kiện điểm bên dưới`}>
              <input name="threshold" type="number" min={0} max={count} defaultValue={existing?.attendance?.threshold ?? template?.threshold ?? 1} required />
            </Field>}
          {mayLinkSubmittedForm && useAttendance && <p className="hint">Khi lưu, hệ thống sẽ tính kết quả họp từ cả những bài đã nộp.</p>}
          {!editTemplate && <>
            <DateTimeInput name="opensAt" label="Mở nhận bài" hint="Để trống để mở ngay" defaultValue={localTime(existing?.opensAt)} />
            <DateTimeInput name="endsAt" label="Hạn nộp" hint="Để trống để BĐH đóng nhận bài thủ công" defaultValue={localTime(existing?.endsAt)} />
            {useAttendance && <p className="hint">Điểm danh chỉ được cập nhật trong hạn chỉnh điểm của tuần họp.</p>}
          </>}
          {mode === "quiz" && <label className="form-answer-option">
            <input type="checkbox" name="showResults" defaultChecked={existing?.showResults ?? template?.showResults ?? true} /> Tự động hiện điểm và đáp án sau khi nộp
          </label>}
          <FormSettingsFields settings={existing?.settings ?? template?.settings} quiz={mode === "quiz"} meeting={attendanceType || useAttendance}
            assignedOnly={byMeeting} count={questions.length} />
        </div>
      </div>
      {error && <p className="notice amber" role="alert">{error}</p>}
      <div className="form-footer form-compose-actions">
        <Button variant="secondary" onClick={onClose} disabled={busy}>Hủy</Button>
        {editTemplate ? <Button type="submit" disabled={busy}>Lưu thay đổi</Button> : <>
          <Button type="submit" variant="secondary" value="template" formNoValidate disabled={busy}><BookmarkPlus size={16} aria-hidden="true" /> Lưu mẫu</Button>
          {(!existing || existing.draft) && <Button type="submit" variant="secondary" value="draft" formNoValidate disabled={busy}>Lưu nháp</Button>}
          <Button type="submit" disabled={busy}>{existing && !existing.draft ? "Lưu Form" : existing?.draft ? "Gửi Form" : "Đăng Form"}</Button>
        </>}
      </div>
    </form>
  </section>;
}

function QuestionEditor({ q, index, mode, total, busy, locked, onChange, onRemove, onCopy, onMove, onSplit }: {
  q: Draft;
  index: number;
  mode: FormMode;
  total: number;
  busy: boolean;
  locked: boolean;
  onChange: (values: Partial<Draft>) => void;
  onRemove: () => void;
  onCopy: () => void;
  onMove: (direction: number) => void;
  onSplit?: () => void;
}) {
  const type = questionType(q);
  const auto = mode === "quiz" && q.score === "auto";
  const prompt = <WorkTextField label="Nội dung câu hỏi" value={{ text: q.prompt, emphasis: q.promptEmphasis }}
    onChange={({ text, emphasis }) => onChange({ prompt: text, promptEmphasis: emphasis })}
    limit={formLimits.question} required compact busy={busy} />;
  const editOption = (index: number, value: string) =>
    onChange({ options: q.options.map((option, i) => i === index ? value : option) });
  if (locked) return <fieldset className="club-form-question form-question-editor">
    <legend>Câu {index + 1}</legend>
    {prompt}
    {q.options.map((value, choice) => <Field key={choice} label={`Phương án ${choice + 1}`}>
      <input value={value} required maxLength={formLimits.option} onChange={event => editOption(choice, event.target.value)} />
    </Field>)}
  </fieldset>;
  const removeOption = (choice: number) => onChange({
    options: q.options.filter((_, item) => item !== choice),
    correct: q.correct === undefined || q.correct === choice ? undefined : q.correct - Number(q.correct > choice),
    correctOptions: q.correctOptions?.filter(item => item !== choice).map(item => item - Number(item > choice)),
  });
  return <fieldset className="club-form-question form-question-editor">
    <legend>Câu {index + 1}</legend>
    <div className="form-question-toolbar">
      <Field label="Loại câu hỏi"><select value={type} onChange={event => {
        const value = event.target.value as FormQuestionType;
        const defaults = newQuestion(value, mode);
        onChange({ type: value, options: hasOptions(value) && q.options.length ? q.options : defaults.options,
          correct: undefined, correctOptions: undefined, answerLines: undefined, scale: defaults.scale, statements: defaults.statements,
          score: defaults.score, points: defaults.points });
      }}>{formQuestionTypes.map(kind => <option value={kind} key={kind}>{typeLabels[kind]}</option>)}</select></Field>
      <div className="form-question-tools">
        <Button variant="secondary" aria-label="Đưa câu lên" disabled={index === 0} onClick={() => onMove(-1)}><ArrowUp size={16} /></Button>
        <Button variant="secondary" aria-label="Đưa câu xuống" disabled={index === total - 1} onClick={() => onMove(1)}><ArrowDown size={16} /></Button>
        <Button variant="secondary" aria-label="Nhân bản câu" disabled={total >= formLimits.questions} onClick={onCopy}><Copy size={16} /></Button>
        <Button variant="secondary" aria-label="Xóa câu" disabled={total === 1} onClick={onRemove}><Trash2 size={16} /></Button>
      </div>
    </div>
    {prompt}
    <Field label="Ảnh minh họa"><input type="file" accept={workImageAccept} onChange={event => onChange({ newImage: event.target.files?.[0] })} /></Field>
    {(q.image || q.newImage) && <div className="form-detail-header"><span>{q.newImage?.name ?? q.image?.name}</span>
      <Button variant="secondary" onClick={() => onChange({ image: undefined, newImage: undefined })}>Gỡ ảnh</Button></div>}
    {type === "likert" && <Field label="Các nhận định" hint="Mỗi dòng là một nhận định">
      <textarea value={q.statements?.join("\n") ?? ""} rows={3} onChange={event => onChange({ statements: event.target.value.split("\n") })} />
    </Field>}
    {hasOptions(type) && <>
      {auto && type !== "ranking" && <p className="hint form-question-hint">Đánh dấu phương án đúng</p>}
      {q.options.map((value, choice) => <div className="form-option-edit" key={choice}>
        {auto && type !== "ranking" && <input type={type === "multiple" ? "checkbox" : "radio"} name={q.id}
          aria-label={`Phương án ${choice + 1} đúng`} checked={type === "multiple" ? q.correctOptions?.includes(choice) ?? false : q.correct === choice}
          onChange={event => onChange(type === "multiple" ? {
            correctOptions: event.target.checked ? [...(q.correctOptions ?? []), choice] : q.correctOptions?.filter(item => item !== choice),
          } : { correct: choice })} />}
        <input aria-label={`Phương án ${choice + 1}`} value={value} required maxLength={formLimits.option}
          placeholder={`Phương án ${choice + 1}`} onChange={event => editOption(choice, event.target.value)} />
        {q.options.length > 2 && <Button variant="secondary" aria-label={`Xóa phương án ${choice + 1}`} onClick={() => removeOption(choice)}>
          <Trash2 size={15} />
        </Button>}
      </div>)}
      {q.options.length < formLimits.options && <div><Button variant="secondary" onClick={() => onChange({ options: [...q.options, ""] })}>
        <Plus size={15} aria-hidden="true" /> Thêm phương án
      </Button></div>}
      <label className="form-answer-option"><input type="checkbox" checked={!!q.shuffleOptions}
        onChange={event => onChange({ shuffleOptions: event.target.checked })} /> Xáo trộn phương án</label>
    </>}
    {type === "rating" && <Field label="Số mức đánh giá"><select value={q.scale ?? 5} onChange={event => onChange({ scale: Number(event.target.value), correct: undefined })}>
      {[3, 4, 5, 6, 7, 8, 9, 10].map(scale => <option key={scale}>{scale}</option>)}
    </select></Field>}
    <div className="form-question-flags">
      <label className="form-answer-option"><input type="checkbox" checked={q.required !== false}
        onChange={event => onChange({ required: event.target.checked })} /> Bắt buộc</label>
      {type === "text" && <label className="form-answer-option"><input type="checkbox" checked={!!q.longAnswer}
        onChange={event => onChange({ longAnswer: event.target.checked })} /> Trả lời dài</label>}
    </div>
    {mode === "quiz" && <>
      <div className="form-grid">
        <Field label="Cách chấm"><select value={q.score ?? ""} onChange={event => onChange({
          score: (event.target.value || undefined) as Draft["score"],
        })}>
          <option value="">Không tính điểm</option>
          {type !== "upload" && type !== "likert" && <option value="auto">Tự chấm</option>}
          <option value="manual">BĐH chấm</option>
        </select></Field>
        {q.score && <Field label="Điểm tối đa"><input type="number" min={1} max={100} value={q.points || ""} required
          onChange={event => onChange({ points: Number(event.target.value) })} /></Field>}
      </div>
      {auto && type === "text" && <Field label="Đáp án chấp nhận" hint="Mỗi đáp án một dòng">
        <textarea value={q.answerLines ?? ""} rows={2} onChange={event => onChange({ answerLines: event.target.value })} required />
      </Field>}
      {auto && type === "date" && <Field label="Ngày đúng"><input type="date" value={q.answerLines ?? ""}
        onChange={event => onChange({ answerLines: event.target.value })} required /></Field>}
      {auto && type === "rating" && <Field label="Mức đúng"><select value={q.correct ?? ""} required
        onChange={event => onChange({ correct: Number(event.target.value) })}>
        <option value="">Chọn mức đúng</option>
        {Array.from({ length: q.scale ?? 5 }, (_, i) => i + 1).map(value => <option key={value}>{value}</option>)}
      </select></Field>}
      {auto && type === "ranking" && <Field label="Thứ tự đúng" hint="Ví dụ 3, 1, 2">
        <input value={q.correctOptions?.map(index => index + 1).join(",") ?? ""} onChange={event => onChange({
          correctOptions: event.target.value.split(",").map(value => Number(value.trim()) - 1),
        })} />
      </Field>}
      {q.score && <details className="advanced-form-settings"><summary>Phản hồi theo đáp án</summary>
        {([ ["correctFeedback", "Phản hồi khi đúng"], ["incorrectFeedback", "Phản hồi khi sai"] ] as const)
          .map(([key, label]) => <Field key={key} label={label}><textarea rows={2} maxLength={1000} value={q[key] ?? ""}
            onChange={event => onChange({ [key]: event.target.value })} /></Field>)}
      </details>}
    </>}
    {onSplit && <div className="form-section-actions">
      <Button variant="secondary" disabled={busy} onClick={onSplit}><ListPlus size={16} aria-hidden="true" /> Bắt đầu phần ở câu này</Button>
    </div>}
  </fieldset>;
}
