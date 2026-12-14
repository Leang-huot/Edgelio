import { useEffect, useState } from 'react';
import { getHealth } from '@/services/health.service';

type ApiState = 'checking' | 'online' | 'offline';

export default function App() {
  const [api, setApi] = useState<ApiState>('checking');

  useEffect(() => {
    getHealth()
      .then(() => setApi('online'))
      .catch(() => setApi('offline'));
  }, []);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-2 bg-slate-950 text-slate-100">
      <h1 className="text-3xl font-semibold">Edgelio</h1>
      <p className="text-sm text-slate-400">
        API: <span className={api === 'online' ? 'text-emerald-400' : 'text-amber-400'}>{api}</span>
      </p>
    </main>
  );
}
