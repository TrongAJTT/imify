import React from "react"
import type { ButtonHTMLAttributes, ReactNode } from "react"

interface SecondaryButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode
}

export function SecondaryButton({ children, className, type = "button", ...rest }: SecondaryButtonProps) {
  const mergedClassName = [
    "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 hover:border-slate-300 dark:hover:bg-slate-700 transition-colors",
    className
  ]
    .filter(Boolean)
    .join(" ")

  return (
    <button className={mergedClassName} type={type} {...rest}>
      {children}
    </button>
  )
}

