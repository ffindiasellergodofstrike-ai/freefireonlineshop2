import React from 'react';
import {
  ShieldCheck,
  Zap,
  Code2,
  RefreshCw,
  ArrowRight,
  CheckCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';

export const AboutPage: React.FC = () => {
  const { navigate } = useApp();

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-12">
      {/* Hero */}
      <div className="max-w-3xl space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">
          Official Digital Products & Resources
        </p>
        <h1 className="text-3xl sm:text-5xl font-extrabold text-slate-900 tracking-tight leading-tight">
          About FFDigital
        </h1>
        <p className="text-slate-600 text-base sm:text-lg leading-relaxed">
          FFDigital is the online storefront of FFSHOP, an Indian sole proprietorship operated by Prankrishna Das. We sell downloadable website templates and editable source code for creator stores, e-commerce, SaaS, finance, online learning and freelance marketplaces. Each listing shows the product preview, included files and setup requirements.
        </p>
      </div>

      {/* 3 Pillar Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-3">
          <div className="w-10 h-10 rounded-lg bg-slate-100 text-blue-600 flex items-center justify-center">
            <Code2 className="w-5 h-5" />
          </div>
          <h3 className="text-lg font-bold text-slate-900">Created by Prankrishna Das</h3>
          <p className="text-sm text-slate-600 leading-relaxed">
            Prankrishna Das designs and builds every product sold on FFDigital and owns the original designs and source code.
          </p>
        </div>

        <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-3">
          <div className="w-10 h-10 rounded-lg bg-slate-100 text-blue-600 flex items-center justify-center">
            <Zap className="w-5 h-5" />
          </div>
          <h3 className="text-lg font-bold text-slate-900">Instant Electronic Delivery</h3>
          <p className="text-sm text-slate-600 leading-relaxed">
            As soon as payment is verified, FFDigital sends a download link to the email address used at checkout.
          </p>
        </div>

        <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-3">
          <div className="w-10 h-10 rounded-lg bg-slate-100 text-blue-600 flex items-center justify-center">
            <RefreshCw className="w-5 h-5" />
          </div>
          <h3 className="text-lg font-bold text-slate-900">Updates & Maintenance</h3>
          <p className="text-sm text-slate-600 leading-relaxed">
            Purchases include ongoing maintenance releases and bug fixes accessible directly from your personal account vault.
          </p>
        </div>
      </div>

      {/* Quality Commitments */}
      <div className="bg-slate-900 rounded-xl p-6 sm:p-10 text-white border border-slate-800 space-y-6">
        <h2 className="text-xl sm:text-2xl font-bold text-white">
          Our Operational Commitments
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm text-slate-300">
          <div className="flex items-start gap-3">
            <CheckCircle className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <strong className="text-white block font-semibold">Sold Directly by FFSHOP</strong>
              FFSHOP sells the proprietor’s own work directly. It does not purchase products for resale or accept third-party sellers or product submissions.
            </div>
          </div>
          <div className="flex items-start gap-3">
            <CheckCircle className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <strong className="text-white block font-semibold">PCI-DSS Tokenized Payments</strong>
              Payment card credentials never touch our web servers; transactions are processed by certified gateways.
            </div>
          </div>
          <div className="flex items-start gap-3">
            <CheckCircle className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <strong className="text-white block font-semibold">Expiring Secure Download Links</strong>
              Digital deliveries are protected with cryptographic tokens, download limits, and account-bound access.
            </div>
          </div>
          <div className="flex items-start gap-3">
            <CheckCircle className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <strong className="text-white block font-semibold">Transparent Licensing</strong>
              Clear Standard vs. Extended terms with no recurring subscription surprises or hidden royalties.
            </div>
          </div>
        </div>
      </div>

      {/* Verified Business Profile & Legal Coordinates for Merchant Gateways */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-5 border-b border-slate-200">
          <div>
            <p className="inline-flex items-center gap-1.5 text-emerald-700 text-xs font-semibold uppercase tracking-wider mb-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              Indian Sole Proprietorship
            </p>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900">
              Business Entity & Ownership Information
            </h2>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs sm:text-sm">
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
            <span className="text-slate-500 font-medium block">Legal Business Name</span>
            <span className="text-slate-900 font-bold text-base block">FFSHOP</span>
          </div>

          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
            <span className="text-slate-500 font-medium block">Brand Name</span>
            <span className="text-slate-900 font-bold text-base block">FFDigital</span>
          </div>

          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
            <span className="text-slate-500 font-medium block">Owner / Proprietor</span>
            <span className="text-slate-900 font-bold text-base block">Prankrishna Das</span>
          </div>

          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
            <span className="text-slate-500 font-medium block">Customer Support Phone</span>
            <a href="tel:+919793970031" className="text-blue-600 font-bold text-base block hover:underline tabular-nums">
              +91 9793970031
            </a>
          </div>

          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
            <span className="text-slate-500 font-medium block">Official Support Email</span>
            <a href="mailto:ffdigital.support@gmail.com" className="text-blue-600 font-bold text-sm block hover:underline break-all">
              ffdigital.support@gmail.com
            </a>
          </div>

          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-1 sm:col-span-2">
            <span className="text-slate-500 font-medium block">Customer Support Timing</span>
            <span className="text-slate-900 font-semibold block tabular-nums">
              Monday to Saturday, 10:00 AM to 6:00 PM IST (Closed Sundays & National Holidays)
            </span>
          </div>

          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5 sm:col-span-3 lg:col-span-2">
            <span className="text-slate-500 font-medium block">Registered Office Address</span>
            <p className="text-slate-800 leading-relaxed font-medium tabular-nums">
              House no 417, Near Santosh Tea stall, Labour Chauraha, Shantipuram, Prayagraj, Uttar Pradesh - 211013, India
            </p>
          </div>

          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5 sm:col-span-3 lg:col-span-1">
            <span className="text-slate-500 font-medium block">Permanent Address</span>
            <p className="text-slate-800 leading-relaxed font-medium tabular-nums">
              02 No Takimari, Mantadari, PO: Milanpally, Dist: Jalpaiguri, West Bengal - 735133, India
            </p>
          </div>
        </div>
      </div>

      {/* CTA Box */}
      <div className="p-6 sm:p-8 rounded-xl bg-slate-50 border border-slate-200 text-center space-y-4">
        <h3 className="text-xl sm:text-2xl font-bold text-slate-900">
          Explore Our Digital Catalog
        </h3>
        <p className="text-sm text-slate-600 max-w-lg mx-auto">
          Browse original templates and editable source code created and sold by FFSHOP.
        </p>
        <button
          onClick={() => navigate('/products')}
          className="inline-flex items-center gap-2 px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg text-sm transition-colors min-h-[44px] cursor-pointer"
        >
          <span>Browse All Products</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
