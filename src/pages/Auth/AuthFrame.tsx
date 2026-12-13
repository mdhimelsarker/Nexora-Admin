import { useState, type ReactNode } from 'react'

export function AuthFrame({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  const [currentYear] = useState(() => new Date().getFullYear())
  return (
    <main className="auth-page">
      <section className="auth-card">
        <div className="auth-brand">
          <span className="brand-mark">N</span>
          <span><strong>NEXORA</strong><small>WORKFORCE MANAGEMENT</small></span>
        </div>
        <div className="auth-heading">
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
        {children}
      </section>
      <footer className="auth-footer">© {currentYear} NEXORA TECHNOLOGIES</footer>
    </main>
  )
}
