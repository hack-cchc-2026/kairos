import Image from "next/image";

export function PublicBrand() {
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <span className="whitespace-nowrap text-base min-[360px]:text-lg font-extrabold tracking-tight sm:text-xl">
        Kai/Bob{" "}
        <span className="text-xs sm:text-sm font-medium tracking-normal">
          by
        </span>
      </span>
      <Image
        src="/kairos-black.png"
        alt="Kairos"
        width={607}
        height={143}
        unoptimized
        className="h-3.5 w-auto min-[360px]:h-4 sm:h-5 dark:hidden"
      />
      <Image
        src="/kairos-blanco-color.png"
        alt="Kairos"
        width={607}
        height={143}
        unoptimized
        className="hidden h-3.5 w-auto min-[360px]:h-4 sm:h-5 dark:block"
      />
    </div>
  );
}
