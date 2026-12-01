"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  UserPlus,
  Building2,
  HeartHandshake,
  ShieldCheck,
  ChevronRight,
  Croissant,
  Home as HomeIcon,
  Mail,
  KeyRound,
} from "lucide-react";
import { useZwe } from "@/context/ZweContext";

export default function LoginPage() {
  const router = useRouter();
  const { loginAsDemo, registerAccount } = useZwe();

  const [email, setEmail] = useState("");
  const [loginError, setLoginError] = useState("");

  // Sign-up state
  const [accountType, setAccountType] = useState<"PROVIDER" | "CLIENT">("CLIENT");
  const [orgName, setOrgName] = useState("");
  const [subType, setSubType] = useState("NGO");
  const [regEmail, setRegEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [regResult, setRegResult] = useState<{ ok: boolean; message: string } | null>(null);

  const handleLogin = (targetEmail: string, redirect?: string) => {
    setLoginError("");
    const res = loginAsDemo(targetEmail);
    if (!res.ok) {
      setLoginError(res.error || "Login failed.");
      return;
    }
    if (redirect) {
      router.push(redirect);
    } else if (targetEmail.includes("admin")) {
      router.push("/admin");
    } else if (targetEmail.includes("hotel") || targetEmail.includes("bakery") || targetEmail.includes("market")) {
      router.push("/provider");
    } else {
      router.push("/client");
    }
  };

  const isIndividual = accountType === "CLIENT" && subType === "INDIVIDUAL";

  const handleRegister = (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedName = isIndividual
      ? regEmail.split("@")[0] || "Individual"
      : orgName;
    const res = registerAccount({
      accountType,
      name: resolvedName,
      subType,
      email: regEmail,
      phone,
      address,
    });
    setRegResult(res);
    if (res.ok) {
      setOrgName("");
      setRegEmail("");
      setPhone("");
      setAddress("");
    }
  };

  const demoGroups = [
    {
      label: "Providers · post surplus & confirm QR",
      accounts: [
        { email: "hotel@demo.example", to: "/provider", name: "Demo Beach Hotel", where: "Grand Baie", icon: Building2, tone: "" },
        { email: "bakery@demo.example", to: "/provider", name: "Demo Bakery", where: "Curepipe", icon: Croissant, tone: "" },
      ],
    },
    {
      label: "Clients · claim food & get a QR pass",
      accounts: [
        { email: "kitchen@demo.example", to: "/client", name: "Demo Community Kitchen", where: "Pamplemousses", icon: HeartHandshake, tone: "role-card-icon--client" },
        { email: "shelter@demo.example", to: "/client", name: "Demo Shelter", where: "Port Louis", icon: HomeIcon, tone: "role-card-icon--client" },
      ],
    },
    {
      label: "Administrator · verify accounts",
      accounts: [
        { email: "admin@zerowaste.mu", to: "/admin", name: "Platform Admin", where: "admin@zerowaste.mu", icon: ShieldCheck, tone: "role-card-icon--admin" },
      ],
    },
  ];

  return (
    <div className="auth-grid">
      {/* Left: demo accounts & email sign-in */}
      <section className="panel rise" aria-labelledby="login-heading">
        <span className="section-eyebrow">Welcome back</span>
        <h1 id="login-heading" className="section-title" style={{ marginBottom: 6 }}>
          Sign in to Zero Waste Exchange
        </h1>
        <p className="section-subtitle" style={{ marginBottom: 22 }}>
          Pick a verified demo account for a one-tap tour, or use an approved email.
        </p>

        {loginError && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: 14 }}>
            {loginError}
          </div>
        )}

        {demoGroups.map((group) => (
          <div key={group.label} className="role-group">
            <div className="role-group-label">{group.label}</div>
            {group.accounts.map((acc) => {
              const Icon = acc.icon;
              return (
                <button
                  key={acc.email}
                  type="button"
                  className="role-card"
                  onClick={() => handleLogin(acc.email, acc.to)}
                >
                  <span className={`role-card-icon ${acc.tone}`} aria-hidden="true">
                    <Icon size={20} />
                  </span>
                  <span className="role-card-text">
                    <strong>{acc.name}</strong>
                    <span>{acc.where}</span>
                  </span>
                  <ChevronRight size={18} className="role-card-go" aria-hidden="true" />
                </button>
              );
            })}
          </div>
        ))}

        <div className="divider-text">or sign in with email</div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleLogin(email);
          }}
          style={{ display: "flex", flexWrap: "wrap", gap: 8 }}
        >
          <label htmlFor="email-login" className="sr-only">
            Account email
          </label>
          <div className="input-with-icon" style={{ flex: "1 1 220px" }}>
            <Mail size={18} aria-hidden="true" />
            <input
              id="email-login"
              type="email"
              className="form-control"
              placeholder="name@organisation.mu"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          <button type="submit" className="btn btn-primary" style={{ minHeight: 46 }}>
            <KeyRound size={17} aria-hidden="true" />
            Sign in
          </button>
        </form>
      </section>

      {/* Right: registration (saved as PENDING for admin verification) */}
      <section className="panel rise rise-2" aria-labelledby="register-heading">
        <span className="section-eyebrow">New here?</span>
        <h2 id="register-heading" className="section-title" style={{ marginBottom: 6 }}>
          <UserPlus size={22} style={{ verticalAlign: "-3px", marginRight: 8 }} aria-hidden="true" />
          Register your organisation
        </h2>
        <p className="section-subtitle" style={{ marginBottom: 18 }}>
          New accounts start as <span className="zwe-chip zwe-chip--pending">Pending</span> and go
          live once an admin verifies them.
        </p>

        {regResult && (
          <div
            className={`alert ${regResult.ok ? "alert-success" : "alert-error"}`}
            role="status"
            style={{ marginBottom: 14 }}
          >
            {regResult.message}
          </div>
        )}

        <form onSubmit={handleRegister} className="form-grid">
          <div className="form-group">
            <span className="form-label" id="reg-role-label">
              I am registering as
            </span>
            <div className="segmented" role="group" aria-labelledby="reg-role-label">
              {([
                { v: "CLIENT", label: "Client", hint: "NGO, shelter, kitchen", icon: HeartHandshake },
                { v: "PROVIDER", label: "Provider", hint: "Hotel, bakery, shop", icon: Building2 },
              ] as const).map((opt) => {
                const Icon = opt.icon;
                return (
                  <button
                    key={opt.v}
                    type="button"
                    aria-pressed={accountType === opt.v}
                    title={opt.hint}
                    onClick={() => {
                      setAccountType(opt.v);
                      setSubType(opt.v === "PROVIDER" ? "HOTEL" : "NGO");
                    }}
                  >
                    <Icon size={17} aria-hidden="true" />
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="form-group">
            <label htmlFor="reg-subtype" className="form-label">
              Organisation Type
            </label>
            <select
              id="reg-subtype"
              className="form-control"
              value={subType}
              onChange={(e) => setSubType(e.target.value)}
            >
              {accountType === "PROVIDER" ? (
                <>
                  <option value="HOTEL">Hotel</option>
                  <option value="RESTAURANT">Restaurant</option>
                  <option value="BAKERY">Bakery</option>
                  <option value="SUPERMARKET">Supermarket</option>
                  <option value="CAFE">Cafe</option>
                  <option value="OTHER">Other</option>
                </>
              ) : (
                <>
                  <option value="NGO">NGO</option>
                  <option value="CHARITY">Charity</option>
                  <option value="SHELTER">Shelter</option>
                  <option value="COMMUNITY_KITCHEN">Community Kitchen</option>
                  <option value="INDIVIDUAL">Individual</option>
                </>
              )}
            </select>
          </div>

          {!isIndividual && (
            <div className="form-group">
              <label htmlFor="reg-name" className="form-label">
                Organisation / Business Name *
              </label>
              <input
                id="reg-name"
                type="text"
                className="form-control"
                placeholder="e.g. Quatre Bornes Food Bank"
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                required
              />
            </div>
          )}

          <div className="form-group">
            <label htmlFor="reg-email" className="form-label">
              Email Address *
            </label>
            <input
              id="reg-email"
              type="email"
              className="form-control"
              placeholder="contact@organisation.mu"
              value={regEmail}
              onChange={(e) => setRegEmail(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="reg-phone" className="form-label">
              Phone Number
            </label>
            <input
              id="reg-phone"
              type="tel"
              className="form-control"
              placeholder="+230 5xxx xxxx"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label htmlFor="reg-address" className="form-label">
              Address / Area in Mauritius
            </label>
            <input
              id="reg-address"
              type="text"
              className="form-control"
              placeholder="e.g. Rose Hill, Mauritius"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
          </div>

          <button type="submit" className="btn btn-primary btn-block">
            Submit for verification
          </button>
        </form>
      </section>
    </div>
  );
}
