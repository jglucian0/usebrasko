import {
  BarChart3,
  Bike,
  Boxes,
  Camera,
  Check,
  CircleStop,
  FileCode2,
  Gift,
  Globe,
  Headphones,
  KanbanSquare,
  Link2,
  MessageCircle,
  Mic,
  Percent,
  Printer,
  Receipt,
  Repeat,
  Rocket,
  SlidersHorizontal,
  Smartphone,
  TicketPercent,
  UserRound,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import type { IconName } from "@/data/marketing-content";

const ICONS: Record<IconName, LucideIcon> = {
  whatsapp: MessageCircle,
  menu: Smartphone,
  kanban: KanbanSquare,
  salon: UtensilsCrossed,
  courier: Bike,
  loyalty: Gift,
  coupon: TicketPercent,
  link: Link2,
  reports: BarChart3,
  stock: Boxes,
  fiscal: Receipt,
  domain: Globe,
  rocket: Rocket,
  percent: Percent,
  support: Headphones,
  mic: Mic,
  check: Check,
  tone: SlidersHorizontal,
  repeat: Repeat,
  stop: CircleStop,
  team: UserRound,
  camera: Camera,
  file: FileCode2,
  printer: Printer,
};

export function Icon({ name, className = "size-5" }: { name: IconName; className?: string }) {
  const Component = ICONS[name];
  return <Component aria-hidden className={className} />;
}

/** "Texto *destaque* texto": a palavra-chave em brasa (gradiente quente sobre carvão). */
export function Highlight({ text }: { text: string }) {
  return (
    <>
      {text.split("*").map((part, i) =>
        i % 2 === 1 ? (
          <span key={i} className="brasko-hl">
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </>
  );
}

export const CONTAINER = "mx-auto w-full max-w-6xl px-6";
/** Respiro vertical padrão entre seções. */
export const SECTION = "py-24 lg:py-32";
export const CARD = "rounded-2xl border border-zinc-200/80 bg-white p-6 sm:p-8";
/* `!leading` porque os tamanhos responsivos trazem a própria altura de linha, que colava títulos de duas linhas. */
export const H2 = "text-[1.7rem] font-extrabold !leading-[1.18] tracking-tight sm:text-4xl lg:text-[2.75rem]";

export function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">{children}</p>;
}

export const BUTTON = "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-6 text-center text-sm font-bold transition-colors";
export const VARIANTS = {
  primary: "bg-bk-accent text-white hover:bg-bk-accent-hover",
  dark: "bg-zinc-950 text-white hover:bg-zinc-800",
  outline: "border border-zinc-300 bg-white text-zinc-950 hover:border-zinc-950",
  /** Botão translúcido sobre carvão. */
  ghost: "border border-white/20 bg-white/5 text-white hover:bg-white/10",
};

export function ButtonLink({ href, variant = "primary", className = "", newTab = false, children }: { href: string; variant?: keyof typeof VARIANTS; className?: string; newTab?: boolean; children: ReactNode }) {
  const classes = `${BUTTON} ${VARIANTS[variant]} ${className}`;
  if (newTab) {
    return (
      <a href={href} className={classes} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    );
  }
  if (href.startsWith("http")) {
    const whatsapp = href.startsWith("https://wa.me/");
    return (
      <a href={href} className={classes} rel={whatsapp ? "noopener noreferrer" : "nofollow"} target={whatsapp ? "_blank" : undefined}>
        {children}
      </a>
    );
  }
  return (
    <Link href={href} className={classes}>
      {children}
    </Link>
  );
}

export function SectionHeading({ title, text, as: Tag = "h2", dark = false }: { title: string; text?: string; as?: "h1" | "h2"; dark?: boolean }) {
  return (
    <div className="mx-auto max-w-3xl text-center">
      <Tag className={`text-balance ${Tag === "h1" ? "text-4xl font-extrabold !leading-[1.15] tracking-tight sm:text-5xl" : H2}`}>
        <Highlight text={title} />
      </Tag>
      {text ? <p className={`mx-auto mt-4 max-w-xl text-balance leading-relaxed ${dark ? "text-zinc-400" : "text-zinc-600"}`}>{text}</p> : null}
    </div>
  );
}

/** Passos numerados em linha, sem caixas. */
export function Steps({ items }: { items: readonly { title: string; text: string }[] }) {
  return (
    <ol className={`mt-16 grid gap-12 sm:grid-cols-2 sm:gap-10 ${items.length === 3 ? "lg:grid-cols-3" : "lg:grid-cols-4"}`}>
      {items.map((step, i) => (
        <li key={step.title}>
          <p className="border-b border-zinc-300 pb-4 font-mono text-2xl font-bold text-bk-accent">0{i + 1}</p>
          <h3 className="mt-6 text-lg font-semibold">{step.title}</h3>
          <p className="mt-2 text-sm leading-relaxed text-zinc-600">{step.text}</p>
        </li>
      ))}
    </ol>
  );
}

export function CheckList({ items, className = "" }: { items: readonly string[]; className?: string }) {
  return (
    <ul className={className}>
      {items.map((item) => (
        <li key={item} className="flex items-start gap-2">
          <Check aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}
