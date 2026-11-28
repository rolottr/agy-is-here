"use client";

import dynamic from "next/dynamic";

// The game measures the window and draws to canvas, so it only renders in the browser.
const GameRoot = dynamic(() => import("./GameRoot").then((m) => m.GameRoot), {
  ssr: false,
  loading: () => <div className="game" />,
});

export function GameLoader() {
  return <GameRoot />;
}
