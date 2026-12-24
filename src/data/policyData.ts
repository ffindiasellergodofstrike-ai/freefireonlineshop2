import React from 'react';

export interface PolicySection {
  id: string;
  title: string;
  content: string | React.ReactNode;
}

export interface Policy {
  slug: string;
  title: string;
  subtitle: string;
  lastUpdated: string;
  quickSummary: string[];
  sections: PolicySection[];
}

const immediateEmailDelivery = 'As soon as FFDigital verifies payment, we automatically send an email with a secure download link to the address provided at checkout.';
const noCancellationWindow = 'Paid digital orders have no cancellation window because fulfillment starts as soon as payment is verified.';
const nonDeliverySupport = 'If you paid and did not receive the download email, could not download the ZIP, or have an unused purchase, contact ffdigital.support@gmail.com or call +91 9793970031 with your order ID and payment reference. We review the records and refund eligible items if there is no evidence of a completed download.';
const originalProductOwnership = 'I’m Prankrishna Das, the sole proprietor of FFSHOP. I built FFDigital and create and own the original templates, source code, documentation and product materials I publish here. I sell my work directly through FFSHOP.';

const rawPolicyData: Record<string, Policy> = {
  terms: {
    slug: "terms",
    title: "Terms & Conditions",
    subtitle: "Terms for using FFDigital and buying downloadable products from FFSHOP.",
    lastUpdated: 'December 24, 2026',
    quickSummary: [
      "FFDigital is operated by FFSHOP, a sole proprietorship of Prankrishna Das.",
      "Product prices are one-time amounts in Indian rupees (INR).",
      "Indian law governs these terms and your statutory consumer rights apply."
    ],
    sections: [
      {
        id: "operator-identity",
        title: "1. Business identity",
        content: "I’m Prankrishna Das. I run FFDigital at https://www.ffdigital.shop/ through my sole proprietorship, FFSHOP. I sell my downloadable website templates, source code and related developer assets. My registered business address is House no 417, Near Santosh Tea stall, Labour Chauraha, Shantipuram, Prayagraj, Uttar Pradesh – 211013, India."
      },
      {
        id: "binding-agreement",
        title: "2. Orders and agreement",
        content: "By using the store or placing an order, you agree to these terms and the applicable product licence. Review the product description, included files, system requirements and store policies before paying. Provide accurate contact details so we can verify and deliver your order."
      },
      {
        id: "pricing-payments",
        title: "3. Pricing and payment",
        content: "Prices are in Indian rupees (INR) and represent a one-time charge for the listed digital package. You may include different products in an order, with one copy of each product. Check your order total, including any applied discounts and applicable charges, before paying. We fulfill orders after payment confirmation."
      },
      {
        id: "digital-product-delivery",
        title: "4. Digital delivery and cancellation",
        content: `${immediateEmailDelivery} ${noCancellationWindow} See the Refund & Cancellation Policy for unused purchases and delivery issues.`
      },
      {
        id: "intellectual-property",
        title: "5. Intellectual property and licences",
        content: `${originalProductOwnership} A purchase grants usage rights under the applicable product licence. Third-party libraries included in a package remain subject to their own licences.`
      },
      {
        id: "termination",
        title: "6. Suspension and termination",
        content: "We may suspend or terminate access for a material breach of these terms or the product licence, fraud, or unauthorized access or distribution. Where appropriate, we will explain the reason and provide a way to contact support. Termination does not affect rights and obligations already accrued or remedies available under applicable law."
      },
      {
        id: "liability-limit",
        title: "7. Limitation of liability",
        content: "To the extent permitted by law, FFSHOP is not liable for indirect losses or failures caused by third-party hosting or services outside our control. Where the law permits, liability for an order is limited to the amount paid for that order. These terms do not restrict statutory consumer rights or liability that cannot legally be limited."
      },
      {
        id: "governing-law",
        title: "8. Governing law and jurisdiction",
        content: "These terms are governed by the laws of India. Disputes may be brought before the competent courts or consumer commissions in India under applicable jurisdiction rules."
      },
      {
        id: "support-coordination",
        title: "9. Contact",
        content: "Email ffdigital.support@gmail.com or call +91 9793970031, Monday to Saturday, 10:00 AM to 6:00 PM IST."
      }
    ]
  },
  refund: {
    slug: "refund",
    title: "Refund & Cancellation Policy",
    subtitle: "Eligibility, request deadlines and processing times for digital purchases from FFSHOP.",
    lastUpdated: 'December 24, 2026',
    quickSummary: [
      "Submit eligible refund requests within 7 calendar days.",
      noCancellationWindow,
      "A digital product is eligible for a refund if its ZIP was not successfully downloaded and you report it within the request window. Receiving the email or visiting the download link does not by itself affect eligibility.",
      "Contact us by email or phone. Approved refunds go to the original payment method within 5 to 7 working days."
    ],
    sections: [
      {
        id: "refund-eligibility",
        title: "1. Refund eligibility and completed downloads",
        content: "If payment was verified and the ZIP was not successfully downloaded, you may request a refund for the unused item. An email send attempt, opening a download link, or an interrupted transfer does not establish that the ZIP was downloaded. A completed download is normally final, subject to applicable consumer rights. For orders containing several products, we review each item separately. Duplicate charges, failed orders and materially incorrect files can be reviewed separately."
      },
      {
        id: "refund-request-window",
        title: "2. Refund request window",
        content: "Report an unused purchase or a delivery issue within 7 calendar days of payment confirmation. If the email does not arrive after confirmation, you can contact us immediately. Report duplicate charges or a debit for a failed order within 7 calendar days of the relevant debit."
      },
      {
        id: "refund-process",
        title: "3. How to request a refund",
        content: "Email ffdigital.support@gmail.com or call +91 9793970031, Monday to Saturday, 10:00 AM to 6:00 PM IST. Include your order ID if available, payment reference, the email address or mobile number used at checkout, and a description of the issue. We review requests within 24 to 48 business hours. We check payment confirmation, when our email provider accepted the message, when the download link was requested, and whether the server recorded a completed ZIP transfer. Order activity can include timestamps, product identifiers and the request IP address. We use the records alongside any information you provide. Incomplete records or a link request alone are insufficient to establish a completed download."
      },
      {
        id: "refund-timeline",
        title: "4. Refund method and turnaround",
        content: "Approved refunds are returned through the original payment provider to the payment method used for the order. Allow 5 to 7 working days from approval for the credit to appear, subject to your bank or payment provider."
      },
      {
        id: "refund-disputes",
        title: "5. If you dispute our decision",
        content: "Reply to our decision email with your order reference and any missing details. I will recheck the payment and download records and explain the decision. You can also raise the issue through our Grievance Redressal Policy or use remedies available under applicable law."
      },
      {
        id: "order-cancellation",
        title: "6. Paid digital orders and cancellation",
        content: `${immediateEmailDelivery} ${noCancellationWindow}`
      }
    ]
  },
  delivery: {
    slug: 'delivery',
    title: 'Shipping & Delivery Policy',
    subtitle: 'Official digital delivery guidelines for all templates, source code, and electronic products on FFDigital.',
    lastUpdated: 'December 24, 2026',
    quickSummary: [
      'FFDigital sells exclusively digital downloadable products, website templates, and source code.',
      'Paid orders may also show a download link on the order confirmation page or account dashboard.',
      'We email a secure download link immediately after payment verification.',
      'No physical shipping or shipping fees apply.',
      'Zero shipping charges across all digital assets.',
    ],
    sections: [
      {
        id: 'digital-nature',
        title: '1. Digital Goods & Electronic Delivery Model',
        content: 'FFDigital sells exclusively digital software products and electronic services (including website templates, React templates, HTML/CSS/JS themes, SaaS starter kits, admin dashboards, scripts, and digital assets). No physical parcels, discs, boxes, or printed paperwork are shipped. There are zero shipping or handling fees.'
      },
      {
        id: 'delivery-channels',
        title: "2. Delivery by email",
        content: `${immediateEmailDelivery} Download access may also be available on the order confirmation page or in your account dashboard.`
      },
      {
        id: 'delivery-timeframe',
        title: "3. When fulfillment starts",
        content: noCancellationWindow
      },
      {
        id: 'potential-delays',
        title: "4. Missing delivery email",
        content: `Check the email address you entered at checkout and your spam folder. ${nonDeliverySupport}`
      },
      {
        id: 'support-hours',
        title: '5. Fulfillment Assistance & Contact',
        content: 'Our fulfillment and support desk operates Monday to Saturday, 10:00 AM to 6:00 PM IST. For any delivery questions or status checks, email ffdigital.support@gmail.com or call +91 9793970031.'
      }
    ]
  },
  chargebacks: {
    slug: 'chargebacks',
    title: 'Chargeback & Payment Dispute Policy',
    subtitle: 'How I review payment disputes, what records I check, and how to get help.',
    lastUpdated: 'December 24, 2026',
    quickSummary: [
      'Contact FFSHOP for help with failed delivery, duplicate debits or other billing issues.',
      'I review payment, email dispatch and download records for the affected order.',
      'You can request a second review, raise a grievance or use applicable financial dispute channels.',
    ],
    sections: [
      {
        id: 'pre-dispute-contact',
        title: '1. Request a review',
        content: 'Email ffdigital.support@gmail.com or call +91 9793970031 with the order ID, payment reference and a description of the issue. I review the request within 24 to 48 business hours and explain the outcome. See the Refund & Cancellation Policy for the refund window and processing time.',
      },
      {
        id: 'unjustified-disputes',
        title: '2. Records used in payment disputes',
        content: 'I review the payment record, email dispatch status, link requests and completed ZIP transfers for the relevant products. A link request can come from a customer or an automated security tool. The request IP address or email dispatch alone is insufficient to establish a completed download.',
      },
      {
        id: 'account-banning',
        title: '3. If you disagree with the outcome',
        content: 'Reply to my decision email with your order reference and additional details, or raise the matter through the Grievance Redressal Policy. You can also contact your payment provider or financial institution as permitted under its rules and applicable law.',
      },
      {
        id: 'legal-recourse',
        title: '4. Review with payment providers',
        content: 'When a payment provider requests supporting records, I may provide relevant transaction details and order activity under the Privacy Policy and applicable law. Individual dispute outcomes depend on the evidence and the payment provider’s review.',
      }
    ]
  },
  fraud: {
    slug: 'fraud',
    title: 'Fraud Prevention & Abuse Policy',
    subtitle: 'Operational protocols, automated filters, and legal policies set to eliminate transaction fraud and system abuse.',
    lastUpdated: '[DATE]',
    quickSummary: [
      'Prohibits VPN/proxy use, false identities, or stolen payment credentials.',
      'Active logging of IP addresses, geographic location, and checkout metadata.',
      'Immediate referral of financial cyber-fraud to cyber cells.',
      'Proprietor reserves the right to request proof of purchase identity.',
    ],
    sections: [
      {
        id: 'zero-tolerance',
        title: '1. Zero Tolerance for Financial Fraud',
        content: 'FFDigital maintains a strict zero-tolerance stance toward carding, stolen credit cards, fake payment receipts, or any other unauthorized payment methods. Any attempt to use compromised financial credentials to download our premium scripts, source code, or digital templates is treated as theft under the Indian Penal Code and Information Technology Act.'
      },
      {
        id: 'security-monitoring',
        title: '2. Security Filters & Metadata Collection',
        content: 'Our checkout system employs active security filters to identify high-risk orders. We collect, analyze, and log transaction metadata, including user IP address, geographic location, hosting provider details, proxy/VPN status, email age, and session patterns. Orders matching severe risk patterns or using anonymous VPN services will be flagged for manual approval or automatically cancelled.'
      },
      {
        id: 'identity-verification',
        title: '3. Identity Verification Checks',
        content: 'To secure transactions, the Proprietor reserves the absolute right to temporarily hold any download order and request billing identity verification. This may include asking for basic cardholder confirmation or verification from the registered email. Failure to cooperate with security verification checks within 72 hours will result in automatic order cancellation and refund.'
      },
      {
        id: 'criminal-referrals',
        title: '4. Law Enforcement & Cyber Cell Referrals',
        content: 'In cases of confirmed payment fraud, stolen credit cards, or malicious hacking of payment gateways, we do not simply issue a refund. We actively compile and report all transaction details, logged IP addresses, user accounts, and telemetry logs directly to the Indian National Cyber Crime Reporting Portal, local cyber police cells, and secure credit reporting agencies.'
      }
    ]
  },
  privacy: {
    slug: "privacy",
    title: "Privacy Policy",
    subtitle: "How FFSHOP handles personal information when you use FFDigital.",
    lastUpdated: 'December 24, 2026',
    quickSummary: [
      "We use contact and order details to fulfill purchases, verify payments and provide support.",
      "Payment providers process payment credentials on their checkout pages.",
      "You can contact us about your data, privacy rights or a complaint."
    ],
    sections: [
      {
        id: "data-collection",
        title: "1. Information we collect",
        content: "We collect information you provide, such as your name, email address, mobile number, and account, checkout and support details. We also record order details, payment status and references, session information, and email dispatch status. Download activity connected with your order may include link request and transfer timestamps, product IDs and the IP address of the request. Full card numbers and bank PINs are entered on the payment provider’s checkout page."
      },
      {
        id: "data-usage",
        title: "2. How we use information",
        content: "We use your information to create accounts, verify payments, send order confirmations, deliver files, provide support, review refund and delivery disputes, prevent fraud, keep required records and comply with applicable law."
      },
      {
        id: "third-party-sharing",
        title: "3. When we disclose information",
        content: "We share information as needed with payment processors, hosting and storage providers, and transactional email services. These parties may apply their own privacy terms when you use their services directly. We may also disclose information where legally required or to address fraud or disputes. FFSHOP does not sell personal information."
      },
      {
        id: "data-security",
        title: "4. Protection and retention",
        content: "We use safeguards such as HTTPS in production and access controls for order and account records. We keep personal information for as long as needed for the purposes described here and for applicable accounting, legal and dispute-resolution obligations."
      },
      {
        id: "retention-rights",
        title: "5. Your rights and contact details",
        content: "Subject to applicable Indian law, you may request information about your data, seek correction or erasure, withdraw consent where processing is based on consent, or raise a grievance. Email ffdigital.support@gmail.com to reach Prankrishna Das, FFSHOP’s proprietor and grievance contact. We may ask you to verify your identity."
      },
      {
        id: "cookies",
        title: "6. Cookies and browser storage",
        content: "We use a session cookie for sign-in and checkout. Browser storage remembers your cart, coupon, wishlist and account information. You can manage cookies and clear site storage in your browser. Doing so may sign you out or reset your cart and preferences. Payment provider pages may use their own cookies."
      },
      {
        id: "policy-changes",
        title: "7. Applicable law and policy changes",
        content: "We handle personal information under applicable Indian laws, including the Digital Personal Data Protection Act, 2023 and its rules as they apply. We will publish changes here, update the date above and provide additional notice of material changes where required by law."
      }
    ]
  },
  cookies: {
    slug: "cookies",
    title: "Cookie Policy",
    subtitle: "How FFDigital uses cookies and browser storage.",
    lastUpdated: "December 23, 2026",
    quickSummary: [
      "We use a session cookie for account and checkout access.",
      "Browser storage lets the store remember your cart, coupon and wishlist."
    ],
    sections: [
      {
        id: "essential-cookies",
        title: "1. Session cookie",
        content: "FFDigital uses a session cookie to keep you signed in or maintain a guest session during checkout."
      },
      {
        id: "browser-storage",
        title: "2. Browser storage",
        content: "The store uses browser storage to remember your cart, applied coupon, wishlist and certain account or order information on this device."
      },
      {
        id: "browser-control",
        title: "3. Browser preferences",
        content: "You can block cookies or clear site data from your browser settings. Clearing site data can reset your cart and preferences. Blocking the session cookie can prevent sign-in or checkout. Payment provider pages may have their own cookies and policies."
      }
    ]
  },
  'ip-copyright': {
    slug: 'ip-copyright',
    title: 'Intellectual Property & Copyright Policy',
    subtitle: 'Legal regulations declaring absolute ownership of source files, templates, and protection clauses.',
    lastUpdated: '[DATE]',
    quickSummary: [
      'I own the original source code, designs and documentation I create for FFDigital.',
      'No resale, redistribution, or modification for competing purposes.',
      'Active legal protection under the Indian Copyright Act, 1957.',
    ],
    sections: [
      {
        id: 'proprietor-ownership',
        title: "1. Ownership of original products",
        content: `${originalProductOwnership} Original material is protected under applicable copyright law. Third-party software libraries remain subject to their own licences.`
      },
      {
        id: 'no-commercial-resale',
        title: '2. Prohibiting Secondary Resale & Redistribution',
        content: 'Purchasing a digital asset or template from our store provides a single usage license as outlined in our Digital License Policy. Under no circumstances are you permitted to: (a) Re-sell, sublicense, or distribute the source files standalone; (b) Host downloaded files on public repositories, forums, or cloud links; (c) Bundle our assets inside other templates, packages, or market builders to sell under your own name.'
      },
      {
        id: 'anti-piracy',
        title: '3. Anti-Piracy Monitoring',
        content: 'We actively scan public digital networks, code-sharing forums, group-buy sites, and template platforms for copyrighted assets belonging to FFDigital. We apply technical markers inside our script source codes to trace leaked files back to the corresponding customer order and account.'
      },
      {
        id: 'copyright-enforcement',
        title: '4. Copyright Infringement & Legal Action',
        content: 'If an unauthorized distribution, leak, or resale of our digital assets is detected: (a) Your buyer license will be immediately terminated; (b) We will issue formal DMCA takedown requests to hosting providers and web registrars; (c) We reserve the right to initiate legal proceedings for copyright infringement and monetary damages under the Indian Copyright Act, 1957, and relevant provisions of the IT Act, 2000.'
      }
    ]
  },
  license: {
    slug: 'license',
    title: 'Digital Product License',
    subtitle: 'The legal framework defining permitted usages, single-user limitations, and commercial boundaries of downloaded assets.',
    lastUpdated: '[DATE]',
    quickSummary: [
      'Grants a limited, non-exclusive, non-transferable single-user license.',
      'Authorized for use in personal or client commercial projects.',
      'No file extraction, repackaging, or re-selling allowed.',
      'Violation results in immediate license deactivation and legal dispute.',
    ],
    sections: [
      {
        id: 'license-grant',
        title: '1. Limited Single-User License Grant',
        content: 'When you purchase a digital product (source code, script, template, utility, etc.) from FFDigital, you are not buying the underlying copyright or ownership. Instead, Prankrishna Das grants you a limited, non-exclusive, non-transferable, revocable single-user license. This license allows you to download and use the product in accordance with these terms.'
      },
      {
        id: 'permitted-uses',
        title: '2. Permitted Commercial & Personal Uses',
        content: 'Under this license, you are authorized to: (a) Use the code/template for your own personal website or application; (b) Use the code/template for exactly one client project, provided the client receives the finished compiled application and does not have direct access to our raw source ZIP; (c) Customize, modify, or extend the source code to suit your technical requirements.'
      },
      {
        id: 'prohibited-actions',
        title: '3. Prohibited Redistribution & Reselling',
        content: 'The following activities are strictly prohibited under this license: (a) Distributing, sharing, leaking, or sublicensing the raw source files or assets to any third party; (b) Creating a derivative digital product (e.g., modified script or layout) and selling it on competing template markets; (c) Using our assets to build software-as-a-service (SaaS) white-label platforms where end-users can copy or extract our raw design/source code.'
      },
      {
        id: 'termination',
        title: '4. License Deactivation & Termination',
        content: 'This license auto-terminates immediately if you violate any restriction. Upon termination: (a) You must destroy all local copies of the downloaded source files; (b) Your customer account on FFDigital will be closed; (c) You must immediately take down any website, project, or application utilizing our proprietary scripts or templates.'
      }
    ]
  },
  'acceptable-use': {
    slug: 'acceptable-use',
    title: 'Acceptable Use Policy',
    subtitle: 'System regulations regarding proper behavior, security standards, and strict system compliance requirements.',
    lastUpdated: '[DATE]',
    quickSummary: [
      'Prohibits web scrapers, automated downloading scripts, and crawlers.',
      'Bans reverse-engineering, vulnerability testing, and server spamming.',
      'Assets must not be integrated into malicious or infringing projects.',
      'IP blacklisting and legal action will protect hosting infrastructure.',
    ],
    sections: [
      {
        id: 'authorized-behavior',
        title: '1. Authorized Use of Services',
        content: 'You agree to use FFDigital and its secure dashboard strictly for authorized purposes (i.e., browsing available digital catalog listings, completing purchases, and downloading acquired assets for legitimate projects).'
      },
      {
        id: 'scraping-scrapers',
        title: '2. Prohibiting Scrapers and Automated Tools',
        content: 'You are strictly prohibited from using automated scripts, web scrapers, curl commands, spiders, crawlers, or high-volume request utilities to: (a) Extract product listings, descriptions, or visual assets; (b) Bypass payment checkouts to directly scrape direct download links; (c) Place mock orders or create fake user profiles.'
      },
      {
        id: 'malicious-activities',
        title: '3. Prohibiting Security Attacks & Vulnerability Hacking',
        content: 'You must not attempt to compromise the security or integrity of our systems. This includes: (a) Uploading or sending malicious scripts, viruses, or payloads; (b) Attempting to bypass download rate-limits; (c) Performing unauthorized vulnerability scans or pen-testing without the Proprietor\'s written consent; (d) Executing DDoS (Distributed Denial of Service) attacks.'
      },
      {
        id: 'ip-blocking',
        title: '4. Infrastructure Protection & IP Blocking',
        content: 'We actively monitor server traffic. Any IP address, hosting network, or account found violating this Acceptable Use Policy will be instantly and permanently blacklisted. We reserve the right to deploy Cloudflare/hosting firewalls to prevent network abuse and ensure continuous uptime for legitimate buyers.'
      }
    ]
  },
  security: {
    slug: 'security',
    title: 'Account & Website Security Policy',
    subtitle: 'Technical specifications, administrative safeguards, and user security responsibilities on FFDigital.',
    lastUpdated: '[DATE]',
    quickSummary: [
      'Encryption protects user password hashes and customer session data.',
      'Sharing credentials or leaking download tokens is strictly prohibited.',
      'Automated rate-limiters lock out profiles on concurrent active logins.',
      'Vulnerability disclosure guidelines for technical security reporting.',
    ],
    sections: [
      {
        id: 'encryption-standards',
        title: '1. Technical Security Measures',
        content: 'FFDigital employs rigorous security measures to protect customer information. All interactive checkout workflows, login forms, and account settings are secured with active SSL/TLS encryption protocols. User account passwords are encrypted and hashed before being stored in our administrative database, ensuring even database managers cannot read raw passwords.'
      },
      {
        id: 'credential-safekeeping',
        title: '2. Customer Account Safeguards',
        content: 'Your account is intended for your personal, individual use only. You are strictly responsible for maintaining strong, unique passwords and safeguarding your credentials. You agree to notify us immediately if you suspect any unauthorized access to your email or customer dashboard.'
      },
      {
        id: 'concurrent-logins',
        title: '3. Anti-Credential Sharing Controls',
        content: 'Our backend uses session-tracking tokens to detect concurrent logins. If our system flags multiple active sessions from different geographical coordinates or distinct ISPs simultaneously, it will treat it as unauthorized credential sharing. The account will be temporarily locked, download links will be invalidated, and you must verify identity via support to regain access.'
      },
      {
        id: 'responsible-disclosure',
        title: '4. Ethical Security & Responsible Disclosure',
        content: 'We welcome reports regarding genuine technical security bugs. If you discover a vulnerability or coding security loophole on our website, please report it privately to our grievance officer. Do not disclose the issue publicly, use it to bypass checkouts, or execute malicious hacks. We will address valid security issues promptly.'
      }
    ]
  },
  disclaimer: {
    slug: 'disclaimer',
    title: 'Website Disclaimer',
    subtitle: 'Legally cautious clauses detailing warranty exemptions, support boundaries, and operational limits of sold files.',
    lastUpdated: '[DATE]',
    quickSummary: [
      'All digital templates, tools, and code are provided completely "as is".',
      'No explicit or implicit warranties regarding compatibility or financial outcomes.',
      'Customer assumes complete integration and system compatibility risks.',
      'No legal liability is accepted for secondary hosting or coding costs.',
    ],
    sections: [
      {
        id: 'as-is-basis',
        title: '1. Provided "As Is" and "As Available"',
        content: 'All digital templates, scripts, source codes, PDF resources, documentation, and technical software sold on FFDigital are provided strictly on an "as is" and "as available" basis. The Proprietor makes no warranties, express or implied, regarding the continuous operation of products, compatibility with all future third-party frameworks, or complete error-free execution under custom setups.'
      },
      {
        id: 'no-guarantee',
        title: '2. No Income or Business Guarantee',
        content: 'FFDigital provides high-quality software utilities, development tools, and design packages. However, purchasing or utilizing our source files does not guarantee any specific financial return, web traffic, business expansion, or operational outcome. You are solely responsible for your own marketing, business administration, and software customization.'
      },
      {
        id: 'user-integration',
        title: '3. Compatibility and Technical Integration Risk',
        content: 'You assume complete responsibility for ensuring your web host, runtime environment, Node.js version, database server, and terminal environment match the specifications published on each product details page. The Proprietor does not provide complimentary server configurations, custom system upgrades, or coding modifications to adapt our templates to your custom setups.'
      },
      {
        id: 'third-party-dependencies',
        title: '4. Third-Party Libraries Disclaimer',
        content: 'Certain digital assets may rely on external third-party software libraries, APIs, or scripts (e.g., React, Tailwind CSS, etc.). We are not responsible for updates, changes, shutdowns, or compatibility breakages caused by independent third-party developers.'
      }
    ]
  },
  grievance: {
    slug: 'grievance',
    title: 'Grievance Redressal Policy',
    subtitle: 'Our formal grievance mechanisms compliant with Indian IT Act 2000 and Consumer Protection Rules.',
    lastUpdated: '[DATE]',
    quickSummary: [
      'Grievance redressal mechanism under Indian Information Technology laws.',
      'Grievance Officer: Prankrishna Das (Proprietor).',
      'Direct contact support via grievance-specific email.',
      'Strict legal response timeline: Acknowledge (48 hours), Resolve (1 month).',
    ],
    sections: [
      {
        id: 'legal-framework',
        title: '1. Redressal Framework & Indian Compliance',
        content: 'In compliance with the Information Technology Act, 2000, and the Consumer Protection (E-Commerce) Rules, 2020, FFDigital has established a structured Grievance Redressal Mechanism to address customer complaints, cyber-fraud queries, and billing disputes in a lawful and transparent manner.'
      },
      {
        id: 'grievance-officer',
        title: '2. Appointed Grievance Officer',
        content: 'For any formal complaints, legal inquiries, copyright claims, or technical disputes that could not be resolved by our standard support desk, you may contact our Grievance Officer directly: \n\n• Officer Name: Prankrishna Das \n• Designation: Proprietor & Grievance Officer \n• Principal Business Address: House no 417, Near Santosh Tea stall, Labour Chauraha, Shantipuram, Prayagraj, Uttar Pradesh - 211013, India | Permanent Address: 02 No Takimari, Mantadari, PO: Milanpally, Dist: Jalpaiguri, West Bengal - 735133, India \n• Grievance Redressal Email: ffdigital.support@gmail.com \n• Support Hours: Monday to Saturday, 10:00 AM to 6:00 PM IST.'
      },
      {
        id: 'handling-timeline',
        title: '3. Submission Procedure & Resolution Timeline',
        content: 'To submit a formal grievance, you must write to our Grievance Redressal Email with your Registered Email, Order ID, Transaction Number, and a clear description of the complaint. Our officer will: (a) Acknowledge receipt of the complaint within 48 business hours; (b) Conduct a thorough internal system audit; (c) Work to resolve the grievance or provide a formal decision within 30 days of the receipt.'
      },
      {
        id: 'jurisdiction-disputes',
        title: '4. Scope of Grievances',
        content: 'Grievance redressal is strictly limited to issues concerning technical download blocks, gateway transaction confirmation issues, billing errors, or copyright ownership disputes on our website. Please note that custom software customization requests, server-side debugging help, or user programming questions do not fall under the purview of formal grievances.'
      }
    ]
  },
  'contact-support': {
    slug: 'contact-support',
    title: 'Contact & Support Policy',
    subtitle: 'Support hours, communication guidelines, and customer assistance coordinates on FFDigital.',
    lastUpdated: '[DATE]',
    quickSummary: [
      'Customer support available Monday to Saturday, 10:00 AM to 6:00 PM IST.',
      'Official contact coordinates: ffdigital.support@gmail.com and +91 9793970031.',
      'Operated directly by Owner / Proprietor Prankrishna Das.',
      'Assistance for order delivery, payment verification, and technical issues.',
    ],
    sections: [
      {
        id: 'support-hours',
        title: '1. Official Customer Support Hours',
        content: 'Our customer support desk is operated directly by Prankrishna Das, Sole Proprietor of FFDigital. Customer support is available from Monday to Saturday, 10:00 AM to 6:00 PM Indian Standard Time (IST). Queries received outside operational hours or on national holidays are queued and answered on the next business day.'
      },
      {
        id: 'contact-channels',
        title: '2. Official Contact Coordinates',
        content: 'To reach our team for assistance, order queries, or payment status: \n\n• Brand Name: FFDigital \n• Owner / Proprietor: Prankrishna Das \n• Primary Support Email: ffdigital.support@gmail.com \n• Customer Support Phone: +91 9793970031 \n• Operational Hours: Monday to Saturday, 10:00 AM to 6:00 PM IST \n• Registered Address: House no 417, Near Santosh Tea stall, Labour Chauraha, Shantipuram, Prayagraj, Uttar Pradesh - 211013, India \n• Permanent Address: 02 No Takimari, Mantadari, PO: Milanpally, Dist: Jalpaiguri, West Bengal - 735133, India'
      },
      {
        id: 'support-scope',
        title: '3. Scope of Support Services',
        content: 'FFDigital provides assistance for: (a) Digital download access and file retrieval; (b) Payment gateway receipt verification and transaction inquiries; (c) Digital template unzip and setup documentation guidance; (d) Processing valid refund requests as per our Refund Policy.'
      },
      {
        id: 'communication-code',
        title: '4. Professional Communication Code',
        content: 'We strive to deliver helpful, prompt, and transparent customer service. We request customers to communicate politely with their order details and transaction reference. Abusive language, threats, or fraudulent claims are not tolerated.'
      }
    ]
  },
  cancellation: {
    slug: 'cancellation',
    title: 'Cancellation Policy',
    subtitle: 'Automatic fulfillment of paid digital orders and help with non-delivery.',
    lastUpdated: 'December 24, 2026',
    quickSummary: [
      noCancellationWindow,
      'FFDigital emails the download link immediately after payment verification.',
      'Contact support if you paid and did not receive a working download link.',
    ],
    sections: [
      {
        id: 'cancellation-overview',
        title: '1. Paid digital orders',
        content: `${immediateEmailDelivery} ${noCancellationWindow} An unused product may qualify for a refund under the Refund & Cancellation Policy. A completed download is normally final, subject to statutory rights.`,
      },
      {
        id: 'cancellation-refund',
        title: '2. Help with non-delivery',
        content: `${nonDeliverySupport} See the Refund & Cancellation Policy for the refund request deadline and processing time.`,
      },
    ],
  },
  'content': {
    slug: 'content',
    title: 'Content Policy',
    subtitle: 'Official guidelines regarding digital file hosting, content integrity, and intellectual property on FFDigital.',
    lastUpdated: '[DATE]',
    quickSummary: [
      'I create and sell my own original products through FFSHOP.',
      'Prohibits illegal resale, hotlinking, or redistribution of files.',
      'Allows user customizations for personal and client project implementation.',
      'Active enforcement under copyright laws and intellectual property treaties.',
    ],
    sections: [
      {
        id: 'content-ownership',
        title: "1. Content and intellectual property",
        content: `${originalProductOwnership} Third-party software libraries remain subject to their own licences. Unauthorized copying and standalone redistribution of FFDigital’s original material are prohibited.`
      },
      {
        id: 'license-and-usage',
        title: '2. Permitted Modification & Usage',
        content: 'Buying a digital template or script provides you with a single-user license. You are permitted to customize and edit the content to fit your technical design. However, compiling or redistributing modified codes as competitor store templates is a violation of this Content Policy.'
      },
      {
        id: 'takedown-dmca',
        title: '3. Copyright Grievances and DMCA Takedowns',
        content: 'We respect the intellectual property rights of creators. If you believe any files hosted on our platform infringe upon your copyright, please report it immediately with proper documentation to our Grievance Officer at ffdigital.support@gmail.com. Valid reports will be investigated and addressed within 48 business hours.'
      }
    ]
  },
  'shipping-delivery': {
    slug: 'shipping-delivery',
    title: 'Shipping & Delivery Policy',
    subtitle: 'Our transparent guidelines explaining digital-first electronic delivery schedules and template fulfillment.',
    lastUpdated: 'December 24, 2026',
    quickSummary: [
      'FFDigital sells exclusively digital software templates, scripts, and electronic resources.',
      'Paid orders may also show a download link on the order confirmation page or account dashboard.',
      'We email a secure download link immediately after payment verification.',
      'No physical shipping or shipping fees apply.',
      'Zero shipping fees across all electronic assets.',
    ],
    sections: [
      {
        id: 'digital-shipping',
        title: '1. Digital Goods & Electronic Delivery Model',
        content: 'FFDigital sells exclusively digital products and electronic services (including website templates, React templates, HTML/CSS/JS themes, SaaS starter kits, admin dashboards, scripts, and digital assets). No physical parcels, discs, boxes, or printed paperwork are shipped. There are zero shipping or handling fees.'
      },
      {
        id: 'fulfillment',
        title: "2. Delivery by email",
        content: `${immediateEmailDelivery} Download access may also be available on the order confirmation page or in your account dashboard.`
      },
      {
        id: 'delays-disclaimer',
        title: "3. Missing delivery email",
        content: `Check your spam folder and the email address you entered at checkout. ${nonDeliverySupport}`
      },
      {
        id: 'support-info',
        title: '4. Support Hours & Contact',
        content: 'Our fulfillment and customer support operate Monday to Saturday, 10:00 AM to 6:00 PM IST. We are closed on Sundays and national holidays.'
      }
    ]
  }
};

const replacePlaceholders = (text: string): string => {
  return text
    .replace(/FreeFireShop/g, 'FFDigital')
    .replace(/Free Fire Shop/g, 'FFDigital')
    .replace(/\[OWNER FULL LEGAL NAME\]/g, 'Prankrishna Das')
    .replace(/\[SUPPORT EMAIL\]/g, 'ffdigital.support@gmail.com')
    .replace(/\[GRIEVANCE EMAIL\]/g, 'ffdigital.support@gmail.com')
    .replace(/connectwithvexora@gmail.com/g, 'ffdigital.support@gmail.com')
    .replace(/\[BUSINESS PHONE\]/g, '+91 9793970031')
    .replace(/\[DATE\]/g, 'September 22, 2026')
    .replace(/Monday to Friday, 10:00 AM to 6:00 PM Indian Standard Time \(IST\)/g, 'Monday to Saturday, 10:00 AM to 6:00 PM IST')
    .replace(/Mon-Fri, 10:00 AM - 6:00 PM IST/g, 'Monday to Saturday, 10:00 AM to 6:00 PM IST')
    .replace(/Mon-Fri, 10:00 AM to 6:00 PM IST/g, 'Monday to Saturday, 10:00 AM to 6:00 PM IST')
    .replace(/\[FULL BUSINESS \/ PRINCIPAL ADDRESS\]/g, 'Registered Address: House no 417, Near Santosh Tea stall, Labour Chauraha, Shantipuram, Prayagraj, Uttar Pradesh - 211013, India | Permanent Address: 02 No Takimari, Mantadari, PO: Milanpally, Dist: Jalpaiguri, West Bengal - 735133, India');
};

const processedPolicyData: Record<string, Policy> = {};

Object.entries(rawPolicyData).forEach(([key, policy]) => {
  processedPolicyData[key] = {
    ...policy,
    subtitle: replacePlaceholders(policy.subtitle),
    lastUpdated: replacePlaceholders(policy.lastUpdated),
    quickSummary: policy.quickSummary.map(item => replacePlaceholders(item)),
    sections: policy.sections.map(section => ({
      ...section,
      title: replacePlaceholders(section.title),
      content: typeof section.content === 'string' ? replacePlaceholders(section.content) : section.content,
    })),
  };
});

export const policyData = processedPolicyData;
