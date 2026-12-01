import React from "react";

/**
 * Minimal, safe Markdown renderer.
 *
 * AI output is rendered as React text nodes only — HTML is never injected
 * (no dangerouslySetInnerHTML). Links are restricted to http(s) and relative
 * paths, so `javascript:` URLs cannot be produced by model output.
 */

type Block =
  | { type: "paragraph"; lines: string[] }
  | { type: "list"; ordered: boolean; items: string[] }
  | { type: "code"; code: string }
  | { type: "heading"; text: string }
  | { type: "quote"; lines: string[] };

const INLINE_PATTERN =
  /(\*\*([^*\n]+)\*\*)|(\*([^*\n]+)\*)|(_([^_\n]+)_)|(`([^`\n]+)`)|(\[([^\]\n]+)\]\(([^)\s]+)\))/g;

function safeHref(href: string): string | null {
  const value = href.trim();
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  if (/^https?:\/\//i.test(value)) return value;
  if (value.startsWith("#")) return value;
  return null;
}

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let index = 0;
  INLINE_PATTERN.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = INLINE_PATTERN.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const key = `${keyPrefix}_${index++}`;
    const [full, , bold, , italic1, , italic2, , code, , label, href] = match;
    if (bold) {
      nodes.push(
        <strong key={key} className="font-semibold">
          {bold}
        </strong>
      );
    } else if (italic1 || italic2) {
      nodes.push(
        <em key={key} className="italic">
          {italic1 || italic2}
        </em>
      );
    } else if (code) {
      nodes.push(
        <code
          key={key}
          className="rounded bg-[#EEF2EC] px-1.5 py-0.5 font-mono text-[12px] text-[#1B6549]"
        >
          {code}
        </code>
      );
    } else if (label && href) {
      const url = safeHref(href);
      if (url) {
        nodes.push(
          <a
            key={key}
            href={url}
            target={url.startsWith("http") ? "_blank" : undefined}
            rel={url.startsWith("http") ? "noopener noreferrer" : undefined}
            className="font-medium text-[#1B6549] underline decoration-[#779D7C]/50 underline-offset-2 hover:decoration-[#1B6549]"
          >
            {label}
          </a>
        );
      } else {
        nodes.push(label);
      }
    } else {
      nodes.push(full);
    }
    lastIndex = match.index + full.length;
  }

  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return nodes;
}

function parseBlocks(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  let quote: string[] = [];
  let code: string[] | null = null;

  const flushParagraph = () => {
    if (paragraph.length) {
      blocks.push({ type: "paragraph", lines: paragraph });
      paragraph = [];
    }
  };
  const flushList = () => {
    if (list) {
      blocks.push({ type: "list", ordered: list.ordered, items: list.items });
      list = null;
    }
  };
  const flushQuote = () => {
    if (quote.length) {
      blocks.push({ type: "quote", lines: quote });
      quote = [];
    }
  };
  const flushAll = () => {
    flushParagraph();
    flushList();
    flushQuote();
  };

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();

    if (code !== null) {
      if (line.trim().startsWith("```")) {
        blocks.push({ type: "code", code: code.join("\n") });
        code = null;
      } else {
        code.push(rawLine);
      }
      continue;
    }

    if (line.trim().startsWith("```")) {
      flushAll();
      code = [];
      continue;
    }

    if (!line.trim()) {
      flushAll();
      continue;
    }

    const heading = line.match(/^#{1,4}\s+(.*)$/);
    if (heading) {
      flushAll();
      blocks.push({ type: "heading", text: heading[1] });
      continue;
    }

    const bullet = line.match(/^\s*[-*•]\s+(.*)$/);
    if (bullet) {
      flushParagraph();
      flushQuote();
      if (!list || list.ordered) {
        flushList();
        list = { ordered: false, items: [] };
      }
      list.items.push(bullet[1]);
      continue;
    }

    const ordered = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (ordered) {
      flushParagraph();
      flushQuote();
      if (!list || !list.ordered) {
        flushList();
        list = { ordered: true, items: [] };
      }
      list.items.push(ordered[1]);
      continue;
    }

    if (line.startsWith(">")) {
      flushParagraph();
      flushList();
      quote.push(line.replace(/^>\s?/, ""));
      continue;
    }

    flushList();
    flushQuote();
    paragraph.push(line.trim());
  }

  if (code !== null && code.length) {
    blocks.push({ type: "code", code: code.join("\n") });
  }
  flushAll();
  return blocks;
}

export function Markdown({ content, className = "" }: { content: string; className?: string }) {
  const blocks = React.useMemo(() => parseBlocks(content), [content]);

  return (
    <div className={`space-y-2.5 text-[13.5px] leading-[21px] text-[#242824] ${className}`}>
      {blocks.map((block, index) => {
        const key = `b${index}`;
        switch (block.type) {
          case "heading":
            return (
              <p key={key} className="pt-1 text-[14px] font-semibold text-[#242824]">
                {renderInline(block.text, key)}
              </p>
            );
          case "paragraph":
            return (
              <p key={key}>
                {block.lines.map((line, lineIndex) => (
                  <React.Fragment key={`${key}_${lineIndex}`}>
                    {lineIndex > 0 && <br />}
                    {renderInline(line, `${key}_${lineIndex}`)}
                  </React.Fragment>
                ))}
              </p>
            );
          case "list": {
            const items = block.items.map((item, itemIndex) => (
              <li key={`${key}_${itemIndex}`} className="flex gap-2">
                <span
                  aria-hidden="true"
                  className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-[#779D7C]"
                />
                <span>{renderInline(item, `${key}_${itemIndex}`)}</span>
              </li>
            ));
            return block.ordered ? (
              <ol key={key} className="list-decimal space-y-1.5 pl-5 marker:text-[#779D7C]">
                {items}
              </ol>
            ) : (
              <ul key={key} className="space-y-1.5">
                {items}
              </ul>
            );
          }
          case "code":
            return (
              <pre
                key={key}
                className="overflow-x-auto rounded-xl bg-[#112111] px-3 py-2.5 text-[12px] leading-5 text-[#E9F1E8]"
              >
                <code>{block.code}</code>
              </pre>
            );
          case "quote":
            return (
              <blockquote
                key={key}
                className="border-l-2 border-[#779D7C]/60 pl-3 text-[13px] italic text-[#6F7770]"
              >
                {block.lines.map((line, lineIndex) => (
                  <React.Fragment key={`${key}_${lineIndex}`}>
                    {lineIndex > 0 && <br />}
                    {renderInline(line, `${key}_${lineIndex}`)}
                  </React.Fragment>
                ))}
              </blockquote>
            );
          default:
            return null;
        }
      })}
    </div>
  );
}
