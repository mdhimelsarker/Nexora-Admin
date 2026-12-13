import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from './cn'

export function Modal({
  open,
  onOpenChange,
  title,
  description,
  children,
  wide = false,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: string
  children: ReactNode
  wide?: boolean
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="modal-overlay">
          <Dialog.Content className={cn('modal', wide && 'modal-wide')} onOpenAutoFocus={(event) => event.preventDefault()}>
            <header className="modal-header">
              <div>
                <Dialog.Title className="modal-title">{title}</Dialog.Title>
                {description && <Dialog.Description className="modal-description">{description}</Dialog.Description>}
              </div>
              <Dialog.Close asChild>
                <button className="modal-close" aria-label="Close dialog"><X size={16} /></button>
              </Dialog.Close>
            </header>
            <div className="modal-content">{children}</div>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
