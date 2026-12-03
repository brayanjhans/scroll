import React, { useEffect, useState } from 'react';
import { X, ArrowUpRight, Check } from 'lucide-react';
import { validateInquiryForm, InquiryPayload } from '../utils/inquiry';

export type SheetSection = 'work' | 'about' | 'journal' | 'contact';

interface StudioSheetProps {
  section: SheetSection;
  onClose: () => void;
  onSwitchSection: (section: SheetSection) => void;
}

const SELECTED_WORK = [
  {
    id: 'kestrel-watershed',
    title: 'Kestrel Watershed Commons',
    discipline: 'Ecological Identity · Digital Atlas',
    year: '2026',
    summary:
      'An interactive bioregional atlas mapping 140 miles of restored salmon creeks, seasonal bloom cycles, and community stewardship plots.',
    outcome: '38,000 local stewards onboarded across four basins',
  },
  {
    id: 'solis-mycelium',
    title: 'Solis Material Lab',
    discipline: 'Brand Architecture · Packaging System',
    year: '2025',
    summary:
      'Compostable mycelium packaging and tactile web flagship for a circular biomaterials collective replacing expanded polystyrene.',
    outcome: '62 tonnes of synthetic foam displaced in year one',
  },
  {
    id: 'nocturne-seedbank',
    title: 'Aotearoa Seed Archive',
    discipline: 'Spatial Web · Living Catalogue',
    year: '2025',
    summary:
      'A nocturnal botanical archive preserving 640 heirloom flora varieties with field recordings and germination guides.',
    outcome: 'Featured at World Design Congress, Kyoto',
  },
];

const JOURNAL_ENTRIES = [
  {
    id: 'slow-interfaces',
    title: 'Designing Interfaces That Breathe at Botanical Speed',
    date: 'October 2026',
    readTime: '4 min read',
    excerpt:
      'Why digital products modeled on seasonal cycles, rest states, and organic inertia earn deeper attention than frictionless feeds.',
    body: 'Industrial software borrows its metaphors from assembly lines: funnels, pipelines, throughput, and zero-friction loops. At Fernhollow we borrow instead from meadows and watersheds—systems that stay resilient through diversity, quiet seasons, and gentle feedback. When an interface eases to a stillness while you pause, people notice the space around the message.',
  },
  {
    id: 'low-carbon-webgl',
    title: 'Light Weight, Deep Atmosphere: Low-Energy Spatial Web',
    date: 'August 2026',
    readTime: '5 min read',
    excerpt:
      'Crafting luminous real-time environments using procedural geometry and compact shaders instead of multi-hundred-megabyte asset bundles.',
    body: 'Atmospheric richness does not have to cost gigabytes of bandwidth. By painting botanical forms procedurally into compact sprite atlases and sculpting rolling valley terrain directly in vertex math, a single nocturnal scene can travel endlessly across any screen at a fraction of the energy footprint.',
  },
  {
    id: 'night-pollinators',
    title: 'Field Notes from a Dusk Meadow',
    date: 'June 2026',
    readTime: '3 min read',
    excerpt:
      'Observations on moonlight color palettes, cream typography on night horizons, and why pale blooms carry farthest after sunset.',
    body: 'Night-blooming flora never shout in harsh primary hues. They lean into warm alabaster, pale saffron, violet dusk, and moonlit sage—colors tuned to catch faint light without glare. That same nocturnal palette guides our studio work.',
  },
];

export function StudioSheet({
  section,
  onClose,
  onSwitchSection,
}: StudioSheetProps) {
  const [expandedJournalId, setExpandedJournalId] = useState<string | null>(
    JOURNAL_ENTRIES[0].id
  );
  const [form, setForm] = useState<InquiryPayload>({
    name: '',
    email: '',
    message: '',
  });
  const [errors, setErrors] = useState<
    Partial<Record<keyof InquiryPayload, string>>
  >({});
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const result = validateInquiryForm(form);
    if (!result.valid) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    setSubmitted(true);
  };

  return (
    <div
      className="sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Fernhollow ${section}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="sheet-panel">
        <div className="flex items-center justify-between border-b border-[#f5efe2]/15 pb-5">
          <div className="flex items-center gap-6 text-xs font-medium uppercase tracking-[0.16em]">
            {(['work', 'about', 'journal', 'contact'] as SheetSection[]).map(
              (tab) => {
                const label =
                  tab === 'contact'
                    ? 'Let’s talk'
                    : tab.charAt(0).toUpperCase() + tab.slice(1);
                const active = section === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => onSwitchSection(tab)}
                    className={`transition-opacity ${
                      active
                        ? 'text-[#f5efe2] opacity-100 underline underline-offset-8'
                        : 'text-[#f5efe2]/55 hover:opacity-85'
                    }`}
                  >
                    {label}
                  </button>
                );
              }
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="grid h-10 w-10 place-items-center rounded-full border border-[#f5efe2]/25 text-[#f5efe2] transition-colors hover:bg-[#f5efe2] hover:text-[#151510]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {section === 'work' && (
          <div className="mt-9 flex flex-col gap-8">
            <div>
              <p className="text-xs uppercase tracking-[0.16em] text-[#f5efe2]/60">
                Selected Work
              </p>
              <h2 className="sheet-title mt-3 text-5xl text-[#f5efe2]">
                Living systems, crafted to endure.
              </h2>
            </div>

            <div className="flex flex-col divide-y divide-[#f5efe2]/15 border-t border-[#f5efe2]/15">
              {SELECTED_WORK.map((project, idx) => (
                <article key={project.id} className="py-7">
                  <div className="flex items-baseline justify-between gap-4 text-xs text-[#f5efe2]/60">
                    <span>
                      0{idx + 1}. {project.discipline}
                    </span>
                    <span className="tabular-nums">{project.year}</span>
                  </div>
                  <h3 className="mt-2.5 text-xl font-medium text-[#f5efe2]">
                    {project.title}
                  </h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-[#f5efe2]/78">
                    {project.summary}
                  </p>
                  <p className="mt-3 text-xs tracking-wide text-[#f5efe2]/55">
                    Outcome · {project.outcome}
                  </p>
                </article>
              ))}
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={() => onSwitchSection('contact')}
                className="inline-flex items-center gap-2 rounded-full bg-[#f5efe2] px-6 py-3 text-xs font-medium uppercase tracking-[0.16em] text-[#151510] transition-transform hover:-translate-y-0.5"
              >
                Start a project <ArrowUpRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {section === 'about' && (
          <div className="mt-9 flex flex-col gap-7">
            <div>
              <p className="text-xs uppercase tracking-[0.16em] text-[#f5efe2]/60">
                About Fernhollow
              </p>
              <h2 className="sheet-title mt-3 text-5xl text-[#f5efe2]">
                A regenerative design studio.
              </h2>
            </div>

            <p className="text-base leading-relaxed text-[#f5efe2]/85">
              Fernhollow partners with climate pioneers, botanical archives,
              circular material labs, and ecological stewards to shape digital
              worlds and living brand identities.
            </p>
            <p className="text-sm leading-relaxed text-[#f5efe2]/72">
              We treat every product as part of an ecosystem—pairing expressive
              typography, tactile spatial web craft, and lightweight engineering
              so stories linger without visual noise or wasted energy.
            </p>

            <div className="mt-2 grid grid-cols-1 gap-6 border-t border-[#f5efe2]/15 pt-7 sm:grid-cols-2">
              <div>
                <h3 className="text-xs font-medium uppercase tracking-[0.16em] text-[#f5efe2]/60">
                  Disciplines
                </h3>
                <ul className="mt-3 space-y-2 text-sm text-[#f5efe2]/85">
                  <li>Regenerative Brand Systems</li>
                  <li>Interactive Spatial Web &amp; WebGL</li>
                  <li>Editorial Digital Flagships</li>
                  <li>Ecological Data Storytelling</li>
                </ul>
              </div>
              <div>
                <h3 className="text-xs font-medium uppercase tracking-[0.16em] text-[#f5efe2]/60">
                  Studio Base
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-[#f5efe2]/85">
                  Portland &amp; Wellington
                  <br />
                  Working with teams across every watershed.
                </p>
              </div>
            </div>
          </div>
        )}

        {section === 'journal' && (
          <div className="mt-9 flex flex-col gap-7">
            <div>
              <p className="text-xs uppercase tracking-[0.16em] text-[#f5efe2]/60">
                Journal
              </p>
              <h2 className="sheet-title mt-3 text-5xl text-[#f5efe2]">
                Field notes &amp; essays.
              </h2>
            </div>

            <div className="flex flex-col divide-y divide-[#f5efe2]/15 border-t border-[#f5efe2]/15">
              {JOURNAL_ENTRIES.map((entry) => {
                const isOpen = expandedJournalId === entry.id;
                return (
                  <article key={entry.id} className="py-6">
                    <div className="flex items-center gap-2 text-xs text-[#f5efe2]/55">
                      <span>{entry.date}</span>
                      <span aria-hidden="true">·</span>
                      <span>{entry.readTime}</span>
                    </div>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() =>
                        setExpandedJournalId(isOpen ? null : entry.id)
                      }
                      className="mt-2 block w-full text-left"
                    >
                      <h3 className="text-lg font-medium text-[#f5efe2] transition-opacity hover:opacity-75">
                        {entry.title}
                      </h3>
                    </button>
                    <p className="mt-2 text-sm leading-relaxed text-[#f5efe2]/72">
                      {entry.excerpt}
                    </p>
                    {isOpen && (
                      <p className="mt-4 border-t border-[#f5efe2]/10 pt-4 text-sm leading-relaxed text-[#f5efe2]/88">
                        {entry.body}
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          </div>
        )}

        {section === 'contact' && (
          <div className="mt-9 flex flex-col gap-7">
            <div>
              <p className="text-xs uppercase tracking-[0.16em] text-[#f5efe2]/60">
                Let’s talk
              </p>
              <h2 className="sheet-title mt-3 text-5xl text-[#f5efe2]">
                Plant a conversation.
              </h2>
            </div>

            {submitted ? (
              <div className="border-t border-[#f5efe2]/15 pt-7">
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#f5efe2]/40 text-[#f5efe2]">
                  <Check className="h-5 w-5" />
                </div>
                <h3 className="mt-5 text-xl font-medium text-[#f5efe2]">
                  Thank you, {form.name.trim()}.
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#f5efe2]/78">
                  Your note has reached the studio. We read every inquiry
                  personally and reply within two business days.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSubmitted(false);
                    setForm({ name: '', email: '', message: '' });
                  }}
                  className="mt-6 text-xs font-medium uppercase tracking-[0.16em] text-[#f5efe2] underline underline-offset-4 hover:opacity-70"
                >
                  Send another note
                </button>
              </div>
            ) : (
              <form
                onSubmit={handleSubmit}
                noValidate
                className="flex flex-col gap-5 border-t border-[#f5efe2]/15 pt-7"
              >
                <div>
                  <label
                    htmlFor="inquiry-name"
                    className="block text-xs font-medium uppercase tracking-[0.16em] text-[#f5efe2]/70"
                  >
                    Name
                  </label>
                  <input
                    id="inquiry-name"
                    type="text"
                    value={form.name}
                    onChange={(e) => {
                      setForm((prev) => ({ ...prev, name: e.target.value }));
                      if (errors.name) {
                        setErrors((prev) => ({ ...prev, name: undefined }));
                      }
                    }}
                    placeholder="Your name"
                    className="mt-2 w-full border-b border-[#f5efe2]/25 bg-transparent py-2.5 text-sm text-[#f5efe2] placeholder-[#f5efe2]/35 focus:border-[#f5efe2] focus:outline-none"
                  />
                  {errors.name && (
                    <p role="alert" className="mt-1.5 text-xs text-[#f0a58a]">
                      {errors.name}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="inquiry-email"
                    className="block text-xs font-medium uppercase tracking-[0.16em] text-[#f5efe2]/70"
                  >
                    Email
                  </label>
                  <input
                    id="inquiry-email"
                    type="email"
                    value={form.email}
                    onChange={(e) => {
                      setForm((prev) => ({ ...prev, email: e.target.value }));
                      if (errors.email) {
                        setErrors((prev) => ({ ...prev, email: undefined }));
                      }
                    }}
                    placeholder="you@organization.org"
                    className="mt-2 w-full border-b border-[#f5efe2]/25 bg-transparent py-2.5 text-sm text-[#f5efe2] placeholder-[#f5efe2]/35 focus:border-[#f5efe2] focus:outline-none"
                  />
                  {errors.email && (
                    <p role="alert" className="mt-1.5 text-xs text-[#f0a58a]">
                      {errors.email}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="inquiry-message"
                    className="block text-xs font-medium uppercase tracking-[0.16em] text-[#f5efe2]/70"
                  >
                    What are you growing?
                  </label>
                  <textarea
                    id="inquiry-message"
                    rows={4}
                    value={form.message}
                    onChange={(e) => {
                      setForm((prev) => ({
                        ...prev,
                        message: e.target.value,
                      }));
                      if (errors.message) {
                        setErrors((prev) => ({ ...prev, message: undefined }));
                      }
                    }}
                    placeholder="Share a few words about your project, timeline, or idea."
                    className="mt-2 w-full resize-none border-b border-[#f5efe2]/25 bg-transparent py-2.5 text-sm text-[#f5efe2] placeholder-[#f5efe2]/35 focus:border-[#f5efe2] focus:outline-none"
                  />
                  {errors.message && (
                    <p role="alert" className="mt-1.5 text-xs text-[#f0a58a]">
                      {errors.message}
                    </p>
                  )}
                </div>

                <div className="pt-3">
                  <button
                    type="submit"
                    className="inline-flex h-12 items-center justify-center rounded-full bg-[#f5efe2] px-7 text-xs font-medium uppercase tracking-[0.16em] text-[#151510] transition-transform hover:-translate-y-0.5"
                  >
                    Send note
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
