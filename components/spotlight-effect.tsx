"use client";

import { useEffect, useRef } from "react";

export function SpotlightEffect() {
    const containerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const updateMousePosition = (ev: MouseEvent) => {
            if (!containerRef.current) return;
            // Write directly to CSS variables on body or container
            // Using body allows global usage
            document.documentElement.style.setProperty("--mouse-x", `${ev.clientX}px`);
            document.documentElement.style.setProperty("--mouse-y", `${ev.clientY}px`);
        };

        window.addEventListener("mousemove", updateMousePosition);

        return () => {
            window.removeEventListener("mousemove", updateMousePosition);
        };
    }, []);

    return (
        <div ref={containerRef} className="fixed inset-0 pointer-events-none z-30 transition-opacity duration-300">
             {/* Global Flashlight / Vignette Effect */}
             {/* Only visible around mouse */}
             <div 
                className="absolute inset-0 bg-transparent"
                style={{
                    background: `radial-gradient(600px circle at var(--mouse-x) var(--mouse-y), rgba(255,255,255,0.06), transparent 40%)`
                }}
             />
        </div>
    );
}
