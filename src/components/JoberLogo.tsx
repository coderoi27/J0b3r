import Image from "next/image";

interface JoberLogoProps {
  height?: number;
  className?: string;
}

export function JoberLogo({ height = 32, className = "" }: JoberLogoProps) {
  const width = Math.round(height * 3.1);
  return (
    <span className={`inline-flex items-center ${className}`}>
      <Image
        src="/brand/jober-imagotipo-claro.svg"
        alt="jober"
        width={width}
        height={height}
        priority
        className="block dark:hidden h-auto w-auto"
        style={{ height }}
      />
      <Image
        src="/brand/jober-imagotipo-oscuro.svg"
        alt="jober"
        width={width}
        height={height}
        priority
        className="hidden dark:block h-auto w-auto"
        style={{ height }}
      />
    </span>
  );
}
