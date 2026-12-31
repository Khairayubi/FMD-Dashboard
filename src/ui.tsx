import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, Copy, X } from 'lucide-react'

export function Brand() {
  return (
    <span className="brand">
      <img src="/mark.svg" width={34} height={38} alt="" />
      Tracepoint
    </span>
  )
}

export function Modal({
  title,
  close,
  children,
  wide = false,
}: {
  title: string
  close: () => void
  children: ReactNode
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={wide ? 'wide' : ''}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="dialog-box">
        <div className="dialog-head">
          <h2>{title}</h2>
          <button className="icon-button" aria-label="Close" onClick={close}>
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function CopyButton({ value, label }: { value: string; label: string }) {
  const [status, set] = useState('')
  useEffect(() => {
    if (status) {
      const timer = setTimeout(() => set(''), 1800)
      return () => clearTimeout(timer)
    }
  }, [status])
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      set('Copied')
    } catch {
      set('Copy unavailable')
    }
  }
  return (
    <button className="copy" onClick={copy} title={'Copy ' + label} aria-label={'Copy ' + label}>
      {status === 'Copied' ? <Check size={15} /> : <Copy size={15} />}
      {status && <span role="status">{status}</span>}
    </button>
  )
}

export function SearchField({
  label,
  value,
  setValue,
}: {
  label: string
  value: string
  setValue: (v: string) => void
}) {
  return (
    <input
      aria-label={label}
      type="search"
      placeholder={label}
      value={value}
      onChange={(e) => setValue(e.target.value)}
    />
  )
}
