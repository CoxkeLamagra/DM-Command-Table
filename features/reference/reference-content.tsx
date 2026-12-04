"use client";

import type { Block, Inline, ReferenceLink } from "@/domain/rules-reference";

type LinkHandler = (link: ReferenceLink) => void;

export function ReferenceInline({
  content,
  onLink,
}: {
  content: Inline[];
  onLink?: LinkHandler;
}) {
  return (
    <>
      {content.map((part, index) => {
        if (typeof part === "string") return part;
        if (part.link && onLink) {
          const link = part.link;
          return (
            <button
              key={index}
              type="button"
              className="inline cursor-pointer text-left text-amber-200 underline decoration-amber-200/40 decoration-dotted underline-offset-2 hover:decoration-solid focus-visible:outline-2 focus-visible:outline-amber-300"
              title={`Look up ${link.name}`}
              onClick={() => onLink(link)}
            >
              {part.text}
            </button>
          );
        }
        if (part.style === "bold")
          return (
            <strong key={index} className="font-semibold text-stone-100">
              {part.text}
            </strong>
          );
        if (part.style === "italic") return <em key={index}>{part.text}</em>;
        return part.text;
      })}
    </>
  );
}

export function ReferenceBlocks({
  blocks,
  onLink,
  depth = 0,
}: {
  blocks: Block[];
  onLink?: LinkHandler;
  depth?: number;
}) {
  return (
    <>
      {blocks.map((block, index) => {
        switch (block.type) {
          case "p":
            return (
              <p key={index} className="my-2">
                <ReferenceInline content={block.content} onLink={onLink} />
              </p>
            );
          case "section": {
            const Heading = depth === 0 ? "h4" : "h5";
            return (
              <section key={index} className="my-3">
                <Heading className="font-serif text-base font-semibold text-amber-100">
                  {block.name}
                </Heading>
                <ReferenceBlocks
                  blocks={block.blocks}
                  onLink={onLink}
                  depth={depth + 1}
                />
              </section>
            );
          }
          case "list":
            return (
              <ul key={index} className="my-2 list-disc space-y-1 pl-5">
                {block.items.map((item, itemIndex) => (
                  <li key={itemIndex} className="[&>p]:my-0">
                    <ReferenceBlocks
                      blocks={item}
                      onLink={onLink}
                      depth={depth + 1}
                    />
                  </li>
                ))}
              </ul>
            );
          case "table":
            return (
              <div key={index} className="my-3 overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  {block.caption && (
                    <caption className="mb-1 text-left font-semibold text-stone-200">
                      {block.caption}
                    </caption>
                  )}
                  {!!block.head.length && (
                    <thead>
                      <tr className="border-b border-white/15">
                        {block.head.map((cell, cellIndex) => (
                          <th
                            key={cellIndex}
                            className="px-2 py-1 font-semibold"
                          >
                            <ReferenceInline content={cell} onLink={onLink} />
                          </th>
                        ))}
                      </tr>
                    </thead>
                  )}
                  <tbody>
                    {block.rows.map((row, rowIndex) => (
                      <tr
                        key={rowIndex}
                        className="border-b border-white/5 odd:bg-white/[0.03]"
                      >
                        {row.map((cell, cellIndex) => (
                          <td key={cellIndex} className="px-2 py-1 align-top">
                            <ReferenceInline content={cell} onLink={onLink} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case "inset":
            return (
              <aside
                key={index}
                className="my-3 rounded border-l-2 border-amber-300/40 bg-white/[0.03] px-3 py-1"
              >
                {block.name && (
                  <p className="mt-2 font-semibold text-amber-100">
                    {block.name}
                  </p>
                )}
                <ReferenceBlocks
                  blocks={block.blocks}
                  onLink={onLink}
                  depth={depth + 1}
                />
              </aside>
            );
        }
      })}
    </>
  );
}
