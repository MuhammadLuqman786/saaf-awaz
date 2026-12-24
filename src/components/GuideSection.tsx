import { memo } from 'react';
import { BookOpen, ChevronDown, HelpCircle, Lightbulb } from 'lucide-react';
import type { Translations } from '../i18n';

interface GuideSectionProps {
  t: Translations;
}

export const GuideSection = memo(function GuideSection({ t }: GuideSectionProps) {
  return (
    <section
      id="guide"
      className="scroll-mt-6 studio-card studio-enter rounded-2xl p-5 sm:p-6 flex flex-col gap-7"
    >
      <div>
        <h2 className="text-xl sm:text-2xl font-display font-bold tracking-tight text-[#F2F4F7]">
          {t.guideTitle}
        </h2>
        <p className="text-sm text-[#98A2B3] mt-1">{t.guideSubtitle}</p>
      </div>

      {/* Super-Simple 3-Step Highlight */}
      <div className="rounded-xl bg-gradient-to-r from-[#261E11]/90 via-[#151D26]/90 to-[#0F2118]/90 border border-[#F5A524]/35 p-4 flex flex-col gap-1.5">
        <div className="text-xs font-semibold uppercase tracking-wider text-[#FCD34D]">
          {t.quickGuideBannerTitle}
        </div>
        <div className="text-sm sm:text-base font-display font-bold text-[#F2F4F7] leading-snug">
          {t.quickGuideBannerLine}
        </div>
      </div>

      {/* 4 Quick Steps */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#F5A524]">
          <BookOpen className="w-3.5 h-3.5" />
          <span>{t.guideStepsTitle}</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {t.guideSteps.map((step) => (
            <div
              key={step.title}
              className="rounded-xl bg-[#0B0E14]/80 border border-white/[0.07] p-4 flex flex-col gap-1.5"
            >
              <h3 className="text-sm font-semibold text-[#F2F4F7]">{step.title}</h3>
              <p className="text-xs text-[#98A2B3] leading-relaxed">{step.desc}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="border-t border-white/[0.06]" />

      {/* SEO Content Articles */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {t.guideArticles.map((article) => (
          <article
            key={article.title}
            className="rounded-xl bg-[#0B0E14]/70 border border-white/[0.07] p-5 flex flex-col gap-2"
          >
            <h3 className="text-base font-display font-bold text-[#F2F4F7] leading-snug">
              {article.title}
            </h3>
            <p className="text-xs sm:text-[13px] text-[#98A2B3] leading-relaxed">
              {article.body}
            </p>
          </article>
        ))}
      </div>

      {/* Quick Preset Tips */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#F5A524]">
          <Lightbulb className="w-3.5 h-3.5" />
          <span>{t.guideTipsTitle}</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {t.guideTips.map((tip) => (
            <div
              key={tip.title}
              className="rounded-xl bg-white/[0.025] border border-white/[0.06] p-4 flex flex-col gap-1"
            >
              <div className="text-sm font-semibold text-[#E4E7EC]">{tip.title}</div>
              <p className="text-xs text-[#98A2B3] leading-relaxed">{tip.desc}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="border-t border-white/[0.06]" />

      {/* FAQ Accordion */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#F5A524]">
          <HelpCircle className="w-3.5 h-3.5" />
          <span>{t.faqTitle}</span>
        </div>
        <div className="flex flex-col gap-2.5">
          {t.faqs.map((faq) => (
            <details
              key={faq.q}
              className="group rounded-xl bg-[#0B0E14]/80 border border-white/[0.07] open:border-[#F5A524]/40 transition-colors"
            >
              <summary className="list-none flex items-center justify-between gap-4 px-4 py-3.5 min-h-[48px] cursor-pointer text-sm font-semibold text-[#F2F4F7] select-none">
                <span>{faq.q}</span>
                <ChevronDown className="w-4 h-4 text-[#98A2B3] shrink-0 transition-transform duration-200 group-open:rotate-180 group-open:text-[#F5A524]" />
              </summary>
              <p className="px-4 pb-4 text-xs sm:text-sm text-[#98A2B3] leading-relaxed">
                {faq.a}
              </p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
});
