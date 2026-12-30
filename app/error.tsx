'use client';

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="page stack">
      <h1>Страница не открылась</h1>
      <p>Сохранённые посты на месте. Попробуйте ещё раз.</p>
      <div><button className="btn primary" onClick={reset}>Открыть снова</button></div>
    </main>
  );
}
