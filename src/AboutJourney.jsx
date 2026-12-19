import React from "react";
import { ArrowUpRight, ChevronDown } from "lucide-react";
import AboutData from "./Data/AboutData.json";
import "./AboutJourney.css";

const categories = [
  { key: "School", label: "学歴" },
  { key: "Internship", label: "実務経験・インターンシップ" },
  { key: "Kaggle", label: "Kaggle" },
  { key: "Qualification", label: "資格" },
  { key: "Works", label: "受賞・発表" },
  { key: "Hackathon", label: "ハッカソン" },
];
const medals = { gold: "金メダル", silver: "銀メダル", bronze: "銅メダル" };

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
                <details className={`journey-item${key === "Kaggle" ? " journey-kaggle" : ""}`} key={`${key}-${index}`}>
                  <summary>
                    <time className="journey-year">{item.Year}</time>
                    <span className="journey-item-title">{item.Content}</span>
                    {key === "Kaggle" && (
                      <span className="journey-result">
                        <span>{item.Rank}</span>
                        {item.Award && <span className="journey-award">
                          {medals[item.Award.toLowerCase()] && <span className={`medal medal-${item.Award.toLowerCase()}`} aria-hidden="true" />}
                          {medals[item.Award.toLowerCase()] || item.Award}{item.Award.toLowerCase() === "gold" && item.Solo === true ? "（ソロ）" : ""}
                        </span>}
                      </span>
                    )}
                    <span className="journey-arrow" aria-hidden="true">
                      <ChevronDown size={22} strokeWidth={1.5} />
                    </span>
                  </summary>
                  <div className="journey-detail">
                    {key === "Kaggle" ? (
                      <p>解法：<a href={item.Solution} target="_blank" rel="noopener noreferrer">GitHub <ArrowUpRight size={13} aria-hidden="true" /></a></p>
                    ) : <p>{item.detail}</p>}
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
