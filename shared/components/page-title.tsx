"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

type PageTitleContextValue = {
    title: string;
    setTitle: (title: string) => void;
};

const PageTitleContext = createContext<PageTitleContextValue | null>(null);

export function PageTitleProvider({ children }: { children: ReactNode }) {
    const [title, setTitle] = useState("");
    return (
        <PageTitleContext.Provider value={{ title, setTitle }}>
            {children}
        </PageTitleContext.Provider>
    );
}

export function usePageTitle(title: string) {
    const ctx = useContext(PageTitleContext);
    useEffect(() => {
        if (!ctx) return;
        ctx.setTitle(title);
        return () => ctx.setTitle("");
    }, [ctx, title]);
}

export function PageTitle({ title }: { title: string }) {
    usePageTitle(title);
    return null;
}

export function PageTitleDisplay() {
    const ctx = useContext(PageTitleContext);
    if (!ctx?.title) return null;
    return (
        <span className="truncate text-sm font-medium text-white">
            {ctx.title}
        </span>
    );
}
