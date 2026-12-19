import { Activity, ArrowUpRight, Cpu, Database, HandHeart, type LucideIcon, MessagesSquare, ShieldCheck, Users } from "lucide-react";
import type { Metadata } from "next";
import { CtaBand } from "@/components/shared/cta-band";
import { ButtonAnchor } from "@/components/ui/button";
import { Section } from "@/components/ui/container";
import { Grid } from "@/components/ui/grid";
import { IconBadge } from "@/components/ui/icon-badge";
import { PageHeader } from "@/components/ui/page-header";
import { SectionHeading } from "@/components/ui/section-heading";
import { type Achievement, chiefMedicalDirector as cmd, type Stat } from "@/lib/data/about";
import { getSiteDetails } from "@/lib/site-details-queries";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { name } = await getSiteDetails();
  return {
    title: "About us",
    description: `${name} is a specialist hospital in Ilorin led by ${cmd.name}, a Professor of Medicine and cardiologist with more than two decades of experience.`,
  };
}

const achievementIcons: Record<Achievement["icon"], LucideIcon> = { database: Database, activity: Activity, cpu: Cpu };

const values: { icon: LucideIcon; title: string; text: string }[] = [
  {
    icon: MessagesSquare,
    title: "We listen first",
    text: "Appointments are long enough to tell your whole story. Good diagnosis starts with a good conversation.",
  },
  {
    icon: Users,
    title: "One team around you",
    text: "Specialists, nurses and therapists share one record, so you never have to repeat yourself.",
  },
  {
    icon: HandHeart,
    title: "Clear and honest",
    text: "Plain language, every option explained, and prices shown before you agree to anything.",
  },
  {
    icon: ShieldCheck,
    title: "Safety in everything",
    text: "We follow national standards for quality and safety in everything we do.",
  },
];

/** Figures in a bordered row: value large, label underneath. */
function StatRow({ stats, className }: { stats: Stat[]; className?: string }) {
  return (
    <dl className={cn("grid grid-cols-2 gap-x-6 gap-y-10 border-y border-line-strong py-10 lg:grid-cols-4", className)}>
      {stats.map((stat) => (
        <div key={stat.label} className="flex flex-col-reverse justify-end gap-2">
          <dt className="max-w-[18ch] text-small text-ink-muted">{stat.label}</dt>
          <dd className="text-h2">{stat.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function ProfileLink({ children }: { children: string }) {
  return (
    <ButtonAnchor href={cmd.profileUrl} target="_blank" rel="noopener noreferrer" variant="outline" withIcon={false} className="gap-2 self-start">
      {children}
      <ArrowUpRight aria-hidden="true" className="size-4" />
      <span className="sr-only">(opens LinkedIn in a new tab)</span>
    </ButtonAnchor>
  );
}

export default async function AboutPage() {
  const { name } = await getSiteDetails();
  return (
    <>
      <PageHeader
        eyebrow="About us"
        title={
          <>
            Specialist care in Ilorin, <span className="text-ink-subtle">led by a cardiologist.</span>
          </>
        }
        description={`${name} is a community-oriented, multi-specialist hospital with online consultations. Our care is led by ${cmd.name}, a Professor of Medicine who has spent more than two decades diagnosing and treating heart disease and training the doctors who do the same.`}
      />

      <section aria-labelledby="cmd-title" className="pb-section">
        <div className="container-site grid gap-10 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] md:items-center lg:gap-16">
          <div className="aspect-[4/5] overflow-hidden rounded-panel bg-surface md:aspect-[5/6]">
            <img
              src={cmd.portrait.src}
              width={cmd.portrait.width}
              height={cmd.portrait.height}
              alt={cmd.portrait.alt}
              loading="eager"
              fetchPriority="high"
              decoding="async"
              className="h-full w-full object-cover object-top"
            />
          </div>
          <div className="flex flex-col">
            <p className="text-small font-medium text-brand-700">Meet our {cmd.role}</p>
            <h2 id="cmd-title" className="mt-3 text-h2">
              {cmd.name}
            </h2>
            <p className="mt-3 text-small text-ink-muted">{cmd.credentials}</p>
            <div className="mt-8 max-w-copy space-y-5 text-body text-ink-muted">
              {cmd.bio.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
            </div>
            <div className="mt-8 flex">
              <ProfileLink>View his LinkedIn profile</ProfileLink>
            </div>
          </div>
        </div>
      </section>

      <Section tone="surface" aria-labelledby="firsts-title">
        <SectionHeading
          id="firsts-title"
          title={
            <>
              Firsts in African cardiology, <span className="text-ink-subtle">and what comes next.</span>
            </>
          }
          description="Accurate diagnosis starts with knowing what a healthy heart looks like. Prof. Katibi’s work set that baseline for Nigerians."
        />
        <StatRow stats={cmd.highlights} className="mt-12 md:mt-16" />
        <Grid cols={3} className="mt-12 md:mt-16">
          {cmd.achievements.map((item) => (
            <div key={item.title} className="rounded-card bg-canvas p-6 md:p-7">
              <IconBadge icon={achievementIcons[item.icon]} />
              <h3 className="mt-6 text-h4">{item.title}</h3>
              <p className="mt-2 text-small text-ink-muted">{item.text}</p>
            </div>
          ))}
        </Grid>
      </Section>

      <Section aria-labelledby="education-title">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] lg:gap-16">
          <h2 id="education-title" className="text-h2">
            Education <span className="text-ink-subtle">and training.</span>
          </h2>
          <ol className="divide-y divide-line-strong border-y border-line-strong">
            {cmd.education.map((item) => (
              <li key={item.award} className="grid gap-2 py-6 sm:grid-cols-[5rem_minmax(0,1fr)] sm:gap-6">
                <span className="text-small font-medium text-brand-700">{item.year}</span>
                <span>
                  <span className="block text-h4">{item.award}</span>
                  <span className="mt-1 block text-small text-ink-muted">{item.institution}</span>
                  {item.note && <span className="mt-2 block text-small text-ink-subtle">{item.note}</span>}
                </span>
              </li>
            ))}
          </ol>
        </div>
      </Section>

      <Section tone="surface" aria-labelledby="honours-title">
        <SectionHeading
          id="honours-title"
          title={
            <>
              Honours and memberships, <span className="text-ink-subtle">at home and abroad.</span>
            </>
          }
          description="Fellowships of leading colleges of physicians and cardiology societies in the UK, US, Europe and West Africa, and advisory roles on heart disease and hypertension."
        />
        <div className="mt-12 grid gap-10 md:mt-16 lg:grid-cols-3 lg:gap-12">
          {cmd.honours.map((group) => (
            <div key={group.title}>
              <h3 className="text-h4">{group.title}</h3>
              <ul className="mt-4 divide-y divide-line-strong border-y border-line-strong">
                {group.items.map((item) => (
                  <li key={item} className="flex items-start gap-3 py-4 text-small">
                    <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-brand-500" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Section>

      <Section aria-labelledby="research-title">
        <SectionHeading
          id="research-title"
          title={
            <>
              Research <span className="text-ink-subtle">and publications.</span>
            </>
          }
          description={cmd.publications.topics}
          action={<ProfileLink>See his full profile</ProfileLink>}
        />
        <StatRow stats={cmd.publications.summary} className="mt-12 md:mt-16" />
        <div className="mt-12 grid gap-10 md:mt-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] lg:gap-16">
          <h3 className="text-h4">Books and chapters</h3>
          <ul className="divide-y divide-line-strong border-y border-line-strong">
            {cmd.publications.books.map((book) => (
              <li key={book.title} className="grid gap-2 py-5 sm:grid-cols-[5rem_minmax(0,1fr)] sm:gap-6">
                <span className="text-small font-medium text-brand-700">{book.year}</span>
                <span className="text-small">
                  <span className="block font-medium">{book.title}</span>
                  <span className="text-ink-muted">{book.detail}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </Section>

      <Section tone="surface" aria-labelledby="hospital-title">
        <SectionHeading
          id="hospital-title"
          title={
            <>
              {name}, <span className="text-ink-subtle">in person and online.</span>
            </>
          }
          description={`Under ${cmd.name}’s leadership, our specialists see patients at our hospital in Ilorin and by video wherever you are. This is what you can expect from us.`}
        />
        <Grid cols={4} className="mt-12 md:mt-16">
          {values.map((value) => (
            <div key={value.title} className="rounded-card bg-canvas p-6 md:p-7">
              <IconBadge icon={value.icon} />
              <h3 className="mt-6 text-h4">{value.title}</h3>
              <p className="mt-2 text-small text-ink-muted">{value.text}</p>
            </div>
          ))}
        </Grid>
      </Section>

      <CtaBand />
    </>
  );
}
