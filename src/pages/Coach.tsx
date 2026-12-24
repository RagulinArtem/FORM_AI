import { useState } from 'react'
import { Activity, ArrowRight, Bot, Check, ChevronRight, Copy, Database, ExternalLink, LoaderCircle, MessageCircleQuestion, Minus, ShieldCheck, Sparkles, TrendingDown, TrendingUp } from 'lucide-react'
import { api } from '@/lib/api'
import type { Bootstrap, Recommendation, TechniqueAnswer } from '@/types'
import { PageHeader } from '@/components/PageHeader'

const readinessLabels = {
  increase: 'Небольшая прогрессия',
  maintain: 'Сохранить нагрузку',
  reduce: 'Снизить нагрузку',
}
const readinessIcons = { increase: TrendingUp, maintain: Minus, reduce: TrendingDown }

export default function Coach({ data, onUpdate }: { data: Bootstrap; onUpdate: (data: Bootstrap) => void }) {
  const [recommendation, setRecommendation] = useState<Recommendation | null>(data.recommendation)
  const [loading, setLoading] = useState(false)
  const [applying, setApplying] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')
  const [question, setQuestion] = useState('')
  const [asking, setAsking] = useState(false)
  const [techniqueAnswer, setTechniqueAnswer] = useState<TechniqueAnswer | null>(null)
  const ActiveReadinessIcon = recommendation ? readinessIcons[recommendation.readiness] : Minus

  async function askTechnique(event: React.FormEvent) {
    event.preventDefault()
    if (question.trim().length < 3) return
    setAsking(true)
    setTechniqueAnswer(null)
    try { setTechniqueAnswer(await api.askTechnique(question.trim())) }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Не удалось ответить на вопрос') }
    finally { setAsking(false) }
  }

  function copyEvidence() {
    if (!recommendation?.trace) return
    const trace = recommendation.trace
    const summary = [
      `Form AI · ${new Intl.DateTimeFormat('ru-RU', { dateStyle: 'long', timeStyle: 'short' }).format(new Date())}`,
      `Режим: ${recommendation.mode}`,
      `Модель: ${recommendation.model}`,
      `Latency: ${trace.latencyMs ? `${(trace.latencyMs / 1000).toFixed(1)} с` : '—'}`,
      `Tokens: вход ${trace.inputTokens} / выход ${trace.outputTokens}`,
      `Prompt: ${trace.promptVersion || '—'}`,
      `База знаний: ${trace.knowledgeVersion}`,
      `Retrieved IDs: ${trace.retrievedIds.join(', ') || '—'}`,
    ].join('\n')
    const fallback = () => {
      const area = document.createElement('textarea')
      area.value = summary
      area.style.position = 'fixed'
      area.style.opacity = '0'
      document.body.appendChild(area)
      area.select()
      document.execCommand('copy')
      area.remove()
    }
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(summary).catch(fallback)
    } else fallback()
    setCopied(true)
    window.setTimeout(() => setCopied(false), 2200)
  }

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
        <ul><li><Check size={15} />{Math.min(6, data.workouts.length)} последних тренировок</li><li><Check size={15} />{data.knowledge.exercises} карточек упражнений</li><li><Check size={15} />{data.knowledge.rules} правила адаптации</li><li><Check size={15} />{data.knowledge.sources} источников</li><li><Check size={15} />{data.knowledge.contributions} одобрено командой</li></ul>
      </section>

      {loading && <section className="ai-loading"><div className="ai-orb"><Bot size={30} /></div><h2>Сопоставляем нагрузку и восстановление</h2><p>LLM получает историю через сервер, а релевантные правила — из базы знаний.</p><div className="loading-line"><i /></div></section>}

      {!loading && !recommendation && <section className="coach-empty"><div className="ai-orb"><Bot size={32} /></div><p className="overline">Готов к разбору</p><h2>Что изменить в следующей тренировке?</h2><p>Запусти анализ после сохранённого занятия. AI увидит подходы, повторения, веса и RPE — не нужно описывать всё вручную.</p><button type="button" className="primary-button" onClick={analyze}><Sparkles size={18} />Проанализировать последнюю тренировку</button></section>}

      {!loading && recommendation && <>
        <section className="recommendation-hero">
          <div className="recommendation-top"><span className={`readiness ${recommendation.readiness}`}><ActiveReadinessIcon size={14} />{readinessLabels[recommendation.readiness]}</span><span className="model-name">{recommendation.mode === 'llm+rag' ? recommendation.model : 'Безопасный rule-based fallback'}</span></div>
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

        {recommendation.trace && <details className="trace-panel">
          <summary><Activity size={17} /><span>Трассировка AI-запроса</span><b>{recommendation.trace.latencyMs ? `${(recommendation.trace.latencyMs / 1000).toFixed(1)} с` : recommendation.mode}</b></summary>
          <div className="trace-grid"><div><span>Модель</span><strong title={recommendation.model}>{recommendation.model}</strong></div><div><span>База знаний</span><strong>{recommendation.trace.knowledgeVersion || data.knowledge.version}</strong></div><div><span>Retrieved IDs</span><strong>{recommendation.trace.retrievedIds?.length || 0}</strong></div><div><span>Токены вход / выход</span><strong>{recommendation.trace.inputTokens || 0} / {recommendation.trace.outputTokens || 0}</strong></div>{recommendation.trace.promptVersion && <div><span>Версия prompt</span><strong title={recommendation.trace.promptVersion}>{recommendation.trace.promptVersion}</strong></div>}</div>
          {recommendation.trace.fallbackReason && <p className="fallback-reason">Fallback: {recommendation.trace.fallbackReason}</p>}
          <div className="trace-ids">{recommendation.trace.retrievedIds?.map((id) => <code key={id}>{id}</code>)}</div>
          <div className="trace-actions"><button type="button" className="secondary-button" onClick={copyEvidence}><Copy size={15} />{copied ? 'Скопировано' : 'Скопировать сводку'}</button></div>
        </details>}

        <div className="apply-bar"><div><strong>{recommendation.status === 'applied' ? 'Рекомендация применена' : 'Обновить программу?'}</strong><span>{recommendation.status === 'applied' ? 'Новые веса уже стоят в следующей тренировке.' : 'Изменятся только указанные рабочие веса.'}</span></div><button type="button" className={recommendation.status === 'applied' ? 'secondary-button' : 'primary-button'} disabled={recommendation.status === 'applied' || applying} onClick={apply}>{recommendation.status === 'applied' ? <Check size={18} /> : <ChevronRight size={18} />}{recommendation.status === 'applied' ? 'Применено' : applying ? 'Применяем…' : 'Применить'}</button></div>
      </>}
      <section className="technique-panel">
        <div className="technique-heading"><MessageCircleQuestion size={22} /><div><h2>Вопрос о технике</h2><p>Ответ строится только по карточкам упражнений из базы знаний, со ссылками на источники.</p></div></div>
        <form className="technique-form" onSubmit={askTechnique}>
          <input value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Например: как правильно делать румынскую тягу?" maxLength={500} aria-label="Вопрос о технике упражнения" />
          <button type="submit" className="primary-button" disabled={asking || question.trim().length < 3}>{asking ? <LoaderCircle className="spin" size={18} /> : <MessageCircleQuestion size={18} />}{asking ? 'Ищем по карточкам…' : 'Спросить'}</button>
        </form>
        {techniqueAnswer && <article className="technique-answer">
          <div className="recommendation-top"><span className="model-name">{techniqueAnswer.mode === 'llm+rag' ? techniqueAnswer.model : 'Ответ по карточкам без LLM'}</span>{techniqueAnswer.trace?.latencyMs ? <span className="model-name">{(techniqueAnswer.trace.latencyMs / 1000).toFixed(1)} с</span> : null}</div>
          <p className="technique-answer-text">{techniqueAnswer.answer}</p>
          {techniqueAnswer.citations.length > 0 && <div className="technique-citations">{techniqueAnswer.citations.map((source) => <a key={source.id} href={source.url} target="_blank" rel="noreferrer"><strong>{source.shortTitle}</strong><ExternalLink size={15} /></a>)}</div>}
        </article>}
      </section>
      {error && <div className="error-banner" role="alert">{error}</div>}
    </div>
  )
}
