'use client';

import React from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';

/**
 * Shared dark-themed Markdown renderer for Swarm V3 Result-Panel and Agent-Detail-Drawer.
 *
 * Stylt jedes Element explizit, weil Tailwind v4 hier ohne @tailwindcss/typography
 * läuft — `prose-*`-Klassen wären No-Ops und der Browser-Default-Text ist schwarz
 * auf dem dunklen Panel-Hintergrund. Mit `components`-Mapping greifen die
 * Klassen direkt am Element, kein Plugin nötig.
 */
const components: Components = {
    h1: ({ children, ...props }) => (
        <h1 className="text-2xl font-bold text-white mt-0 mb-4 leading-tight" {...props}>{children}</h1>
    ),
    h2: ({ children, ...props }) => (
        <h2 className="text-xl font-bold text-white mt-6 mb-3 leading-tight" {...props}>{children}</h2>
    ),
    h3: ({ children, ...props }) => (
        <h3 className="text-lg font-semibold text-white mt-5 mb-2 leading-tight" {...props}>{children}</h3>
    ),
    h4: ({ children, ...props }) => (
        <h4 className="text-base font-semibold text-slate-100 mt-4 mb-2" {...props}>{children}</h4>
    ),
    p: ({ children, ...props }) => (
        <p className="text-base text-slate-100 leading-relaxed my-3" {...props}>{children}</p>
    ),
    strong: ({ children, ...props }) => (
        <strong className="font-semibold text-white" {...props}>{children}</strong>
    ),
    em: ({ children, ...props }) => (
        <em className="italic text-slate-100" {...props}>{children}</em>
    ),
    ul: ({ children, ...props }) => (
        <ul className="list-disc list-outside pl-6 my-3 space-y-1.5" {...props}>{children}</ul>
    ),
    ol: ({ children, ...props }) => (
        <ol className="list-decimal list-outside pl-6 my-3 space-y-1.5" {...props}>{children}</ol>
    ),
    li: ({ children, ...props }) => (
        <li className="text-base text-slate-100 leading-relaxed marker:text-cyan-400" {...props}>{children}</li>
    ),
    a: ({ children, href, ...props }) => (
        <a href={href} className="text-cyan-300 hover:text-cyan-200 underline-offset-2 hover:underline" target="_blank" rel="noreferrer" {...props}>{children}</a>
    ),
    code: ({ children, className, ...props }) => {
        // ReactMarkdown emits inline code without `className`, block code with language-* class.
        const isBlock = typeof className === 'string' && className.startsWith('language-');
        if (isBlock) {
            return (
                <code className={`${className ?? ''} text-cyan-200 text-sm font-mono`} {...props}>{children}</code>
            );
        }
        return (
            <code className="bg-slate-800/70 text-cyan-300 px-1.5 py-0.5 rounded text-sm font-mono" {...props}>{children}</code>
        );
    },
    pre: ({ children, ...props }) => (
        <pre className="bg-slate-900/80 border border-white/10 rounded-lg p-4 my-4 overflow-x-auto custom-scrollbar" {...props}>{children}</pre>
    ),
    blockquote: ({ children, ...props }) => (
        <blockquote className="border-l-4 border-cyan-500/60 pl-4 my-4 text-slate-200 italic" {...props}>{children}</blockquote>
    ),
    hr: ({ ...props }) => (
        <hr className="border-0 border-t border-white/10 my-6" {...props} />
    ),
    table: ({ children, ...props }) => (
        <div className="my-4 overflow-x-auto custom-scrollbar">
            <table className="border-collapse border border-white/10 text-base text-slate-100" {...props}>{children}</table>
        </div>
    ),
    thead: ({ children, ...props }) => (
        <thead className="bg-slate-800/60 text-white" {...props}>{children}</thead>
    ),
    th: ({ children, ...props }) => (
        <th className="border border-white/10 px-3 py-2 text-left font-semibold" {...props}>{children}</th>
    ),
    td: ({ children, ...props }) => (
        <td className="border border-white/10 px-3 py-2" {...props}>{children}</td>
    ),
};

interface SwarmMarkdownProps {
    content: string;
    className?: string;
}

export function SwarmMarkdown({ content, className }: SwarmMarkdownProps) {
    return (
        <div className={className ?? 'text-slate-100'}>
            <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
                {content}
            </ReactMarkdown>
        </div>
    );
}
