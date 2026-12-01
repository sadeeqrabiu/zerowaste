"use client";

import React, { useEffect, useRef, useState } from "react";
import { Camera, CameraOff, Upload } from "lucide-react";

interface QrScannerProps {
  onScan: (decodedText: string) => void;
}

export function QrScanner({ onScan }: QrScannerProps) {
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string>("");
  const readerId = "zwe-qr-reader";
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const scannerRef = useRef<any>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopScanner = async () => {
    if (scannerRef.current) {
      try {
        if (scannerRef.current.isScanning) {
          await scannerRef.current.stop();
        }
        await scannerRef.current.clear();
      } catch {
        // Ignore cleanup errors
      }
      scannerRef.current = null;
    }
    setScanning(false);
  };

  useEffect(() => {
    return () => {
      stopScanner();
    };
  }, []);

  const startScanner = async () => {
    setError("");
    try {
      const { Html5Qrcode } = await import("html5-qrcode");
      await stopScanner();

      const scanner = new Html5Qrcode(readerId);
      scannerRef.current = scanner;
      setScanning(true);

      await scanner.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText: string) => {
          stopScanner();
          onScan(decodedText.trim().toUpperCase());
        },
        () => {
          // Ignore per-frame "no QR found" messages
        }
      );
    } catch (err) {
      setScanning(false);
      const msg =
        err instanceof Error ? err.message : "Could not access camera.";
      setError(
        `Camera unavailable (${msg}). Allow camera permission on HTTPS/localhost, or scan a QR image / type the code manually.`
      );
    }
  };

  const handleScanImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError("");
    try {
      const { Html5Qrcode } = await import("html5-qrcode");
      await stopScanner();
      const scanner = new Html5Qrcode(readerId);
      const decodedText = await scanner.scanFile(file, false);
      await scanner.clear();
      onScan(decodedText.trim().toUpperCase());
    } catch {
      setError("No readable QR code found in that image. Try a clearer photo or type the code.");
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {!scanning ? (
          <button
            type="button"
            className="btn btn-primary"
            onClick={startScanner}
          >
            <Camera size={18} aria-hidden="true" />
            <span>Start Camera Scanner</span>
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-danger"
            onClick={stopScanner}
          >
            <CameraOff size={18} aria-hidden="true" />
            <span>Stop Camera</span>
          </button>
        )}

        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload size={17} aria-hidden="true" />
          <span>Scan QR Image</span>
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleScanImage}
          className="sr-only"
          aria-label="Upload QR code image to scan"
        />
      </div>

      {error && <div className="alert alert-warning">{error}</div>}

      <div
        id={readerId}
        style={{
          width: "100%",
          maxWidth: 360,
          minHeight: scanning ? 260 : 0,
          borderRadius: 12,
          overflow: "hidden",
          border: scanning ? "2px solid var(--zwe-green-700)" : "none",
          background: scanning ? "#111" : "transparent",
        }}
      />
    </div>
  );
}
