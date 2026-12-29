import React, { useEffect, useRef, useState, type ButtonHTMLAttributes, type CSSProperties, type SVGProps } from "react";
import { ICON_PATH_1, ICON_PATH_2 } from "./brand";
import type {
  AtPassport,
  AtPassportAutoStartOptions,
  AtPassportCustomParams,
  AtPassportLang,
  AtPassportStartOptions,
  HandleAssistResult,
} from "./core";
import { AtPassportUI } from "./brand";

export { AtPassportUI } from "./brand";

/**
 * Props for the AtPassportIcon component.
 */
export interface AtPassportIconProps extends SVGProps<SVGSVGElement> {
  /**
   * The size of the icon (width and height).
   * Can be a number (px) or a string (e.g., "2rem").
   * Defaults to 24.
   */
  size?: number | string;
}

/**
 * AtPassport Icon Component.
 * A React SVG component representing the AtPassport logo.
 *
 * @param props Props for the SVG element, including optional `size`.
 */
export const AtPassportIcon = ({ size = 24, ...props }: AtPassportIconProps) => {
  return (
    <svg
      version="1.1"
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 128 128"
      fill="currentColor"
      {...props}
    >
      <path
        d={ICON_PATH_1}
        transform="translate(54.3,21.1)"
      />
      <path
        d={ICON_PATH_2}
        transform="translate(6.8,97.9)"
      />
    </svg>
  );
};

export interface AtPassportButtonProps<R extends string = never>
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onClick" | "onError" | "onSelect"> {
  /** Configured `AtPassport` client instance. */
  passport: AtPassport<R>;
  /** Called when FedCM returns a selected handle hint. */
  onSelect?: (result: HandleAssistResult) => void | Promise<void>;
  /** Called when `start()` or `onSelect` throws an error. */
  onError?: (error: unknown) => void;
  /** Custom parameters forwarded when redirecting to @passport. */
  customParams?: [R] extends [never]
    ? AtPassportCustomParams
    : AtPassportCustomParams & Record<R, string>;
  /** Same-origin URL or path to redirect to when falling back from FedCM. */
  fallbackUrl?: string;
  /** Optional input element to auto-fill when FedCM succeeds. */
  targetInput?: HTMLInputElement;
  /**
   * Automatically starts a direct redirect login when the page URL contains
   * `?<param>=1`. Pass `true` to use the default `atpstart`, or a custom parameter name.
   */
  autoStart?: boolean | string;
  /** Label language override (defaults to `passport.lang` or `"en"`). */
  lang?: AtPassportLang;
  /** Visual variant. Defaults to `"filled"`. */
  variant?: "filled" | "outline";
  /** Icon size in pixels or CSS length. Defaults to `20`. */
  iconSize?: number | string;
}

const BUTTON_BASE_STYLE: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: "0.5rem",
  padding: "0.625rem 1.25rem",
  borderRadius: "9999px",
  fontSize: "0.9375rem",
  fontWeight: 600,
  lineHeight: 1.2,
  cursor: "pointer",
  fontFamily: "inherit",
  transition: "opacity 120ms ease",
};

const BUTTON_VARIANT_STYLES: Record<"filled" | "outline", CSSProperties> = {
  filled: {
    backgroundColor: "#228be6",
    color: "#ffffff",
    border: "1px solid transparent",
  },
  outline: {
    backgroundColor: "transparent",
    color: "#1971c2",
    border: "1px solid #228be6",
  },
};

/**
 * Drop-in "Login with @passport" button.
 * Styled with inline styles so no external CSS import is required; override
 * with `className`, `style`, or `variant`.
 */
export function AtPassportButton<R extends string = never>({
  passport,
  onSelect,
  onError,
  customParams,
  fallbackUrl,
  targetInput,
  autoStart,
  lang,
  variant = "filled",
  iconSize = 20,
  type = "button",
  disabled,
  style,
  children,
  ...rest
}: AtPassportButtonProps<R>) {
  const [pending, setPending] = useState(false);
  const autoStartedRef = useRef(false);
  const resolvedLang = lang ?? passport.lang ?? "en";
  const label = children ?? AtPassportUI[resolvedLang].title;
  const isDisabled = Boolean(disabled) || pending;

  useEffect(() => {
    if (!autoStart || autoStartedRef.current) return;
    try {
      const autoStartOptions = {
        param: typeof autoStart === "string" ? autoStart : undefined,
        customParams,
        fallbackUrl,
      } as AtPassportAutoStartOptions<R>;
      const started = passport.autoStart(...([autoStartOptions] as Parameters<AtPassport<R>["autoStart"]>));
      if (started) {
        autoStartedRef.current = true;
      }
    } catch (error) {
      onError?.(error);
    }
  }, [autoStart, passport, customParams, fallbackUrl, onError]);

  const handleClick = async () => {
    if (isDisabled) return;
    setPending(true);
    try {
      const startOptions = {
        customParams,
        fallbackUrl,
        targetInput,
        onError,
      } as AtPassportStartOptions<R>;
      const result = await passport.start(...([startOptions] as Parameters<AtPassport<R>["start"]>));
      if (result) {
        await onSelect?.(result);
      }
    } catch (error) {
      onError?.(error);
    } finally {
      setPending(false);
    }
  };

  return (
    <button
      {...rest}
      type={type}
      disabled={isDisabled}
      onClick={() => {
        void handleClick();
      }}
      style={{
        ...BUTTON_BASE_STYLE,
        ...BUTTON_VARIANT_STYLES[variant],
        ...(isDisabled ? { opacity: 0.6, cursor: "not-allowed" } : undefined),
        ...style,
      }}
    >
      <AtPassportIcon size={iconSize} aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}
