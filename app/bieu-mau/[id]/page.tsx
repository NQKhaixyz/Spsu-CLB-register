import FormRunner from "../../form-runner";

export default async function PublicFormPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <main className="public-form-layout"><section className="panel"><FormRunner id={id} publicPage /></section></main>;
}
