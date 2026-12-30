import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { limits, monthSpent } from '@/lib/limits';
import { isAdmin, spendReport, type SpendRow } from '@/lib/spend';

export const metadata: Metadata = { title: 'Расход · Lukarik' };

const usd = (value: number) => `$${value.toFixed(value > 0 && value < 0.1 ? 4 : 2)}`;
const count = new Intl.NumberFormat('ru');
const KIND_NAMES: Record<string, string> = {
  reply: 'Ответы', turn: 'Повороты', state: 'Память', scene_summary: 'Резюме сцен', arc_summary: 'Резюме арок',
};

export default async function SpendPage({ params }: { params: Promise<{ token: string }> }) {
  if (!isAdmin((await params).token)) notFound();
  const [spent, report] = await Promise.all([monthSpent(), spendReport()]);
  const max = limits();

  return (
    <main className="page stack">
      <h1>Расход</h1>
      <section className="panel">
        <p className="dim">С начала месяца</p>
        <p className="total">{usd(spent)} <span className="dim">из {usd(max.budget)}</span></p>
        <p className="dim">
          {spent >= max.budget ? 'Бюджет исчерпан, новые ответы остановлены.' : `Осталось ${usd(max.budget - spent)}.`}
          {report.unpriced > 0 && ` Вызовов без цены: ${report.unpriced}, в сумму они не вошли.`}
        </p>
        <p className="dim">Размышления: {Math.round(report.thought * 100)}% выхода. Из кэша: {Math.round(report.cached * 100)}% входа.</p>
      </section>
      <section className="panel">
        <h2>Люди</h2>
        <table>
          <thead><tr><th>Имя</th><th>Ответы сегодня</th><th>Повороты</th><th>Месяц</th></tr></thead>
          <tbody>
            {report.people.map((p, i) => (
              <tr key={i}><td>{p.name}</td><td>{p.posts} / {max.posts}</td><td>{p.turns} / {max.turns}</td><td>{usd(p.usd)}</td></tr>
            ))}
          </tbody>
        </table>
      </section>
      <Totals title="На что ушло" rows={report.kinds.map((r) => ({ ...r, name: KIND_NAMES[r.name] ?? r.name }))} />
      <Totals title="Модели" rows={report.models} />
      <Totals title="Последние 14 дней" rows={report.days} />
      {report.failures.length > 0 && (
        <section className="panel">
          <h2>Последние сбои</h2>
          <table>
            <thead><tr><th>Когда</th><th>Провайдер</th><th>Вид</th></tr></thead>
            <tbody>{report.failures.map((f, i) => <tr key={i}><td>{f.at}</td><td>{f.name}</td><td>{f.error}</td></tr>)}</tbody>
          </table>
        </section>
      )}
    </main>
  );
}

function Totals({ title, rows }: { title: string; rows: SpendRow[] }) {
  return (
    <section className="panel">
      <h2>{title}</h2>
      {rows.length ? (
        <table>
          <thead><tr><th></th><th>Вызовы</th><th>Токены</th><th>Сумма</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name}><td>{r.name}</td><td>{count.format(r.calls)}</td><td>{count.format(r.tokens_in + r.tokens_out)}</td><td>{usd(r.usd)}</td></tr>
            ))}
          </tbody>
        </table>
      ) : <p className="dim">Вызовов пока не было.</p>}
    </section>
  );
}
