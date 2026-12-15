import React from "react";
import { ArrowUpRight } from "lucide-react";
import AboutData from "./Data/AboutData.json";
import "./AboutJourney.css";

const categories = [
  { key: "School", label: "学歴" },
  { key: "Internship", label: "実務経験・インターンシップ" },
  { key: "Qualification", label: "資格" },
  { key: "Works", label: "受賞・発表" },
  { key: "Hackathon", label: "ハッカソン" },
];

export default function AboutJourney() {
  return (
    <div className="journey section-wrap" id="background" aria-labelledby="journey-title">
      <div className="journey-heading" data-reveal>
        <h3 id="journey-title">Background</h3>
      </div>

      <nav className="journey-nav" aria-label="経歴のカテゴリー">
        {categories.map(({ key, label }) => (
          <a key={key} href={`#journey-${key.toLowerCase()}`}>
            {label}
            <ArrowUpRight size={14} aria-hidden="true" />
          </a>
        ))}
      </nav>

      <div className="journey-groups">
        {categories.map(({ key, label }) => (
          <section
            className="journey-group"
            data-reveal
            id={`journey-${key.toLowerCase()}`}
            key={key}
            aria-labelledby={`journey-title-${key}`}
          >
            <h4 id={`journey-title-${key}`}>{label}</h4>
            <div className="journey-items">
              {AboutData[key].map((item, index) => (
                <details className="journey-item" key={`${key}-${index}`}>
                  <summary>
                    <time className="journey-year">{item.Year}</time>
                    <span className="journey-item-title">{item.Content}</span>
                    <span className="journey-plus" aria-hidden="true">
                      +
                    </span>
                  </summary>
                  <div className="journey-detail">
                    <p>{item.detail}</p>
                  </div>
                </details>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
