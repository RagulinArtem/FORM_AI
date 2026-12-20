import { useState } from 'react'
import { ArrowRight, Bot, Check, ChevronRight, Database, ExternalLink, LoaderCircle, ShieldCheck, Sparkles } from 'lucide-react'
import { api } from '@/lib/api'
import type { Bootstrap, Recommendation } from '@/types'
import { PageHeader } from '@/components/PageHeader'

const readinessLabels = {
  increase: 'Небольшая прогрессия',
  maintain: 'Сохранить нагрузку',
  reduce: 'Снизить нагрузку',
}

export default function Coach({ data, onUpdate }: { data: Bootstrap; onUpdate: (data: Bootstrap) => void }) {
  const [recommendation, setRecommendation] = useState<Recommendation | null>(data.recommendation)
  const [loading, setLoading] = useState(false)
  const [applying, setApplying] = useState(false)
  const [error, setError] = useState('')

  async function analyze() {
    setLoading(true)
    setError('')
    try { setRecommendation(await api.analyze()) }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Не удалось получить рекомендацию') }
    finally { setLoading(false) }
  }

  async function apply() {
    if (!recommendation) return
    setApplying(true)
    setError('')
    try {
      const updated = await api.apply(recommendation.id)
      onUpdate(updated)
      setRecommendation(updated.recommendation)
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Не удалось применить рекомендацию') }
    finally { setApplying(false) }
  }

  return (
    <div className="page coach-page">
      <PageHeader overline="LLM + реальные тренировки + проверенные правила" title="AI-тренер" description="Модель объясняет решение, но веса проходят серверную проверку: не больше +5% или −10% за шаг." action={<button type="button" className="primary-button" onClick={analyze} disabled={loading}>{loading ? <LoaderCircle className="spin" size={18} /> : <Sparkles size={18} />}{loading ? 'Анализируем…' : 'Новый анализ'}</button>} />

      <section className="coach-context">
        <div><Database size={20} /><span>Контекст запроса</span></div>
        <ul><li><Check size={15} />{Math.min(6, data.workouts.length)} последних тренировок</li><li><Check size={15} />{data.knowledge.exercises} карточек упражнений</li><li><Check size={15} />{data.knowledge.rules} правила адаптации</li><li><Check size={15} />{data.knowledge.sources} научных источника</li></ul>
      </section>

      {loading && <section className="ai-loading"><div className="ai-orb"><Bot size={30} /></div><h2>Сопоставляем нагрузку и восстановление</h2><p>LLM получает историю через сервер, а релевантные правила — из базы знаний.</p><div className="loading-line"><i /></div></section>}

      {!loading && !recommendation && <section className="coach-empty"><div className="ai-orb"><Bot size={32} /></div><p className="overline">Готов к разбору</p><h2>Что изменить в следующей тренировке?</h2><p>Запусти анализ после сохранённого занятия. AI увидит подходы, повторения, веса и RPE — не нужно описывать всё вручную.</p><button type="button" className="primary-button" onClick={analyze}><Sparkles size={18} />Проанализировать последнюю тренировку</button></section>}

      {!loading && recommendation && <>
        <section className="recommendation-hero">
          <div className="recommendation-top"><span className={`readiness ${recommendation.readiness}`}>{readinessLabels[recommendation.readiness]}</span><span className="model-name">{recommendation.mode === 'llm+rag' ? recommendation.model : 'Безопасный rule-based fallback'}</span></div>
          <h2>{recommendation.summary}</h2>
          <div className="safety-note"><ShieldCheck size={20} /><p>{recommendation.safetyNote}</p></div>
        </section>

        <div className="section-heading"><div><h2>План изменений</h2><p>Проверенные значения, которые можно применить к программе</p></div><span>{recommendation.changes.length} упражнения</span></div>
        <section className="changes-list">
          {recommendation.changes.map((change) => <article className="change-card" key={change.exerciseId}>
            <div><h3>{change.exerciseName}</h3><p>{change.rationale}</p></div>
            <div className={`weight-change ${change.action}`}><span>{change.currentWeight} кг</span><ArrowRight size={18} /><strong>{change.suggestedWeight} кг</strong></div>
          </article>)}
        </section>

        <section className="citations-panel"><h2>Источники из retrieval</h2>{recommendation.citations.map((source) => <a key={source.id} href={source.url} target="_blank" rel="noreferrer"><div><strong>{source.shortTitle}</strong><p>{source.note}</p></div><ExternalLink size={18} /></a>)}</section>

        <div className="apply-bar"><div><strong>{recommendation.status === 'applied' ? 'Рекомендация применена' : 'Обновить программу?'}</strong><span>{recommendation.status === 'applied' ? 'Новые веса уже стоят в следующей тренировке.' : 'Изменятся только указанные рабочие веса.'}</span></div><button type="button" className={recommendation.status === 'applied' ? 'secondary-button' : 'primary-button'} disabled={recommendation.status === 'applied' || applying} onClick={apply}>{recommendation.status === 'applied' ? <Check size={18} /> : <ChevronRight size={18} />}{recommendation.status === 'applied' ? 'Применено' : applying ? 'Применяем…' : 'Применить'}</button></div>
      </>}
      {error && <div className="error-banner" role="alert">{error}</div>}
    </div>
  )
}
