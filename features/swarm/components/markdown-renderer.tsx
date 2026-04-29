'use client';

import React from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';

/**
 * Shared dark-themed Markdown renderer for Swarm V3.
 *
 * NUTZT INLINE-STYLES statt Tailwind-Klassen, damit es nicht von der Tailwind v4
 * Content-Scan-Konfiguration abhängt (markdown-renderer.tsx könnte sonst nicht
 * im Scan-Path liegen → Klassen nicht in CSS → schwarzer Default-Text auf
 * dunklem Panel-BG). Inline-Styles greifen IMMER, unabhängig vom Build.
 */

const C = {
    text: '#f1f5f9',          // slate-100
    textBright: '#ffffff',
    textMuted: '#cbd5e1',     // slate-300
    accent: '#67e8f9',         // cyan-300
    codeBg: 'rgba(30, 41, 59, 0.7)',  // slate-800/70
    border: 'rgba(255,255,255,0.1)',
    preBg: 'rgba(15, 23, 42, 0.8)',   // slate-900/80
};

const components: Components = {
    h1: ({ children, ...props }) => (
        <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: C.textBright, marginTop: 0, marginBottom: '1rem', lineHeight: 1.25 }} {...props}>{children}</h1>
    ),
    h2: ({ children, ...props }) => (
        <h2 style={{ fontSize: '1.25rem', fontWeight: 700, color: C.textBright, marginTop: '1.5rem', marginBottom: '0.75rem', lineHeight: 1.3 }} {...props}>{children}</h2>
    ),
    h3: ({ children, ...props }) => (
        <h3 style={{ fontSize: '1.125rem', fontWeight: 600, color: C.textBright, marginTop: '1.25rem', marginBottom: '0.5rem', lineHeight: 1.3 }} {...props}>{children}</h3>
    ),
    h4: ({ children, ...props }) => (
        <h4 style={{ fontSize: '1rem', fontWeight: 600, color: C.text, marginTop: '1rem', marginBottom: '0.5rem' }} {...props}>{children}</h4>
    ),
    p: ({ children, ...props }) => (
        <p style={{ fontSize: '1rem', color: C.text, lineHeight: 1.65, margin: '0.75rem 0' }} {...props}>{children}</p>
    ),
    strong: ({ children, ...props }) => (
        <strong style={{ fontWeight: 600, color: C.textBright }} {...props}>{children}</strong>
    ),
    em: ({ children, ...props }) => (
        <em style={{ fontStyle: 'italic', color: C.text }} {...props}>{children}</em>
    ),
    ul: ({ children, ...props }) => (
        <ul style={{ listStyleType: 'disc', listStylePosition: 'outside', paddingLeft: '1.5rem', margin: '0.75rem 0' }} {...props}>{children}</ul>
    ),
    ol: ({ children, ...props }) => (
        <ol style={{ listStyleType: 'decimal', listStylePosition: 'outside', paddingLeft: '1.5rem', margin: '0.75rem 0' }} {...props}>{children}</ol>
    ),
    li: ({ children, ...props }) => (
        <li style={{ fontSize: '1rem', color: C.text, lineHeight: 1.65, marginTop: '0.375rem', marginBottom: '0.375rem' }} {...props}>{children}</li>
    ),
    a: ({ children, href, ...props }) => (
        <a href={href} target="_blank" rel="noreferrer" style={{ color: C.accent, textDecoration: 'none' }} {...props}>{children}</a>
    ),
    code: ({ children, className, ...props }) => {
        const isBlock = typeof className === 'string' && className.startsWith('language-');
        if (isBlock) {
            return <code className={className} style={{ color: '#a5f3fc', fontSize: '0.875rem', fontFamily: 'ui-monospace, SFMono-Regular, monospace' }} {...props}>{children}</code>;
        }
        return <code style={{ background: C.codeBg, color: C.accent, padding: '0.125rem 0.375rem', borderRadius: '0.25rem', fontSize: '0.875rem', fontFamily: 'ui-monospace, SFMono-Regular, monospace' }} {...props}>{children}</code>;
    },
    pre: ({ children, ...props }) => (
        <pre style={{ background: C.preBg, border: `1px solid ${C.border}`, borderRadius: '0.5rem', padding: '1rem', margin: '1rem 0', overflowX: 'auto' }} {...props}>{children}</pre>
    ),
    blockquote: ({ children, ...props }) => (
        <blockquote style={{ borderLeft: `4px solid rgba(34, 211, 238, 0.6)`, paddingLeft: '1rem', margin: '1rem 0', color: C.textMuted, fontStyle: 'italic' }} {...props}>{children}</blockquote>
    ),
    hr: ({ ...props }) => (
        <hr style={{ border: 0, borderTop: `1px solid ${C.border}`, margin: '1.5rem 0' }} {...props} />
    ),
    table: ({ children, ...props }) => (
        <div style={{ margin: '1rem 0', overflowX: 'auto' }}>
            <table style={{ borderCollapse: 'collapse', border: `1px solid ${C.border}`, color: C.text, fontSize: '1rem' }} {...props}>{children}</table>
        </div>
    ),
    thead: ({ children, ...props }) => (
        <thead style={{ background: 'rgba(30, 41, 59, 0.6)', color: C.textBright }} {...props}>{children}</thead>
    ),
    th: ({ children, ...props }) => (
        <th style={{ border: `1px solid ${C.border}`, padding: '0.5rem 0.75rem', textAlign: 'left', fontWeight: 600 }} {...props}>{children}</th>
    ),
    td: ({ children, ...props }) => (
        <td style={{ border: `1px solid ${C.border}`, padding: '0.5rem 0.75rem' }} {...props}>{children}</td>
    ),
};

interface SwarmMarkdownProps {
    content: string;
    className?: string;
}

export function SwarmMarkdown({ content, className }: SwarmMarkdownProps) {
    return (
        <div className={className} style={{ color: C.text }}>
            <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
                {content}
            </ReactMarkdown>
        </div>
    );
}
