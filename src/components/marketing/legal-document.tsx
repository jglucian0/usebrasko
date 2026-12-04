export type LegalBlock = { title: string; paragraphs: string[] };

export function LegalDocument({ title, intro, blocks }: { title: string; intro: string; blocks: LegalBlock[] }) {
  return (
    <article className="mx-auto w-full max-w-3xl px-6 py-24">
      <h1 className="text-4xl font-extrabold tracking-tight">{title}</h1>
      <p className="mt-4 leading-relaxed text-zinc-600">{intro}</p>
      <div className="mt-12 divide-y divide-zinc-200 border-t border-zinc-200">
        {blocks.map((block) => (
          <section key={block.title} className="py-10">
            <h2 className="text-xl font-semibold">{block.title}</h2>
            {block.paragraphs.map((p) => (
              <p key={p} className="mt-4 text-sm leading-relaxed text-zinc-700">
                {p}
              </p>
            ))}
          </section>
        ))}
      </div>
    </article>
  );
}
