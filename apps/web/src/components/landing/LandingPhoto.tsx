import { cn } from "@huglead/ui";
import type { LandingPhotoCrop, LandingPhotoSources } from "./landing-photos";

interface LandingPhotoProps {
  alt: string;
  className?: string;
  photo: LandingPhotoSources;
  priority?: boolean;
}

function widthCandidates(files: LandingPhotoCrop["avif"]): string {
  return files.map(({ src, width }) => `${src} ${width}w`).join(", ");
}

/** Fills its positioned parent with a prepared photo: the phone crop first, then the desktop crop. */
export function LandingPhoto({
  alt,
  className,
  photo: { desktop, phone },
  priority = false,
}: Readonly<LandingPhotoProps>) {
  return (
    <picture>
      {phone === undefined ? null : (
        <>
          <source
            height={phone.jpeg.height}
            media={phone.media}
            sizes={phone.sizes}
            srcSet={widthCandidates(phone.avif)}
            type="image/avif"
            width={phone.jpeg.width}
          />
          <source
            height={phone.jpeg.height}
            media={phone.media}
            srcSet={phone.jpeg.src}
            width={phone.jpeg.width}
          />
        </>
      )}
      <source sizes={desktop.sizes} srcSet={widthCandidates(desktop.avif)} type="image/avif" />
      <img
        alt={alt}
        className={cn("absolute inset-0 size-full max-w-none object-cover", className)}
        decoding="async"
        fetchPriority={priority ? "high" : undefined}
        height={desktop.jpeg.height}
        loading={priority ? "eager" : "lazy"}
        src={desktop.jpeg.src}
        width={desktop.jpeg.width}
      />
    </picture>
  );
}
