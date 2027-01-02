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

type OffsetConfig = Exclude<ToasterProps["offset"], undefined>
type OffsetObject = Extract<OffsetConfig, Record<string, unknown>>

const SAFE_TOP = "env(safe-area-inset-top, 0px)"
const SAFE_RIGHT = "env(safe-area-inset-right, 0px)"
const SAFE_BOTTOM = "env(safe-area-inset-bottom, 0px)"
const SAFE_LEFT = "env(safe-area-inset-left, 0px)"

const toCssLength = (value: string | number): string =>
  typeof value === "number" ? `${value}px` : value

const DEFAULT_OFFSET: OffsetObject = {
  bottom: `calc(24px + ${SAFE_BOTTOM})`,
  left: `calc(24px + ${SAFE_LEFT})`,
  right: `calc(24px + ${SAFE_RIGHT})`,
}

const DEFAULT_MOBILE_BOTTOM = `calc(16px + ${SAFE_BOTTOM})`
const DEFAULT_MOBILE_LEFT = `calc(16px + ${SAFE_LEFT})`
const DEFAULT_MOBILE_RIGHT = `calc(16px + ${SAFE_RIGHT})`
const DEFAULT_MOBILE_HORIZONTAL = `calc(16px + max(${SAFE_LEFT}, ${SAFE_RIGHT}))`

const DEFAULT_MOBILE_OFFSET: OffsetObject = {
  bottom: DEFAULT_MOBILE_BOTTOM,
  left: DEFAULT_MOBILE_HORIZONTAL,
  right: DEFAULT_MOBILE_HORIZONTAL,
}

function resolveDesktopOffset(
  override: ToasterProps["offset"]
): ToasterProps["offset"] {
  if (override === undefined) return DEFAULT_OFFSET
  if (typeof override === "object" && override !== null) {
    return {
      ...(override.top !== undefined
        ? { top: `max(${toCssLength(override.top)}, ${SAFE_TOP})` }
        : {}),
      bottom:
        override.bottom !== undefined
          ? `max(${toCssLength(override.bottom)}, ${SAFE_BOTTOM})`
          : DEFAULT_OFFSET.bottom,
      left:
        override.left !== undefined
          ? `max(${toCssLength(override.left)}, ${SAFE_LEFT})`
          : DEFAULT_OFFSET.left,
      right:
        override.right !== undefined
          ? `max(${toCssLength(override.right)}, ${SAFE_RIGHT})`
          : DEFAULT_OFFSET.right,
    }
  }
  const v = toCssLength(override)
  return {
    top: `max(${v}, ${SAFE_TOP})`,
    right: `max(${v}, ${SAFE_RIGHT})`,
    bottom: `max(${v}, ${SAFE_BOTTOM})`,
    left: `max(${v}, ${SAFE_LEFT})`,
  }
}

// Sonner 2.0.8 の @media (max-width: 600px) は width: calc(100% - var(--mobile-offset-left) * 2)
// を使用するため、左右候補値と左右安全域の最大値を left / right 双方へ適用する。
function resolveMobileOffset(
  override: ToasterProps["mobileOffset"]
): ToasterProps["mobileOffset"] {
  if (override === undefined) return DEFAULT_MOBILE_OFFSET
  if (typeof override === "object" && override !== null) {
    const leftCandidate =
      override.left !== undefined
        ? toCssLength(override.left)
        : DEFAULT_MOBILE_LEFT
    const rightCandidate =
      override.right !== undefined
        ? toCssLength(override.right)
        : DEFAULT_MOBILE_RIGHT
    const horizontal = `max(${leftCandidate}, ${rightCandidate}, ${SAFE_LEFT}, ${SAFE_RIGHT})`
    return {
      ...(override.top !== undefined
        ? { top: `max(${toCssLength(override.top)}, ${SAFE_TOP})` }
        : {}),
      bottom:
        override.bottom !== undefined
          ? `max(${toCssLength(override.bottom)}, ${SAFE_BOTTOM})`
          : DEFAULT_MOBILE_BOTTOM,
      left: horizontal,
      right: horizontal,
    }
  }
  const v = toCssLength(override)
  const horizontal = `max(${v}, ${SAFE_LEFT}, ${SAFE_RIGHT})`
  return {
    top: `max(${v}, ${SAFE_TOP})`,
    bottom: `max(${v}, ${SAFE_BOTTOM})`,
    left: horizontal,
    right: horizontal,
  }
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
  offset,
  mobileOffset,
  position = "bottom-left",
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
      position={position}
      offset={resolveDesktopOffset(offset)}
      mobileOffset={resolveMobileOffset(mobileOffset)}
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
