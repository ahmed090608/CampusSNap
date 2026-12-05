import { useEffect, useState } from 'react';

interface Toast { id: number; text: string; kind: 'info' | 'error' | 'ok' }
let push: ((t: Omit<Toast, 'id'>) => void) | null = null;

export function toast(text: string, kind: Toast['kind'] = 'info') {
  push?.({ text, kind });
}

export default function Toaster() {
  const [items, setItems] = useState<Toast[]>([]);
  useEffect(() => {
    push = (t) => {
      const id = Date.now() + Math.random();
      setItems(x => [...x, { ...t, id }]);
      setTimeout(() => setItems(x => x.filter(i => i.id !== id)), 3500);
    };
    return () => { push = null; };
  }, []);
  return (
    <div className="toasts">
      {items.map(t => <div key={t.id} className={`toast ${t.kind}`}>{t.text}</div>)}
    </div>
  );
}
