"use client";

import React, { useEffect, useRef, useState } from "react";
import { Camera, CameraOff, RefreshCw, Upload } from "lucide-react";

interface QrScannerProps {
  onScan: (decodedText: string) => void;
}

interface CameraDevice {
  id: string;
  label: string;
}

function pickBestCamera(cameras: CameraDevice[]): CameraDevice {
  // 1. Prefer real rear/back camera on phones
  const back = cameras.find((c) => /back|rear|environment/i.test(c.label));
  if (back) return back;

  // 2. Prefer built-in / integrated / USB webcam on laptops
  const integrated = cameras.find((c) =>
    /integrated|built-in|webcam|hd camera|usb|facetime|front/i.test(c.label)
  );
  if (integrated) return integrated;

  // 3. Avoid Windows Phone Link / virtual cameras if another camera exists
  const nonVirtual = cameras.find(
    (c) => !/phone link|virtual|obs|ivcam|droidcam|iriun|\b\d{6,}[a-z0-9]*\b/i.test(c.label)
  );
  if (nonVirtual) return nonVirtual;

  return cameras[0];
}

export function QrScanner({ onScan }: QrScannerProps) {
  const [scanning, setScanning] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string>("");
  const [cameras, setCameras] = useState<CameraDevice[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>("");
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
    setStarting(false);
  };

  useEffect(() => {
    return () => {
      stopScanner();
    };
  }, []);

  const startScanner = async (overrideCameraId?: string) => {
    setError("");

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setError(
        "Camera API is blocked in this browser context. Open the app on http://localhost:3000 or HTTPS, or use Scan QR Image."
      );
      return;
    }

    setStarting(true);
    setScanning(true);

    // Wait a tick so #zwe-qr-reader has real dimensions before mounting video
    await new Promise((r) => setTimeout(r, 80));

    try {
      const { Html5Qrcode } = await import("html5-qrcode");
      if (scannerRef.current) {
        await stopScanner();
        setScanning(true);
        setStarting(true);
      }

      const scanner = new Html5Qrcode(readerId);
      scannerRef.current = scanner;

      const config = {
        fps: 10,
        qrbox: { width: 220, height: 220 },
        aspectRatio: 1.0,
      };

      const onDecoded = (decodedText: string) => {
        stopScanner();
        onScan(decodedText.trim().toUpperCase());
      };

      const onFrameError = () => {
        // Ignore per-frame "no QR found" messages
      };

      let list = cameras;
      try {
        const found = await Html5Qrcode.getCameras();
        if (found && found.length > 0) {
          list = found.map((c, idx) => ({
            id: c.id,
            label: c.label || `Camera ${idx + 1}`,
          }));
          setCameras(list);
        }
      } catch {
        // Ignore enumeration error
      }

      const targetId =
        overrideCameraId ||
        selectedCameraId ||
        (list.length > 0 ? pickBestCamera(list).id : "");

      if (targetId) {
        setSelectedCameraId(targetId);
        await scanner.start(targetId, config, onDecoded, onFrameError);
      } else {
        try {
          await scanner.start({ facingMode: "environment" }, config, onDecoded, onFrameError);
        } catch {
          await scanner.start({ facingMode: "user" }, config, onDecoded, onFrameError);
        }
      }

      setStarting(false);
    } catch (err) {
      await stopScanner();
      const msg =
        err instanceof Error ? err.message : "Could not access camera.";
      setError(
        `Camera unavailable (${msg}). Try selecting your laptop webcam in the camera dropdown, or use Scan QR Image.`
      );
    }
  };

  const handleSwitchCamera = async () => {
    if (cameras.length < 2) return;
    const idx = cameras.findIndex((c) => c.id === selectedCameraId);
    const next = cameras[(idx + 1) % cameras.length];
    setSelectedCameraId(next.id);
    if (scanning) {
      await startScanner(next.id);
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
            onClick={() => startScanner()}
            disabled={starting}
          >
            <Camera size={18} aria-hidden="true" />
            <span>{starting ? "Starting Camera…" : "Start Camera Scanner"}</span>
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

        {cameras.length > 1 && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleSwitchCamera}
            title="Switch to another camera"
          >
            <RefreshCw size={16} aria-hidden="true" />
            <span>Switch Camera</span>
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

      {cameras.length > 1 && (
        <div className="form-group">
          <label htmlFor="camera-select" className="form-label">
            Active Camera
          </label>
          <select
            id="camera-select"
            className="form-control"
            value={selectedCameraId}
            onChange={(e) => {
              const id = e.target.value;
              setSelectedCameraId(id);
              if (scanning) {
                startScanner(id);
              }
            }}
          >
            {cameras.map((cam) => (
              <option key={cam.id} value={cam.id}>
                {cam.label}
              </option>
            ))}
          </select>
        </div>
      )}

      {error && <div className="alert alert-warning">{error}</div>}

      <div
        id={readerId}
        style={{
          width: "100%",
          maxWidth: 380,
          minHeight: scanning ? 280 : 0,
          borderRadius: 12,
          overflow: "hidden",
          border: scanning ? "2px solid var(--zwe-green-700)" : "none",
          background: scanning ? "#111" : "transparent",
        }}
      />
    </div>
  );
}
