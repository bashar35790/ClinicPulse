'use client';

import { useEffect, useState } from 'react';

export default function HomePage() {
  const [health, setHealth] = useState<string>('Checking backend...');

  useEffect(() => {
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
    fetch(`${apiUrl}/health`)
      .then((res) => res.json())
      .then((data) => setHealth(`Backend OK (${data.timestamp})`))
      .catch(() => setHealth('Backend unreachable'));
  }, []);

  return (
    <main className="mx-auto max-w-2xl p-8">
      <h1 className="text-2xl font-bold">ClinicPulse</h1>
      <p className="mt-2 text-sm text-slate-600">{health}</p>
    </main>
  );
}
