"use client"

import * as React from "react"
import { cn } from "cn"
import {
  IconAlertCircle,
  IconAlertTriangle,
  IconCircleCheck,
  IconInfoCircle,
  IconLoader2,
} from "@tabler/icons-react"
import { useTheme } from "@/providers/ThemeProvider"
import { Toaster as Sonner, type ToasterProps } from "sonner"

type ToasterWrapperProps = ToasterProps & {
  closeButtonAriaLabel?: string
}

const icons = {
  success: (
    <IconCircleCheck size={16} strokeWidth={1.75} aria-hidden="true" />
  ),
  info: <IconInfoCircle size={16} strokeWidth={1.75} aria-hidden="true" />,
  warning: (
    <IconAlertTriangle size={16} strokeWidth={1.75} aria-hidden="true" />
  ),
  error: <IconAlertCircle size={16} strokeWidth={1.75} aria-hidden="true" />,
  loading: (
    <IconLoader2
      size={16}
      strokeWidth={1.75}
      className="animate-spin motion-reduce:animate-none"
      aria-hidden="true"
    />
  ),
}

const Toaster = ({
  closeButtonAriaLabel,
  toastOptions,
  className,
  style,
  ...props
}: ToasterWrapperProps) => {
  const { theme, resolvedTheme } = useTheme()
  const sectionRef = React.useRef<HTMLElement>(null)

  React.useEffect(() => {
    const node = sectionRef.current
    if (!node) return

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return
      const active = document.activeElement
      if (!(active instanceof Element)) return

      const activeToast = active.closest<HTMLElement>("[data-sonner-toast]")
      if (!activeToast || activeToast.dataset.front !== "false") return

      const frontToast = node.querySelector<HTMLElement>(
        '[data-sonner-toast][data-front="true"]'
      )
      if (frontToast && frontToast !== activeToast && !frontToast.contains(active)) {
        frontToast.focus()
      }
    }

    node.addEventListener("keydown", handleKeyDown)
    return () => node.removeEventListener("keydown", handleKeyDown)
  }, [])

  return (
    <Sonner
      ref={sectionRef}
      theme={(resolvedTheme ?? theme) as ToasterProps["theme"]}
      position="top-right"
      closeButton
      richColors={false}
      icons={icons}
      className={cn("toaster group", className)}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
          ...style,
        } as React.CSSProperties
      }
      toastOptions={{
        ...toastOptions,
        closeButtonAriaLabel:
          closeButtonAriaLabel ??
          toastOptions?.closeButtonAriaLabel ??
          "Close",
      }}
      {...props}
    />
  )
}

export { Toaster }
