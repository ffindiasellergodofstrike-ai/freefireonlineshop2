import React, { useState } from 'react';
import { Search } from 'lucide-react';
import { FAQAccordion, FAQItem } from '../components/FAQAccordion';
import { useApp } from '../context/AppContext';

export const FAQPage: React.FC = () => {
  const { navigate } = useApp();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  const faqs: FAQItem[] = [
    {
      category: 'General',
      question: 'Can I customize the files I purchase?',
      answer:
        'Yes. You can customize the purchased files for your own project. You may not redistribute or resell the original package as a competing digital product.',
    },
    {
      category: 'Downloads',
      question: 'How quickly do I get access to my digital files after payment?',
      answer:
        'As soon as payment is verified, FFDigital emails a secure download link to the address you entered at checkout. If the email does not arrive, check your spam folder and contact support.',
    },
    {
      category: 'Technical',
      question: 'Is the source code encrypted or hidden?',
      answer:
        'No. 100% of the source code on FFDigital is clean, unencrypted, and human-readable. You can modify any part of the template to fit your specific needs.',
    },
    {
      category: 'Technical',
      question: 'Do I get free future updates?',
      answer:
        'Yes! Every digital purchase includes lifetime free updates. Whenever we release an improved version or fix bugs, you can download the latest version from your dashboard at no extra cost.',
    },
    {
      category: 'General',
      question: 'Can I host LinkNest Pro on my own domain?',
      answer:
        'Absolutely! You can host it on any domain or subdomain using services like Vercel, Netlify, or your own hosting provider.',
    },
    {
      category: 'Payments',
      question: 'What payment methods do you accept?',
      answer:
        'We support all major payment methods including UPI, Credit/Debit Cards, Net Banking, and popular digital wallets to ensure a smooth checkout experience for Indian users.',
    },
    {
      category: 'Technical',
      question: 'Do I need a database for LinkNest Pro?',
      answer:
        'No. LinkNest Pro is a pure HTML/CSS/JS template designed for speed and simplicity. It does not require a complex database backend, making it ultra-fast and easy to host.',
    },
    {
      category: 'Security',
      question: 'Is my payment information secure?',
      answer:
        'Yes, all payments are processed through industry-standard secure payment gateways with 256-bit SSL encryption. We do not store your credit card or bank details on our servers.',
    },
    {
      category: 'General',
      question: 'How do I contact support if I have issues?',
      answer:
        'You can reach out to us via our Contact Page or email us directly. We usually respond to technical support queries within 24-48 hours.',
    },
    {
      category: 'General',
      question: 'Can I resell the original downloaded package?',
      answer:
        'No. Your purchase gives you access to use and customize the files, but the original package may not be redistributed or resold as a competing product.',
    },
    {
      category: 'Technical',
      question: 'Can I change the colors and fonts?',
      answer:
        'Yes, the template is built with Tailwind CSS, making it extremely easy to customize colors, fonts, and layouts to match your brand identity.',
    },
    {
      category: 'Refunds',
      question: 'What is your refund policy?',
      answer:
        'If you have not successfully downloaded the ZIP, contact support within 7 calendar days of payment confirmation. We review email dispatch, link requests and completed transfer records. Receiving the email or clicking the link does not by itself make the purchase final. After a completed download, the purchase is normally final, subject to statutory rights.',
    },
  ];

  const filteredFaqs = faqs.filter((faq) => {
    const matchesCategory = selectedCategory === 'all' || faq.category === selectedCategory;
    const matchesQuery =
      faq.question.toLowerCase().includes(searchQuery.toLowerCase()) ||
      faq.answer.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesQuery;
  });

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-10">
      <div className="max-w-2xl mx-auto text-center space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">
          Knowledge Base
        </p>
        <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">
          Frequently Asked Questions
        </h1>
        <p className="text-slate-600 text-sm sm:text-base">
          Find answers regarding digital purchases, delivery, version upgrades, and technical support.
        </p>

        {/* Search Bar */}
        <div className="relative max-w-md mx-auto pt-2">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 mt-1" />
          <input
            type="text"
            placeholder="Search FAQs (e.g. download, refund, PHP version)..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 min-h-[44px]"
          />
        </div>
      </div>

      {/* Category Filter Buttons */}
      <div className="flex items-center justify-center gap-2 flex-wrap text-xs">
        {['all', 'Downloads', 'Technical', 'General', 'Refunds'].map((cat) => (
          <button
            key={cat}
            onClick={() => setSelectedCategory(cat)}
            className={`px-3.5 py-2 rounded-md font-semibold transition-colors capitalize min-h-[38px] cursor-pointer ${
              selectedCategory === cat
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            {cat === 'all' ? 'All Questions' : cat}
          </button>
        ))}
      </div>

      {/* Accordion Component */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 sm:p-8">
        {filteredFaqs.length === 0 ? (
          <div className="text-center py-8 text-slate-500 text-sm">
            No questions match "{searchQuery}". Try another keyword or submit a ticket to our support team.
          </div>
        ) : (
          <FAQAccordion items={filteredFaqs} allowMultiple />
        )}
      </div>

      {/* Still Have Questions CTA */}
      <div className="p-6 sm:p-8 rounded-xl bg-slate-50 border border-slate-200 text-center space-y-3">
        <h3 className="text-lg font-bold text-slate-900">Still have questions?</h3>
        <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">
          Our technical support engineers are on standby to answer any pre-sale architectural or licensing questions.
        </p>
        <button
          onClick={() => navigate('/contact')}
          className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold rounded-lg transition-colors min-h-[44px] cursor-pointer"
        >
          Contact Customer Support Desk
        </button>
      </div>
    </div>
  );
};
