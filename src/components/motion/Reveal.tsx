import { motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { cn } from "@/lib/utils";

/** One easing curve and duration family for the whole site. */
export const EASE = [0.22, 1, 0.36, 1] as const;
export const DURATION = 0.7;

interface RevealProps {
  children: ReactNode;
  delay?: number;
  y?: number;
  className?: string;
  as?: "div" | "li";
}

/** Fades and lifts content once as it scrolls into view (no visibility lock when reduced motion). */
export function Reveal({ children, delay = 0, y = 20, className, as = "div" }: RevealProps) {
  const reduce = useReducedMotion();
  const Comp = as === "li" ? motion.li : motion.div;
  if (reduce) {
    return as === "li" ? <li className={className}>{children}</li> : <div className={className}>{children}</div>;
  }
  return (
    <Comp
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -6% 0px" }}
      transition={{ duration: DURATION, ease: EASE, delay }}
    >
      {children}
    </Comp>
  );
}

/** Headline: immediate paint when `animateOnMount`, gentle reveal on scroll otherwise. */
export function WordReveal({
  text,
  className,
  delay = 0,
  emphasis = [],
  emphasisClassName = "italic text-primary",
  as: Tag = "h2",
  animateOnMount = false,
}: {
  text: string;
  className?: string;
  delay?: number;
  emphasis?: string[] | undefined;
  emphasisClassName?: string;
  as?: "h1" | "h2";
  animateOnMount?: boolean;
}) {
  const reduce = useReducedMotion();
  const words = text.split(" ");

  if (animateOnMount || reduce) {
    return (
      <Tag className={className}>
        {words.map((word, i) => (
          <span
            key={i}
            className={emphasis.includes(word) ? emphasisClassName : undefined}
          >
            {word}
            {i < words.length - 1 ? " " : ""}
          </span>
        ))}
      </Tag>
    );
  }

  return (
    <Tag className={className} aria-label={text}>
      {words.map((word, i) => (
        <span
          key={i}
          aria-hidden
          className="inline-block overflow-hidden pr-[0.06em] pb-[0.18em] -mr-[0.06em] align-top"
        >
          <motion.span
            className={cn("inline-block", emphasis.includes(word) && emphasisClassName)}
            initial={{ y: "100%" }}
            whileInView={{ y: "0%" }}
            viewport={{ once: true, margin: "0px 0px -6% 0px" }}
            transition={{ duration: 0.75, ease: EASE, delay: delay + i * 0.05 }}
          >
            {word}
            {i < words.length - 1 ? "\u00a0" : ""}
          </motion.span>
        </span>
      ))}
    </Tag>
  );
}

/** Image container: priority LCP images paint unclipped immediately; below-fold images lazy-load cleanly. */
export function RevealImage({
  src,
  webpSrcSet,
  sizes,
  alt,
  width,
  height,
  className,
  imgClassName,
  priority = false,
  delay = 0,
  parallax = 40,
}: {
  src: string;
  webpSrcSet?: string;
  sizes?: string;
  alt: string;
  width: number;
  height: number;
  className?: string;
  imgClassName?: string;
  priority?: boolean;
  delay?: number;
  parallax?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], [-parallax, parallax]);

  const imgElement = (
    <picture className="contents">
      {webpSrcSet && <source type="image/webp" srcSet={webpSrcSet} sizes={sizes} />}
      <motion.img
        src={src}
        alt={alt}
        width={width}
        height={height}
        sizes={sizes}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : "auto"}
        decoding={priority ? "sync" : "async"}
        {...(mounted && !reduce ? { style: { y } } : {})}
        className={cn("absolute inset-x-0 -top-10 h-[calc(100%+5rem)] w-full object-cover", imgClassName)}
      />
    </picture>
  );

  // Never hide or clip-mask priority above-the-fold LCP images behind JS animation timers.
  if (priority || reduce) {
    return (
      <div ref={ref} className={cn("relative overflow-hidden", className)}>
        {imgElement}
      </div>
    );
  }

  return (
    <motion.div
      ref={ref}
      className={cn("relative overflow-hidden", className)}
      initial={{ clipPath: "inset(100% 0% 0% 0%)" }}
      whileInView={{ clipPath: "inset(0% 0% 0% 0%)" }}
      viewport={{ once: true, margin: "0px 0px -10% 0px" }}
      transition={{ duration: 0.9, ease: EASE, delay }}
    >
      {imgElement}
    </motion.div>
  );
}
