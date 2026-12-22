import { useEffect, useState } from 'react'
import { BookPlus, Check, CheckCircle2, Download, ExternalLink, FileDown, FlaskConical, MessageSquareText, ShieldCheck, XCircle } from 'lucide-react'
import { api } from '@/lib/api'
import type { Bootstrap, ContributionInput, ExerciseDetails, FeedbackEntry, KnowledgeContribution, OperationalMetrics } from '@/types'
import { PageHeader } from '@/components/PageHeader'

const scenarioLabels = { workout: 'Журнал тренировки', coach: 'AI-рекомендация', mobile: 'Мобильный интерфейс', knowledge: 'База знаний', other: 'Другое' }
const statusLabels = { draft: 'Черновик', reviewed: 'Источник проверен', approved: 'В retrieval', rejected: 'Отклонено' }

export default function Team({ data, library, onUpdate }: { data: Bootstrap; library: ExerciseDetails[]; onUpdate: (data: Bootstrap) => void }) {
  const [tab, setTab] = useState<'feedback' | 'knowledge'>('feedback')
  const [feedback, setFeedback] = useState<FeedbackEntry[]>([])
  const [contributions, setContributions] = useState<KnowledgeContribution[]>([])
  const [metrics, setMetrics] = useState<OperationalMetrics | null>(null)
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [feedbackForm, setFeedbackForm] = useState({
    scenario: 'workout' as FeedbackEntry['scenario'],
    result: 'passed' as FeedbackEntry['result'],
    rating: 5,
    comment: '',
    device: /Mobi|Android/i.test(navigator.userAgent) ? 'Телефон · мобильный браузер' : 'Компьютер · браузер',
  })
  const [knowledgeForm, setKnowledgeForm] = useState<ContributionInput>({
    kind: 'rule', title: '', claim: '', exerciseId: '', sourceTitle: '', sourceUrl: '', sourceIdentifier: '', locator: '',
  })

  useEffect(() => {
    Promise.all([api.feedback(), api.contributions(), api.metrics()]).then(([feedbackData, contributionData, metricData]) => {
      setFeedback(feedbackData.feedback)
      setContributions(contributionData.contributions)
      setMetrics(metricData)
    }).catch((reason) => setError(reason instanceof Error ? reason.message : 'Не удалось загрузить данные команды'))
  }, [])

  async function submitFeedback(event: React.FormEvent) {
    event.preventDefault()
    setBusy('feedback')
    setError('')
    setNotice('')
    try {
      const created = await api.submitFeedback({ ...feedbackForm, aiMode: data.recommendation?.mode || 'AI не запускался' })
      setFeedback((items) => [created, ...items])
      setFeedbackForm((form) => ({ ...form, comment: '' }))
      setMetrics(await api.metrics())
      setNotice('Результат сохранён. Артём увидит его в общем списке.')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Не удалось сохранить результат') }
    finally { setBusy('') }
  }

  function exportFeedback() {
    const rows = [
      ['Профиль', 'Сценарий', 'Результат', 'Оценка', 'Комментарий', 'Устройство', 'AI mode', 'Дата'],
      ...feedback.map((item) => [item.profileName, scenarioLabels[item.scenario], item.result, item.rating || '', item.comment, item.device, item.aiMode, item.createdAt]),
    ]
    const escape = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`
    const csv = `\uFEFF${rows.map((row) => row.map(escape).join(';')).join('\n')}`
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `form-ai-feedback-${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  function exportMetrics() {
    if (!metrics) return
    const snapshotDate = new Date()
    const rows = [
      ['Дата снимка', 'AI-анализов', 'LLM-анализов', 'LLM success, %', 'Latency p95, мс', 'Input tokens', 'Output tokens', 'Отзывов команды', 'Сценарии пройдены, %', 'RAG ожидает модерации'],
      [snapshotDate.toISOString(), metrics.analyses, metrics.llmAnalyses, metrics.llmRate, metrics.p95LatencyMs, metrics.inputTokens, metrics.outputTokens, metrics.feedback, metrics.feedbackPassRate, metrics.pendingContributions],
    ]
    const escape = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`
    const csv = `\uFEFF${rows.map((row) => row.map(escape).join(';')).join('\n')}`
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `form-ai-metrics-${snapshotDate.toISOString().slice(0, 10)}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  async function submitKnowledge(event: React.FormEvent) {
    event.preventDefault()
    setBusy('knowledge')
    setError('')
    setNotice('')
    try {
      const created = await api.submitContribution(knowledgeForm)
      setContributions((items) => [created, ...items])
      setKnowledgeForm({ kind: 'rule', title: '', claim: '', exerciseId: '', sourceTitle: '', sourceUrl: '', sourceIdentifier: '', locator: '' })
      setNotice('Черновик сохранён. В AI-контекст он попадёт только после проверки и одобрения.')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Не удалось сохранить материал') }
    finally { setBusy('') }
  }

  async function moderate(id: string, status: KnowledgeContribution['status']) {
    setBusy(id)
    setError('')
    try {
      const result = await api.moderateContribution(id, status)
      setContributions(result.contributions)
      onUpdate(await api.bootstrap())
      setNotice(status === 'approved' ? 'Материал одобрен и будет учитываться в следующем AI-анализе.' : 'Статус материала обновлён.')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Не удалось обновить статус') }
    finally { setBusy('') }
  }

  return (
    <div className="page team-page">
      <PageHeader overline="Quality · Evaluation · Feedback loop" title="Тест и база знаний" description="Каждый участник тестирует свой профиль. Результаты и карточки источников собираются здесь, без ручной сводки в мессенджере." />

      <div className="team-tabs" role="tablist" aria-label="Разделы командной работы">
        <button type="button" role="tab" aria-selected={tab === 'feedback'} className={tab === 'feedback' ? 'active' : ''} onClick={() => setTab('feedback')}><FlaskConical size={18} />Сценарии и обратная связь</button>
        <button type="button" role="tab" aria-selected={tab === 'knowledge'} className={tab === 'knowledge' ? 'active' : ''} onClick={() => setTab('knowledge')}><BookPlus size={18} />Материалы для RAG</button>
      </div>

      {metrics && <>
        <div className="section-heading metrics-heading">
          <div><h2>Живые метрики MVP</h2><p>Фиксируются автоматически в SQLite при каждом AI-запросе и отзыве</p></div>
          {data.isModerator && <button type="button" className="secondary-button export-button" onClick={exportMetrics}><FileDown size={16} />Экспорт метрик</button>}
        </div>
        <section className="quality-metrics" aria-label="Операционные метрики MVP">
          <div><span>AI-анализов</span><strong>{metrics.analyses}</strong><small>{metrics.llmAnalyses} через LLM</small></div>
          <div><span>LLM success</span><strong>{metrics.analyses ? `${metrics.llmRate}%` : '—'}</strong><small>остальное — fallback</small></div>
          <div><span>Latency p95</span><strong>{metrics.p95LatencyMs ? `${(metrics.p95LatencyMs / 1000).toFixed(1)} с` : '—'}</strong><small>по сохранённым traces</small></div>
          <div><span>Токены</span><strong>{(metrics.inputTokens + metrics.outputTokens).toLocaleString('ru-RU')}</strong><small>вход {metrics.inputTokens.toLocaleString('ru-RU')} · выход {metrics.outputTokens.toLocaleString('ru-RU')}</small></div>
          <div><span>Сценарии пройдены</span><strong>{metrics.feedback ? `${metrics.feedbackPassRate}%` : '—'}</strong><small>{metrics.feedback} ответов команды</small></div>
          <div><span>RAG очередь</span><strong>{metrics.pendingContributions}</strong><small>материалов ждут модерации</small></div>
        </section>
      </>}

      {error && <div className="error-banner" role="alert">{error}</div>}

      {tab === 'feedback' && <div className="team-layout" role="tabpanel">
        <form className="team-form" onSubmit={submitFeedback}>
          <div className="form-heading"><div className="form-icon"><MessageSquareText size={22} /></div><div><h2>Зафиксировать результат</h2><p>Один запуск сценария — одна запись</p></div></div>
          <label>Сценарий<select value={feedbackForm.scenario} onChange={(event) => setFeedbackForm({ ...feedbackForm, scenario: event.target.value as FeedbackEntry['scenario'] })}>{Object.entries(scenarioLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <div className="form-row"><label>Итог<select value={feedbackForm.result} onChange={(event) => setFeedbackForm({ ...feedbackForm, result: event.target.value as FeedbackEntry['result'] })}><option value="passed">Сценарий пройден</option><option value="issue">Есть проблема</option></select></label><label>Оценка UX<select value={feedbackForm.rating} onChange={(event) => setFeedbackForm({ ...feedbackForm, rating: Number(event.target.value) })}>{[5, 4, 3, 2, 1].map((value) => <option key={value} value={value}>{value} / 5</option>)}</select></label></div>
          <label>Что проверено и что произошло<textarea required minLength={3} maxLength={3000} rows={5} value={feedbackForm.comment} placeholder="Например: сохранил 12 подходов, объём на дашборде пересчитался…" onChange={(event) => setFeedbackForm({ ...feedbackForm, comment: event.target.value })} /></label>
          <label>Устройство и браузер<input required maxLength={240} value={feedbackForm.device} onChange={(event) => setFeedbackForm({ ...feedbackForm, device: event.target.value })} /></label>
          <p className="form-hint">AI-режим текущего профиля: <b>{data.recommendation?.mode || 'ещё не запускался'}</b></p>
          <button type="submit" className="primary-button w-full" disabled={busy === 'feedback'}><Check size={18} />{busy === 'feedback' ? 'Сохраняем…' : 'Сохранить результат'}</button>
        </form>

        <section className="team-results">
          <div className="section-heading"><div><h2>{data.isModerator ? 'Результаты всей команды' : 'Мои результаты'}</h2><p>{feedback.length} записей · комментарии попадают в feedback loop</p></div>{data.isModerator && <button type="button" className="secondary-button export-button" disabled={!feedback.length} onClick={exportFeedback}><Download size={16} />CSV</button>}</div>
          {!feedback.length && <div className="team-empty"><FlaskConical size={28} /><h3>Пока нет результатов</h3><p>Пройдите один сценарий и зафиксируйте фактический итог.</p></div>}
          <div className="feedback-list">{feedback.map((item) => <article className="feedback-item" key={item.id}>
            <div className="feedback-top"><span className={`result-badge ${item.result}`}>{item.result === 'passed' ? <CheckCircle2 size={15} /> : <XCircle size={15} />}{item.result === 'passed' ? 'Пройдено' : 'Проблема'}</span><span>{new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(`${item.createdAt.replace(' ', 'T')}Z`))}</span></div>
            <h3>{scenarioLabels[item.scenario]} <span>· {item.rating || '—'}/5</span></h3><p>{item.comment}</p>
            <footer><span>{item.profileName}</span><span>{item.device}</span><span>{item.aiMode}</span></footer>
          </article>)}</div>
        </section>
      </div>}

      {tab === 'knowledge' && <div className="team-layout" role="tabpanel">
        <form className="team-form knowledge-form" onSubmit={submitKnowledge}>
          <div className="form-heading"><div className="form-icon"><BookPlus size={22} /></div><div><h2>Добавить проверяемый вывод</h2><p>Черновик → проверка → одобрение</p></div></div>
          <div className="form-row"><label>Тип<select value={knowledgeForm.kind} onChange={(event) => setKnowledgeForm({ ...knowledgeForm, kind: event.target.value as ContributionInput['kind'] })}><option value="rule">Правило нагрузки</option><option value="exercise">Карточка упражнения</option></select></label>{knowledgeForm.kind === 'exercise' && <label>Упражнение<select value={knowledgeForm.exerciseId || ''} onChange={(event) => setKnowledgeForm({ ...knowledgeForm, exerciseId: event.target.value })}><option value="">Общая карточка</option>{library.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}</div>
          <label>Название карточки<input required minLength={3} maxLength={180} value={knowledgeForm.title} placeholder="Например: прогрессия при низком RPE" onChange={(event) => setKnowledgeForm({ ...knowledgeForm, title: event.target.value })} /></label>
          <label>Собственная формулировка вывода<textarea required minLength={10} maxLength={2400} rows={4} value={knowledgeForm.claim} placeholder="Что именно система может рекомендовать и при каких условиях?" onChange={(event) => setKnowledgeForm({ ...knowledgeForm, claim: event.target.value })} /></label>
          <label>Полное название источника<input required minLength={3} maxLength={320} value={knowledgeForm.sourceTitle} onChange={(event) => setKnowledgeForm({ ...knowledgeForm, sourceTitle: event.target.value })} /></label>
          <label>DOI / PMID / URL источника<input required type="url" value={knowledgeForm.sourceUrl} placeholder="https://pubmed.ncbi.nlm.nih.gov/…" onChange={(event) => setKnowledgeForm({ ...knowledgeForm, sourceUrl: event.target.value })} /></label>
          <label>Идентификатор источника <span className="optional">необязательно</span><input maxLength={240} value={knowledgeForm.sourceIdentifier} placeholder="DOI или PMID" onChange={(event) => setKnowledgeForm({ ...knowledgeForm, sourceIdentifier: event.target.value })} /></label>
          <label>Точный локатор<textarea required minLength={3} maxLength={600} rows={2} value={knowledgeForm.locator} placeholder="Раздел, страница, таблица или пункт источника" onChange={(event) => setKnowledgeForm({ ...knowledgeForm, locator: event.target.value })} /></label>
          <p className="form-hint"><ShieldCheck size={15} />Не добавляйте диагнозы, лечение и выводы, которых нет в источнике.</p>
          <button type="submit" className="primary-button w-full" disabled={busy === 'knowledge'}><BookPlus size={18} />{busy === 'knowledge' ? 'Сохраняем…' : 'Отправить на проверку'}</button>
        </form>

        <section className="team-results">
          <div className="section-heading"><div><h2>{data.isModerator ? 'Очередь модерации' : 'Мои материалы'}</h2><p>Версия базы: {data.knowledge.version} · одобрено {data.knowledge.contributions}</p></div></div>
          {!contributions.length && <div className="team-empty"><BookPlus size={28} /><h3>Очередь пуста</h3><p>Добавьте один вывод с точной ссылкой на первоисточник.</p></div>}
          <div className="contribution-list">{contributions.map((item) => <article className="contribution-item" key={item.id}>
            <div className="feedback-top"><span className={`knowledge-status ${item.status}`}>{statusLabels[item.status]}</span><span>{item.kind === 'rule' ? 'Правило' : 'Упражнение'}</span></div>
            <h3>{item.title}</h3><p>{item.claim}</p>
            <a href={item.sourceUrl} target="_blank" rel="noreferrer" className="contribution-source"><span><b>{item.sourceTitle}</b><small>{item.locator}</small></span><ExternalLink size={16} /></a>
            <footer><span>Автор: {item.profileName}</span>{item.reviewerName && <span>Проверил: {item.reviewerName}</span>}</footer>
            {data.isModerator && <div className="moderation-actions">
              {item.status === 'draft' && <button type="button" className="secondary-button" disabled={busy === item.id} onClick={() => moderate(item.id, 'reviewed')}><ShieldCheck size={16} />Источник проверен</button>}
              {item.status === 'reviewed' && <button type="button" className="primary-button" disabled={busy === item.id} onClick={() => moderate(item.id, 'approved')}><Check size={16} />Одобрить в RAG</button>}
              {item.status === 'rejected' && <button type="button" className="secondary-button" disabled={busy === item.id} onClick={() => moderate(item.id, 'draft')}>Вернуть в черновики</button>}
              {!['approved', 'rejected'].includes(item.status) && <button type="button" className="text-button danger" disabled={busy === item.id} onClick={() => moderate(item.id, 'rejected')}>Отклонить</button>}
            </div>}
          </article>)}</div>
        </section>
      </div>}
      {notice && <div className="toast" role="status" aria-live="polite">{notice}</div>}
    </div>
  )
}
