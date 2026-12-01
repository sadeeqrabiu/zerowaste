"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { LogIn, UserPlus, Building2, HeartHandshake, ShieldCheck } from "lucide-react";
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

  return (
    <div className="two-col">
      {/* Left: Demo Accounts & Email Sign-in */}
      <section className="panel" aria-labelledby="login-heading">
        <h1 id="login-heading" className="section-title" style={{ marginBottom: 6 }}>
          <LogIn size={22} style={{ verticalAlign: "middle", marginRight: 8 }} aria-hidden="true" />
          Sign In to Zero Waste Exchange
        </h1>
        <p className="section-subtitle" style={{ marginBottom: 18 }}>
          Use a one-tap verified demo account below or enter an approved email.
        </p>

        {loginError && (
          <div className="alert alert-error" style={{ marginBottom: 14 }}>
            {loginError}
          </div>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 20 }}>
          <div style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--zwe-charcoal-500)", textTransform: "uppercase" }}>
            Providers (Post Surplus &amp; Confirm QR)
          </div>
          <button
            type="button"
            className="btn btn-primary"
            style={{ justifyContent: "flex-start" }}
            onClick={() => handleLogin("hotel@demo.example", "/provider")}
          >
            <Building2 size={18} aria-hidden="true" />
            <span>Demo Beach Hotel (Grand Baie)</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ justifyContent: "flex-start" }}
            onClick={() => handleLogin("bakery@demo.example", "/provider")}
          >
            <Building2 size={18} aria-hidden="true" />
            <span>Demo Bakery (Curepipe)</span>
          </button>

          <div style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--zwe-charcoal-500)", textTransform: "uppercase", marginTop: 6 }}>
            Clients (Claim Food &amp; Get QR Pass)
          </div>
          <button
            type="button"
            className="btn btn-primary"
            style={{ justifyContent: "flex-start" }}
            onClick={() => handleLogin("kitchen@demo.example", "/client")}
          >
            <HeartHandshake size={18} aria-hidden="true" />
            <span>Demo Community Kitchen (Pamplemousses)</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ justifyContent: "flex-start" }}
            onClick={() => handleLogin("shelter@demo.example", "/client")}
          >
            <HeartHandshake size={18} aria-hidden="true" />
            <span>Demo Shelter (Port Louis)</span>
          </button>

          <div style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--zwe-charcoal-500)", textTransform: "uppercase", marginTop: 6 }}>
            Administrator (Verify Accounts)
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ justifyContent: "flex-start" }}
            onClick={() => handleLogin("admin@zerowaste.mu", "/admin")}
          >
            <ShieldCheck size={18} aria-hidden="true" />
            <span>Platform Admin</span>
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleLogin(email);
          }}
          style={{
            borderTop: "1px solid var(--zwe-charcoal-100)",
            paddingTop: 16,
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <label htmlFor="email-login" className="form-label">
            Or sign in with account email
          </label>
          <div style={{ display: "flex", gap: 8 }}>
            <input
              id="email-login"
              type="email"
              className="form-control"
              placeholder="name@example.org"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <button type="submit" className="btn btn-primary">
              Sign In
            </button>
          </div>
        </form>
      </section>

      {/* Right: Registration Form (Saves as PENDING for Admin Verification) */}
      <section className="panel" aria-labelledby="register-heading">
        <h2 id="register-heading" className="section-title" style={{ marginBottom: 6 }}>
          <UserPlus size={22} style={{ verticalAlign: "middle", marginRight: 8 }} aria-hidden="true" />
          Register Organisation
        </h2>
        <p className="section-subtitle" style={{ marginBottom: 16 }}>
          New accounts start as <strong>PENDING</strong> and are activated once verified by an Admin.
        </p>

        {regResult && (
          <div
            className={`alert ${regResult.ok ? "alert-success" : "alert-error"}`}
            style={{ marginBottom: 14 }}
          >
            {regResult.message}
          </div>
        )}

        <form onSubmit={handleRegister} className="form-grid">
          <div className="form-group">
            <label htmlFor="reg-role" className="form-label">
              Account Role
            </label>
            <select
              id="reg-role"
              className="form-control"
              value={accountType}
              onChange={(e) => {
                const v = e.target.value as "PROVIDER" | "CLIENT";
                setAccountType(v);
                setSubType(v === "PROVIDER" ? "HOTEL" : "NGO");
              }}
            >
              <option value="CLIENT">Client (NGO, Charity, Shelter, Community Kitchen)</option>
              <option value="PROVIDER">Provider (Hotel, Restaurant, Bakery, Supermarket)</option>
            </select>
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
            Submit Registration for Admin Verification
          </button>
        </form>
      </section>
    </div>
  );
}
