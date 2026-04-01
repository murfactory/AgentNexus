"use client";

/**
 * Lightweight CSS-only star field background.
 * Replaces the heavy react-tsparticles dependency with pure CSS animations.
 * Three layers of stars at different sizes and speeds create depth.
 */
export function UniverseBackground() {
  return (
    <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden">
      {/* Layer 1: Small distant stars (slow) */}
      <div
        className="absolute inset-0 animate-[drift_120s_linear_infinite]"
        style={{
          backgroundImage: generateStarfield(80, 1),
          backgroundSize: "1200px 1200px",
        }}
      />
      {/* Layer 2: Medium stars (medium speed) */}
      <div
        className="absolute inset-0 animate-[drift_80s_linear_infinite]"
        style={{
          backgroundImage: generateStarfield(40, 1.5),
          backgroundSize: "1000px 1000px",
        }}
      />
      {/* Layer 3: Larger close stars (faster) */}
      <div
        className="absolute inset-0 animate-[drift_60s_linear_infinite]"
        style={{
          backgroundImage: generateStarfield(15, 2),
          backgroundSize: "800px 800px",
        }}
      />
      {/* Subtle cyan nebula glow */}
      <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[400px] bg-cyan-900/[0.07] rounded-full blur-[120px]" />

      <style jsx>{`
        @keyframes drift {
          from { transform: translateY(0); }
          to { transform: translateY(-1200px); }
        }
      `}</style>
    </div>
  );
}

/** Generate a CSS radial-gradient star field with deterministic positions. */
function generateStarfield(count: number, size: number): string {
  const stars: string[] = [];
  // Use a simple seeded approach for consistent rendering
  for (let i = 0; i < count; i++) {
    const x = ((i * 997 + 37) % 1200);
    const y = ((i * 761 + 113) % 1200);
    const opacity = 0.4 + (i % 5) * 0.12;
    stars.push(
      `radial-gradient(${size}px ${size}px at ${x}px ${y}px, rgba(255,255,255,${opacity}) 50%, transparent 100%)`
    );
  }
  return stars.join(", ");
}
