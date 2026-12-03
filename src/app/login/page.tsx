"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, HeartHandshake, KeyRound, Lock, Mail, UserPlus } from "lucide-react";
import { useZwe } from "@/context/ZweContext";
import { LocationPicker } from "@/components/LocationPicker";

type AccountType = "CLIENT" | "PROVIDER";

export default function LoginPage() {
  const router = useRouter();
  const {
    loginAsDemo,
    loginWithPassword,
    registerAccount,
    apiStatus,
    demoMode,
  } = useZwe();

  const [showRegistration, setShowRegistration] = useState(false);
  const [accountType, setAccountType] = useState<AccountType>("CLIENT");
  const [signInEmail, setSignInEmail] = useState("");
  const [signInPassword, setSignInPassword] = useState("");
  const [signingIn, setSigningIn] = useState(false);
  const [signInError, setSignInError] = useState("");

  const [orgName, setOrgName] = useState("");
  const [subType, setSubType] = useState("NGO");
  const [regEmail, setRegEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [regPassword, setRegPassword] = useState("");
  const [registering, setRegistering] = useState(false);
  const [regResult, setRegResult] = useState<{ ok: boolean; message: string } | null>(null);

  const isIndividual = accountType === "CLIENT" && subType === "INDIVIDUAL";

  const handleSignIn = async (event: React.FormEvent) => {
    event.preventDefault();
    setSignInError("");
    setSigningIn(true);
    try {
      if (demoMode && !signInPassword) {
        const demo = loginAsDemo(signInEmail);
        if (!demo.ok) {
          setSignInError(demo.error || "Could not sign in with this email.");
          return;
        }
        router.push(demo.redirect || "/");
        return;
      }

      const result = await loginWithPassword(signInEmail, signInPassword);
      if (!result.ok) {
        setSignInError(result.error || "Sign-in failed.");
        return;
      }
      setSignInPassword("");
      router.push(result.redirect || "/");
    } finally {
      setSigningIn(false);
    }
  };

  const handleRegister = async (event: React.FormEvent) => {
    event.preventDefault();
    if (registering) return;
    setRegResult(null);

    const resolvedName = isIndividual
      ? regEmail.split("@")[0] || "Individual"
      : orgName;
    setRegistering(true);
    try {
      const result = await registerAccount({
        accountType,
        name: resolvedName,
        subType,
        email: regEmail,
        phone,
        address,
        latitude,
        longitude,
        password: regPassword,
      });
      setRegResult(result);
      if (result.ok) {
        setOrgName("");
        setRegEmail("");
        setPhone("");
        setAddress("");
        setLatitude(null);
        setLongitude(null);
        setRegPassword("");
        if (result.redirect) router.push(result.redirect);
      }
    } finally {
      setRegistering(false);
    }
  };

  const statusNote =
    apiStatus === "loading"
      ? "Connecting to the Oracle database…"
      : apiStatus === "offline"
        ? "Offline demo mode: use a demo account email and leave the password blank."
        : "";

  return (
    <div style={{ maxWidth: 560, margin: "0 auto" }}>
      <section className="panel rise" aria-labelledby="login-heading">
        <span className="section-eyebrow">
          {showRegistration ? "Join the exchange" : "Welcome back"}
        </span>
        <h1 id="login-heading" className="section-title" style={{ marginBottom: 6 }}>
          {showRegistration ? (
            <>
              <UserPlus size={22} style={{ verticalAlign: "-3px", marginRight: 8 }} aria-hidden="true" />
              Create an account
            </>
          ) : (
            <>
              <KeyRound size={22} style={{ verticalAlign: "-3px", marginRight: 8 }} aria-hidden="true" />
              Sign in
            </>
          )}
        </h1>
        <p className="section-subtitle" style={{ marginBottom: 18 }}>
          {showRegistration
            ? "Register as a provider or a community food recipient. Admin access is managed separately."
            : "Enter your email and password. We’ll identify your provider, client, or administrator account."}
        </p>

        {showRegistration ? (
          <form onSubmit={handleRegister} className="form-grid">
            <div className="form-group">
              <span className="form-label" id="register-role-label">I am registering as</span>
              <div
                className="segmented"
                role="group"
                aria-labelledby="register-role-label"
                style={{ gridTemplateColumns: "repeat(2, 1fr)" }}
              >
                {([
                  { value: "CLIENT", label: "Community recipient", icon: HeartHandshake },
                  { value: "PROVIDER", label: "Food provider", icon: Building2 },
                ] as const).map(({ value, label, icon: Icon }) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={accountType === value}
                    onClick={() => {
                      setAccountType(value);
                      setSubType(value === "PROVIDER" ? "HOTEL" : "NGO");
                    }}
                  >
                    <Icon size={17} aria-hidden="true" />
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="reg-subtype" className="form-label">
                {accountType === "PROVIDER" ? "Business type" : "Organisation type"}
              </label>
              <select
                id="reg-subtype"
                className="form-control"
                value={subType}
                onChange={(event) => setSubType(event.target.value)}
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
                    <option value="COMMUNITY_KITCHEN">Community kitchen</option>
                    <option value="INDIVIDUAL">Individual</option>
                  </>
                )}
              </select>
            </div>

            {!isIndividual && (
              <div className="form-group">
                <label htmlFor="reg-name" className="form-label">
                  Organisation / business name *
                </label>
                <input
                  id="reg-name"
                  className="form-control"
                  value={orgName}
                  onChange={(event) => setOrgName(event.target.value)}
                  required
                />
              </div>
            )}

            <div className="form-group">
              <label htmlFor="reg-email" className="form-label">Email address *</label>
              <input
                id="reg-email"
                type="email"
                className="form-control"
                autoComplete="email"
                value={regEmail}
                onChange={(event) => setRegEmail(event.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label htmlFor="reg-phone" className="form-label">Phone number</label>
              <input
                id="reg-phone"
                type="tel"
                className="form-control"
                autoComplete="tel"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
              />
            </div>
            <LocationPicker
              label="Organisation location"
              address={address}
              latitude={latitude}
              longitude={longitude}
              onAddressChange={setAddress}
              onLocationChange={(nextLatitude, nextLongitude) => {
                setLatitude(nextLatitude);
                setLongitude(nextLongitude);
              }}
              required
            />
            <div className="form-group">
              <label htmlFor="reg-password" className="form-label">Password *</label>
              <input
                id="reg-password"
                type="password"
                className="form-control"
                autoComplete="new-password"
                minLength={8}
                value={regPassword}
                onChange={(event) => setRegPassword(event.target.value)}
                required={!demoMode}
              />
            </div>

            {regResult && (
              <div className={`alert ${regResult.ok ? "alert-success" : "alert-error"}`} role="status">
                {regResult.message}
              </div>
            )}
            <button type="submit" className="btn btn-primary btn-block" disabled={registering}>
              {registering ? "Submitting…" : "Submit for verification"}
            </button>
            <p className="form-hint" style={{ margin: 0 }}>
              New accounts remain pending until an administrator verifies them.
            </p>
          </form>
        ) : (
          <form onSubmit={handleSignIn} className="form-grid">
            {signInError && <div className="alert alert-error" role="alert">{signInError}</div>}
            <div className="form-group">
              <label htmlFor="signin-email" className="form-label">Email address *</label>
              <div className="input-with-icon">
                <Mail size={18} aria-hidden="true" />
                <input
                  id="signin-email"
                  type="email"
                  className="form-control"
                  autoComplete="username"
                  placeholder="you@example.com"
                  value={signInEmail}
                  onChange={(event) => setSignInEmail(event.target.value)}
                  required
                />
              </div>
            </div>
            <div className="form-group">
              <label htmlFor="signin-password" className="form-label">Password</label>
              <div className="input-with-icon">
                <Lock size={18} aria-hidden="true" />
                <input
                  id="signin-password"
                  type="password"
                  className="form-control"
                  autoComplete="current-password"
                  placeholder={demoMode ? "Leave blank for offline demo accounts" : "Your password"}
                  value={signInPassword}
                  onChange={(event) => setSignInPassword(event.target.value)}
                  required={!demoMode}
                />
              </div>
            </div>
            <button type="submit" className="btn btn-primary btn-block" disabled={signingIn}>
              <KeyRound size={17} aria-hidden="true" />
              {signingIn ? "Signing in…" : "Sign in"}
            </button>
            {statusNote && <p className="form-hint" style={{ margin: 0 }}>{statusNote}</p>}
          </form>
        )}

        <div className="divider-text">
          {showRegistration ? "already have an account?" : "new to Zero Waste Exchange?"}
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-block"
          onClick={() => {
            setShowRegistration((shown) => !shown);
            setSignInError("");
            setRegResult(null);
          }}
        >
          {showRegistration ? "Return to sign in" : "Register as a provider or client"}
        </button>
      </section>
    </div>
  );
}
