import Image from "next/image";

type BrandLogoProps = {
  variant?: "light" | "dark";
  height?: number;
  compact?: boolean;
  fill?: boolean;
  className?: string;
};

export default function BrandLogo({
  variant = "dark",
  height = 32,
  compact = false,
  fill = false,
  className,
}: BrandLogoProps) {
  return (
    <Image
      src={compact ? `/cresco-logo-icon-${variant}.png` : `/cresco-logo-${variant}.png`}
      alt=""
      aria-hidden="true"
      width={compact ? 192 : 933}
      height={compact ? 192 : 618}
      className={className}
      style={{
        height: fill ? "100%" : height,
        width: fill ? "100%" : compact ? height : "auto",
        objectFit: fill ? "contain" : undefined,
      }}
    />
  );
}
