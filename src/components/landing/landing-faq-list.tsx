"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";

type Faq = { question: string; answer: string };

export default function LandingFaqList({ faqs }: { faqs: Faq[] }) {
  const [openIndex, setOpenIndex] = useState(0);

  return <div className="landing-faq-list">
    {faqs.map(({ question, answer }, index) => {
      const isOpen = openIndex === index;
      const panelId = `landing-faq-answer-${index + 1}`;
      return <article className="landing-faq-item" key={question}>
        <h3 className="landing-faq-question">
          <span className="landing-faq-index">0{index + 1}</span>
          <button type="button" aria-expanded={isOpen} aria-controls={panelId} onClick={() => setOpenIndex(isOpen ? -1 : index)}>
            <span>{question}</span>
            <span className="landing-faq-toggle"><ChevronDown size={17} aria-hidden="true" /></span>
          </button>
        </h3>
        <div className={`landing-faq-answer${isOpen ? " is-open" : ""}`} id={panelId} aria-hidden={!isOpen}>
          <div><p>{answer}</p></div>
        </div>
      </article>;
    })}
  </div>;
}
