import React, { useMemo } from 'react';
import katex from 'katex';
import { Copy, Check } from 'lucide-react';

interface FormattedMessageProps {
  content: string;
  className?: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderKatex(tex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(tex.trim(), {
      displayMode,
      throwOnError: false,
      output: 'htmlAndMathml',
      strict: false,
      trust: false,
    });
  } catch {
    return `<span class="font-mono text-warn">${escapeHtml(tex)}</span>`;
  }
}

const CodeBlock: React.FC<{ language: string; code: string }> = ({ language, code }) => {
  const [copied, setCopied] = React.useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="my-2.5 rounded-xl border border-line overflow-hidden bg-sunken text-ink text-xs font-mono">
      <div className="flex items-center justify-between px-3 py-2 bg-surface border-b border-line text-xs text-ink-3">
        <span className="t-eyebrow text-ink-3">{language || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-2 hover:text-ink transition-colors cursor-pointer"
          title="Copy code"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-pos" strokeWidth={1.7} />
              <span className="text-pos">Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" strokeWidth={1.7} />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="p-3 overflow-x-auto leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
};

function renderInlineText(text: string): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  const remaining = text;
  let keyIdx = 0;

  const tokenRegex = /(\$([^\$]+?)\$|`([^`]+?)`|\*\*([^*]+?)\*\*|\*([^*]+?)\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(remaining)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(
        <span key={`txt-${keyIdx++}`}>
          {remaining.substring(lastIndex, match.index)}
        </span>
      );
    }

    const fullMatch = match[0];
    if (fullMatch.startsWith('$') && fullMatch.endsWith('$') && match[2]) {
      const mathHtml = renderKatex(match[2], false);
      tokens.push(
        <span
          key={`math-${keyIdx++}`}
          className="inline-block px-1.5 py-0.5 rounded bg-pos-soft text-pos border border-line font-mono text-xs align-middle"
          dangerouslySetInnerHTML={{ __html: mathHtml }}
        />
      );
    } else if (fullMatch.startsWith('`') && fullMatch.endsWith('`') && match[3]) {
      tokens.push(
        <code
          key={`code-${keyIdx++}`}
          className="px-1.5 py-0.5 rounded bg-sunken text-ink border border-line font-mono text-xs"
        >
          {match[3]}
        </code>
      );
    } else if (fullMatch.startsWith('**') && fullMatch.endsWith('**') && match[4]) {
      tokens.push(
        <strong key={`bold-${keyIdx++}`} className="font-bold text-ink">
          {match[4]}
        </strong>
      );
    } else if (fullMatch.startsWith('*') && fullMatch.endsWith('*') && match[5]) {
      tokens.push(
        <em key={`em-${keyIdx++}`} className="italic">
          {match[5]}
        </em>
      );
    }

    lastIndex = match.index + fullMatch.length;
  }

  if (lastIndex < remaining.length) {
    tokens.push(
      <span key={`txt-end-${keyIdx++}`}>
        {remaining.substring(lastIndex)}
      </span>
    );
  }

  return tokens.length > 0 ? tokens : [<span key="empty">{text}</span>];
}

export const FormattedMessage: React.FC<FormattedMessageProps> = ({ content, className = '' }) => {
  const elements = useMemo(() => {
    if (!content) return null;

    const nodes: React.ReactNode[] = [];
    const lines = content.split('\n');
    let idx = 0;
    let inCodeBlock = false;
    let codeLanguage = '';
    let codeLines: string[] = [];

    let inMathBlock = false;
    let mathLines: string[] = [];

    let inTable = false;
    let tableHeaders: string[] = [];
    let tableRows: string[][] = [];

    const flushTable = () => {
      if (inTable && tableHeaders.length > 0) {
        nodes.push(
          <div key={`table-${idx++}`} className="my-2.5 overflow-x-auto rounded-xl border border-line">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-sunken border-b border-line">
                  {tableHeaders.map((th, hIdx) => (
                    <th key={hIdx} className="px-3 py-2 font-bold text-ink whitespace-nowrap">
                      {renderInlineText(th)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {tableRows.map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-sunken transition-colors">
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="px-3 py-2 text-ink-2 num">
                        {renderInlineText(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      }
      inTable = false;
      tableHeaders = [];
      tableRows = [];
    };

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();

      if (trimmed.startsWith('```')) {
        flushTable();
        if (!inCodeBlock) {
          inCodeBlock = true;
          codeLanguage = trimmed.slice(3).trim();
          codeLines = [];
        } else {
          inCodeBlock = false;
          nodes.push(
            <CodeBlock
              key={`code-${idx++}`}
              language={codeLanguage}
              code={codeLines.join('\n')}
            />
          );
        }
        continue;
      }

      if (inCodeBlock) {
        codeLines.push(line);
        continue;
      }

      if (trimmed === '$$' || trimmed === '\\[') {
        flushTable();
        if (!inMathBlock) {
          inMathBlock = true;
          mathLines = [];
        } else {
          inMathBlock = false;
          const mathHtml = renderKatex(mathLines.join('\n'), true);
          nodes.push(
            <div
              key={`math-block-${idx++}`}
              className="my-3 px-4 py-3 rounded-xl bg-sunken border border-line overflow-x-auto text-center"
              dangerouslySetInnerHTML={{ __html: mathHtml }}
            />
          );
        }
        continue;
      }

      if (trimmed.startsWith('$$') && trimmed.endsWith('$$') && trimmed.length > 2) {
        flushTable();
        const formula = trimmed.slice(2, -2);
        const mathHtml = renderKatex(formula, true);
        nodes.push(
          <div
            key={`math-block-${idx++}`}
            className="my-3 px-4 py-3 rounded-xl bg-sunken border border-line overflow-x-auto text-center"
            dangerouslySetInnerHTML={{ __html: mathHtml }}
          />
        );
        continue;
      }

      if (inMathBlock) {
        if (trimmed === '$$' || trimmed === '\\]') {
          inMathBlock = false;
          const mathHtml = renderKatex(mathLines.join('\n'), true);
          nodes.push(
            <div
              key={`math-block-${idx++}`}
              className="my-3 px-4 py-3 rounded-xl bg-sunken border border-line overflow-x-auto text-center"
              dangerouslySetInnerHTML={{ __html: mathHtml }}
            />
          );
        } else {
          mathLines.push(line);
        }
        continue;
      }

      if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
        const cells = trimmed
          .slice(1, -1)
          .split('|')
          .map((c) => c.trim());

        const isSeparator = cells.every((c) => /^:?-+:?$/.test(c));
        if (isSeparator) {
          continue;
        }

        if (!inTable) {
          inTable = true;
          tableHeaders = cells;
          tableRows = [];
        } else {
          tableRows.push(cells);
        }
        continue;
      } else if (inTable) {
        flushTable();
      }

      if (!trimmed) {
        nodes.push(<div key={`spacer-${idx++}`} className="h-2" />);
        continue;
      }

      if (trimmed.startsWith('### ')) {
        nodes.push(
          <h4
            key={`h4-${idx++}`}
            className="text-sm font-bold text-ink mt-3 mb-1 tracking-tight"
          >
            {renderInlineText(trimmed.slice(4))}
          </h4>
        );
        continue;
      }

      if (trimmed.startsWith('## ')) {
        nodes.push(
          <h3
            key={`h3-${idx++}`}
            className="text-sm font-bold text-ink mt-3.5 mb-1.5 tracking-tight border-b border-line pb-1"
          >
            {renderInlineText(trimmed.slice(3))}
          </h3>
        );
        continue;
      }

      if (trimmed.startsWith('# ')) {
        nodes.push(
          <h2
            key={`h2-${idx++}`}
            className="text-base font-bold text-ink mt-4 mb-2 tracking-tight border-b border-line pb-1.5"
          >
            {renderInlineText(trimmed.slice(2))}
          </h2>
        );
        continue;
      }

      if (trimmed.startsWith('> ')) {
        nodes.push(
          <blockquote
            key={`quote-${idx++}`}
            className="pl-3 py-1.5 my-1.5 border-l-2 border-accent text-xs italic text-ink-2 bg-sunken rounded-r-lg"
          >
            {renderInlineText(trimmed.slice(2))}
          </blockquote>
        );
        continue;
      }

      if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
        nodes.push(
          <div key={`li-${idx++}`} className="flex items-start gap-2 my-0.5 text-sm">
            <span className="text-accent font-bold mt-0.5 shrink-0" aria-hidden="true">•</span>
            <span className="flex-1 leading-relaxed text-ink">
              {renderInlineText(trimmed.slice(2))}
            </span>
          </div>
        );
        continue;
      }

      const numMatch = trimmed.match(/^(\d+)\.\s+(.*)$/);
      if (numMatch) {
        nodes.push(
          <div key={`numli-${idx++}`} className="flex items-start gap-2 my-0.5 text-sm">
            <span className="num font-bold text-accent text-xs mt-1 shrink-0">
              {numMatch[1]}.
            </span>
            <span className="flex-1 leading-relaxed text-ink">
              {renderInlineText(numMatch[2])}
            </span>
          </div>
        );
        continue;
      }

      nodes.push(
        <p key={`p-${idx++}`} className="leading-relaxed text-ink text-sm">
          {renderInlineText(line)}
        </p>
      );
    }

    if (inTable) {
      flushTable();
    }

    return nodes;
  }, [content]);

  return <div className={`space-y-1 ${className}`}>{elements}</div>;
};
