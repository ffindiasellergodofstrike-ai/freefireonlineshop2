import React from 'react';
import { Clock, FileText } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { policyData } from '../../data/policyData';

interface PolicyDetailsPageProps {
  slug: string;
}

export const PolicyDetailsPage: React.FC<PolicyDetailsPageProps> = ({ slug }) => {
  const { navigate } = useApp();
  const policy = policyData[slug];

  if (!policy) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center space-y-6">
        <h1 className="text-2xl font-extrabold text-slate-900">Policy Not Found</h1>
        <p className="text-slate-600 text-sm">
          The legal guidelines you are searching for do not exist or have been moved.
        </p>
        <button
          onClick={() => navigate('/policies')}
          className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg text-xs sm:text-sm transition-colors min-h-[44px] cursor-pointer"
        >
          Return to Legal Center
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Main Page Title Header */}
      <div className="mt-2 mb-8 pb-6 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-2.5">
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">
            Official FFDigital Compliance Policy
          </p>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight leading-tight">{policy.title}</h1>
          <p className="text-slate-600 text-sm sm:text-base max-w-3xl leading-relaxed">{policy.subtitle}</p>
          <div className="flex items-center gap-2 text-xs text-slate-500 font-mono tabular-nums">
            <Clock className="w-3.5 h-3.5" />
            <span>Effective/Last Updated: {policy.lastUpdated}</span>
          </div>
        </div>
      </div>

      {/* Quick Summary (Plain English) */}
      {policy.quickSummary && policy.quickSummary.length > 0 && (
        <div className="mb-10 p-6 rounded-xl bg-slate-50 border border-slate-200">
          <div className="flex items-center gap-2 font-bold text-slate-900 text-xs sm:text-sm mb-4">
            <FileText className="w-4 h-4 text-blue-600" />
            <span className="uppercase tracking-wider">Policy Highlights (Plain English)</span>
          </div>
          <ul className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs sm:text-sm text-slate-700">
            {policy.quickSummary.map((point, idx) => (
              <li key={idx} className="flex items-start gap-2.5 leading-snug">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-600 mt-2 shrink-0" />
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Content Layout Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
        {/* Sidebar Navigation - Flat */}
        <div className="hidden lg:block lg:col-span-3 sticky top-28">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">Sections</p>
          <nav className="space-y-1">
            {policy.sections.map((sec) => (
              <a
                key={sec.id}
                href={`#${sec.id}`}
                className="block text-xs font-medium text-slate-600 hover:text-blue-600 py-2 transition-colors truncate border-l-2 border-slate-200 hover:border-blue-600 pl-3 -ml-px"
              >
                {sec.title}
              </a>
            ))}
          </nav>
        </div>

        {/* Content Body - Flat Editorial Layout */}
        <div className="lg:col-span-9 space-y-12">
          {policy.sections.map((sec) => (
            <section
              key={sec.id}
              id={sec.id}
              className="scroll-mt-28 space-y-4"
            >
              <div className="border-b border-slate-200/80 pb-3">
                <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight">
                  {sec.title}
                </h2>
              </div>
              <div className="text-xs sm:text-sm text-slate-600 leading-relaxed font-normal whitespace-pre-line">
                {sec.content}
                {slug === 'privacy' && sec.id === 'cookies' && (
                  <a href="/policies/cookies" className="mt-2 block w-fit font-semibold text-blue-600 hover:underline">
                    Read the Cookie Policy
                  </a>
                )}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
};
