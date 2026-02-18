import type { SVGProps } from "react";

export default function Logo(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      fill="none"
      viewBox="0 0 320 40"
      {...props}
    >
      <title>HCG Question Compass</title>
      <text
        x="0"
        y="28"
        fill="#1D1D1B"
        fontFamily="system-ui, sans-serif"
        fontSize="22"
        fontWeight="600"
      >
        HCG Question Compass
      </text>
    </svg>
  );
}
