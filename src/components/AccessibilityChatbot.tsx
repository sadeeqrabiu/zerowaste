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

interface ChatMessage {
  id: string;
  sender: "bot" | "user";
  text: string;
  actions?: ChatAction[];
}

export function AccessibilityChatbot() {
  const router = useRouter();
  const pathname = usePathname();
  const { foodItems, impact, session, a11y, updateA11y } = useZwe();

  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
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
      endRef.current?.scrollIntoView({ behavior: a11y.reducedMotion ? "auto" : "smooth" });
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [messages, open, a11y.reducedMotion]);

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

  const pushBotMessage = (text: string, actions?: ChatAction[]) => {
    setMessages((prev) => [
      ...prev,
      { id: `${Date.now()}-${Math.random()}`, sender: "bot", text, actions },
    ]);
    if (a11y.autoSpeak) {
      speak(text);
    }
  };

  const readCurrentPageSummary = () => {
    const openListings = foodItems.filter(
      (f) => f.status === "AVAILABLE" && f.qty_left_kg > 0
    );
    let summary = "";
    if (pathname === "/") {
      summary = `You are on the Zero Waste Exchange Home page. Currently ${impact.kgDiverted} kilograms of food have been diverted, providing ${impact.mealsProvided} meals and avoiding ${impact.co2eAvoided} kilograms of CO2 equivalent. There are ${openListings.length} open surplus listings available right now.`;
    } else if (pathname === "/marketplace") {
      summary = `You are on the Surplus Food Marketplace. There are ${openListings.length} open listings available to browse or claim. You can filter by category, free or discounted, or use your location to sort by distance.`;
    } else if (pathname === "/impact") {
      summary = `You are on the Impact Dashboard. Confirmed collections total ${impact.kgDiverted} kilograms diverted, ${impact.mealsProvided} meals provided, and ${impact.co2eAvoided} kilograms of CO2 equivalent avoided across ${impact.collections} pickups.`;
    } else if (pathname === "/provider") {
      summary = `You are on the Provider Hub. Here you can post new surplus food listings, view active claims, and confirm pickups by scanning a QR code or typing the 8-character pickup code.`;
    } else if (pathname === "/client") {
      summary = `You are on the Client Hub. Here you can view nearby surplus food sorted by distance and open your reserved QR pickup passes.`;
    } else if (pathname === "/admin") {
      summary = `You are on the Admin Verification Portal where you can approve or reject pending provider and client accounts.`;
    } else {
      summary = `You are on the Login and Registration page. You can sign in with a single tap using a demo Provider, Client, or Admin account, or register a new organization.`;
    }
    pushBotMessage(summary);
    speak(summary);
  };

  const handleUserMessage = (raw: string) => {
    const text = raw.trim();
    if (!text) return;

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

    if (q.includes("read page") || q.includes("read aloud") || q.includes("summarize page")) {
      readCurrentPageSummary();
      return;
    }

    // 2. Live food search
    if (q.includes("free food") || q.includes("available") || q.includes("food") || q.includes("near")) {
      const open = foodItems.filter(
        (f) => f.status === "AVAILABLE" && f.qty_left_kg > 0
      );
      const filtered = q.includes("free")
        ? open.filter((f) => f.listing_type === "FREE")
        : open;

      if (filtered.length === 0) {
        pushBotMessage(
          "There are currently no matching open listings. Check the Marketplace or try again soon.",
          [{ label: "Open Marketplace", onClick: () => router.push("/marketplace") }]
        );
        return;
      }

      const lines = filtered
        .slice(0, 4)
        .map(
          (f) =>
            `• ${f.food_name} (${f.qty_left_kg} kg left, ${
              f.listing_type === "FREE" ? "FREE" : `Rs ${f.price_per_kg_rs}/kg`
            }) at ${f.pickup_address}`
        )
        .join("\n");

      pushBotMessage(
        `I found ${filtered.length} open listing${filtered.length > 1 ? "s" : ""}:\n${lines}`,
        [
          { label: "Go to Marketplace", onClick: () => router.push("/marketplace") },
          ...(session?.role === "CLIENT"
            ? [{ label: "View Near You", onClick: () => router.push("/client") }]
            : [{ label: "Sign in to Claim", onClick: () => router.push("/login") }]),
        ]
      );
      return;
    }

    // 3. Impact stats
    if (q.includes("impact") || q.includes("stat") || q.includes("co2") || q.includes("meal")) {
      pushBotMessage(
        `Live Impact (confirmed pickups only):\n• ${impact.kgDiverted} kg diverted from landfill\n• ${impact.mealsProvided} meals provided\n• ${impact.co2eAvoided} kg CO2e avoided\n• ${impact.collections} confirmed collections`,
        [{ label: "Open Impact Dashboard", onClick: () => router.push("/impact") }]
      );
      return;
    }

    // 4. How-to / QR / Claim help
    if (q.includes("claim") || q.includes("qr") || q.includes("how")) {
      pushBotMessage(
        "How Zero Waste Exchange works in 4 simple steps:\n1. Browse open food on the Marketplace (no login needed).\n2. Sign in as a verified Client (NGO, shelter, or community kitchen) and claim all or part of the kilograms.\n3. Open your 8-character Pickup Code & QR pass in Client Hub.\n4. Show the QR code (or read out the 8-character code) at pickup. Once confirmed, the impact dashboard updates automatically!",
        [
          { label: "Marketplace", onClick: () => router.push("/marketplace") },
          { label: "Sign In", onClick: () => router.push("/login") },
        ]
      );
      return;
    }

    // 5. Navigation commands
    if (q.includes("provider") || q.includes("post") || q.includes("hotel")) {
      pushBotMessage("Taking you to the Provider Hub where hotels, restaurants, and bakeries post surplus food and confirm QR pickups.", [
        { label: "Open Provider Hub", onClick: () => router.push("/provider") },
      ]);
      return;
    }

    if (q.includes("admin") || q.includes("verify")) {
      pushBotMessage("You can verify pending providers and clients in the Admin Portal.", [
        { label: "Open Admin Portal", onClick: () => router.push("/admin") },
      ]);
      return;
    }

    if (q.includes("login") || q.includes("sign in") || q.includes("account")) {
      pushBotMessage("Opening the Sign In page where you can pick a demo account or register.", [
        { label: "Go to Login", onClick: () => router.push("/login") },
      ]);
      return;
    }

    // Default helpful response
    pushBotMessage(
      "I can help you with:\n• Finding free or discounted food near you\n• Turning on High Contrast, Large Text, or Dyslexia Spacing\n• Reading the current page aloud\n• Explaining how QR pickups and partial claims work\n\nTry tapping one of the quick buttons below or speaking with the microphone button.",
      [
        { label: "Read this page aloud", onClick: readCurrentPageSummary },
        { label: "Browse Marketplace", onClick: () => router.push("/marketplace") },
      ]
    );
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
    rec.onerror = () => setListening(false);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (event: any) => {
      const transcript = event.results?.[0]?.[0]?.transcript;
      if (transcript) {
        handleUserMessage(transcript);
      }
    };

    recognitionRef.current = rec;
    rec.start();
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
              <div key={m.id} className={`chat-bubble ${m.sender}`}>
                <div>{m.text}</div>
                {m.sender === "bot" && (
                  <div className="chat-bubble-actions">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => speak(m.text)}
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
            <div ref={endRef} />
          </div>

          {/* Quick-access prompts */}
          <div className="chat-quick-prompts" aria-label="Quick help prompts">
            <button
              type="button"
              className="quick-chip"
              onClick={() => handleUserMessage("Find free food available")}
            >
              Find free food
            </button>
            <button
              type="button"
              className="quick-chip"
              onClick={() => handleUserMessage("Read this page aloud")}
            >
              Read page
            </button>
            <button
              type="button"
              className="quick-chip"
              onClick={() => handleUserMessage("How do I claim food?")}
            >
              How to claim
            </button>
            <button
              type="button"
              className="quick-chip"
              onClick={() => handleUserMessage("Show impact stats")}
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
              placeholder={listening ? "Listening…" : "Ask or say a command…"}
              aria-label="Message to accessibility assistant"
            />
            <button
              type="submit"
              className="btn btn-primary"
              style={{ minWidth: 44, padding: "0 12px", borderRadius: 999 }}
              aria-label="Send message"
            >
              <Send size={17} aria-hidden="true" />
            </button>
          </form>
        </aside>
      )}
    </>
  );
}
