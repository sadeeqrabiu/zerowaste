"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import {
  Accessibility,
  Contrast,
  Mic,
  MicOff,
  Send,
  Type,
  Volume2,
  VolumeX,
  X,
  Sparkles,
  Eye,
} from "lucide-react";
import { useZwe } from "@/context/ZweContext";

interface ChatAction {
  label: string;
  onClick: () => void;
}

interface ChatFoodListing {
  name: string;
  category: string;
  remainingKg: number;
  listingType: string;
  pricePerKg: number | null;
  currency: string;
  provider: string;
  address: string;
  deadline: string;
  allergens: string | null;
  safetyNotes: string | null;
}

interface ChatMessage {
  id: string;
  sender: "bot" | "user";
  text: string;
  actions?: ChatAction[];
  foodListings?: ChatFoodListing[];
  spokenText?: string;
}

function isChatFoodListing(value: unknown): value is ChatFoodListing {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  return (
    "name" in value &&
    typeof value.name === "string" &&
    "category" in value &&
    typeof value.category === "string" &&
    "remainingKg" in value &&
    typeof value.remainingKg === "number" &&
    "listingType" in value &&
    typeof value.listingType === "string" &&
    "pricePerKg" in value &&
    (typeof value.pricePerKg === "number" || value.pricePerKg === null) &&
    "currency" in value &&
    typeof value.currency === "string" &&
    "provider" in value &&
    typeof value.provider === "string" &&
    "address" in value &&
    typeof value.address === "string" &&
    "deadline" in value &&
    typeof value.deadline === "string" &&
    "allergens" in value &&
    (typeof value.allergens === "string" || value.allergens === null) &&
    "safetyNotes" in value &&
    (typeof value.safetyNotes === "string" || value.safetyNotes === null)
  );
}

function categoryLabel(category: string): string {
  const labels: Record<string, string> = {
    BAKERY: "Bakery",
    COOKED_MEALS: "Cooked meals",
    DAIRY: "Dairy",
    FRUITS_VEGETABLES: "Fruit & vegetables",
    PACKAGED: "Packaged",
    OTHER: "Other",
  };
  return labels[category.toUpperCase()] ?? category.replaceAll("_", " ");
}

function formatCollectionDeadline(deadline: string): string {
  const date = new Date(deadline);
  if (Number.isNaN(date.getTime())) return "Time unavailable";
  return new Intl.DateTimeFormat("en-MU", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Indian/Mauritius",
    timeZoneName: "short",
  }).format(date);
}

function foodListingsSpeechText(
  intro: string,
  listings: ChatFoodListing[]
): string {
  const listingDescriptions = listings.map((listing) => {
    const price =
      listing.listingType === "FREE"
        ? "free"
        : `${listing.currency} ${listing.pricePerKg ?? 0} per kilogram`;
    return [
      `${listing.name}, ${listing.remainingKg} kilograms left, ${price}.`,
      `${listing.provider}, ${listing.address}.`,
      `Collect by ${formatCollectionDeadline(listing.deadline)}.`,
      listing.allergens ? `Allergens: ${listing.allergens}.` : "",
      listing.safetyNotes ? `Food safety: ${listing.safetyNotes}.` : "",
    ]
      .filter(Boolean)
      .join(" ");
  });
  return [intro, ...listingDescriptions].join("\n");
}

export function AccessibilityChatbot() {
  const router = useRouter();
  const pathname = usePathname();
  const { foodItems, impact, a11y, updateA11y } = useZwe();

  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      sender: "bot",
      text:
        "Hello! I am your Zero Waste Exchange Accessibility Assistant. I can read pages aloud, adjust contrast or text size, find free surplus food, and guide you step-by-step using text or voice.\n\nTip: Press Alt + A anytime to open or close this assistant.",
    },
  ]);

  const endRef = useRef<HTMLDivElement | null>(null);
  const latestFoodMessageRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const w = window as any;
      setSpeechSupported(Boolean(w.SpeechRecognition || w.webkitSpeechRecognition));
    }
  }, []);

  // Keyboard shortcuts: Alt+A to toggle, Escape to close
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === "a") {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === "Escape" && open) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  useEffect(() => {
    if (open) {
      const latestMessage = messages[messages.length - 1];
      const hasFoodListings = Boolean(latestMessage?.foodListings?.length);
      const scrollTarget = hasFoodListings
        ? latestFoodMessageRef.current
        : endRef.current;
      scrollTarget?.scrollIntoView({
        behavior: a11y.reducedMotion ? "auto" : "smooth",
        block: hasFoodListings ? "start" : "end",
      });
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [messages, open, a11y.reducedMotion, isLoading]);

  const speak = (text: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text.replace(/\n+/g, ". "));
    utter.rate = 0.96;
    utter.pitch = 1;
    utter.lang = "en-GB";
    window.speechSynthesis.speak(utter);
  };

  const stopSpeaking = () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  };

  const pushBotMessage = (
    text: string,
    actions?: ChatAction[],
    foodListings?: ChatFoodListing[],
    spokenText?: string,
    autoSpeak = true
  ) => {
    setMessages((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random()}`,
        sender: "bot",
        text,
        actions,
        foodListings,
        spokenText,
      },
    ]);
    if (autoSpeak && a11y.autoSpeak) {
      speak(spokenText ?? text);
    }
  };

  const readCurrentPageSummary = () => {
    const openListings = foodItems.filter(
      (f) => f.status === "AVAILABLE" && f.qty_left_kg > 0
    );
    let summary = "";
    if (pathname === "/") {
      summary = `You are on the Zero Waste Exchange Home page. Currently ${impact.kgDiverted} kilograms of food have been diverted. Estimated meals: ${impact.mealsProvided ?? "not available"}; estimated kilograms of CO2 equivalent avoided: ${impact.co2eAvoided ?? "not available"}. There are ${openListings.length} open surplus listings available right now.`;
    } else if (pathname === "/marketplace") {
      summary = `You are on the Surplus Food Marketplace. There are ${openListings.length} open listings available to browse or claim. You can filter by category, free or discounted, or use your location to sort by distance.`;
    } else if (pathname === "/impact") {
      summary = `You are on the Impact Dashboard. Confirmed collections total ${impact.kgDiverted} kilograms diverted, estimated meals ${impact.mealsProvided ?? "not available"}, and estimated kilograms of CO2 equivalent avoided ${impact.co2eAvoided ?? "not available"} across ${impact.collections} pickups.`;
    } else if (pathname === "/provider") {
      summary = `You are on the Provider Hub. Here you can post new surplus food listings, view active claims, and confirm pickups by scanning a QR code or entering the full 64-character pickup code.`;
    } else if (pathname === "/client") {
      summary = `You are on the Client Hub. Here you can view nearby surplus food sorted by distance and open your reserved QR pickup passes.`;
    } else if (pathname === "/admin") {
      summary = `You are on the Admin Verification Portal where you can approve or reject pending provider and client accounts.`;
    } else {
      summary = `You are on the Login and Registration page. You can sign in with a single tap using a demo Provider, Client, or Admin account, or register a new organization.`;
    }
    pushBotMessage(summary, undefined, undefined, undefined, false);
    speak(summary);
  };

  const handleUserMessage = async (raw: string) => {
    const text = raw.trim();
    if (!text || isLoading) return;

    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, sender: "user", text },
    ]);
    setInput("");

    const q = text.toLowerCase();

    // 1. Accessibility setting commands
    if (q.includes("high contrast") || q.includes("contrast")) {
      const next = !a11y.highContrast;
      updateA11y({ highContrast: next });
      pushBotMessage(
        next
          ? "High Contrast Mode is now ON for maximum readability."
          : "High Contrast Mode is now OFF."
      );
      return;
    }

    if (q.includes("bigger") || q.includes("large text") || q.includes("font") || q.includes("zoom")) {
      const next =
        a11y.textSize === "normal" ? "lg" : a11y.textSize === "lg" ? "xl" : "normal";
      updateA11y({ textSize: next });
      pushBotMessage(
        next === "normal"
          ? "Text size reset to Normal."
          : `Text size increased to ${next === "lg" ? "Large (118%)" : "Extra Large (134%)"}.`
      );
      return;
    }

    if (q.includes("dyslex")) {
      const next = !a11y.dyslexiaMode;
      updateA11y({ dyslexiaMode: next });
      pushBotMessage(
        next
          ? "Dyslexia-friendly spacing is now ON (wider letter, word, and line spacing)."
          : "Dyslexia-friendly spacing is now OFF."
      );
      return;
    }

    if (q.includes("motion") || q.includes("animation")) {
      const next = !a11y.reducedMotion;
      updateA11y({ reducedMotion: next });
      pushBotMessage(
        next ? "Reduced Motion is now ON." : "Reduced Motion is now OFF."
      );
      return;
    }

    if (/\b(read|summari[sz]e)\b.{0,32}\bpage\b|\bread aloud\b/.test(q)) {
      readCurrentPageSummary();
      return;
    }

    // Explicit navigation requests stay local; informational questions use the server.
    const explicitNavigation =
      q.startsWith("open ") || q.startsWith("go to ") || q.startsWith("take me to ");
    if (explicitNavigation && (q.includes("provider") || q.includes("hotel"))) {
      pushBotMessage("Taking you to the Provider Hub where hotels, restaurants, and bakeries post surplus food and confirm QR pickups.", [
        { label: "Open Provider Hub", onClick: () => router.push("/provider") },
      ]);
      return;
    }

    if (explicitNavigation && (q.includes("admin") || q.includes("verify"))) {
      pushBotMessage("You can verify pending providers and clients in the Admin Portal.", [
        { label: "Open Admin Portal", onClick: () => router.push("/admin") },
      ]);
      return;
    }

    setIsLoading(true);
    try {
      const response = await fetch("/api/assistant/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text }),
        cache: "no-store",
      });
      const result: unknown = await response.json().catch(() => null);
      if (
        typeof result !== "object" ||
        result === null ||
        !("reply" in result) ||
        typeof result.reply !== "string"
      ) {
        const errorMessage =
          typeof result === "object" &&
          result !== null &&
          "message" in result &&
          typeof result.message === "string"
            ? result.message
            : "The assistant could not respond. Please try again.";
        throw new Error(errorMessage);
      }

      const intent =
        "intent" in result && typeof result.intent === "string"
          ? result.intent
          : "";
      const actions: ChatAction[] =
        intent === "food"
          ? [{ label: "Open Marketplace", onClick: () => router.push("/marketplace") }]
          : intent === "impact"
            ? [{ label: "Open Impact Dashboard", onClick: () => router.push("/impact") }]
            : intent === "registration" || intent === "login-help"
              ? [{ label: "Login & Registration", onClick: () => router.push("/login") }]
              : intent === "claim-help"
                ? [
                    { label: "Browse Marketplace", onClick: () => router.push("/marketplace") },
                    { label: "Sign In", onClick: () => router.push("/login") },
                  ]
                : [];
      const foodListings =
        intent === "food" && "listings" in result && Array.isArray(result.listings)
          ? result.listings.filter(isChatFoodListing)
          : undefined;
      const spokenText =
        foodListings && foodListings.length > 0
          ? foodListingsSpeechText(result.reply, foodListings)
          : undefined;
      pushBotMessage(result.reply, actions, foodListings, spokenText);
    } catch (error) {
      pushBotMessage(
        error instanceof Error
          ? error.message
          : "The assistant could not respond. Please try again."
      );
    } finally {
      setIsLoading(false);
    }
  };

  const toggleVoiceInput = () => {
    if (!speechSupported) {
      pushBotMessage(
        "Voice recognition is not supported in this browser. You can still type or use the quick-action buttons below."
      );
      return;
    }

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = window as any;
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    const rec = new SpeechRec();
    rec.lang = "en-US";
    rec.interimResults = false;
    rec.maxAlternatives = 1;

    rec.onstart = () => setListening(true);
    rec.onend = () => setListening(false);
    rec.onerror = (event: { error?: string }) => {
      setListening(false);
      pushBotMessage(
        event.error === "not-allowed" || event.error === "service-not-allowed"
          ? "Microphone access is blocked. Allow microphone access in your browser settings, or type your question."
          : event.error === "no-speech"
            ? "No speech was detected. Try again or type your question."
            : "Voice input failed. Check your microphone or type your question."
      );
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (event: any) => {
      const transcript = event.results?.[0]?.[0]?.transcript;
      if (transcript) {
        handleUserMessage(transcript);
      }
    };

    recognitionRef.current = rec;
    try {
      rec.start();
    } catch (error) {
      setListening(false);
      pushBotMessage(
        error instanceof Error
          ? `Voice input could not start: ${error.message}`
          : "Voice input could not start. Check your microphone or type your question."
      );
    }
  };

  const cycleTextSize = () => {
    const next =
      a11y.textSize === "normal" ? "lg" : a11y.textSize === "lg" ? "xl" : "normal";
    updateA11y({ textSize: next });
  };

  return (
    <>
      {!open && (
        <button
          type="button"
          className="a11y-fab"
          onClick={() => setOpen(true)}
          aria-label="Open Accessibility Assistant Chatbot (Shortcut Alt plus A)"
          aria-haspopup="dialog"
        >
          <Accessibility size={22} aria-hidden="true" />
          <span>Assist</span>
        </button>
      )}

      {open && (
        <aside
          className="a11y-drawer"
          role="dialog"
          aria-modal="false"
          aria-label="Accessibility Assistant Chatbot"
        >
          <div className="a11y-drawer-header">
            <h2 className="a11y-drawer-title">
              <Accessibility size={20} aria-hidden="true" />
              <span>Accessibility Assistant</span>
            </h2>
            <div style={{ display: "flex", gap: 6 }}>
              <button
                type="button"
                className="icon-btn"
                onClick={readCurrentPageSummary}
                title="Read current page aloud"
                aria-label="Read current page aloud"
                style={{ width: 36, height: 36 }}
              >
                <Volume2 size={18} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  stopSpeaking();
                  setOpen(false);
                }}
                aria-label="Close Accessibility Assistant"
                style={{ width: 36, height: 36 }}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Instant Accessibility Controls Toolbar */}
          <div className="a11y-toolbar" role="toolbar" aria-label="Accessibility display controls">
            <button
              type="button"
              className="a11y-toggle"
              aria-pressed={a11y.highContrast}
              onClick={() => updateA11y({ highContrast: !a11y.highContrast })}
            >
              <Contrast size={14} aria-hidden="true" />
              Contrast
            </button>
            <button
              type="button"
              className="a11y-toggle"
              aria-pressed={a11y.textSize !== "normal"}
              onClick={cycleTextSize}
            >
              <Type size={14} aria-hidden="true" />
              Text: {a11y.textSize === "normal" ? "100%" : a11y.textSize === "lg" ? "118%" : "134%"}
            </button>
            <button
              type="button"
              className="a11y-toggle"
              aria-pressed={a11y.dyslexiaMode}
              onClick={() => updateA11y({ dyslexiaMode: !a11y.dyslexiaMode })}
            >
              <Eye size={14} aria-hidden="true" />
              Dyslexia
            </button>
            <button
              type="button"
              className="a11y-toggle"
              aria-pressed={a11y.reducedMotion}
              onClick={() => updateA11y({ reducedMotion: !a11y.reducedMotion })}
            >
              <Sparkles size={14} aria-hidden="true" />
              No Motion
            </button>
            <button
              type="button"
              className="a11y-toggle"
              aria-pressed={a11y.autoSpeak}
              onClick={() => {
                const next = !a11y.autoSpeak;
                updateA11y({ autoSpeak: next });
                if (!next) stopSpeaking();
              }}
            >
              {a11y.autoSpeak ? (
                <Volume2 size={14} aria-hidden="true" />
              ) : (
                <VolumeX size={14} aria-hidden="true" />
              )}
              Auto-Read
            </button>
          </div>

          {/* Messages */}
          <div
            className="a11y-messages"
            role="log"
            aria-live="polite"
            aria-relevant="additions"
          >
            {messages.map((m) => (
              <div
                key={m.id}
                ref={
                  m.id === messages[messages.length - 1]?.id && m.foodListings?.length
                    ? latestFoodMessageRef
                    : undefined
                }
                className={`chat-bubble ${m.sender}${m.foodListings?.length ? " has-food-listings" : ""}`}
              >
                <div>{m.text}</div>
                {m.foodListings && m.foodListings.length > 0 && (
                  <div className="chat-food-listings" aria-label="Current food listings">
                    {m.foodListings.map((listing, index) => (
                      <article
                        key={`${listing.provider}-${listing.name}-${index}`}
                        className="chat-food-card"
                      >
                        <div className="chat-food-card-header">
                          <div>
                            <h3 className="chat-food-name">{listing.name}</h3>
                            <span className="chat-food-category">
                              {categoryLabel(listing.category)}
                            </span>
                          </div>
                          <div className="chat-food-badges">
                            <span className="chat-food-badge chat-food-quantity">
                              {listing.remainingKg} kg left
                            </span>
                            <span
                              className={`chat-food-badge ${listing.listingType === "FREE" ? "chat-food-free" : "chat-food-paid"}`}
                            >
                              {listing.listingType === "FREE"
                                ? "Free"
                                : `${listing.currency} ${listing.pricePerKg ?? 0}/kg`}
                            </span>
                          </div>
                        </div>
                        <div className="chat-food-meta">
                          <p>{listing.provider}</p>
                          <p>{listing.address}</p>
                          <p>
                            Collect by{" "}
                            <time dateTime={listing.deadline}>
                              {formatCollectionDeadline(listing.deadline)}
                            </time>
                          </p>
                        </div>
                        {(listing.allergens || listing.safetyNotes) && (
                          <details className="chat-food-safety">
                            <summary>Allergens & food safety</summary>
                            {listing.allergens && (
                              <p>
                                <strong>Allergens:</strong> {listing.allergens}
                              </p>
                            )}
                            {listing.safetyNotes && <p>{listing.safetyNotes}</p>}
                          </details>
                        )}
                      </article>
                    ))}
                  </div>
                )}
                {m.sender === "bot" && (
                  <div className="chat-bubble-actions">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => speak(m.spokenText ?? m.text)}
                      aria-label="Read this message aloud"
                    >
                      <Volume2 size={14} aria-hidden="true" />
                      Read aloud
                    </button>
                    {m.actions?.map((act, idx) => (
                      <button
                        key={idx}
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={act.onClick}
                      >
                        {act.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {isLoading && (
              <div className="chat-bubble bot" role="status" aria-live="polite">
                Thinking...
              </div>
            )}
            <div ref={endRef} />
          </div>

          {/* Quick-access prompts */}
          <div className="chat-quick-prompts" aria-label="Quick help prompts">
            <button
              type="button"
              className="quick-chip"
              onClick={() => handleUserMessage("Find free food available")}
              disabled={isLoading}
            >
              Find free food
            </button>
            <button
              type="button"
              className="quick-chip"
              onClick={() => handleUserMessage("Read this page aloud")}
              disabled={isLoading}
            >
              Read page
            </button>
            <button
              type="button"
              className="quick-chip"
              onClick={() => handleUserMessage("How do I claim food?")}
              disabled={isLoading}
            >
              How to claim
            </button>
            <button
              type="button"
              className="quick-chip"
              onClick={() => handleUserMessage("Show impact stats")}
              disabled={isLoading}
            >
              Impact stats
            </button>
          </div>

          {/* Input + Voice Recognition */}
          <form
            className="a11y-input-row"
            onSubmit={(e) => {
              e.preventDefault();
              handleUserMessage(input);
            }}
          >
            <button
              type="button"
              className={`mic-btn ${listening ? "listening" : ""}`}
              onClick={toggleVoiceInput}
              disabled={isLoading}
              aria-label={listening ? "Stop voice input" : "Start voice input"}
              title={listening ? "Listening… tap to stop" : "Speak your question"}
            >
              {listening ? <MicOff size={18} /> : <Mic size={18} />}
            </button>
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                isLoading ? "Thinking…" : listening ? "Listening…" : "Ask or say a command…"
              }
              disabled={isLoading}
              aria-label="Message to accessibility assistant"
            />
            <button
              type="submit"
              className="btn btn-primary"
              style={{ minWidth: 44, padding: "0 12px", borderRadius: 999 }}
              aria-label="Send message"
              disabled={isLoading}
            >
              <Send size={17} aria-hidden="true" />
            </button>
          </form>
        </aside>
      )}
    </>
  );
}
