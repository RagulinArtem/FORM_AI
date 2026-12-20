export function PageHeader({ overline, title, description, action }: { overline: string; title: string; description?: string; action?: React.ReactNode }) {
  return (
    <header className="page-header">
      <div><p className="overline">{overline}</p><h1>{title}</h1>{description && <p className="page-description">{description}</p>}</div>
      {action && <div className="page-action">{action}</div>}
    </header>
  )
}
