"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowRight, Store, BarChart3, Leaf } from "lucide-react";
import { useZwe } from "@/context/ZweContext";
import { FoodItem } from "@/types/zwe";
import { FoodCard } from "@/components/FoodCard";
import { ClaimModal } from "@/components/ClaimModal";

export default function HomePage() {
  const { foodItems, impact, getProviderById } = useZwe();
  const [selectedFood, setSelectedFood] = useState<FoodItem | null>(null);

  const featuredListings = foodItems
    .filter((f) => f.status === "AVAILABLE" && f.qty_left_kg > 0)
    .slice(0, 3);

  return (
    <>
      {/* Hero Banner */}
      <section className="zwe-hero" aria-label="Introduction">
        <div className="hero-eyebrow">
          <Leaf size={16} aria-hidden="true" />
          <span>Island Innovation Challenge · Mauritius</span>
        </div>
        <h1>
          Don&apos;t Waste Food. <em>Redistribute It.</em> Make Every Meal Count.
        </h1>
        <p>
          Zero Waste Exchange connects hotels, restaurants, bakeries, and supermarkets
          with verified NGOs, shelters, and community kitchens using QR-verified pickups
          and transparent impact tracking.
        </p>
        <div className="hero-actions">
          <Link href="/marketplace" className="btn btn-lime">
            <Store size={18} aria-hidden="true" />
            <span>Browse Marketplace</span>
          </Link>
          <Link href="/impact" className="btn btn-ghost-dark">
            <BarChart3 size={18} aria-hidden="true" />
            <span>View Live Impact</span>
          </Link>
        </div>
      </section>

      {/* Live Impact Counters */}
      <section className="section" aria-labelledby="impact-heading">
        <div className="section-header">
          <div>
            <h2 id="impact-heading" className="section-title">
              Live Confirmed Island Impact
            </h2>
            <p className="section-subtitle">
              Only QR-confirmed COLLECTED pickups are counted.
            </p>
          </div>
          <Link href="/impact" className="btn btn-secondary btn-sm">
            Full Impact Dashboard
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>

        <div className="stats-grid">
          <div className="zwe-stat">
            <span className="zwe-stat-value">{impact.kgDiverted} kg</span>
            <span className="zwe-stat-label">Diverted from landfill</span>
          </div>
          <div className="zwe-stat">
            <span className="zwe-stat-value">{impact.mealsProvided}</span>
            <span className="zwe-stat-label">Meals provided*</span>
          </div>
          <div className="zwe-stat">
            <span className="zwe-stat-value">{impact.co2eAvoided} kg</span>
            <span className="zwe-stat-label">CO2e avoided*</span>
          </div>
          <div className="zwe-stat">
            <span className="zwe-stat-value">{impact.collections}</span>
            <span className="zwe-stat-label">Confirmed pickups</span>
          </div>
        </div>
      </section>

      {/* Featured Open Listings */}
      <section className="section" aria-labelledby="featured-heading">
        <div className="section-header">
          <div>
            <h2 id="featured-heading" className="section-title">
              Featured Open Surplus Listings
            </h2>
            <p className="section-subtitle">
              Browse freely as a visitor. Log in as a verified client to claim.
            </p>
          </div>
          <Link href="/marketplace" className="btn btn-primary btn-sm">
            See All Listings
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>

        {featuredListings.length === 0 ? (
          <div className="panel">
            No open listings at the moment. Log in as a Provider to post surplus food.
          </div>
        ) : (
          <div className="card-grid">
            {featuredListings.map((item) => (
              <FoodCard
                key={item.food_id}
                item={item}
                provider={getProviderById(item.provider_id)}
                onClaim={setSelectedFood}
              />
            ))}
          </div>
        )}
      </section>

      <ClaimModal item={selectedFood} onClose={() => setSelectedFood(null)} />
    </>
  );
}
