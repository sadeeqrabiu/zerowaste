"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Activity,
  Building2,
  CalendarDays,
  Check,
  CircleDollarSign,
  HandCoins,
  ImagePlus,
  Leaf,
  Mail,
  MapPin,
  Package,
  Pencil,
  Phone,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UsersRound,
  X,
} from "lucide-react";
import { useZwe } from "@/context/ZweContext";
import { prepareProfilePhoto, PreparedProfilePhoto } from "@/lib/profile-photo";
import { LocationPicker } from "@/components/LocationPicker";
import styles from "./admin.module.css";

type AccountType = "PROVIDER" | "CLIENT";
type VerificationStatus = "PENDING" | "VERIFIED" | "REJECTED";
type AccountStatus = "ACTIVE" | "SUSPENDED" | "INACTIVE" | "DELETED";
type AccountAction =
  | "VERIFY"
  | "REJECT"
  | "UPDATE"
  | "DEACTIVATE"
  | "REACTIVATE"
  | "DELETE";

interface AdminAccount {
  account_type: AccountType;
  account_id: number;
  name: string;
  account_subtype: string;
  contact_name: string;
  email: string;
  phone: string;
  address: string;
  profile_image_url: string | null;
  latitude: number | null;
  longitude: number | null;
  verification_status: VerificationStatus;
  account_status: AccountStatus;
}

interface AdminTransaction {
  event_id: string;
  event_type: "LISTING" | "CLAIM";
  food_name: string;
  provider_name: string;
  client_name: string | null;
  quantity_kg: number;
  total_amount: number | null;
  currency_code: string;
  status: string;
  payment_status: string | null;
  occurred_at: string;
  image_url: string | null;
}

interface AdminOverview {
  providerCount: number;
  receiverCount: number;
  foodListings: number;
  totalClaims: number;
  confirmedKgDiverted: number;
}

interface AccountForm {
  name: string;
  subType: string;
  contactName: string;
  phone: string;
  address: string;
  profileImageUrl: string;
  latitude: string;
  longitude: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readField(record: Record<string, unknown>, key: string): unknown {
  return record[key] ?? record[key.toUpperCase()];
}

function normalizeOracleEnum(value: unknown): unknown {
  return typeof value === "string" ? value.trim().toUpperCase() : value;
}

function parseAccount(value: unknown): AdminAccount | null {
  if (!isRecord(value)) return null;

  const accountType = normalizeOracleEnum(readField(value, "account_type"));
  const accountIdValue = readField(value, "account_id");
  const accountId =
    typeof accountIdValue === "number"
      ? accountIdValue
      : typeof accountIdValue === "string"
        ? Number(accountIdValue)
        : NaN;
  const name = readField(value, "name");
  const accountSubtype = readField(value, "account_subtype");
  const email = readField(value, "email");
  const profileImageUrl = readField(value, "profile_image_url");
  const latitudeValue = readField(value, "latitude");
  const longitudeValue = readField(value, "longitude");
  const verificationStatus = normalizeOracleEnum(readField(value, "verification_status"));
  const accountStatus = normalizeOracleEnum(readField(value, "account_status"));

  if (
    (accountType !== "PROVIDER" && accountType !== "CLIENT") ||
    !Number.isSafeInteger(accountId) ||
    typeof name !== "string" ||
    typeof accountSubtype !== "string" ||
    typeof email !== "string" ||
    (profileImageUrl !== null && profileImageUrl !== undefined && typeof profileImageUrl !== "string") ||
    (verificationStatus !== "PENDING" &&
      verificationStatus !== "VERIFIED" &&
      verificationStatus !== "REJECTED") ||
    (accountStatus !== "ACTIVE" &&
      accountStatus !== "SUSPENDED" &&
      accountStatus !== "INACTIVE" &&
      accountStatus !== "DELETED")
  ) {
    return null;
  }

  const contactName = readField(value, "contact_name");
  const phone = readField(value, "phone");
  const address = readField(value, "address");
  const latitude =
    typeof latitudeValue === "number" && Number.isFinite(latitudeValue) ? latitudeValue : null;
  const longitude =
    typeof longitudeValue === "number" && Number.isFinite(longitudeValue) ? longitudeValue : null;

  return {
    account_type: accountType,
    account_id: accountId,
    name,
    account_subtype: accountSubtype,
    contact_name: typeof contactName === "string" ? contactName : "",
    email,
    phone: typeof phone === "string" ? phone : "",
    address: typeof address === "string" ? address : "",
    profile_image_url: typeof profileImageUrl === "string" ? profileImageUrl : null,
    latitude,
    longitude,
    verification_status: verificationStatus,
    account_status: accountStatus,
  };
}

function parseTransaction(value: unknown): AdminTransaction | null {
  if (!isRecord(value)) return null;

  const eventId = readField(value, "event_id");
  const eventType = readField(value, "event_type");
  const foodName = readField(value, "food_name");
  const providerName = readField(value, "provider_name");
  const clientName = readField(value, "client_name");
  const quantity = readField(value, "quantity_kg");
  const amount = readField(value, "total_amount");
  const currencyCode = readField(value, "currency_code");
  const status = readField(value, "status");
  const paymentStatus = readField(value, "payment_status");
  const occurredAt = readField(value, "occurred_at");
  const imageUrl = readField(value, "image_url");
  const quantityKg =
    typeof quantity === "number" ? quantity : typeof quantity === "string" ? Number(quantity) : NaN;
  const totalAmount =
    typeof amount === "number" ? amount : typeof amount === "string" ? Number(amount) : null;

  if (
    typeof eventId !== "string" ||
    (eventType !== "LISTING" && eventType !== "CLAIM") ||
    typeof foodName !== "string" ||
    typeof providerName !== "string" ||
    (clientName !== null && clientName !== undefined && typeof clientName !== "string") ||
    !Number.isFinite(quantityKg) ||
    (totalAmount !== null && !Number.isFinite(totalAmount)) ||
    typeof currencyCode !== "string" ||
    typeof status !== "string" ||
    (paymentStatus !== null && paymentStatus !== undefined && typeof paymentStatus !== "string") ||
    typeof occurredAt !== "string" ||
    (imageUrl !== null && imageUrl !== undefined && typeof imageUrl !== "string")
  ) {
    return null;
  }

  return {
    event_id: eventId,
    event_type: eventType,
    food_name: foodName,
    provider_name: providerName,
    client_name: typeof clientName === "string" ? clientName : null,
    quantity_kg: quantityKg,
    total_amount: totalAmount,
    currency_code: currencyCode,
    status,
    payment_status: typeof paymentStatus === "string" ? paymentStatus : null,
    occurred_at: occurredAt,
    image_url: typeof imageUrl === "string" ? imageUrl : null,
  };
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function getErrorMessage(body: unknown, fallback: string): string {
  return isRecord(body) && typeof body.message === "string" ? body.message : fallback;
}

function getAccountTypes(accountType: AccountType): string[] {
  return accountType === "PROVIDER"
    ? ["HOTEL", "RESTAURANT", "BAKERY", "SUPERMARKET", "CAFE", "OTHER"]
    : ["NGO", "CHARITY", "SHELTER", "COMMUNITY_KITCHEN", "INDIVIDUAL", "OTHER"];
}

function formatAdminLabel(value: string): string {
  return value
    .toLowerCase()
    .split(/[_\s]+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function parseTransactionDate(value: string): Date | null {
  const hasTimezone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value);
  const date = new Date(hasTimezone ? value : `${value}Z`);
  return Number.isFinite(date.getTime()) ? date : null;
}

function formatTransactionTime(value: string): string {
  const date = parseTransactionDate(value);
  if (!date) return value.replace("T", " ");

  return new Intl.DateTimeFormat("en-MU", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Indian/Mauritius",
  }).format(date);
}

export default function AdminPage() {
  const { session, logout } = useZwe();
  const [accounts, setAccounts] = useState<AdminAccount[]>([]);
  const [transactions, setTransactions] = useState<AdminTransaction[]>([]);
  const [activeTab, setActiveTab] = useState<"accounts" | "transactions">("transactions");
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyAccountKey, setBusyAccountKey] = useState("");
  const [editingAccount, setEditingAccount] = useState<AdminAccount | null>(null);
  const [uploadedProfilePhoto, setUploadedProfilePhoto] =
    useState<PreparedProfilePhoto | null>(null);
  const [isPreparingPhoto, setIsPreparingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const profilePhotoRequestId = useRef(0);

  const pendingVerificationCount = accounts.filter(
    (account) => account.account_status === "ACTIVE" && account.verification_status === "PENDING"
  ).length;
  const openPickupCount = transactions.filter(
    (transaction) => transaction.event_type === "CLAIM" && transaction.status === "RESERVED"
  ).length;
  const [editForm, setEditForm] = useState<AccountForm>({
    name: "",
    subType: "",
    contactName: "",
    phone: "",
    address: "",
    profileImageUrl: "",
    latitude: "",
    longitude: "",
  });

  useEffect(() => {
    const previewUrl = uploadedProfilePhoto?.previewUrl;
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [uploadedProfilePhoto]);

  const loadAdminData = useCallback(async () => {
    setIsLoading(true);
    setLoadError("");
    try {
      const [accountsResponse, overviewResponse, transactionsResponse] = await Promise.all([
        fetch("/api/admin/accounts", { cache: "no-store" }),
        fetch("/api/admin/overview", { cache: "no-store" }),
        fetch("/api/admin/transactions", { cache: "no-store" }),
      ]);
      const [accountsBody, overviewBody, transactionsBody] = await Promise.all([
        readJson(accountsResponse),
        readJson(overviewResponse),
        readJson(transactionsResponse),
      ]);

      if (
        [401, 403].includes(accountsResponse.status) ||
        [401, 403].includes(overviewResponse.status) ||
        [401, 403].includes(transactionsResponse.status)
      ) {
        logout();
        throw new Error("Oracle rejected this admin session. Sign in again.");
      }
      if (!accountsResponse.ok) {
        throw new Error(getErrorMessage(accountsBody, "Could not load Oracle accounts."));
      }
      if (!overviewResponse.ok) {
        throw new Error(getErrorMessage(overviewBody, "Could not load the Oracle overview."));
      }
      if (!transactionsResponse.ok) {
        throw new Error(
          getErrorMessage(transactionsBody, "Could not load Oracle transaction activity.")
        );
      }
      if (
        !isRecord(accountsBody) ||
        !Array.isArray(accountsBody.accounts) ||
        !isRecord(overviewBody) ||
        !isRecord(transactionsBody) ||
        !Array.isArray(transactionsBody.transactions)
      ) {
        throw new Error("Oracle returned incomplete admin data.");
      }

      const parsedAccounts = accountsBody.accounts.map(parseAccount);
      const validAccounts = parsedAccounts.filter(
        (account): account is AdminAccount => account !== null
      );
      if (validAccounts.length !== parsedAccounts.length) {
        throw new Error("Oracle returned an account with an unsupported data shape.");
      }
      const parsedTransactions = transactionsBody.transactions.map(parseTransaction);
      const validTransactions = parsedTransactions.filter(
        (transaction): transaction is AdminTransaction => transaction !== null
      );
      if (validTransactions.length !== parsedTransactions.length) {
        throw new Error("Oracle returned a transaction with an unsupported data shape.");
      }

      const {
        providerCount,
        receiverCount,
        foodListings,
        totalClaims,
        confirmedKgDiverted,
      } = overviewBody;
      if (
        typeof providerCount !== "number" ||
        typeof receiverCount !== "number" ||
        typeof foodListings !== "number" ||
        typeof totalClaims !== "number" ||
        typeof confirmedKgDiverted !== "number" ||
        ![providerCount, receiverCount, foodListings, totalClaims, confirmedKgDiverted].every(
          Number.isFinite
        )
      ) {
        throw new Error("Oracle returned incomplete overview statistics.");
      }

      setAccounts(validAccounts);
      setTransactions(validTransactions);
      setOverview({
        providerCount,
        receiverCount,
        foodListings,
        totalClaims,
        confirmedKgDiverted,
      });
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load Oracle admin data.");
    } finally {
      setIsLoading(false);
    }
  }, [logout]);

  useEffect(() => {
    if (session?.role === "ADMIN") void loadAdminData();
  }, [session?.role, loadAdminData]);

  async function runAction(
    account: AdminAccount,
    action: AccountAction,
    extraFields: Partial<AccountForm> & {
      profileImageBase64?: string;
      profileImageContentType?: string;
    } = {}
  ): Promise<boolean> {
    const key = `${account.account_type}:${account.account_id}`;
    setBusyAccountKey(key);
    setLoadError("");
    setNotice("");

    try {
      const response = await fetch("/api/admin/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountType: account.account_type,
          accountId: account.account_id,
          action,
          ...extraFields,
        }),
      });
      const body = await readJson(response);
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          logout();
          throw new Error("Oracle rejected this admin session. Sign in again.");
        }
        throw new Error(getErrorMessage(body, "Oracle could not complete this account action."));
      }

      let successMessage: string;
      switch (action) {
        case "DELETE":
          successMessage = `${account.name} was deleted. Its listing and claim history remains in Oracle.`;
          break;
        case "DEACTIVATE":
          successMessage = `${account.name} was deactivated. Its history remains in Oracle.`;
          break;
        case "REACTIVATE":
          successMessage = `${account.name} was reactivated. Its verification status is unchanged.`;
          break;
        case "UPDATE":
          successMessage = `${account.name} was updated in Oracle.`;
          break;
        default:
          successMessage = `${account.name} was ${action === "VERIFY" ? "verified" : "rejected"} in Oracle.`;
      }
      setNotice(successMessage);
      await loadAdminData();
      return true;
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Oracle account action failed.");
      return false;
    } finally {
      setBusyAccountKey("");
    }
  }

  function startEditing(account: AdminAccount) {
    profilePhotoRequestId.current += 1;
    setEditingAccount(account);
    setUploadedProfilePhoto(null);
    setIsPreparingPhoto(false);
    setPhotoError("");
    setEditForm({
      name: account.name,
      subType: account.account_subtype,
      contactName: account.contact_name,
      phone: account.phone,
      address: account.address,
      profileImageUrl: account.profile_image_url ?? "",
      latitude: account.latitude === null ? "" : String(account.latitude),
      longitude: account.longitude === null ? "" : String(account.longitude),
    });
    setLoadError("");
    setNotice("");
  }

  async function handleProfilePhotoChange(
    event: React.ChangeEvent<HTMLInputElement>
  ): Promise<void> {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;

    const requestId = ++profilePhotoRequestId.current;
    setIsPreparingPhoto(true);
    setPhotoError("");
    try {
      const preparedPhoto = await prepareProfilePhoto(file);
      if (requestId !== profilePhotoRequestId.current) {
        URL.revokeObjectURL(preparedPhoto.previewUrl);
        return;
      }
      setUploadedProfilePhoto(preparedPhoto);
      setEditForm((current) => ({ ...current, profileImageUrl: "" }));
    } catch (error) {
      if (requestId === profilePhotoRequestId.current) {
        setPhotoError(
          error instanceof Error ? error.message : "Could not prepare this photo."
        );
      }
    } finally {
      if (requestId === profilePhotoRequestId.current) setIsPreparingPhoto(false);
    }
  }

  function closeEditing(): void {
    profilePhotoRequestId.current += 1;
    setEditingAccount(null);
    setUploadedProfilePhoto(null);
    setIsPreparingPhoto(false);
    setPhotoError("");
  }

  async function handleEditSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingAccount) return;
    const saved = await runAction(editingAccount, "UPDATE", {
      ...editForm,
      ...(uploadedProfilePhoto
        ? {
            profileImageBase64: uploadedProfilePhoto.base64,
            profileImageContentType: uploadedProfilePhoto.contentType,
          }
        : {}),
    });
    if (saved) closeEditing();
  }

  function renderAccountSection(accountType: AccountType, title: string) {
    const rows = accounts.filter((account) => account.account_type === accountType);
    const Icon = accountType === "PROVIDER" ? Building2 : UsersRound;

    return (
      <section className={`panel ${styles.accountSection}`} aria-label={title}>
        <header className={styles.sectionHeader}>
          <div className={styles.sectionHeading}>
            <span className={styles.sectionIcon} aria-hidden="true">
              <Icon size={19} />
            </span>
            <div>
              <h2 className={styles.sectionTitle}>{title}</h2>
              <p className={styles.sectionDescription}>
                {accountType === "PROVIDER"
                  ? "Food businesses sharing surplus with the community."
                  : "Community organisations collecting available food."}
              </p>
            </div>
          </div>
          <span className={styles.sectionCount}>
            {rows.length} {rows.length === 1 ? "account" : "accounts"}
          </span>
        </header>

        {rows.length > 0 ? (
          <div className={styles.accountList}>
            {rows.map((account) => {
              const key = `${account.account_type}:${account.account_id}`;
              const isBusy = busyAccountKey === key;
              const canReview =
                account.account_status === "ACTIVE" &&
                account.verification_status === "PENDING";
              const verificationClass =
                account.verification_status === "VERIFIED"
                  ? styles.badgePositive
                  : account.verification_status === "PENDING"
                    ? styles.badgeWaiting
                    : styles.badgeNegative;
              const accountStatusClass =
                account.account_status === "ACTIVE"
                  ? styles.badgePositive
                  : account.account_status === "DELETED"
                    ? styles.badgeNegative
                    : styles.badgeNeutral;

              return (
                <article className={styles.accountCard} key={key}>
                  <div className={styles.accountMain}>
                    <div className={styles.accountIdentity}>
                      {account.profile_image_url ? (
                        <img
                          src={account.profile_image_url}
                          alt=""
                          className={styles.accountAvatar}
                        />
                      ) : (
                        <span className={styles.accountAvatarFallback} aria-hidden="true">
                          {account.name.slice(0, 1).toUpperCase()}
                        </span>
                      )}
                      <div className={styles.accountNameBlock}>
                        <h3 className={styles.accountName}>{account.name}</h3>
                        <span className={styles.accountType}>
                          {formatAdminLabel(account.account_subtype)}
                        </span>
                      </div>
                    </div>

                    <div className={styles.accountContacts}>
                      <a className={styles.contactLine} href={`mailto:${account.email}`}>
                        <Mail size={15} aria-hidden="true" />
                        <span>{account.email}</span>
                      </a>
                      {account.contact_name && (
                        <span className={styles.contactLine}>
                          <UsersRound size={15} aria-hidden="true" />
                          <span>{account.contact_name}</span>
                        </span>
                      )}
                      {account.phone && (
                        <a className={styles.contactLine} href={`tel:${account.phone}`}>
                          <Phone size={15} aria-hidden="true" />
                          <span>{account.phone}</span>
                        </a>
                      )}
                      <span className={styles.contactLine}>
                        <MapPin size={15} aria-hidden="true" />
                        <span>{account.address || "Address not provided"}</span>
                      </span>
                    </div>

                    <div className={styles.accountBadges} aria-label="Account status">
                      <span className={`${styles.statusBadge} ${verificationClass}`}>
                        {formatAdminLabel(account.verification_status)}
                      </span>
                      <span className={`${styles.statusBadge} ${accountStatusClass}`}>
                        {formatAdminLabel(account.account_status)}
                      </span>
                    </div>
                  </div>

                  <div className={styles.accountActions}>
                    {canReview && (
                      <>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={isBusy}
                          onClick={() => void runAction(account, "VERIFY")}
                        >
                          <Check size={14} aria-hidden="true" />
                          Verify
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          disabled={isBusy}
                          onClick={() => void runAction(account, "REJECT")}
                        >
                          <X size={14} aria-hidden="true" />
                          Reject
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={isBusy || account.account_status === "DELETED"}
                      onClick={() => startEditing(account)}
                    >
                      <Pencil size={14} aria-hidden="true" />
                      Edit
                    </button>
                    {account.account_status !== "INACTIVE" &&
                      account.account_status !== "DELETED" && (
                        <button
                          type="button"
                          className={`btn btn-secondary btn-sm ${styles.deactivateButton}`}
                          disabled={isBusy}
                          onClick={() => {
                            if (
                              window.confirm(
                                `Deactivate ${account.name}? Login will be disabled, while listings and claims are retained.`
                              )
                            ) {
                              void runAction(account, "DEACTIVATE");
                            }
                          }}
                        >
                          Deactivate
                        </button>
                      )}
                    {account.account_status === "INACTIVE" && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={isBusy}
                        onClick={() => {
                          if (
                            window.confirm(
                              `Reactivate ${account.name}? This restores sign-in access and keeps the existing verification status.`
                            )
                          ) {
                            void runAction(account, "REACTIVATE");
                          }
                        }}
                      >
                        <Check size={14} aria-hidden="true" />
                        Reactivate account
                      </button>
                    )}
                    {account.account_status !== "DELETED" && (
                      <button
                        type="button"
                        className={`btn btn-danger btn-sm ${styles.deleteButton}`}
                        disabled={isBusy}
                        onClick={() => {
                          if (
                            window.confirm(
                              `Delete ${account.name}? Login and personal details will be removed. Open listings and reservations will be cancelled; historical listings and claims will remain and show “Deleted account”.`
                            )
                          ) {
                            void runAction(account, "DELETE");
                          }
                        }}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                        Delete account
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className={styles.emptyState}>
            <span className={styles.emptyIcon} aria-hidden="true">
              <Icon size={20} />
            </span>
            <strong>{isLoading ? "Loading accounts from Oracle…" : "No Oracle accounts found"}</strong>
            <span>
              {isLoading
                ? "This list will appear as soon as the account request finishes."
                : "Accounts of this type will appear here when available."}
            </span>
          </div>
        )}
      </section>
    );
  }

  function renderTransactions() {
    return (
      <section className={`panel ${styles.transactionSection}`} aria-label="Listing and claim transactions">
        <header className={styles.transactionHeader}>
          <div>
            <span className={styles.panelEyebrow}>
              <Activity size={14} aria-hidden="true" />
              Platform activity
            </span>
            <h2 className={styles.sectionTitle}>Listing &amp; claim activity</h2>
            <p className={styles.sectionDescription}>
              Published listings and reservations, with quantities, recorded value, and status.
            </p>
          </div>
          <span className={styles.sectionCount}>
            {transactions.length} {transactions.length === 1 ? "event" : "events"}
          </span>
        </header>

        {transactions.length > 0 ? (
          <div className={styles.transactionList}>
            {transactions.map((transaction) => {
              const statusClass =
                transaction.status === "COLLECTED"
                  ? styles.badgePositive
                  : transaction.status === "CANCELLED" ||
                      transaction.status === "EXPIRED" ||
                      transaction.status === "REJECTED"
                    ? styles.badgeNegative
                    : styles.badgeWaiting;
              const amount =
                transaction.total_amount === null
                  ? null
                  : `${transaction.currency_code} ${transaction.total_amount.toLocaleString(
                      "en-MU",
                      { minimumFractionDigits: 2, maximumFractionDigits: 2 }
                    )}`;
              const isListing = transaction.event_type === "LISTING";

              return (
                <article className={styles.transactionCard} key={transaction.event_id}>
                  <div className={styles.transactionTop}>
                    <div className={styles.transactionFood}>
                      {transaction.image_url ? (
                        <img
                          src={transaction.image_url}
                          alt=""
                          className={styles.foodThumbnail}
                        />
                      ) : (
                        <span className={styles.foodPlaceholder} aria-hidden="true">
                          <Package size={20} />
                        </span>
                      )}
                      <div className={styles.foodTitleBlock}>
                        <span
                          className={`${styles.eventType} ${
                            isListing ? styles.eventListing : styles.eventClaim
                          }`}
                        >
                          {isListing ? <Package size={13} /> : <HandCoins size={13} />}
                          {isListing ? "Listing posted" : "Food claimed"}
                        </span>
                        <h3 className={styles.foodName}>{transaction.food_name}</h3>
                      </div>
                    </div>
                    <div className={styles.transactionBadges}>
                      <span className={`${styles.statusBadge} ${statusClass}`}>
                        {formatAdminLabel(transaction.status)}
                      </span>
                    </div>
                  </div>

                  <div className={styles.transactionParties}>
                    <div className={styles.partyItem}>
                      <span>Provider</span>
                      <strong>{transaction.provider_name}</strong>
                    </div>
                    <div className={styles.partyItem}>
                      <span>Client</span>
                      <strong>{transaction.client_name ?? "No client yet"}</strong>
                    </div>
                  </div>

                  <div className={styles.transactionFooter}>
                    <div className={styles.transactionMetric}>
                      <span>Quantity</span>
                      <strong>
                        {transaction.quantity_kg.toLocaleString("en-MU", {
                          maximumFractionDigits: 2,
                        })}{" "}
                        kg
                      </strong>
                    </div>
                    <div className={styles.transactionMetric}>
                      <span className={styles.metricWithIcon}>
                        <CircleDollarSign size={14} aria-hidden="true" />
                        Recorded value
                      </span>
                      <strong>{amount ?? "—"}</strong>
                    </div>
                    <time
                      className={styles.transactionTime}
                      dateTime={
                        parseTransactionDate(transaction.occurred_at)?.toISOString() ??
                        transaction.occurred_at
                      }
                    >
                      <CalendarDays size={15} aria-hidden="true" />
                      {formatTransactionTime(transaction.occurred_at)} MUT
                    </time>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className={styles.emptyState}>
            <span className={styles.emptyIcon} aria-hidden="true">
              <Activity size={20} />
            </span>
            <strong>
              {isLoading ? "Loading activity from Oracle…" : "No listing or claim activity found"}
            </strong>
            <span>
              {isLoading
                ? "Recent platform events will appear here."
                : "New listings and claims will appear here as they are recorded."}
            </span>
          </div>
        )}
      </section>
    );
  }

  if (!session || session.role !== "ADMIN") {
    return (
      <div className="panel" style={{ maxWidth: 560, margin: "24px auto" }}>
        <h1 className="section-title">Admin Verification Portal</h1>
        <p className="section-subtitle" style={{ marginBottom: 16 }}>
          Sign in with the Oracle administrator account to manage provider and client records.
        </p>
        {loadError && <div className="alert alert-error" role="alert">{loadError}</div>}
        <Link href="/login" className="btn btn-primary">
          Go to Admin Sign In
        </Link>
      </div>
    );
  }

  return (
    <div className={styles.adminPage}>
      <header className={`page-hero page-hero--dark rise ${styles.hero}`}>
        <div className={styles.heroCopy}>
          <span className="page-kicker">
            <ShieldCheck size={14} aria-hidden="true" /> Admin portal · Oracle
          </span>
          <h1 className={`section-title ${styles.heroTitle}`}>Overview &amp; account management</h1>
          <p className={`section-subtitle ${styles.heroDescription}`}>
            Verify, edit, deactivate, or reactivate provider and client records. Deactivation
            revokes sign-in while preserving account history.
          </p>
        </div>
        <div className={styles.heroActions}>
          <span className={styles.adminSource}>
            <span className={styles.sourceDot} aria-hidden="true" />
            Oracle-backed workspace
          </span>
          <button
            type="button"
            className="btn btn-ghost-dark"
            onClick={() => void loadAdminData()}
            disabled={isLoading}
          >
            <RefreshCw size={15} aria-hidden="true" />
            {isLoading ? "Refreshing…" : "Refresh data"}
          </button>
        </div>
      </header>

      {loadError && <div className="alert alert-error" role="alert">{loadError}</div>}
      {notice && <div className="alert alert-success" role="status">{notice}</div>}

      <section className={styles.metricGrid} aria-label="Platform overview">
        <article className={styles.metricCard}>
          <span className={`${styles.metricIcon} ${styles.metricIconGreen}`} aria-hidden="true">
            <UsersRound size={20} />
          </span>
          <div className={styles.metricContent}>
            <span className={styles.metricLabel}>Accounts</span>
            <strong className={styles.metricValue}>
              {overview ? overview.providerCount + overview.receiverCount : "—"}
            </strong>
            <span className={styles.metricCaption}>
              {overview
                ? `${overview.providerCount} providers · ${overview.receiverCount} clients`
                : "Provider and client records"}
            </span>
          </div>
        </article>
        <article className={styles.metricCard}>
          <span className={`${styles.metricIcon} ${styles.metricIconAmber}`} aria-hidden="true">
            <ShieldCheck size={20} />
          </span>
          <div className={styles.metricContent}>
            <span className={styles.metricLabel}>Pending verification</span>
            <strong className={styles.metricValue}>{overview ? pendingVerificationCount : "—"}</strong>
            <span className={styles.metricCaption}>Active accounts awaiting review</span>
          </div>
        </article>
        <article className={styles.metricCard}>
          <span className={`${styles.metricIcon} ${styles.metricIconLime}`} aria-hidden="true">
            <Package size={20} />
          </span>
          <div className={styles.metricContent}>
            <span className={styles.metricLabel}>Food listings</span>
            <strong className={styles.metricValue}>{overview?.foodListings ?? "—"}</strong>
            <span className={styles.metricCaption}>Published on the marketplace</span>
          </div>
        </article>
        <article className={styles.metricCard}>
          <span className={`${styles.metricIcon} ${styles.metricIconAmber}`} aria-hidden="true">
            <HandCoins size={20} />
          </span>
          <div className={styles.metricContent}>
            <span className={styles.metricLabel}>Total claims</span>
            <strong className={styles.metricValue}>{overview?.totalClaims ?? "—"}</strong>
            <span className={styles.metricCaption}>Recorded reservations</span>
          </div>
        </article>
        <article className={styles.metricCard}>
          <span className={`${styles.metricIcon} ${styles.metricIconAmber}`} aria-hidden="true">
            <Activity size={20} />
          </span>
          <div className={styles.metricContent}>
            <span className={styles.metricLabel}>Open pickups</span>
            <strong className={styles.metricValue}>{overview ? openPickupCount : "—"}</strong>
            <span className={styles.metricCaption}>Claims awaiting collection</span>
          </div>
        </article>
        <article className={styles.metricCard}>
          <span className={`${styles.metricIcon} ${styles.metricIconDark}`} aria-hidden="true">
            <Leaf size={20} />
          </span>
          <div className={styles.metricContent}>
            <span className={styles.metricLabel}>Food diverted</span>
            <strong className={styles.metricValue}>
              {overview ? `${overview.confirmedKgDiverted} kg` : "—"}
            </strong>
            <span className={styles.metricCaption}>Confirmed collections</span>
          </div>
        </article>
      </section>

      <section className={styles.workspace}>
        <header className={styles.workspaceHeader}>
          <div>
            <span className={styles.workspaceEyebrow}>Workspace</span>
            <h2 className={styles.workspaceTitle}>Manage the exchange</h2>
            <p className={styles.workspaceDescription}>
              Review accounts and follow every listing and claim recorded in Oracle.
            </p>
          </div>
          <div className={styles.workspaceTabs} role="tablist" aria-label="Admin portal sections">
            <button
              type="button"
              role="tab"
              id="transactions-tab"
              aria-controls="transactions-panel"
              aria-selected={activeTab === "transactions"}
              className={`${styles.workspaceTab}${activeTab === "transactions" ? ` ${styles.workspaceTabActive}` : ""}`}
              onClick={() => setActiveTab("transactions")}
            >
              <Activity size={16} aria-hidden="true" />
              Transactions
              <span className={styles.tabCount}>{transactions.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              id="accounts-tab"
              aria-controls="accounts-panel"
              aria-selected={activeTab === "accounts"}
              className={`${styles.workspaceTab}${activeTab === "accounts" ? ` ${styles.workspaceTabActive}` : ""}`}
              onClick={() => setActiveTab("accounts")}
            >
              <UsersRound size={16} aria-hidden="true" />
              Accounts
              <span className={styles.tabCount}>{accounts.length}</span>
            </button>
          </div>
        </header>

        {activeTab === "transactions" ? (
          <div
            id="transactions-panel"
            role="tabpanel"
            aria-labelledby="transactions-tab"
            tabIndex={0}
            className={styles.tabPanel}
          >
            {renderTransactions()}
          </div>
        ) : (
          <div
            id="accounts-panel"
            role="tabpanel"
            aria-labelledby="accounts-tab"
            tabIndex={0}
            className={styles.tabPanel}
          >
            {renderAccountSection("PROVIDER", "Providers")}
            {renderAccountSection("CLIENT", "Clients")}
          </div>
        )}
      </section>

      {editingAccount && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-account-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) closeEditing();
          }}
        >
          <div className="modal-sheet">
            <div className="modal-header">
              <h2 id="edit-account-title" className="modal-title">Edit account</h2>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close edit account dialog"
                onClick={closeEditing}
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleEditSubmit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div className="form-group">
                <label htmlFor="account-name" className="form-label">
                  {editingAccount.account_type === "PROVIDER"
                    ? "Business name *"
                    : "Organisation name *"}
                </label>
                <input
                  id="account-name"
                  className="form-control"
                  value={editForm.name}
                  onChange={(event) => setEditForm((current) => ({ ...current, name: event.target.value }))}
                  maxLength={200}
                  required
                />
                <small className="form-hint">
                  This changes the account name shown in the app, not its sign-in email.
                </small>
              </div>
              <div className="form-group">
                <label htmlFor="account-type" className="form-label">Type *</label>
                <select
                  id="account-type"
                  className="form-control"
                  value={editForm.subType}
                  onChange={(event) => setEditForm((current) => ({ ...current, subType: event.target.value }))}
                  required
                >
                  {getAccountTypes(editingAccount.account_type).map((type) => (
                    <option key={type} value={type}>{type}</option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label htmlFor="account-email" className="form-label">Login email (not editable)</label>
                <input id="account-email" className="form-control" value={editingAccount.email} readOnly />
              </div>
              <div className="form-group">
                <label htmlFor="account-contact" className="form-label">Contact name</label>
                <input
                  id="account-contact"
                  className="form-control"
                  value={editForm.contactName}
                  onChange={(event) => setEditForm((current) => ({ ...current, contactName: event.target.value }))}
                  maxLength={150}
                />
              </div>
              <div className="form-group">
                <label htmlFor="account-phone" className="form-label">Phone</label>
                <input
                  id="account-phone"
                  className="form-control"
                  value={editForm.phone}
                  onChange={(event) => setEditForm((current) => ({ ...current, phone: event.target.value }))}
                  maxLength={30}
                />
              </div>
              <LocationPicker
                label="Account location"
                address={editForm.address}
                latitude={editForm.latitude}
                longitude={editForm.longitude}
                onAddressChange={(address) =>
                  setEditForm((current) => ({ ...current, address }))
                }
                onLocationChange={(latitude, longitude) =>
                  setEditForm((current) => ({
                    ...current,
                    latitude: latitude === null ? "" : String(latitude),
                    longitude: longitude === null ? "" : String(longitude),
                  }))
                }
                required
              />
              <div className={`form-group ${styles.profilePhotoForm}`}>
                <span className="form-label">Profile photo</span>
                <div className={styles.profilePhotoEditor}>
                  {uploadedProfilePhoto?.previewUrl || editForm.profileImageUrl ? (
                    <img
                      src={uploadedProfilePhoto?.previewUrl || editForm.profileImageUrl}
                      alt="Profile photo preview"
                      className={styles.profilePhotoPreview}
                    />
                  ) : (
                    <span className={styles.profilePhotoEmpty} aria-hidden="true">
                      <ImagePlus size={22} />
                    </span>
                  )}
                  <div className={styles.profilePhotoControls}>
                    <label className={styles.uploadPhotoLabel} htmlFor="account-photo-upload">
                      <ImagePlus size={16} aria-hidden="true" />
                      {isPreparingPhoto ? "Optimizing photo…" : "Upload a new photo"}
                    </label>
                    <input
                      id="account-photo-upload"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className={styles.photoFileInput}
                      onChange={(event) => void handleProfilePhotoChange(event)}
                      disabled={isPreparingPhoto}
                    />
                    <p className={styles.photoHelp}>
                      {uploadedProfilePhoto
                        ? `${uploadedProfilePhoto.fileName} · optimized and ready to save`
                        : "JPEG, PNG, or WebP. Optimized and stored in Oracle."}
                    </p>
                  </div>
                </div>
                {photoError && (
                  <div className="alert alert-error" role="alert">
                    {photoError}
                  </div>
                )}
              </div>
              {loadError && <div className="alert alert-error" role="alert">{loadError}</div>}
              <div style={{ display: "flex", gap: 10 }}>
                <button
                  type="submit"
                  className="btn btn-primary btn-block"
                  disabled={
                    isPreparingPhoto ||
                    busyAccountKey === `${editingAccount.account_type}:${editingAccount.account_id}`
                  }
                >
                  Save changes
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={closeEditing}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
