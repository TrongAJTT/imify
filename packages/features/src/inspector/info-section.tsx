import React, { useState, type ReactNode } from "react"
import { ChevronDown, ChevronRight } from "lucide-react"
import { Kicker } from "@imify/ui"

interface InfoSectionProps {
  title: string
  icon?: ReactNode
  badge?: ReactNode
  defaultOpen?: boolean
  collapsible?: boolean
  onOpenChange?: (open: boolean) => void
  children: ReactNode
}

export function InfoSection({
  title,
  icon,
  badge,
  defaultOpen = true,
  collapsible = true,
  onOpenChange,
  children,
}: InfoSectionProps) {
  const [open, setOpen] = useState(defaultOpen)

  const toggle = () => {
    const next = !open
    setOpen(next)
    onOpenChange?.(next)
  }
  const isOpen = collapsible ? open : true

  return (
    <div className="overflow-hidden rounded-md border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/40">
      <div className="flex items-center justify-between border-b border-slate-200/80 bg-slate-50/70 transition-colors dark:border-slate-800 dark:bg-slate-900/60">
        {collapsible ? (
          <button
            type="button"
            className="flex flex-1 items-center gap-2 px-3.5 py-2 text-left hover:bg-slate-100/80 dark:hover:bg-slate-800/60"
            onClick={toggle}
          >
            <span className="flex-shrink-0 text-slate-400 dark:text-slate-500">
              {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </span>
            {icon && (
              <span className="flex-shrink-0 text-slate-500 dark:text-slate-400">{icon}</span>
            )}
            <Kicker className="flex-1">{title}</Kicker>
          </button>
        ) : (
          <div className="flex flex-1 items-center gap-2 px-3.5 py-2 text-left">
            {icon && (
              <span className="flex-shrink-0 text-slate-500 dark:text-slate-400">{icon}</span>
            )}
            <Kicker className="flex-1">{title}</Kicker>
          </div>
        )}
        {badge ? <div className="px-3.5 py-1.5">{badge}</div> : null}
      </div>
      <div
        className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
          isOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
        }`}
      >
        <div className="overflow-hidden">
          <div className="px-3.5 py-3">{children}</div>
        </div>
      </div>
    </div>
  )
}

export function InfoRow({
  label,
  value,
  mono,
}: {
  label: string
  value: ReactNode
  mono?: boolean
}) {
  return (
    <div className="flex items-start justify-between gap-3 py-1.5 text-xs">
      <span className="min-w-[100px] flex-shrink-0 text-slate-500 dark:text-slate-400">
        {label}
      </span>
      <span
        className={`break-all text-right tabular-nums text-slate-800 dark:text-slate-200 ${
          mono ? "font-mono" : ""
        }`}
      >
        {value}
      </span>
    </div>
  )
}
