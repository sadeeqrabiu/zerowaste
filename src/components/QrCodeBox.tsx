"use client";

import React, { useEffect, useState } from "react";
import QRCode from "qrcode";

interface QrCodeBoxProps {
  code: string;
  size?: number;
}

export function QrCodeBox({ code, size = 210 }: QrCodeBoxProps) {
  const [dataUrl, setDataUrl] = useState<string>("");

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(code, {
      width: size,
      margin: 2,
      color: {
        dark: "#232B30",
        light: "#FFFFFF",
      },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl("");
      });
    return () => {
      active = false;
    };
  }, [code, size]);

  return (
    <div className="qr-card" role="region" aria-label={`Pickup QR code ${code}`}>
      {dataUrl ? (
        <img
          src={dataUrl}
          alt={`QR code encoding pickup code ${code}`}
          width={size}
          height={size}
          style={{ borderRadius: 8, background: "#fff" }}
        />
      ) : (
        <div
          style={{
            width: size,
            height: size,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "#fff",
            borderRadius: 8,
            color: "#5F6C75",
            fontSize: "0.85rem",
          }}
        >
          Generating QR…
        </div>
      )}
      <div className="qr-card-details">
        <div style={{ fontSize: "0.78rem", color: "var(--zwe-charcoal-500)", fontWeight: 600 }}>
          PICKUP CODE (TYPE IF CAMERA UNAVAILABLE)
        </div>
        <div className="qr-code-text" aria-label={`Pickup code ${code.split("").join(" ")}`}>
          {code}
        </div>
      </div>
    </div>
  );
}
