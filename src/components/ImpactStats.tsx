"use client";

import React from "react";
import { Scale, Utensils, Leaf, BadgeCheck } from "lucide-react";
import { CountUp } from "@/components/CountUp";

interface ImpactStatsProps {
  impact: {
    kgDiverted: number;
    mealsProvided: number | null;
    co2eAvoided: number | null;
    collections: number;
  };
  labels?: Partial<Record<"kg" | "meals" | "co2" | "collections", string>>;
}

/** The four live KPI tiles shared by the home page and the impact dashboard. */
export function ImpactStats({ impact, labels = {} }: ImpactStatsProps) {
  const tiles = [
    {
      key: "kg",
      icon: Scale,
      tone: "",
      value: impact.kgDiverted,
      unit: "kg",
      label: labels.kg ?? "Diverted from landfill",
    },
    {
      key: "meals",
      icon: Utensils,
      tone: "zwe-stat-icon--lime",
      value: impact.mealsProvided,
      unit: "",
      label: labels.meals ?? "Meals provided*",
    },
    {
      key: "co2",
      icon: Leaf,
      tone: "zwe-stat-icon--dark",
      value: impact.co2eAvoided,
      unit: "kg",
      label: labels.co2 ?? "CO₂e avoided*",
    },
    {
      key: "collections",
      icon: BadgeCheck,
      tone: "zwe-stat-icon--amber",
      value: impact.collections,
      unit: "",
      label: labels.collections ?? "Confirmed pickups",
    },
  ];

  return (
    <div className="stats-grid">
      {tiles.map((t, i) => {
        const Icon = t.icon;
        return (
          <div key={t.key} className={`zwe-stat rise rise-${i + 1}`}>
            <span className={`zwe-stat-icon ${t.tone}`} aria-hidden="true">
              <Icon size={20} strokeWidth={2.2} />
            </span>
            <span className="zwe-stat-value">
              {t.value === null ? "—" : <CountUp value={t.value} />}
              {t.unit && <small>{t.unit}</small>}
            </span>
            <span className="zwe-stat-label">{t.label}</span>
          </div>
        );
      })}
    </div>
  );
}
