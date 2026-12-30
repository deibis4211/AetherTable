import React from 'react';

// Matches ***bold italic***, **bold**, *italic* (no leading/trailing spaces inside single *), or `code`
const INLINE_TOKEN_RE = /(\*\*\*[^\n]+?\*\*\*|\*\*(?!\s)[^\n]+?(?<!\s)\*\*|\*(?!\s)[^*\n]+?(?<!\s)\*|`[^`\n]+`)/g;

export function renderInlineMarkdown(text: string, strongClass = 'font-bold'): React.ReactNode[] {
    const parts = text.split(INLINE_TOKEN_RE);
    return parts.map((part, idx) => {
        if (!part) return null;

        if (part.startsWith('***') && part.endsWith('***') && part.length > 6) {
            return (
                <strong key={idx} className={`${strongClass} italic`}>
                    {part.slice(3, -3)}
                </strong>
            );
        }

        if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
            const inner = part.slice(2, -2);
            return (
                <strong key={idx} className={strongClass}>
                    {inner.includes('*') ? renderInlineMarkdown(inner, strongClass) : inner}
                </strong>
            );
        }

        if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
            return (
                <em key={idx} className="italic">
                    {part.slice(1, -1)}
                </em>
            );
        }

        if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
            return (
                <code key={idx} className="font-mono text-[0.88em] px-1 py-0.5 rounded bg-black/10">
                    {part.slice(1, -1)}
                </code>
            );
        }

        return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
}

interface MarkdownMessageProps {
    content: string;
    className?: string;
    dropCap?: boolean;
    strongClass?: string;
}

export const MarkdownMessage: React.FC<MarkdownMessageProps> = ({
    content,
    className = '',
    dropCap = false,
    strongClass = 'font-bold',
}) => {
    const blocks = content.replace(/\r\n/g, '\n').split(/\n{2,}/);
    let usedDropCap = false;

    return (
        <div className={`space-y-3 ${className}`}>
            {blocks.map((rawBlock, i) => {
                const block = rawBlock.trim();
                if (!block) return null;

                if (/^(-{3,}|\*{3,}|_{3,})$/.test(block)) {
                    return <hr key={i} className="border-t border-current/20 my-2" />;
                }

                if (block.startsWith('### ')) {
                    return (
                        <h3 key={i} className="font-serif text-base font-bold pt-1">
                            {renderInlineMarkdown(block.slice(4).trim(), strongClass)}
                        </h3>
                    );
                }
                if (block.startsWith('## ')) {
                    return (
                        <h2 key={i} className="font-serif text-lg font-bold pt-1">
                            {renderInlineMarkdown(block.slice(3).trim(), strongClass)}
                        </h2>
                    );
                }
                if (block.startsWith('# ')) {
                    return (
                        <h1 key={i} className="font-serif text-xl font-bold pt-1">
                            {renderInlineMarkdown(block.slice(2).trim(), strongClass)}
                        </h1>
                    );
                }

                const lines = block.split('\n');
                const nonEmptyLines = lines.map(l => l.trim()).filter(Boolean);

                if (nonEmptyLines.length > 0 && nonEmptyLines.every(l => /^[-*•]\s+/.test(l))) {
                    return (
                        <ul key={i} className="list-disc pl-5 space-y-1">
                            {nonEmptyLines.map((l, j) => (
                                <li key={j}>{renderInlineMarkdown(l.replace(/^[-*•]\s+/, ''), strongClass)}</li>
                            ))}
                        </ul>
                    );
                }

                if (nonEmptyLines.length > 0 && nonEmptyLines.every(l => /^\d+\.\s+/.test(l))) {
                    return (
                        <ol key={i} className="list-decimal pl-5 space-y-1">
                            {nonEmptyLines.map((l, j) => (
                                <li key={j}>{renderInlineMarkdown(l.replace(/^\d+\.\s+/, ''), strongClass)}</li>
                            ))}
                        </ol>
                    );
                }

                const applyDropCap = dropCap && !usedDropCap;
                if (applyDropCap) usedDropCap = true;

                return (
                    <p key={i} className={`${applyDropCap ? 'narration ' : ''}whitespace-pre-wrap`}>
                        {lines.map((line, j) => (
                            <React.Fragment key={j}>
                                {j > 0 && '\n'}
                                {renderInlineMarkdown(line, strongClass)}
                            </React.Fragment>
                        ))}
                    </p>
                );
            })}
        </div>
    );
};
