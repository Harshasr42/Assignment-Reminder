import { Heart } from 'lucide-react';
import { useEffect, type CSSProperties } from 'react';

const HEARTS = Array.from({ length: 16 }, (_, i) => ({
  '--x': `${Math.round(Math.cos((i / 16) * Math.PI) * 46)}vw`,
  '--y': `${-38 - ((i * 7) % 5) * 8}vh`,
  '--turn': `${((i * 53) % 120) - 60}deg`,
  '--size': `${18 + ((i * 11) % 4) * 6}px`,
  animationDelay: `${(i % 4) * 45}ms`,
}) as CSSProperties);

// A short burst of hearts when everything due today is done
export function Celebration({ onEnd }: { onEnd: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onEnd, 1700);
    return () => clearTimeout(timer);
  }, []);
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-40 overflow-hidden">
      {HEARTS.map((style, i) => (
        <Heart key={i} fill="currentColor" className="burst absolute bottom-24 left-1/2 text-brand" style={style} />
      ))}
    </div>
  );
}
