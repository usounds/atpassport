import React, { SVGProps } from "react";
import { ICON_PATH_1, ICON_PATH_2 } from "./brand";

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
