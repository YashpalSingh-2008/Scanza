import { useEffect, useMemo } from 'react';
import * as THREE from 'three';

interface ThreePillLabelProps {
  text: string;
  active: boolean;
  position?: [number, number, number];
}

/**
 * Pure Three.js high-DPI CanvasTexture sprite badge.
 * Replaces @react-three/drei <Html> nested ReactDOM.createRoot portals,
 * eliminating React 19 synchronous unmount & removeChild errors on route navigation.
 */
export function ThreePillLabel({
  text,
  active,
  position = [0, -0.95, 0],
}: ThreePillLabelProps) {
  const { texture, scaleX, scaleY } = useMemo(() => {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const dpr = 2;
    const height = 44;
    const font = '600 17px Inter, -apple-system, BlinkMacSystemFont, sans-serif';

    let textWidth = 100;
    if (ctx) {
      ctx.font = font;
      textWidth = Math.ceil(ctx.measureText(text).width);
    }

    const width = Math.max(96, textWidth + 38);
    canvas.width = width * dpr;
    canvas.height = height * dpr;

    if (ctx) {
      ctx.scale(dpr, dpr);
      const r = height / 2;
      ctx.beginPath();
      ctx.moveTo(r, 1);
      ctx.lineTo(width - r, 1);
      ctx.arcTo(width - 1, 1, width - 1, height - 1, r);
      ctx.lineTo(r, height - 1);
      ctx.arcTo(1, height - 1, 1, 1, r);
      ctx.closePath();

      ctx.fillStyle = active ? '#EC6745' : '#FAF7F5';
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = active ? '#234E4B' : '#CBBDB6';
      ctx.stroke();

      ctx.font = font;
      ctx.fillStyle = active ? '#FAF7F5' : '#234E4B';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, width / 2, height / 2 + 0.5);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;

    const worldH = 0.44;
    const worldW = worldH * (width / height);
    return { texture: tex, scaleX: worldW, scaleY: worldH };
  }, [text, active]);

  useEffect(() => {
    return () => {
      texture.dispose();
    };
  }, [texture]);

  return (
    <sprite position={position} scale={[scaleX, scaleY, 1]} renderOrder={10}>
      <spriteMaterial map={texture} transparent depthTest={false} />
    </sprite>
  );
}
