import React, { useState } from 'react';
import {
  Mail,
  Clock,
  Send,
  Headphones,
  Phone,
  MapPin,
  Building,
  UserCheck,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';

export const ContactPage: React.FC = () => {
  const { showToast } = useToast();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [orderNumber, setOrderNumber] = useState('');
  const [message, setMessage] = useState('');

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!name || !email || !message) {
      showToast('error', 'Missing Information', 'Please complete all required fields.');
      return;
    }
    const topic = new FormData(e.currentTarget).get('topic');
    const emailSubject = encodeURIComponent(`FFDigital support – ${topic}`);
    const body = encodeURIComponent(
      `Name: ${name}\r\nEmail: ${email}\r\nOrder reference: ${orderNumber || 'Not provided'}\r\n\r\n${message}`
    );
    window.location.href = `mailto:ffdigital.support@gmail.com?subject=${emailSubject}&body=${body}`;
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-10">
      <div className="max-w-3xl space-y-2.5">
        <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">
          Official Customer Support & Business Coordinates
        </p>
        <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">
          Contact FFDigital Support
        </h1>
        <p className="text-slate-600 text-sm sm:text-base leading-relaxed">
          Need assistance with your digital template order, download status, or billing queries? Contact FFSHOP, the business operating FFDigital.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Support Channels & Official Legal Info (5 cols) */}
        <div className="lg:col-span-5 space-y-6">
          {/* Direct Support Channels */}
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900 pb-3 border-b border-slate-100 flex items-center gap-2">
              <Headphones className="w-5 h-5 text-blue-600" />
              <span>Direct Support Channels</span>
            </h3>

            <div className="space-y-3 text-xs sm:text-sm">
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 flex items-start gap-3">
                <Mail className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-semibold text-slate-900">Official Support Email</h4>
                  <a href="mailto:ffdigital.support@gmail.com" className="text-blue-600 font-semibold hover:underline text-xs sm:text-sm break-all">
                    ffdigital.support@gmail.com
                  </a>
                  <span className="text-xs text-slate-500 block mt-1">
                    Response time: Within 2 to 4 hours
                  </span>
                </div>
              </div>

              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 flex items-start gap-3">
                <Phone className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-semibold text-slate-900">Phone Helpline</h4>
                  <a href="tel:+919793970031" className="text-blue-600 font-bold hover:underline text-sm tabular-nums">
                    +91 9793970031
                  </a>
                  <span className="text-xs text-slate-500 block mt-0.5">
                    Call during support hours
                  </span>
                </div>
              </div>

              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 flex items-start gap-3">
                <Clock className="w-5 h-5 text-slate-600 shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-semibold text-slate-900">Support Timing</h4>
                  <p className="text-slate-700 font-medium text-xs sm:text-sm tabular-nums">Monday to Saturday, 10:00 AM to 6:00 PM IST</p>
                  <span className="text-xs text-slate-500 block mt-0.5">Closed on Sundays & national public holidays</span>
                </div>
              </div>
            </div>
          </div>

          {/* Official Business & Legal Entity Card */}
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900 pb-3 border-b border-slate-100 flex items-center gap-2">
              <UserCheck className="w-5 h-5 text-emerald-600" />
              <span>Business Entity & Address Details</span>
            </h3>

            <div className="space-y-3.5 text-xs text-slate-600">
              <div className="pb-3 border-b border-slate-100 flex justify-between items-center">
                <span className="font-medium text-slate-500">Legal business name</span>
                <span className="font-semibold text-slate-900">FFSHOP</span>
              </div>

              <div className="pb-3 border-b border-slate-100 flex justify-between items-center">
                <span className="font-medium text-slate-500">Brand Name:</span>
                <span className="font-semibold text-slate-900">FFDigital</span>
              </div>

              <div className="pb-3 border-b border-slate-100 flex justify-between items-center">
                <span className="font-medium text-slate-500">Owner / Proprietor:</span>
                <span className="font-semibold text-slate-900">Prankrishna Das</span>
              </div>

              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-slate-900 text-xs">
                  <Building className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  <span>Registered Address</span>
                </div>
                <p className="text-slate-600 text-xs leading-relaxed tabular-nums">
                  House no 417, Near Santosh Tea stall, Labour Chauraha, Shantipuram, Prayagraj, Uttar Pradesh - 211013, India
                </p>
              </div>

              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-slate-900 text-xs">
                  <MapPin className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  <span>Permanent Address</span>
                </div>
                <p className="text-slate-600 text-xs leading-relaxed tabular-nums">
                  02 No Takimari, Mantadari, PO: Milanpally, Dist: Jalpaiguri, West Bengal - 735133, India
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Contact Form (7 cols) */}
        <div className="lg:col-span-7">
          <div className="bg-white rounded-xl border border-slate-200 p-6 sm:p-8 shadow-xs">
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="pb-3 border-b border-slate-100">
                <h3 className="text-lg font-bold text-slate-900">
                  Email FFDigital Support
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                  This form opens an email draft in your mail app. Include your order ID for order or payment questions.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Your Full Name</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Rahul Sharma"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 min-h-[44px]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Email Address</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 min-h-[44px]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Inquiry Topic</label>
                  <select
                    name="topic"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 font-medium min-h-[44px]"
                  >
                    <option value="Digital product download">Digital Product Download Issue</option>
                    <option value="Template or source code">Template / Source Code Inquiries</option>
                    <option value="Billing or refund">Billing or Refund Request</option>
                    <option value="Payment verification">Payment Deducted but Order Pending</option>
                    <option value="Setup assistance">Technical Support / Setup Assistance</option>
                    <option value="General inquiry">General Store Inquiry</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Order ID / Reference <span className="text-slate-400 font-normal">(optional)</span>
                  </label>
                  <input
                    type="text"
                    value={orderNumber}
                    onChange={(e) => setOrderNumber(e.target.value)}
                    placeholder="e.g. FFD-2026-XXXX or UTR"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 font-mono min-h-[44px]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Your Message / Issue Details</label>
                <textarea
                  required
                  rows={5}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Provide your Order ID, transaction details, or any questions for our support team..."
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              <button
                type="submit"
                className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg text-sm transition-colors flex items-center justify-center gap-2 min-h-[44px] cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>Open Email Draft</span>
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
