import Image from "next/image";
import { sides, type Agent } from "./sides";

export function AgentIcon({ agent, size }: { agent: Agent; size: number }) {
  const { icon, wordmark } = sides[agent];
  const alt = wordmark ? agent : "";
  const height = Math.round((size * icon.height) / icon.width);
  if (icon.dark === null)
    return (
      <Image
        src={icon.light}
        alt={alt}
        width={size}
        height={height}
        unoptimized
      />
    );
  return (
    <>
      <Image
        src={icon.light}
        alt={alt}
        width={size}
        height={height}
        unoptimized
        className="dark:hidden"
      />
      <Image
        src={icon.dark}
        alt={alt}
        width={size}
        height={height}
        unoptimized
        className="hidden dark:block"
      />
    </>
  );
}
