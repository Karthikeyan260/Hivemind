import { LanguageCard } from "@/components/language";
import { MyVoiceCard } from "@/components/my-voice";
import { WakeWordCard } from "@/components/wake/wake-card";
import { VoiceprintCard } from "@/components/voiceprint-card";
import { LocationCard } from "@/components/location-card";
import { NotificationsCard } from "@/components/notifications";
import { SessionsCard } from "@/components/sessions-card";
import { SystemCheckCard } from "@/components/system-check-card";
import { providers } from "@/lib/ai/providers";
import { PageHeader } from "@/components/ui";

/** The page in groups, most used first; the jump bar links to each. */
const GROUPS = [
  { id: "voice", label: "Voice & language" },
  { id: "alerts", label: "Alerts & location" },
  { id: "security", label: "Devices & security" },
  { id: "data", label: "Your data" },
  { id: "system", label: "AI & system" },
] as const;

function Group({ id, label, hint, children }: { id: string; label: string; hint?: string; children: React.ReactNode }) {
  return (
    // room for the top bar and the jump bar above a section you jump to
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-32 space-y-4 md:scroll-mt-20">
      <div className="px-1 pt-2">
        <h2 id={`${id}-h`} className="text-sm font-semibold tracking-wide text-soft">
          {label}
        </h2>
        {hint && <p className="mt-0.5 text-xs text-faint">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

export default function SettingsPage() {
  const rows: { role: string; note?: string; p: typeof providers.gemini }[] = [
    { role: "Agents and answers", p: providers.gemini },
    { role: "Embeddings", note: "768-dim, switch models in System check", p: { ...providers.gemini, model: process.env.GEMINI_EMBED_MODEL || "gemini-embedding-001" } },
    { role: "Fallback answers", p: providers.nvidia },
    { role: "Free fallback, Autopilot backup", p: providers.openrouter },
    { role: "Free fallback, small tasks", p: providers.mistral },
    { role: "Intent router, summaries & tags", p: providers.groq },
  ];
  const ready = rows.filter((r) => r.p.isConfigured()).length;

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader eyebrow="You" title="Settings & privacy" subtitle="Voice, notifications, location, devices and the AI behind HIVEMIND." />

      {/* jump bar: stays at the top while scrolling */}
      {/* phones: just under the app's own top bar (sidebar.tsx header, md:hidden); wider screens: the very top */}
      <nav aria-label="Settings sections" className="sticky top-[calc(max(0.75rem,env(safe-area-inset-top))+2.45rem)] z-20 -mx-4 mb-6 border-b border-line bg-bg/90 px-4 py-2 backdrop-blur-md md:top-0">
        <ul className="flex gap-1.5 overflow-x-auto [scrollbar-width:none]">
          {GROUPS.map((g) => (
            <li key={g.id} className="shrink-0">
              <a href={`#${g.id}`} className="inline-flex h-9 items-center rounded-full border border-line px-3.5 text-[13px] whitespace-nowrap text-soft transition-colors hover:border-data hover:text-data pointer-coarse:h-10">
                {g.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <div className="list-in space-y-8">
        <Group id="voice" label="Voice & language" hint="How HIVEMIND talks to you, and how it knows it's you.">
          <LanguageCard />
          <MyVoiceCard />
          <WakeWordCard />
          <VoiceprintCard />
        </Group>

        <Group id="alerts" label="Alerts & location">
          <NotificationsCard />
          <LocationCard />
        </Group>

        <Group id="security" label="Devices & security">
          <SessionsCard />
        </Group>

        <Group id="data" label="Your data">
          <section className="rounded-xl border border-line bg-panel p-4">
            <h3 className="mb-2 font-semibold">Export your brain</h3>
            <p className="mb-3 text-sm text-soft">Download all notes, memories, versions, documents, projects and chats as JSON. Keep a copy outside the app.</p>
            <a href="/api/export" className="inline-flex h-10 items-center rounded-md bg-core px-4 text-sm font-medium text-core-ink hover:bg-core/85">
              Download export
            </a>
          </section>
        </Group>

        <Group id="system" label="AI & system" hint="What powers HIVEMIND, and whether everything is healthy.">
          <section className="rounded-xl border border-line bg-panel p-4">
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <h3 className="font-semibold">AI providers</h3>
              <span className={ready === rows.length ? "text-xs text-ok" : "text-xs text-alert"}>
                {ready} of {rows.length} ready
              </span>
            </div>
            <ul className="divide-y divide-line text-sm">
              {rows.map(({ role, p, note }) => (
                <li key={role} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <div className="font-medium">{role}</div>
                    <div className="truncate text-xs text-soft">
                      {p.name} · {p.model}
                      {note && ` · ${note}`}
                    </div>
                  </div>
                  <span className={p.isConfigured() ? "inline-flex shrink-0 items-center gap-1.5 rounded-full border border-ok/40 bg-ok/10 px-2.5 py-0.5 text-xs text-ok" : "inline-flex shrink-0 items-center gap-1.5 rounded-full border border-alert/50 bg-alert/10 px-2.5 py-0.5 text-xs text-alert"}>
                    <span className={`size-1.5 rounded-full ${p.isConfigured() ? "bg-ok" : "bg-alert"}`} />
                    {p.isConfigured() ? "Key set" : "Missing key"}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs leading-relaxed text-soft">Keys live only on the server (Vercel env vars). Free-tier Gemini may use prompts to improve Google products: don&apos;t store passwords or secrets in your brain.</p>
          </section>
          <SystemCheckCard />
        </Group>
      </div>
    </div>
  );
}
