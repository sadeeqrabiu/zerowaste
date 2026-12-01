"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import {
  ArrowRight,
  Store,
  BarChart3,
  PackagePlus,
  HeartHandshake,
  QrCode,
  ShieldCheck,
  Clock,
  MapPin,
  Leaf,
  Sparkles,
  Utensils,
} from "lucide-react";
import { useZwe } from "@/context/ZweContext";
import { FoodItem } from "@/types/zwe";
import { FoodCard } from "@/components/FoodCard";
import { ClaimModal } from "@/components/ClaimModal";
import { ImpactStats } from "@/components/ImpactStats";
import { CountUp } from "@/components/CountUp";
import { formatMauritiusTime } from "@/lib/geo";

const DEMO_PASS_CODE = "K7Q2M9XA";

const STEPS = [
  {
    icon: PackagePlus,
    title: "Post surplus",
    body: "Hotels, bakeries and supermarkets list edible surplus in under a minute, free or discounted.",
  },
  {
    icon: HeartHandshake,
    title: "Claim nearby",
    body: "Verified NGOs, shelters and community kitchens see distance-sorted listings and claim what they need.",
  },
  {
    icon: QrCode,
    title: "Scan at pickup",
    body: "Every collection is confirmed by scanning a QR pass or typing its 8-character code.",
  },
  {
    icon: BarChart3,
    title: "Count real impact",
    body: "Only confirmed pickups feed the dashboard: kilograms saved, meals shared and CO₂e avoided.",
  },
];

/** The floating pickup pass in the hero, built from a real listing. */
function HeroPass({ item, providerName }: { item?: FoodItem; providerName?: string }) {
  const [qr, setQr] = useState("");

  useEffect(() => {
    QRCode.toDataURL(DEMO_PASS_CODE, {
      width: 192,
      margin: 0,
      color: { dark: "#232B30", light: "#FFFFFF" },
    })
      .then(setQr)
      .catch(() => setQr(""));
  }, []);

  return (
    <div className="pass-card" aria-hidden="true">
      <div className="pass-card-head">
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <QrCode size={14} /> Pickup pass
        </span>
        <span className="zwe-chip zwe-chip--lime">Reserved</span>
      </div>
      <div className="pass-card-body">
        <p className="pass-card-title">{item?.food_name ?? "Day-end bread and pastries"}</p>
        <div className="pass-card-row">
          <div className="pass-meta">
            <div>
              <MapPin size={13} />
              <strong>{providerName ?? "Demo Bakery"}</strong>
            </div>
            <div>
              <Utensils size={13} />
              <span>
                {item ? `${Math.min(item.qty_left_kg, 8)} ${item.unit === "item" ? "items" : "kg"}` : "8 kg"} reserved
              </span>
            </div>
            <div>
              <Clock size={13} />
              <span suppressHydrationWarning>
                By {item ? formatMauritiusTime(item.pickup_deadline) : "18:30"}
              </span>
            </div>
          </div>
          <div className="pass-qr">{qr && <img src={qr} alt="" />}</div>
        </div>
        <div className="pass-perforation" />
        <div className="pass-code">
          <span>{DEMO_PASS_CODE.slice(0, 4)}</span>
          <span>{DEMO_PASS_CODE.slice(4)}</span>
        </div>
      </div>
    </div>
  );
}

export default function HomePage() {
  const { foodItems, impact, getProviderById } = useZwe();
  const [selectedFood, setSelectedFood] = useState<FoodItem | null>(null);

  const openListings = foodItems.filter((f) => f.status === "AVAILABLE" && f.qty_left_kg > 0);
  const featuredListings = openListings.slice(0, 3);
  const passItem = openListings[0];

  return (
    <>
      {/* ---------- Hero ---------- */}
      <section className="zwe-hero" aria-labelledby="hero-heading">
        <div className="hero-copy">
          <div className="hero-eyebrow rise">
            <span className="live-dot" aria-hidden="true" />
            <span>{openListings.length} live listings across Mauritius</span>
          </div>
          <h1 id="hero-heading" className="rise rise-1">
            Don&apos;t waste food. <em>Redistribute it.</em>
          </h1>
          <p className="rise rise-2">
            Zero Waste Exchange connects hotels, restaurants, bakeries and supermarkets
            with verified NGOs, shelters and community kitchens, with QR-verified
            pickups and impact you can trust.
          </p>
          <div className="hero-actions rise rise-3">
            <Link href="/marketplace" className="btn btn-lime btn-lg">
              <Store size={18} aria-hidden="true" />
              <span>Browse surplus</span>
              <ArrowRight size={17} aria-hidden="true" className="btn-arrow" />
            </Link>
            <Link href="/impact" className="btn btn-ghost-dark btn-lg">
              <BarChart3 size={18} aria-hidden="true" />
              <span>See live impact</span>
            </Link>
          </div>
          <div className="hero-proof rise rise-4">
            <span><ShieldCheck size={16} aria-hidden="true" /> Verified organisations</span>
            <span><QrCode size={16} aria-hidden="true" /> QR-confirmed pickups</span>
            <span><Leaf size={16} aria-hidden="true" /> Free &amp; discounted</span>
          </div>
        </div>

        <div className="hero-visual">
          <HeroPass
            item={passItem}
            providerName={passItem ? getProviderById(passItem.provider_id)?.business_name : undefined}
          />
          <div className="hero-float hero-float--top" aria-hidden="true">
            <span className="hero-float-icon"><Sparkles size={17} /></span>
            <span>
              <strong><CountUp value={impact.kgDiverted} /> kg</strong>
              rescued so far
            </span>
          </div>
          <div className="hero-float hero-float--bottom" aria-hidden="true">
            <span className="hero-float-icon"><Utensils size={17} /></span>
            <span>
              <strong><CountUp value={impact.mealsProvided} /> meals</strong>
              shared on the island
            </span>
          </div>
        </div>
      </section>

      {/* ---------- Live impact ---------- */}
      <section className="section" aria-labelledby="impact-heading">
        <div className="section-header">
          <div>
            <span className="section-eyebrow">Live island impact</span>
            <h2 id="impact-heading" className="section-title">
              Every number here was picked up and scanned
            </h2>
            <p className="section-subtitle">
              Only QR-confirmed collections count, so nothing is double-counted or estimated
              from listings.
            </p>
          </div>
          <Link href="/impact" className="btn btn-secondary">
            Full dashboard
            <ArrowRight size={16} aria-hidden="true" className="btn-arrow" />
          </Link>
        </div>
        <ImpactStats impact={impact} />
      </section>

      {/* ---------- How it works ---------- */}
      <section className="section" aria-labelledby="how-heading">
        <div className="section-header">
          <div>
            <span className="section-eyebrow">How it works</span>
            <h2 id="how-heading" className="section-title">
              From surplus to supper in four steps
            </h2>
          </div>
        </div>
        <ol className="steps-grid" style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {STEPS.map((step, i) => {
            const Icon = step.icon;
            return (
              <li key={step.title} className={`step-card rise rise-${i + 1}`}>
                <div className="step-top">
                  <span className="step-icon" aria-hidden="true">
                    <Icon size={22} strokeWidth={2.1} />
                  </span>
                  <span className="step-num" aria-hidden="true">0{i + 1}</span>
                </div>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </li>
            );
          })}
        </ol>
      </section>

      {/* ---------- Featured listings ---------- */}
      <section className="section" aria-labelledby="featured-heading">
        <div className="section-header">
          <div>
            <span className="section-eyebrow">Available now</span>
            <h2 id="featured-heading" className="section-title">
              Fresh surplus near you
            </h2>
            <p className="section-subtitle">
              Anyone can browse. Verified clients sign in to claim.
            </p>
          </div>
          <Link href="/marketplace" className="btn btn-primary">
            See all listings
            <ArrowRight size={16} aria-hidden="true" className="btn-arrow" />
          </Link>
        </div>

        {featuredListings.length === 0 ? (
          <div className="empty-state">
            <span className="empty-state-icon"><Store size={28} aria-hidden="true" /></span>
            <h3>No open listings right now</h3>
            <p>Sign in as a provider to post tonight&apos;s surplus.</p>
            <Link href="/login" className="btn btn-primary">Sign in</Link>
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

      {/* ---------- CTA ---------- */}
      <section className="section cta-band" aria-labelledby="cta-heading">
        <div>
          <h2 id="cta-heading">Got surplus tonight?</h2>
          <p>
            List it in under a minute and a verified community kitchen nearby can collect it
            before closing time.
          </p>
        </div>
        <div className="cta-band-actions">
          <Link href="/login" className="btn btn-lime btn-lg">
            <PackagePlus size={18} aria-hidden="true" />
            Post surplus
          </Link>
          <Link href="/login" className="btn btn-secondary btn-lg">
            Register organisation
          </Link>
        </div>
      </section>

      <ClaimModal item={selectedFood} onClose={() => setSelectedFood(null)} />
    </>
  );
}
