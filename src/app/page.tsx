import type { Metadata } from "next";
import type { CSSProperties } from "react";
import Link from "next/link";
import {
  ArrowDown, ArrowRight, ArrowUpRight, BadgeIndianRupee, Boxes, Check,
  ChevronDown, CircleHelp, ClipboardList, FileCheck2, FileSpreadsheet,
  Package, ReceiptText, RotateCcw, ShieldCheck, ShoppingBag, Store,
  Truck, Wallet,
} from "lucide-react";
import LandingNav, { LandingPrimaryAction, LandingSessionProvider } from "@/components/landing/landing-nav";
import LandingEffects from "@/components/landing/landing-effects";
import LandingIntro from "@/components/landing/landing-intro";
import BrandLogo from "@/components/brand-logo";

export const metadata: Metadata = {
  title: "Cresco Brain — Keep your business in view",
  description:
    "A practical workspace for Indian sellers to keep sales, purchases, stock, expenses and CA records together.",
  openGraph: {
    title: "Cresco Brain — Keep your business in view",
    description:
      "Bring everyday seller records into one practical workspace, built for clearer decisions.",
    type: "website",
  },
};

const paths = [
  {
    id: "seller",
    icon: Store,
    eyebrow: "For sellers",
    title: "The day, in order.",
    body: "Record a sale, track a purchase, and keep an eye on stock from the same workspace.",
    link: "Explore the seller workflow",
    href: "#how-it-works",
    ui: "seller",
  },
  {
    id: "ca",
    icon: FileCheck2,
    eyebrow: "For CA collaboration",
    title: "A clearer handoff.",
    body: "Keep source records organised and prepare a CA Pack to review and export when the period is ready.",
    link: "See the CA workflow",
    href: "#for-your-ca",
    ui: "ca",
  },
];

const stories = [
  {
    label: "Sales",
    title: "A sale has a full story.",
    body: "Follow an order through delivery, returns and payout review. Keep each step connected to the records around it.",
    icon: ShoppingBag,
    className: "sale",
  },
  {
    label: "Purchases",
    title: "Know what came in.",
    body: "Record suppliers, purchase bills and payments alongside the products they replenish.",
    icon: Truck,
    className: "purchase",
  },
  {
    label: "Stock",
    title: "See what needs attention.",
    body: "Keep quantities and product details close to buying and selling activity, so the next action is easier to spot.",
    icon: Boxes,
    className: "stock",
  },
  {
    label: "Expenses",
    title: "Make costs part of the picture.",
    body: "Log day-to-day expenses and review them beside the work that keeps your business moving.",
    icon: Wallet,
    className: "expense",
  },
];

const faqs = [
  {
    question: "What can I manage in Cresco Brain?",
    answer:
      "You can keep sales, purchases, products and stock, expenses, marketplace imports, pricing calculations and CA Pack records in one workspace. What you can access depends on your role and workspace setup.",
  },
  {
    question: "Does Cresco automatically reconcile marketplace payouts?",
    answer:
      "No. Cresco helps you review order and payout information, including weekly Meesho payout checks. It does not claim automatic reconciliation; you remain responsible for checking the source details.",
  },
  {
    question: "Can my CA review records without full business access?",
    answer:
      "Yes. A workspace owner can invite a CA Reviewer role with access intended for accounting information and CA Pack review. The owner manages team invitations and access.",
  },
  {
    question: "Does a CA Pack file or submit my GST return?",
    answer:
      "No. CA Pack helps organise and export records for review. Your CA should verify the source documents and make any filing decisions; Cresco does not submit a return for you.",
  },
];

function Brand({ light = false }: { light?: boolean }) {
  return (
    <Link className={`landing-brand${light ? " is-light" : ""}`} href="/" aria-label="Cresco Brain home">
      <span className="landing-brand-mark" aria-hidden="true"><BrandLogo variant={light ? "light" : "dark"} height={32} /></span>
      <span>Cresco<span className="landing-brand-brain"> Brain</span></span>
    </Link>
  );
}

function RecordsMockup() {
  return (
    <div className="landing-records" aria-label="Illustration of connected seller records">
      <div className="landing-records-top"><span className="landing-window-dots"><i /><i /><i /></span><span>BUSINESS / OVERVIEW</span><span className="landing-records-date">This month <ChevronDown size={13} /></span></div>
      <div className="landing-records-head"><div><span className="landing-mini-label">WORKSPACE PULSE</span><h2>Today, at a glance</h2></div><span className="landing-records-check"><Check size={14} /> Records updated</span></div>
      <div className="landing-stat-row">
        <div className="landing-stat"><span>Sales recorded</span><strong>Orders <b>08</b></strong><small><span className="landing-dot green" /> Updated today</small></div>
        <div className="landing-stat"><span>Products</span><strong>Stock <b>24</b></strong><small><span className="landing-dot amber" /> 3 to review</small></div>
        <div className="landing-stat"><span>Purchases</span><strong>Bills <b>04</b></strong><small><span className="landing-dot blue" /> 1 payment due</small></div>
      </div>
      <div className="landing-records-bottom">
        <div className="landing-mock-table"><div className="landing-mock-table-title"><span>RECENT ACTIVITY</span><span>View records <ArrowUpRight size={12} /></span></div><div className="landing-mock-row"><span className="landing-mock-icon teal"><ReceiptText size={14} /></span><span><b>Order recorded</b><small>Marketplace · Today</small></span><em>Sales</em></div><div className="landing-mock-row"><span className="landing-mock-icon violet"><Truck size={14} /></span><span><b>Purchase added</b><small>Supplier bill · Yesterday</small></span><em>Stock</em></div></div>
        <div className="landing-side-note"><span className="landing-note-icon"><FileSpreadsheet size={18} /></span><small>CA PACK</small><b>Records ready to review</b><span>Export a period when your records are ready.</span><span className="landing-note-link">Open CA Pack <ArrowRight size={12} /></span></div>
      </div>
      <div className="landing-float-card"><span className="landing-float-icon"><BadgeIndianRupee size={17} /></span><span><small>PAYOUT CHECK</small><b>Review the week</b></span><ArrowRight size={15} /></div>
    </div>
  );
}

export default function HomePage() {
  return (
    <LandingIntro>
    <LandingSessionProvider>
    <main className="landing">
      <LandingEffects />
      <LandingNav />

      <div className="landing-hero-rail" data-hero-rail>
        <section className="landing-hero-frame" data-hero-frame aria-labelledby="hero-title">
          <div className="landing-hero-noise" aria-hidden="true" />
          <div className="landing-hero-grid" aria-hidden="true" />
          <div className="landing-hero-copy">
            <p className="landing-kicker"><span className="landing-kicker-pip" /> BUILT FOR THE WORK THAT ADDS UP</p>
            <h1 id="hero-title">Keep your<br />business <span>in <Package className="landing-title-icon" aria-label="motion" /> motion.</span></h1>
            <p className="landing-hero-description">Sales, stock, purchases and expenses — connected in a practical workspace for the decisions you make every day.</p>
            <div className="landing-hero-actions"><LandingPrimaryAction /><a className="landing-text-link light" href="#how-it-works">See how it works <ArrowDown size={16} /></a></div>
            <div className="landing-hero-footnote"><span><ShieldCheck size={15} /> Your workspace, your records</span><span className="landing-footnote-divider" /><span>For Indian sellers and small businesses</span></div>
          </div>
          <div className="landing-hero-visual"><RecordsMockup /></div>
          <a className="landing-scroll-cue" href="#choose-path"><span>SCROLL TO EXPLORE</span><span className="landing-scroll-line" /></a>
        </section>
      </div>

      <section className="landing-paths landing-section" id="choose-path" aria-labelledby="paths-heading">
        <div className="landing-section-inner">
          <div className="landing-section-heading dark-heading"><p className="landing-eyebrow">ONE WORKSPACE. DIFFERENT POINTS OF VIEW.</p><h2 id="paths-heading">Wherever you are in the work,<br /><span>start from what matters.</span></h2><p>Keep the everyday records close, whether you’re running the business or helping review it.</p></div>
          <div className="landing-path-grid">{paths.map(({ id, icon: Icon, eyebrow, title, body, link, href, ui }) => <article className="landing-path-card" key={id}><div className="landing-path-card-copy"><span className="landing-path-eyebrow"><Icon size={15} /> {eyebrow}</span><h3>{title}</h3><p>{body}</p><a href={href}>{link} <ArrowRight size={15} /></a></div>{ui === "seller" ? <div className="landing-path-ui seller-ui"><div className="landing-ui-heading"><span><b>DAILY REGISTER</b><small>Sales &amp; expenses</small></span><span className="landing-ui-pill">TODAY</span></div><div className="landing-ui-amount"><small>ORDERS RECORDED</small><strong>08 <span>orders</span></strong></div><div className="landing-ui-bars" aria-label="Illustrative activity chart">{[38, 54, 42, 69, 58, 82, 62, 91, 73, 100, 68, 84].map((height, index) => <span key={index} style={{ "--bar-height": `${height}%`, "--bar-index": index } as CSSProperties} />)}</div><div className="landing-ui-legend"><span><i /> Sales activity</span><span>Recent activity <ArrowUpRight size={12} /></span></div></div> : <div className="landing-path-ui ca-ui"><div className="landing-ui-heading"><span><b>CA PACK</b><small>Period review</small></span><span className="landing-ui-pill">DRAFT</span></div><div className="landing-ca-file"><span className="landing-ca-file-icon"><FileSpreadsheet size={19} /></span><span><b>Period records</b><small>Review source details before export</small></span><ChevronDown size={15} /></div><div className="landing-ca-check"><span><Check size={13} /></span><b>Sales register</b><small>Included</small></div><div className="landing-ca-check"><span><Check size={13} /></span><b>Purchase records</b><small>Included</small></div><div className="landing-ca-export"><FileCheck2 size={15} /> Prepare export <ArrowRight size={13} /></div></div>}</article>)}</div>
        </div>
      </section>

      <section className="landing-stories landing-section" id="features" aria-labelledby="stories-heading">
        <div className="landing-stories-layout"><div className="landing-stories-intro"><p className="landing-eyebrow">THE DETAILS THAT MAKE A DAY</p><h2 id="stories-heading">Records that<br />stay <span>in order.</span></h2><p>Business activity is connected. Each record helps explain what happened before and what might need your attention next.</p><div className="landing-story-selector" role="tablist" aria-label="Business records"><button type="button" role="tab" aria-selected="true" data-story-tab="0">01 <span>Sales</span></button><button type="button" role="tab" aria-selected="false" data-story-tab="1">02 <span>Purchases</span></button><button type="button" role="tab" aria-selected="false" data-story-tab="2">03 <span>Stock</span></button><button type="button" role="tab" aria-selected="false" data-story-tab="3">04 <span>Expenses</span></button></div></div>
          <div className="landing-story-stage"><div className="landing-story-record"><div className="landing-story-toolbar"><span><i /> CRESCO / BUSINESS RECORDS</span><span>PERIOD VIEW · <b>DEC 2026</b></span></div>{stories.map(({ label, title, body, icon: Icon, className }, index) => <article className={`landing-story-panel ${className}${index === 0 ? " is-active" : ""}`} key={label} data-story-panel={index} aria-hidden={index !== 0}><div className="landing-story-panel-header"><span className="landing-story-icon"><Icon size={20} /></span><span className="landing-story-label">{label.toUpperCase()} / REGISTER</span><span className="landing-story-number">0{index + 1}</span></div><div className="landing-story-panel-copy"><h3>{title}</h3><p>{body}</p></div><div className="landing-story-lines"><div className="landing-story-line-head"><span>RECORD</span><span>STATUS</span><span>UPDATED</span></div><div><span>{index === 0 ? "Order activity" : index === 1 ? "Supplier bill" : index === 2 ? "Product movement" : "Operating cost"}</span><span className="landing-status">Recorded</span><span>Today</span></div><div><span>{index === 0 ? "Return details" : index === 1 ? "Payment entry" : index === 2 ? "Stock balance" : "Expense entry"}</span><span className="landing-status muted">In review</span><span>This week</span></div></div><div className="landing-story-record-foot"><span><span className="landing-dot green" /> Details kept with the record</span><span>Open register <ArrowUpRight size={13} /></span></div></article>)}</div><div className="landing-payout-card"><span className="landing-payout-orbit" /><span className="landing-payout-icon"><BadgeIndianRupee size={19} /></span><small>WEEKLY PAYOUT CHECK</small><b>Review what’s due.</b><p>Compare the payout details you have with your order records and mark what needs follow-up.</p><div className="landing-payout-progress"><span /><span /><span /></div><div className="landing-payout-foot"><span><i /> Meesho weekly review</span><ArrowRight size={15} /></div></div></div>
        </div>
      </section>

      <section className="landing-process landing-section" aria-labelledby="process-heading"><div className="landing-process-orbit" aria-hidden="true"><svg viewBox="0 0 520 520"><defs><path id="orbit-path" d="M260,260 m-206,0 a206,206 0 1,1 412,0 a206,206 0 1,1 -412,0" /></defs><circle cx="260" cy="260" r="205" /><text><textPath href="#orbit-path">SALES · STOCK · PURCHASES · EXPENSES · SALES · STOCK · PURCHASES · EXPENSES · </textPath></text></svg><span className="landing-orbit-center"><BrandLogo variant="dark" height={46} /></span></div><div className="landing-process-inner"><div className="landing-process-heading"><p className="landing-eyebrow">ONE DAY, FOUR CONNECTED RECORDS</p><h2 id="process-heading">From order<br />to <span>paid.</span></h2><p>A useful record has context. Keep the pieces of an everyday transaction close enough to follow.</p><a className="landing-text-link light" href="#how-it-works">Follow the workflow <ArrowRight size={15} /></a></div><div className="landing-process-grid"><article><span className="landing-process-num">01</span><span className="landing-process-icon"><ShoppingBag size={19} /></span><h3>Order placed</h3><p>Record the sale and keep the order details together.</p><span className="landing-process-connector">→</span></article><article><span className="landing-process-num">02</span><span className="landing-process-icon"><Package size={19} /></span><h3>Stock moves</h3><p>See the product and quantity linked to the activity.</p><span className="landing-process-connector">→</span></article><article><span className="landing-process-num">03</span><span className="landing-process-icon"><RotateCcw size={19} /></span><h3>Return recorded</h3><p>Keep a return or credit note with its related sale.</p><span className="landing-process-connector">→</span></article><article><span className="landing-process-num">04</span><span className="landing-process-icon"><BadgeIndianRupee size={19} /></span><h3>Payout reviewed</h3><p>Check payout details and note what needs follow-up.</p></article></div></div></section>

      <section className="landing-how landing-section" id="how-it-works" aria-labelledby="how-heading"><div className="landing-section-inner"><div className="landing-how-top"><div><p className="landing-eyebrow">A STEADY START</p><h2 id="how-heading">Make space for<br /><span>the work ahead.</span></h2></div><p>Start with the basics. Add more detail as your records and routines take shape.</p></div><div className="landing-how-steps"><article className="landing-how-step" data-reveal><span className="landing-how-num">01</span><span className="landing-how-icon"><ClipboardList size={21} /></span><div><h3>Set up your workspace</h3><p>Add your business profile, location and the selling details that help shape your setup.</p></div><span className="landing-step-arrow"><ArrowRight size={18} /></span></article><article className="landing-how-step" data-reveal><span className="landing-how-num">02</span><span className="landing-how-icon"><ReceiptText size={21} /></span><div><h3>Record the day as it happens</h3><p>Keep sales, purchases, stock and expenses current in the places you work with them.</p></div><span className="landing-step-arrow"><ArrowRight size={18} /></span></article><article className="landing-how-step" data-reveal><span className="landing-how-num">03</span><span className="landing-how-icon"><FileCheck2 size={21} /></span><div><h3>Review and share records</h3><p>Use your workspace views and prepare a CA Pack export for your CA to review.</p></div><span className="landing-step-arrow"><Check size={18} /></span></article></div></div></section>

      <section className="landing-ca landing-section" id="for-your-ca" aria-labelledby="ca-heading"><div className="landing-ca-inner"><div className="landing-ca-copy"><p className="landing-eyebrow">BUILT FOR COLLABORATION</p><h2 id="ca-heading">Keep your CA<br />in the <span>picture.</span></h2><p>Invite a CA Reviewer to your workspace with role-based access. When it’s time to review, gather period records in CA Pack and export them for a conversation.</p><ul><li><Check size={15} /> Invite a CA Reviewer from Team Access</li><li><Check size={15} /> Review source records for a period</li><li><Check size={15} /> Export a CA Pack for your own handoff</li></ul><Link className="landing-outline-link" href="/auth/signup">Set up your workspace <ArrowRight size={15} /></Link></div><div className="landing-ca-visual"><div className="landing-ca-back-card"><span>TEAM ACCESS</span><div className="landing-ca-avatar">CA</div><b>CA Reviewer</b><small>Accounting &amp; CA Pack access</small><span className="landing-ca-role-pill"><i /> Active role</span></div><div className="landing-ca-front-card"><div className="landing-ca-front-head"><span className="landing-ca-file-icon"><FileSpreadsheet size={18} /></span><span><small>CA PACK / PERIOD</small><b>Review before export</b></span><ArrowUpRight size={16} /></div><div className="landing-ca-doc-row"><FileCheck2 size={15} /><span>Sales register<small>Source records</small></span><span className="landing-ca-doc-state">Included</span></div><div className="landing-ca-doc-row"><ReceiptText size={15} /><span>Purchase records<small>Source records</small></span><span className="landing-ca-doc-state">Included</span></div><div className="landing-ca-doc-row"><Wallet size={15} /><span>Expenses<small>Source records</small></span><span className="landing-ca-doc-state">Included</span></div><div className="landing-ca-front-bottom"><span>Owner prepares and reviews</span><span>CSV export <ArrowRight size={13} /></span></div></div><div className="landing-ca-stamp"><ShieldCheck size={16} /><span>OWNER<br />CONTROLLED</span></div></div></div></section>

      <section className="landing-faq landing-section" id="faq" aria-labelledby="faq-heading"><div className="landing-faq-inner"><div className="landing-faq-intro"><p className="landing-eyebrow">GOOD TO KNOW</p><h2 id="faq-heading">Clear answers<br />for the <span>next step.</span></h2><p>See how Cresco fits into your day-to-day records and your CA conversations.</p><div className="landing-faq-aside"><CircleHelp size={18} /><span>Have a question about the product?<br /><a href="mailto:support@crescobrain.com">Talk with our team <ArrowUpRight size={13} /></a></span></div></div><div className="landing-faq-list">{faqs.map(({ question, answer }, index) => <details className="landing-faq-item" key={question} open={index === 0}><summary><span className="landing-faq-index">0{index + 1}</span><span>{question}</span><span className="landing-faq-toggle"><ChevronDown size={17} /></span></summary><p>{answer}</p></details>)}</div></div></section>

        <section className="landing-final" aria-labelledby="final-heading"><div className="landing-final-grid" aria-hidden="true" /><div className="landing-final-content"><span className="landing-final-mark"><BrandLogo variant="dark" compact height={42} /></span><p className="landing-eyebrow">START WITH THE NEXT RECORD</p><h2 id="final-heading">Your business has a lot going on.<br /><span>Keep it in view.</span></h2><p>Set up a workspace around the work you already do, and bring the important records together as you go.</p><div className="landing-final-actions"><LandingPrimaryAction /><a href="#features" className="landing-text-link light">Explore features <ArrowRight size={15} /></a></div></div><span className="landing-final-side-note">CRESCO BRAIN / BUSINESS WORKSPACE</span></section>

      <footer className="landing-footer"><div className="landing-footer-inner"><div><Brand /><p>Everyday business records, in one useful view.</p></div><div className="landing-footer-links"><a href="#features">Features</a><a href="#how-it-works">How it works</a><a href="#for-your-ca">For your CA</a><a href="#faq">FAQs</a><Link href="/auth/login">Sign in</Link></div><span className="landing-copyright">© 2026 Cresco Brain</span></div><div className="landing-footer-bottom"><span>Made for the work that adds up.</span><span>Sales · Stock · Purchases · Expenses</span></div></footer>
    </main>
    </LandingSessionProvider>
    </LandingIntro>
  );
}
