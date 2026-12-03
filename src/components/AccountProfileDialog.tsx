"use client";

import React, { useEffect, useState } from "react";
import { Camera, X } from "lucide-react";
import { LocationPicker } from "@/components/LocationPicker";
import { useZwe } from "@/context/ZweContext";
import { OwnProfileInput } from "@/lib/zweApi";
import { prepareProfilePhoto, PreparedProfilePhoto } from "@/lib/profile-photo";

const EMPTY_PROFILE: OwnProfileInput = {
  name: "",
  contactName: "",
  phone: "",
  address: "",
  latitude: null,
  longitude: null,
};

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join("");
}

export function AccountProfileDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const {
    session,
    apiStatus,
    getMyProfile,
    updateMyProfile,
    updateProfilePhoto,
    updateMyPassword,
  } = useZwe();
  const [form, setForm] = useState<OwnProfileInput>(EMPTY_PROFILE);
  const [profilePhotoUrl, setProfilePhotoUrl] = useState<string | null>(null);
  const [preparedPhoto, setPreparedPhoto] = useState<PreparedProfilePhoto | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPhoto, setSavingPhoto] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState("");
  const [passwordNotice, setPasswordNotice] = useState("");

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setError("");
    setNotice("");
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setSavingPassword(false);
    setPasswordError("");
    setPasswordNotice("");
    void getMyProfile()
      .then((profile) => {
        if (!active) return;
        setForm({
          name: profile.name,
          contactName: profile.contactName,
          phone: profile.phone,
          address: profile.address,
          latitude: profile.latitude,
          longitude: profile.longitude,
        });
        setProfilePhotoUrl(profile.profileImageUrl);
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : "Could not load your profile.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [getMyProfile, open]);

  useEffect(
    () => () => {
      if (preparedPhoto) URL.revokeObjectURL(preparedPhoto.previewUrl);
    },
    [preparedPhoto]
  );

  if (!open || !session) return null;

  const setField = <K extends keyof OwnProfileInput>(
    key: K,
    value: OwnProfileInput[K]
  ) => setForm((current) => ({ ...current, [key]: value }));

  const handlePhotoChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    setError("");
    setNotice("");
    try {
      const photo = await prepareProfilePhoto(file);
      setPreparedPhoto((previous) => {
        if (previous) URL.revokeObjectURL(previous.previewUrl);
        return photo;
      });
    } catch (photoError) {
      setError(photoError instanceof Error ? photoError.message : "Could not prepare this photo.");
    }
  };

  const handleSaveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setNotice("");
    setSavingProfile(true);
    const result = await updateMyProfile({
      ...form,
      name: form.name.trim(),
      contactName: form.contactName.trim(),
      phone: form.phone.trim(),
      address: form.address.trim(),
    });
    setSavingProfile(false);
    if (!result.ok) {
      setError(result.error || "Could not save your profile.");
      return;
    }
    setNotice("Your account details have been saved.");
  };

  const handleSavePhoto = async () => {
    if (!preparedPhoto) return;
    setSavingPhoto(true);
    setError("");
    setNotice("");
    const result = await updateProfilePhoto(preparedPhoto.base64);
    setSavingPhoto(false);
    if (!result.ok) {
      setError(result.error || "Could not save your profile photo.");
      return;
    }
    setPreparedPhoto(null);
    setProfilePhotoUrl(result.profileImageUrl ?? profilePhotoUrl);
    setNotice("Your profile photo has been saved.");
  };

  const handleUpdatePassword = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPasswordError("");
    setPasswordNotice("");
    if (newPassword !== confirmPassword) {
      setPasswordError("The new passwords do not match.");
      return;
    }

    setSavingPassword(true);
    const result = await updateMyPassword(currentPassword, newPassword);
    setSavingPassword(false);
    if (!result.ok) {
      setPasswordError(result.error || "Could not update your password.");
      return;
    }
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setPasswordNotice("Your password has been updated.");
  };

  const closeDialog = () => {
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setPasswordError("");
    setPasswordNotice("");
    setPreparedPhoto(null);
    onClose();
  };

  const photoPreview = preparedPhoto?.previewUrl || profilePhotoUrl;
  const busy = loading || savingProfile || savingPhoto || savingPassword;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-profile-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) closeDialog();
      }}
    >
      <section className="modal-sheet account-profile-dialog">
        <div className="modal-header">
          <div>
            <span className="section-eyebrow">{session.role === "CLIENT" ? "Client account" : "Provider account"}</span>
            <h2 id="account-profile-title" className="modal-title">Edit your account</h2>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={closeDialog}
            aria-label="Close account editor"
            disabled={busy}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        {loading ? (
          <p className="account-profile-state" role="status">Loading your account…</p>
        ) : (
          <>
            <form onSubmit={handleSaveProfile} className="account-profile-form">
            <div className="account-profile-photo">
              {photoPreview ? (
                <img src={photoPreview} alt="Profile photo preview" />
              ) : (
                <span aria-hidden="true">{initials(form.name || session.name)}</span>
              )}
              <div>
                <strong>Profile photo</strong>
                {session.source === "api" && apiStatus === "live" ? (
                  <>
                    <label className="btn btn-secondary btn-sm" htmlFor="account-profile-photo-input">
                      <Camera size={15} aria-hidden="true" />
                      {preparedPhoto ? "Choose another photo" : "Choose photo"}
                    </label>
                    <input
                      id="account-profile-photo-input"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      disabled={busy}
                      onChange={(event) => void handlePhotoChange(event)}
                    />
                    <small>Optimized and stored in Oracle. Maximum source size: 10 MB.</small>
                  </>
                ) : (
                  <small>Photo uploads are available when signed in to your Oracle account.</small>
                )}
              </div>
              {preparedPhoto && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={busy}
                  onClick={() => void handleSavePhoto()}
                >
                  {savingPhoto ? "Saving…" : "Save photo"}
                </button>
              )}
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="account-profile-name">
                {session.role === "CLIENT" ? "Organisation name" : "Business name"}
              </label>
              <input
                id="account-profile-name"
                className="form-control"
                value={form.name}
                onChange={(event) => setField("name", event.target.value)}
                maxLength={200}
                required
                disabled={busy}
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="account-profile-contact">Contact person</label>
              <input
                id="account-profile-contact"
                className="form-control"
                value={form.contactName}
                onChange={(event) => setField("contactName", event.target.value)}
                maxLength={150}
                required={session.role === "PROVIDER"}
                disabled={busy}
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="account-profile-email">Sign-in email</label>
              <input id="account-profile-email" className="form-control" value={session.email} readOnly />
              <small className="form-hint">The sign-in email cannot be changed here.</small>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="account-profile-phone">Phone</label>
              <input
                id="account-profile-phone"
                className="form-control"
                type="tel"
                value={form.phone}
                onChange={(event) => setField("phone", event.target.value)}
                maxLength={30}
                disabled={busy}
              />
            </div>

            <LocationPicker
              label="Organisation location"
              address={form.address}
              latitude={form.latitude}
              longitude={form.longitude}
              onAddressChange={(address) => setField("address", address)}
              onLocationChange={(latitude, longitude) =>
                setForm((current) => ({ ...current, latitude, longitude }))
              }
              required
            />

            {error && <div className="alert alert-error" role="alert">{error}</div>}
            {notice && <div className="alert alert-success" role="status">{notice}</div>}

            <div className="account-profile-actions">
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {savingProfile ? "Saving…" : "Save account"}
              </button>
              <button type="button" className="btn btn-secondary" onClick={closeDialog} disabled={busy}>
                Done
              </button>
            </div>
            </form>

            {(session.role === "PROVIDER" || session.role === "CLIENT") && (
              <form onSubmit={handleUpdatePassword} className="account-profile-form">
                <h3 className="section-title" style={{ fontSize: "1.05rem", margin: "8px 0 0" }}>
                  Change password
                </h3>
                {session.source === "api" && apiStatus === "live" ? (
                  <>
                    <div className="form-group">
                      <label className="form-label" htmlFor="account-current-password">
                        Current password
                      </label>
                      <input
                        id="account-current-password"
                        className="form-control"
                        type="password"
                        autoComplete="current-password"
                        value={currentPassword}
                        onChange={(event) => {
                          setCurrentPassword(event.target.value);
                          setPasswordError("");
                          setPasswordNotice("");
                        }}
                        maxLength={4000}
                        required
                        disabled={busy}
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label" htmlFor="account-new-password">
                        New password
                      </label>
                      <input
                        id="account-new-password"
                        className="form-control"
                        type="password"
                        autoComplete="new-password"
                        value={newPassword}
                        onChange={(event) => {
                          setNewPassword(event.target.value);
                          setPasswordError("");
                          setPasswordNotice("");
                        }}
                        minLength={8}
                        maxLength={4000}
                        required
                        disabled={busy}
                      />
                      <small className="form-hint">Use at least 8 characters.</small>
                    </div>
                    <div className="form-group">
                      <label className="form-label" htmlFor="account-confirm-password">
                        Confirm new password
                      </label>
                      <input
                        id="account-confirm-password"
                        className="form-control"
                        type="password"
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(event) => {
                          setConfirmPassword(event.target.value);
                          setPasswordError("");
                          setPasswordNotice("");
                        }}
                        minLength={8}
                        maxLength={4000}
                        required
                        disabled={busy}
                      />
                    </div>
                    {passwordError && (
                      <div className="alert alert-error" role="alert">{passwordError}</div>
                    )}
                    {passwordNotice && (
                      <div className="alert alert-success" role="status">{passwordNotice}</div>
                    )}
                    <div className="account-profile-actions">
                      <button type="submit" className="btn btn-secondary" disabled={busy}>
                        {savingPassword ? "Updating…" : "Update password"}
                      </button>
                    </div>
                  </>
                ) : (
                  <p className="form-hint">
                    Sign in to your active Oracle account to change its password.
                  </p>
                )}
              </form>
            )}
          </>
        )}
      </section>
    </div>
  );
}
