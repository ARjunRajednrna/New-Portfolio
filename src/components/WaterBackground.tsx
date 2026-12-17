"use client";

import { Component, type ComponentProps, type ReactNode } from "react";
import WaterScene from "@/three/WaterScene";

class WaterBoundary extends Component<{ children: ReactNode; onFailure: () => void }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onFailure();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export default function WaterBackground({
  enabled, onFailure, ...scene
}: ComponentProps<typeof WaterScene> & { enabled: boolean; onFailure: () => void }) {
  return (
    <div className={`water-background${scene.live ? " is-live" : ""}`} aria-hidden="true">
      {enabled && (
        <WaterBoundary onFailure={onFailure}>
          <WaterScene {...scene} />
        </WaterBoundary>
      )}
      <div className="water-grain" />
    </div>
  );
}
