"use client";

import { useCallback, useMemo } from "react";
import Particles from "react-tsparticles";
import { loadSlim } from "tsparticles-slim";
import type { Engine } from "tsparticles-engine";

export function UniverseBackground() {
  const particlesInit = useCallback(async (engine: Engine) => {
    await loadSlim(engine);
  }, []);

  const options = useMemo(() => ({
    background: {
      color: "transparent",
    },
    fpsLimit: 60, // Reduced from 120 for performance
    fullScreen: {
      enable: false,
    },
    detectRetina: true,
    interactivity: {
      events: {
        onHover: {
          enable: false, // user wanted fast interaction, let's disable particle mouse interaction
        },
        onClick: {
          enable: false,
        },
      },
    },
    particles: {
      color: {
        value: "#ffffff",
      },
      links: {
        color: "#00bcd4",
        distance: 120, // Reduced distance
        enable: true,
        opacity: 0.2, // Reduced opacity
        width: 1,
      },
      move: {
        direction: "none",
        enable: true,
        random: false,
        speed: 0.3, // Slower movement for "misty" feel, less CPU
        straight: false,
      },
      number: {
        density: {
          enable: true,
          area: 800,
        },
        value: 30, // Halved from 60
      },
      opacity: {
        value: 0.5,
      },
      shape: {
        type: "circle",
      },
      size: {
        value: { min: 1, max: 2 }, // Smaller particles
      },
    },
  }), []);

  return (
    <div className="fixed inset-0 z-0 w-full h-full pointer-events-none">
      <Particles
        id="tsparticles"
        init={particlesInit}
        options={options as any}
        className="w-full h-full"
      />
    </div>
  );
}
