"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  UserPlus,
  Building2,
  HeartHandshake,
  ShieldCheck,
  Mail,
  KeyRound,
  Lock,
} from "lucide-react";
import { useZwe } from "@/context/ZweContext";

type RoleTab = "CLIENT" | "PROVIDER" | "ADMIN";

export default function LoginPage() {
  const router = useRouter();
  const { loginAsDemo, loginAsAdmin, loginWithPassword, registerAccount, apiStatus, demoMode } =
    useZwe();

  // Role tab state
  const [roleTab, setRoleTab] = useState<RoleTab>("CLIENT");

  // Sign-in state
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [adminError, setAdminError] = useState("");
  const [signInEmail, setSignInEmail] = useState("");
  const [signInPassword, setSignInPassword] = useState("");
  const [signingIn, setSigningIn] = useState(false);
  const [signInError, setSignInError] = useState("");

  // Registration state (Client / Provider)
  const [orgName, setOrgName] = useState("");
  const [subType, setSubType] = useState("NGO");
  const [regEmail, setRegEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [registering, setRegistering] = useState(false);
  const [regResult, setRegResult] = useState<{ ok: boolean; message: string } | null>(null);

  const isIndividual = roleTab === "CLIENT" && subType === "INDIVIDUAL";

  const handleAdminSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminError("");
    if (adminPassword || !demoMode) {
      setSigningIn(true);
      const res = await loginWithPassword(adminEmail, adminPassword);
      setSigningIn(false);
      if (!res.ok) {
        setAdminError(res.error || "Admin sign in failed.");
        return;
      }
      setAdminPassword("");
      router.push(res.redirect || "/admin");
      return;
    }
    const res = loginAsAdmin(adminEmail);
    if (!res.ok) {
      setAdminError(res.error || "Admin sign in failed.");
      return;
    }
    router.push("/admin");
  };

  /** Live: always sign in against Oracle. Offline: no password means a demo account. */
  const handleVerifiedSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setSignInError("");
    if (signInPassword || !demoMode) {
      setSigningIn(true);
      const res = await loginWithPassword(signInEmail, signInPassword);
      setSigningIn(false);
      if (!res.ok) {
        setSignInError(res.error || "Sign-in failed.");
        return;
      }
      setSignInPassword("");
      router.push(res.redirect || "/");
      return;
    }
    const res = loginAsDemo(signInEmail);
    if (!res.ok) {
      setSignInError(res.error || "Could not sign in with this email.");
      return;
    }
    router.push(roleTab === "PROVIDER" ? "/provider" : "/client");
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (roleTab === "ADMIN" || registering) return;
    setRegResult(null);

    const resolvedName = isIndividual
      ? regEmail.split("@")[0] || "Individual"
      : orgName;

    setRegistering(true);
    const res = await registerAccount({
      accountType: roleTab,
      name: resolvedName,
      subType,
      email: regEmail,
      phone,
      address,
      password: regPassword,
    });
    setRegistering(false);
    setRegResult(res);
    if (res.ok) {
      setOrgName("");
      setRegEmail("");
      setPhone("");
      setAddress("");
      setRegPassword("");
      if (res.redirect) router.push(res.redirect);
    }
  };

  const statusNote =
    apiStatus === "live"
      ? "Connected to the live Oracle database."
      : apiStatus === "loading"
      ? "Connecting to the Oracle database…"
      : "The Oracle database is unreachable, so the app is using local demo accounts. Leave the password empty to use one.";

  return (
    <div style={{ maxWidth: 560, margin: "0 auto" }}>
      <section className="panel rise" aria-labelledby="register-heading">
        <span className="section-eyebrow">
          {roleTab === "ADMIN" ? "Administrator access" : "New here?"}
        </span>
        <h1 id="register-heading" className="section-title" style={{ marginBottom: 6 }}>
          {roleTab === "ADMIN" ? (
            <>
              <ShieldCheck size={22} style={{ verticalAlign: "-3px", marginRight: 8 }} aria-hidden="true" />
              Admin Sign In
            </>
          ) : (
            <>
              <UserPlus size={22} style={{ verticalAlign: "-3px", marginRight: 8 }} aria-hidden="true" />
              Register
            </>
          )}
        </h1>
        <p className="section-subtitle" style={{ marginBottom: 18 }}>
          {roleTab === "ADMIN" ? (
            "Sign in with your administrator email and password to verify accounts."
          ) : (
            <>
              New accounts start as <span className="zwe-chip zwe-chip--pending">Pending</span> and go
              live once an admin verifies them.
            </>
          )}
        </p>

        {/* Role switcher: Client / Provider / Admin */}
        <div className="form-group" style={{ marginBottom: 18 }}>
          <span className="form-label" id="reg-role-label">
            Select account role
          </span>
          <div
            className="segmented"
            role="group"
            aria-labelledby="reg-role-label"
            style={{ gridTemplateColumns: "repeat(3, 1fr)" }}
          >
            {([
              { v: "CLIENT", label: "Client", hint: "NGO, shelter, kitchen, individual", icon: HeartHandshake },
              { v: "PROVIDER", label: "Provider", hint: "Hotel, bakery, supermarket", icon: Building2 },
              { v: "ADMIN", label: "Admin", hint: "Platform administrator sign in", icon: ShieldCheck },
            ] as const).map((opt) => {
              const Icon = opt.icon;
              return (
                <button
                  key={opt.v}
                  type="button"
                  aria-pressed={roleTab === opt.v}
                  title={opt.hint}
                  onClick={() => {
                    setRoleTab(opt.v);
                    setAdminError("");
                    setRegResult(null);
                    if (opt.v === "PROVIDER") setSubType("HOTEL");
                    if (opt.v === "CLIENT") setSubType("NGO");
                  }}
                >
                  <Icon size={17} aria-hidden="true" />
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Admin: Email + optional password sign in */}
        {roleTab === "ADMIN" ? (
          <form onSubmit={handleAdminSignIn} className="form-grid">
            {adminError && (
              <div className="alert alert-error" role="alert">
                {adminError}
              </div>
            )}

            <div className="form-group">
              <label htmlFor="admin-email" className="form-label">
                Email Address *
              </label>
              <div className="input-with-icon">
                <Mail size={18} aria-hidden="true" />
                <input
                  id="admin-email"
                  type="email"
                  className="form-control"
                  placeholder="admin@zerowaste.mu"
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="admin-password" className="form-label">
                Password
              </label>
              <div className="input-with-icon">
                <Lock size={18} aria-hidden="true" />
                <input
                  id="admin-password"
                  type="password"
                  className="form-control"
                  placeholder={demoMode ? "Password (optional for demo)" : "Password"}
                  autoComplete="current-password"
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  required={!demoMode}
                />
              </div>
            </div>

            <button type="submit" className="btn btn-primary btn-block" disabled={signingIn}>
              <KeyRound size={17} aria-hidden="true" />
              {signingIn ? "Signing in…" : "Sign in as Admin"}
            </button>
            <p className="form-hint" style={{ margin: 0, fontSize: "0.82rem", color: "var(--zwe-charcoal-500)" }}>
              {statusNote}
            </p>
          </form>
        ) : (
          /* Client / Provider: Registration form */
          <form onSubmit={handleRegister} className="form-grid">
            {regResult && (
              <div
                className={`alert ${regResult.ok ? "alert-success" : "alert-error"}`}
                role="status"
              >
                {regResult.message}
              </div>
            )}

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
                {roleTab === "PROVIDER" ? (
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

            <div className="form-group">
              <label htmlFor="reg-password" className="form-label">
                Password *
              </label>
              <input
                id="reg-password"
                type="password"
                className="form-control"
                placeholder="At least 8 characters"
                autoComplete="new-password"
                minLength={8}
                value={regPassword}
                onChange={(e) => setRegPassword(e.target.value)}
                required={!demoMode}
              />
            </div>

            <button type="submit" className="btn btn-primary btn-block" disabled={registering}>
              {registering ? "Submitting…" : "Submit for verification"}
            </button>
          </form>
        )}

        {roleTab !== "ADMIN" && (
          <>
            <div className="divider-text">already verified? sign in</div>

            {signInError && (
              <div className="alert alert-error" role="alert" style={{ marginBottom: 12 }}>
                {signInError}
              </div>
            )}

            <form
              onSubmit={handleVerifiedSignIn}
              style={{ display: "flex", flexWrap: "wrap", gap: 8 }}
            >
              <label htmlFor="verified-email" className="sr-only">
                Verified account email
              </label>
              <div className="input-with-icon" style={{ flex: "1 1 200px" }}>
                <Mail size={18} aria-hidden="true" />
                <input
                  id="verified-email"
                  type="email"
                  className="form-control"
                  placeholder={
                    demoMode && roleTab === "PROVIDER"
                      ? "hotel@demo.example"
                      : "your-verified-email@example.com"
                  }
                  value={signInEmail}
                  onChange={(e) => setSignInEmail(e.target.value)}
                  required
                />
              </div>
              <label htmlFor="verified-password" className="sr-only">
                Account password
              </label>
              <div className="input-with-icon" style={{ flex: "1 1 160px" }}>
                <Lock size={18} aria-hidden="true" />
                <input
                  id="verified-password"
                  type="password"
                  className="form-control"
                  placeholder={demoMode ? "Password (optional for demo)" : "Password"}
                  autoComplete="current-password"
                  value={signInPassword}
                  onChange={(e) => setSignInPassword(e.target.value)}
                  required={!demoMode}
                />
              </div>
              <button
                type="submit"
                className="btn btn-secondary"
                style={{ minHeight: 46 }}
                disabled={signingIn}
              >
                <KeyRound size={17} aria-hidden="true" />
                {signingIn ? "Signing in…" : "Sign in"}
              </button>
            </form>
            <p style={{ margin: "10px 0 0", fontSize: "0.82rem", color: "var(--zwe-charcoal-500)" }}>
              {statusNote}
            </p>
          </>
        )}
      </section>
    </div>
  );
}
