import React, { useCallback, useEffect, useState } from "react"
import { Keyboard } from "lucide-react"

import { Button } from "./button"
import {
  formatShortcutBinding,
  keyboardEventToBinding,
  type ShortcutBinding,
} from "@imify/stores/shortcuts"

interface ShortcutBindingInputProps {
  value: ShortcutBinding | null
  onChange: (value: ShortcutBinding | null) => void
  className?: string
}

export function ShortcutBindingInput({
  value,
  onChange,
  className = "",
}: ShortcutBindingInputProps) {
  const [isCapturing, setIsCapturing] = useState(false)

  const stopCapture = useCallback(() => {
    setIsCapturing(false)
  }, [])

  useEffect(() => {
    if (!isCapturing) return

    const onKeyDown = (event: KeyboardEvent) => {
      event.preventDefault()
      event.stopPropagation()

      if (event.key === "Escape") {
        stopCapture()
        return
      }

      if (event.key === "Backspace" || event.key === "Delete") {
        onChange(null)
        stopCapture()
        return
      }

      const nextBinding = keyboardEventToBinding(event)
      if (!nextBinding) {
        return
      }

      onChange(nextBinding)
      stopCapture()
    }

    window.addEventListener("keydown", onKeyDown, { capture: true })
    return () => window.removeEventListener("keydown", onKeyDown, { capture: true })
  }, [isCapturing, onChange, stopCapture])

  return (
    <div className={className}>
      <Button
        type="button"
        size="sm"
        variant={isCapturing ? "primary" : "outline"}
        className="h-8 w-full min-w-[116px] justify-center gap-1.5 rounded-md px-2.5 font-mono text-xs"
        onClick={() => setIsCapturing((current) => !current)}
      >
        <Keyboard size={13} className="shrink-0 opacity-75" />
        <span className="truncate">
          {isCapturing ? "Press shortcut..." : formatShortcutBinding(value)}
        </span>
      </Button>
    </div>
  )
}

