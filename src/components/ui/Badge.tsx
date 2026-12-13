import type { HTMLAttributes } from 'react'
import { cn } from './cn'

export type BadgeTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral' | 'purple'

export function Badge({
  tone = 'neutral',
  dot = false,
  className,
  children,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { tone?: BadgeTone; dot?: boolean }) {
  return (
    <span className={cn('badge', `badge-${tone}`, className)} {...props}>
      {dot && <span className="badge-dot" />}
      {children}
    </span>
  )
}
