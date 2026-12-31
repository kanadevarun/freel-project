import { useLayoutEffect, useState } from 'react';

// Places a dropdown list in fixed position under (or, when short of room, above) its field,
// so a scrolling pop-up does not cut it off. Closes when the page or pop-up scrolls.
export default function useFloatingList(anchorRef, open, onClose, maxHeight = 224) {
  const [style, setStyle] = useState(null);

  useLayoutEffect(() => {
    if (!open || !anchorRef.current) { setStyle(null); return undefined; }
    const r = anchorRef.current.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - 8;
    const up = below < Math.min(maxHeight, 160) && r.top > below;
    setStyle({
      position: 'fixed', left: r.left, minWidth: r.width, zIndex: 1000,
      maxHeight: Math.min(maxHeight, (up ? r.top : below) - 8),
      ...(up ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }),
    });
    const close = (e) => { if (!anchorRef.current?.parentElement?.contains(e.target)) onClose(); };
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', onClose);
    return () => { window.removeEventListener('scroll', close, true); window.removeEventListener('resize', onClose); };
  }, [open, anchorRef, onClose, maxHeight]);

  return style;
}
